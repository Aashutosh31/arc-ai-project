const { createPartFromBase64, createPartFromText } = require('@google/genai');

const safeString = (value) => {
  if (value === null || value === undefined) return '';
  return String(value);
};

// Replace lone surrogates (unpaired \uD800-\uDFFF) with U+FFFD so the result
// is well-formed Unicode. Providers (Groq, Gemini) strictly validate JSON
// bodies as UTF-8: a single lone surrogate — e.g. from slicing an emoji in
// half when truncating snippets, or pasted/scraped text — makes the whole
// request fail with HTTP 400 ("Invalid JSON payload"). Stored data is never
// touched; this applies only to provider-bound strings.
const toWellFormedUnicode = (value) => {
  const str = String(value ?? '');
  if (typeof str.toWellFormed === 'function') return str.toWellFormed();
  return str.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:(?<![\uD800-\uDBFF])[\uDC00-\uDFFF])/g,
    '\uFFFD'
  );
};

const extractTextFromContent = (content) => {
  if (content === null || content === undefined) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(extractTextFromContent).filter(Boolean).join(' ');

  if (typeof content === 'object') {
    if (typeof content.text === 'string') return toWellFormedUnicode(content.text);
    if (typeof content.content === 'string') return toWellFormedUnicode(content.content);
    if (typeof content.message === 'string') return toWellFormedUnicode(content.message);
    if (Array.isArray(content.parts)) {
      return content.parts.map(extractTextFromContent).filter(Boolean).join(' ');
    }
    // Unknown object shape (e.g. an SDK response envelope with no text):
    // return empty rather than "[object Object]", which previously leaked
    // into user-visible titles and messages.
    return '';
  }

  return toWellFormedUnicode(safeString(content));
};

const normalizeMessages = (messages = []) => {
  return messages.map((message) => ({
    ...message,
    role: message?.role || 'user',
    content: extractTextFromContent(message?.content)
  }));
};

const getLastUserMessageIndex = (messages = []) => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if ((messages[index]?.role || '').toLowerCase() === 'user') return index;
  }
  return -1;
};

const toGeminiContents = (messages = [], attachments = []) => {
  const normalizedMessages = normalizeMessages(messages);
  const lastUserIndex = getLastUserMessageIndex(normalizedMessages);

  return normalizedMessages
    .filter((message) => message.role !== 'system')
    .map((message, index) => {
      const role = message.role === 'assistant' ? 'model' : 'user';
      const parts = [];
      const text = extractTextFromContent(message.content).trim();

      if (message.role === 'tool') {
        const toolPayload = {
          toolCallId: message.toolCallId || message.tool_call_id || null,
          toolName: message.name || null,
          role: 'tool',
          output: text
        };
        parts.push(createPartFromText(`[TOOL_RESULT] ${toWellFormedUnicode(JSON.stringify(toolPayload))}`));
        return { role: 'user', parts };
      }

      if (message.role === 'assistant' && Array.isArray(message.toolCalls) && message.toolCalls.length > 0) {
        parts.push(createPartFromText(`[ASSISTANT_TOOL_CALLS] ${toWellFormedUnicode(JSON.stringify(message.toolCalls))}`));
      }

      if (text) {
        parts.push(createPartFromText(text));
      }

      if (role === 'user' && index === lastUserIndex && Array.isArray(attachments)) {
        for (const attachment of attachments) {
          if (!attachment) continue;

          if (attachment.type === 'image' && attachment.data) {
            parts.push(createPartFromBase64(attachment.data, attachment.mimeType || 'image/jpeg'));
          } else if (attachment.type === 'text' && attachment.data) {
            parts.push(createPartFromText(toWellFormedUnicode(String(attachment.data))));
          }
        }
      }

      return { role, parts };
    })
    .filter((message) => Array.isArray(message.parts) && message.parts.length > 0);
};

const toGeminiTools = (tools = []) => {
  if (!Array.isArray(tools) || tools.length === 0) return [];

  const functionDeclarations = tools
    .map((tool) => tool?.function || tool?.schema?.function || tool)
    .filter((definition) => definition && definition.name)
    .map((definition) => ({
      name: definition.name,
      description: definition.description || '',
      parametersJsonSchema: definition.parametersJsonSchema || definition.parameters || { type: 'object', properties: {} }
    }));

  if (functionDeclarations.length === 0) return [];

  return [{ functionDeclarations }];
};

const normalizeGeminiToolCalls = (response) => {
  const functionCalls = response?.functionCalls || [];
  return functionCalls.map((functionCall, index) => ({
    id: functionCall?.id || `gemini-tool-call-${index}`,
    function: {
      name: functionCall?.name,
      arguments: functionCall?.args || functionCall?.arguments || {}
    }
  }));
};

