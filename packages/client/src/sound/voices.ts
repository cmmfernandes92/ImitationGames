import type { Line, LineKind } from "../director/beat.ts";
import type { Caption, DirectorVoice } from "../director/interfaces.ts";
import { captionChunks, speakable } from "./captions.ts";

/**
 * The voices (a test, 6 Dec; no ADR yet): each voiced line's clip, asked of the Game Server (which holds the key and
 * keeps every clip), decoded ahead and played when the Director says. A line whose clip can't be had stays text.
 */

/** Who says a line: a voice id, or none (the line stays text). */
export type VoiceCast = (line: Line) => string | undefined;

export interface Voices extends DirectorVoice {
  /** On when the server has voices for this run (and the viewer hasn't turned them off). Off: every line is text. */
  enabled: boolean;
  /** Who says what in this episode, and the episode's id for the server's ledger. Forgets the last episode's clips. */
  cast(cast: VoiceCast, episodeId: string): void;
  /** Call from a user gesture: lets the browser play the clips. */
  unlock(): void;
}

/** Lines a voice says. A host's lines and cards stay text. */
const VOICED: ReadonlySet<LineKind> = new Set<LineKind>(["said", "aside", "narration"]);
/** Clips asked for at once. */
const AT_ONCE = 2;
/** Speech is brought to about this level (RMS of its voiced samples, about −20 dBFS); a limiter catches the peaks. */
const TARGET_RMS = 0.1;

type Clip = { readonly buffer: AudioBuffer; readonly gain: number; readonly seconds: number; readonly captions: readonly Caption[] };
type Entry = { readonly state: "waiting" } | { readonly state: "none" } | ({ readonly state: "ready" } & Clip);

export function createVoices(): Voices {
  let cast: VoiceCast = () => undefined;
  let episodeId = "";
  let ctx: AudioContext | null = null;
  let out: AudioNode | null = null;
  let unlocked = false;
  /** Clips by voice and text. A clip is dropped once played: decoded speech is large, and a replay is free to fetch again. */
  let entries = new Map<string, Entry>();
  let generation = 0;
  let running = 0;
  const queue: (() => void)[] = [];
  let playing: { readonly source: AudioBufferSourceNode; readonly startedAt: number } | null = null;

  function audio(): AudioContext {
    if (!ctx) {
      ctx = new AudioContext();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.1;
      limiter.connect(ctx.destination);
      out = limiter;
    }
    return ctx;
  }

  const keyOf = (voice: string, line: Line) => `${voice}\n${line.text}`;

  async function make(key: string, voice: string, line: Line): Promise<void> {
    const mine = generation;
    const pieces = captionChunks(line.text)
      .map((text) => ({ text, said: speakable(text) }))
      .filter((p) => p.said);
    if (!pieces.length) return void entries.set(key, { state: "none" });
    if (running >= AT_ONCE) await new Promise<void>((go) => queue.push(go));
    running += 1;
    try {
      const response = await fetch("/api/voices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ voice, chunks: pieces.map((p) => p.said), episodeId }),
      });
      if (!response.ok) throw new Error(`${response.status} ${((await response.json().catch(() => ({}))) as { error?: string }).error ?? ""}`);
      const clip = (await response.json()) as { url: string; seconds: number; starts: number[] };
      const buffer = await audio().decodeAudioData(await (await fetch(clip.url)).arrayBuffer());
      if (mine !== generation) return;
      const seconds = clip.seconds > 0 ? Math.min(clip.seconds, buffer.duration) : buffer.duration;
      entries.set(key, { state: "ready", buffer, gain: levelling(buffer), seconds, captions: pieces.map((p, i) => ({ at: clip.starts[i] ?? 0, text: p.text })) });
    } catch (error) {
      console.info(`voice: "${line.text.slice(0, 40)}…" stays text:`, error instanceof Error ? error.message : error);
      if (mine === generation) entries.set(key, { state: "none" });
    } finally {
      running -= 1;
      queue.shift()?.();
    }
  }

  const voices: Voices = {
    enabled: false,
    cast(next, id) {
      cast = next;
      episodeId = id;
      entries = new Map();
      generation += 1;
      voices.stop();
    },
    unlock() {
      unlocked = true;
      void audio().resume();
    },
    voices(line) {
      return voices.enabled && VOICED.has(line.kind) && cast(line) !== undefined;
    },
    prepare(line) {
      const voice = cast(line);
      if (!voices.voices(line) || !voice) return;
      const key = keyOf(voice, line);
      if (entries.has(key)) return;
      entries.set(key, { state: "waiting" });
      void make(key, voice, line);
    },
    status(line) {
      const voice = cast(line);
      // nothing can be heard before the viewer's first click
      if (!voices.voices(line) || !voice || !unlocked) return "none";
      const key = keyOf(voice, line);
      if (!entries.has(key)) voices.prepare(line);
      return entries.get(key)?.state ?? "none";
    },
    play(line) {
      const voice = cast(line);
      const key = voice ? keyOf(voice, line) : "";
      const entry = entries.get(key);
      if (!entry || entry.state !== "ready") return { seconds: 0, captions: [] };
      entries.delete(key);
      voices.stop();
      const audioCtx = audio();
      const source = audioCtx.createBufferSource();
      source.buffer = entry.buffer;
      const gain = audioCtx.createGain();
      gain.gain.value = entry.gain;
      source.connect(gain).connect(out!);
      source.start();
      playing = { source, startedAt: audioCtx.currentTime };
      source.onended = () => {
        if (playing?.source === source) playing = null;
      };
      return { seconds: entry.seconds, captions: entry.captions };
    },
    position() {
      return playing && ctx ? ctx.currentTime - playing.startedAt : undefined;
    },
    stop() {
      playing?.source.stop();
      playing = null;
    },
  };
  return voices;
}

/** The gain that brings a clip's speech to the target level, from the RMS of its voiced samples (silence left out). */
function levelling(buffer: AudioBuffer): number {
  const samples = buffer.getChannelData(0);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < samples.length; i += 4) {
    const v = samples[i]!;
    if (Math.abs(v) < 0.003) continue;
    sum += v * v;
    count += 1;
  }
  if (!count) return 1;
  return Math.min(4, Math.max(0.3, TARGET_RMS / Math.sqrt(sum / count)));
}
