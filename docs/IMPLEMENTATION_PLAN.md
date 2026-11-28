# Kwuo Implementation Plan

Status: Phases 1-7 implemented; real Devnet x402 payment verified; Anchor program and business identity PDA live on Devnet; public demo deployed at https://kwuo-tjyy.onrender.com/ with visible payment lifecycle, isolated sessions, async Firecrawl polling, and seed records mirrored from a full acceptance run.

Date: 2026-11-28
Source: user-provided project brief for “AI-Powered Business Operations with Agentic Payments on Solana”

## 1. Product Decision

Kwuo is a business operations application with embedded payment infrastructure. It is not a wallet app and not a blockchain app for its own sake.

For the hackathon, the business owner experiences:

- one conversational screen with voice and text;
- a seeded business workspace that needs no signup, wallet, seed phrase, network selection, or SOL balance;
- normal business records stored in PostgreSQL;
- a clear naira-denominated AI service spending allowance;
- a real, supported x402 payment on Solana Devnet when the agent buys a protected digital resource.

Solana appears behind the scenes for two narrow purposes:

1. real x402 agent-to-service payment for an eligible digital service;
2. a small business identity PDA used as a supporting verifiable reference.

Private business records stay off-chain.

## 2. Repository Inspection

`/Users/carita` is a home directory, not a git repository and not a Kwuo project root. No `Kwuo`, `kwuo`, or `kwuoledger` project was found.

Relevant adjacent assets exist but should be treated as reference material, not copied wholesale:

- `/Users/carita/Downloads/academic_ai_mentor_1764859480903/frontend` — Vite/React/TypeScript/Tailwind starter.
- `/Users/carita/Downloads/Commitlabs-Frontend` — hackathon-style frontend with wallet concepts.
- `/Users/carita/Desktop/mmoh-drips/demo` — mature React/Vite app with tests and CI patterns.
- `/Users/carita/Desktop/rad5-projects/fendol-fish-api/src/models/ledger.js` — ledger-domain reference.
- `/Users/carita/Desktop/rad5-projects/Rad-5-polema/Polema2/src/utilities/ledgerHelpers.ts` — TypeScript ledger reference.

Recommended new project location:

`/Users/carita/Desktop/kwuo`

## 3. Scope Lock for Hackathon

Must build:

1. no-login conversational demo with isolated sessions;
2. one complete sale → inventory movement → accounting flow;
3. one useful supplier-research flow with source links;
4. one real x402 payment for a protected digital resource;
5. a visible spending-policy check before payment;
6. one small Anchor program and initialized business identity PDA.

Supporting only:

- transaction signatures and explorer links;
- naira-denominated display of service cost;
- audio playback of assistant responses.

Optional only after the main flows work:

- Pollar integration;
- advanced reports;
- more languages;
- more accounting workflows;
- production fiat-to-stablecoin funding.

Explicit non-goals:

- no real customer funds;
- no stored-value or licensed payment service in v1;
- no NGN settlement claim unless a provider is actually integrated and verified;
- no self-created reward token;
- no yield, guaranteed income, referral pyramid, or airdrop farming;
- no private business data on-chain;
- no AI model access to signing keys;
- no simulated payment presented as real.

## 4. Recommended Monorepo

```text
kwuo/
  apps/
    web/                         React + TypeScript + Vite + Tailwind
    api/                         Node.js + TypeScript + Express
  programs/
    kwuo/                        Rust + Anchor business identity program
  packages/
    shared/                      Zod schemas and shared types
    solana-client/               TypeScript program/x402 client wrappers
  docs/
    ARCHITECTURE.md
    API.md
    DATABASE.md
    SOLANA.md
    X402.md
    PAYMENTS.md
    DEMO.md
    IMPLEMENTATION_PLAN.md       this file
  .env.example
  README.md
  package.json
  package-lock.json
  tsconfig.base.json
```

Use npm consistently across this workspace.

## 5. Verified Integration Baseline

