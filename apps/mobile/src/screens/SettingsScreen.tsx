import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ButtonLabel } from '@/components/ButtonLabel';
import { useWaitlist } from '@/context/WaitlistContext';
import { useMiniPlayerInset } from '@/hooks/useMiniPlayerInset';
import { colors, radii, spacing } from '@/theme';

export function SettingsScreen() {
  const { snapshot, unsubscribe } = useWaitlist();
  const subscribed = snapshot?.subscribed === true;
  const miniInset = useMiniPlayerInset();

  return (
    <SafeAreaView style={[styles.safe, { paddingBottom: spacing.lg + miniInset }]} edges={['top']}>
      <View style={styles.card}>
        <Text style={styles.headline}>Settings</Text>
        <Text style={styles.copy}>
          Video Stories waitlist uses this device only. No account is required.
        </Text>
        <Text style={styles.status}>
          {subscribed ? 'You are on the Video Stories waitlist.' : 'You are not on the waitlist.'}
        </Text>
        {subscribed ? (
          <Pressable
            onPress={() => {
              void unsubscribe();
            }}
            accessibilityRole="button"
            accessibilityLabel="Unsubscribe from Video Stories waitlist"
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <ButtonLabel style={styles.buttonLabel}>Unsubscribe</ButtonLabel>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  headline: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '800',
  },
  copy: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  status: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  button: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.coral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  buttonLabel: {
    color: colors.coral,
    fontWeight: '800',
    fontSize: 15,
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.86,
  },
});
