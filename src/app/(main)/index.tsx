import { Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
// The Animated-based Swipeable, not ReanimatedSwipeable: Reanimated's worklet
// transform has never been exercised in this app, and a misconfigured one would
// fail at runtime on the app's main screen. This one needs no babel plugin.
import Swipeable from 'react-native-gesture-handler/Swipeable';

import { AppButton, Avatar, Card, Chip, EmptyState, ErrorText, TextField } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useUserId } from '@/context/auth';
import { confirmAsync } from '@/lib/confirm';
import { friendlyDbError } from '@/lib/db-error';
import { supabase } from '@/lib/supabase';
import type { Group } from '@/lib/types';
import { useInsets } from '@/lib/use-insets';

type GroupRow = Group & { group_members: { user_id: string }[] };

const CURRENCIES = ['EUR', 'USD', 'GBP'] as const;

export default function GroupsScreen() {
  const userId = useUserId();
  const insets = useInsets();
  const [groups, setGroups] = useState<GroupRow[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [modal, setModal] = useState<'create' | 'join' | null>(null);

  const [newName, setNewName] = useState('');
  const [newCurrency, setNewCurrency] = useState<string>('EUR');
  const [joinCode, setJoinCode] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchGroups = useCallback(async () => {
    const { data, error } = await supabase
      .from('groups')
      .select('*, group_members(user_id)')
      .order('created_at', { ascending: false });
    if (error) {
      setListError(error.message);
    } else {
      setListError(null);
      setGroups((data ?? []) as GroupRow[]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchGroups();
    }, [fetchGroups]),
  );

  function openModal(kind: 'create' | 'join') {
    setModalError(null);
    setNewName('');
    setJoinCode('');
    setModal(kind);
  }

  async function createGroup() {
    if (!newName.trim()) {
      setModalError('Give the group a name.');
      return;
    }
    setBusy(true);
    setModalError(null);
    const { data, error } = await supabase
      .from('groups')
      .insert({ name: newName.trim(), currency: newCurrency, created_by: userId })
      .select('id')
      .single();
    setBusy(false);
    if (error) {
      setModalError(error.message);
    } else {
      setModal(null);
      // Land on the new group, then open People so adding everyone is the
      // obvious next step. Going back from there returns to the group.
      router.push(`/group/${data.id}`);
      router.push(`/group/${data.id}/members`);
    }
  }

  async function joinGroup() {
    if (!joinCode.trim()) {
      setModalError('Enter the invite code.');
      return;
    }
    setBusy(true);
    setModalError(null);
    const { data, error } = await supabase.rpc('join_group_with_code', {
      p_code: joinCode.trim(),
    });
    setBusy(false);
    if (error) {
      setModalError(error.message);
    } else {
      setModal(null);
      router.push(`/group/${data}`);
    }
  }

  /**
   * Whether walking out of this group takes the group with it. Only real
   * accounts count — a group of one user plus hand-typed guests has nobody left
   * to look after it, which is also the "created a group and added people who
   * don't have the app" case.
   */
  function isLastUser(group: GroupRow) {
    return !group.group_members.some((m) => m.user_id && m.user_id !== userId);
  }

  async function leaveOrDeleteGroup(group: GroupRow) {
    const deleting = isLastUser(group);
    const ok = await confirmAsync(
      deleting ? 'Delete group?' : 'Leave group?',
      deleting
        ? `"${group.name}" and all its expenses will be permanently deleted. You're the only one here with the app, so nobody else can keep it. This cannot be undone.`
        : `You'll be removed from "${group.name}". Your share of past expenses stays with the group, and the others keep it.`,
    );
    if (!ok) return;
    const { error } = await supabase.rpc('leave_group', { p_group_id: group.id });
    if (error) setListError(friendlyDbError(error.message));
    fetchGroups();
  }

  async function signOut() {
    const ok = await confirmAsync('Sign out?', 'You can sign back in any time.');
    if (ok) await supabase.auth.signOut();
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={signOut} hitSlop={12}>
              <Text style={{ color: Colors.textSecondary, fontSize: 15 }}>Sign out</Text>
            </Pressable>
          ),
        }}
      />

      <ScrollView contentContainerStyle={styles.list}>
        <ErrorText>{listError}</ErrorText>
        {groups === null ? (
          <ActivityIndicator style={{ marginTop: Spacing.xl }} color={Colors.primary} />
        ) : groups.length === 0 ? (
          <EmptyState
            title="No groups yet"
            hint="Create a group for your trip, house or dinner — then share its invite code with your friends."
          />
        ) : (
          groups.map((group) => (
            <SwipeToLeaveRow
              key={group.id}
              deleting={isLastUser(group)}
              onAction={() => leaveOrDeleteGroup(group)}
            >
              <Pressable
                onPress={() => router.push(`/group/${group.id}`)}
                onLongPress={() => leaveOrDeleteGroup(group)}
              >
                <Card style={styles.groupRow}>
                  <Avatar id={group.id} name={group.name} size={44} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.groupName}>{group.name}</Text>
                    <Text style={styles.groupMeta}>
                      {group.group_members.length}{' '}
                      {group.group_members.length === 1 ? 'member' : 'members'} · {group.currency}
                    </Text>
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </Card>
              </Pressable>
            </SwipeToLeaveRow>
          ))
        )}
      </ScrollView>

      <View style={[styles.actions, { paddingBottom: insets.bottom + Spacing.md }]}>
        <AppButton title="New group" onPress={() => openModal('create')} style={{ flex: 1 }} />
        <AppButton
          title="Join with a code"
          variant="secondary"
          onPress={() => openModal('join')}
          style={{ flex: 1 }}
        />
      </View>

      <Modal
        visible={modal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setModal(null)}
      >
        <Pressable style={styles.backdrop} onPress={() => setModal(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            {modal === 'create' ? (
              <>
                <Text style={styles.modalTitle}>New group</Text>
                <TextField
                  label="Name"
                  value={newName}
                  onChangeText={setNewName}
                  placeholder="e.g. Trip to Naxos"
                  autoFocus
                />
                <View style={{ gap: Spacing.xs }}>
                  <Text style={styles.modalLabel}>Currency</Text>
                  <View style={styles.chipRow}>
                    {CURRENCIES.map((c) => (
                      <Chip
                        key={c}
                        label={c}
                        selected={newCurrency === c}
                        onPress={() => setNewCurrency(c)}
                      />
                    ))}
                  </View>
                </View>
                <ErrorText>{modalError}</ErrorText>
                <AppButton title="Create" onPress={createGroup} loading={busy} />
              </>
            ) : (
              <>
                <Text style={styles.modalTitle}>Join a group</Text>
                <TextField
                  label="Invite code"
                  value={joinCode}
                  onChangeText={setJoinCode}
                  placeholder="e.g. A1B2C3"
                  autoCapitalize="characters"
                  autoFocus
                />
                <ErrorText>{modalError}</ErrorText>
                <AppButton title="Join" onPress={joinGroup} loading={busy} />
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/**
 * Swiping right pulls the row aside to reveal its exit action. The action is
 * revealed rather than fired by the swipe itself, so the gesture is always
 * recoverable — the confirmation is the second gate, not the only one.
 */
function SwipeToLeaveRow({
  deleting,
  onAction,
  children,
}: {
  deleting: boolean;
  onAction: () => void;
  children: ReactNode;
}) {
  const row = useRef<Swipeable>(null);

  return (
    <Swipeable
      ref={row}
      friction={2}
      leftThreshold={48}
      overshootLeft={false}
      renderLeftActions={() => (
        <Pressable
          onPress={() => {
            row.current?.close();
            onAction();
          }}
          style={({ pressed }) => [
            styles.swipeAction,
            deleting ? styles.swipeActionDelete : styles.swipeActionLeave,
            pressed && { opacity: 0.75 },
          ]}
        >
          <Text style={styles.swipeActionLabel}>{deleting ? 'Delete' : 'Leave'}</Text>
        </Pressable>
      )}
    >
      {children}
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  swipeAction: {
    width: 96,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Radius.md,
    marginRight: Spacing.sm,
  },
  swipeActionDelete: {
    backgroundColor: Colors.red,
  },
  swipeActionLeave: {
    backgroundColor: Colors.textSecondary,
  },
  swipeActionLabel: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  list: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  groupName: {
    fontSize: 17,
    fontWeight: '600',
    color: Colors.text,
  },
  groupMeta: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  chevron: {
    fontSize: 24,
    color: Colors.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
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
  modalLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  chipRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
});
