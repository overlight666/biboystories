import { readFile } from 'node:fs/promises';

import sharp from 'sharp';

import { stripVocalTags, type CatalogStory } from './catalog.js';
import { generateJson } from './geminiText.js';
import { DailyQuotaError, retryDelayMs } from './voices.js';

/**
 * Story key art. Two providers:
 * - "free" (default): Pollinations' FLUX model. No key and no billing, limited to one image
 *   per 45 seconds, which is plenty for a few banners a day. Its prompt is written by the
 *   free Gemini text model from the story, so the cast appears in the image.
 * - "gemini": Gemini's image model ("Nano Banana"), styled after data/banner-style.jpg.
 *   It has no free tier; the GEMINI_API_KEY project needs billing.
 */

const PROVIDER = process.env.BANNER_PROVIDER === 'gemini' ? 'gemini' : 'free';
const GEMINI_IMAGE_MODEL = process.env.BANNER_IMAGE_MODEL ?? 'gemini-2.5-flash-image';
export const BANNER_MODEL = PROVIDER === 'gemini' ? GEMINI_IMAGE_MODEL : 'pollinations-flux';
export const BANNER_PROVIDER = PROVIDER;

const STYLE_FILE = new URL('../data/banner-style.jpg', import.meta.url);
/** A 429 asking to wait longer than this is a daily quota, not a per-minute limit. */
const DAILY_QUOTA_THRESHOLD_MS = 10 * 60_000;
/** Portrait 2:3 movie-poster banners. */
const BANNER_WIDTH = 832;
const BANNER_HEIGHT = 1248;
/** Pollinations stamps its logo in the bottom-right corner; the bottom of the frame is cropped off. */
const WATERMARK_CROP = 0.07;
const FREE_SPACING_MS = 50_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const SETTINGS: Record<string, string> = {
  Tagalog: 'the Philippines; the cast are Filipino',
  English: 'an English-speaking city or town that fits the story',
  Spanish: 'a Spanish-speaking country; the cast are Hispanic',
  Korean: 'South Korea; the cast are Korean',
  Japanese: 'Japan; the cast are Japanese',
  Indonesian: 'Indonesia; the cast are Indonesian',
  Chinese: 'China; the cast are Chinese',
};

function storyContext(story: CatalogStory): string {
  const script = story.episode1.beats
    .filter((beat) => beat.mood !== 'announce')
    .map((beat) => stripVocalTags(beat.text))
    .join(' ');
  return [
    `Series: "${story.title}" (${story.genre}). Setting: ${SETTINGS[story.language] ?? 'wherever the story takes place'}.`,
    `Premise: ${story.synopsis}`,
    `Episode 1: ${script}`,
  ].join('\n');
}

// ---- Gemini image model (Nano Banana) ---------------------------------------

/** The Gemini image models have no free-tier quota; the API key's Google Cloud project needs billing. */
export class ImageBillingRequiredError extends DailyQuotaError {
  override message = `${GEMINI_IMAGE_MODEL} has no free-tier quota; enable billing on the GEMINI_API_KEY project or use BANNER_PROVIDER=free`;
}

let styleImage: string | undefined;

function geminiPrompt(story: CatalogStory): string {
  return [
    'Create a portrait (2:3) movie poster for an audio drama series.',
    "Match the attached reference image's art style exactly: painterly digital illustration, cinematic composition,",
    'rich atmospheric lighting, soft mist, moody sky, warm glowing light sources against deep cool shadows, fine detail.',
    'Use the reference ONLY for style — not its subject, location, or creature.',
    '',
    storyContext(story),
    '',
    'Classic movie-poster layout: the lead character large in the upper half, face clearly visible and expressive;',
    'the other main characters (1 to 3) smaller below or beside them; the story\'s key location, danger, or mystery in the lower part.',
    'The mood and palette must fit the genre. Keep the bottom fifth darker and simpler so a title can overlay it.',
    'Absolutely no text, letters, titles, logos, signatures, or watermarks anywhere in the image.',
  ].join('\n');
}

