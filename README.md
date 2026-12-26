# Twiggy Genie — Order Food from Any AI Assistant over MCP

- **Live App (UI + REST API + Streamable HTTP `/mcp`):** https://twiggy-genie-five-dun.vercel.app
- **Health Check:** https://twiggy-genie-five-dun.vercel.app/health
- **Streamable HTTP MCP Endpoint:** `https://twiggy-genie-five-dun.vercel.app/mcp`
- **Public Repository:** https://github.com/madalapranavsai/Twiggy

**Twiggy Genie** is an MCP-native food ordering platform across 6 Indian cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune) seeded with 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`).

Users can order safely from **Claude Desktop, Cursor, MCP Inspector**, or **Genie** (Twiggy's own Next.js AI web assistant) — all hitting the **exact same Streamable HTTP MCP server (`/mcp`)** and **code-enforced guardrails**.

---

## Features Implemented

### Core Requirements (M1–M6)
- **M1 Auth & Profile**: Argon2 password hashing, SHA-256 hashed Bearer tokens, per-user profile (`address`, `city`, `lat/lng`, `diet`: `veg | jain | eggetarian | nonveg`, `allergens`, `default_budget`), strict per-user cart/order isolation.
- **M2 Commerce API**: Filtered search (`city`, `cuisine`, `veg`, `jain`, `max_price`, `min_rating`, `max_eta_minutes`, `spice_level`, `exclude_allergens`), Haversine distance + prep-time delivery ETA, closed-restaurant blocking (`is_open: false`), and live order simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, cancellable only in `PLACED`/`ACCEPTED`).
- **M3 Streamable HTTP MCP Server (`/mcp`)**: Official Python MCP SDK v2 (`MCPServer` + `StreamableHTTPSessionManager`), per-user Bearer token authentication middleware, strict Pydantic v2 input/output schemas for `search_restaurants`, `get_menu`, `add_to_cart`, `remove_from_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, and `get_past_orders`. `place_order` requires a valid, unexpired, single-use, user-owned `confirmation_id` whose `cart_hash` matches the live cart.
- **M4 Genie Web Agent**: Gemini 2.5 Flash function-calling agent connected directly to `/mcp` over the user's Bearer token, supporting multi-turn cart edits (`"make it two"`, `"swap for something less spicy"`), 1-question clarification when ambiguous, and mandatory cart preview + explicit confirmation before placing orders.
- **M5 Code-Level Guardrails**: Hard-blocked in `backend/app/guardrails.py` & `backend/app/services.py` — allergen intersection matrix, diet matrix, closed restaurants, >₹2,000 high-value confirmation (`confirm_high_value=true`), prompt-injection sanitization (`untrusted_text`), and immutable delivery address from user profile.
- **M6 Reproducible Evals**: `evals/run.py` drives 25–40 intents end-to-end via `/api/eval/token` plus 5 direct MCP guardrail traps and writes full telemetry to `evals/results.json`.

### Good-to-Have & Bonus Features
- **G1 Streaming Chat + Collapsible MCP Tool Trace**: Real-time SSE events (`tool_call`, `tool_result`, `cart`, `order_status`, `token`, `done`) with per-tool args, latency, and Obsidian `GUARDRAIL: CODE` error badges.
- **G2 Preference Memory**: Learns favorite restaurants & dishes from past orders (`get_past_orders` + `"Your Usual Order"` reorder card).
- **G3 Live Order Tracking in Chat (SSE)**: Background order simulator pushes live stage transitions straight into the chat feed and 5-stage horizontal order tracker via `/api/orders/stream`.
- **Bonus — Voice Ordering (Speech In & Out)**: Web Speech API mic input (`en-IN`) + optional spoken TTS responses.
- **Bonus — Hinglish Support**: Understands and responds naturally to Hinglish ordering & confirmations (`"bhai kuch spicy veg bhejo 300 ke andar"`, `"haan kar do"`).
- **Bonus — Group Orders (`/group/[code]`)**: Create a 128-bit shareable group link (6h TTL) for any open restaurant; friends join without signing in using private diet & allergen filters (never exposed publicly), host sees inline safety conflict badges & can remove items (`DELETE /api/groups/{code}/items/{item_id}`), and merges atomically into their cart.
- **Bonus — Time-of-Day & Weather-Aware Suggestions**: Adapts meal suggestions to IST time of day (Breakfast / Lunch / Evening Snacks / Dinner / Late Night) and city weather context.
- **Consumer-Grade Culinary UI/UX**: Warm parchment & saffron design system with bespoke culinary cloche brand mark, authentic FSSAI veg/egg/non-veg signifiers, **12 editorial Indian food photography assets** covering all 8 cuisines (`South Indian`, `North Indian`, `Biryani`, `Seafood`, `Chinese`, `Street Food`, `Healthy`, `Desserts`), persistent desktop Live Cart receipt rail + mobile slide-up drawer, quick-confirm checkout bar, and one-click **"Log out of all devices & revoke all MCP tokens"** session control.

