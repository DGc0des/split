-- SplitApp database schema.
-- Run this once in a NEW Supabase project: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- If you already ran an earlier version of this file, run supabase/migrate-01-guest-members.sql
-- instead, which upgrades an existing database without losing data.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- One row per signed-up app user.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Someone',
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency text not null default 'EUR',
  invite_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

-- The people in a group. A member is EITHER a real app user (user_id set) OR a
-- guest that someone typed in by hand (guest_name set). Guests have no account
-- and never sign in, but are otherwise ordinary participants: they can pay for
-- expenses, owe shares, and appear in the settle-up plan.
--
-- Everything financial points at group_members.id, not at profiles.id, which is
-- what makes account-less participants possible.
create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  guest_name text,
  joined_at timestamptz not null default now(),
  -- A given account appears at most once per group. Guests are all distinct
  -- because NULLs do not collide in a unique index.
  unique (group_id, user_id),
  constraint member_is_user_or_guest check (
    (user_id is not null and guest_name is null)
    or (user_id is null and guest_name is not null and length(btrim(guest_name)) > 0)
  )
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  description text not null,
  amount numeric(12, 2) not null check (amount > 0),
  -- who actually paid the bill (may be a guest)
  paid_by uuid not null references public.group_members (id) deferrable initially deferred,
  -- which signed-in user entered it, for auditing
  created_by uuid not null references public.profiles (id),
  spent_at date not null default current_date,
  created_at timestamptz not null default now()
);

create table public.expense_shares (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  member_id uuid not null references public.group_members (id) deferrable initially deferred,
  amount numeric(12, 2) not null check (amount >= 0),
  primary key (expense_id, member_id)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  from_member uuid not null references public.group_members (id) deferrable initially deferred,
  to_member uuid not null references public.group_members (id) deferrable initially deferred,
  amount numeric(12, 2) not null check (amount > 0),
  note text,
  created_at timestamptz not null default now(),
  check (from_member <> to_member)
);

create index expenses_group_idx on public.expenses (group_id);
create index payments_group_idx on public.payments (group_id);
create index group_members_user_idx on public.group_members (user_id);
create index group_members_group_idx on public.group_members (group_id);

-- ---------------------------------------------------------------------------
-- Triggers & functions
-- ---------------------------------------------------------------------------

-- Create a profile automatically when a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Add the creator as the first member of every new group.
create or replace function public.handle_new_group()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.group_members (group_id, user_id)
  values (new.id, new.created_by);
  return new;
end;
$$;

create trigger on_group_created
  after insert on public.groups
  for each row execute function public.handle_new_group();

-- Membership check used by the row-level-security policies below.
-- SECURITY DEFINER so policies can consult group_members without recursing.
create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from group_members
    where group_id = gid and user_id = auth.uid()
  );
$$;

-- Join a group by invite code. SECURITY DEFINER because the caller can't see
-- the group row before being a member.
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

-- Insert an expense and its shares in one transaction, validating that the
-- shares add up to the total and that every participant belongs to the group.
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

  -- Every member referenced must belong to this group (guests included).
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
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;
alter table public.payments enable row level security;

-- Profiles: any signed-in user can read names; you can edit only your own.
create policy "profiles are readable" on public.profiles
  for select to authenticated using (true);
create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid());

-- Groups: visible to members; anyone can create their own; only the creator
-- can rename or delete.
create policy "members read groups" on public.groups
  for select to authenticated
  using (public.is_group_member(id) or created_by = auth.uid());
create policy "create groups" on public.groups
  for insert to authenticated with check (created_by = auth.uid());
create policy "creator updates group" on public.groups
  for update to authenticated using (created_by = auth.uid());
create policy "creator deletes group" on public.groups
  for delete to authenticated using (created_by = auth.uid());

-- Group members: members can see the roster and manage the guests they add.
-- Real accounts only ever join through join_group_with_code, never by a direct
-- insert, which is why the insert policy requires user_id to be null.
create policy "members read roster" on public.group_members
  for select to authenticated using (public.is_group_member(group_id));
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
create policy "leave group" on public.group_members
  for delete to authenticated using (user_id = auth.uid());

-- Expenses: any member of the group can read, add, edit and delete.
create policy "members read expenses" on public.expenses
  for select to authenticated using (public.is_group_member(group_id));
create policy "members add expenses" on public.expenses
  for insert to authenticated
  with check (public.is_group_member(group_id) and created_by = auth.uid());
create policy "members update expenses" on public.expenses
  for update to authenticated using (public.is_group_member(group_id));
create policy "members delete expenses" on public.expenses
  for delete to authenticated using (public.is_group_member(group_id));

-- Expense shares follow their parent expense.
create policy "members read shares" on public.expense_shares
  for select to authenticated using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  );
create policy "members write shares" on public.expense_shares
  for insert to authenticated with check (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  );
create policy "members delete shares" on public.expense_shares
  for delete to authenticated using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  );

-- Payments: any member of the group can read, record and delete.
create policy "members read payments" on public.payments
  for select to authenticated using (public.is_group_member(group_id));
create policy "members add payments" on public.payments
  for insert to authenticated with check (public.is_group_member(group_id));
create policy "members delete payments" on public.payments
  for delete to authenticated using (public.is_group_member(group_id));

-- ---------------------------------------------------------------------------
-- Realtime: let the app react live to changes made by other members.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.expenses;
alter publication supabase_realtime add table public.payments;
alter publication supabase_realtime add table public.group_members;
