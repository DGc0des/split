import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { Colors, Spacing } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/auth';
import { isSupabaseConfigured } from '@/lib/supabase';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // SafeAreaProvider must wrap the whole app: screens presented as modals are
  // mounted outside the navigator's own provider, so useSafeAreaInsets() there
  // throws without this.
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      {isSupabaseConfigured ? (
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      ) : (
        <SetupNeeded />
      )}
    </SafeAreaProvider>
  );
}

function RootNavigator() {
  const { session, loading } = useAuth();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.bg } }}>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(main)" />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

function SetupNeeded() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <ScrollView style={{ backgroundColor: Colors.bg }} contentContainerStyle={styles.setup}>
      <Text style={styles.setupEmoji}>🔧</Text>
      <Text style={styles.setupTitle}>Almost there — connect Supabase</Text>
      <Text style={styles.setupText}>
        1. Create a free project at supabase.com{'\n'}
        2. In the SQL Editor, run the contents of supabase/schema.sql{'\n'}
        3. Copy .env.example to .env and fill in your Project URL and anon key{'\n'}
        4. Restart the dev server (npx expo start -c)
      </Text>
      <Text style={styles.setupText}>The full walkthrough is in README.md.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  setup: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  setupEmoji: {
    fontSize: 44,
    textAlign: 'center',
  },
  setupTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
  setupText: {
    fontSize: 15,
    color: Colors.textSecondary,
    lineHeight: 24,
  },
});
