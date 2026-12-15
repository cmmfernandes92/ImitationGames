import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Voices for the screen (a test, 6 Dec; no ADR yet): text to speech with ElevenLabs, behind the Game Server so the
 * key never reaches the browser. Presentation only: nothing here touches the event log.
 *
 * A line comes as caption chunks (what the screen shows at once). They are said as one clip, and the answer says
 * when each chunk begins, from ElevenLabs' character timestamps, so the captions follow the voice.
 *
 * Every clip is kept in `dir`, named by a hash of everything that shapes its sound (voice, model, format, text): a
 * clip made once, live or on a rewatch, is never paid for again. Each run may spend up to a budget of new
 * characters; past it a line is refused and the screen shows it as text. Every request is appended to
 * `ledger.jsonl` (characters, milliseconds, cached or not, episode), so what voices cost can be read back.
 */
export interface VoiceRequest {
  readonly voice: string;
  readonly chunks: readonly string[];
  /** The episode the line belongs to, for the ledger. */
  readonly episodeId?: string;
}

export interface VoiceClip {
  /** Where the client fetches the mp3. */
  readonly url: string;
  /** Seconds of speech, to the end of the last character. */
  readonly seconds: number;
  /** Seconds into the clip at which each chunk begins. */
  readonly starts: readonly number[];
  readonly cached: boolean;
}

export interface Voices {
  readonly model: string;
  make(request: VoiceRequest): Promise<VoiceClip>;
  /** The file of a clip by its name (`<hash>.mp3`), or undefined if the name isn't one of ours. */
  file(name: string): string | undefined;
}

/** The request can't be voiced: over this run's budget, or not a valid request. The screen shows the line as text. */
export class VoiceRefusedError extends Error {}

/** ElevenLabs' fastest model (it recommends Flash over Turbo: similar results, lower latency). */
export const FLASH = "eleven_flash_v2_5";
const FORMAT = "mp3_44100_128";
const API = "https://api.elevenlabs.io/v1";
/** At most this many clips are made at once, well inside the API's concurrency limit. */
const AT_ONCE = 2;
const MAX_CHARACTERS = 3000;

interface Alignment {
  readonly characters: readonly string[];
  readonly character_start_times_seconds: readonly number[];
  readonly character_end_times_seconds: readonly number[];
}

export function createElevenLabsVoices(options: {
  readonly apiKey: string;
  readonly dir: string;
  /** New characters this run may spend. */
  readonly budget: number;
  readonly model?: string;
  readonly log?: (line: string) => void;
}): Voices {
  const { apiKey, dir, budget } = options;
  const model = options.model ?? FLASH;
  const log = options.log ?? (() => {});
  let spent = 0;
  const making = new Map<string, Promise<VoiceClip>>();
  let running = 0;
  const queue: (() => void)[] = [];
  const ready = mkdir(dir, { recursive: true });

  async function slot<T>(work: () => Promise<T>): Promise<T> {
    if (running >= AT_ONCE) await new Promise<void>((go) => queue.push(go));
    running += 1;
    try {
      return await work();
    } finally {
      running -= 1;
      queue.shift()?.();
    }
  }

  function clipOf(hash: string, chunks: readonly string[], alignment: Alignment, cached: boolean): VoiceClip {
    const starts: number[] = [];
    let offset = 0;
    for (const chunk of chunks) {
      starts.push(alignment.character_start_times_seconds[Math.min(offset, alignment.character_start_times_seconds.length - 1)] ?? 0);
      offset += chunk.length + 1; // the chunks are joined with one space
    }
    const ends = alignment.character_end_times_seconds;
    return { url: `/voices/${hash}.mp3`, seconds: ends[ends.length - 1] ?? 0, starts, cached };
  }

  async function ledger(entry: Record<string, unknown>): Promise<void> {
    await appendFile(join(dir, "ledger.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), model, ...entry })}\n`);
  }

  async function generate(hash: string, voice: string, text: string): Promise<{ alignment: Alignment; ms: number }> {
    const started = Date.now();
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(`${API}/text-to-speech/${voice}/with-timestamps?output_format=${FORMAT}`, {
        method: "POST",
        headers: { "xi-api-key": apiKey, "content-type": "application/json" },
        body: JSON.stringify({ text, model_id: model }),
      });
      if (response.ok) {
        const body = (await response.json()) as { audio_base64: string; alignment: Alignment };
        const ms = Date.now() - started;
        await writeFile(join(dir, `${hash}.mp3`), Buffer.from(body.audio_base64, "base64"));
        await writeFile(join(dir, `${hash}.json`), JSON.stringify({ voice, model, format: FORMAT, text, ms, alignment: body.alignment }));
        return { alignment: body.alignment, ms };
      }
      const detail = (await response.text()).slice(0, 200);
      if ((response.status === 429 || response.status >= 500) && attempt < 3) {
        await new Promise((wait) => setTimeout(wait, 1000 * attempt));
        continue;
      }
      throw new Error(`ElevenLabs: HTTP ${response.status} ${detail}`);
    }
  }

  async function make(request: VoiceRequest): Promise<VoiceClip> {
    const chunks = request.chunks.map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean);
    const text = chunks.join(" ");
    if (!/^[A-Za-z0-9]{8,40}$/.test(request.voice)) throw new VoiceRefusedError("not a voice id");
    if (!text || text.length > MAX_CHARACTERS) throw new VoiceRefusedError(`a line is 1 to ${MAX_CHARACTERS} characters`);
    const hash = createHash("sha256").update(JSON.stringify({ voice: request.voice, model, format: FORMAT, text })).digest("hex").slice(0, 16);
    await ready;

    try {
      const kept = JSON.parse(await readFile(join(dir, `${hash}.json`), "utf8")) as { alignment: Alignment };
      await stat(join(dir, `${hash}.mp3`));
      void ledger({ hash, voice: request.voice, characters: text.length, cached: true, episodeId: request.episodeId ?? null });
      return clipOf(hash, chunks, kept.alignment, true);
    } catch {
      // not made yet
    }

    const known = making.get(hash);
    if (known) return known;
    if (spent + text.length > budget) {
      log(`voices: over this run's budget (${spent} of ${budget} characters spent), "${text.slice(0, 40)}…" stays text`);
      throw new VoiceRefusedError("over this run's voice budget");
    }
    spent += text.length; // reserved now, so lines made at once can't pass the budget together
    const promise = slot(async () => {
      try {
        const { alignment, ms } = await generate(hash, request.voice, text);
        log(`voices: ${text.length} characters in ${ms} ms (${spent} of ${budget} spent this run)`);
        void ledger({ hash, voice: request.voice, characters: text.length, ms, cached: false, episodeId: request.episodeId ?? null });
        return clipOf(hash, chunks, alignment, false);
      } catch (error) {
        spent -= text.length;
        throw error;
      } finally {
        making.delete(hash);
      }
    });
    making.set(hash, promise);
    return promise;
  }

  return {
    model,
    make,
    file(name) {
      return /^[a-f0-9]{16}\.mp3$/.test(name) ? join(dir, name) : undefined;
    },
  };
}
