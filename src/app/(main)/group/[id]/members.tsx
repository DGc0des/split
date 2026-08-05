import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppButton, Avatar, Card, ErrorText, SectionTitle, TextField } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { confirmAsync } from '@/lib/confirm';
import { friendlyDbError } from '@/lib/db-error';
import { supabase } from '@/lib/supabase';
import type { Member } from '@/lib/types';
import { useGroupData } from '@/lib/use-group-data';
import { useInsets } from '@/lib/use-insets';

export default function MembersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useInsets();
  const { data, error: loadError, refetch } = useGroupData(id, { realtime: false });

  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Member | null>(null);
  const [editName, setEditName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  async function addGuest() {
    const name = newName.trim();
    if (!name) {
      setError('Type a name first.');
      return;
    }
    setAdding(true);
    setError(null);
    const { error: insertError } = await supabase
      .from('group_members')
      .insert({ group_id: id, user_id: null, guest_name: name });
    setAdding(false);
    if (insertError) {
      setError(friendlyDbError(insertError.message));
    } else {
      setNewName('');
      refetch();
    }
  }

  function openEdit(member: Member) {
    setEditing(member);
    setEditName(member.name);
    setError(null);
  }

  async function saveRename() {
    if (!editing) return;
    const name = editName.trim();
    if (!name) {
      setError('A name can’t be empty.');
      return;
    }
    setSavingEdit(true);
    const { error: updateError } = await supabase
      .from('group_members')
      .update({ guest_name: name })
      .eq('id', editing.id);
    setSavingEdit(false);
    if (updateError) {
      setError(friendlyDbError(updateError.message));
    } else {
      setEditing(null);
      refetch();
    }
  }

  async function removeGuest() {
    if (!editing) return;
    const ok = await confirmAsync('Remove person?', `${editing.name} will be removed from this group.`);
    if (!ok) return;
    const { error: deleteError } = await supabase
      .from('group_members')
      .delete()
      .eq('id', editing.id);
    if (deleteError) {
      setError(friendlyDbError(deleteError.message));
    } else {
      setEditing(null);
    }
    refetch();
  }

  async function shareInvite() {
    if (!data) return;
    await Share.share({
      message: `Join "${data.group.name}" on SplitApp! Open the app, tap "Join with a code" and enter: ${data.group.invite_code}`,
    });
  }

  const members = data?.members ?? [];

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
          Add everyone who is splitting bills here. People you add by name don&apos;t need the
          app or an account — you keep track for them.
        </Text>

        <SectionTitle>Add someone</SectionTitle>
        <View style={styles.addRow}>
          <View style={{ flex: 1 }}>
            <TextField
              value={newName}
              onChangeText={setNewName}
              placeholder="e.g. Maria"
              onSubmitEditing={addGuest}
              returnKeyType="done"
            />
          </View>
          <AppButton title="Add" onPress={addGuest} loading={adding} style={styles.addButton} />
        </View>

        <ErrorText>{error ?? loadError}</ErrorText>

        <SectionTitle>
          {members.length} {members.length === 1 ? 'person' : 'people'}
        </SectionTitle>
        <Card style={{ gap: Spacing.md }}>
          {members.map((member) => {
            const isGuest = member.userId === null;
            const isMe = data?.myMemberId === member.id;
            return (
              <Pressable
                key={member.id}
                disabled={!isGuest}
                onPress={() => openEdit(member)}
                style={styles.memberRow}
              >
                <Avatar id={member.id} name={member.name} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.memberName}>
                    {member.name}
                    {isMe ? ' (you)' : ''}
                  </Text>
                  <Text style={styles.memberMeta}>
                    {isGuest ? 'Added by name · tap to edit' : 'Has the app'}
                  </Text>
                </View>
                {isGuest ? <Text style={styles.chevron}>›</Text> : null}
              </Pressable>
            );
          })}
        </Card>

        <SectionTitle>Invite someone who has the app</SectionTitle>
        <Pressable onPress={shareInvite}>
          <Card style={styles.inviteCard}>
            <Text style={styles.inviteCode}>{data?.group.invite_code ?? '······'}</Text>
            <Text style={styles.memberMeta}>Tap to share this code</Text>
          </Card>
        </Pressable>
        <Text style={styles.footnote}>
          Someone who joins with the code gets their own account and can add expenses
          themselves. People added by name are managed by you.
        </Text>
      </ScrollView>

      <Modal
        visible={editing !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditing(null)}
      >
        <Pressable style={styles.backdrop} onPress={() => setEditing(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>Edit person</Text>
            <TextField label="Name" value={editName} onChangeText={setEditName} autoFocus />
            <ErrorText>{error}</ErrorText>
            <AppButton title="Save" onPress={saveRename} loading={savingEdit} />
            <AppButton title="Remove from group" variant="danger" onPress={removeGuest} />
          </Pressable>
        </Pressable>
      </Modal>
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
  addRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  addButton: {
    paddingHorizontal: Spacing.lg,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  memberName: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
  },
  memberMeta: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  chevron: {
    fontSize: 24,
    color: Colors.textSecondary,
  },
  inviteCard: {
    alignItems: 'center',
    gap: Spacing.xs,
  },
  inviteCode: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 4,
    color: Colors.primary,
  },
  footnote: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 24, 40, 0.5)',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.text,
  },
});
