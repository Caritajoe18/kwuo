# Kwuo

Voice-first business operations for small businesses, with Solana used only for policy-controlled agent-to-service payments.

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
