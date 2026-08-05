import { toCents } from './money';
import type { Expense, Payment } from './types';

export type Transfer = {
  from: string;
  to: string;
  amountCents: number;
};

/**
 * Net balance per person, in cents. Positive = the group owes them money,
 * negative = they owe the group.
 *
 * - Paying an expense increases your balance; your share of any expense
 *   decreases it.
 * - A recorded payment from A to B settles debt: it increases A's balance
 *   and decreases B's.
 */
export function computeNetCents(
  memberIds: string[],
  expenses: Expense[],
  payments: Payment[],
): Map<string, number> {
  const net = new Map<string, number>();
  const add = (id: string, delta: number) => net.set(id, (net.get(id) ?? 0) + delta);

  for (const id of memberIds) net.set(id, 0);

  for (const expense of expenses) {
    add(expense.paid_by, toCents(expense.amount));
    for (const share of expense.expense_shares) {
      add(share.member_id, -toCents(share.amount));
    }
  }

  for (const payment of payments) {
    add(payment.from_member, toCents(payment.amount));
    add(payment.to_member, -toCents(payment.amount));
  }

  return net;
}

/**
 * Turn net balances into a small list of "X pays Y" transfers that settles
 * everyone. Greedy matching: repeatedly pay the biggest debt to the biggest
 * credit. Produces at most (people - 1) transfers.
 */
export function suggestTransfers(net: Map<string, number>): Transfer[] {
  const debtors = [...net.entries()]
    .filter(([, cents]) => cents < 0)
    .map(([id, cents]) => ({ id, cents }))
    .sort((a, b) => a.cents - b.cents || a.id.localeCompare(b.id));
  const creditors = [...net.entries()]
    .filter(([, cents]) => cents > 0)
    .map(([id, cents]) => ({ id, cents }))
    .sort((a, b) => b.cents - a.cents || a.id.localeCompare(b.id));

  const transfers: Transfer[] = [];
  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amount = Math.min(-debtors[d].cents, creditors[c].cents);
    if (amount > 0) {
      transfers.push({ from: debtors[d].id, to: creditors[c].id, amountCents: amount });
    }
    debtors[d].cents += amount;
    creditors[c].cents -= amount;
    if (debtors[d].cents === 0) d++;
    if (creditors[c].cents === 0) c++;
  }
  return transfers;
}