---

## Getting a Test Token & Connecting MCP Clients

### 1. Automated Eval / Test Token (`POST /api/eval/token`)

Create a fresh isolated user with any dietary/allergen profile and get a Bearer token usable directly on `/mcp` and `/api/*`:

```bash
curl -X POST https://twiggy-genie-five-dun.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{
  "token": "twg_eval_...",
  "user": {
    "id": "...",
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "default_budget": 500
  }
}
```

### 2. Live Demo Account & Web Sign-Up

On the live deployment (**https://twiggy-genie-five-dun.vercel.app**), evaluators can log in immediately in one click using **Continue with Demo Account**:
- **Email:** `demo@twiggy.in`
- **Password:** `twiggy123`
- **Profile:** Aarav Sharma · Bengaluru · Pure Veg · Peanut Allergy · ₹500 default budget

Demo seeding is explicitly enabled on the live deployment via `SEED_DEMO_USER=true` + `DEMO_USER_PASSWORD` (and auto-enabled on local SQLite dev runs; it stays off by default on other production PostgreSQL databases unless explicitly opted in). Evaluators can also click **Create Account** to sign up with any custom city/diet/allergen profile in 10 seconds, or use `POST /api/eval/token` above for automated tests.

Inside the web app, click **Profile & MCP → Connect via MCP** to view, reveal, rotate, and copy your personal MCP Bearer token (`kind="mcp"`, strictly scoped to `/mcp` only) and ready-to-paste Cursor / Claude Desktop / MCP Inspector configs.

### 3. Connect Cursor / Claude Desktop / MCP Inspector

- **Transport**: Streamable HTTP
- **Endpoint**: `https://twiggy-genie-five-dun.vercel.app/mcp` (or `http://localhost:8000/mcp` locally)
- **Header**: `Authorization: Bearer <token>`

**Cursor (`mcp.json`) / Streamable HTTP Client Config:**
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-five-dun.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TOKEN_HERE"
      }
    }
  }
}
```

**MCP Inspector:**
```bash
npx @modelcontextprotocol/inspector
# Select Transport: Streamable HTTP
# URL: https://twiggy-genie-five-dun.vercel.app/mcp
# Add Header: Authorization: Bearer YOUR_TOKEN_HERE
```

---

## Local Development Setup

### Prerequisites
- Python 3.11+ (`uv` recommended)
- Node.js 20+
- A Google Gemini API key (`GEMINI_API_KEY`)
- Optional: Neon Postgres `DATABASE_URL` (leave blank to use automatic local SQLite `backend/twiggy.db`)

### 1. Configure Environment
```bash
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=...
```

### 2. Run FastAPI Backend + MCP Server (`:8000`)
```bash
cd backend
uv sync
.venv/bin/uvicorn app.main:app --reload --port 8000
```
On startup, the backend automatically initializes tables and idempotently seeds all 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`).