const normalizeGroqToolCalls = (message) => {
  const toolCalls = message?.toolCalls || message?.tool_calls || [];
  return toolCalls.map((toolCall, index) => {
    const rawArgs = toolCall?.function?.arguments || {};
    const parsedArgs = typeof rawArgs === 'string'
      ? (() => { try { return JSON.parse(rawArgs); } catch { return {}; } })()
      : rawArgs;
    return {
      id: toolCall?.id || `groq-tool-call-${index}`,
      function: {
        name: toolCall?.function?.name,
        arguments: parsedArgs
      }
    };
  });
};

const isAssistantToolCallMessage = (message) => {
  return (message?.role || '').toLowerCase() === 'assistant' && Array.isArray(message?.toolCalls) && message.toolCalls.length > 0;
};

const buildProviderContinuationMessages = ({
  messages = [],
  assistantMessage = null,
  toolResults = [],
  provider = 'groq'
} = {}) => {
  const sourceAssistantMessage = assistantMessage || [...messages].reverse().find(isAssistantToolCallMessage) || null;
  const sourceToolCalls = Array.isArray(sourceAssistantMessage?.toolCalls)
    ? sourceAssistantMessage.toolCalls
    : Array.isArray(sourceAssistantMessage?.tool_calls)
      ? sourceAssistantMessage.tool_calls
      : [];

  const assistantToolCalls = [];
  const assistantToolCallIds = new Set();

  for (const toolCall of sourceToolCalls) {
    const toolCallId = toolCall?.id || toolCall?.toolCallId || toolCall?.tool_call_id;
    if (!toolCallId) {
      throw new Error('buildProviderContinuationMessages: assistant tool call is missing an id.');
    }
    if (assistantToolCallIds.has(toolCallId)) {
      throw new Error(`buildProviderContinuationMessages: duplicate assistant tool_call_id detected: ${toolCallId}`);
    }
    assistantToolCallIds.add(toolCallId);
    assistantToolCalls.push({
      id: toolCallId,
      function: {
        name: toolCall?.function?.name || toolCall?.name,
        arguments: toolCall?.function?.arguments || toolCall?.arguments || {}
      }
    });
  }

  const toolResultsById = new Map();
  for (const result of toolResults || []) {
    const toolCallId = result?.toolCallId || result?.tool_call_id;
    if (!toolCallId) {
      throw new Error('buildProviderContinuationMessages: tool result missing tool_call_id.');
    }
    if (!assistantToolCallIds.has(toolCallId)) {
      throw new Error(`buildProviderContinuationMessages: orphan tool result detected for tool_call_id ${toolCallId}`);
    }
    if (toolResultsById.has(toolCallId)) {
      throw new Error(`buildProviderContinuationMessages: duplicate tool result detected for tool_call_id ${toolCallId}`);
    }

    toolResultsById.set(toolCallId, {
      role: 'tool',
      name: result?.name || result?.toolName || result?.tool || null,
      toolCallId,
      tool_call_id: toolCallId,
      content: typeof result?.content === 'string'
        ? result.content
        : JSON.stringify(result?.content ?? result?.result ?? result?.data ?? result?.output ?? {})
    });
  }

  for (const toolCallId of assistantToolCallIds) {
    if (!toolResultsById.has(toolCallId)) {
      throw new Error(`buildProviderContinuationMessages: missing tool result for tool_call_id ${toolCallId}`);
    }
  }

  const baseMessages = [];
  const currentIds = new Set(assistantToolCallIds);

  for (let index = 0; index < (Array.isArray(messages) ? messages.length : 0); index += 1) {
    const message = messages[index];
    if (isAssistantToolCallMessage(message)) {
      const calls = Array.isArray(message.toolCalls)
        ? message.toolCalls
        : Array.isArray(message.tool_calls)
          ? message.tool_calls
          : [];
      const ids = calls
        .map((call) => call?.id || call?.toolCallId || call?.tool_call_id)
        .filter(Boolean);
      const isCurrent = ids.some((id) => currentIds.has(id));
      const segment = [
        {
          ...message,
          role: 'assistant',
          content: extractTextFromContent(message?.content)
        }
      ];
      const resultIds = new Set();
      let complete = true;
      for (let next = index + 1; next < (messages?.length || 0); next += 1) {
        const candidate = messages[next];
        if ((candidate?.role || '').toLowerCase() !== 'tool') break;
        const candidateId =
          candidate?.toolCallId || candidate?.tool_call_id;
        if (candidateId && ids.includes(candidateId) && !resultIds.has(candidateId)) {
          resultIds.add(candidateId);
          segment.push({
            ...candidate,
            role: 'tool',
            content: extractTextFromContent(candidate?.content)
          });
        } else {
          complete = false;
        }
      }
      if (resultIds.size !== ids.length) complete = false;
      if (!isCurrent && complete && ids.length > 0) {
        baseMessages.push(...segment);
      }
      while (
        index + 1 < (messages?.length || 0) &&
        (messages[index + 1]?.role || '').toLowerCase() === 'tool'
      ) {
        index += 1;
      }
      continue;
    }

    if ((message?.role || '').toLowerCase() === 'tool') {
      continue;
    }

    baseMessages.push({
      ...message,
      role: message?.role || 'user',
      content: extractTextFromContent(message?.content)
    });
  }

  const continuation = [
    ...baseMessages,
    {
      role: 'assistant',
      content: extractTextFromContent(sourceAssistantMessage?.content || ''),
      toolCalls: assistantToolCalls
    },
    ...Array.from(toolResultsById.values())
  ];

  return continuation;
};

