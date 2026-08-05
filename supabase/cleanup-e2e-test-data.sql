-- Optional: remove the test data left behind by automated end-to-end testing.
--
-- Run this once in the Supabase SQL Editor, then delete this file. It only
-- touches rows created by the test harness:
--   * groups named "E2E <timestamp>"
--   * accounts at @splitdiag.io (splitapp-e2e-* / splitapp-diag-*)
--
-- Your own groups and account are not affected.

begin;

-- Children first, so the group delete is not blocked by member references.
delete from public.expense_shares
where expense_id in (
  select e.id from public.expenses e
  join public.groups g on g.id = e.group_id
  where g.name like 'E2E %'
);

delete from public.expenses
where group_id in (select id from public.groups where name like 'E2E %');

delete from public.payments
where group_id in (select id from public.groups where name like 'E2E %');

delete from public.groups where name like 'E2E %';

-- Test accounts. Deleting from auth.users cascades to profiles and to any
-- remaining membership rows.
delete from auth.users where email like '%@splitdiag.io';

commit;

-- What is left afterwards (should show only your real data):
select id, name, currency, created_at from public.groups order by created_at;
