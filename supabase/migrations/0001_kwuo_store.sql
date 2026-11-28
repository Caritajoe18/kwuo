create table if not exists public.kwuo_businesses (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.kwuo_sessions (
  token uuid primary key,
  business_id text not null references public.kwuo_businesses(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists kwuo_sessions_expires_at_idx on public.kwuo_sessions (expires_at);

alter table public.kwuo_businesses enable row level security;
alter table public.kwuo_sessions enable row level security;

drop policy if exists "kwuo_businesses_service_role_all" on public.kwuo_businesses;
create policy "kwuo_businesses_service_role_all"
on public.kwuo_businesses
for all
to service_role
using (true)
with check (true);

drop policy if exists "kwuo_sessions_service_role_all" on public.kwuo_sessions;
create policy "kwuo_sessions_service_role_all"
on public.kwuo_sessions
for all
to service_role
using (true)
with check (true);