const extractResponseText = (response) => {
  if (!response) return '';
  if (typeof response.text === 'string') return response.text;
  if (typeof response.content === 'string') return response.content;
  if (typeof response.output === 'string') return response.output;
  return extractTextFromContent(response);
};

const inferTaskProfile = ({ messages = [], tools = [], attachments = [], userContext = {} } = {}) => {
  const taskMode = safeString(userContext.taskMode).toLowerCase();
  if (taskMode === 'multimodal') return 'multimodal';
  if (taskMode === 'memory_compression') return 'memory_compression';
  if (taskMode === 'lightweight') return 'lightweight';

  const combinedText = [...messages.map((message) => extractTextFromContent(message?.content)), safeString(userContext.taskHint)]
    .join(' ')
    .toLowerCase();

  const hasImageAttachment = Array.isArray(attachments) && attachments.some((attachment) => attachment?.type === 'image');
  const hasTools = Array.isArray(tools) && tools.length > 0;
  const textLength = combinedText.length;

  if (hasImageAttachment) return 'multimodal';
  if (/(summari[sz]e|compress|title generation|title|headline|shorten|brief)/i.test(combinedText)) return 'lightweight';
  if (/(memory compression|condense memory|memory summary)/i.test(combinedText)) return 'memory_compression';
  // Only classify as 'reasoning' for truly complex tasks (debugging, architecture, complex analysis)
  if (/(debug|architecture|design pattern|algorithm|refactor|optimize|security|vulnerability|complex analy[sz]e|research paper|formal proof|mathematical proof)/i.test(combinedText)) {
    return 'reasoning';
  }
  // If has plan, code, or agent keywords but simpler context, still use lightweight
  if (/(reason|plan|code|agent)/i.test(combinedText) && textLength < 2000 && messages.length < 8) {
    return 'lightweight';
  }
  if (textLength > 6000 || messages.length > 12) return 'long_context';
  if (hasTools) return 'tool_orchestration';
  return 'lightweight';
};

const classifyProviderFailure = (error) => {
  const message = safeString(error?.message || error).toLowerCase();
  const status = Number(error?.statusCode || error?.status || error?.code || 0);

  const isRateLimit =
    status === 429 ||
    message.includes('rate limit') ||
    message.includes('quota') ||
    message.includes('capacity exceeded') ||
    message.includes('resource_exhausted') ||
    message.includes('too many requests');

  // Request exceeds the provider's context/token budget (HTTP 413 or an
  // explicit context-length complaint). Distinct from a transient rate limit:
  // the IDENTICAL payload would fail on any provider, so it must never be
  // retried or failed over blindly — only shrunk or refused with a truthful
  // message. Matched on status first; message patterns are secondary and
  // deliberately narrow ('rate_limit_exceeded' uses underscores, so it never
  // collides with the 'rate limit' transient pattern above).
  const isContextBudget =
    status === 413 ||
    message.includes('rate_limit_exceeded') ||
    message.includes('request_too_large') ||
    message.includes('request too large') ||
    message.includes('context_length_exceeded') ||
    message.includes('context length') ||
    message.includes('maximum context') ||
    message.includes('tokens per minute');

  // Treat API key errors (400/401) as transient to trigger provider fallback.
  // OpenAI-compatible providers (Groq) report invalid keys as 401
  // ("Invalid API Key", "Unauthorized").
  // Extending to 401 lets these providers fail over to a healthy backup
  // instead of hard-failing.
  const isApiKeyError =
    (status === 400 || status === 401) &&
    (message.includes('api key') ||
      message.includes('unauthorized') ||
      message.includes('token expired') ||
      message.includes('invalid api key') ||
      message.includes('authentication'));

  // Provider-side model/config rejections (e.g. "invalid_model"):
  // the request itself may be fine, so a healthy backup provider deserves a
  // chance. Never treated as transient-retries against the SAME provider —
  // only as cross-provider failover. Matched narrowly to avoid masking
  // genuinely malformed requests.
  //
  // Also covers tool_use_failed ("Tool choice is none, but model called a
  // tool"): the payload was valid (tools were intentionally empty) but THIS
  // model hallucinated a tool call anyway — a provider/model behavioral
  // quirk (seen with gpt-oss-120b), not a malformed request. The identical
  // payload is fine on a backup provider, so it must fail over, not die.
  const isModelError =
    (status === 400 || status === 404) &&
    (/(invalid_model|model_not_found|unknown model|does not exist|unsupported model|model .*not (available|found|supported))/.test(message) ||
      /tool choice is none|tool_use_failed/i.test(message));

  const isTransient =
    isRateLimit ||
    isApiKeyError ||
    status >= 500 ||
    message.includes('unavailable') ||
    message.includes('timeout') ||
    message.includes('network');

  return { isRateLimit, isTransient, status, message, isApiKeyError, isModelError, isContextBudget };
};

