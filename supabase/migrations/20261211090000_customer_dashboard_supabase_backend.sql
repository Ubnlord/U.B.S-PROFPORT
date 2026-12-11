-- Customer dashboard data foundation for Supabase.
-- New tables start empty; no balances, transactions, or customer records are fabricated.
create table if not exists public.customer_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_label text not null default 'Customer account',
  account_reference text unique,
  currency text not null default 'USD' check (currency in ('USD','EUR','JPY','KRW')),
  balance numeric(20,2) not null default 0 check (balance >= 0),
  status text not null default 'active' check (status in ('active','suspended','blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.customer_transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reference text unique,
  transaction_type text not null,
  currency text not null check (currency in ('USD','EUR','JPY','KRW')),
  amount numeric(20,2) not null check (amount >= 0),
  description text not null default '',
  status text not null default 'pending' check (status in ('pending','completed','rejected')),
  created_at timestamptz not null default now()
);
create table if not exists public.customer_support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open','replied','closed')),
  admin_reply text,
  created_at timestamptz not null default now(),
  replied_at timestamptz
);
alter table public.customer_accounts enable row level security;
alter table public.customer_transactions enable row level security;
alter table public.customer_support_messages enable row level security;
drop policy if exists "customers read own accounts" on public.customer_accounts;
create policy "customers read own accounts" on public.customer_accounts for select to authenticated using (user_id = (select auth.uid()) or public.current_user_is_admin());
drop policy if exists "customers read own transactions" on public.customer_transactions;
create policy "customers read own transactions" on public.customer_transactions for select to authenticated using (user_id = (select auth.uid()) or public.current_user_is_admin());
drop policy if exists "customers read own support" on public.customer_support_messages;
create policy "customers read own support" on public.customer_support_messages for select to authenticated using (user_id = (select auth.uid()) or public.current_user_is_admin());
drop policy if exists "customers create own support" on public.customer_support_messages;
create policy "customers create own support" on public.customer_support_messages for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "admins read customer profiles" on public.profiles;
create policy "admins read customer profiles" on public.profiles for select to authenticated using (public.current_user_is_admin());
