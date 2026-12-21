import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing } from '@/theme';

export const VIDEO_GENRES = [
  'Billionaire Romance',
  'Revenge',
  'Horror/Thriller',
  'Fantasy',
] as const;

export type VideoGenre = (typeof VIDEO_GENRES)[number];

type GenrePollProps = {
  selected: string[];
  onChange: (genres: string[]) => void;
};

export function GenrePoll({ selected, onChange }: GenrePollProps) {
  const toggle = (genre: VideoGenre) => {
    if (selected.includes(genre)) {
      onChange(selected.filter((item) => item !== genre));
      return;
    }
    if (selected.length >= 2) {
      return;
    }
    onChange([...selected, genre]);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Which genres should we adapt first?</Text>
      <Text style={styles.hint}>Pick up to 2. You can change this later.</Text>
      <View style={styles.grid}>
        {VIDEO_GENRES.map((genre) => {
          const active = selected.includes(genre);
          const locked = !active && selected.length >= 2;
          return (
            <Pressable
              key={genre}
              onPress={() => toggle(genre)}
              disabled={locked}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active, disabled: locked, selected: active }}
              accessibilityLabel={`${genre}${active ? ', selected' : ''}${locked ? ', unavailable until you deselect a genre' : ''}`}
              aria-checked={active}
              aria-disabled={locked}
              style={({ pressed }) => [
                styles.chip,
                active && styles.chipActive,
                locked && styles.chipLocked,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{genre}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.sm,
  },
  title: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  hint: {
    color: colors.textMuted,
    fontSize: 13,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    minHeight: 40,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  chipActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  chipLocked: {
    opacity: 0.45,
  },
  chipLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  chipLabelActive: {
    color: colors.accent,
  },
  pressed: {
    opacity: 0.86,
  },
});