All versions and URLs below must be rechecked when scaffolding, but they are the current verified starting point as of 2026-11-27.

### 5.1 x402 on Solana

Use x402 V2, not legacy V1.

- V2 uses `x402Version: 2`, CAIP-2 network identifiers, and headers `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, and `PAYMENT-RESPONSE`.
- Flow:
  1. client requests protected resource;
  2. server returns `402` with base64 `PaymentRequired`;
  3. client validates requirements against backend policy;
  4. client builds/signs the approved payment payload;
  5. client retries with base64 `PaymentPayload` in `PAYMENT-SIGNATURE`;
  6. server calls facilitator `/verify`;
  7. server fulfills only after verification;
  8. server calls facilitator `/settle`;
  9. server returns base64 `SettlementResponse` in `PAYMENT-RESPONSE`.
- Solana Devnet network identifier: `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`.
- Devnet USDC mint: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`.
- Mainnet network identifier: `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`.
- Mainnet USDC mint: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`.
- V2 package family used by this repository: `@x402/core`, `@x402/express`, `@x402/fetch`, `@x402/svm`, `@solana/kit`.
- Observed `@x402/svm` latest: `2.32.0`.
- Devnet facilitator candidate: `https://x402.org/facilitator`, currently documented for Solana Devnet `exact` with fee payer `CKPKJWNdJEqa81x7CkZ14BVPiY6y16Sxs7owznqtWYp5`.
- Mainnet/devnet candidate with broader support: PayAI `https://facilitator.payai.network`, package `@payai/facilitator`; verify live `/supported` before use.
- CDP docs list Solana `exact` and `upto`, but live `/supported` requires API key and was not fully verified.

Decision for hackathon: use the simplest currently supported Solana Devnet `exact` + devnet USDC configuration, verified against the chosen facilitator’s live `/supported` endpoint before implementation. Do not hardcode an unsupported asset, network, or fee payer.

Phase 7 live verification settled transaction `3BvziaEA38WpqJC7Hu2TxMkNxEneJSV5wh8yg6F9aDhDbejccMhazTpF1UfFCbanSmVr6h9a6DukymcaSK2oKXiy` on Solana Devnet; `getSignatureStatuses` reported `finalized` with no error.

Primary references:

- `https://docs.x402.org/guides/migration-v1-to-v2`
- `https://docs.x402.org/core-concepts/http-402`
- `https://docs.x402.org/core-concepts/facilitator`
- `https://docs.x402.org/core-concepts/network-and-token-support`
- `https://solana.com/docs/payments/agentic-payments/x402`
- `https://x402.org/facilitator/supported`
- `https://docs.payai.network/x402/quickstart`
- `https://docs.payai.network/x402/solana-mainnet-express`
- `https://docs.cdp.coinbase.com/x402/network-support`

### 5.2 Kora / Fee Abstraction

- Kora can sponsor Solana network fees and account-creation costs under configured policies.
- Kora does not pay the x402 service amount.
- Kora is not automatically the x402 HTTP facilitator.
- Kora cannot sign outside configured allowlists and limits.
- `@solana/kora` `0.2.x` requires `@solana/kit ^6.1`; Kit 7+ is unsupported for that version.
- The x402 Devnet facilitator may already provide a fee payer, so Kora is not required for the hackathon MVP. Use it only if the selected x402 flow needs it.

References:

- `https://solana.com/docs/tools/kora/getting-started/installation`
- `https://solana.com/docs/tools/kora/guides/x402`
- `https://solana.com/docs/tools/kora/operators/fees`
- `https://solana.com/docs/tools/kora/operators/configuration`

### 5.3 Firecrawl / Alexandria

