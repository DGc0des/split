import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  AppButton,
  Avatar,
  Card,
  EmptyState,
  ErrorText,
  Receipt,
  ReceiptRow,
  SectionTitle,
  SegmentedTabs,
} from '@/components/ui';
import { Colors, Mono, Paper, Spacing } from '@/constants/theme';
import { computeNetCents, suggestTransfers } from '@/lib/balances';
import { confirmAsync } from '@/lib/confirm';
import { formatCents, toCents } from '@/lib/money';
import { supabase } from '@/lib/supabase';
import type { Expense, Payment } from '@/lib/types';
import { useGroupData } from '@/lib/use-group-data';
import { useInsets } from '@/lib/use-insets';

type Tab = 'expenses' | 'balances' | 'settle';

const TABS: { key: Tab; label: string }[] = [
  { key: 'expenses', label: 'Expenses' },
  { key: 'balances', label: 'Balances' },
  { key: 'settle', label: 'Settle up' },
];

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useInsets();
  const { data, error, refreshing, refresh, refetch } = useGroupData(id);
  const [tab, setTab] = useState<Tab>('expenses');
  const [actionError, setActionError] = useState<string | null>(null);

  const nameOf = useMemo(() => {
    const map = new Map(data?.members.map((m) => [m.id, m.name]) ?? []);
    const mine = data?.myMemberId;
    return (memberId: string) =>
      memberId === mine ? 'You' : (map.get(memberId) ?? 'Former member');
  }, [data?.members, data?.myMemberId]);

  const net = useMemo(
    () =>
      data
        ? computeNetCents(
            data.members.map((m) => m.id),
            data.expenses,
            data.payments,
          )
        : new Map<string, number>(),
    [data],
  );

  const transfers = useMemo(() => suggestTransfers(net), [net]);

  /** What still has to change hands — the sum of everything owed to anyone. */
  const outstandingCents = useMemo(
    () => Array.from(net.values()).reduce((sum, cents) => (cents > 0 ? sum + cents : sum), 0),
    [net],
  );

  // Expenses and payments are kept apart on purpose: an expense is money spent
  // on the group, a payment is one member squaring up with another. Mixing them
  // into one feed made the Expenses total look like it disagreed with its list.
  const expenses = useMemo(
    () => (data ? [...data.expenses].sort((a, b) => b.created_at.localeCompare(a.created_at)) : []),
    [data],
  );

  const payments = useMemo(
    () => (data ? [...data.payments].sort((a, b) => b.created_at.localeCompare(a.created_at)) : []),
    [data],
  );

  const totalSpentCents = useMemo(
    () => (data ? data.expenses.reduce((sum, e) => sum + toCents(e.amount), 0) : 0),
    [data],
  );

  async function deleteExpense(expense: Expense) {
    const ok = await confirmAsync('Delete expense?', `"${expense.description}" will be removed.`);
    if (!ok) return;
    const { error: deleteError } = await supabase.from('expenses').delete().eq('id', expense.id);
    if (deleteError) setActionError(deleteError.message);
    refetch();
  }

  async function deletePayment(payment: Payment) {
    const ok = await confirmAsync(
      'Delete payment?',
      `The payment of ${formatCents(toCents(payment.amount), data?.group.currency ?? 'EUR')} will be removed.`,
    );
    if (!ok) return;
    const { error: deleteError } = await supabase.from('payments').delete().eq('id', payment.id);
    if (deleteError) setActionError(deleteError.message);
    refetch();
  }

  async function markTransferPaid(from: string, to: string, amountCents: number) {
    if (!data) return;
    const ok = await confirmAsync(
      'Mark as paid?',
      `${nameOf(from)} → ${nameOf(to)}: ${formatCents(amountCents, data.group.currency)}. A payment will be recorded.`,
    );
    if (!ok) return;
    const { error: insertError } = await supabase.from('payments').insert({
      group_id: data.group.id,
      from_member: from,
      to_member: to,
      amount: amountCents / 100,
      note: 'Settle up',
    });
    if (insertError) setActionError(insertError.message);
    refetch();
  }

  if (!data) {
    return (
      <View style={styles.loading}>
        <Stack.Screen options={{ title: '' }} />
        {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={Colors.primary} />}
      </View>
    );
  }

  const currency = data.group.currency;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: data.group.name,
          headerRight: () => (
            <Pressable onPress={() => router.push(`/group/${id}/members`)} hitSlop={12}>
              <Text style={{ color: Colors.primary, fontSize: 15, fontWeight: '600' }}>
                People
              </Text>
            </Pressable>
          ),
        }}
      />

      <SegmentedTabs tabs={TABS} value={tab} onChange={setTab} />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />
        }
      >
        <ErrorText>{actionError}</ErrorText>

        {tab === 'expenses' && (
          <>
            {expenses.length === 0 ? (
              <EmptyState
                title={data.members.length < 2 ? 'Add the others first' : 'No expenses yet'}
                hint={
                  data.members.length < 2
                    ? "You're the only one here. Tap People to add everyone you're splitting with — they don't need the app."
                    : "Add the first bill — dinner, taxi, groceries — and pick who paid and who's in."
                }
              />
            ) : (
              <>
                <Receipt
                  title={data.group.name}
                  subtitle={`${data.expenses.length} ${data.expenses.length === 1 ? 'expense' : 'expenses'} · ${data.members.length} ${data.members.length === 1 ? 'person' : 'people'}`}
                  footerCode={`GROUP #${data.group.invite_code}`}
                  total={{ label: 'Total', value: formatCents(totalSpentCents, currency) }}
                >
                  {expenses.map((expense) => (
                    <Pressable key={expense.id} onLongPress={() => deleteExpense(expense)}>
                      <ReceiptRow
                        title={expense.description}
                        meta={`${nameOf(expense.paid_by)} paid · ${formatDate(expense.spent_at)} · split ${expense.expense_shares.length} ways`}
                        amount={formatCents(toCents(expense.amount), currency)}
                      />
                    </Pressable>
                  ))}
                </Receipt>
                <Text style={styles.hint}>Long-press an entry to delete it.</Text>
              </>
            )}
          </>
        )}

        {tab === 'balances' && (
          <>
            <Card style={styles.warmCard}>
              {data.members.map((member, i) => {
                const cents = net.get(member.id) ?? 0;
                return (
                  <View key={member.id}>
                    {i > 0 ? <View style={styles.rule} /> : null}
                    <View style={styles.listRow}>
                      <Avatar id={member.id} name={member.name} size={40} />
                      <View style={styles.listBody}>
                        <Text style={styles.listTitle} numberOfLines={1}>
                          {member.name}
                          {member.id === data.myMemberId ? ' (you)' : ''}
                        </Text>
                        <Text style={styles.listSubtitle}>
                          {cents === 0 ? 'settled up' : cents > 0 ? 'gets back' : 'owes'}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.figure,
                          cents > 0 && { color: Colors.green },
                          cents < 0 && { color: Colors.red },
                          cents === 0 && { color: Colors.textSecondary },
                        ]}
                      >
                        {formatCents(Math.abs(cents), currency)}
                      </Text>
                    </View>
                  </View>
                );
              })}
              <View style={styles.rule} />
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>To settle</Text>
                <Text style={styles.totalValue}>{formatCents(outstandingCents, currency)}</Text>
              </View>
            </Card>
            <Pressable onPress={() => router.push(`/group/${id}/members`)}>
              <Text style={styles.hint}>Someone missing? Add people by name →</Text>
            </Pressable>
          </>
        )}

        {tab === 'settle' && (
          <>
            {transfers.length === 0 ? (
              <EmptyState
                title="All settled up"
                hint="Nobody owes anything in this group."
              />
            ) : (
              <>
                <SectionTitle>Payment plan</SectionTitle>
                <Text style={styles.hint}>
                  The fewest payments that settle every debt.
                </Text>
                {transfers.map((transfer) => (
                  <Card key={`${transfer.from}-${transfer.to}`} style={styles.transferCard}>
                    <Avatar id={transfer.from} name={nameOf(transfer.from)} size={40} />
                    <View style={styles.listBody}>
                      <Text style={styles.transferAmount}>
                        {formatCents(transfer.amountCents, currency)}
                      </Text>
                      <Text style={styles.listSubtitle} numberOfLines={1}>
                        {nameOf(transfer.from)} → {nameOf(transfer.to)}
                      </Text>
                    </View>
                    <AppButton
                      title="Mark paid"
                      variant="secondary"
                      onPress={() =>
                        markTransferPaid(transfer.from, transfer.to, transfer.amountCents)
                      }
                      style={styles.smallButton}
                    />
                  </Card>
                ))}
                <Text style={styles.hint}>
                  Paid a different amount? Use Record payment below.
                </Text>
              </>
            )}

            {payments.length > 0 ? (
              <>
                <SectionTitle>Already paid</SectionTitle>
                <Card style={styles.warmCard}>
                  {payments.map((payment, i) => (
                    <View key={payment.id}>
                      {i > 0 ? <View style={styles.rule} /> : null}
                      <Pressable
                        onLongPress={() => deletePayment(payment)}
                        style={styles.listRow}
                      >
                        <Avatar
                          id={payment.from_member}
                          name={nameOf(payment.from_member)}
                          size={40}
                        />
                        <View style={styles.listBody}>
                          <Text style={styles.listTitle} numberOfLines={1}>
                            {nameOf(payment.from_member)} → {nameOf(payment.to_member)}
                          </Text>
                          <Text style={styles.listSubtitle}>
                            {payment.note || 'Payment'} · {formatDate(payment.created_at)}
                          </Text>
                        </View>
                        <Text style={[styles.figure, { color: Colors.green }]}>
                          {formatCents(toCents(payment.amount), currency)}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </Card>
                <Text style={styles.hint}>Long-press a payment to delete it.</Text>
              </>
            ) : null}
          </>
        )}
      </ScrollView>

      <View style={[styles.actions, { paddingBottom: insets.bottom + Spacing.md }]}>
        <AppButton
          title="+ Add expense"
          onPress={() => router.push(`/group/${id}/add-expense`)}
          style={{ flex: 3 }}
        />
        <AppButton
          title="Record payment"
          variant="secondary"
          onPress={() => router.push(`/group/${id}/add-payment`)}
          style={{ flex: 2 }}
        />
      </View>
    </View>
  );
}

function formatDate(value: string): string {
  const date = new Date(value.includes('T') ? value : `${value}T00:00:00`);
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  content: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  /** Warmed towards the receipt's stock so the tabs read as one screen. */
  warmCard: {
    backgroundColor: Paper.card,
    borderColor: Paper.line,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Paper.line,
  },
  /** Every figure on this screen is set like the receipt's printed numerals. */
  figure: {
    fontFamily: Mono,
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  /** Standard list row: leading mark, stacked title over subtitle, trailing value. */
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  listBody: {
    flex: 1,
    gap: 1,
  },
  listTitle: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.1,
    color: Colors.text,
  },
  listSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm + 2,
  },
  totalLabel: {
    fontFamily: Mono,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: Colors.text,
  },
  totalValue: {
    fontFamily: Mono,
    fontSize: 18,
    fontWeight: '800',
    color: Colors.primary,
    fontVariant: ['tabular-nums'],
  },
  transferCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Paper.card,
    borderColor: Paper.line,
  },
  transferAmount: {
    fontFamily: Mono,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  smallButton: {
    minHeight: 40,
    paddingHorizontal: Spacing.sm,
  },
  hint: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingVertical: Spacing.sm,
    lineHeight: 18,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
  },
});
