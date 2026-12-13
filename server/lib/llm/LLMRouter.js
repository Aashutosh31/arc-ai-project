const { waitForSignal, boundedStream } = require('../waitForSignal');
const providerRegistry = require('./providers');
const StreamingRuntime = require('./StreamingRuntime');
const guestProviderContext = require('../guestProviderContext');
const { isGuestActorId, refundGuestCredit } = require('../../services/creditService');
const {
  classifyProviderFailure,
  normalizeProviderError,
  describeProviderFailure,
  inferTaskProfile,
  extractTextFromContent
} = require('./utils');

// Request-shape metadata for diagnostics (counts and flags only — never
// message text, attachments, keys, or tool internals).
const summarizeRequest = (request = {}) => ({
  tools: Array.isArray(request.tools) ? request.tools.length : 0,
  hasAttachments: Array.isArray(request.attachments) && request.attachments.length > 0,
  stream: Boolean(request.stream),
  messageCount: Array.isArray(request.messages) ? request.messages.length : 0,
  forcedTool: typeof request.forcedTool === 'string' && request.forcedTool ? true : false
});

const resolveProviderModel = (provider, request = {}) => {
  try {
    if (provider && typeof provider.resolveModel === 'function') return provider.resolveModel(request) || null;
  } catch {
    // ignore resolver failures; model stays unknown
  }
  return provider?.defaultModel || null;
};

class LLMRouter {
  constructor() {
    this.streamingRuntime = new StreamingRuntime();
    this.providerStats = new Map();
    this.defaultProvider = String(process.env.LLM_PRIMARY_PROVIDER || 'auto').toLowerCase();
    this.fallbackProvider = String(process.env.LLM_FALLBACK_PROVIDER || '').toLowerCase();
  }

  requestNeedsMultimodal(request = {}) {
    return Array.isArray(request.attachments) && request.attachments.some((attachment) => attachment?.type === 'image');
  }

  providerSupportsRequest(provider, request = {}) {
    if (!provider) return false;
    if (typeof provider.canHandleRequest === 'function') {
      return Boolean(provider.canHandleRequest(request));
    }

    const needsMultimodal = this.requestNeedsMultimodal(request);
    if (!needsMultimodal) return true;

    return Boolean(provider?.capabilities?.multimodal);
  }

  getProviderStats(providerId) {
    if (!this.providerStats.has(providerId)) {
      this.providerStats.set(providerId, {
        providerId,
        successCount: 0,
        failureCount: 0,
        rateLimitCount: 0,
        lastLatencyMs: null,
        lastUsedAt: null,
        lastErrorAt: null,
        lastErrorMessage: null,
        lastRoute: null
      });
    }

    return this.providerStats.get(providerId);
  }

  recordSuccess(providerId, latencyMs, route) {
    const stats = this.getProviderStats(providerId);
    stats.successCount += 1;
    stats.lastLatencyMs = latencyMs;
    stats.lastUsedAt = new Date().toISOString();
    stats.lastRoute = route;
  }

  recordFailure(providerId, error, route) {
    const stats = this.getProviderStats(providerId);
    const failure = classifyProviderFailure(error);
    stats.failureCount += 1;
    if (failure.isRateLimit) stats.rateLimitCount += 1;
    stats.lastErrorAt = new Date().toISOString();
    stats.lastErrorMessage = 'Provider request failed';
    stats.lastRoute = route;
  }

  logFallback(fromProvider, toProvider, reason) {
    console.warn(`[LLMRouter] Falling back from ${fromProvider} to ${toProvider}: ${reason}`);
  }

  buildProviderOrder(request, primaryProviderId) {
    const availableProviders = providerRegistry.getAvailableProviders();
    const providersById = new Map(availableProviders.map((provider) => [provider.id, provider]));
    const order = [];
    const needsMultimodal = this.requestNeedsMultimodal(request);

    const addById = (providerId) => {
      const provider = providersById.get(providerId);
      if (provider && !order.includes(provider)) {
        if (!this.providerSupportsRequest(provider, request)) {
          console.warn(`[LLMRouter] Skipping provider '${provider.id}' for unsupported request capabilities.`);
          return;
        }
        order.push(provider);
      }
    };

    const preferred = String(request.preferredProvider || '').trim().toLowerCase();
    const forced = String(process.env.LLM_FORCE_PROVIDER || '').trim().toLowerCase();

    if (forced) addById(forced);
    if (preferred) addById(preferred);
    if (primaryProviderId) addById(primaryProviderId);

    for (const provider of availableProviders) {
      if (!order.includes(provider)) {
        if (!this.providerSupportsRequest(provider, request)) {
          continue;
        }
        order.push(provider);
      }
    }

    if (order.length === 0) {
      if (needsMultimodal) {
        throw new Error('No multimodal-capable LLM providers are available for this request.');
      }
      throw new Error('No LLM providers are available. Configure GROQ_API_KEY or GEMINI_API_KEY.');
    }

    return order;
  }

