import { catalogStories, edgeVoiceName, getCatalogStory, registerStory, type Beat, type CatalogStory } from './catalog.js';
import { BANNER_MODEL, BANNER_PROVIDER, generateBanner, ImageBillingRequiredError } from './bannerGenerator.js';
import { writeEpisode } from './episodeWriter.js';
import { createStory } from './storyCreator.js';
import {
  bannersCreatedToday,
  episodeCounts,
  episodesNeedingRevoice,
  getDemand,
  getPriorEpisodes,
  getSchedulerState,
  hotStories,
  listBanners,
  listGeneratedStories,
  purgeOldPlays,
  persistenceMode,
  raiseDemand,
  revoiceEpisode,
  saveBanner,
  saveEpisode,
  saveGeneratedStory,
  saveNarration,
  setSchedulerState,
  storiesNeedingEpisodes,
  withAdvisoryLock,
} from './store.js';
import { DailyQuotaError, renderWithEdge, VOICE_VERSION } from './voices.js';

/**
 * Background workers, run inside the API process:
 *
 * - Episode worker: when listeners ask for episodes a story doesn't have yet,
 *   writes them in order with a Gemini text model and voices them with the
 *   story's own edge-tts narrator, so every episode of a story sounds the same.
 * - Daily scheduler: once a day, queues every remaining episode of one
 *   incomplete story; when all stories are complete, creates a new story and
 *   queues all of its episodes.
 * - Banner worker: generates key art for up to BANNERS_PER_DAY stories per
 *   calendar day with Gemini's image model, most-listened stories first.
 * - Re-voice worker: re-renders episodes voiced with an older narration style
 *   (VOICE_VERSION) from their stored scripts, then stops.
 */

const EPISODE_LOCK_ID = 7_301_997;
const SCHEDULER_LOCK_ID = 7_301_998;
const SCHEDULER_JOB = 'daily-story-completion';
const BANNER_LOCK_ID = 7_301_999;
const REVOICE_LOCK_ID = 7_302_000;
const REVOICE_INTERVAL_MS = 20_000;
const REVOICE_PER_TICK = 4;
/** Story banners generated per calendar day (SCHEDULER_TIMEZONE); 0 turns the banner worker off. */
const BANNERS_PER_DAY = Math.max(0, Math.floor(Number(process.env.BANNERS_PER_DAY ?? 5) || 0));
const BANNER_CHECK_MS = 60 * 60_000;
/** The scheduler checks hourly; it starts at most one story per calendar day (SCHEDULER_TIMEZONE). */
const SCHEDULER_CHECK_MS = 60 * 60_000;
const SCHEDULER_TIMEZONE = process.env.SCHEDULER_TIMEZONE ?? 'Asia/Manila';
/** Days between new stories once every story is complete; 0 turns the story creator off. */
const NEW_STORY_INTERVAL_DAYS = Math.max(0, Math.floor(Number(process.env.NEW_STORY_INTERVAL_DAYS ?? 1) || 0));
const DAY_MS = 24 * 60 * 60_000;
/** Listening activity is kept this long (see public/privacy.html). */
const PLAY_RETENTION_DAYS = 365;
/**
 * Genres whose stories are all completed right away instead of one story per day
 * (comma-separated, matched case-insensitively against the genre, e.g. "Horror"
 * also covers "Horror/Thriller"). Empty turns this off.
 */
const COMPLETE_GENRES = (process.env.COMPLETE_GENRES ?? 'Horror')
  .split(',')
  .map((genre) => genre.trim().toLowerCase())
  .filter(Boolean);
const EPISODE_INTERVAL_MS = Number(process.env.EPISODE_WORKER_INTERVAL_SECONDS ?? 15) * 1000;
/** Episodes written per episode-worker tick, so one busy story can't starve the others for long. */
const EPISODES_PER_TICK = 6;
/**
 * Background (scheduler) episodes written per calendar day, so the Gemini free
 * quota is never used up before listeners' next episodes. 0 means no limit.
 */
