-- Adds leave_group(), which powers swipe-to-leave/delete on the groups list.
-- Safe to run on an existing database; it only creates a function.
-- Dashboard -> SQL Editor -> New query -> paste -> Run.

-- Leaving a group is not a plain delete, for three reasons:
--
--   1. "creator deletes group" only lets created_by = auth.uid() delete a group,
--      so the last member out could not clean up unless they happened to own it.
--   2. expenses.paid_by, expense_shares.member_id and payments.from/to_member all
--      reference group_members(id) with no ON DELETE action, so removing a member
--      who ever paid for anything raises a foreign key violation.
--   3. Two people leaving at once could each observe the other still present and
--      both walk out, orphaning the group.
--
-- SECURITY DEFINER so it can act past those policies, with an explicit membership
-- check first so it can only ever act on the caller's own membership.
create or replace function public.leave_group(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member_id uuid;
  v_is_creator boolean;
  v_remaining int;
  v_referenced boolean;
  v_name text;
begin
  -- Serialize concurrent leavers on the group row before reading the roster.
  perform 1 from groups where id = p_group_id for update;

  select id into v_member_id
  from group_members
  where group_id = p_group_id and user_id = auth.uid();

  if v_member_id is null then
    raise exception 'You are not a member of this group.';
  end if;

  -- Only real accounts count. A group of one user plus hand-typed guests has
  -- nobody left to look after it once that user goes.
  select count(*) into v_remaining
  from group_members
  where group_id = p_group_id
    and user_id is not null
    and user_id <> auth.uid();

  if v_remaining = 0 then
    -- Cascades through group_members, expenses, expense_shares and payments.
    delete from groups where id = p_group_id;
    return 'deleted';
  end if;

  -- The group lives on, so hand it to someone who is still in it. Otherwise the
  -- "members read groups" policy would keep showing it to a creator who left,
  -- and the group would be left with an owner who cannot administer it.
  select created_by = auth.uid() into v_is_creator from groups where id = p_group_id;

  if v_is_creator then
    update groups
    set created_by = (
      select user_id
      from group_members
      where group_id = p_group_id and user_id is not null and user_id <> auth.uid()
      order by joined_at
      limit 1
    )
    where id = p_group_id;
  end if;

  select exists (
    select 1 from expenses where paid_by = v_member_id
    union all
    select 1 from expense_shares where member_id = v_member_id
    union all
    select 1 from payments where from_member = v_member_id or to_member = v_member_id
  ) into v_referenced;

  if v_referenced then
    -- Their money history has to survive them, so the membership becomes an
    -- ordinary guest: the account is detached, the ledger stays intact and the
    -- people still in the group keep seeing who paid for what.
    select coalesce(nullif(btrim(display_name), ''), 'Former member')
    into v_name
    from profiles
    where id = auth.uid();

    update group_members
    set user_id = null, guest_name = coalesce(v_name, 'Former member')
    where id = v_member_id;
  else
    delete from group_members where id = v_member_id;
  end if;

  return 'left';
end;
$$;
