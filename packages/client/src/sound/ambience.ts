import type { Ambience } from "../stage/place.ts";

/* ------------------------------------------------------------------ *
 * Ambience: the loop a place plays while it is shown.
 *
 * A file is `loop` seconds of music plus a tail. A new copy starts from
 * 0 every `loop` seconds and the previous copy keeps playing, so its
 * tail rings out under the next repeat instead of being cut (which is
 * why this never uses a source's own `loop`).
 *
 * One place's ambience fades out as the next one's fades in. Browsers
 * start audio only after a user gesture: nothing sounds until unlock()
 * is called from one (the start button).
 * ------------------------------------------------------------------ */

export interface Sound {
  /** The ambience that should be heard now, or none. Asking for the one already playing does nothing. */
  play(ambience: Ambience | undefined): void;
  /** Call from a user gesture: lets the browser start the sound. */
  unlock(): void;
  /** Dips the ambience under a voice (true), or brings it back (false). Calling it with the same value does nothing. */
  duck(on: boolean): void;
  dispose(): void;
}

/** Seconds of repeats kept scheduled ahead of the audio clock. */
const AHEAD = 2.0;
/** Seconds one ambience takes to give way to the next. */
const FADE = 1.6;
const VOLUME = 0.8;
/**
 * How far the ambience dips while a voice speaks (about −9 dB), and how fast it goes down and comes back. Voices are
 * levelled to about −20 dBFS, and the loudest loops sit near that, so without the dip they would bury the speech.
 */
const DUCK = 0.35;
const DUCK_DOWN = 0.25;
const DUCK_UP = 0.8;

interface Voice {
  readonly ambience: Ambience;
  readonly gain: GainNode;
  buffer: AudioBuffer | null;
  /** Audio-clock time of the next repeat; 0: not started. */
  next: number;
  readonly live: Set<AudioBufferSourceNode>;
  /** Set while it fades out: when it may be silenced for good. */
  stopAt: number | null;
}

export function createSound(): Sound {
  let ctx: AudioContext | null = null;
  let wanted: Ambience | undefined;
  let current: Voice | undefined;
  const voices = new Map<string, Voice>();
  let ducked = false;
  const level = (voice: Voice) => (voice.ambience.volume ?? VOLUME) * (ducked ? DUCK : 1);

  function voiceFor(audio: AudioContext, ambience: Ambience): Voice {
    const known = voices.get(ambience.url);
    if (known) return known;
    const gain = audio.createGain();
    gain.gain.value = 0;
    gain.connect(audio.destination);
    const voice: Voice = { ambience, gain, buffer: null, next: 0, live: new Set(), stopAt: null };
    voices.set(ambience.url, voice);
    fetch(ambience.url)
      .then((response) => response.arrayBuffer())
      .then((bytes) => audio.decodeAudioData(bytes))
      .then((buffer) => {
        voice.buffer = buffer;
      })
      .catch((error: unknown) => console.warn("ambience:", ambience.url, error));
    return voice;
  }

  function fade(audio: AudioContext, voice: Voice, to: number, seconds = FADE): void {
    const t = audio.currentTime;
    voice.gain.gain.cancelScheduledValues(t);
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, t);
    voice.gain.gain.linearRampToValueAtTime(to, t + seconds);
  }

  /** Makes what is heard match what is wanted. */
  function turn(): void {
    if (!ctx || wanted?.url === current?.ambience.url) return;
    if (current) {
      fade(ctx, current, 0);
      current.stopAt = ctx.currentTime + FADE;
    }
    current = wanted ? voiceFor(ctx, wanted) : undefined;
    if (current) {
      current.stopAt = null;
      fade(ctx, current, level(current));
    }
  }

  function tick(): void {
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    for (const voice of voices.values()) {
      if (voice.stopAt !== null) {
        if (now < voice.stopAt) continue;
        // faded out: silence it, and start from the top if it is ever wanted again
        for (const source of voice.live) source.stop();
        voice.live.clear();
        voice.next = 0;
        voice.stopAt = null;
        continue;
      }
      if (voice !== current || !voice.buffer) continue;
      if (voice.next === 0) voice.next = now + 0.05;
      while (voice.next < now + AHEAD) {
        const source = ctx.createBufferSource();
        source.buffer = voice.buffer;
        source.connect(voice.gain);
        source.start(voice.next);
        voice.live.add(source);
        source.onended = () => voice.live.delete(source);
        voice.next += voice.ambience.loop;
      }
    }
  }
  const timer = setInterval(tick, 250);

  return {
    play(ambience) {
      wanted = ambience;
      turn();
    },
    unlock() {
      ctx ??= new AudioContext();
      void ctx.resume();
      turn();
    },
    duck(on) {
      if (on === ducked) return;
      ducked = on;
      if (ctx && current && current.stopAt === null) fade(ctx, current, level(current), on ? DUCK_DOWN : DUCK_UP);
    },
    dispose() {
      clearInterval(timer);
      void ctx?.close();
      voices.clear();
    },
  };
}