const BACKGROUND_EPISODES_PER_DAY = Math.max(0, Math.floor(Number(process.env.BACKGROUND_EPISODES_PER_DAY ?? 300) || 0));
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

const state = {
  episodeRunning: false,
  schedulerRunning: false,
  bannerRunning: false,
  background: { day: '', written: 0 },
  revoiceRunning: false,
  revoiceComplete: false,
  revoiced: 0,
  bannerPausedUntil: null as Date | null,
  bannersToday: 0,
  bannersReady: 0,
  bannersComplete: false,
  writerPausedUntil: null as Date | null,
  scheduledStoryId: null as string | null,
  nextStoryOn: null as string | null,
  priorityEpisodesLeft: 0,
  lastError: null as string | null,
};

function enabled(): boolean {
  return Boolean(process.env.GEMINI_API_KEY) && persistenceMode() === 'postgres';
}

// ---- Episode worker ---------------------------------------------------------

async function generateNextEpisode(storyId: string, episode: number): Promise<void> {
  const story = getCatalogStory(storyId);
  if (!story || episode > story.episode_count) {
    return;
  }
  const prior = (await getPriorEpisodes(storyId)) as { number: number; title: string; summary: string; beats: Beat[] }[];
  const written = await writeEpisode(story, episode, [
    { number: 1, title: story.title, summary: story.synopsis, beats: story.episode1.beats },
    ...prior,
  ]);
  const rendered = await renderWithEdge(story, written.beats);
  await saveEpisode({
    story_id: storyId,
    episode_number: episode,
    title: written.title,
    summary: written.summary,
    beats: written.beats,
    voice_engine: 'edge',
    voice: edgeVoiceName(story.voices.edge.voice),
    audio: rendered.audio,
    duration_seconds: rendered.duration,
    subtitles: rendered.subtitles,
    voice_version: VOICE_VERSION,
  });
  console.log(`episode worker: wrote ${storyId} episode ${episode}`);
}

async function episodeTick(): Promise<void> {
  if (state.episodeRunning || (state.writerPausedUntil && state.writerPausedUntil > new Date())) {
    return;
  }
  state.episodeRunning = true;
  try {
    await withAdvisoryLock(EPISODE_LOCK_ID, async () => {
      const failed = new Set<string>();
      for (let written = 0; written < EPISODES_PER_TICK; ) {
        // Re-read the queue after every episode so a listener who just pressed play goes next.
        const item = (await storiesNeedingEpisodes()).find((pending) => !failed.has(pending.story_id));
        if (!item) {
          return;
        }
        const today = dayOf(new Date());
        if (state.background.day !== today) {
          state.background = { day: today, written: 0 };
        }
        if (!item.listener && BACKGROUND_EPISODES_PER_DAY > 0 && state.background.written >= BACKGROUND_EPISODES_PER_DAY) {
          return;
        }
        try {
          await generateNextEpisode(item.story_id, item.next_episode);
          state.lastError = null;
          written += 1;
          if (!item.listener) {
            state.background.written += 1;
          }
        } catch (error) {
          if (error instanceof DailyQuotaError) {
            state.writerPausedUntil = error.retryAt;
            console.log(`episode worker: Gemini text quota reached, resuming after ${error.retryAt.toISOString()}`);
            return;
          }
          // Skip this story for the rest of the tick so one bad story can't block the others.
          failed.add(item.story_id);
          state.lastError = errorText(error);
          console.error(`episode worker: ${item.story_id} episode ${item.next_episode} failed`, state.lastError);
        }
      }
    });
  } catch (error) {
    state.lastError = errorText(error);
    console.error('episode worker: tick failed', state.lastError);
  } finally {
    state.episodeRunning = false;
  }
}

// ---- Daily scheduler --------------------------------------------------------

/** Calendar day (YYYY-MM-DD) of `date` in the scheduler's timezone. */
function dayOf(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SCHEDULER_TIMEZONE }).format(date);
}

