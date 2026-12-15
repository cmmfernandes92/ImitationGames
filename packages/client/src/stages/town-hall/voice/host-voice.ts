// From the prototype gathering's agent/agent-director.ts and agent/agent.ts, only as far as the wave needs:
// the wave of light that runs out through the space when the host speaks. The being, its stones and the
// host's silence stay behind.

/** The host's voice at one moment, as the space shows it. */
export interface VoiceFrame {
  /** Seconds since the host began to speak. */
  voiceAge: number;
  /** How strongly the host spoke: 0 if the host has not. */
  voice: number;
}

/**
 * When the host last spoke, and how much. Calls are anchored in scene time, and `frame(time)` is a pure
 * read, like the space's director: the same calls at the same times give the same picture.
 */
export class HostVoice {
  private now = 0;
  private voice: { time: number; words: number } | null = null;

  /** The host says something of this many words. */
  spoke(words = 1): void {
    this.voice = { time: this.now, words: Math.max(1, words) };
  }

  /** Tells the voice what time it is, so the next line is anchored there (after a jump in scene time). */
  seek(time: number): void {
    this.now = time;
  }

  frame(time: number): VoiceFrame {
    this.now = time;
    return {
      voiceAge: this.voice ? Math.max(0, time - this.voice.time) : 0,
      voice: this.voice && time >= this.voice.time ? Math.min(1, 0.45 + 0.11 * this.voice.words) : 0,
    };
  }
}
