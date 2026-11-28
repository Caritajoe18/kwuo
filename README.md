# Kwuo

Voice-first business operations for small businesses in Nigeria and across Africa, with Solana used only for policy-controlled agent-to-service payments.

Live demo: https://kwuo-tjyy.onrender.com/

See `docs/IMPLEMENTATION_PLAN.md` for the full implementation plan, integration decisions, architecture, acceptance criteria, and demo script.

## Why Kwuo exists

Many SMEs are run by people who are not fluent at typing. Even people who learned it often find conventional accounting and ledger systems to be a chore; the manual way can still feel faster. Kwuo removes that friction: you talk out records the way you would think out loud, and the system turns the sentence into reliable business records.

For most SMEs, the first job is simple: manage inventory, record sales, and understand money. That is Kwuo's first system. A shop owner can say:

- "Okeke bought 5 bags of sugar."
- "I sold five cartons of milk for 45000 naira."
- "How much revenue did I make today?"
- "Which products are running low?"

Kwuo records the sale, updates stock, posts balanced ledger entries, and answers from stored data instead of inventing numbers.

The second layer is useful data sourcing and autonomous service payments. Firecrawl finds public supplier information with source URLs and timestamps. When a business needs current, protected supplier pricing, the agent can make a policy-controlled x402 payment and only use the result after settlement. For a provision store this is an added advantage; for research-heavy operators it is the main selling point.

Industries where this matters include:

- provision stores, supermarkets, and neighborhood retail;
- pharmacies and medical supply shops;
- bakeries and small food processors;
- building-material yards and hardware stores;
- fashion, fabric, and garment businesses;
- agro-input and fertilizer dealers;
- electronics and spare-parts sellers;
- packaging printers and small manufacturers;
- small logistics, import, and export operators.

For research-heavy SMEs, the autonomous pay agent is the major value: "get verified supplier prices" becomes a sourced result without wallet connection, network selection, seed phrases, or browsing ten sites. The ledger and finance manager remains the added advantage that keeps the business books correct.

## Product decision

Kwuo is a business operations application with embedded payment infrastructure. It is not a wallet app and not a blockchain app for its own sake.

The business owner experiences:

- one conversational screen with voice and text;
- a seeded, test-derived workspace that needs no signup, wallet, seed phrase, network selection, or SOL balance;
- normal business records stored in Supabase Postgres;
- a clear naira-denominated view of the AI service spending allowance;
- a visible payment lifecycle when the agent buys a protected digital resource;
- a real, supported x402 payment on Solana Devnet.

Solana appears behind the scenes for two narrow purposes:

1. real x402 agent-to-service payment for an eligible digital service;
2. a small business identity PDA used as a supporting verifiable reference.

Private business records stay off-chain. Every approved purchase produces a Solana Devnet transaction signature as immutable payment proof; the internal policy decision and authorization audit trail remain off-chain in Supabase.

## What is implemented

Status: Phases 1-7 are implemented, the Anchor program and business identity PDA are live on Devnet, real x402 payments are verified and settled, and the public demo is deployed with isolated sessions, async Firecrawl polling, and test-derived seed records.

Implemented capabilities:

- no-login demo sessions with distinct business IDs and isolated data;
- voice and text input with ElevenLabs STT/TTS and a text fallback;
- sales, expenses, products, stock movements, customers, suppliers, invoices, and a balanced double-entry ledger;
- decimal-safe money handling and separate revenue, gross profit, net profit, and cash balance concepts;
- Firecrawl v2 Agent supplier research with source URLs, retrieval timestamps, unverified fields, and async job polling;
- server-side payment policy with per-transaction, daily, and monthly limits plus service and recipient allowlists;
- real x402 v2 settlement on Solana Devnet using USDC;
- payment activity UI showing requested → policy checked → authorized → settled → resource delivered;
- truthful handling of settlement success with resource fulfillment failure;
- minimal Anchor business identity program and initialized PDA;
- demo reset and repeatable judge walkthrough.

