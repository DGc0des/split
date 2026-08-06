import { Link } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';

import { AppButton, ErrorText, TextField } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

export default function SignUpScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signUp() {
    if (!name.trim()) {
      setError('Enter your name — this is what your friends will see.');
      return;
    }
    if (!email.trim() || password.length < 6) {
      setError('Enter your email and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: name.trim() } },
    });
    if (signUpError) {
      setError(signUpError.message);
    } else if (!data.session) {
      setInfo('Account created! Check your email to confirm it, then sign in.');
    }
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Create your account</Text>

        <TextField
          label="Your name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Dimitris"
          autoComplete="name"
        />
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          placeholder="you@example.com"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="At least 6 characters"
        />
        <ErrorText>{error}</ErrorText>
        {info ? <Text style={styles.info}>{info}</Text> : null}
        <AppButton title="Sign up" onPress={signUp} loading={busy} />

        <Link href="/" style={styles.link}>
          Already have an account?{' '}
          <Text style={{ color: Colors.primary, fontWeight: '600' }}>Sign in</Text>
        </Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: Colors.text,
    textAlign: 'center',
    marginBottom: Spacing.md,
  },
  info: {
    color: Colors.green,
    fontSize: 14,
    lineHeight: 20,
  },
  link: {
    textAlign: 'center',
    color: Colors.textSecondary,
    fontSize: 15,
    marginTop: Spacing.sm,
  },
});
