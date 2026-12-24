import { createHash, randomBytes } from 'node:crypto';

import { STORY_LANGUAGES, announceBeat, catalogStories, type CatalogStory } from './catalog.js';
import { BEATS_SCHEMA, cleanBeats, scriptRules } from './episodeWriter.js';
import { generateJson } from './geminiText.js';

/** Invents a brand-new series (premise and Episode 1) once every existing story is complete. */

/** NEW_STORY_EPISODES is "min-max" (random per story) or a single number. */
function episodeCount(): number {
  const raw = process.env.NEW_STORY_EPISODES?.trim() || '60-120';
  const [low, high] = raw.split('-').map((part) => Math.floor(Number(part)));
  const min = Math.max(2, Number.isFinite(low) ? low! : 60);
  const max = Math.max(min, Number.isFinite(high) ? high! : min);
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Picks the language whose share of new stories lags furthest behind its share
 * of the catalog, so new stories follow the same language mix.
 */
function pickLanguage(stories: CatalogStory[], generatedIds: Set<string>): string {
  const original = new Map<string, number>();
  const generated = new Map<string, number>();
  for (const story of stories) {
    const bucket = generatedIds.has(story.id) ? generated : original;
    bucket.set(story.language, (bucket.get(story.language) ?? 0) + 1);
  }
  const candidates = STORY_LANGUAGES.filter((language) => (original.get(language) ?? 0) > 0);
  return candidates.reduce((best, language) => {
    const ratio = (generated.get(language) ?? 0) / original.get(language)!;
    const bestRatio = (generated.get(best) ?? 0) / original.get(best)!;
    return ratio < bestRatio ? language : best;
  }, candidates[0]!);
}

function pickGenreHint(stories: CatalogStory[], language: string, genres: string[]): string {
  const counts = new Map(genres.map((genre) => [genre, 0]));
  for (const story of stories) {
    if (story.language === language) {
      counts.set(story.genre, (counts.get(story.genre) ?? 0) + 1);
    }
  }
  const fewest = Math.min(...counts.values());
  const options = genres.filter((genre) => counts.get(genre) === fewest);
  return options[Math.floor(Math.random() * options.length)]!;
}

export async function createStory(generatedIds: Set<string>): Promise<CatalogStory> {
  const stories = catalogStories();
  const genres = [...new Set(stories.map((story) => story.genre))];
  const language = pickLanguage(stories, generatedIds);
  const genreHint = pickGenreHint(stories, language, genres);
  const sameLanguage = stories.filter((story) => story.language === language);
  const voiceSource = sameLanguage[Math.floor(Math.random() * sameLanguage.length)]!;
  const episodes = episodeCount();

  const prompt = [
    'You are the head writer of a mobile app of serialized audio dramas.',
    `Create a brand-new ${episodes}-episode series in ${language}. Preferred genre: ${genreHint} (pick another from the list only if it fits much better).`,
    `Existing titles in ${language} (do not reuse or imitate closely): ${sameLanguage.map((story) => story.title).join('; ')}`,
    '',
    'Return:',
    `- title: a catchy, scroll-stopping series title in ${language}, 2-7 words. It must hook the listener with the story's central twist, danger, or desire (like "He Doesn't Remember Me", "Someone Won't See Opening Night", "Ikaw ang Kontrata") — never a vague poetic noun phrase like "Velvet Tide" or "Glass Orchard".`,
    `- synopsis: one hooky sentence in ${language}, under 25 words, no spoilers.`,
    '- beats: the Episode 1 script. Introduce the protagonist and the central conflict, and end on a strong cliffhanger.',
    'Episode 1 rules:',
    ...scriptRules(language),
  ].join('\n');

  const written = await generateJson(
    prompt,
    {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        genre: { type: 'STRING', enum: genres },
        synopsis: { type: 'STRING' },
        beats: BEATS_SCHEMA,
      },
      required: ['title', 'genre', 'synopsis', 'beats'],
    },
    (raw) => {
      const value = raw as { title?: unknown; genre?: unknown; synopsis?: unknown; beats?: unknown };
      if (typeof value.title !== 'string' || !value.title.trim() || typeof value.synopsis !== 'string') {
        throw new Error('story creator returned an unexpected shape');
      }
      const title = value.title.trim().replace(/[.。]+$/, '');
      if (stories.some((story) => story.title.toLowerCase() === title.toLowerCase())) {
        throw new Error(`story creator reused the title "${title}"`);
      }
      return {
        title,
        genre: genres.includes(String(value.genre)) ? String(value.genre) : genreHint,
        synopsis: value.synopsis.trim(),
        beats: cleanBeats(value.beats),
      };
    },
  );

  const story: CatalogStory = {
    id: `season-new-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomBytes(3).toString('hex')}`,
    title: written.title,
    genre: written.genre,
    language,
    synopsis: written.synopsis,
    episode_count: episodes,
    voices: voiceSource.voices,
    episode1: { hash: '', beats: [] },
  };
  const beats = [announceBeat(story, 1), ...written.beats];
  story.episode1 = { hash: createHash('sha1').update(JSON.stringify(beats)).digest('hex').slice(0, 16), beats };
  return story;
}
