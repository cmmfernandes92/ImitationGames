/**
 * The contestant's voice on the overlay page: plays one clip at a time and says how loud it is right
 * now, so the orb can speak with it. The page shows no words: the sound and the orb are all there is.
 *
 * The loudness comes from the clip itself (a WebAudio AnalyserNode on the element). Where the browser
 * won't play without a click (a plain Chrome tab; OBS's Browser Source has no such rule), or the clip
 * can't be read, the orb still speaks, from a made-up envelope as long as the clip.
 */

export interface Clip {
  /** The clip's address (absolute). Without one there is no sound, only the envelope. */
  readonly url?: string | undefined;
  /** How long the clip plays (s): the made-up envelope's length, and the limit on a clip that never ends. */
  readonly seconds?: number | undefined;
  /** Testing: no clip, but a made-up voice-like tone that can be heard (where the browser allows sound). */
  readonly tone?: boolean;
}

export interface Voice {
  /** Play a clip once. Whatever was playing stops. */
  say(clip: Clip): void;
  stop(): void;
  /** How loud the voice is right now, 0..1, smoothed for the eye. Call once a frame. */
  level(dt: number): number;
  /** A clip is playing (or being mimed). */
  readonly speaking: boolean;
  /** Where the loudness comes from: the clip itself, the made-up envelope, or nothing. */
  readonly source: "clip" | "envelope" | "none";
  /** Seconds into the line now speaking: the clip's own clock while it plays, else the page's. */
  readonly time: number;
}

/** A clip with no length given is mimed this long (s). */
const DEFAULT_SECONDS = 4;
/** A clip is given this long past its length (s) before it is taken for stuck. */
const OVERRUN = 4;
/** The level rises this fast and falls this fast (1/s): quick enough for syllables, slow enough not to flicker at 30 frames a second. */
const ATTACK = 24, RELEASE = 8;
/** Loudness is measured against the clip's own recent peaks; a peak is forgotten over this long (s), and never falls below the floor. */
const PEAK_MEMORY = 5, PEAK_FLOOR = 0.035;
/** Below this share of the peak it is breath or room noise: silence. */
const GATE = 0.07;

/** Smooth noise in 0..1 (three sines out of step). */
const drift = (t: number, phase: number): number =>
  0.5 + 0.25 * Math.sin(t * 2 * Math.PI + phase) + 0.15 * Math.sin(t * 2 * Math.PI * 2.37 + phase * 1.9) + 0.1 * Math.sin(t * 2 * Math.PI * 4.1 + phase * 0.7);
const smooth = (lo: number, hi: number, x: number): number => {
  const k = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return k * k * (3 - 2 * k);
};

/**
 * A plausible loudness for speech, 0..1, at `t` seconds into a clip `seconds` long: syllables at about
 * five a second, some stressed more than others, a breath between phrases, a soft start and end.
 */
export function speechEnvelope(t: number, seconds: number, seed: number): number {
  if (t <= 0 || t >= seconds) return 0;
  const beat = t * 4.7 + 0.45 * Math.sin(t * 1.9 + seed) + seed;
  const syllable = 0.5 - 0.5 * Math.cos(beat * 2 * Math.PI);
  const stress = 0.6 + 0.4 * drift(t * 0.83, seed * 3.1);
  const phrase = smooth(0.22, 0.34, drift(t * 0.31, seed * 1.3 + 1)); // now and then, a breath
  const edges = smooth(0, 0.07, t) * smooth(0, 0.14, seconds - t);
  return Math.min(1, (0.3 + 0.8 * syllable) * stress * phrase * edges); // a voice doesn't fall silent between syllables
}

