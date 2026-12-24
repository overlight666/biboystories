import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ButtonLabel } from '@/components/ButtonLabel';
import {
  AVAILABLE_LANGUAGES,
  LANGUAGE_LABELS,
  useLanguagePreferences,
} from '@/context/LanguagePreferencesContext';
import { useStories } from '@/context/StoriesContext';
import { useWaitlist } from '@/context/WaitlistContext';
import { useMiniPlayerInset } from '@/hooks/useMiniPlayerInset';
import { getDeviceId } from '@/services/videoWaitlistService';
import { colors, radii, spacing } from '@/theme';

const WEBSITE_URL = process.env.EXPO_PUBLIC_WEBSITE_URL?.trim().replace(/\/$/, '');
const PRIVACY_URL = WEBSITE_URL ? `${WEBSITE_URL}/privacy` : undefined;
const DELETE_DATA_URL = WEBSITE_URL ? `${WEBSITE_URL}/delete-account` : undefined;

export function SettingsScreen() {
  const { snapshot, unsubscribe } = useWaitlist();
  const { enabledLanguages, toggleLanguage } = useLanguagePreferences();
  const subscribed = snapshot?.subscribed === true;
  const miniInset = useMiniPlayerInset();
  const [deviceId, setDeviceId] = useState<string | null>(null);

  useEffect(() => {
    void getDeviceId().then(setDeviceId).catch(() => undefined);
  }, []);
  const stories = useStories();
  const storyCounts = useMemo(
    () =>
      stories.reduce<Record<string, number>>((counts, story) => {
        counts[story.language] = (counts[story.language] ?? 0) + 1;
        return counts;
      }, {}),
    [stories],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: spacing.lg + miniInset }]}>
        <Text style={styles.headline}>Settings</Text>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Story languages</Text>
          <Text style={styles.copy}>Choose which languages appear on Home. Keep at least one selected.</Text>
          <View style={styles.options}>
            {AVAILABLE_LANGUAGES.map((language) => {
              const checked = enabledLanguages.includes(language);
              const locked = checked && enabledLanguages.length === 1;
              return (
                <Pressable
                  key={language}
                  onPress={() => toggleLanguage(language)}
                  disabled={locked}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: locked }}
                  accessibilityLabel={`${LANGUAGE_LABELS[language]}, ${storyCounts[language] ?? 0} stories`}
                  style={({ pressed }) => [styles.option, pressed && styles.pressed]}
                >
                  <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                    {checked ? <Ionicons name="checkmark" size={16} color={colors.background} /> : null}
                  </View>
                  <Text style={styles.optionLabel}>{LANGUAGE_LABELS[language]}</Text>
                  <Text style={styles.optionCount}>{storyCounts[language] ?? 0}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Video Stories waitlist</Text>
          <Text style={styles.copy}>Video Stories waitlist uses this device only. No account is required.</Text>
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

        {PRIVACY_URL ? (
          <Pressable
            onPress={() => {
              void Linking.openURL(PRIVACY_URL);
            }}
            accessibilityRole="link"
            accessibilityLabel="Open the privacy policy"
            style={({ pressed }) => [styles.card, styles.linkRow, pressed && styles.pressed]}
          >
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.accent} />
            <Text style={styles.linkLabel}>Privacy policy</Text>
            <Ionicons name="open-outline" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}

        {DELETE_DATA_URL ? (
          <Pressable
            onPress={() => {
              void Linking.openURL(DELETE_DATA_URL);
            }}
            accessibilityRole="link"
            accessibilityLabel="Request deletion of your data"
            style={({ pressed }) => [styles.card, styles.linkRow, pressed && styles.pressed]}
          >
            <Ionicons name="trash-outline" size={20} color={colors.accent} />
            <Text style={styles.linkLabel}>Delete my data</Text>
            <Ionicons name="open-outline" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}

        {deviceId ? (
          <Text style={styles.deviceId} selectable>
            Device ID: {deviceId}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  deviceId: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  linkLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  headline: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  copy: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  options: {
    gap: spacing.xs,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.tabInactive,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  optionLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  optionCount: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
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
