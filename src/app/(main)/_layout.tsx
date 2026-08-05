import { Stack } from 'expo-router';

import { Colors } from '@/constants/theme';

export default function MainLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.bg },
        headerShadowVisible: false,
        headerTintColor: Colors.text,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: Colors.bg },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'SplitApp' }} />
      <Stack.Screen name="group/[id]/index" options={{ title: '' }} />
      <Stack.Screen
        name="group/[id]/add-expense"
        options={{ presentation: 'modal', title: 'New expense' }}
      />
      <Stack.Screen
        name="group/[id]/add-payment"
        options={{ presentation: 'modal', title: 'Record a payment' }}
      />
      <Stack.Screen
        name="group/[id]/members"
        options={{ presentation: 'modal', title: 'People' }}
      />
    </Stack>
  );
}
