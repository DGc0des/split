import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppButton, Avatar, Chip, ErrorText, SectionTitle, TextField } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { formatCents, parseAmount, splitEqualCents, toCents } from '@/lib/money';
import { supabase } from '@/lib/supabase';
import { useGroupData } from '@/lib/use-group-data';
import { useInsets } from '@/lib/use-insets';

export default function AddExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useInsets();
  const { data, error: loadError } = useGroupData(id, { realtime: false });
  const members = useMemo(() => data?.members ?? [], [data?.members]);
  const currency = data?.group.currency ?? 'EUR';

  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [paidBy, setPaidBy] = useState<string | null>(null);
  const [included, setIncluded] = useState<string[] | null>(null);
  const [mode, setMode] = useState<'equal' | 'custom'>('equal');
  const [customText, setCustomText] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const effectivePaidBy = paidBy ?? data?.myMemberId ?? members[0]?.id ?? null;
  const includedIds = included ?? members.map((m) => m.id);

  const amount = parseAmount(amountText);
  const totalCents = amount ? toCents(amount) : 0;

  const assignedCents = useMemo(() => {
    if (mode !== 'custom') return 0;
    return includedIds.reduce((sum, memberId) => {
      const parsed = parseAmount(customText[memberId] ?? '');
      return sum + (parsed ? toCents(parsed) : 0);
    }, 0);
  }, [mode, includedIds, customText]);

  function toggleIncluded(memberId: string) {
    const next = includedIds.includes(memberId)
      ? includedIds.filter((m) => m !== memberId)
      : [...includedIds, memberId];
    setIncluded(next);
  }

  async function save() {
    setError(null);
    if (!data) {
      setError(loadError ?? 'Still loading this group — try again in a moment.');
      return;
    }
    if (!description.trim()) {
      setError('Describe the expense (e.g. "Dinner at the port").');
      return;
    }
    if (!amount) {
      setError('Enter a valid amount, like 42 or 42.50.');
      return;
    }
    const participants = members.filter((m) => includedIds.includes(m.id));
    if (participants.length === 0) {
      setError('Select at least one person to split between.');
      return;
    }

    let shares: { member_id: string; amount: number }[];
    if (mode === 'equal') {
      const cents = splitEqualCents(totalCents, participants.length);
      shares = participants.map((m, i) => ({ member_id: m.id, amount: cents[i] / 100 }));
    } else {
      shares = participants.map((m) => {
        const parsed = parseAmount(customText[m.id] ?? '');
        return { member_id: m.id, amount: parsed ?? 0 };
      });
      const sumCents = shares.reduce((sum, s) => sum + toCents(s.amount), 0);
      if (sumCents !== totalCents) {
        setError(
          `Custom amounts add up to ${formatCents(sumCents, currency)}, but the total is ${formatCents(totalCents, currency)}.`,
        );
        return;
      }
    }

    setBusy(true);
    const { error: rpcError } = await supabase.rpc('add_expense', {
      p_group_id: id,
      p_description: description.trim(),
      p_amount: amount,
      p_paid_by: effectivePaidBy,
      p_shares: shares,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
    } else {
      router.back();
    }
  }

  const equalPreview =
    amount && includedIds.length > 0
      ? formatCents(Math.floor(totalCents / includedIds.length), currency)
      : null;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: insets.bottom + Spacing.lg }]}
        keyboardShouldPersistTaps="handled"
      >
        <TextField
          label="What was it?"
          value={description}
          onChangeText={setDescription}
          placeholder="e.g. Dinner at the port"
        />
        <TextField
          label={`Amount (${currency})`}
          value={amountText}
          onChangeText={setAmountText}
          placeholder="0.00"
          keyboardType="decimal-pad"
        />

        <SectionTitle>Paid by</SectionTitle>
        <View style={styles.chipRow}>
          {members.map((member) => (
            <Chip
              key={member.id}
              label={member.id === data?.myMemberId ? `${member.name} (you)` : member.name}
              selected={effectivePaidBy === member.id}
              onPress={() => setPaidBy(member.id)}
            />
          ))}
        </View>

        <SectionTitle>Split</SectionTitle>
        <View style={styles.chipRow}>
          <Chip label="Equally" selected={mode === 'equal'} onPress={() => setMode('equal')} />
          <Chip
            label="Custom amounts"
            selected={mode === 'custom'}
            onPress={() => setMode('custom')}
          />
        </View>
        {mode === 'equal' && equalPreview ? (
          <Text style={styles.previewText}>≈ {equalPreview} each</Text>
        ) : null}
        {mode === 'custom' && amount ? (
          <Text
            style={[
              styles.previewText,
              assignedCents !== totalCents && { color: Colors.red },
            ]}
          >
            Assigned {formatCents(assignedCents, currency)} of{' '}
            {formatCents(totalCents, currency)}
          </Text>
        ) : null}

        <SectionTitle>Between</SectionTitle>
        <View style={styles.memberList}>
          {members.map((member) => {
            const isIncluded = includedIds.includes(member.id);
            return (
              <Pressable
                key={member.id}
                onPress={() => toggleIncluded(member.id)}
                style={[styles.memberRow, !isIncluded && { opacity: 0.45 }]}
              >
                <Avatar id={member.id} name={member.name} size={36} />
                <Text style={styles.memberName}>
                  {member.name}
                  {member.id === data?.myMemberId ? ' (you)' : ''}
                </Text>
                {mode === 'custom' && isIncluded ? (
                  <TextInput
                    value={customText[member.id] ?? ''}
                    onChangeText={(text) =>
                      setCustomText((prev) => ({ ...prev, [member.id]: text }))
                    }
                    placeholder="0.00"
                    placeholderTextColor={Colors.textSecondary}
                    keyboardType="decimal-pad"
                    style={styles.customInput}
                  />
                ) : (
                  <View style={[styles.tick, isIncluded && styles.tickOn]}>
                    {isIncluded ? <Text style={styles.tickMark}>✓</Text> : null}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        <ErrorText>{error}</ErrorText>
        <AppButton title="Save expense" onPress={save} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  previewText: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  memberList: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  memberName: {
    flex: 1,
    fontSize: 16,
    color: Colors.text,
  },
  tick: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickOn: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  tickMark: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 16,
  },
  customInput: {
    minWidth: 90,
    textAlign: 'right',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.bg,
  },
});
