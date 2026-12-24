import { Image } from 'expo-image';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useStoryBannerUrl } from '@/context/BannersContext';

import type { Story } from '@/data/stories';

type Palette = { base: string; glow: string; edge: string };

const DEFAULT_PALETTE: Palette = { base: '#1A1620', glow: '#E8B86D', edge: '#5B3F8C' };

const GENRE_PALETTES: Record<string, Palette> = {
  Action: { base: '#1C1210', glow: '#FF7A3D', edge: '#8C2F1B' },
  Adventure: { base: '#0F1A16', glow: '#5FD3A0', edge: '#1F6B5C' },
  'Billionaire Romance': { base: '#1A1410', glow: '#E8B86D', edge: '#7A4E2A' },
  Comedy: { base: '#1A1A0F', glow: '#FFD84D', edge: '#8C6F1B' },
  Crime: { base: '#101318', glow: '#6FA8FF', edge: '#2A3B5C' },
  Drama: { base: '#18101A', glow: '#D98CFF', edge: '#5B2A6B' },
  Family: { base: '#141A10', glow: '#A8E06F', edge: '#4E6B2A' },
  Fantasy: { base: '#120F1C', glow: '#9B8CFF', edge: '#3A2A8C' },
  Historical: { base: '#1A1510', glow: '#D9A46F', edge: '#6B4A2A' },
  Horror: { base: '#140A0C', glow: '#FF4D5E', edge: '#5C1B24' },
  'Horror/Thriller': { base: '#140A0C', glow: '#FF4D5E', edge: '#5C1B24' },
  Mystery: { base: '#0E1218', glow: '#7FD1D9', edge: '#24485C' },
  Revenge: { base: '#1A0E10', glow: '#FF6B6B', edge: '#6B1F2A' },
  Romance: { base: '#1A0F15', glow: '#FF8FB8', edge: '#7A2A55' },
  'Sci-Fi': { base: '#0C1418', glow: '#4DE1FF', edge: '#1B4E6B' },
  'Slice of Life': { base: '#16140F', glow: '#FFC38F', edge: '#6B552A' },
  Supernatural: { base: '#100F1A', glow: '#B88CFF', edge: '#3F2A6B' },
  Thriller: { base: '#0F1012', glow: '#FFB04D', edge: '#4A3A24' },
};

type StoryBannerProps = {
  story: Story;
  compact?: boolean;
  /** Overlay the genre and title on the full-size banner image. */
  showTitle?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Story key art: the server-drawn banner when one exists, otherwise genre-colored placeholder art. */
export function StoryBanner({ story, compact = false, showTitle = true, style }: StoryBannerProps) {
  const palette = GENRE_PALETTES[story.genre] ?? DEFAULT_PALETTE;
  const bannerUrl = useStoryBannerUrl(story.id);

  if (bannerUrl) {
    return (
      <View style={[styles.base, { backgroundColor: palette.base }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Image source={bannerUrl} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} cachePolicy="disk" />
        {!compact && showTitle ? (
          <View style={styles.caption}>
            <View style={[styles.scrim, styles.scrimSoft]} />
            <View style={[styles.scrim, styles.scrimHard]} />
            <Text style={[styles.captionGenre, { color: palette.glow }]}>{story.genre.toUpperCase()}</Text>
            <Text style={styles.captionTitle} numberOfLines={2}>
              {story.title}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.base, { backgroundColor: palette.base }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.orb, styles.orbTop, { backgroundColor: palette.edge }]} />
      <View style={[styles.orb, styles.orbBottom, { backgroundColor: palette.glow }]} />
      <View style={[styles.ring, { borderColor: palette.glow }]} />
      {compact ? (
        <Text style={[styles.monogram, { color: palette.glow }]} numberOfLines={1}>
          {Array.from(story.title)[0]}
        </Text>
      ) : (
        <View style={styles.art}>
          <Text style={[styles.genre, { color: palette.glow }]}>{story.genre.toUpperCase()}</Text>
          <Text style={styles.title} numberOfLines={4} adjustsFontSizeToFit>
            {story.title}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orb: {
    position: 'absolute',
    width: '140%',
    aspectRatio: 1,
    borderRadius: 9999,
  },
  orbTop: {
    top: '-55%',
    left: '-50%',
    opacity: 0.55,
  },
  orbBottom: {
    bottom: '-75%',
    right: '-60%',
    opacity: 0.22,
  },
  ring: {
    position: 'absolute',
    width: '90%',
    aspectRatio: 1,
    borderRadius: 9999,
    borderWidth: 1,
    opacity: 0.25,
  },
  art: {
    alignItems: 'center',
    paddingHorizontal: 32,
    gap: 12,
    marginTop: '-20%',
  },
  genre: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 3,
  },
  title: {
    color: 'rgba(244, 241, 234, 0.92)',
    fontSize: 44,
    lineHeight: 50,
    fontWeight: '900',
    textAlign: 'center',
  },
  caption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    paddingTop: 28,
    paddingBottom: 12,
    gap: 2,
  },
  scrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#000',
  },
  scrimSoft: {
    top: 0,
    opacity: 0.35,
  },
  scrimHard: {
    top: '45%',
    opacity: 0.35,
  },
  captionGenre: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
  },
  captionTitle: {
    color: '#F4F1EA',
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '900',
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  monogram: {
    fontSize: 24,
    fontWeight: '900',
  },
});
