-- Migration 01: guest members (people without an account).
--
-- Run this ONCE, in the Supabase SQL Editor, if you already ran an earlier
-- version of schema.sql. Fresh projects should just run schema.sql instead.
--
-- What changes: expenses, shares and payments used to point at profiles.id,
-- which only exists for signed-up accounts. They now point at group_members.id,
-- so a participant can be either a real user or a name someone typed in.
--
-- Existing data is preserved: every expense/payment is re-pointed at the
-- matching membership row. The whole thing runs in one transaction, so if any
-- step fails nothing is applied.

begin;

-- ---------------------------------------------------------------------------
-- 1. group_members becomes the participant table
-- ---------------------------------------------------------------------------

alter table public.group_members add column if not exists id uuid not null default gen_random_uuid();
alter table public.group_members drop constraint if exists group_members_pkey;
alter table public.group_members add primary key (id);
alter table public.group_members alter column user_id drop not null;
alter table public.group_members add column if not exists guest_name text;

alter table public.group_members
  add constraint group_members_group_id_user_id_key unique (group_id, user_id);

alter table public.group_members
  add constraint member_is_user_or_guest check (
    (user_id is not null and guest_name is null)
    or (user_id is null and guest_name is not null and length(btrim(guest_name)) > 0)
  );

-- ---------------------------------------------------------------------------
-- 2. Safety net: restore membership rows for anyone who left the group but is
--    still referenced by an expense or payment, so nothing is orphaned below.
-- ---------------------------------------------------------------------------

insert into public.group_members (group_id, user_id)
select distinct t.group_id, t.uid
from (
  select group_id, paid_by as uid from public.expenses
  union
  select e.group_id, s.user_id from public.expense_shares s
    join public.expenses e on e.id = s.expense_id
  union
  select group_id, from_user from public.payments
  union
  select group_id, to_user from public.payments
) t
where t.uid is not null
  and not exists (
    select 1 from public.group_members gm
    where gm.group_id = t.group_id and gm.user_id = t.uid
  );

-- ---------------------------------------------------------------------------
-- 3. expenses.paid_by : profiles.id -> group_members.id
-- ---------------------------------------------------------------------------

alter table public.expenses add column paid_by_member uuid;

update public.expenses e
set paid_by_member = gm.id
from public.group_members gm
where gm.group_id = e.group_id and gm.user_id = e.paid_by;

alter table public.expenses alter column paid_by_member set not null;
alter table public.expenses drop column paid_by;
alter table public.expenses rename column paid_by_member to paid_by;
alter table public.expenses
  add constraint expenses_paid_by_fkey foreign key (paid_by) references public.group_members (id);

-- ---------------------------------------------------------------------------
-- 4. expense_shares.user_id -> member_id
-- ---------------------------------------------------------------------------

alter table public.expense_shares add column member_id uuid;

update public.expense_shares s
set member_id = gm.id
from public.expenses e, public.group_members gm
where e.id = s.expense_id
  and gm.group_id = e.group_id
  and gm.user_id = s.user_id;

alter table public.expense_shares alter column member_id set not null;
alter table public.expense_shares drop constraint if exists expense_shares_pkey;
alter table public.expense_shares drop column user_id;
alter table public.expense_shares add primary key (expense_id, member_id);
alter table public.expense_shares
  add constraint expense_shares_member_id_fkey foreign key (member_id) references public.group_members (id);

-- ---------------------------------------------------------------------------
-- 5. payments.from_user / to_user -> from_member / to_member
-- ---------------------------------------------------------------------------

alter table public.payments add column from_member uuid;
alter table public.payments add column to_member uuid;

update public.payments p
set from_member = gm.id
from public.group_members gm
where gm.group_id = p.group_id and gm.user_id = p.from_user;

update public.payments p
set to_member = gm.id
from public.group_members gm
where gm.group_id = p.group_id and gm.user_id = p.to_user;

alter table public.payments alter column from_member set not null;
alter table public.payments alter column to_member set not null;
alter table public.payments drop column from_user;
alter table public.payments drop column to_user;
alter table public.payments
  add constraint payments_from_member_fkey foreign key (from_member) references public.group_members (id);
alter table public.payments
  add constraint payments_to_member_fkey foreign key (to_member) references public.group_members (id);
alter table public.payments
  add constraint payments_distinct_members check (from_member <> to_member);

create index if not exists group_members_group_idx on public.group_members (group_id);

-- ---------------------------------------------------------------------------
-- 6. Functions that referenced the old columns
-- ---------------------------------------------------------------------------

create or replace function public.join_group_with_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
begin
  select id into v_group_id
  from groups
  where invite_code = upper(btrim(p_code));

  if v_group_id is null then
    raise exception 'No group found with that invite code.';
  end if;

  insert into group_members (group_id, user_id)
  values (v_group_id, auth.uid())
  on conflict (group_id, user_id) do nothing;

  return v_group_id;
end;
$$;

create or replace function public.add_expense(
  p_group_id uuid,
  p_description text,
  p_amount numeric,
  p_paid_by uuid,
  p_shares jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_expense_id uuid;
  v_sum numeric;
  v_bad_member uuid;
begin
  select coalesce(sum((share ->> 'amount')::numeric), 0)
  into v_sum
  from jsonb_array_elements(p_shares) as share;

  if round(v_sum, 2) <> round(p_amount, 2) then
    raise exception 'Shares add up to % but the expense total is %.', v_sum, p_amount;
  end if;

  select m into v_bad_member
  from (
    select (share ->> 'member_id')::uuid as m
    from jsonb_array_elements(p_shares) as share
    union all
    select p_paid_by
  ) ids
  where not exists (
    select 1 from group_members gm
    where gm.id = ids.m and gm.group_id = p_group_id
  )
  limit 1;

  if v_bad_member is not null then
    raise exception 'That person is not a member of this group.';
  end if;

  insert into expenses (group_id, description, amount, paid_by, created_by)
  values (p_group_id, p_description, p_amount, p_paid_by, auth.uid())
  returning id into v_expense_id;

  insert into expense_shares (expense_id, member_id, amount)
  select v_expense_id, (share ->> 'member_id')::uuid, (share ->> 'amount')::numeric
  from jsonb_array_elements(p_shares) as share
  where (share ->> 'amount')::numeric > 0;

  return v_expense_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Policies for managing guests
-- ---------------------------------------------------------------------------

drop policy if exists "members add guests" on public.group_members;
drop policy if exists "members rename guests" on public.group_members;
drop policy if exists "members remove guests" on public.group_members;

create policy "members add guests" on public.group_members
  for insert to authenticated
  with check (public.is_group_member(group_id) and user_id is null);
create policy "members rename guests" on public.group_members
  for update to authenticated
  using (public.is_group_member(group_id) and user_id is null)
  with check (public.is_group_member(group_id) and user_id is null);
create policy "members remove guests" on public.group_members
  for delete to authenticated
  using (public.is_group_member(group_id) and user_id is null);

commit;
