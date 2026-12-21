export type StoryFormat = 'audio_text';

export type Story = {
  id: string;
  title: string;
  genre: string;
  episodeCount: number;
  synopsis: string;
  format: StoryFormat;
  featuredForVideo: boolean;
};

/**
 * Local placeholder catalog for the audio/text launch.
 * These are not video assets and must never be presented as playable video.
 */
export const STORIES: Story[] = [
  {
    id: 'season-heir-contract',
    title: "The Heir's Contract",
    genre: 'Billionaire Romance',
    episodeCount: 75,
    synopsis:
      'A contract marriage turns into a slow-burn fight for the family company. Listen to the voiced season now.',
    format: 'audio_text',
    featuredForVideo: true,
  },
  {
    id: 'season-glass-crown',
    title: 'Glass Crown',
    genre: 'Revenge',
    episodeCount: 75,
    synopsis:
      'She returns to the city that ruined her, one episode at a time. Audio and text are available today.',
    format: 'audio_text',
    featuredForVideo: true,
  },
  {
    id: 'season-night-ledger',
    title: 'The Night Ledger',
    genre: 'Horror/Thriller',
    episodeCount: 75,
    synopsis:
      'Every unpaid debt has a witness. Follow the voiced thriller while video versions are in production.',
    format: 'audio_text',
    featuredForVideo: true,
  },
  {
    id: 'season-ember-court',
    title: 'Ember Court',
    genre: 'Fantasy',
    episodeCount: 60,
    synopsis:
      'A court mage bargains with a dying star. Enjoy the current audio/text season.',
    format: 'audio_text',
    featuredForVideo: false,
  },
];

export function getStoryById(storyId: string): Story | undefined {
  return STORIES.find((story) => story.id === storyId);
}