function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Registers stories created by earlier scheduler runs so every worker and endpoint knows them. */
export async function loadGeneratedStories(): Promise<{ ids: Set<string>; lastCreatedAt: Date | null }> {
  const rows = await listGeneratedStories();
  for (const row of rows) {
    registerStory({
      id: row.id,
      title: row.title,
      genre: row.genre,
      language: row.language,
      synopsis: row.synopsis,
      episode_count: row.episode_count,
      voices: row.voices,
      episode1: row.episode1 as CatalogStory['episode1'],
    });
  }
  const last = rows[rows.length - 1];
  return { ids: new Set(rows.map((row) => row.id)), lastCreatedAt: last ? new Date(last.created_at) : null };
}

/** Creates a new story, voices its Episode 1 with edge-tts, and saves both. */
async function createAndSaveStory(generatedIds: Set<string>): Promise<CatalogStory> {
  const story = await createStory(generatedIds);
  const rendered = await renderWithEdge(story, story.episode1.beats);
  await saveGeneratedStory(story);
  await saveNarration({
    story_id: story.id,
    script_hash: story.episode1.hash,
    voice: edgeVoiceName(story.voices.edge.voice),
    audio: rendered.audio,
    duration_seconds: rendered.duration,
    subtitles: rendered.subtitles,
  });
  registerStory(story);
  startBannerWorker(5_000);
  console.log(`scheduler: created new story ${story.id} "${story.title}" (${story.language}, ${story.genre})`);
  return story;
}

async function schedulerTick(): Promise<void> {
  if (state.schedulerRunning) {
    return;
  }
  state.schedulerRunning = true;
  try {
    await withAdvisoryLock(SCHEDULER_LOCK_ID, async () => {
      const purged = await purgeOldPlays(PLAY_RETENTION_DAYS);
      if (purged > 0) {
        console.log(`scheduler: deleted ${purged} plays older than ${PLAY_RETENTION_DAYS} days`);
      }
      const generated = await loadGeneratedStories();
      const counts = await episodeCounts();
      const complete = (story: CatalogStory) => (counts.get(story.id) ?? 0) >= story.episode_count - 1;
      const saved = await getSchedulerState(SCHEDULER_JOB);
      state.scheduledStoryId = saved.story_id;

      const priority = catalogStories().filter(
        (story) => !complete(story) && COMPLETE_GENRES.some((genre) => story.genre.toLowerCase().includes(genre)),
      );
      state.priorityEpisodesLeft = priority.reduce(
        (sum, story) => sum + story.episode_count - 1 - (counts.get(story.id) ?? 0),
        0,
      );
      for (const story of priority) {
        if ((await getDemand(story.id)) < story.episode_count) {
          await raiseDemand(story.id, story.episode_count);
          console.log(`scheduler: completing ${story.genre} story ${story.id}`);
        }
      }
      if (priority.length > 0) {
        nudgeEpisodeWorker();
      }

      const current = saved.story_id ? getCatalogStory(saved.story_id) : undefined;
      if (current && !complete(current)) {
        // Still finishing an earlier day's story; make sure its episodes stay queued.
        await raiseDemand(current.id, current.episode_count);
        nudgeEpisodeWorker();
        return;
      }
      const day = dayOf(new Date());
      if (saved.last_run_on === day) {
        return;
      }

      let next = catalogStories().find((story) => !complete(story));
      if (!next) {
        if (NEW_STORY_INTERVAL_DAYS === 0) {
          state.nextStoryOn = null;
          return;
        }
        const nextStoryOn = generated.lastCreatedAt
          ? addDays(dayOf(generated.lastCreatedAt), NEW_STORY_INTERVAL_DAYS)
          : day;
        state.nextStoryOn = nextStoryOn;
        if (day < nextStoryOn) {
          return;
        }
        next = await createAndSaveStory(generated.ids);
        state.nextStoryOn = addDays(day, NEW_STORY_INTERVAL_DAYS);
      }
      await raiseDemand(next.id, next.episode_count);
      await setSchedulerState(SCHEDULER_JOB, day, next.id);
      state.scheduledStoryId = next.id;
      console.log(`scheduler: completing ${next.id} (${(counts.get(next.id) ?? 0) + 1}/${next.episode_count} episodes ready)`);
      nudgeEpisodeWorker();
    });
  } catch (error) {
    if (error instanceof DailyQuotaError) {
      console.log(`scheduler: Gemini text quota reached, will retry next check`);
    } else {
      state.lastError = errorText(error);
      console.error('scheduler: tick failed', state.lastError);
    }
  } finally {
    state.schedulerRunning = false;
  }
}

