import { DailyQuotaError, retryDelayMs } from './voices.js';

/** Structured-JSON calls to Gemini text models, falling back to the lite model when the main one is busy. */

const MODELS = [process.env.GEMINI_TEXT_MODEL ?? 'gemini-flash-latest', 'gemini-flash-lite-latest'];
/** A 429 asking to wait longer than this is a daily quota, not a per-minute limit. */
const DAILY_QUOTA_THRESHOLD_MS = 10 * 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function generateJson<T>(
  prompt: string,
  responseSchema: unknown,
  validate: (raw: unknown) => T,
): Promise<T> {
  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema, temperature: 1 },
  });
  const exhausted = new Map<string, Date>();
  let lastError: unknown;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const available = MODELS.filter((model) => !exhausted.has(model));
    if (available.length === 0) {
      const retryAt = [...exhausted.values()].reduce((a, b) => (a < b ? a : b));
      throw new DailyQuotaError(retryAt);
    }
    const model = available[attempt % available.length]!;
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
          body,
        },
      );
      if (!response.ok) {
        const message = await response.text();
        const delay = retryDelayMs(message);
        if (response.status === 429 && (/per.?day/i.test(message) || (delay ?? 0) > DAILY_QUOTA_THRESHOLD_MS)) {
          exhausted.set(model, new Date(Date.now() + Math.max(delay ?? 0, 60 * 60_000)));
          continue;
        }
        throw new Error(`Gemini ${model} ${response.status}: ${message.slice(0, 200)}`);
      }
      const json = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = (json.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('');
      return validate(JSON.parse(text));
    } catch (error) {
      lastError = error;
      await sleep(5_000 * (attempt + 1));
    }
  }
  if (exhausted.size === MODELS.length) {
    throw new DailyQuotaError([...exhausted.values()].reduce((a, b) => (a < b ? a : b)));
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