async function drawWithGemini(story: CatalogStory): Promise<Buffer> {
  styleImage ??= (await readFile(STYLE_FILE)).toString('base64');
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_IMAGE_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ inlineData: { mimeType: 'image/jpeg', data: styleImage } }, { text: geminiPrompt(story) }],
          },
        ],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '2:3' } },
      }),
    },
  );
  if (!response.ok) {
    const message = await response.text();
    const delay = retryDelayMs(message);
    if (response.status === 429 && /limit: 0\b/.test(message)) {
      throw new ImageBillingRequiredError(new Date(Date.now() + 6 * 60 * 60_000));
    }
    if (response.status === 429 && (/per.?day/i.test(message) || (delay ?? 0) > DAILY_QUOTA_THRESHOLD_MS)) {
      throw new DailyQuotaError(new Date(Date.now() + Math.max(delay ?? 0, 60 * 60_000)));
    }
    throw new Error(`Gemini ${GEMINI_IMAGE_MODEL} ${response.status}: ${message.slice(0, 300)}`);
  }
  const json = (await response.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] }; finishReason?: string }[];
  };
  const data = json.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)?.inlineData?.data;
  if (!data) {
    throw new Error(
      `Gemini ${GEMINI_IMAGE_MODEL} returned no image (${json.candidates?.[0]?.finishReason ?? 'no candidates'})`,
    );
  }
  return Buffer.from(data, 'base64');
}

// ---- Free provider (Pollinations FLUX) --------------------------------------

const STYLE_WORDS =
  'Vertical theatrical movie poster, painterly digital illustration, dramatic cinematic lighting, rich color, ' +
  'atmospheric mist, warm glowing light against deep cool shadows, sharp detailed faces, masterpiece, no text.';

/** Fallback scene prompt when the text model is unavailable. */
function templatePrompt(story: CatalogStory): string {
  return (
    `${STYLE_WORDS} ${story.genre} story. The lead character's face large in the upper half, ` +
    `two supporting characters below, in ${SETTINGS[story.language] ?? 'a fitting place'}. Scene: ${story.synopsis}`
  );
}

/** Asks the free Gemini text model for a concise, cast-first image prompt. */
async function scenePrompt(story: CatalogStory): Promise<string> {
  try {
    const prompt = await generateJson(
      [
        'Write ONE image-generation prompt (60-90 words, English) for the vertical movie poster of this audio drama series.',
        `Start with: "${STYLE_WORDS}"`,
        'Then use a classic poster layout: the lead character (ethnicity, age, clothing, expression) as a large close-up',
        'portrait in the upper half; the 1-2 other main characters smaller below; the story\'s key location and its danger',
        'or mystery at the bottom; a color palette that fits the genre. Describe only what is visible. No text, titles, or names.',
        '',
        storyContext(story),
      ].join('\n'),
      { type: 'OBJECT', properties: { prompt: { type: 'STRING' } }, required: ['prompt'] },
      (raw) => {
        const value = (raw as { prompt?: unknown }).prompt;
        if (typeof value !== 'string' || value.trim().length < 40) {
          throw new Error('scene prompt too short');
        }
        return value.trim();
      },
    );
    return prompt.slice(0, 900);
  } catch {
    return templatePrompt(story);
  }
}

let lastFreeRequestAt = 0;

async function drawWithPollinations(story: CatalogStory): Promise<Buffer> {
  const prompt = await scenePrompt(story);
  const seed = Math.floor(Math.random() * 1_000_000);
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=${BANNER_WIDTH}&height=${BANNER_HEIGHT}&model=flux&nologo=true&seed=${seed}`;
  let lastError = '';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const wait = lastFreeRequestAt + FREE_SPACING_MS - Date.now();
    if (wait > 0) {
      await sleep(wait);
    }
    lastFreeRequestAt = Date.now();
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (response.ok && (response.headers.get('content-type') ?? '').startsWith('image/')) {
      return Buffer.from(await response.arrayBuffer());
    }
    lastError = `${response.status} ${(await response.text()).slice(0, 200)}`;
    if (response.status !== 402 && response.status !== 429 && response.status < 500) {
      break;
    }
  }
  throw new Error(`Pollinations image failed: ${lastError}`);
}

// ---- Public -----------------------------------------------------------------

export async function generateBanner(story: CatalogStory): Promise<{ image: Buffer; mimeType: string }> {
  const raw = PROVIDER === 'gemini' ? await drawWithGemini(story) : await drawWithPollinations(story);
  let picture = sharp(raw);
  if (PROVIDER === 'free') {
    const { width = BANNER_WIDTH, height = BANNER_HEIGHT } = await picture.metadata();
    picture = picture.extract({ left: 0, top: 0, width, height: Math.floor(height * (1 - WATERMARK_CROP)) });
  }
  const image = await picture
    .resize({ width: BANNER_WIDTH, withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  return { image, mimeType: 'image/jpeg' };
}