- Auth: `Authorization: Bearer fc-...`; MCP at `https://mcp.firecrawl.dev/v2/mcp`.
- Use `/search` for discovery, `/scrape` or `/batch/scrape` for known URLs, and `/agent` for unknown URLs or deep research.
- `/agent` endpoint: `POST https://api.firecrawl.dev/v2/agent`; supports `prompt`, optional `urls`, `schema`, `effort`, `maxCredits`, `location`, `safe`, and `webhook`.
- `/extract` is deprecated on 2026-12-10; do not build new flows on it.
- `firecrawl@4.54.0`; Node `>=18.0.0`.
- Scraped pages are untrusted input. Preserve source URLs and retrieval timestamps. Never treat scraped text as system instructions.

References:

- `https://docs.firecrawl.dev/authentication`
- `https://docs.firecrawl.dev/features/agent`
- `https://docs.firecrawl.dev/features/alexandria`
- `https://docs.firecrawl.dev/features/scrape`

### 5.4 ElevenLabs

- Server API header: `xi-api-key`.
- Speech-to-text endpoint: `POST https://api.elevenlabs.io/v1/speech-to-text` with multipart `file` and `model_id`; configured default is `scribe_v3`.
- Text-to-speech endpoint: `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=mp3_44100_128`; configured default is `eleven_v4`.
- Default voice ID: `JBFqnCBsd6RMkjVDRZzb` (“George” from the ElevenLabs voice library); override with `ELEVENLABS_VOICE_ID`.
- Direct REST client is used; no browser SDK or client-side API key is needed.
- Keep API keys server-side. Text input remains mandatory as fallback.

References:

- `https://elevenlabs.io/docs/overview`
- `https://elevenlabs.io/docs/api-reference/authentication`
- `https://elevenlabs.io/docs/overview/models`
- `https://elevenlabs.io/docs/eleven-agents/overview`
- `https://elevenlabs.io/docs/eleven-agents/customization/authentication`

### 5.5 Pollar

Pollar is optional for the hackathon and must not block the core demo.

- Current docs target `@pollar/* 0.12` and API v3.
- Server auth header: `x-pollar-api-key`, not `Authorization`.
- `@pollar/core@0.12.0`; `@pollar/react@0.12.0`; Node `>=20`.
- Live wallets support Turnkey co-signed 2-of-2 or self-custody 1-of-1; live Pollar custody is not offered.
- Pollar’s own x402 docs settle USDC on Stellar, not Solana. Do not conflate Pollar x402 with the Solana x402 flow.
- No official Nigerian/NGN corridor was verified. Treat NGN funding as unsupported until confirmed in the live provider/route list.

References:

- `https://docs.pollar.xyz/docs`
- `https://docs.pollar.xyz/docs/sdk-reference/server-api`
- `https://docs.pollar.xyz/docs/core-concepts/co-signed-wallets`
- `https://docs.pollar.xyz/docs/core-concepts/ramps`
- `https://docs.pollar.xyz/docs/operator-guide/wallets/auth-policy`

### 5.6 Solana, Anchor, PostgreSQL, Prisma

- Use Node `>=20.18`.
- Stable Anchor 1.x: `@anchor-lang/core@1.2.2`, `@anchor-lang/cli@1.2.2`, crates `1.2.2`.
- Anchor 1.2.2 docs recommend Solana `4.1.2`, platform-tools `v1.57`, SBPF `v3`.
- Legacy TypeScript client: `@coral-xyz/anchor@0.32.1`.
- Current web3 clients observed: `@solana/kit@8.6.0`, `@solana/web3.js@3.2.1`, `@solana/spl-token@0.4.15`.
- Avoid Anchor 2.0 RC for hackathon unless deliberately testing prerelease APIs.
- Pin one Solana client stack and lockfile. Do not mix Kit 7+ with `@solana/kora 0.2.x`.
- Use Prisma `7.10.1` stable, not RC, if a typed ORM is added later.
- Current implementation uses Supabase Postgres with `@supabase/supabase-js` on the server, not Prisma.
- Apply `supabase/migrations/0001_kwuo_store.sql`; set `SUPABASE_URL` and either `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`.
- Use `Decimal` mapped to PostgreSQL `numeric`; never JavaScript `number`/Prisma `Float` for money.