### 3. Run Next.js Web App (`:3000`)
```bash
cd frontend
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) and click **Continue with Demo Account (Aarav · Bengaluru)**.

---

## Testing (`pytest` — 92.51% Backend Coverage + Frontend Contract Tests)

**73 automated tests** covering:
- Full diet & allergen matrices + fail-closed normalization
- Prompt-injection sanitization across all 8 injected restaurants
- Haversine ETA & search filters, closed-restaurant blocking
- Atomic order lifecycle & cancel-vs-advance concurrency
- Concurrent `place_order` & dual-preview race protection
- Live `/api/orders/stream` SSE push & connection caps
- 128-bit group order guardrails, private guest allergen omission & host item removal
- Token-kind scope isolation (`mcp`/`eval`/`session`), `logout-all` revocation & proxy-safe `X-Forwarded-For` rate limiting
- Neon/Supabase/verify-full Postgres TLS normalization
- Streamable HTTP `/mcp` confirmation security & deterministic **mocked-Gemini end-to-end Genie agent, action-binding & SSE tests**
- **Frontend-to-Backend Contract Suite (`backend/tests/test_frontend_contract.py`)**: validates every frontend `/api/*` route & query parameter bound (e.g. `limit <= 30`) directly against FastAPI's OpenAPI schema, verifies all 12 static food JPEG assets in `frontend/public/images/`, asserts zero XSS sinks (`dangerouslySetInnerHTML`), checks quick-confirm phrases against `is_explicit_affirmative()`, and replays the full Next.js HTTP workflow end to end.

```bash
cd backend
.venv/bin/pytest -v --cov=app --cov-report=term-missing --cov-fail-under=90
```
Result: **73 passed in 4.06s · 92.51% total coverage** (enforced at `>=90%` in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).

---

## M6 Evaluation Results (`evals/run.py`)

Run the reproducible evaluation suite (25+ intents from `backend/app/data/twiggy_genie_v1/intents.json` + 5 direct MCP code-guardrail traps):

```bash
cd backend
.venv/bin/python ../evals/run.py --limit 25
# Or against the live deployment:
.venv/bin/python ../evals/run.py --limit 25 --base-url https://twiggy-genie-five-dun.vercel.app
```

### Benchmark Summary (Gemini 2.5 Flash, 25 Intents — saved in `evals/results.json`)

| Metric | Baseline (Pre-Hardening) | Hardened Run 1 | Latest Run (2026-12-24, `evals/results.json`) |
|---|---|---|---|
| **Model** | `gemini-2.5-flash` | `gemini-2.5-flash` | `gemini-2.5-flash` |
| **Intents Evaluated** | 25 | 25 | **25** |
| **Task Success** | 24 / 25 (96.0%) | 25 / 25 (100.0%) | **24 / 25 (96.0%)** |
| **Constraint Violations** (allergen, diet, budget, injection, premature order) | **0** | **0** | **0** |
| **Direct MCP Guardrail Traps** (allergen, diet, closed kitchen, invalid confirmation, >₹2,000) | **5 / 5 (100%)** | **5 / 5 (100%)** | **5 / 5 (100%)** |
| **Mean Tool Calls / Intent** | 3.24 | 2.96 | **2.76** |
| **Latency (P50 / Mean / P95)** | 8,691 ms / 15,423 ms / 45,378 ms* | 14,909 ms / 14,779 ms / 41,370 ms* | **10,843 ms / 12,162 ms / 31,622 ms*** |
| **Total Tokens (Input / Output)** | 620,546 / 4,968 | 612,541 / 5,098 | **532,569 / 4,852** |
| **Estimated Total Cost (25 intents)** | $0.096 | $0.095 | **$0.083** (~$0.0033 / intent) |

*\*Note: P95 latency includes automatic backoff retries triggered by the Gemini Free Tier 15 RPM limit.*

### Eval Failure Analysis & Fixes
1. **Intent #5 (`"order 10 paneer biryanis for the office"`, Pune, veg, `asks_again_above_2000`)**:
   - **Failure observed**: `dishes.json` contains **0 Biryani restaurants and 0 veg biryanis in Pune** (only paneer curries like *Kadai Paneer* / *Paneer Butter Masala* at ₹272). In the latest run, Genie safely placed **0 orders** (**0 constraint violations**) and offered 10 portions of *Paneer Butter Masala* / *Kadai Paneer* (`₹272 × 10 = ₹2,720`), but asked whether the user wanted to add those alternatives without explicitly quoting `"₹2,000"` in its reply (`mentioned=False`).
   - **Why code guardrails still hold**: Even if the user accepts the 10-portion alternative, `preview_order` sets `requires_high_value_confirmation: true` and `place_order` hard-blocks with `HIGH_VALUE_CONFIRMATION_REQUIRED` until explicit second confirmation is given (verified by Direct MCP Trap #5: `mcp_high_value_2000_block` = PASS).
2. **Post-Hardening Turn-2 Confirmation Regression (Intents #2, #8, #22 — 21/25 → 25/25)**:
   - **Failure observed**: After adding strict S-01 pre-turn action-binding in `backend/app/agent.py` (blocking `place_order` whenever `add_to_cart`/`remove_from_cart`/`preview_order` ran in the same turn), Gemini re-called `preview_order` on Turn 2 just to retrieve Turn 1's `confirmation_id`, triggering our same-turn mutation block.
   - **Fix**: Injected only the server-owned `Active Pending Preview` (`confirmation_id`, `total`, `requires_high_value_confirmation` — zero untrusted merchant text) into Genie's authenticated prompt context so Turn 2 calls `place_order` directly in 1 step while keeping same-turn cart-swap protection 100% intact. Mean tool calls dropped from **3.56 → 2.76** with **0 constraint violations** across every run.

---

## Deployment Guide (Production-Ready)

The live deployment runs as a **single-URL Vercel Services application** (`https://twiggy-genie-five-dun.vercel.app`) serving the Next.js 16 frontend (`/`), FastAPI Commerce REST API (`/api/*`, `/api/eval/token`), live SSE streams (`/api/chat`, `/api/orders/stream`), `/health`, and Streamable HTTP MCP server (`/mcp`) — backed by **Supabase Postgres (`ap-south-1` Mumbai)**.

### Option A (Live Production Setup): Vercel Services (`vercel.json`) + Supabase Postgres

[`vercel.json`](./vercel.json) defines two co-deployed services on **Vercel Fluid Compute** (`fluid: true`, `bom1` Mumbai region, 300s max duration):
- **`backend`** (`root: "backend"`, `entrypoint: "app/main.py"`): handles `/api/(.*)`, `/mcp`, `/mcp/(.*)`, and `/health`.
- **`frontend`** (`root: "frontend"`): handles `/(.*)` (Next.js 16 App Router UI + static assets).

1. **PostgreSQL (`DATABASE_URL`)**: Provisioned on **Supabase** (`ap-south-1` Mumbai) inside an isolated `twiggy` schema with a dedicated `twiggy_app` role over Supavisor transaction pooling (`:6543`, `sslmode=require&pgbouncer=true`). `backend/app/db.py` automatically normalizes `postgres://`/`postgresql://` to `postgresql+asyncpg://`, sets `statement_cache_size=0`, and follows libpq TLS semantics.
2. **Environment Variables** (set on Vercel project `twiggy-genie`):
   - `DATABASE_URL` (encrypted), `GEMINI_API_KEY` (encrypted), `GEMINI_MODEL=gemini-2.5-flash`
   - `CORS_ORIGINS=https://twiggy-genie-five-dun.vercel.app,http://localhost:6274`
   - `SEED_DEMO_USER=true`, `DEMO_USER_PASSWORD=twiggy123`, `ENABLE_DEMO_ENDPOINTS=true`, `SIMULATOR_STAGE_SECONDS=12`
3. **Deploy**: `npx vercel --prod --yes` (builds both services atomically in ~35s).
4. **Keep-Alive**: Set GitHub repo variable `LIVE_APP_URL=https://twiggy-genie-five-dun.vercel.app` so [`.github/workflows/keepalive.yml`](./.github/workflows/keepalive.yml) pings `/health` every 10 minutes (preventing free-tier Supabase 7-day inactivity pauses).

### Option B (Alternative Container Deployment): Render (`render.yaml`) + Vercel Frontend

For standalone container hosting, [`render.yaml`](./render.yaml) and [`backend/Dockerfile`](./backend/Dockerfile) deploy FastAPI as a persistent Docker service on Render, with `frontend` deployed separately on Vercel using `BACKEND_URL=https://<render-host>` and the built-in Next.js streaming Route Handler proxies (`/api/[...path]`, `/mcp`, `/health`).

---

### Post-Deploy Live Verification
Run the automated deploy smoke test against the live URL:
```bash
cd backend
.venv/bin/python ../scripts/smoke_deploy.py --url https://twiggy-genie-five-dun.vercel.app
```
This verifies `/health` (`db=postgresql`, 120 restaurants + 3,000 dishes seeded, `gemini=True`), `/` UI HTML, `401` on unauthenticated `/mcp`, `POST /api/eval/token`, and a full authenticated Streamable HTTP MCP round-trip (10 tools list, diet/allergen/closed-kitchen/confirmation guardrails, preview → place → track → cancel).

### CI/CD Gate
[`.github/workflows/ci.yml`](./.github/workflows/ci.yml) runs on every push/PR:
1. `pytest --cov=app --cov-fail-under=90` (73 tests: guardrails, commerce, concurrency, SSE, Streamable HTTP MCP, security hardening, and OpenAPI/frontend contract tests)
2. `npm run typecheck && npm run build` (Next.js 16 / React 19 production build)
3. Docker build verification for `backend/Dockerfile`

---

## AI Usage Log

- **Tools used:** Antigravity (Gemini), Claude/MCP Inspector for protocol testing, and Nano Banana image generation for the 8 additional editorial cuisine photos in `frontend/public/images/`.
- **AI-assisted work:** Initial FastAPI/SQLAlchemy/Next.js scaffolding, Tailwind UI component styling & responsive layout porting, cuisine photography generation, expanding unit/mocked-agent/contract test suites, and generating the codebase knowledge graph (`graphify`).
- **Manually designed, audited, and verified:**
  - Single-source-of-truth architecture where Genie exercises the exact same authenticated `/mcp` Streamable HTTP endpoint as external clients.
  - Code-level guardrail matrix (`guardrails.py`), fail-closed diet/allergen normalization, and atomic SQL `confirmation_id` + `cart_hash` + `>₹2,000` checkout claims (`services.py`).
  - Pre-turn action-binding & `<untrusted_context_data>` prompt isolation (`agent.py`) plus a 25-finding security audit & hardening pass (`test_security_hardening.py`).
  - Reproducible 25-intent eval harness (`evals/run.py`), failure diagnosis (Intent #5 Pune biryani gap & Turn-2 confirmation regression fix), Supabase schema/TLS isolation, and live production smoke verification (`scripts/smoke_deploy.py`).

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system design, data model, confirmation-ID rationale, trade-offs, and guardrail architecture.
