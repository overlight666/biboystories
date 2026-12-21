import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useWaitlist } from '@/context/WaitlistContext';
import { colors, radii, spacing } from '@/theme';

type VideoVersionBadgeProps = {
  storyId: string;
  genre?: string;
};

export function VideoVersionBadge({ storyId }: VideoVersionBadgeProps) {
  const { status, snapshot, toggleUpvote } = useWaitlist();

  if (status === 'live') {
    return null;
  }

  const upvoted = snapshot?.upvotedStoryIds.includes(storyId) === true;

  return (
    <View style={styles.row}>
      <View style={styles.pill} accessibilityRole="text">
        <Text numberOfLines={1} style={styles.pillLabel}>
          Video version coming soon
        </Text>
      </View>
      <Pressable
        onPress={() => {
          void toggleUpvote(storyId);
        }}
        accessibilityRole="button"
        accessibilityState={{ selected: upvoted }}
        accessibilityLabel={
          upvoted
            ? 'Remove vote for a video version of this story'
            : 'Upvote this story for a video version'
        }
        style={({ pressed }) => [styles.bell, upvoted && styles.bellActive, pressed && styles.pressed]}
      >
        <Text numberOfLines={1} style={[styles.bellLabel, upvoted && styles.bellLabelActive]}>
          {upvoted ? '🔔 Voted' : '🔔 Upvote'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  pill: {
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  pillLabel: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  bell: {
    minHeight: 36,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  bellActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  bellLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  bellLabelActive: {
    color: colors.accent,
  },
  pressed: {
    opacity: 0.86,
  },
});