  choosePrimaryProvider(request = {}) {
    const taskProfile = inferTaskProfile(request);
    const route = {
      taskProfile,
      hasTools: Array.isArray(request.tools) && request.tools.length > 0,
      hasAttachments: Array.isArray(request.attachments) && request.attachments.length > 0,
      messagePreview: extractTextFromContent(request.messages?.[request.messages.length - 1]?.content).slice(0, 120)
    };

    if (this.defaultProvider && this.defaultProvider !== 'auto') {
      return { providerId: this.defaultProvider, route };
    }

    // Auto-routing: Groq is ARC's active provider for text workloads
    // (complex reasoning, tool orchestration, long context, lightweight,
    // default). Multimodal requests route to Gemini since Groq gpt-oss-120b
    // is text-only via the OpenAI endpoint. Gemini is the only fallback —
    // there is no third provider.
    const groqAvailable = Boolean(process.env.GROQ_API_KEY);

    // Complex reasoning, tool orchestration, long context → Groq
    if (taskProfile === 'reasoning' || taskProfile === 'tool_orchestration' || taskProfile === 'long_context') {
      if (groqAvailable) return { providerId: 'groq', route };
      return { providerId: 'gemini', route };
    }

    // Multimodal → only providers with genuine multimodal support
    if (taskProfile === 'multimodal') {
      return { providerId: 'gemini', route };
    }

    // Lightweight and memory compression → Groq if available,
    // otherwise Gemini
    if (taskProfile === 'lightweight' || taskProfile === 'memory_compression') {
      if (groqAvailable) return { providerId: 'groq', route };
      return { providerId: 'gemini', route };
    }

    // Default: Groq if available, otherwise Gemini
    if (groqAvailable) return { providerId: 'groq', route };
    return { providerId: 'gemini', route };
  }

  isRetryable(error) {
    const failure = classifyProviderFailure(error);
    return failure.isTransient;
  }

  async generate(request = {}) {
    const { providerId, route } = this.choosePrimaryProvider(request);
    const providerOrder = this.buildProviderOrder(request, providerId);
    const telemetryRoute = {
      ...route,
      requestedProvider: providerId,
      stream: Boolean(request.stream),
      tools: Array.isArray(request.tools) ? request.tools.length : 0
    };

    console.log('[LLMRouter] route.selected', {
      requestedProvider: providerId,
      selectedProvider: providerOrder[0]?.id,
      profile: telemetryRoute.taskProfile,
      stream: telemetryRoute.stream,
      tools: telemetryRoute.tools,
      hasAttachments: telemetryRoute.hasAttachments
    });

    if (!this.providerSupportsRequest(providerOrder[0], request)) {
      const error = new Error(`Selected provider '${providerOrder[0]?.id}' cannot handle request capabilities.`);
      error.statusCode = 400;
      throw error;
    }

    const actorId = guestProviderContext.getStore()?.actorId;
    if (isGuestActorId(actorId)) {
      let allowance;
      try { allowance = await require('../guestUsageBudget').reserveGuestProviderRequest(); }
      catch {
        await refundGuestCredit(actorId).catch(() => {});
        const unavailable = new Error('Guest chat is temporarily unavailable because the shared usage limit cannot be checked. Please try again later or sign in.');
        unavailable.code = 'GUEST_BUDGET_UNAVAILABLE'; unavailable.statusCode = 503;
        throw unavailable;
      }
      if (!allowance.allowed) {
        await refundGuestCredit(actorId).catch(() => {});
        const limited = new Error('Today’s shared guest AI limit has been reached. Please try again tomorrow or sign in.');
        limited.code = 'GUEST_DAILY_LIMIT'; limited.statusCode = 429;
        throw limited;
      }
    }

    const deadline = AbortSignal.timeout(30_000);
    request = { ...request, signal: request.signal ? AbortSignal.any([request.signal, deadline]) : deadline };

    if (request.stream) {
      const stream = this.createFallbackStream(providerOrder, request, telemetryRoute);
      return {
        provider: providerOrder[0].id,
        model: providerOrder[0].defaultModel || null,
        route: telemetryRoute,
        stream
      };
    }

    let lastError = null;

    for (let index = 0; index < providerOrder.length; index += 1) {
      const provider = providerOrder[index];
      const startedAt = Date.now();

      try {
        const result = await waitForSignal(() => provider.generate(request), request.signal);
        this.recordSuccess(provider.id, result.latencyMs || Date.now() - startedAt, telemetryRoute);

        const fallbackUsed = index > 0;
        if (fallbackUsed) {
          this.logFallback(providerOrder[0].id, provider.id, 'primary provider unavailable or rate-limited');
        }

        console.log('[LLMRouter] route.completed', {
          provider: provider.id,
          fallbackUsed,
          latencyMs: result.latencyMs || Date.now() - startedAt,
          profile: telemetryRoute.taskProfile
        });

        return {
          ...result,
          route: telemetryRoute,
          fallbackUsed,
          provider: provider.id
        };
      } catch (error) {
        request.signal.throwIfAborted();
        normalizeProviderError(error, provider.id);
        // Stamp request-scoped diagnostics so downstream handlers (AIService
        // catch) report a complete summary even though they lack the request.
        try {
          if (error.model == null) error.model = resolveProviderModel(provider, request);
          if (error.keyConfigured == null && typeof provider.isAvailable === 'function') {
            error.keyConfigured = Boolean(provider.isAvailable());
          }
        } catch {
          // diagnostics must never break error propagation
        }
        this.recordFailure(provider.id, error, telemetryRoute);
        lastError = error;

        const failure = classifyProviderFailure(error);
        // Context-budget failures never fail over: the identical payload
        // would exceed the next provider's budget the same way. Surface it.
        const canFailover = !failure.isContextBudget && (this.isRetryable(error) || failure.isModelError);
        const isLast = index === providerOrder.length - 1;
        console.error('[LLMRouter] provider request failed', describeProviderFailure(error, {
          providerId: provider.id,
          model: resolveProviderModel(provider, request),
          operation: 'generate',
          keyConfigured: typeof provider.isAvailable === 'function' ? Boolean(provider.isAvailable()) : null,
          ...summarizeRequest(request),
          failover: canFailover && !isLast ? providerOrder[index + 1]?.id || null : null
        }));

        if (!canFailover || isLast) {
          throw error;
        }

        const nextProvider = providerOrder[index + 1];
        this.logFallback(provider.id, nextProvider.id, 'provider unavailable');
      }
    }

    throw lastError || new Error('LLM generation failed.');
  }

