-- Verification-only migration for the existing U.B.S-PROFORT Supabase schema.
-- The live project already has profiles/customer_records, owner-scoped RLS policies,
-- an app_private.is_admin() role check, and an auth.users profile trigger.
-- Do not replace those project-specific policies or the admin/trigger functions here.

do $$
begin
  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'profiles' and c.relrowsecurity
  ) then
    raise exception 'RLS must be enabled on public.profiles';
  end if;

  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'customer_records' and c.relrowsecurity
  ) then
    raise exception 'RLS must be enabled on public.customer_records';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles'
      and policyname = 'profiles_select_own'
      and qual like '%auth.uid()%'
  ) then
    raise exception 'Missing owner-scoped profile read policy';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'customer_records'
      and policyname = 'customer_records_select_own'
      and qual like '%auth.uid()%'
  ) then
    raise exception 'Missing owner-scoped customer-record read policy';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'customer_records'
      and policyname = 'customer_records_insert_own'
      and with_check like '%auth.uid()%'
  ) then
    raise exception 'Missing owner-scoped customer-record insert policy';
  end if;
end;
$$;
