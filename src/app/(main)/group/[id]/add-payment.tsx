import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppButton, Chip, ErrorText, SectionTitle, TextField } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { parseAmount } from '@/lib/money';
import { supabase } from '@/lib/supabase';
import { useGroupData } from '@/lib/use-group-data';
import { useInsets } from '@/lib/use-insets';

export default function AddPaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useInsets();
  const { data, error: loadError } = useGroupData(id, { realtime: false });
  const members = useMemo(() => data?.members ?? [], [data?.members]);
  const currency = data?.group.currency ?? 'EUR';

  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const effectiveFrom = from ?? data?.myMemberId ?? members[0]?.id ?? null;
  const effectiveTo = to ?? members.find((m) => m.id !== effectiveFrom)?.id ?? null;

  async function save() {
    setError(null);
    if (!data) {
      setError(loadError ?? 'Still loading this group — try again in a moment.');
      return;
    }
    const amount = parseAmount(amountText);
    if (!amount) {
      setError('Enter a valid amount, like 20 or 20.50.');
      return;
    }
    if (!effectiveTo || effectiveFrom === effectiveTo) {
      setError('Pick two different people.');
      return;
    }
    setBusy(true);
    const { error: insertError } = await supabase.from('payments').insert({
      group_id: id,
      from_member: effectiveFrom,
      to_member: effectiveTo,
      amount,
      note: note.trim() || null,
    });
    setBusy(false);
    if (insertError) {
      setError(insertError.message);
    } else {
      router.back();
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: insets.bottom + Spacing.lg }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.explainer}>
          Use this when someone gives money directly to someone else — settling a debt or
          paying back part of one.
        </Text>

        <SectionTitle>Who paid</SectionTitle>
        <View style={styles.chipRow}>
          {members.map((member) => (
            <Chip
              key={member.id}
              label={member.id === data?.myMemberId ? `${member.name} (you)` : member.name}
              selected={effectiveFrom === member.id}
              onPress={() => setFrom(member.id)}
            />
          ))}
        </View>

        <SectionTitle>Who received it</SectionTitle>
        <View style={styles.chipRow}>
          {members
            .filter((member) => member.id !== effectiveFrom)
            .map((member) => (
              <Chip
                key={member.id}
                label={member.id === data?.myMemberId ? `${member.name} (you)` : member.name}
                selected={effectiveTo === member.id}
                onPress={() => setTo(member.id)}
              />
            ))}
        </View>

        <TextField
          label={`Amount (${currency})`}
          value={amountText}
          onChangeText={setAmountText}
          placeholder="0.00"
          keyboardType="decimal-pad"
        />
        <TextField
          label="Note (optional)"
          value={note}
          onChangeText={setNote}
          placeholder="e.g. Paid back for the taxi"
        />

        <ErrorText>{error}</ErrorText>
        <AppButton title="Save payment" onPress={save} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  explainer: {
    fontSize: 14,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
});
