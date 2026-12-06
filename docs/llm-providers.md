# ARC-AI LLM Providers

This document describes the **current** LLM provider architecture: the `LLMRouter`, each provider, capability handling, and fallback behavior.

---

## 1. Provider Abstraction

LLM integration lives in `server/lib/llm/`, **not** in `server/providers/` (which contains the unrelated WhatsApp client).

- **Provider registry** — `server/lib/llm/providers/index.js` auto-discovers every provider module in `server/lib/llm/providers/` and registers it by `id` (+ aliases). Providers are singletons with lazy clients.
- **`LLMRouter`** — `server/lib/llm/LLMRouter.js` chooses the primary provider, builds a capability-filtered fallback order, issues the generation, records per-provider health stats, classifies failures, and falls back.
- **`StreamingRuntime`** — `server/lib/llm/StreamingRuntime.js` consumes provider streams and relays chunks to the client. See [`architecture-and-runtime.md`](./architecture-and-runtime.md).

A provider exposes: `generate(request)`, `canHandleRequest(request)`, `isAvailable()`, `resolveModel(request)`, `getClient()`, plus `id`/`name`/`priority`/`capabilities`.

---

## 2. Capabilities

| Provider | ID | Priority | Text | Streaming | Tools | Multimodal (images) |
| --- | --- | --- | --- | --- | --- | --- |
| **Gemini** | `gemini` | 100 | ✅ | ✅ | ✅ | ✅ |
| **Groq** | `groq` | 90 | ✅ | ✅ | ✅ | ❌ |

- **Groq** (active provider) uses the OpenAI SDK against Groq's OpenAI-compatible endpoint. Its default model is a **text-only** GPT-OSS 120B model; image attachments are rejected explicitly. It supports streaming tool-call delta assembly and forced single-tool selection (`tool_choice`) for MCP action enforcement.
- **Gemini** is fully multimodal, uses `@google/genai`, and also performs server-side voice transcription (`transcribeAudio`), optional server TTS, and workspace embedding generation (`gemini-embedding-001`).

> Capabilities are declared in code and enforced by `canHandleRequest()` + router-level filtering. Not every provider is guaranteed identical tool behavior; the router only guarantees that unsupported capabilities never reach a provider.

---

## 3. Routing & Fallback

`LLMRouter`:

1. **Classifies the task** (`inferTaskProfile`) — `multimodal`, `reasoning`, `tool_orchestration`, `long_context`, `lightweight`, `memory_compression`.
2. **Chooses the primary** (`choosePrimaryProvider`):
   - `reasoning` / `tool_orchestration` / `long_context` → **Groq** (else Gemini)
   - `multimodal` → **Gemini**
   - `lightweight` / `memory_compression` → **Groq** (else Gemini)
   - default → **Groq** (else Gemini)
   - If configuration pins a concrete primary provider, that provider is used directly; configuration can also hard-force a single provider.
3. **Builds the provider order** (`buildProviderOrder`) — forced → request `preferredProvider` → primary → every other available provider, **skipping any provider that cannot handle the request** (e.g. Groq on image requests).
4. **Generates with failover**:
   - **Non-streaming:** iterates the order; only retryable failures (rate limit, invalid key, 5xx, timeout, model error) trigger fallback. Diagnostics stamp `providerId`, `providerCode`, `model`, `keyConfigured`.
   - **Streaming:** `createFallbackStream` yields from the primary; if the stream fails *before emitting any chunk*, and the failure is retryable, it switches to the next capable provider. Once chunks have reached the client, mid-stream fallback is not attempted (the stream is terminated with an error).
   - Invalid fallback paths (a provider that can't handle the request) are blocked with a 400 error rather than silently skipped.
5. A configured fallback preference is read by the router, but the cascade is currently derived from **availability + capability filtering** rather than that value.

---

## 4. Current Providers

### Groq (primary)

- Configured with a Groq API key and model setting from the environment; default model is GPT-OSS 120B.
- OpenAI-compatible endpoint.
- Text, streaming, tool calling (with streamed tool-call delta assembly). No image support.

### Gemini

- Configured with a Gemini API key and model settings from the environment, including separate model overrides for vision and reasoning tasks.
- Resolves: multimodal → vision model; reasoning/long-context/tool → reasoning model; else default.
- Text, streaming, tool calling (function declarations, `AUTO` mode), images (embedded base64 parts), plus voice transcription and optional server TTS.

---

## 5. Configuration

Provider credentials, model defaults, per-task model overrides, primary/fallback pinning, forcing, and the optional streaming-delay knob are read from the environment at startup.

The authoritative list of variable names, defaults, and accepted values is the repository's environment template (`.env.example`). This document intentionally describes them by role rather than restating them, so there is one source of truth.

> **Never commit actual API keys.** All keys are read from the process environment at runtime; providers are available only when their key is set (`isAvailable()`).

---

## 6. Configuration-Driven, Capability-Aware

- **Configuration-driven:** the provider order is derived from environment/config, not hard-coded (modulo the `auto` heuristics above).
- **Capability-aware:** providers that cannot satisfy a request are filtered out of the order, up-front and mid-stream, and multimodal requests are never sent to text-only providers.
- **Fail-safe:** if no provider remains, a descriptive error is thrown — including a multimodal-specific message when no capable provider exists.

---

## 7. Testing

See the test section of the README. Relevant commands:

```bash
node tests/groqProvider.test.js          # unit: provider contract, tool sanitization, routing/fallback
node tests/groqProvider.mock.test.js     # mock: Groq request/response lifecycle (no API key)
node tests/groqProvider.live.test.js     # live: real Groq calls (requires a provider key)
node tests/streamingRuntime.test.js      # streaming delivery/persistence tests
```