export function makeVoice(): Voice {
  // Made at once, not at the first clip: a context takes a moment to say whether it may run.
  const context = new AudioContext({ latencyHint: "interactive" });
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048; // 46 ms at 44.1 kHz: at 30 frames a second no syllable falls between two readings
  analyser.smoothingTimeConstant = 0;
  analyser.connect(context.destination);
  const samples = new Float32Array(analyser.fftSize);
  // A plain tab lets sound start after the first click or key: later clips are then heard and measured.
  const wake = (): void => { if (context.state === "suspended") void context.resume(); };
  window.addEventListener("pointerdown", wake);
  window.addEventListener("keydown", wake);

  interface Playing {
    /** Seconds since the clip was asked for, by the page's clock. */
    time: number;
    readonly seconds: number;
    readonly seed: number;
    /** The loudness is read from the sound itself. */
    live: boolean;
    audio: HTMLAudioElement | null;
    node: AudioNode | null;
  }
  let playing: Playing | null = null;
  let level = 0, peak = PEAK_FLOOR * 2;
  const warned = new Set<string>();
  const warnOnce = (about: string, message: string): void => {
    if (warned.has(about)) return;
    warned.add(about);
    console.warn(`[orb] ${message}`);
  };

  function release(clip: Playing): void {
    if (clip.audio) {
      clip.audio.onended = clip.audio.onerror = null;
      clip.audio.pause();
      clip.audio.removeAttribute("src");
      clip.audio.load(); // lets go of the download
      clip.audio = null;
    }
    if (clip.node) {
      if (clip.node instanceof AudioBufferSourceNode) { clip.node.onended = null; clip.node.stop(); }
      clip.node.disconnect();
      clip.node = null;
    }
  }
  function stop(): void {
    if (playing) release(playing);
    playing = null;
  }
  /** The clip ended by itself. */
  const finish = (clip: Playing): void => { if (playing === clip) stop(); };
  /** No sound for this clip after all: the orb mimes the rest of it. */
  function mime(clip: Playing): void {
    if (playing !== clip) return;
    release(clip);
    clip.live = false;
  }

  function open(clip: Playing, url: string, cors: boolean): void {
    const audio = new Audio();
    audio.preload = "auto";
    const live = context.state === "running";
    const foreign = new URL(url, location.href).origin !== location.origin;
    // Another origin's sound reaches the analyser only if that server allows it (CORS); asked for only when needed.
    if (foreign && live && cors) audio.crossOrigin = "anonymous";
    clip.audio = audio;
    clip.live = live && (!foreign || cors);
    if (clip.live) {
      clip.node = context.createMediaElementSource(audio);
      clip.node.connect(analyser);
    }
    audio.onended = () => finish(clip);
    audio.onerror = () => {
      if (playing !== clip) return;
      if (audio.crossOrigin !== null) {
        // the other origin didn't allow it: play it plainly, and mime the loudness
        warnOnce("cors", `the audio at ${new URL(url, location.href).origin} isn't shared with this page (no CORS header): playing it without reading its loudness`);
        release(clip);
        open(clip, url, false);
      } else {
        warnOnce("load", `couldn't load ${url}: the orb mimes the line without sound`);
        mime(clip);
      }
    };
    audio.src = url;
    audio.play().catch((error: unknown) => {
      if (playing !== clip || clip.audio !== audio) return;
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        warnOnce("autoplay", "the browser won't play sound before a click on the page: the orb mimes the lines without sound until then (OBS's Browser Source has no such rule)");
        mime(clip);
      } // anything else arrives at onerror too
    });
  }

  /** A voice-like tone shaped by the made-up envelope: something to hear and to measure, with no clip at all. */
  function tone(clip: Playing): void {
    const rate = context.sampleRate, length = Math.ceil(clip.seconds * rate);
    const buffer = context.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const pitch = 128 + 22 * Math.sin(t * 2.3 + clip.seed) + 9 * Math.sin(t * 7.1);
      phase += (pitch / rate) * 2 * Math.PI;
      // a few harmonics, the ones near a vowel's first two formants a little louder
      let wave = 0;
      for (let k = 1; k <= 10; k++) {
        const f = pitch * k;
        const formant = Math.exp(-((f - 620) ** 2) / 90000) + 0.6 * Math.exp(-((f - 1150) ** 2) / 160000);
        wave += (Math.sin(phase * k) * (0.25 + formant)) / k;
      }
      data[i] = 0.3 * wave * speechEnvelope(t, clip.seconds, clip.seed);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(analyser);
    source.onended = () => finish(clip);
    source.start();
    clip.node = source;
    clip.live = true;
  }

  function say({ url, seconds, tone: audible }: Clip): void {
    stop();
    const clip: Playing = {
      time: 0,
      seconds: seconds !== undefined && Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_SECONDS,
      seed: Math.random() * 100,
      live: false, audio: null, node: null,
    };
    playing = clip;
    peak = PEAK_FLOOR * 2;
    if (url) open(clip, url, true);
    else if (audible && context.state === "running") tone(clip);
  }

  function loudness(clip: Playing): number {
    if (!clip.live) {
      // mimed: along the clip's own clock where there is one (it may still be loading), else the page's
      const audio = clip.audio;
      if (!audio) return speechEnvelope(clip.time, clip.seconds, clip.seed);
      const length = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : clip.seconds;
      return audio.paused ? 0 : speechEnvelope(audio.currentTime, length, clip.seed);
    }
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += (samples[i] as number) ** 2;
    return Math.sqrt(sum / samples.length);
  }

  return {
    say,
    stop,
    level(dt: number): number {
      let target = 0;
      const clip = playing;
      if (clip) {
        clip.time += dt;
        const raw = loudness(clip);
        if (clip.live) {
          // against the clip's own peaks, so a quiet voice and a loud one move the orb alike
          peak = Math.max(raw, PEAK_FLOOR, peak * Math.exp(-dt / PEAK_MEMORY));
          const share = raw / peak;
          target = share < GATE ? 0 : Math.pow(share, 0.8);
        } else target = raw;
        // a mimed line ends on the clock; a clip that never says it ended is let go a little after its time
        const sounding = clip.audio !== null || clip.node !== null;
        const length = clip.audio && Number.isFinite(clip.audio.duration) ? Math.max(clip.audio.duration, clip.seconds) : clip.seconds;
        if (clip.time >= (sounding ? length + OVERRUN : clip.seconds)) stop();
      }
      level += (target - level) * (1 - Math.exp(-(target > level ? ATTACK : RELEASE) * dt));
      return level;
    },
    get speaking() { return playing !== null; },
    get source() { return playing === null ? "none" : playing.live ? "clip" : "envelope"; },
    get time() {
      const clip = playing;
      if (!clip) return 0;
      const audio = clip.audio;
      return audio && !audio.paused && Number.isFinite(audio.currentTime) ? audio.currentTime : clip.time;
    },
  };
}
