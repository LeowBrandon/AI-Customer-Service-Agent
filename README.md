# AI Customer Service Agent

A production-shaped AI support desk: multi-turn conversations grounded in a FAQ knowledge base, structured intent recognition, a deterministic human-escalation policy, persistent transcripts, and an operations console for transcripts, the escalation queue and customer satisfaction.

**Live deployment:** https://wbapp-ditpuagzo07ojb9libce5r.apps.workbuddy.host/?sharecode=A34R4MK3KK
**Operations console:** same host + `/admin` — passcode `northwind-ops-2026` (demo only, change `ADMIN_PASSCODE` for real use)

![Customer chat](docs/screenshots/02-chat-answer.png)

---

## Table of contents

- [What this is](#what-this-is)
- [Screenshots](#screenshots)
- [Feature tour](#feature-tour)
- [Architecture](#architecture)
- [How a turn is processed](#how-a-turn-is-processed)
- [Intent recognition](#intent-recognition)
- [FAQ retrieval](#faq-retrieval)
- [Escalation policy](#escalation-policy)
- [Data model](#data-model)
- [API reference](#api-reference)
- [Running locally](#running-locally)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Verification log](#verification-log)
- [Limitations and production hardening](#limitations-and-production-hardening)
- [Project structure](#project-structure)

---

## What this is

Most "AI chatbot" demos stop at `fetch(LLM)`. This one is built like a support system:

| Requirement | How it is implemented |
|---|---|
| Multi-turn conversations | Server-side transcript; the last 10 turns are replayed into the model context on every call. Reload the page and the thread resumes from the session key in `localStorage`. |
| FAQ knowledge base retrieval | BM25 over a 20-article knowledge base (question + curated keywords + category), with phrase boosting and a relevance threshold. The matched articles are injected into the system prompt as the **only** permitted source of policy facts. |
| Automated intent recognition | A separate low-temperature JSON-mode call returns intent, confidence, sentiment, urgency, `wants_human` and extracted entities (order id, product, amount). |
| Automatic human escalation | A deterministic 9-rule policy evaluated in code — not by the model. Produces a ticket id, a priority and an audit reason. |
| Persistent conversation history | Every user and assistant message is written to SQLite before/after generation, together with intent, confidence, sources, latency and token usage. |
| Admin dashboard | KPI cards, volume and escalation trend, intent mix, CSAT distribution, escalation triggers, searchable transcript table, transcript drawer, escalation queue with assignment, and a knowledge-base editor. |
| Cloud storage | All state lives on the deployed server (SQLite in WAL mode, `data/support.db`). Nothing is kept in `localStorage` except the opaque session key. |
| LLM integration | DeepSeek `deepseek-chat` through its OpenAI-compatible endpoint, streamed to the browser over SSE. The API key stays server-side. |

The customer-facing agent is called **Ada** and the fictional retailer is **Northwind Audio**, an audio-hardware store. All seeded conversations are synthetic demo data.

---

## Screenshots

### 1. Customer chat — first load

![Chat hero](docs/screenshots/01-chat-hero.png)

The hero exposes four real starting points. The right-hand **live agent trace** panel is not decoration: it renders exactly what the pipeline did with the message — retrieval hits with relevance, the classified intent and its confidence, and every escalation rule with a pass/fail state.

### 2. A grounded answer

![Grounded answer](docs/screenshots/02-chat-answer.png)

Every assistant turn carries its intent, confidence, latency and the FAQ articles it was allowed to use. The answer is constrained to the knowledge base: the model is explicitly forbidden from inventing order states, dates or refund amounts, and it says so when it cannot verify something.

### 3. Automatic escalation

![Escalation](docs/screenshots/03-chat-escalation.png)

The customer asks for a manager on a delayed express order. The policy fires on `human_requested`, creates ticket `ESC-1005` at **high** priority, flips the conversation to `escalated`, and the reply changes shape: it acknowledges the handoff, states that context is attached, and refuses to promise an outcome it cannot deliver.

### 4. Satisfaction capture

![CSAT](docs/screenshots/04-chat-csat.png)

A rating is written back to the conversation and immediately feeds the dashboard. A score of 1–2 on a conversation that had no human involved creates an escalation automatically.

### 5. Operations console — overview

![Overview](docs/screenshots/06-admin-overview.png)

Containment rate (AI-only resolution), satisfaction, average answer time, volume vs. escalations, intent mix, CSAT distribution and the reasons the bot handed over.

### 6. Transcript review

![Conversations](docs/screenshots/07-admin-conversations.png)

Filter by status, intent or free-text search across name, email, id and intent.

### 7. Transcript drawer with escalation controls

![Transcript drawer](docs/screenshots/08-admin-transcript.png)

Full transcript with per-message confidence and latency, the escalation reason, and controls to assign and resolve the ticket.

### 8. Escalation queue

![Escalation queue](docs/screenshots/09-admin-escalations.png)

Oldest first, with priority, age, and the exact reason the handoff happened.

### 9. Knowledge-base editor

![Knowledge base](docs/screenshots/10-admin-knowledge-base.png)

Articles created or edited here are re-indexed immediately — the next customer message retrieves against the new corpus without a restart.

---

## Feature tour

**Customer side**

- Streaming answers (SSE), token by token, with a typing indicator that narrates the pipeline stage.
- Intent chip + confidence bar + latency + source pills on every answer.
- Quick-topic chips, starter questions and follow-up suggestions.
- Human handoff via the header button or simply by asking.
- CSAT card with optional free-text note.
- Conversation resumes after reload; "New chat" starts a clean session.
- Mobile layout collapses to a single column.

**Operator side**

- Passcode-gated console with an 8-hour HMAC session token.
- KPIs: conversations, AI containment, satisfaction, average answer time.
- 7/14/30-day range switch.
- Conversation search + status/intent filters + pagination.
- Transcript drawer with escalation assignment and resolution.
- Knowledge-base CRUD.
- Auto-refresh of the queue badge.

**Engineering**

- Zero runtime dependencies: `node:http`, `node:crypto`, `node:sqlite`. No build step, no bundler.
- Storage driver abstraction: SQLite when `node:sqlite` exists, otherwise a portable atomic-write JSON store. One repository layer, two drivers, identical semantics.
- Rate limiting per IP on chat (60/hour) and admin login (8 per 10 minutes).
- Graceful degradation: if the LLM key is missing or the upstream fails, the agent answers from the knowledge base with the offline composer and the UI says so.

---

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        A[Chat UI<br/>public/js/chat.js]
        B[Ops console<br/>public/js/admin.js]
    end

    subgraph Node["Node.js server (single port)"]
        C[HTTP router<br/>server/index.js]
        D[Pipeline<br/>server/pipeline.js]
        E[BM25 retrieval<br/>server/retrieval.js]
        F[LLM client<br/>server/llm.js]
        G[Repository<br/>server/store.js]
        H[Analytics<br/>server/analytics.js]
    end

    subgraph Data
        I[(SQLite WAL<br/>data/support.db)]
        J[(JSON fallback<br/>data/support.json)]
    end

    K[DeepSeek API<br/>OpenAI-compatible]

    A -->|POST /api/chat · SSE| C
    B -->|/api/admin/* · Bearer| C
    C --> D
    D --> E
    D --> F
    D --> G
    C --> H
    H --> G
    G --> I
    G -.->|node:sqlite unavailable| J
    F -->|stream: true| K
```

The browser never talks to the model provider. It receives an SSE stream from our own `/api/chat`, which means the API key, the system prompt and the retrieval corpus stay on the server.

---

## How a turn is processed

```
POST /api/chat { sessionKey, text }
        │
        ├─ 1. persist the user message immediately        (crash-safe input)
        ├─ 2. BM25 retrieval over 20 FAQ articles         → top 4 + relevance
        ├─ 3. triage call (JSON mode, temperature 0)      → intent, confidence,
        │                                                   sentiment, urgency,
        │                                                   wants_human, entities
        ├─ 4. escalation policy (pure function, 9 rules)  → escalate?, priority,
        │                                                   triggers[], reason
        ├─ 5. reply call (streaming, temperature 0.45)    → tokens → SSE deltas
        │      system prompt = persona + KB articles + escalation state
        ├─ 6. persist assistant message                   → intent, confidence,
        │                                                   sources, latency, tokens
        └─ 7. update conversation, create ticket if needed
```

Two model calls per turn on purpose: classification wants temperature 0 and a rigid schema, while the reply wants warmth and streaming. Merging them produces either a slow, flat answer or an unreliable classifier.

Retrieval runs **before** triage so the classifier can see which articles matched — that measurably improves confidence on ambiguous messages like "it still has not moved".

---

## Intent recognition

A JSON-mode call returns a strict object:

```json
{
  "intent": "shipping_delay",
  "confidence": 0.92,
  "sentiment": "negative",
  "urgency": "high",
  "wants_human": true,
  "summary": "Customer asks where order NW-48213 is; it is late and tracking has stalled.",
  "entities": { "order_id": "NW-48213", "product": null, "amount": null }
}
```

Twelve intents: `refund_request`, `order_inquiry`, `technical_support`, `billing`, `account`, `shipping`, `shipping_delay`, `warranty`, `complaint`, `promotions`, `human_handoff`, `general_question`.

The classifier output is validated and clamped server-side (`normaliseTriage`) — an unknown intent falls back to a keyword classifier, a missing confidence becomes 0.5, an out-of-range value is clamped. The model cannot inject an arbitrary intent string into the database.

When no API key is configured, a keyword classifier produces the same shape so the rest of the pipeline is unchanged.

---

## FAQ retrieval

BM25 with three deliberate choices:

1. **The answer body is not indexed.** Indexing it made "order" match an article about password resets, because the word appeared in a sentence about order confirmation emails. Only the question, the curated keyword list and the category are indexed.
2. **Multi-word keyword phrases get a flat boost** (+3.2). "where is my order" is a far stronger signal than the bag-of-words `order`.
3. **A fixed relevance denominator** (`score / 7`) instead of normalising against the top hit, so a 40% match means the same thing on every query and the UI can show an honest number.

Current accuracy on a 12-case evaluation set: **12/12** top-1 hits (see `tests/retrieval.test.mjs`).

If nothing clears the relevance floor, the reply prompt receives "(no knowledge base article matched this question)" and the model is instructed to say what it cannot confirm and offer a human — rather than improvising policy.

---

## Escalation policy

The model may *suggest* an escalation; the decision is made in `decideEscalation()` and is fully deterministic.

| # | Trigger code | Condition | Priority |
|---|---|---|---|
| 1 | `human_requested` | Customer asks for a person/manager/supervisor, or intent is `human_handoff` | high |
| 2 | `angry_customer` | Sentiment classified as `angry` | high |
| 3 | `complaint` | Intent is `complaint` | high |
| 4 | `low_confidence` | Intent confidence < 0.55 | normal |
| 5 | `no_kb_match` | No article matched **and** confidence < 0.7 | normal |
| 6 | `payment_dispute` | Message mentions a duplicate/double/unauthorised charge | urgent |
| 7 | `manual_approval` | Customer asks for an approval/waiver/override with confidence < 0.75 | high |
| 8 | `repeat_unresolved` | Two of the last two assistant turns were below 0.65 confidence | normal |
| 9 | `policy_exception` | Refund intent combined with an explicit fairness/dispute argument | high |

Escalation effects:

- a ticket `ESC-####` with the joined reasons and the highest matching priority,
- conversation status `escalated` + `escalated_at`,
- the reply prompt switches to handoff mode (acknowledge, attach context, promise nothing),
- the customer sees a handoff card with queue position and estimated wait,
- the ticket appears in the console queue.

A ticket is created at most once per conversation. A CSAT score of 1–2 on an unescalated conversation creates one retroactively.

---

## Data model

```sql
conversations(
  id TEXT PK, session_key TEXT, customer_name TEXT, customer_email TEXT,
  channel TEXT, status TEXT,            -- active | escalated | resolved | closed
  primary_intent TEXT, sentiment TEXT, priority TEXT,
  satisfaction INTEGER, feedback TEXT, message_count INTEGER,
  escalated_at TEXT, resolved_at TEXT, created_at TEXT, updated_at TEXT
)

messages(
  id TEXT PK, conversation_id TEXT, role TEXT,   -- user | assistant | agent
  content TEXT, intent TEXT, confidence REAL, sentiment TEXT,
  sources TEXT,                                  -- JSON: [{id, question, relevance}]
  latency_ms INTEGER, tokens INTEGER, created_at TEXT
)

escalations(
  id TEXT PK, conversation_id TEXT, reason TEXT, trigger_code TEXT,
  priority TEXT, status TEXT,                    -- queued | in_progress | resolved
  assigned_to TEXT, notes TEXT, created_at TEXT, resolved_at TEXT
)

faqs(
  id TEXT PK, category TEXT, question TEXT, answer TEXT,
  keywords TEXT,                                 -- JSON array
  priority INTEGER, created_at TEXT, updated_at TEXT
)
```

Indexes on `messages(conversation_id)`, `conversations(created_at)` and `escalations(status)`. Timestamps are ISO-8601 UTC strings so the JSON and SQLite drivers sort identically.

---

## API reference

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Liveness, storage driver, LLM status |
| `GET` | `/api/bootstrap` | Brand, model, KB size, topics, starter questions |
| `POST` | `/api/conversations` | Create a conversation (used when a name is supplied) |
| `GET` | `/api/conversations/:sessionKey` | Resume a transcript |
| `POST` | `/api/chat` | **SSE stream** for one turn |
| `POST` | `/api/conversations/:sessionKey/feedback` | CSAT 1–5 + optional comment |
| `POST` | `/api/conversations/:sessionKey/escalate` | Manual handoff |
| `POST` | `/api/conversations/:sessionKey/resolve` | Mark resolved |
| `POST` | `/api/admin/login` | Passcode → HMAC token |
| `GET` | `/api/admin/overview?days=14` | All dashboard metrics |
| `GET` | `/api/admin/conversations` | Filter, search, paginate |
| `GET` | `/api/admin/conversations/:id` | Full transcript + escalation |
| `PATCH` | `/api/admin/escalations/:id` | Status, assignee, notes |
| `GET` `POST` | `/api/admin/faqs` | List / create articles |
| `PATCH` `DELETE` | `/api/admin/faqs/:id` | Update / delete an article |

SSE event sequence for `/api/chat`:

```
{type:"user"} → {type:"retrieval"} → {type:"triage"} → {type:"policy"}
→ {type:"delta"}* → {type:"done"}        (or {type:"error"})
```

---

## Running locally

Requires Node.js 20+ (SQLite driver needs 22.5+, otherwise the JSON store is used automatically).

```bash
git clone https://github.com/LeowBrandon/ai-customer-service-agent.git
cd ai-customer-service-agent
cp .env.example .env          # add your LLM_API_KEY
npm start                     # http://localhost:3000
```

No `npm install` — there are no dependencies.

```bash
npm run reset                 # wipe data/ and reseed on next start
npm test                      # 25 unit tests: retrieval + escalation policy
```

---

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `LLM_BASE_URL` | `https://api.deepseek.com` | Any OpenAI-compatible endpoint |
| `LLM_API_KEY` | — | Server-side key. Without it the agent runs on the offline rule engine. |
| `LLM_MODEL` | `deepseek-chat` | Model id |
| `LLM_TIMEOUT_MS` | `45000` | Per-call timeout |
| `ADMIN_PASSCODE` | `northwind-demo` | Console passcode |
| `ADMIN_SECRET` | dev fallback | HMAC key for session tokens |
| `STORE_DRIVER` | `auto` | `auto` \| `sqlite` \| `json` |
| `DATA_DIR` | `./data` | Where the store lives |

---

## Deployment

The app is a single-port Node service:

- binds `0.0.0.0`, reads `PORT`,
- serves the static frontend from `public/` and the API from the same origin,
- keeps `.env` server-side (never shipped to the browser, git-ignored).

Deployed here on a managed sandbox and verified live (see below). For any container platform the same `npm start` applies; mount a persistent volume at `DATA_DIR` so transcripts survive restarts.

---

## Verification log

Checked against the live deployment, not just locally:

- `GET /api/health` → `{"ok":true,"storage":"sqlite","llm":"configured"}`
- A real turn returned a streamed answer with `engine: "llm"` and KB-sourced content.
- Retrieval: 12/12 top-1 on the evaluation set.
- Escalation: an angry duplicate-charge message produced `payment_dispute` (urgent) + `human_requested` and ticket `ESC-1005`.
- CSAT: a 4/5 rating persisted and appeared in the console drawer and the satisfaction metric.
- Admin: passcode login → overview metrics, conversation search, transcript drawer, escalation status change, KB create/edit.

---

## Limitations and production hardening

Being explicit about what this v1 does **not** do:

1. **Storage is a single SQLite file.** Fine for one process; not for horizontal scaling. The repository layer is deliberately narrow — swapping `store.js` for Postgres is contained work.
2. **The sandbox filesystem may be ephemeral.** On a platform with an ephemeral disk, transcripts vanish on redeploy. Mount a volume or move to managed Postgres before relying on the history.
3. **Admin auth is a shared passcode**, not per-operator accounts. There is no audit trail of who resolved which ticket. Production should use SSO/OIDC with a `staff` table and per-action logging.
4. **No live human chat.** Escalation records the handoff, the queue and the resolution; it does not open a real-time socket to an agent. The transcript drawer is read-only by design.
5. **Retrieval is lexical.** BM25 is strong on domain vocabulary but blind to paraphrase ("my cans died" ≠ "headphones stopped working"). Embeddings would help; the current design keeps cost and latency flat and stays explainable in the UI.
6. **Rate limiting is in-process**, so it resets on restart and does not coordinate across instances.
7. **The demo passcode is public in this README.** Change `ADMIN_PASSCODE` and `ADMIN_SECRET` before pointing this at anything real.

---

## Project structure

```
ai-customer-service-agent/
├─ server/
│  ├─ index.js          HTTP router, static files, SSE, admin auth gate
│  ├─ pipeline.js       turn orchestration + escalation policy
│  ├─ retrieval.js      BM25 index and search
│  ├─ llm.js            DeepSeek client: triage + streaming reply
│  ├─ store.js          repository + SQLite/JSON drivers
│  ├─ analytics.js      KPI, series, distributions, queries
│  ├─ auth.js           HMAC tokens, passcode check, rate limiter
│  ├─ seed-data.js      20 FAQ articles + 20 demo transcripts
│  ├─ config.js         env loading and defaults
│  └─ reset.js          wipe the local store
├─ public/
│  ├─ index.html        customer chat
│  ├─ admin.html        operations console
│  ├─ css/app.css       design system
│  └─ js/
│     ├─ chat.js        chat client, SSE reader, trace panel
│     ├─ admin.js       console views, drawer, KB editor
│     └─ charts.js      hand-rolled SVG charts
├─ tests/
│  ├─ retrieval.test.mjs
│  └─ policy.test.mjs
├─ docs/screenshots/
├─ package.json
└─ .env.example
```

---

## License

MIT
