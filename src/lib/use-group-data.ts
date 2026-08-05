import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useId, useState } from 'react';

import { useUserId } from '@/context/auth';

import { supabase } from './supabase';
import type { Expense, GroupData, Payment } from './types';

type RawGroupRow = {
  id: string;
  name: string;
  currency: string;
  invite_code: string;
  created_by: string;
  created_at: string;
  group_members: {
    id: string;
    user_id: string | null;
    guest_name: string | null;
    profiles: { id: string; display_name: string } | null;
  }[];
  expenses: Expense[];
  payments: Payment[];
};

/**
 * Loads everything a group screen needs (group, members, expenses, payments),
 * refetches when the screen regains focus, and subscribes to realtime changes
 * so other members' edits show up live.
 */
export function useGroupData(
  groupId: string | undefined,
  { realtime = true }: { realtime?: boolean } = {},
) {
  const [data, setData] = useState<GroupData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const instanceId = useId();
  const userId = useUserId();

  const fetchData = useCallback(async () => {
    if (!groupId) return;
    const { data: row, error: fetchError } = await supabase
      .from('groups')
      .select(
        `id, name, currency, invite_code, created_by, created_at,
         group_members(id, user_id, guest_name, profiles(id, display_name)),
         expenses(*, expense_shares(*)),
         payments(*)`,
      )
      .eq('id', groupId)
      .single<RawGroupRow>();

    if (fetchError) {
      setError(fetchError.message);
      return;
    }

    const byNewest = (a: { created_at: string }, b: { created_at: string }) =>
      b.created_at.localeCompare(a.created_at);

    setError(null);
    setData({
      group: {
        id: row.id,
        name: row.name,
        currency: row.currency,
        invite_code: row.invite_code,
        created_by: row.created_by,
        created_at: row.created_at,
      },
      members: row.group_members
        .map((m) => ({
          id: m.id,
          name: m.guest_name ?? m.profiles?.display_name ?? 'Someone',
          userId: m.user_id,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      expenses: [...row.expenses].sort(byNewest),
      payments: [...row.payments].sort(byNewest),
      myMemberId: row.group_members.find((m) => m.user_id === userId)?.id ?? null,
    });
  }, [groupId, userId]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData]),
  );

  useEffect(() => {
    if (!groupId || !realtime) return;
    // The topic must be unique per hook instance: two screens watching the same
    // group would otherwise open two Postgres channels on the same topic over
    // one socket, and the second join fails.
    const channel = supabase
      .channel(`group-${groupId}-${instanceId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses', filter: `group_id=eq.${groupId}` },
        fetchData,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payments', filter: `group_id=eq.${groupId}` },
        fetchData,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` },
        fetchData,
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [groupId, realtime, instanceId, fetchData]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  return { data, error, refreshing, refresh, refetch: fetchData };
}
