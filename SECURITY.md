# Security Policy

ARC-AI runs autonomous tools against real accounts — email, messaging, calendar, and outbound web requests — so security reports are taken seriously and handled before public discussion.

## Supported versions

| Version | Supported |
| --- | --- |
| `1.0.x` (latest stable tag) | ✅ |
| `0.x` beta tags | ❌ (historical) |
| `master` | ✅ (development) |

## Reporting a vulnerability

Please **do not open a public issue** for an exploitable finding.

1. Use GitHub's private vulnerability reporting on this repository: **Security → Report a vulnerability** (Security Advisories).
2. If that channel is unavailable, contact the maintainer privately through the GitHub profile listed in the README's *Author* section, including:
   - affected component or endpoint,
   - reproduction steps or a proof of concept,
   - impact assessment (data exposure, abuse of operator-owned accounts, cost/resource abuse, etc.).

You can expect an acknowledgement within a few days. Please allow time for a fix and a coordinated disclosure before publishing details.

## Scope

In scope:

- Authentication, session, and canonical-actor handling (`server/lib/actor.js`, auth middleware/routes).
- Authorization and approval enforcement for tools/capabilities (`server/lib/capabilities/`).
- Workspace and memory isolation (conversations, memories, vector namespaces).
- Server-side voice/vision pipelines and their Socket.IO transports.
- Secret handling, token encryption, and credential storage.
- Tool implementations with external side effects (email, messaging, scraping, code execution).

Out of scope:

- Findings that only affect a deployment's own configuration (weak operator secrets, open cloud buckets, missing provider quotas).
- Denial of service through intentionally expensive but authenticated use without a concrete bypass of the credit/approval controls.
- Issues in third-party providers (Groq, Gemini, Sarvam, Pinecone, MongoDB) — report those upstream.

## Deployment hardening checklist

The README's *Security & Abuse Controls* section documents what the code enforces. Operators additionally need to:

- Put an edge/WAF rate limit in front of guest session creation before promoting a public instance.
- Restrict outbound network egress so scraping and research tools cannot reach private networks or cloud metadata endpoints.
- Run the public demo with dedicated provider and integration accounts (email, WhatsApp, speech) that carry hard spend and volume caps — never personal accounts.
- Rotate the token-encryption key and JWT signing secret if either is exposed, and revoke affected OAuth grants at the provider.
- Keep dependency advisories at zero critical (CI enforces this) and apply high-severity fixes on a schedule.
- Monitor provider dashboards for unexpected spend or quota consumption.

## What is already enforced

- Guest actors are hard-denied consequential/external capabilities by default.
- Consequential capabilities require single-use, TTL-bounded, server-authoritative approval.
- No live credentials are committed; the configuration template contains placeholders only.
- CI blocks on critical dependency advisories and runs a secret scan on every push and pull request.
