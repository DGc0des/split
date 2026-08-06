import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { Colors, Spacing } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/auth';
import { isSupabaseConfigured } from '@/lib/supabase';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // SafeAreaProvider must wrap the whole app: screens presented as modals are
  // mounted outside the navigator's own provider, so useSafeAreaInsets() there
  // throws without this.
  // GestureHandlerRootView must sit above everything for react-native-gesture-handler
  // to receive touches at all — without it the swipe actions silently do nothing.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        {isSupabaseConfigured ? (
          <AuthProvider>
            <RootNavigator />
          </AuthProvider>
        ) : (
          <SetupNeeded />
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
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
  setupTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: Colors.text,
  },
  setupText: {
    fontSize: 15,
    color: Colors.textSecondary,
    lineHeight: 24,
  },
});