// ---- Banner worker ----------------------------------------------------------

let bannerTimer: NodeJS.Timeout | null = null;

/** Checks hourly for stories without a banner; stops itself once every story has one. */
function startBannerWorker(delayMs: number): void {
  if (BANNERS_PER_DAY === 0 || bannerTimer) {
    return;
  }
  state.bannersComplete = false;
  setTimeout(() => void bannerTick(), delayMs).unref();
  bannerTimer = setInterval(() => void bannerTick(), BANNER_CHECK_MS);
  bannerTimer.unref();
}

function stopBannerWorker(): void {
  if (bannerTimer) {
    clearInterval(bannerTimer);
    bannerTimer = null;
  }
  if (!state.bannersComplete) {
    console.log('banner worker: every story has a banner; stopping until a new story is created');
  }
  state.bannersComplete = true;
}

async function bannerTick(): Promise<void> {
  if (BANNERS_PER_DAY === 0 || state.bannerRunning || (state.bannerPausedUntil && state.bannerPausedUntil > new Date())) {
    return;
  }
  state.bannerRunning = true;
  try {
    await withAdvisoryLock(BANNER_LOCK_ID, async () => {
      const done = new Set((await listBanners()).map((banner) => banner.story_id));
      state.bannersReady = done.size;
      if (catalogStories().every((story) => done.has(story.id))) {
        stopBannerWorker();
        return;
      }
      state.bannersToday = await bannersCreatedToday(SCHEDULER_TIMEZONE);
      if (state.bannersToday >= BANNERS_PER_DAY) {
        return;
      }
      const hot = (await hotStories(30, 200)).map((row) => row.story_id);
      const stories = catalogStories();
      const queue = [
        ...hot.map((id) => stories.find((story) => story.id === id)).filter((story) => story !== undefined),
        ...stories,
      ].filter((story, index, all) => !done.has(story.id) && all.findIndex((other) => other.id === story.id) === index);

      let failures = 0;
      for (const story of queue) {
        if (state.bannersToday >= BANNERS_PER_DAY || failures >= 2) {
          return;
        }
        try {
          const banner = await generateBanner(story);
          await saveBanner(story.id, banner.image, banner.mimeType, BANNER_MODEL);
          state.bannersToday += 1;
          state.bannersReady += 1;
          console.log(`banner worker: drew ${story.id} (${state.bannersToday}/${BANNERS_PER_DAY} today)`);
        } catch (error) {
          if (error instanceof DailyQuotaError) {
            state.bannerPausedUntil = error.retryAt;
            if (error instanceof ImageBillingRequiredError) {
              state.lastError = error.message;
            }
            console.log(`banner worker: Gemini image quota reached, resuming after ${error.retryAt.toISOString()}`);
            return;
          }
          failures += 1;
          state.lastError = errorText(error);
          console.error(`banner worker: ${story.id} failed`, state.lastError);
        }
      }
    });
  } catch (error) {
    state.lastError = errorText(error);
    console.error('banner worker: tick failed', state.lastError);
  } finally {
    state.bannerRunning = false;
  }
}

// ---- Re-voice worker --------------------------------------------------------

