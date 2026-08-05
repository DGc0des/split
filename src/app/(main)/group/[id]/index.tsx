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

import { AppButton, Avatar, Card, EmptyState, ErrorText } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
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

  const feed = useMemo(() => {
    if (!data) return [];
    const items = [
      ...data.expenses.map((e) => ({ kind: 'expense' as const, at: e.created_at, expense: e })),
      ...data.payments.map((p) => ({ kind: 'payment' as const, at: p.created_at, payment: p })),
    ];
    return items.sort((a, b) => b.at.localeCompare(a.at));
  }, [data]);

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

      <View style={styles.tabs}>
        {TABS.map(({ key, label }) => (
          <Pressable
            key={key}
            onPress={() => setTab(key)}
            style={[styles.tabButton, tab === key && styles.tabButtonActive]}
          >
            <Text style={[styles.tabLabel, tab === key && styles.tabLabelActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />
        }
      >
        <ErrorText>{actionError}</ErrorText>

        {tab === 'expenses' && (
          <>
            {feed.length === 0 ? (
              <EmptyState
                emoji={data.members.length < 2 ? '👥' : '🧾'}
                title={data.members.length < 2 ? 'Add the others first' : 'No expenses yet'}
                hint={
                  data.members.length < 2
                    ? "You're the only one here. Tap People to add everyone you're splitting with — they don't need the app."
                    : "Add the first bill — dinner, taxi, groceries — and pick who paid and who's in."
                }
              />
            ) : (
              <>
                <Card style={styles.totalCard}>
                  <Text style={styles.totalLabel}>Total spent</Text>
                  <Text style={styles.totalValue}>{formatCents(totalSpentCents, currency)}</Text>
                </Card>
                {feed.map((item) =>
                  item.kind === 'expense' ? (
                    <Pressable
                      key={`e-${item.expense.id}`}
                      onLongPress={() => deleteExpense(item.expense)}
                    >
                      <Card style={styles.row}>
                        <Avatar
                          id={item.expense.paid_by}
                          name={nameOf(item.expense.paid_by)}
                          size={40}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle}>{item.expense.description}</Text>
                          <Text style={styles.rowMeta}>
                            {nameOf(item.expense.paid_by)} paid ·{' '}
                            {formatDate(item.expense.spent_at)} · split between{' '}
                            {item.expense.expense_shares.length}
                          </Text>
                        </View>
                        <Text style={styles.rowAmount}>
                          {formatCents(toCents(item.expense.amount), currency)}
                        </Text>
                      </Card>
                    </Pressable>
                  ) : (
                    <Pressable
                      key={`p-${item.payment.id}`}
                      onLongPress={() => deletePayment(item.payment)}
                    >
                      <Card style={[styles.row, { backgroundColor: Colors.greenSoft }]}>
                        <View style={styles.paymentIcon}>
                          <Text style={{ fontSize: 18 }}>💸</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle}>
                            {nameOf(item.payment.from_member)} paid {nameOf(item.payment.to_member)}
                          </Text>
                          <Text style={styles.rowMeta}>
                            {item.payment.note || 'Payment'} · {formatDate(item.payment.created_at)}
                          </Text>
                        </View>
                        <Text style={[styles.rowAmount, { color: Colors.green }]}>
                          {formatCents(toCents(item.payment.amount), currency)}
                        </Text>
                      </Card>
                    </Pressable>
                  ),
                )}
                <Text style={styles.hint}>Tip: long-press an entry to delete it.</Text>
              </>
            )}
          </>
        )}

        {tab === 'balances' && (
          <>
            <Card style={{ gap: Spacing.md }}>
              {data.members.map((member) => {
                const cents = net.get(member.id) ?? 0;
                return (
                  <View key={member.id} style={styles.balanceRow}>
                    <Avatar id={member.id} name={member.name} size={40} />
                    <Text style={styles.balanceName}>
                      {member.name}
                      {member.id === data.myMemberId ? ' (you)' : ''}
                    </Text>
                    {cents === 0 ? (
                      <Text style={styles.balanceEven}>settled up</Text>
                    ) : cents > 0 ? (
                      <Text style={styles.balancePositive}>
                        gets back {formatCents(cents, currency)}
                      </Text>
                    ) : (
                      <Text style={styles.balanceNegative}>
                        owes {formatCents(-cents, currency)}
                      </Text>
                    )}
                  </View>
                );
              })}
            </Card>
            <Pressable onPress={() => router.push(`/group/${id}/members`)}>
              <Card style={styles.inviteCard}>
                <Text style={styles.inviteTitle}>Someone missing?</Text>
                <Text style={styles.rowMeta}>
                  Add people by name — they don&apos;t need the app
                </Text>
              </Card>
            </Pressable>
          </>
        )}

        {tab === 'settle' && (
          <>
            {transfers.length === 0 ? (
              <EmptyState
                emoji="✅"
                title="All settled up!"
                hint="Nobody owes anything in this group."
              />
            ) : (
              <>
                <Text style={styles.hint}>
                  The fewest payments that settle everyone's debts:
                </Text>
                {transfers.map((transfer) => (
                  <Card key={`${transfer.from}-${transfer.to}`} style={styles.row}>
                    <Avatar id={transfer.from} name={nameOf(transfer.from)} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>
                        {nameOf(transfer.from)} → {nameOf(transfer.to)}
                      </Text>
                      <Text style={styles.rowAmount}>
                        {formatCents(transfer.amountCents, currency)}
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
                  Paid a different amount? Record it with "Record payment" below and the plan
                  updates automatically.
                </Text>
              </>
            )}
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
  tabs: {
    flexDirection: 'row',
    marginHorizontal: Spacing.md,
    marginTop: Spacing.sm,
    backgroundColor: Colors.chip,
    borderRadius: Radius.full,
    padding: 4,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Radius.full,
    alignItems: 'center',
  },
  tabButtonActive: {
    backgroundColor: Colors.card,
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  tabLabelActive: {
    color: Colors.text,
  },
  content: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  totalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.primarySoft,
    borderColor: 'transparent',
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.primary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
  },
  rowMeta: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  rowAmount: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  paymentIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  balanceName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
  },
  balanceEven: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  balancePositive: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.green,
  },
  balanceNegative: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.red,
  },
  inviteCard: {
    alignItems: 'center',
    gap: Spacing.xs,
  },
  inviteTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  inviteCode: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 4,
    color: Colors.primary,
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
