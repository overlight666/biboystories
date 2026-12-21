import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ButtonLabel } from '@/components/ButtonLabel';
import { colors, radii, spacing } from '@/theme';

type EmailWaitlistFormProps = {
  onSubmit: (email: string) => Promise<boolean>;
};

export function EmailWaitlistForm({ onSubmit }: EmailWaitlistFormProps) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const ok = await onSubmit(email);
    setBusy(false);
    if (!ok) {
      setError('Enter a valid email to join the waitlist.');
    }
  };

  return (
    <View style={styles.wrap} accessibilityRole="summary">
      <Text style={styles.label}>Push is off. Get an email when Episode 1 drops.</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="you@email.com"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Email address for Video Stories waitlist"
        style={styles.input}
      />
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Pressable
        onPress={() => {
          void submit();
        }}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Subscribe with email"
        style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.disabled]}
      >
        {busy ? (
          <ActivityIndicator color={colors.background} />
        ) : (
          <ButtonLabel style={styles.buttonLabel}>Join with email</ButtonLabel>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  label: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  input: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    color: colors.text,
    paddingHorizontal: spacing.md,
    fontSize: 16,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
  },
  button: {
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  buttonLabel: {
    color: colors.background,
    fontWeight: '700',
    fontSize: 15,
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.86,
  },
  disabled: {
    opacity: 0.7,
  },
});
