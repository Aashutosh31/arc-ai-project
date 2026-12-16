<div align="center">
  
<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

<table>
  <tr>
    <td align="center" bgcolor="#0d0221">
      <img src="https://img.shields.io/badge/●_REC-LIVE_DEMO-ff2ee6?style=flat-square&labelColor=0d0221" />
      <img src="https://img.shields.io/badge/ARC--AI-Autonomous_Agent-00fff5?style=flat-square&labelColor=0d0221" />
      <img src="https://img.shields.io/badge/STREAM-Socket.IO-39ff14?style=flat-square&labelColor=0d0221" />
    </td>
  </tr>
  <tr>
    <td bgcolor="#0d0221">
      <video
        src="https://github.com/user-attachments/assets/1cbb426e-0b8f-4693-aa6d-e161b94e9a20"
        width="100%"
        controls
        muted
        loop
        playsinline>
      </video>
    </td>
  </tr>
  <tr>
    <td align="center" bgcolor="#0d0221">
      <sub><code>voice ▸ vision ▸ tools ▸ memory ▸ realtime</code></sub>
    </td>
  </tr>
</table>

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:ff2ee6,50:b026ff,100:00fff5&height=3" width="100%"/>


<h1>🤖 ARC-AI: Autonomous Real-time Conversational Agent</h1>

<p><strong>A MERN-stack, provider-agnostic AI workspace with conversational voice, live vision, autonomous tool execution, memory, and realtime streaming.</strong></p>

<img src="https://img.shields.io/badge/LLM--ROUTER-Groq%20%7C%20Gemini-00fff5?style=for-the-badge&labelColor=0d0221&color=00fff5" />
<img src="https://img.shields.io/badge/VOICE-Half--Duplex%20Advanced%20Voice-b026ff?style=for-the-badge&labelColor=0d0221&color=b026ff" />
<img src="https://img.shields.io/badge/TOOLS-23--Tool%20Registry-ff2ee6?style=for-the-badge&labelColor=0d0221&color=ff2ee6" />
<img src="https://img.shields.io/badge/STREAMING-Socket.IO%20Real--time-39ff14?style=for-the-badge&labelColor=0d0221&color=39ff14" />

