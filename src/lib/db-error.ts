/**
 * Turn Postgres constraint errors into something a person can act on.
 * Anything we don't recognise is passed through unchanged.
 */
export function friendlyDbError(message: string): string {
  const referencesMember =
    message.includes('expense_shares_member_id_fkey') ||
    message.includes('expenses_paid_by_fkey') ||
    message.includes('payments_from_member_fkey') ||
    message.includes('payments_to_member_fkey');

  if (referencesMember) {
    return 'Someone here is still part of an expense or payment, so they can’t be removed. Delete those entries first.';
  }
  if (message.includes('duplicate key')) {
    return 'That already exists.';
  }
  return message;
}
