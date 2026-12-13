-- Migration safety ledger for resumable Cloud SQL -> Supabase imports.
-- This records each attempt. A process interruption leaves status='running',
-- making an incomplete attempt visible; retries replay deterministic upserts.
create table if not exists public.cloudsql_sync_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null check (status in ('running', 'completed', 'partial', 'blocked')),
  backup_reference text not null,
  source_counts jsonb not null default '{}'::jsonb,
  destination_counts_before jsonb not null default '{}'::jsonb,
  destination_counts_after jsonb not null default '{}'::jsonb,
  warnings jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

alter table public.cloudsql_sync_runs enable row level security;
revoke all on table public.cloudsql_sync_runs from public, anon, authenticated;
grant select, insert, update on table public.cloudsql_sync_runs to service_role;
