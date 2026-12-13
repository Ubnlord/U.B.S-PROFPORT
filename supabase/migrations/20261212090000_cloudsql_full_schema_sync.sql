-- Full Google Cloud SQL -> Supabase PostgreSQL Schema Parity Migration
-- Mirrors all tables from src/db/schema.ts with strict Row-Level Security (RLS)
-- and column-level protection on sensitive authentication fields.

create table if not exists public.users (
  id serial primary key,
  uid text unique,
  email text not null unique,
  password_hash text,
  full_name text not null,
  role text not null default 'user',
  status text not null default 'active',
  preferred_currency text not null default 'USD',
  preferred_language text not null default 'en',
  profile_image text,
  phone text,
  county text,
  country text,
  home_address text,
  city text,
  state text,
  postal_code text,
  date_of_birth text,
  occupation text,
  account_type text not null default 'Private Checking',
  account_number text not null unique,
  iban text not null,
  balance_usd double precision not null default 0,
  balance_eur double precision not null default 0,
  balance_jpy double precision not null default 0,
  balance_krw double precision not null default 0,
  require_tax_code boolean not null default false,
  require_cot_code boolean not null default false,
  require_imf_code boolean not null default false,
  created_at timestamp without time zone default now()
);

create table if not exists public.cards (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  card_type text not null,
  card_number text not null,
  expiry_date text not null,
  cvv text not null,
  cardholder_name text not null,
  status text not null default 'active',
  daily_limit double precision not null default 5000,
  created_at timestamp without time zone default now()
);

create table if not exists public.transactions (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  reference text not null,
  type text not null,
  currency text not null default 'USD',
  amount double precision not null,
  recipient_name text,
  recipient_account text,
  bank_name text,
  description text not null,
  status text not null default 'completed',
  created_at timestamp without time zone default now()
);

create table if not exists public.loans (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  amount double precision not null,
  currency text not null default 'USD',
  term_months integer not null,
  interest_rate double precision not null,
  purpose text not null,
  status text not null default 'pending',
  created_at timestamp without time zone default now()
);

create table if not exists public.investments (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  plan_name text not null,
  asset_class text not null,
  currency text not null default 'USD',
  amount_invested double precision not null,
  apy_percent double precision not null,
  status text not null default 'active',
  created_at timestamp without time zone default now()
);

create table if not exists public.compliance_codes (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  code_type text not null,
  code_value text not null,
  fee_amount double precision not null default 0,
  fee_currency text not null default 'USD',
  payment_status text not null default 'paid',
  payment_bank_name text,
  payment_account_name text,
  payment_account_number text,
  payment_routing_info text,
  payment_instructions text,
  payment_reference text,
  paid_at timestamp without time zone,
  note text,
  is_active boolean not null default true,
  used_at timestamp without time zone,
  created_at timestamp without time zone default now()
);

create table if not exists public.support_messages (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  sender_role text not null default 'user',
  subject text not null,
  message text not null,
  admin_reply text,
  status text not null default 'open',
  created_at timestamp without time zone default now(),
  replied_at timestamp without time zone
);

create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamp without time zone default now()
);

-- Indexes for common customer & admin lookups
create index if not exists idx_users_uid on public.users(uid);
create index if not exists idx_cards_user_id on public.cards(user_id);
create index if not exists idx_transactions_user_id on public.transactions(user_id);
create index if not exists idx_loans_user_id on public.loans(user_id);
create index if not exists idx_investments_user_id on public.investments(user_id);
create index if not exists idx_compliance_codes_user_id on public.compliance_codes(user_id);
create index if not exists idx_support_messages_user_id on public.support_messages(user_id);

-- Enforce Row-Level Security on every synced Cloud SQL table
alter table public.users enable row level security;
alter table public.cards enable row level security;
alter table public.transactions enable row level security;
alter table public.loans enable row level security;
alter table public.investments enable row level security;
alter table public.compliance_codes enable row level security;
alter table public.support_messages enable row level security;
alter table public.app_settings enable row level security;

-- Lock down password_hash and app_settings from anon/authenticated client queries
revoke all on table public.app_settings from anon, authenticated;
revoke all on table public.users from anon;
revoke select (password_hash) on table public.users from authenticated;

-- Helper to align serial sequences after explicit-ID sync from Cloud SQL
create or replace function public.sync_cloudsql_sequences()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform setval(pg_get_serial_sequence('public.users', 'id'), coalesce((select max(id) from public.users), 1), true);
  perform setval(pg_get_serial_sequence('public.cards', 'id'), coalesce((select max(id) from public.cards), 1), true);
  perform setval(pg_get_serial_sequence('public.transactions', 'id'), coalesce((select max(id) from public.transactions), 1), true);
  perform setval(pg_get_serial_sequence('public.loans', 'id'), coalesce((select max(id) from public.loans), 1), true);
  perform setval(pg_get_serial_sequence('public.investments', 'id'), coalesce((select max(id) from public.investments), 1), true);
  perform setval(pg_get_serial_sequence('public.compliance_codes', 'id'), coalesce((select max(id) from public.compliance_codes), 1), true);
  perform setval(pg_get_serial_sequence('public.support_messages', 'id'), coalesce((select max(id) from public.support_messages), 1), true);
end;
$$;

revoke all on function public.sync_cloudsql_sequences() from public, anon, authenticated;
grant execute on function public.sync_cloudsql_sequences() to service_role;

-- Owner-scoped read policies for authenticated clients (mutations stay server-side)
drop policy if exists "users read own record" on public.users;
create policy "users read own record" on public.users
  for select to authenticated
  using (uid = (select auth.uid())::text);

drop policy if exists "cards read own records" on public.cards;
create policy "cards read own records" on public.cards
  for select to authenticated
  using (exists (select 1 from public.users u where u.id = user_id and u.uid = (select auth.uid())::text));

drop policy if exists "transactions read own records" on public.transactions;
create policy "transactions read own records" on public.transactions
  for select to authenticated
  using (exists (select 1 from public.users u where u.id = user_id and u.uid = (select auth.uid())::text));

drop policy if exists "loans read own records" on public.loans;
create policy "loans read own records" on public.loans
  for select to authenticated
  using (exists (select 1 from public.users u where u.id = user_id and u.uid = (select auth.uid())::text));

drop policy if exists "investments read own records" on public.investments;
create policy "investments read own records" on public.investments
  for select to authenticated
  using (exists (select 1 from public.users u where u.id = user_id and u.uid = (select auth.uid())::text));

drop policy if exists "compliance codes read paid own records" on public.compliance_codes;
create policy "compliance codes read paid own records" on public.compliance_codes
  for select to authenticated
  using (
    payment_status = 'paid'
    and exists (select 1 from public.users u where u.id = user_id and u.uid = (select auth.uid())::text)
  );

drop policy if exists "support messages read own records" on public.support_messages;
create policy "support messages read own records" on public.support_messages
  for select to authenticated
  using (exists (select 1 from public.users u where u.id = user_id and u.uid = (select auth.uid())::text));