let revoiceTimer: NodeJS.Timeout | null = null;

async function revoiceTick(): Promise<void> {
  // New episodes listeners are waiting for come first; both share Edge's request spacing.
  if (state.revoiceRunning || state.revoiceComplete || state.episodeRunning) {
    return;
  }
  state.revoiceRunning = true;
  try {
    await withAdvisoryLock(REVOICE_LOCK_ID, async () => {
      const batch = await episodesNeedingRevoice(VOICE_VERSION, REVOICE_PER_TICK);
      if (batch.length === 0) {
        state.revoiceComplete = true;
        if (revoiceTimer) {
          clearInterval(revoiceTimer);
          revoiceTimer = null;
        }
        console.log(`re-voice worker: every episode uses voice style ${VOICE_VERSION}; stopping`);
        return;
      }
      for (const item of batch) {
        if (state.episodeRunning) {
          break;
        }
        const story = getCatalogStory(item.story_id);
        if (!story) {
          continue;
        }
        const rendered = await renderWithEdge(story, item.beats as Beat[]);
        await revoiceEpisode({
          story_id: item.story_id,
          episode_number: item.episode_number,
          voice: edgeVoiceName(story.voices.edge.voice),
          audio: rendered.audio,
          duration_seconds: rendered.duration,
          subtitles: rendered.subtitles,
          voice_version: VOICE_VERSION,
        });
        state.revoiced += 1;
      }
      console.log(`re-voice worker: ${state.revoiced} episodes re-voiced so far`);
    });
  } catch (error) {
    state.lastError = errorText(error);
    console.error('re-voice worker: tick failed', state.lastError);
  } finally {
    state.revoiceRunning = false;
  }
}

// ---- Lifecycle --------------------------------------------------------------

/** Wakes the episode worker right away, e.g. after a listener requests episodes. */
export function nudgeEpisodeWorker(): void {
  if (enabled()) {
    void episodeTick();
  }
}

export function workerStatus() {
  return {
    enabled: enabled(),
    scheduled_story_id: state.scheduledStoryId,
    new_story_interval_days: NEW_STORY_INTERVAL_DAYS,
    next_new_story_on: state.nextStoryOn,
    complete_genres: COMPLETE_GENRES,
    priority_episodes_left: state.priorityEpisodesLeft,
    banners_per_day: BANNERS_PER_DAY,
    banners_today: state.bannersToday,
    banners_ready: state.bannersReady,
    banners_complete: state.bannersComplete,
    banner_provider: BANNER_PROVIDER,
    banner_model: BANNER_MODEL,
    banner_paused_until: state.bannerPausedUntil?.toISOString() ?? null,
    gemini_text_paused_until: state.writerPausedUntil?.toISOString() ?? null,
    background_episodes_per_day: BACKGROUND_EPISODES_PER_DAY,
    background_episodes_today: state.background.written,
    voice_version: VOICE_VERSION,
    revoiced_episodes: state.revoiced,
    revoice_complete: state.revoiceComplete,
    last_error: state.lastError,
  };
}

/** Starts the episode worker, daily scheduler and banner worker; expects the catalog to be loaded already. */
export function startWorkers(): void {
  if (!enabled()) {
    console.log('workers: disabled (needs GEMINI_API_KEY and DATABASE_URL)');
    return;
  }
  console.log(`workers: ${catalogStories().length} stories loaded`);
  setTimeout(() => void episodeTick(), 5_000).unref();
  setInterval(() => void episodeTick(), EPISODE_INTERVAL_MS).unref();
  setTimeout(() => void schedulerTick(), 30_000).unref();
  setInterval(() => void schedulerTick(), SCHEDULER_CHECK_MS).unref();
  startBannerWorker(60_000);
  setTimeout(() => void revoiceTick(), 45_000).unref();
  revoiceTimer = setInterval(() => void revoiceTick(), REVOICE_INTERVAL_MS);
  revoiceTimer.unref();
}