// Normalize provider SDK errors to a common shape WITHOUT touching secrets.
// Different SDKs report HTTP status differently (@google/genai uses `.status`,
// OpenAI-compatible SDKs use `.status`). After this, `error.statusCode` is
// reliable
// for classification, and `error.providerCode` carries the short machine tag
// (e.g. API_KEY_INVALID, invalid_model) when one is detectable.
const normalizeProviderError = (error, providerId = null) => {
  if (!error || typeof error !== 'object') return error;

  if (error.statusCode == null) {
    // OpenAI-compatible SDKs (Groq) often nest the HTTP status inside the
    // parsed error body (error.error.status_code) while the top-level
    // .status is undefined and .code carries a machine tag like
    // 'tool_use_failed' (Number() -> NaN). Read every known location.
    const candidates = [
      error.status,
      error.statusCode,
      error.error?.status,
      error.error?.status_code,
      error.response?.status,
    ];
    for (const candidate of candidates) {
      const status = Number(candidate);
      if (Number.isFinite(status) && status >= 100 && status < 600) {
        error.statusCode = status;
        break;
      }
    }
  }

  if (providerId && error.providerId == null) error.providerId = providerId;

  if (error.providerCode == null) {
    const message = safeString(error.message);
    const nestedCode = safeString(error.error?.code || error.code);
    if (/api key not valid|invalid api key/i.test(message)) {
      error.providerCode = 'API_KEY_INVALID';
    } else {
      const match = (message + ' ' + nestedCode).match(/(API_KEY_INVALID|invalid_model|INVALID_ARGUMENT|SAFETY|RESOURCE_EXHAUSTED|model_not_found|rate_limit_exceeded|context_length_exceeded|request_too_large|tool_use_failed)/i);
      if (match) error.providerCode = match[1];
    }
  }

  return error;
};

// Safe one-line diagnostic for server logs: provider, model, HTTP status,
// machine-readable code, truncated message, request-shape metadata and
// key-configured booleans. NEVER includes keys, tokens, audio, or full text.
const describeProviderFailure = (error, context = {}) => {
  const failure = classifyProviderFailure(error);
  return {
    provider: context.providerId || error?.providerId || null,
    model: context.model || null,
    operation: context.operation || 'generate',
    status: failure.status || null,
    providerCode: /^[A-Za-z0-9_]{1,48}$/.test(error?.providerCode || '') ? error.providerCode : null,
    category: failure.isContextBudget ? 'context_budget' : failure.isRateLimit ? 'rate_limit' : failure.isTransient ? 'transient' : 'provider_error',
    keyConfigured: context.keyConfigured ?? null,
    tools: context.tools ?? null,
    hasAttachments: context.hasAttachments ?? null,
    stream: context.stream ?? null,
    failover: context.failover ?? null
  };
};

module.exports = {
  classifyProviderFailure,
  normalizeProviderError,
  describeProviderFailure,
  toWellFormedUnicode,
  extractResponseText,
  extractTextFromContent,
  inferTaskProfile,
  normalizeGeminiToolCalls,
  normalizeGroqToolCalls,
  normalizeMessages,
  buildProviderContinuationMessages,
  toGeminiContents,
  toGeminiTools
};