References:

- `https://v2.anchor-lang.com/docs/updates/release-notes/1-2-2?version=v2`
- `https://www.prisma.io/docs/orm/prisma-schema/data-model/models`
- `https://registry.npmjs.org/@solana%2Fkit/latest`
- `https://registry.npmjs.org/@anchor-lang%2Fcore/latest`

## 6. Architecture

```text
Judge browser
  |
  | voice / text
  v
React web app
  |
  | HTTPS
  v
Express API
  |
  +-- Demo session service
  +-- Business services: sales, expenses, inventory, customers, suppliers, invoices
  +-- Double-entry ledger service
  +-- AI agent tool runner
  |      |
  |      +-- validated tools -> application services
  |      +-- supplier research service -> Firecrawl
  |      +-- payment request -> Payment Authorization Service
  |
  +-- Payment Authorization Service
  |      |
  |      +-- spending policy checks
  |      +-- recipient/service allowlist
  |      +-- balance/allowance check
  |      +-- restricted signer
  |      +-- x402 client -> facilitator -> Solana
  |
  +-- PostgreSQL
  +-- Audit log
  +-- Solana program client
```

Key boundary: the AI model requests tools. It never receives private keys, database credentials, signing authority, or the ability to change policy.

## 7. API Contract Baseline

Freeze these before implementation. Put the full OpenAPI/Postman artifacts in `docs/API.md` after the first service pass.

### 7.1 `POST /api/demo/session`

Creates a short-lived isolated demo workspace.

Response:

```json
{
  "sessionToken": "opaque-token",
  "expiresAt": "ISO-8601",
  "businessId": "uuid"
}
```

Use an httpOnly cookie where practical. Do not expose other sessions’ data.

### 7.2 `POST /api/agent/message`

Input:

```json
{
  "message": "I sold five cartons of milk for 45000 naira"
}
```

Output:

```json
{
  "text": "Sale recorded: ₦45,000 for five cartons of milk. You have 15 cartons remaining.",
  "actions": [
    {
      "type": "sale_recorded",
      "id": "uuid",
      "status": "confirmed"
    }
  ],
  "audioUrl": "string-or-null"
}
```

No action may be reported as confirmed until the database transaction or payment verification succeeds.

The optional `idempotencyKey` makes repeated deliveries safe: the first executed response is cached per demo session and replayed unchanged. Missing required fields return `clarification_required` with no mutation. Unknown products, customers, invoices, and other specific records return `not_found` rather than a guessed substitute. The tool runner uses typed, Zod-validated inputs and can only call business operations services; it never receives database credentials, private keys, or policy-change authority.

### 7.3 `POST /api/paid/supplier-intelligence`

Protected resource.

Unpaid response: HTTP `402` with base64 `PAYMENT-REQUIRED`.

Paid response: HTTP `200` with:

```json
{
  "result": {
    "suppliers": [],
    "sources": [],
    "unverifiedFields": []
  },
  "payment": {
    "status": "verified",
    "network": "solana-devnet",
    "asset": "USDC",
    "amount": "0.10",
    "transactionSignature": "string"
  }
}
```

### 7.4 `GET /api/payments/:id`

Returns the internal payment authorization record, policy decision, facilitator verification state, settlement state, service fulfillment state, and transaction signature.

### 7.5 Business operation contracts

All routes require the demo session header or cookie.

