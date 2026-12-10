-- Customer-owned profile and record storage for Supabase Auth.
-- Browser publishable keys are safe only while these RLS policies remain enabled.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  county text,
  country text,
  home_address text,
  city text,
  state text,
  postal_code text,
  date_of_birth text,
  occupation text,
  account_type text,
  preferred_currency text not null default 'USD',
  preferred_language text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  record_type text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.customer_records enable row level security;

drop policy if exists "Customers read own profile" on public.profiles;
create policy "Customers read own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "Customers create own profile" on public.profiles;
create policy "Customers create own profile" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));

drop policy if exists "Customers update own profile" on public.profiles;
create policy "Customers update own profile" on public.profiles
  for update to authenticated using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "Customers read own records" on public.customer_records;
create policy "Customers read own records" on public.customer_records
  for select to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "Customers create own records" on public.customer_records;
create policy "Customers create own records" on public.customer_records
  for insert to authenticated with check (owner_id = (select auth.uid()));

-- Admin status is read from app_metadata, which users cannot edit themselves.
create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

revoke all on function public.current_user_is_admin() from public;
grant execute on function public.current_user_is_admin() to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert on public.customer_records to authenticated;

-- Create a profile row for each new Auth user, including migrated accounts.
create or replace function public.handle_new_auth_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, county, country, home_address, city, state,
    postal_code, date_of_birth, occupation, account_type, preferred_currency, preferred_language)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'phone',
    new.raw_user_meta_data ->> 'county',
    new.raw_user_meta_data ->> 'country',
    new.raw_user_meta_data ->> 'home_address',
    new.raw_user_meta_data ->> 'city',
    new.raw_user_meta_data ->> 'state',
    new.raw_user_meta_data ->> 'postal_code',
    new.raw_user_meta_data ->> 'date_of_birth',
    new.raw_user_meta_data ->> 'occupation',
    new.raw_user_meta_data ->> 'account_type',
    coalesce(new.raw_user_meta_data ->> 'preferred_currency', 'USD'),
    coalesce(new.raw_user_meta_data ->> 'preferred_language', 'en')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user_profile();
