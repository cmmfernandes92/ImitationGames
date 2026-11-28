import * as THREE from "three";
import { Builder } from "../../../../stage/kit/builder.ts";
import { range } from "../../../../stage/kit/rng.ts";
import { local } from "../village/houses.ts";
import type { VillageMaterials } from "../village/plaza.ts";

/* ------------------------------------------------------------------ *
 * The wolves' circle in the dead wood: a round floor of worn flags with
 * a kerb of hewn blocks, the village's altars standing on it, and one
 * soft light that finds whoever speaks.
 * ------------------------------------------------------------------ */

export const CIRCLE = {
  floor: 0.12, // top of the flags (the land is at 0)
  radius: 8.8, // paved floor
  kerb: 0.8, // width of the kerb ring outside it
  seats: 5.2, // radius of the altar ring
};

/** The floor: a round centre stone, flags in courses round it, a kerb stepping down into the earth. */
export function buildCircleFloor(M: VillageMaterials, seed = 31): THREE.Group {
  const b = new Builder(seed), r = b.r;
  const k = local(b, new THREE.Matrix4(), { smoke: [], lanterns: [], doors: [], lamps: [] });
  const { floor, radius, kerb } = CIRCLE;
  k.geo(M.grout, new THREE.CircleGeometry(radius + 0.1, 96).rotateX(-Math.PI / 2).translate(0, floor - 0.08, 0), [1, 1, 1]);
  // the centre stone
  const c0 = 1.25;
  k.geo(M.hewn, new THREE.CylinderGeometry(c0 - 0.04, c0, 0.3, 40).translate(0, floor - 0.15, 0), [0.9, 0.9, 0.9]);
  // courses of flags; each a true trapezoid, each a hair askew
  const courses = Math.round((radius - c0) / 1.05), depth = (radius - c0) / courses;
  for (let c = 0; c < courses; c++) {
    const rc = c0 + (c + 0.5) * depth;
    const n = Math.max(6, Math.round((2 * Math.PI * rc) / range(r, 1.3, 1.8)));
    const off = r() * Math.PI;
    const r0 = rc - depth / 2 + 0.03, r1 = rc + depth / 2 - 0.03, s = Math.sin(Math.PI / n);
    const outline = ([[-r0 * s + 0.03, r0], [r0 * s - 0.03, r0], [r1 * s - 0.03, r1], [-r1 * s + 0.03, r1]] as const).map(([x, y]) => new THREE.Vector2(x, y));
    const slab = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 0.16, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2, t = range(r, 0.7, 1.05);
      // shape x → along the course, shape y → out from the centre, extrusion → down from the top
      const m = new THREE.Matrix4().set(Math.cos(a), Math.sin(a), 0, 0, 0, 0, -1, floor - 0.02 + range(r, -0.015, 0.015), -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 0, 1);
      k.geo(M.pave, slab.clone().applyMatrix4(m), [t, t, t]);
    }
    slab.dispose();
  }
  // the kerb: long hewn blocks, a little proud of the floor, their outer faces sunk into the earth
  const rin = radius + 0.05, n = Math.round((2 * Math.PI * (rin + kerb / 2)) / range(r, 1.8, 2.3)), off = r() * Math.PI;
  for (let j = 0; j < n; j++) {
    const a = off + (j / n) * Math.PI * 2, rc = rin + kerb / 2, top = floor + 0.08 + range(r, -0.02, 0.02);
    k.box(M.hewn, [(2 * Math.PI * rc) / n - 0.05, top + 0.4, kerb], [Math.sin(a) * rc, (top - 0.4) / 2, Math.cos(a) * rc], { ry: a, round: 0.05 });
  }
  return b.build("circle-floor");
}

/**
 * The light on whoever speaks: a soft spot from high on the circle's side, cool white against the red
 * moon so the stone shows its own colour. Two spots crossfade, so a new speaker's light rises as the
 * last one's falls. focus(point) lights a point; clear() lets the light go out.
 */
export function makeSpeakerLight(scene: THREE.Scene, { color = 0xe9ecff, intensity = 60, time = 0.9 }: { color?: THREE.ColorRepresentation; intensity?: number; time?: number } = {}) {
  const make = () => {
    const s = new THREE.SpotLight(color, 0, 9, 0.3, 1, 2);
    s.castShadow = false;
    scene.add(s, s.target);
    return { s, to: 0 };
  };
  const spots = [make(), make()] as const;
  let live: 0 | 1 = 0;
  return {
    /** Lights `point` (world) from `from` (world). */
    focus(point: THREE.Vector3, from: THREE.Vector3): void {
      spots[live].to = 0;
      live = live === 0 ? 1 : 0;
      const spot = spots[live];
      spot.s.position.copy(from);
      spot.s.target.position.copy(point);
      spot.to = intensity;
    },
    clear(): void {
      for (const p of spots) p.to = 0;
    },
    update(dt: number): void {
      const k = 1 - Math.exp(-dt * (4.6 / time)); // ~99% of the way in `time` seconds
      for (const p of spots) p.s.intensity += (p.to - p.s.intensity) * k;
    },
  };
}