[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/Aashutosh31/badge.svg)](https://hub.xerj.org/contributors/Aashutosh31)

<br/><br/>

<a href="https://arc-ai-project.vercel.app/" target="_blank">
  <img width="100%" alt="ARC-AI Demo" src="https://github.com/user-attachments/assets/1909f748-1afe-421f-8fda-ad26440b2f2b"/> 



</a>

<p><strong>🔗 Click the image to try the Live Application</strong></p>

<p>
  <a href="https://arc-ai-project.vercel.app/"><img src="https://img.shields.io/badge/Live-Demo-0d0221?style=for-the-badge&logo=vercel&logoColor=00fff5&labelColor=0d0221&color=00fff5" /></a>
  <a href="https://github.com/Aashutosh31/arc-ai-project"><img src="https://img.shields.io/badge/Source-Code-0d0221?style=for-the-badge&logo=github&logoColor=ff2ee6&labelColor=0d0221&color=ff2ee6" /></a>
</p>

</div>
<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🚀 Overview

**ARC·AI (Autonomous Real-time Conversational AI)** is a persistent, workspace-scoped AI assistant — one place where conversational voice, live vision, long-term memory, and real autonomous action run on the same runtime. It is built for work that outlives a single prompt: a workspace keeps its own conversations, memories, and executions, and the assistant can see what you show it, remember what matters, and act on your behalf.

A conventional chatbot is a stateless request/response loop — you ask, it answers, and the context resets. ARC-AI runs the full loop inside an isolated workspace instead: **perceive (voice/vision) → route by capability → execute tools → retrieve workspace memory → stream the reply**, with every step authenticated to the same actor and scoped to the same workspace.

### Core capabilities

- **Conversational voice with barge-in** — a half-duplex turn-based voice model with interruption, streaming speech-to-text, and streaming text-to-speech.
- **Live vision & multimodal routing** — the current webcam frame is captured at utterance time and routed only to a multimodal-capable provider.
- **Workspace-scoped memory** — semantic (Pinecone) plus structured (MongoDB) retrieval, isolated per workspace and never shared across workspaces.
- **23 autonomous tools + external MCP tools** — web research, calendar/email/reminders, durable scheduled jobs, media, UI actuation, and ECMAScript (QuickJS/WASM) code sandboxing through a provider-independent registry, plus user-connected MCP servers discovered at runtime.
- **Durable scheduled jobs** — natural-language scheduling creates paused, reviewable cron or one-time jobs with run history and success/failure notifications; jobs execute only within their approved read/reversible tool scope.
- **Approval-gated actions** — consequential capabilities require a single-use, time-limited, server-authoritative approval bound to the initiating actor.
- **Multi-provider AI orchestration** — capability-based routing across **Groq** and **Gemini** with automatic fallback, never silently degrading a multimodal request to a text-only model.
- **Realtime streaming** — Socket.IO chunk delivery with zero artificial delay by default and persistence that never blocks the stream.

**Try it:** [live application](https://arc-ai-project.vercel.app/) · **Source:** [GitHub](https://github.com/Aashutosh31/arc-ai-project) · **Deep dives:** [`docs/`](docs/)

### 🎥 Main Showcase Demo

▶️ **[Watch the Full YouTube Demo](https://www.youtube.com/watch?v=jt7q8v5KsrU)**

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🧭 High-Level Architecture

```
User
 ↓
Text / Voice / Vision
 ↓
Client (React + Vite)
 ↓
Socket.IO  /  REST (Express)
 ↓
Authentication → canonical actor { type: user|guest, id }
 ↓
AIService (orchestration)
 ↓
LLMRouter
 ├── Groq (primary, text/tools/streaming)
 └── Gemini (multimodal, voice STT/TTS, vision, fallback)
 ↓
Tool Registry / Memory (Pinecone + MongoDB) / Workspace / Task Execution
 ↓
Streaming Runtime (Socket.IO chunks, zero artificial delay)
 ↓
Text + TTS (server speech: Sarvam streaming with Gemini fallback, or browser speechSynthesis)
 ↓
Client
```

Deep dives live in **[`docs/`](docs/)**:

- [`docs/architecture-and-runtime.md`](docs/architecture-and-runtime.md) — request lifecycle, streaming, workspaces, persistence.
- [`docs/llm-providers.md`](docs/llm-providers.md) — LLMRouter, providers, capabilities, fallback.
- [`docs/advanced-voice.md`](docs/advanced-voice.md) — Advanced Voice state machine, STT/TTS paths, configuration.
- [`docs/vision-and-multimodal.md`](docs/vision-and-multimodal.md) — live webcam vision and multimodal routing.
- [`docs/autonomous-tools.md`](docs/autonomous-tools.md) — the 23-tool registry, MCP tools, and execution model.
- [`docs/memory-and-rag.md`](docs/memory-and-rag.md) — memory learning and workspace-scoped retrieval.
- [`docs/isolated-workspaces.md`](docs/isolated-workspaces.md) — workspace isolation and ownership.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🔐 Identity & Authentication

ARC-AI is **provider-agnostic at the identity layer**: every login method resolves to one canonical actor shape — `{ type: 'user' | 'guest', id: string }` — at the auth boundary (`server/lib/actor.js`).

- **Guest sessions** — instant one-tap access (`POST /api/auth/guest`). Guests get a `guest_<uuid>` id, a starter credit balance, and a scoped conversation history. Guests do **not** own workspaces and do **not** persist long-term memory (no `AIMemory`/`UserFact` documents, no vector writes).
- **Google authentication** — OAuth sign-in (`GET /api/auth/google/*`), usable to create or link a Google identity, with Google Calendar connection for real users.
- **Email/password** — classic register/login with JWT.
- **REST + Socket.IO identity consistency** — the same canonical actor is set on Express requests (`req.actor`) and Socket.IO sockets (`socket.actor`), so a voice command over the socket and a REST `/api/conversations` call always resolve to the same identity.
- **Workspace ownership model** — `Workspace.owner` is an **ObjectId reference to a real user**. Guests auto-resolve to `null` workspace scoping. ObjectId-typed ownership collections (`Workspace.owner`, `AIMemory.userId`, `UserFact.userId`) only ever reference real users.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🧠 LLM Architecture

ARC-AI is powered by a capability-aware **`LLMRouter`** (`server/lib/llm/LLMRouter.js`) over a provider plugin registry:

| Provider | Text | Streaming | Tools | Multimodal (images) |
| --- | --- | --- | --- | --- |
| **Groq** (primary) | ✅ | ✅ | ✅ | ❌ `openai/gpt-oss-120b` is text-only via the OpenAI-compatible endpoint |
| **Gemini** | ✅ | ✅ | ✅ | ✅ |

- **Current primary provider:** Groq
- **Current primary model:** GPT-OSS 120B
- **Default routing (auto):**
  - reasoning / tool orchestration / long context → **Groq** (else Gemini)
  - **multimodal / any image attachment → Gemini** (Gemini stays important because Groq GPT-OSS 120B is text-only)
  - lightweight / memory compression → **Groq** (else Gemini)
  - default → **Groq** (else Gemini)
- **Fallback** is capability-aware: providers that cannot handle a request (e.g. Groq on an image request) are excluded from the cascade, both up-front and mid-stream.
- Provider selection is **configuration-driven**: the primary provider can be pinned, or a single provider forced, and per-provider models can be overridden.

### Model configuration

Provider choice, model defaults, fallback pinning, and the optional streaming-delay knob are read from the environment at startup. Exact variable names, defaults, and accepted values are documented in [`.env.example`](.env.example).

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🛠️ Tool System

ARC-AI maintains a **provider-independent, convention-based tool registry** (`server/tools/index.js`) that auto-discovers any `{ schema, execute }` module in the tools directory. The current registry exposes **23 built-in tools**:

- **Communication:** `sendEmail` (Google Apps Script webhook), `sendWhatsAppMessage`
- **Calendar & time:** `checkCalendar`, `scheduleMeeting`, `getTime`, `createReminder`, `setReminder`, `stopReminder`
- **Proactive scheduling:** `scheduleJob` (durable cron or one-time job, created paused for review)
- **Research:** `webSearch`, `getTopNews`, `getWeather`, `scrapeWebsite`, `deepResearchSwarm`
- **Memory:** `memorize`, `recallMemory`, `storeUserFact`
- **UI actuation (client action):** `changeTheme`, `openWebsite`, `copyToClipboard`, `playMedia`, `stopMedia`
- **Computation:** `executeCode` (QuickJS/WASM sandbox)

**External MCP tools.** Signed-in users can connect Model Context Protocol servers from **Settings → MCP / Integrations** (stdio or streamable HTTP). Each connection's tools are discovered at runtime and exposed to the model alongside native tools — through the same capability policy, approval, credit, and observability boundaries. MCP configuration is account-scoped and secret values stay server-side.

**Tool calling flow:**

1. The model is offered the full tool schema list (`getSchemas()`).
2. When the response contains `toolCalls`, ARC-AI decides between a **planner path** (multi-step autonomous execution via `TaskPlanner`) or an **inline path** (sequential tools via `TaskExecutor`).
3. Each tool runs through `TaskExecutor`, which charges ARC-AI credits, packages the execution context (actor, workspace, conversation, abort signal), and invokes `tool.execute(args, context, socket)`.
4. Tool results are normalized per provider (tool-call continuation chain rebuilt by `buildProviderContinuationMessages`) and **fed back to the model** for a follow-up synthesis pass.
5. `clientAction` results are emitted back to the frontend so the UI can act (theme change, open URL, clipboard, media).

Failures route through `ToolRecoveryManager` (retry for transient/parse errors, scrape-fallback on 404s, replan suggestions). Tools are defined once and work across Groq and Gemini — not every provider is guaranteed identical tool behavior, but the registry itself is provider-neutral.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🎤 Advanced Voice Mode

Voice interaction is **conversational and half-duplex** (one direction at a time). It is governed by an explicit state machine (`client/src/utils/voiceInteractionMachine.js`):

```
idle → listening → processing → speaking → listening → …
```

- **During `speaking`:** the microphone is disabled, and ARC can never transcribe its own speech.
- **Barge-in:** one tap while ARC is speaking stops audio + generation immediately and returns to `listening` (the mic re-arms).
- During `listening`, TTS playback must not be active — a clean conversational boundary.

**Voice input (STT)** is feature-detected, not assumed:

- **Streaming server STT (primary)** — the mic feeds an input `AudioWorklet` that resamples to PCM16-LE mono 24 kHz and emits 100 ms frames; frames stream over the authenticated Socket.IO connection and the server transcribes via **Sarvam realtime** (`saaras:v3-realtime`, default) with Gemini unary as fallback. Interims arrive while you speak; a trailing-silence `commit()` yields one deterministic final.
- **Native path (legacy)** — browsers exposing `SpeechRecognition`/`webkitSpeechRecognition` (continuous, interim results).
- **Server-STT blob fallback (legacy)** — browsers without native recognition use `MediaRecorder` + `POST /api/voice/transcribe` (Gemini, charges 1 ARC-AI credit).
- **VAD / silence detection** — server-endpointed (Sarvam) plus client RMS-based voice activity detection on the raw audio spectrum; a trailing silence (~1.5 s) submits the utterance; a 60 s cap per utterance.
- **Turn/session guards and stale-callback protection** — each listening cycle gets a unique turn id; late callbacks carrying a stale turn are discarded.
- **Live vision integration** — with the camera enabled, the current frame is captured at utterance finalization and attached to the voice command.
- **Detected-language feedback** — Sarvam reports the utterance language + confidence per final; it is echoed to the client and used to pick the reply voice language (mapped deterministically, unsupported codes fall back to `en-IN`).

**Crucially: voice input ≠ voice output.** Input and output use separate engines (see below). Not all browsers use the same STT implementation; capability detection decides.

## 🔊 Text-to-Speech (TTS)

- **Streaming server TTS (primary)** — one continuous synthesis session per assistant reply. LLM deltas are chunked into semantic sentences (~480 chars, compassionate to prosody) and streamed as binary PCM16-LE mono 24 kHz over the authenticated Socket.IO connection (`voice:tts:start/audio/end/error/cancel`) with an `AudioWorklet` ring-buffer playback engine (`VoiceAudioEngine`). Default provider **Sarvam `bulbul:v3`**, with server Gemini speech as the configured fallback.
- **Fallback path — browser speech synthesis** (`speechSynthesis`): sentence-based queued playback via `useTextToSpeech` (clean text, split on sentence/clause boundaries, natural-voice preference, Firefox resume guard). Used only when no server provider key is configured.
- Server TTS is configuration-driven (provider, model, speaker, language); the exact variables and defaults live in [`.env.example`](.env.example).
- A per-response `ai:tts:mode` event tells the client which path to use, so browser and server voice never double-play.
- **Interruption/flush (barge-in):** stopping generation flushes the audio queue and cancels the server session; a final `ai:tts:audio:stop` event clears pending audio.
- **Browser limitations:** autoplay policies require a user gesture before audio starts.

> **Validation status:** the streaming voice runtime (Sarvam + Gemini + mock providers) is covered by headless unit suites (`server/tests/voiceRuntime.test.js`, `voiceStt.test.js`, `ttsService.test.js`, `sttServiceSarvam.test.js`, `sarvamLanguage/audio/stt/tts.test.js`). A local browser-acceptance harness (`.tmp-voice-e2e/`, not committed) supports real headless Firefox/Chromium runs (`run-acceptance.js [browser] [mock|gemini]` and `run-acceptance-real.js [browser] [mock|gemini|sarvam]`). Legacy base64-WAV server TTS remains for old clients; new builds always use the streaming path when a provider key is present.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## ⚡ Streaming

- Providers stream tokens; `StreamingRuntime` relays chunks to the client over **Socket.IO** (`ai:tts:response:chunk`).
- **Zero artificial delay by default** — no artificial per-chunk delay unless an operator explicitly configures one to simulate a typing effect.
- **Persistence is decoupled from per-chunk delivery** — background callbacks (DB writes, vector upserts) never gate socket delivery and can never break it.
- **Interruption/finalization** — every stream ends with an `isFinal` terminal event; `ai:stream:stop` aborts in-flight generation and cleanup is idempotent (the UI can never get "stuck streaming").
- Latency-sensitive behavior is covered by a regression test (`server/tests/streamingRuntime.test.js`). Specific production latency numbers are not claimed here.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 👁️ Vision

- **Live webcam input** — `LiveVisionCamera` streams the camera into the UI and captures the current frame (base64 JPEG) when the user speaks or submits a command.
- The captured frame is attached to the command payload (`ai:stt:final`) and **routed to a multimodal-capable provider (Gemini)** by the LLMRouter.
- Multimodal requests never silently fall through to a text-only provider; if none is available, a clean error is returned.

## 🧠 Memory & RAG

- **Memory learning** — after each successful exchange ARC may write an `AIMemory` record and upsert a Pinecone vector (semantic + structured memory, workspace-scoped).
- **Retrieval** — `WorkspaceContextManager` merges long-term (semantic + structured keyword search) and short-term (recent conversation) context with recency weighting and duplicate suppression.
- **Guest limitation** — guest sessions do **not** write or retrieve long-term memory; they get no `AIMemory`/`UserFact`/vector results and only hold conversation-scoped state.
- **Workspace-aware behavior** — memory and search are scoped to the active workspace (Pinecone namespaces `workspace_<id>`), and search results are never cross-workspace.

## 💳 Credits

ARC-AI has its own **application-level credit system** (`server/services/creditService.js`). This is an internal per-user usage / anti-abuse mechanism, **entirely separate from provider billing**:

| Concept | What it is |
| --- | --- |
| **ARC-AI Credits** | Internal per-user balance. 1 credit per AI request, tool-specific costs, 1 credit per server voice transcription. Refilled/upgraded by signing in. Guests start lower than signed-in users. |
| **Provider billing** | Your Gemini / Groq API account billing and quotas. |

No secrets or implementation details are exposed here — the system simply decouples product usage accounting from provider API costs.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🔐 Security & Abuse Controls

This section documents controls that exist in the code today — it is not a hardening wishlist.

| Control | Implementation |
| --- | --- |
| **Guest capability gating** | Guest actors are hard-denied by default for external, consequential, and heavy capabilities: web search, scraping, deep research, email, WhatsApp, meeting scheduling, code execution, and long-term memory writes. The policy is server-authoritative and seeded even on an unconfigured deployment. |
| **Approval workflow** | Consequential capabilities require a server-authoritative approval bound to the initiating actor and socket. Approvals are single-use, TTL-bounded, and re-validated immediately before execution, failing closed if authority was revoked. |
| **Workspace isolation** | Conversations, memories, and executions are actor- and workspace-scoped; vector memory uses a per-workspace namespace. |
| **Identity boundary** | Every auth method resolves to one canonical actor for both REST and Socket.IO; guests never own workspaces or persist long-term memory. |
| **Usage accounting** | Per-actor credit balances cap AI requests, tool calls, and server-side transcription independently of provider billing. |
| **Browser & transport hardening** | The production frontend sends CSP, HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and COOP headers (`client/vercel.json`); the API enforces an explicit CORS allowlist and bounded JSON bodies. |
| **Secrets handling** | No live credentials are stored in this repository; the OAuth token-encryption key is required at startup (fail-fast); the tracked template contains placeholders only. |
| **Supply chain & leak detection** | CI blocks on critical dependency advisories for both packages, reports high-severity advisories, and runs a TruffleHog secret scan on every push and pull request. |

**Known limits — read before promoting a public instance:**

- Guest session creation is **not** per-IP rate-limited in the application. Front a public deployment with an edge/WAF rate limit before inviting broad traffic.
- `scrapeWebsite` and `deepResearchSwarm` fetch user-requested URLs without private-IP or egress filtering. Restrict outbound network egress at the infrastructure layer.
- `executeCode` enforces a 1.2 s interrupt and a code-size cap, but not a hard memory cap.
- Consequential integrations act through operator-owned identities (email, WhatsApp). Run public deployments on dedicated accounts with spend and volume caps.
- Automated browser/voice QA is not part of CI; treat voice and microphone flows as manually verified.

Responsible disclosure: see [`SECURITY.md`](SECURITY.md).

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🖥️ Browser Automation

- **WhatsApp automation** uses `puppeteer-core` + a system-installed Chromium (configurable through the environment’s browser-binary override). Headless browsers are idle-reaped after inactivity to preserve memory.
- The Docker image installs Chromium + all required libraries so WhatsApp/Puppeteer run inside containers (see [`docs`](docs/) and `server/RAILWAY_DOCKER_NOTES.md`).
- There is **no general-purpose server-side browser-automation tool** beyond the WhatsApp integration; user-facing "open website / play media / change theme" behaviors are delivered as client-side actions over the socket, not headless browsing.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 💻 Tech Stack

<div align="center">

<img src="https://skillicons.dev/icons?i=react,vite,nodejs,express,socketio,mongodb&theme=dark" />

</div>

<br/>

| Category | Technologies |
| --- | --- |
| **Frontend** | React, Vite, styled-components, Web Speech API (SpeechRecognition + speechSynthesis), Socket.IO client |
| **Backend** | Node.js, Express.js, Socket.IO, cron-parser (durable job scheduling) |
| **Database** | MongoDB (Mongoose), Pinecone (Vector RAG), Gemini embeddings |
| **AI / ML Runtime** | Groq (GPT-OSS 120B via OpenAI-compatible API), Gemini |
| **Sandboxing** | quickjs-emscripten (WebAssembly code execution) |
| **Infrastructure** | Google Apps Script (email webhook), Google OAuth, Docker, Vercel (frontend) |

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 📦 Configuration

Configuration is documented in one authoritative place: the environment template (`.env.example`). A copy is provided at the repository root and in `server/`; the backend reads the `server/` copy. Copy it, replace every placeholder with your own value, and never commit the resulting `.env` files.

| Group | What it covers | Required |
| --- | --- | --- |
| Runtime | server port, allowed frontend origin, database connection, JWT signing secret | Yes |
| LLM providers | at least one provider key, plus optional primary/fallback pinning and model overrides | One key |
| Provider identities | Google OAuth client credentials and the key used to encrypt stored provider tokens | Yes |
| Memory | vector-store credentials and index name | For RAG memory |
| Voice (optional) | speech-to-text / text-to-speech provider selection, keys, voices, and languages | No |
| Integrations (optional) | email webhook, messaging session persistence, browser binary overrides | No |

The frontend build reads its API and app URLs from the client environment template.

The token-encryption key is **mandatory**: the server fails fast at startup if it is missing. Every value in the template is a placeholder — this repository never stores live credentials.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## ⚙️ Local Setup

### Prerequisites

- Node.js (LTS)
- A MongoDB cluster and its connection string
- A Groq and/or Gemini API key (at least one is required)
- Vector-store credentials for RAG memory (optional if you skip memory features)
- Google OAuth credentials and the mandatory token-encryption key

### 1. Clone the Repository

```bash
git clone https://github.com/Aashutosh31/arc-ai-project.git
cd arc-ai-project
```

### 2. Backend Configuration

```bash
cd server
npm install
cp .env.example .env
```

Fill in `.env` using the comments in the template: at minimum the database connection string, a JWT signing secret, one LLM provider key, and the **mandatory** token-encryption key (generate a long random value). The server fails-fast on startup if the encryption key is missing.

Start the development server:

```bash
npm run dev
```

### 3. Frontend Configuration

```bash
cd ../client
npm install
```

If the backend runs somewhere other than `http://localhost:5000`, create a client environment file from its template and point it at your backend URL. Then:

```bash
npm run dev
```

### 4. Self-Hosting with Docker

The backend is packaged in `server/Dockerfile` (Node 20 + system Chromium for WhatsApp/Puppeteer). `server/docker-compose.yml` uses host networking and a relative, portable bind mount for WhatsApp session persistence.

```bash
cd server
cp .env.example .env      # configure API keys
docker compose up --build
```

The backend listens on `http://localhost:5000`. See `server/RAILWAY_DOCKER_NOTES.md` for Railway-specific notes. The frontend is deployable on **Vercel** (SPA rewrites + security headers are already in `client/vercel.json`).

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🧪 Testing

Tests use a framework-free `assert`-based harness and run with `node`; each package exposes an aggregate `npm test` script (the server also has an explicit runner). Individual suites can be run directly.

```bash
# Server
cd server
npm test                                   # aggregate runner
node tests/proactiveJobs.test.js           # durable job scheduling
node tests/approvalStore.test.js           # single-use / TTL approvals
node tests/mcpGateRouting.test.js          # MCP tool gating and routing
node tests/streamingRuntime.test.js        # streaming delivery / non-blocking persistence
node tests/ttsService.test.js              # TTS segmentation and audio framing
node tests/groqProvider.live.test.js       # LIVE integration of the Groq provider (needs a provider key)

# Client
cd ../client
npm test                                   # approval UI + voice state + voice runtime suites
```

| Kind | Coverage |
| --- | --- |
| **Unit / integration tests** | Provider contract, routing and fallback, streaming runtime, TTS logic, voice state machine, capability policy and approvals, idempotency, workspace ownership, memory layers, MCP gate routing, proactive jobs |
| **Mock tests** | Groq provider request/response lifecycle against a mocked OpenAI client (no network) |
| **Live API tests** | Real Groq calls, skipped unless a provider key is configured |
| **Mongo-backed tests** | Opt-in via the server's Mongo test script; require a reachable database |
| **Manual browser QA** | Voice recognition/TTS/microphone flows are **not** automated — no live-browser testing has been performed in CI |

CI (`.github/workflows/ci.yml`) runs lint/typecheck, the client build, client and server test suites, a blocking critical-severity dependency audit with high-severity advisories reported, and a TruffleHog secret scan on every push and pull request.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 🆘 Troubleshooting

- **Provider key not configured** — configure at least one LLM provider key. The router error names the key pattern it expects.
- **Provider quota / rate limit** — the router classifies 429/quota errors as transient and retries the fallback provider automatically. Raised quotas on the provider account resolve it.
- **Unsupported multimodal provider** — image requests must land on Gemini; text-only providers are excluded from the fallback cascade and a clear "no multimodal-capable provider" error is returned.
- **Browser microphone permission** — ARC-AI requests `getUserMedia` with echo cancellation/noise suppression; a `NotAllowedError` means permission was denied in the browser/OS. Re-enable from site settings.
- **Browser SpeechRecognition unavailable** — the client falls back to `MediaRecorder` + server transcription (`POST /api/voice/transcribe`).
- **Server STT unavailable** — transcription requires a configured server speech key (primary or fallback); if unconfigured, typing still works and browsers with native recognition are unaffected.
- **Server TTS unavailable** — streaming TTS requires a configured server speech key; the client falls back to browser `speechSynthesis` while it remains unconfigured.
- **TTS autoplay restrictions** — browsers block audio without a prior user gesture; interact with the app once (click/tap) before relying on voice replies.
- **Stale guest-session recovery** — the frontend validates cached guest tokens on load; on rejection it clears the stale session and mints a fresh one automatically.
- **Conversation/workspace mismatch** — conversations are actor- and workspace-scoped. Cross-actor access 404s; if a conversation seems to "disappear," confirm the correct workspace is active.
- **Docker/Chromium startup problems** — the image installs Chromium and its libraries; `docker-entrypoint.sh` auto-detects the binary. Override the browser binary path in the environment if Puppeteer still can't find an executable, and ensure adequate RAM for headless Chromium.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## ✨ Current Runtime Highlights

The runtime is built around identity correctness, workspace isolation, proactive autonomy, and honest failure handling:

- **Canonical actor identity** — every auth method (guest, Google, local) resolves to a single `{ type, id }` actor shared by REST and Socket.IO.
- **Workspace isolation** — conversations, memories, executions, and scheduled jobs are strictly workspace- and actor-scoped.
- **Durable scheduled jobs** — natural-language job creation, paused-for-review activation, cron/one-time triggers, run history, and success/failure notifications.
- **Approval-gated capabilities** — consequential actions require single-use, TTL-bounded approval that is re-validated immediately before execution.
- **External MCP tools** — account-scoped MCP server connections discovered at runtime and governed by the same policy and approval layer as native tools.
- **Persistent personal context** — layered long-term and conversation context merged with recency weighting and duplicate suppression.
- **Durable plan resume** — multi-step plans and their history survive reconnects instead of restarting from scratch.
- **Truthful provider error classification** — provider failures are normalized and reported with model/key diagnostics, never masked or misleading.
- **Malformed Unicode sanitization** — lone surrogates are normalized before hitting provider request bodies.
- **Generation terminal-state fixes** — streams and abort paths always settle (idempotent finalization/cleanup), so the UI cannot get stuck.
- **Non-blocking persistence** — database and vector writes never gate socket delivery.
- **Advanced Voice half-duplex state machine** — explicit conversational turn state machine with barge-in, silence detection, and stale-callback protection.

Historical release notes remain in the `docs/` index (`docs/isolated-workspaces.md`, `docs/v1.0.0-RELEASE.md`).

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## ⚠️ Attribution Required

This project is open-source under the MIT License. You are free to use, modify, and distribute this code. However:

* You **MUST** provide proper credit to the original author.
* You **MUST** include a link to this repository.
* You **MUST NOT** claim this project as your own work.

## 📝 License

This project is licensed under the MIT License.

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

## 👨‍💻 Author & Original Creator

**Aashutosh Bairagi**
*Built ARC-AI from scratch (architecture, backend, agent system, RAG pipeline, UI actuation). First published with live demo and deployment.*

* 🔗 **GitHub:** [Aashutosh31](https://github.com/Aashutosh31)
* 🔗 **LinkedIn:** [Aashutosh Bairagi](https://www.linkedin.com/in/aashutosh-bairagi-559aa530b/)
* 🐦 **Twitter/X:** [@Aashutosh_dev31](https://x.com/Aashutosh_dev31)

> *If you are viewing this project elsewhere, verify the original source here.*

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:00fff5,50:b026ff,100:ff2ee6&height=3" width="100%"/>

⭐ If you found this project interesting, consider starring the repo!

<div align="center">
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:ff2ee6,50:b026ff,100:00fff5&height=120&section=footer" width="100%"/>
</div>
