export type Profile = {
  id: string;
  display_name: string;
};

export type Group = {
  id: string;
  name: string;
  currency: string;
  invite_code: string;
  created_by: string;
  created_at: string;
};

export type ExpenseShare = {
  expense_id: string;
  member_id: string;
  amount: number;
};

export type Expense = {
  id: string;
  group_id: string;
  description: string;
  amount: number;
  paid_by: string;
  created_by: string;
  spent_at: string;
  created_at: string;
  expense_shares: ExpenseShare[];
};

export type Payment = {
  id: string;
  group_id: string;
  from_member: string;
  to_member: string;
  amount: number;
  note: string | null;
  created_at: string;
};

/**
 * A participant in a group. `id` is the group_members row id — that is what
 * expenses and payments reference, so guests work exactly like real users.
 * `userId` is null for guests, i.e. people added by name who have no account.
 */
export type Member = {
  id: string;
  name: string;
  userId: string | null;
};

export type GroupData = {
  group: Group;
  members: Member[];
  expenses: Expense[];
  payments: Payment[];
  /** The current user's own membership row in this group, if they have one. */
  myMemberId: string | null;
};
