import { EXTRA_STORIES } from './extraStories';

export type StoryFormat = 'audio_text';

export type StoryLanguage =
  | 'English'
  | 'Tagalog'
  | 'Spanish'
  | 'Korean'
  | 'Japanese'
  | 'Indonesian'
  | 'Chinese';

export type Story = {
  id: string;
  title: string;
  genre: string;
  language: StoryLanguage;
  episodeCount: number;
  synopsis: string;
  format: StoryFormat;
  featuredForVideo: boolean;
  /** Day the story was added (YYYY-MM-DD); stories added recently appear under "New" on Home. */
  addedOn?: string;
};

/**
 * Local catalog for the audio/text launch.
 * These are not video assets and must never be presented as playable video.
 */
const ORIGINAL_STORIES: Story[] = [
  {
    id: 'season-heir-contract',
    title: "One Ring, No Feelings",
    genre: 'Billionaire Romance',
    language: 'English',
    episodeCount: 112,
    synopsis:
      'A contract marriage turns into a slow-burn fight for the family company. Listen to the voiced season now.',
    format: 'audio_text',
    featuredForVideo: true,
  },
  {
    id: 'season-glass-crown',
    title: "He Doesn't Remember Me",
    genre: 'Revenge',
    language: 'English',
    episodeCount: 128,
    synopsis:
      'She returns to the city that ruined her, one episode at a time. Audio and text are available today.',
    format: 'audio_text',
    featuredForVideo: true,
  },
  {
    id: 'season-night-ledger',
    title: "The Ledger Knows Your Name",
    genre: 'Horror/Thriller',
    language: 'English',
    episodeCount: 141,
    synopsis:
      'Every unpaid debt has a witness. Follow the voiced thriller while video versions are in production.',
    format: 'audio_text',
    featuredForVideo: true,
  },
  {
    id: 'season-ember-court',
    title: "The Star That Steals Memories",
    genre: 'Fantasy',
    language: 'English',
    episodeCount: 119,
    synopsis:
      'A court mage bargains with a dying star. Enjoy the current audio season while video stays in production.',
    format: 'audio_text',
    featuredForVideo: false,
  },
];

export const STORIES: Story[] = [...ORIGINAL_STORIES, ...EXTRA_STORIES];

export const STORY_GENRES: string[] = [...new Set(STORIES.map((story) => story.genre))];

/** Stories created on the server after this build shipped; filled by StoriesProvider. */
let remoteStories: Story[] = [];

export function setRemoteStories(stories: Story[]): void {
  remoteStories = stories.filter((story) => !STORIES.some((bundled) => bundled.id === story.id));
}

export function getStoryById(storyId: string): Story | undefined {
  return STORIES.find((story) => story.id === storyId) ?? remoteStories.find((story) => story.id === storyId);
}
