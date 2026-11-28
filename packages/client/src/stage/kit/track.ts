import * as THREE from "three";

/* ------------------------------------------------------------------ *
 * A camera move as keyframes in time. Hermite through the keys with
 * tangents from the neighbours (zero at the ends), so key spacing in
 * time sets the speed and the ends ease.
 * ------------------------------------------------------------------ */

export interface TrackKey {
  /** Seconds from the start of the move. */
  readonly t: number;
  readonly pos: THREE.Vector3;
  readonly look: THREE.Vector3;
  readonly fov: number;
}

export interface Track {
  /** When the move ends, in seconds. */
  readonly end: number;
  /** Where the camera is at `t`: writes its position and what it looks at, and returns its field of view. */
  sample(t: number, outPos: THREE.Vector3, outLook: THREE.Vector3): number;
}

const herm = (a: number, b: number, ma: number, mb: number, s: number, dt: number): number => {
  const s2 = s * s, s3 = s2 * s;
  return a * (2 * s3 - 3 * s2 + 1) + ma * dt * (s3 - 2 * s2 + s) + b * (-2 * s3 + 3 * s2) + mb * dt * (s3 - s2);
};

export function makeTrack(keys: readonly TrackKey[]): Track {
  const first = keys[0], last = keys[keys.length - 1];
  if (!first || !last || keys.length < 2) throw new Error("a track needs at least two keys");
  const key = (i: number) => keys[Math.min(Math.max(i, 0), keys.length - 1)] as TrackKey;
  const tangents = keys.map((_, i) => {
    if (i === 0 || i === keys.length - 1) return { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 0 };
    const a = key(i - 1), b = key(i + 1), span = b.t - a.t;
    return { pos: b.pos.clone().sub(a.pos).divideScalar(span), look: b.look.clone().sub(a.look).divideScalar(span), fov: (b.fov - a.fov) / span };
  });
  return {
    end: last.t,
    sample(time, outPos, outLook) {
      const t = THREE.MathUtils.clamp(time, first.t, last.t);
      let i = 0;
      while (i < keys.length - 2 && t > key(i + 1).t) i++;
      const a = key(i), b = key(i + 1), dt = b.t - a.t, s = (t - a.t) / dt;
      const ta = tangents[i] as (typeof tangents)[number], tb = tangents[i + 1] as (typeof tangents)[number];
      for (const c of ["x", "y", "z"] as const) {
        outPos[c] = herm(a.pos[c], b.pos[c], ta.pos[c], tb.pos[c], s, dt);
        outLook[c] = herm(a.look[c], b.look[c], ta.look[c], tb.look[c], s, dt);
      }
      return herm(a.fov, b.fov, ta.fov, tb.fov, s, dt);
    },
  };
}
