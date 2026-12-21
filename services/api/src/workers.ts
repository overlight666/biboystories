import { catalogStories, edgeVoiceName, getCatalogStory, registerStory, type Beat, type CatalogStory } from './catalog.js';
import { writeEpisode } from './episodeWriter.js';
import { createStory } from './storyCreator.js';
import {
  edgeEpisodesToUpgrade,
  episodeCounts,
  getPriorEpisodes,
  getSchedulerState,
  listGeneratedStories,
  listNarrations,
  persistenceMode,
  raiseDemand,
  saveEpisode,
  saveGeneratedStory,
  saveNarration,
  setSchedulerState,
  storiesNeedingEpisodes,
  updateEpisodeVoice,
  withAdvisoryLock,
} from './store.js';
import { DailyQuotaError, renderWithEdge, renderWithGemini } from './voices.js';

/**
 * Background workers, run inside the API process:
 *
 * - Episode worker: when listeners ask for episodes a story doesn't have yet,
 *   writes them in order with a Gemini text model and voices them right away
 *   with edge-tts.
 * - Gemini voice worker: re-voices Episode 1 scripts (story_narrations) and
 *   edge-voiced episodes with Gemini TTS, pausing when the daily quota runs out.
 * - Daily scheduler: once a day, queues every remaining episode of one
 *   incomplete story; when all stories are complete, creates a new story and
 *   queues all of its episodes.
 */

const EPISODE_LOCK_ID = 7_301_997;
const GEMINI_VOICE_LOCK_ID = 7_301_996;
const SCHEDULER_LOCK_ID = 7_301_998;
const SCHEDULER_JOB = 'daily-story-completion';
/** The scheduler checks hourly; it starts at most one story per calendar day (SCHEDULER_TIMEZONE). */
const SCHEDULER_CHECK_MS = 60 * 60_000;
const SCHEDULER_TIMEZONE = process.env.SCHEDULER_TIMEZONE ?? 'Asia/Manila';
/** Days between new stories once every story is complete; 0 turns the story creator off. */
const NEW_STORY_INTERVAL_DAYS = Math.max(0, Math.floor(Number(process.env.NEW_STORY_INTERVAL_DAYS ?? 1) || 0));
const DAY_MS = 24 * 60 * 60_000;
const EPISODE_INTERVAL_MS = Number(process.env.EPISODE_WORKER_INTERVAL_SECONDS ?? 15) * 1000;
const GEMINI_VOICE_INTERVAL_MS = Number(process.env.NARRATION_WORKER_INTERVAL_MINUTES ?? 60) * 60_000;
/** Episodes written per episode-worker tick, so one busy story can't starve the others for long. */
const EPISODES_PER_TICK = 6;
/** Gemini TTS free tier allows 3 requests per minute. */
const TTS_SPACING_MS = 21_000;
/** Stops a voice pass early when Gemini is failing for reasons other than quota (outage, bad model). */
const MAX_VOICE_FAILURES_IN_A_ROW = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