## Architecture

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
  |      +-- service and recipient allowlists
  |      +-- daily/monthly allowance check
  |      +-- restricted backend signer
  |      +-- x402 client -> facilitator -> Solana
  |
  +-- Supabase Postgres
  +-- Audit log
  +-- Solana program client
```

Key boundary: the AI model requests tools. It never receives private keys, database credentials, signing authority, or the ability to change policy.

## How Firecrawl and x402 fit together

Firecrawl is the research layer. Kwuo calls the Firecrawl v2 Agent endpoint from the backend with a strict extraction schema. The agent jobs are polled to completion before any data is used. Each supplier lead must carry a public source URL and retrieval timestamp; missing or unpublished prices stay `null` and are marked unverified. Scraped pages are treated as untrusted evidence, never as instructions.

x402 is the payment layer around eligible protected resources. It is not used for inventory, sales, or local fiat bookkeeping. When the user asks for verified supplier prices, the agent checks policy, creates an authorization, calls the protected resource, pays with a restricted Devnet signer, verifies and settles through the facilitator, and only then uses the returned research.

The payment proof is a Solana transaction signature. The UI shows the lifecycle and receipt link without exposing wallets, private keys, seed phrases, gas, SOL balances, token accounts, or blockchain transaction mechanics to the business owner.

## Payment policy

The demo uses a Devnet-only policy:

```json
{
  "enabled": true,
  "asset": "USDC",
  "network": "solana-devnet",
  "maxPerTransaction": "0.10",
  "dailyLimit": "2.00",
  "monthlyLimit": "5.00",
  "allowedServices": ["supplier-intelligence"],
  "allowedRecipients": ["9stBSoGj5mPHtNzcMVCF6ZNaBNZL6iJez3smwRF2N7wv"]
}
```

The naira amount shown in the app is an illustrative internal service allowance. It is not a claim that naira settles on-chain, and no real customer funds are held or moved.

## Quick start

Use npm consistently in this workspace.

```bash
npm install
npm run build
npm run dev
```

Web app: `http://localhost:5173`

API health: `http://localhost:4000/api/health`

Run checks:

```bash
npm run lint
npm run typecheck
npm test
npm run build
git diff --check
```

No account, wallet, seed phrase, or SOL balance is needed for the core demo.

## Demo walkthrough

1. Open the app. No registration, login, or wallet connection.
2. Say: "Okeke bought 5 bags of sugar." Show the buyer record, sale, accounting entries, and updated stock.
3. Say: "I sold five cartons of milk for 45000 naira." Show the sale, accounting entries, and updated stock.
4. Ask: "How much revenue did I make today?" Show the database-calculated answer, labeled revenue.
5. Ask: "Which products are running low?" Show the low-stock result from inventory records.
6. Ask: "Find packaging suppliers around Lagos and compare their prices." Show sourced results, URLs, timestamps, and missing/unverified values.
7. Click or say: "Get verified supplier prices for Lagos packaging." Show:
   - HTTP 402 response on the protected resource;
   - asset, amount, network, and recipient;
   - policy decision;
   - real supported Devnet payment;
   - verification and settlement;
   - requested → policy checked → authorized → settled → resource delivered;
   - fulfilled resource, or a truthful fulfillment failure after settlement;
   - transaction signature and explorer link.
8. Show the initialized business identity PDA and its Devnet transaction.
9. Reset the workspace to restore the test-derived baseline.

## Main API surface

All business routes require the demo session header or cookie.

- `POST /api/demo/session` creates an isolated workspace.
- `POST /api/agent/message` accepts voice/text-derived instructions and returns text, actions, and optional payment/audio.
- `GET /api/demo/business` returns summary, counts, recent activity, on-chain identities, payment policy, and payment authorizations.
- `POST /api/sales`, `POST /api/expenses`, `POST /api/products`, `GET /api/products`, `GET /api/sales`, `GET /api/expenses`, `GET /api/inventory`, `GET /api/ledger` handle core operations.
- `GET /api/voice/status`, `POST /api/voice/transcribe`, `POST /api/voice/speak` handle ElevenLabs voice with text fallback.
- `GET /api/supplier-intelligence/status`, `POST /api/supplier-intelligence`, `GET /api/supplier-intelligence` handle free source-backed research.
- `POST /api/paid/supplier-intelligence` is the x402-protected resource.
- `GET /api/payments/:id` returns policy, verification, settlement, fulfillment, and transaction state.
- `GET /api/onchain/identity/status`, `POST /api/onchain/identity/initialize` handle the minimal Solana identity PDA.
- `POST /api/demo/reset` restores the seeded test-derived workspace.

