# Kwuo

Voice-first business operations for small businesses, with Solana used only for policy-controlled agent-to-service payments.

Live demo: https://kwuo-tjyy.onrender.com/

See `docs/IMPLEMENTATION_PLAN.md` for the implementation plan and integration decisions.

## Quick start

```bash
npm install
npm run build
npm run dev
```

Web app: `http://localhost:5173`

API: `http://localhost:4000/api/health`

Run checks:

```bash
npm run lint
npm run typecheck
npm test
```

No account, wallet, seed phrase, or SOL balance is needed for the core demo.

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

## Solana Devnet deployment

- Program ID: `6YDot8qkkye1swtLTpDBa5EKr4Tq5JE45UxuJMpbiHp4`
- ProgramData address: `DzZJTfWcVv56vsaPKWLabCw2tGpuALFvSvzwcwzpohx1`
- Upgrade authority: `BpxrmQPfmV8FVo69WegZeRnt5Nwt7nRExYi4VbhYJzMb`
- Business identity PDA: `CjLjPi2uAMsuowkX9To9dg2G8E3oXHJfDkFWTr4PZL7w`
- Identity authority: `BpxrmQPfmV8FVo69WegZeRnt5Nwt7nRExYi4VbhYJzMb`

Deployment transactions:

- Program deploy: [`3ME84E8aMPpx2S15tz5drTcnv5TAxyAQyC8G9hVTbD4SGEXeAh6yq7KHgSKwBEJZbeSCswJRpnorrr6oAWLbKZTR`](https:x//explorer.solana.com/tx/3ME84E8aMPpx2S15tz5drTcnv5TAxyAQyC8G9hVTbD4SGEXeAh6yq7KHgSKwBEJZbeSCswJRpnorrr6oAWLbKZTR?cluster=devnet)
- PDA initialization: [`57vjbdWPuCTVYsm1W6x4yajxBnTfZhbffpCpEGsqsd94FwtRm6tNREF8Dcm77L3NSkBmHCKLsJvNjPpvr4bZGrS`](https://explorer.solana.com/tx/57vjbdWPuCTVYsm1W6x4yajxBnTfZhbffpCpEGsqsd94FwtRm6tNREF8Dcm77L3NSkBmHCKLsJvNjPpvr4bZGrS?cluster=devnet)
- Verified x402 payment: [`3BvziaEA38WpqJC7Hu2TxMkNxEneJSV5wh8yg6F9aDhDbejccMhazTpF1UfFCbanSmVr6h9a6DukymcaSK2oKXiy`](https://explorer.solana.com/tx/3BvziaEA38WpqJC7Hu2TxMkNxEneJSV5wh8yg6F9aDhDbejccMhazTpF1UfFCbanSmVr6h9a6DukymcaSK2oKXiy?cluster=devnet)

Build and deploy the Rust program:

```bash
cargo build-sbf --manifest-path programs/kwuo/Cargo.toml
solana program deploy programs/kwuo/target/deploy/kwuo.so \
  --program-id programs/kwuo/target/deploy/kwuo-keypair.json \
  --keypair ~/.config/solana/voice-ledger-identity.json \
  --url devnet
```

The program keypair is not committed. Keep a backup outside the repository for future upgrades.

The live Render service auto-deploys from `main`. Set `SOLANA_PROGRAM_ID=6YDot8qkkye1swtLTpDBa5EKr4Tq5JE45UxuJMpbiHp4` in the Render environment; the API also canonicalizes the superseded program ID so older deployments do not derive PDAs against the wrong program.