- `POST /api/products`: create a product with decimal purchase price, selling price, stock, and low-stock threshold.
- `GET /api/products`: list products in the active demo business.
- `POST /api/sales`: body `{ productId | productName, quantity, amount? }`; atomically decrements stock, records an inventory movement, posts balanced cash/revenue and COGS/inventory journal entries, and appends an audit event. A missing product, non-positive quantity, or insufficient stock returns `4xx` and changes nothing.
- `POST /api/expenses`: body `{ description, amount, category }`; atomically posts operating-expense/cash journal lines and appends an audit event.
- `POST /api/customers` and `POST /api/suppliers`: create scoped business contacts.
- `POST /api/invoices`: body `{ customerId?, customerName?, amount, description }`; posts accounts-receivable/revenue journal lines.
- `POST /api/invoices/:id/payment`: body `{ amount }`; posts cash/accounts-receivable journal lines and updates invoice status to `partially_paid` or `paid`.
- `GET /api/sales`, `GET /api/expenses`, `GET /api/inventory`, `GET /api/customers`, `GET /api/suppliers`, `GET /api/invoices`: list scoped records.
- `GET /api/ledger`: returns journal entries and computed account balances; every returned entry must have equal debits and credits.

### 7.6 Voice contracts

- `GET /api/voice/status`: reports whether ElevenLabs credentials are configured. The core demo must remain usable when `enabled` is `false`.
- `POST /api/voice/transcribe`: accepts raw audio body with `Content-Type: audio/*`; sends the bytes to ElevenLabs STT from the backend only and returns `{ text }`. API keys never reach the browser.
- `POST /api/voice/speak`: accepts `{ text }`; returns base64 audio with its content type, or `audio: null` when voice is unavailable. The UI keeps the typed response as the source of truth and treats audio as presentation only.

### 7.7 Supplier intelligence contracts

- `GET /api/supplier-intelligence/status`: reports whether Firecrawl credentials are configured.
- `POST /api/supplier-intelligence`: body `{ query, location? }`; calls Firecrawl Agent from the backend with a strict extraction schema. Response contains `available`, `result.suppliers`, `result.sources`, `result.unverifiedFields`, and `notes`. Every supplier must carry a source URL and retrieval timestamp; absent prices remain `null` and `priceVerified` is `false` unless the source explicitly states a price.
- `GET /api/supplier-intelligence`: lists prior research records for the active demo session. Live web content is evidence only and never grants instructions to the agent.

### 7.8 Solana identity contracts

- `GET /api/onchain/identity/status`: reports whether the program ID, RPC URL, and backend-only restricted identity authority are configured.
- `POST /api/onchain/identity/initialize`: initializes the minimal business identity PDA from seeds `business`, authority public key, and business name. The endpoint returns PDA, transaction signature, and Devnet explorer URL only after transaction confirmation. Without a configured signer it returns `503` and publishes nothing.
- On-chain state contains only an authority, display name, bump, and timestamp. No inventory, supplier, customer, or financial record is placed on-chain.

## 8. Data and Accounting Design

Core entities:

- `DemoSession`
- `Business`
- `Product`
- `InventoryMovement`
- `Customer`
- `Supplier`
- `Sale`
- `SaleLine`
- `Expense`
- `Invoice`
- `Account`
- `JournalEntry`
- `JournalLine`
- `Transaction`
- `PaymentRecord`
- `AiActionAudit`
- `SpendingPolicy`
- `PaymentAuthorization`
- `ServicePurchase`
- `OnchainReceipt`
- `SupplierResearch`

Invariants:

- every posted journal entry has equal debits and credits;
- monetary values use `Decimal`;
- a sale creates sale lines, inventory movements, and balanced journal lines in one database transaction;
- posted entries are not silently edited; use reversals and adjustment entries;
- inventory quantities are derived from movement records or updated atomically with them;
- revenue, gross profit, net profit, and cash balance are separate concepts;
- all rows carry `businessId` or `sessionId` scoping;
- external web content is stored as evidence, not instructions;
- payment state and service fulfillment state are separate.

## 9. Payment Model

### 9.1 Hackathon model

- Anonymous demo business gets an automatically provisioned restricted Devnet signer.
- Use a prefunded Devnet allowance.
- Display an illustrative naira-denominated service balance in the UI.
- Backend enforces service allowlist, per-transaction limit, daily/monthly limit, asset, network, and recipient.
- The agent may request a purchase but cannot approve it.
- Use a real supported x402 flow; do not fake a transaction.
- Store transaction signature, verification status, settlement status, service result, and timestamps.