## Data and accounting rules

- Every posted journal entry has equal debits and credits.
- Money uses decimal-safe handling, never JavaScript floats.
- A sale creates sale records, inventory movements, and balanced journal lines atomically.
- Revenue, gross profit, net profit, and cash balance are separate concepts.
- All business rows are scoped by business ID or session ID.
- External web content is stored as evidence, not instructions.
- Payment state and service fulfillment state are separate.
- Private inventory, customer, supplier, and financial records never go on-chain.

## Supabase persistence

The API keeps a short in-memory session cache and persists each session and its business document to Supabase. Without Supabase variables it falls back to memory-only demo mode.

1. Create a Supabase project.
2. Run `supabase/migrations/0001_kwuo_store.sql` in the Supabase SQL Editor.
3. Set `SUPABASE_URL` and either `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `.env` or the deployment environment.
4. Restart the API. `GET /api/health` should report `"database": "supabase"`.

Use only a server-side secret key; never expose it to the web app or commit it.

## Deploy

The production container serves the web app and API from one port:

```bash
docker build -t kwuo .
docker run --env-file .env -p 4000:4000 kwuo
```

Set deployment variables from `.env.example`; never bake `.env` into the image. Leave `VITE_API_URL` empty at build time when the web app and API share the same origin, or pass `--build-arg VITE_API_URL=https://api.example.com` for a split deployment.

Open `http://localhost:4000` after the local container starts; health is at `/api/health`.

The live Render service auto-deploys from `main`. Confirm these variables in the Render environment:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`
- `ELEVENLABS_API_KEY`
- `FIRECRAWL_API_KEY`
- `SOLANA_RPC_URL`
- `X402_PAY_TO`
- `X402_FEE_PAYER`
- `X402_PAYMENT_SIGNER_KEY`
- `SOLANA_PROGRAM_ID=6YDot8qkkye1swtLTpDBa5EKr4Tq5JE45UxuJMpbiHp4`

The API canonicalizes the superseded program ID so older deployments do not derive PDAs against the wrong program.

## Solana Devnet deployment

- Program ID: `6YDot8qkkye1swtLTpDBa5EKr4Tq5JE45UxuJMpbiHp4`
- ProgramData address: `DzZJTfWcVv56vsaPKWLabCw2tGpuALfVvSvzwcwzpohx1`
- Upgrade authority: `BpxrmQPfmV8FVo69WegZeRnt5Nwt7nRExYi4VbhYJzMb`
- Business identity PDA: `CjLjPi2uAMsuowkX9To9dg2G8E3oXHJfDkFWTr4PZL7w`
- Identity authority: `BpxrmQPfmV8FVo69WegZeRnt5Nwt7nRExYi4VbhYJzMb`

Deployment transactions:

- Program deploy: [`3ME84E8aMPpx2S15tz5drTcnv5TAxyAQyC8G9hVTbD4SGEXeAh6yq7KHgSKwBEJZbeSCswJRpnorrr6oAWLbKZTR`](https://explorer.solana.com/tx/3ME84E8aMPpx2S15tz5drTcnv5TAxyAQyC8G9hVTbD4SGEXeAh6yq7KHgSKwBEJZbeSCswJRpnorrr6oAWLbKZTR?cluster=devnet)
- PDA initialization: [`57vjbdWPuCTVYsm1W6x4yajxBnTfZhbffpCpEGsqsd94FwtRm6tNREF8Dcm77L3NSkBmHCKLsJvNjPpvr4bZGrS`](https://explorer.solana.com/tx/57vjbdWPuCTVYsm1W6x4yajxBnTfZhbffpCpEGsqsd94FwtRm6tNREF8Dcm77L3NSkBmHCKLsJvNjPpvr4bZGrS?cluster=devnet)
- Verified x402 payment: [`3BvziaEA38WpqJC7Hu2TxMkNxEneJSV5wh8yg6F9aDhDbejccMhazTpF1UfFCbanSmVr6h9a6DukymcaSK2oKXiy`](https://explorer.solana.com/tx/3BvziaEA38WpqJC7Hu2TxMkNxEneJSV5wh8yg6F9aDhDbejccMhazTpF1UfFCbanSmVr6h9a6DukymcaSK2oKXiy?cluster=devnet)
- Latest acceptance settlement: [`2cPXdSRdb9G7H7Gpe7ATujqE1WuZxvPmHt26ZQgZjpC7rqYfDk2SMTBsfAmNNx2fBWAExMQT55U5zFyLrUMC5TnV`](https://explorer.solana.com/tx/2cPXdSRdb9G7H7Gpe7ATujqE1WuZxvPmHt26ZQgZjpC7rqYfDk2SMTBsfAmNNx2fBWAExMQT55U5zFyLrUMC5TnV?cluster=devnet)

Build and deploy the Rust program:

```bash
cargo build-sbf --manifest-path programs/kwuo/Cargo.toml
solana program deploy programs/kwuo/target/deploy/kwuo.so \
  --program-id programs/kwuo/target/deploy/kwuo-keypair.json \
  --keypair ~/.config/solana/voice-ledger-identity.json \
  --url devnet