  createFallbackStream(providerOrder, request, route) {
    const self = this;

    return (async function* fallbackStream() {
      for (let index = 0; index < providerOrder.length; index += 1) {
        const provider = providerOrder[index];
        const startedAt = Date.now();

        try {
          const result = await waitForSignal(() => provider.generate({ ...request, stream: true }), request.signal);
          const source = result?.stream || result;
          let emittedChunk = false;

          try {
            for await (const chunk of boundedStream(source, request.signal)) {
              emittedChunk = true;
              yield {
                ...chunk,
                provider: provider.id,
                model: result?.model || chunk?.model || null
              };
            }
          } catch (streamError) {
            request.signal?.throwIfAborted();
            normalizeProviderError(streamError, provider.id);
            self.recordFailure(provider.id, streamError, route);
            const streamFailure = classifyProviderFailure(streamError);
            const canFailoverStream = !streamFailure.isContextBudget && !emittedChunk &&
              (self.isRetryable(streamError) || streamFailure.isModelError) &&
              index < providerOrder.length - 1;
            console.error('[LLMRouter] provider stream failed', describeProviderFailure(streamError, {
              providerId: provider.id,
              model: resolveProviderModel(provider, request),
              operation: 'stream',
              keyConfigured: typeof provider.isAvailable === 'function' ? Boolean(provider.isAvailable()) : null,
              ...summarizeRequest(request),
              failover: canFailoverStream ? providerOrder[index + 1]?.id || null : null
            }));
            if (!canFailoverStream) {
              throw streamError;
            }

            if (!self.providerSupportsRequest(providerOrder[index + 1], request)) {
              const blockedFallbackError = new Error(`Invalid fallback path: '${providerOrder[index + 1]?.id}' cannot handle request capabilities.`);
              blockedFallbackError.statusCode = 400;
              throw blockedFallbackError;
            }

            self.logFallback(provider.id, providerOrder[index + 1].id, 'provider unavailable');
            continue;
          }

          self.recordSuccess(provider.id, result?.latencyMs || Date.now() - startedAt, route);
          console.log('[LLMRouter] stream.completed', {
            provider: provider.id,
            fallbackUsed: index > 0,
            latencyMs: result?.latencyMs || Date.now() - startedAt,
            profile: route.taskProfile
          });
          return;
        } catch (error) {
          request.signal?.throwIfAborted();
          normalizeProviderError(error, provider.id);
          self.recordFailure(provider.id, error, route);
          const genFailure = classifyProviderFailure(error);
          const canFailoverGen = (self.isRetryable(error) || genFailure.isModelError) && index < providerOrder.length - 1;
          console.error('[LLMRouter] provider stream setup failed', describeProviderFailure(error, {
            providerId: provider.id,
            model: resolveProviderModel(provider, request),
            operation: 'stream-setup',
            keyConfigured: typeof provider.isAvailable === 'function' ? Boolean(provider.isAvailable()) : null,
            ...summarizeRequest(request),
            failover: canFailoverGen ? providerOrder[index + 1]?.id || null : null
          }));
          if (!canFailoverGen) {
            throw error;
          }

          self.logFallback(provider.id, providerOrder[index + 1].id, 'provider unavailable');
        }
      }
    })();
  }

  getHealthSnapshot() {
    return Array.from(this.providerStats.values());
  }
}

module.exports = LLMRouter;