const state = {
  episodeRunning: false,
  voiceRunning: false,
  schedulerRunning: false,
  pausedUntil: null as Date | null,
  writerPausedUntil: null as Date | null,
  scheduledStoryId: null as string | null,
  nextStoryOn: null as string | null,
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
        const pending = (await storiesNeedingEpisodes()).filter((item) => !failed.has(item.story_id));
        if (pending.length === 0) {
          return;
        }
        for (const item of pending) {
          if (written >= EPISODES_PER_TICK) {
            return;
          }
          try {
            await generateNextEpisode(item.story_id, item.next_episode);
            state.lastError = null;
            written += 1;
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
  // The "edge-" prefix makes the Gemini voice worker re-voice Episode 1 later.
  await saveNarration({
    story_id: story.id,
    script_hash: `edge-${story.episode1.hash}`,
    voice: edgeVoiceName(story.voices.edge.voice),
    audio: rendered.audio,
    duration_seconds: rendered.duration,
    subtitles: rendered.subtitles,
  });
  registerStory(story);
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
      const generated = await loadGeneratedStories();
      const counts = await episodeCounts();
      const complete = (story: CatalogStory) => (counts.get(story.id) ?? 0) >= story.episode_count - 1;
      const saved = await getSchedulerState(SCHEDULER_JOB);
      state.scheduledStoryId = saved.story_id;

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

// ---- Gemini voice worker ----------------------------------------------------

type VoiceJob = { label: string; run: () => Promise<void> };

async function voiceJobs(): Promise<VoiceJob[]> {
  const done = new Map((await listNarrations()).map((row) => [row.story_id, row.script_hash]));
  const episodeOnes: VoiceJob[] = catalogStories()
    .filter((story) => done.get(story.id) !== story.episode1.hash)
    .map((story) => ({
      label: `${story.id} episode 1`,
      run: async () => {
        const rendered = await renderWithGemini(story.voices.gemini, story.episode1.beats);
        await saveNarration({
          story_id: story.id,
          script_hash: story.episode1.hash,
          voice: story.voices.gemini,
          audio: rendered.audio,
          duration_seconds: rendered.duration,
          subtitles: rendered.subtitles,
        });
      },
    }));

  const upgrades: VoiceJob[] = (await edgeEpisodesToUpgrade(200)).flatMap((row) => {
    const story = getCatalogStory(row.story_id);
    if (!story) {
      return [];
    }
    return [
      {
        label: `${row.story_id} episode ${row.episode_number}`,
        run: async () => {
          const rendered = await renderWithGemini(story.voices.gemini, row.beats as Beat[]);
          await updateEpisodeVoice(row.story_id, row.episode_number, {
            voice_engine: 'gemini',
            voice: story.voices.gemini,
            audio: rendered.audio,
            duration_seconds: rendered.duration,
            subtitles: rendered.subtitles,
          });
        },
      },
    ];
  });

  // Episodes listeners are actively waiting on come before re-voicing Episode 1.
  return [...upgrades, ...episodeOnes];
}

async function voiceTick(): Promise<void> {
  if (state.voiceRunning || (state.pausedUntil && state.pausedUntil > new Date())) {
    return;
  }
  state.voiceRunning = true;
  try {
    await withAdvisoryLock(GEMINI_VOICE_LOCK_ID, async () => {
      const jobs = await voiceJobs();
      let failuresInARow = 0;
      for (const [index, job] of jobs.entries()) {
        if (index > 0) {
          await sleep(TTS_SPACING_MS);
        }
        try {
          await job.run();
          failuresInARow = 0;
          console.log(`gemini voice worker: voiced ${job.label}`);
        } catch (error) {
          if (error instanceof DailyQuotaError) {
            state.pausedUntil = error.retryAt;
            console.log(`gemini voice worker: daily quota reached, resuming after ${state.pausedUntil.toISOString()}`);
            return;
          }
          state.lastError = errorText(error);
          console.error(`gemini voice worker: ${job.label} failed`, state.lastError);
          failuresInARow += 1;
          if (failuresInARow >= MAX_VOICE_FAILURES_IN_A_ROW) {
            console.error('gemini voice worker: too many failures in a row, retrying next interval');
            return;
          }
        }
      }
    });
  } catch (error) {
    state.lastError = errorText(error);
    console.error('gemini voice worker: tick failed', state.lastError);
  } finally {
    state.voiceRunning = false;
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
    gemini_voice_paused_until: state.pausedUntil?.toISOString() ?? null,
    gemini_text_paused_until: state.writerPausedUntil?.toISOString() ?? null,
    last_error: state.lastError,
  };
}

/** Starts both workers; expects the catalog to be loaded already. */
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
  setTimeout(() => void voiceTick(), 15_000).unref();
  setInterval(() => void voiceTick(), GEMINI_VOICE_INTERVAL_MS).unref();
}
