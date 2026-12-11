-- Allow signed-in customers and verified administrators to read dashboard records.
-- Row-level security remains responsible for limiting which rows each user can see.
-- Anonymous users receive no table privileges.
grant select on table public.customer_accounts, public.customer_transactions, public.customer_support_messages to authenticated;
grant insert on table public.customer_support_messages to authenticated;
