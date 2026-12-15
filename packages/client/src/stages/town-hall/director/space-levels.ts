import { SPACE_STATES, type SpaceMix, type SpaceState } from './space-state.ts';

/** What a mix means for the picture, at one moment of scene time. */
export interface SpaceLevels {
  /** How far each state is computed into existence: 0 absent, 1 material. */
  presence: Record<SpaceState, number>;
  /** 0..1: how hard the space is glitching. Comes in bursts. */
  glitch: number;
  /** 0..1: how much of the space is between states. Smooth. */
  flux: number;
}

const smoothstep = (lo: number, hi: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** A repeatable random number in 0..1 for an integer tick. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * The transition between two states, as a pure function of the mix and scene
 * time. The state being left un-computes while the next is already arriving,
 * so mid-way both stand half-made in the same place (partial overlap). The
 * progress stutters and the glitch comes in bursts, on fixed ticks of scene
 * time, so a given time always gives the same frame.
 *
 * `ghost` is how much of the next state already shows through at rest.
 */
export function spaceLevels(mix: SpaceMix, time: number, ghost: number): SpaceLevels {
  const flux = Math.sin(Math.PI * mix.progress);
  // A transition does not glide: it catches, slips back and jumps ahead.
  const stutter = (hash(Math.floor(time * 6)) - 0.5) * 0.16 * flux;
  const f = Math.min(1, Math.max(0, mix.progress + stutter));
  const burst = hash(Math.floor(time * 4) + 91) > 0.45 ? 1 : 0.3;

  const presence = Object.fromEntries(SPACE_STATES.map((state) => [state, 0])) as Record<SpaceState, number>;
  presence[mix.to] = Math.max(smoothstep(0.12, 0.84, f), ghost * (1 - mix.progress));
  // Written second: when a mix names one state twice, it is simply there.
  presence[mix.from] = mix.from === mix.to ? 1 : 1 - smoothstep(0.16, 0.88, f);

  return { presence, glitch: Math.pow(flux, 1.4) * burst, flux };
}