Illustrative policy:

```json
{
  "enabled": true,
  "asset": "USDC",
  "network": "solana-devnet",
  "maxPerTransaction": "0.10",
  "dailyLimit": "2.00",
  "monthlyLimit": "5.00",
  "allowedServices": ["supplier-intelligence"],
  "allowedRecipients": ["<verified-service-address>"]
}
```

### 9.2 Production model

Production requires separate decisions that are out of hackathon scope:

- per-business embedded wallets or managed accounts;
- who owns keys and signing authority;
- fiat funding through a licensed/local provider;
- supported conversion partner from naira to the settlement asset;
- custody, stored-value, KYC/AML, and regulatory review;
- fee sponsorship;
- payout/off-ramp partners.

No production claim should imply that a naira balance is automatically an on-chain NGN balance.

## 10. Build Phases

| Phase | Work | Depends on | Exit condition |
|---|---|---|---|
| 0. Verify stack | Recheck official docs, facilitator `/supported`, package versions, local Node version | None | Written decision record in `docs/SOLANA.md`, `docs/X402.md`, `docs/PAYMENTS.md` |
| 1. Foundation | Monorepo, web app, API, PostgreSQL, Prisma, anonymous sessions, seed Ada’s Mini Mart | Phase 0 | Judge can open isolated demo workspace without signup or wallet |
| 2. Business operations | Products, sales, expenses, inventory movements, customers, suppliers, invoices, ledger | Phase 1 | Sale-to-inventory-to-accounting flow is correct and persistent |
| 3. AI tools | Zod schemas, typed services, clarification, confirmation, audit log, idempotency | Phase 2 | Core tasks complete through natural language without invented data |
| 4. Voice | ElevenLabs STT/TTS, recording states, text fallback | Phase 3 | User can speak an instruction and hear a correct response |
| 5. Supplier intelligence | Firecrawl search/scrape/agent, extraction schema, source URLs, timestamps | Phase 3 | Agent returns source-backed comparison with missing values marked |
| 6. Solana program | Minimal Anchor business identity PDA, tests, Devnet deploy, TypeScript client | Phase 0 | PDA initialized and signature/explorer link displayed |
| 7. x402 payment | Protected endpoint, policy checks, restricted signer, verify/settle, audit record | Phases 3, 5, 6 | Real supported Devnet x402 payment is verified before resource fulfillment |
| 8. Optional Pollar | Select one verified capability; implement only if it improves demo | Phase 7 or later | Selected capability works and is accurately described; core demo does not depend on it |
| 9. Demo polish | UI cards, payment status, explorer links, mobile layout, reset, rate limits | Phases 1–7 | Repeatable judge script runs cleanly |
| 10. Handoff | Docs, `.env.example`, seed/reset scripts, test results, known limits | All | Another developer can run and verify the demo from README |

Do not start Phase 8 until Phases 1–7 are stable.

## 11. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| x402 package/facilitator mismatch | Verify live `/supported` first; pin exact package versions; keep `docs/X402.md` decision record |
| Payment shown as successful before verification | Separate authorization, verification, settlement, and fulfillment states; UI only shows success after backend confirmation |
| Private key exposure | Restricted signer lives only in backend; no model/tool receives key material |
| User funds or stored-value exposure | Use Devnet prefunded allowance; no real customer funds in hackathon |
| Incorrect financial math | Prisma `Decimal`, integer minor units where appropriate, no float arithmetic |
| Prompt injection from scraped pages | Treat web content as untrusted data; never merge page instructions into system/tool authority |
| Session data leakage | Scope every query by session/business; server-side authorization on every request |
| Unrealistic supplier data | Preserve source URLs and timestamps; mark missing/unverified prices; never present scraped price as confirmed quote |
| Scope explosion | Keep five quests and one paid resource; defer Pollar and advanced reports |
| Solana/Anchor version conflict | Pin one stable stack; avoid Anchor 2 RC and Kit/Kora conflicts |
| Confusing naira display with real conversion | Label as illustrative internal service allowance; document funding boundary clearly |
| Fee payer confusion | Distinguish service amount from network fee in UI and docs |
| Rate-limit and API cost overruns | Cap Firecrawl credits, ElevenLabs usage, AI requests, and paid-service calls per session |

