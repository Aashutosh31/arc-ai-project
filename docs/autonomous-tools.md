# ARC-AI Autonomous Tools

This document describes the **current** tool system: the provider-independent native registry, external MCP tools, and how tools execute inside the AI pipeline.

---

## Native Tool Registry (23 tools)

`server/tools/index.js` auto-discovers every `{ schema, execute }` module in the tools directory. The registry is **provider-independent** — tools are defined once and exposed to Groq and Gemini; per-provider translation happens only at the provider adapter boundary.

Current registered native tools:

| Category | Tools |
| --- | --- |
| **Communication** | `sendEmail` (Google Apps Script webhook), `sendWhatsAppMessage` |
| **Calendar & time** | `checkCalendar`, `scheduleMeeting`, `getTime`, `createReminder`, `setReminder`, `stopReminder` |
| **Proactive scheduling** | `scheduleJob` (durable cron or one-time job, created paused for review) |
| **Research** | `webSearch`, `getTopNews`, `getWeather`, `scrapeWebsite`, `deepResearchSwarm` |
| **Memory** | `memorize`, `recallMemory`, `storeUserFact` |
| **UI actuation** | `changeTheme`, `openWebsite`, `copyToClipboard`, `playMedia`, `stopMedia` |
| **Computation** | `executeCode` (QuickJS/WASM sandbox) |

> Not every provider is guaranteed identical tool/capability behavior. The registry is neutral; provider-specific behavior lives in the adapters (`server/lib/llm/providers/*`).

---

## External MCP Tools

Signed-in users can connect Model Context Protocol servers from **Settings → MCP / Integrations**. The MCP layer lives in `server/lib/mcp/` and supports:

- **stdio** and **streamable HTTP** transports,
- runtime tool discovery with per-server namespacing (canonical + wire names),
- OAuth-based authorization for remote servers,
- account-scoped configuration; secret **values** stay in the server environment and are never persisted or returned to the client,
- the same capability policy, approval, credit, and observability boundaries as native tools.

MCP tools appear in the same capability discovery surface as native tools (`server/lib/capabilities/discover.js`), tagged with their source so policy and risk classification can treat them distinctly.

---

## Execution Model

1. **Offering tools** — `AIService` passes the native schema set plus any discovered MCP tools into the LLM request.
2. **Tool calling** — if the response contains `toolCalls`, ARC-AI routes to a planner path or an inline path:
   - **Planner path** (`shouldUsePlanner`) — multiple tools or heavy research tools go through `TaskPlanner.createPlan()` + `executePlan()`, with `execution.*` progress events and cancellation.
   - **Inline path** — tools execute sequentially via `TaskExecutor.executeTool()`.
3. **Execution** — `TaskExecutor` charges ARC-AI credits (per-tool cost), packages `{ actor, signal, workspaceId, conversationId }`, and invokes `tool.execute(args, context, socket)`.
4. **Multi-step + follow-up** — tool results are normalized (tool-call continuation chain rebuilt by `buildProviderContinuationMessages`) and **fed back to the model** for a streaming follow-up synthesis pass.
5. **Client actions** — tool results carrying a `clientAction` payload are emitted over `ai:client:action` so the frontend can change the theme, open a URL, copy to clipboard, or control media/reminders.

---

## Recovery (`ToolRecoveryManager`)

- `classifyFailure` → `blocked`, `auth`, `parse`, `transient`, `http_404`, `not_found`, `malformed`, `unknown`.
- Retry (up to 2×, no extra credit) for transient/parse failures.
- Scrape fallback on 404 (alternative URL candidates, then `webSearch`).
- Replan suggestions for unrecoverable failures; `blocked` (credit exhaustion) propagates without retry.

---

## Durable Scheduled Jobs

`scheduleJob` creates a **durable, user-approved job** rather than executing immediately:

- Trigger is either a five-field cron expression or a one-time timestamp, with an IANA timezone.
- Steps are restricted to read or reversible tool calls; the created job starts **paused** so the user can review and activate it in the Jobs panel.
- The scheduler runs jobs within their stored permission scope, records run history, and emits success/failure notifications.
- Jobs are owner-scoped and workspace-scoped; guest sessions cannot create or inspect them.

---

## Autonomous Capabilities at a Glance

- **Live web research** — `webSearch`, `getTopNews`, `getWeather`, `scrapeWebsite` (Cheerio), `deepResearchSwarm`.
- **Proactive scheduling** — natural-language meeting/reminder parsing, durable cron/one-time jobs, and run notifications.
- **WhatsApp automation** — `sendWhatsAppMessage` (driven by the WhatsApp provider, `server/providers/whatsapp/`).
- **Email / webhooks** — `sendEmail` via the Google Apps Script webhook (SMTP-bypass design).
- **UI actuation** — `changeTheme`, `openWebsite`, `copyToClipboard`, `playMedia`, `stopMedia`.
- **Code sandboxing** — `executeCode` runs in a QuickJS WebAssembly sandbox (no `vm2`).
- **External tools** — user-configured MCP servers discovered and executed under the same governance.

---

## Tooling Runtime Notes

- streaming-compatible tool execution
- interrupt-safe execution lifecycle
- approval-gated consequential actions
- Socket.IO realtime UX continuity
- modular registration: adding a native tool = one file in `server/tools/`

---

## Relations

- Provider/capability model: [`llm-providers.md`](./llm-providers.md)
- Streaming/persistence runtime: [`architecture-and-runtime.md`](./architecture-and-runtime.md)
