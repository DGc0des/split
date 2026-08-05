-- Migration 02: let a whole group be deleted.
--
-- Run this ONCE in the Supabase SQL Editor, after migrate-01-guest-members.sql.
-- Fresh projects that ran the current schema.sql already have this and should
-- NOT run this file.
--
-- The problem: deleting a group cascades into expenses, payments AND
-- group_members. The foreign keys pointing at group_members were checked
-- immediately, so Postgres saw "an expense_share still references this member"
-- during the cascade and aborted with:
--
--   update or delete on table "group_members" violates foreign key constraint
--   "expense_shares_member_id_fkey" on table "expense_shares"
--
-- The fix: mark those foreign keys DEFERRABLE INITIALLY DEFERRED so integrity
-- is verified once at COMMIT, by which point every cascaded row is gone.
--
-- This does NOT weaken the guard that stops you removing a person who is part
-- of an expense: that delete still fails, just at commit instead of instantly.

begin;

alter table public.expenses
  drop constraint if exists expenses_paid_by_fkey;
alter table public.expenses
  add constraint expenses_paid_by_fkey
  foreign key (paid_by) references public.group_members (id)
  deferrable initially deferred;

alter table public.expense_shares
  drop constraint if exists expense_shares_member_id_fkey;
alter table public.expense_shares
  add constraint expense_shares_member_id_fkey
  foreign key (member_id) references public.group_members (id)
  deferrable initially deferred;

alter table public.payments
  drop constraint if exists payments_from_member_fkey;
alter table public.payments
  add constraint payments_from_member_fkey
  foreign key (from_member) references public.group_members (id)
  deferrable initially deferred;

alter table public.payments
  drop constraint if exists payments_to_member_fkey;
alter table public.payments
  add constraint payments_to_member_fkey
  foreign key (to_member) references public.group_members (id)
  deferrable initially deferred;

commit;