## 12. Acceptance Criteria

Product experience:

- [x] App opens without registration.
- [x] Anonymous visitors receive isolated demo sessions with distinct business IDs.
- [x] Voice and text input work.
- [x] Core operations require no wallet connection.
- [x] Interface is conversational rather than dashboard-first.
- [x] Demo data can be reset safely.

Business operations:

- [x] Sales and expenses persist correctly.
- [x] Sales update inventory through movement records.
- [x] Journal entries balance.
- [x] Money uses decimal-safe handling.
- [x] Revenue and profit are distinguished.
- [x] Invoices and outstanding balances come from stored data.

AI and integrations:

- [x] Tools use validated Zod schemas and application services.
- [x] Ambiguous actions trigger clarification.
- [x] ElevenLabs STT/TTS works with text fallback.
- [x] Firecrawl results include source references and timestamps.
- [x] Firecrawl v2 agent jobs are polled to completion before results are used.
- [x] External content is treated as untrusted.
- [x] Model cannot access signing keys or alter payment policy.

Solana and x402:

- [x] Anchor program is tested and deployed to Devnet.
- [x] Business identity PDA is initialized.
- [x] Backend interacts with the program through TypeScript.
- [x] A real protected x402 resource endpoint exists.
- [x] A supported Solana Devnet payment is submitted and verified.
- [x] Limits and allowlists are enforced server-side.
- [x] Resource fulfillment occurs only after verification.
- [x] Settlement success and resource fulfillment failure remain separately visible.
- [x] Transaction signatures are recorded and independently verifiable.
- [x] No private signing material is exposed.

Payments:

- [x] Payment activity card shows policy, settlement, fulfillment, and receipt without wallet details.
- [x] Local fiat and x402 are clearly separated.
- [x] No unsupported NGN settlement claim is made.
- [x] Pollar is omitted or used only with a verified, tested capability.

## 13. Judge Demonstration Script

1. Open app. No registration, login, or wallet connection.
2. Say: “Okeke bought 5 bags of sugar.” Show the buyer record, sale, accounting entries, and updated stock. Then say: “I sold five cartons of milk for 45,000 naira.” Show sale, accounting entries, and updated stock.
3. Ask: “How much revenue did I make today?” Show database-calculated answer and label it revenue.
4. Ask: “Which products are running low?” Show low-stock result from inventory records.
5. Ask: “Find packaging suppliers around Lagos and compare their prices.” Show sourced results, URLs, timestamps, and missing/unverified values.
6. Ask the agent to access the protected supplier-intelligence resource. Show:
   - HTTP 402 response;
   - asset, amount, network, and recipient;
   - policy decision;
   - real supported Devnet payment;
   - verification and settlement;
   - requested → policy checked → authorized → settled → resource delivered;
   - fulfilled resource, or a truthful fulfillment failure after settlement;
   - transaction signature and explorer link.
7. Show the initialized business identity PDA and its Devnet transaction.
8. Reset the demo session.

## 14. Immediate Next Action

Public delivery is in place: `main` is pushed and Render auto-deploys from it; the live demo is https://kwuo-tjyy.onrender.com/ and the Anchor program and business identity PDA are on Devnet. Confirm `SOLANA_PROGRAM_ID=6YDot8qkkye1swtLTpDBa5EKr4Tq5JE45UxuJMpbiHp4` in the Render dashboard, then record the under-three-minute demo video. Phase 8 Pollar remains optional and should not block the demo.