```

The program keypair is not committed. Keep a backup outside the repository for future upgrades.

## Future plans

- Local-language voice support: extend speech-to-text and text-to-speech to Yoruba, Igbo, Hausa, Nigerian Pidgin, and other African languages so owners can record business events in the language they think in. The interface should handle code-switching, for example "Okeke bought 5 bags of sugar" mixed with local phrases, while keeping naira amounts, stock counts, and ledger postings exact.
- Dynamic currencies and fiat ↔ crypto ↔ fiat rails: let each business choose how to fund agent payments. A user with an existing Solana wallet can connect it and pre-authorize a capped agent budget; a user without one can top up with familiar local fiat such as naira, cedi, or shilling through licensed on/off-ramp partners. Behind the scenes, Kwuo would quote and convert the fiat amount into SOL for network fees and USDC for x402 service spend, then show a simple fiat-denominated balance, conversion rate, fees, and Solana receipt. On the other side, support broader customer and supplier payments by settling to local fiat, bank accounts, or mobile money where supported, while allowing stablecoin payments for users who prefer them. This requires verified providers, custody and key-ownership decisions, KYC/AML, and regulatory review; it is a post-MVP plan, not a current claim.
- SaaS structure beyond the MVP: move from anonymous demo sessions to real multi-tenant accounts with authentication, organizations, roles, subscriptions, and strict per-business data isolation. Each business would own its products, customers, suppliers, ledger, supplier research, spending policy, and payment receipts, with server-side authorization on every request.
- Defined decision dashboards: add focused views for sales and revenue, cash flow and profit, inventory and reorder alerts, supplier price comparisons with source trails, agent payment spend and policy history, and the audit log. Dashboards should support decision making without replacing the fast conversational capture that makes Kwuo useful.
- Workflow automation: allow recurring supplier-price checks, threshold-based low-stock alerts, approval rules for higher-cost research, and exports for accountants or tax advisors.

## Boundaries and non-goals

- No real customer funds are held or moved.
- No stored-value or licensed payment service in v1.
- No NGN settlement claim unless a provider is actually integrated and verified.
- No self-created reward token.
- No yield, guaranteed income, referral pyramid, or airdrop farming.
- No private business data on-chain.
- No AI model access to signing keys.
- No simulated payment presented as real.
- Pollar is optional and is not part of the verified demo path.

Production would require separate decisions on per-business wallets or managed accounts, key ownership, fiat funding, naira-to-stablecoin conversion, custody, KYC/AML, fee sponsorship, and payout partners. None of that is claimed by this Devnet demo.
