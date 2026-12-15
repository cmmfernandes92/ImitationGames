import * as THREE from "three";
import type { Round, Subject, World } from "../../../../stage/kit/cinematographer/world.ts";
import { centreOf } from "../../board/geometry.ts";
import type { ArenaField } from "./field/types.ts";
import type { ArenaTributes } from "./tributes.ts";
import { HORN_OFF, HORN_OVER, makeHornGuard } from "./world-horn.ts";
import { makeSceneryPlan } from "./world-plan.ts";

/**
 * The arena as the cinematographer (`World`) and the arena's named framings see it: subjects, landmarks,
 * camera clearance guards (ground, dome, horn, fog, scenery, pods, orbs), and sight-line occlusion.
 */

/** Spec resolved by `ArenaWorld.subject`: a seat id, `{ seat }`, or `{ hex }`. */
export type SubjectSpec = string | { readonly seat: string } | { readonly hex: string } | null | undefined;

/** Arena-specific `World` implementation with extra helpers shared by the arena's named framings. */
export interface ArenaWorld extends World {
  subject(spec: SubjectSpec): Subject | null;
  warm(): void;
  settle(p: THREE.Vector3): THREE.Vector3;
  roof(x: number, z: number): number;
  readonly planned: number;
  clear(p: THREE.Vector3, margin?: number): THREE.Vector3;
  inHorn(x: number, z: number, margin?: number): boolean;
  hornBetween(a: THREE.Vector3, b: THREE.Vector3): boolean;
  sunSide(dir: THREE.Vector3): THREE.Vector3;
  hidden(p: THREE.Vector3, target: THREE.Vector3): boolean;
  crowded(p: THREE.Vector3, but?: readonly string[]): boolean;
}

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** No camera nearer the fog's glass than this sideways, nor less than this over its top (metres). */
const FOG_OFF = 0.8;
const FOG_OVER = 0.5;
/** No camera nearer a pod or an orb than this when settling an older framing (metres). */
const POD_OFF = 0.7;
const ORB_OFF = 1.0;

/** Builds the arena `World` adapter for the cinematographer and named arena shots. */
export function makeArenaWorld({
  field,
  tributes,
  eye,
  lying = () => [],
}: {
  readonly field: ArenaField;
  readonly tributes: ArenaTributes;
  readonly eye: THREE.Vector3;
  readonly lying?: () => readonly THREE.Vector3[];
}): ArenaWorld {
  const S = field.layout.hex.size;
  const R = field.layout.orb.radius;
  const sun = field.skyDir;
  const dome = (field.layout.screen?.radius ?? S * 6.6) - 2;

  const horn = makeHornGuard(field);
  const scenery = makeSceneryPlan(field, dome);
  const fog = field.closure;

  const sunSide = (dir: THREE.Vector3): THREE.Vector3 => {
    const n = V(-dir.z, 0, dir.x);
    return n.dot(sun) >= 0 ? n : n.negate();
  };

  const crowded = (p: THREE.Vector3, but: readonly string[] = []): boolean =>
    tributes.all().some((id) => !but.includes(id) && Math.hypot(tributes.ground(id).x - p.x, tributes.ground(id).z - p.z) < 1.6);

  const fogOver = (x: number, z: number): number => fog.fogTop(x, z, FOG_OFF);

  function fogBetween(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const L = Math.hypot(dx, dy, dz);
    const home = field.hexAt(b.x, b.z);
    for (let d = 0.5; d < L - 0.5; d += 0.9) {
      const k = d / L;
      const x = a.x + dx * k;
      const z = a.z + dz * k;
      if (a.y + dy * k < fog.fogTop(x, z) && field.hexAt(x, z) !== home) return true;
    }
    return false;
  }

  let things: THREE.Vector3[] = [];
  let thingsAt = -1;
  function lyingNow(): readonly THREE.Vector3[] {
    const now = performance.now();
    if (now - thingsAt < 60) return things;
    thingsAt = now;
    things = [];
    const up = field.layout.pods.size * 0.6;
    for (const h of field.hexes) for (const e of field.pods.entries(h.key)) things.push(V(e.home.x, e.home.y + up, e.home.z));
    for (const q of lying()) things.push(V(q.x, q.y + up, q.z));
    return things;
  }

  const _f = V();
  const _q = new THREE.Quaternion();
  function seat(id: string): Subject | null {
    if (!tributes.has(id)) return null;
    const t = tributes.seat(id)!;
    const at = tributes.middle(id).clone();
    let facing: THREE.Vector3 | null = null;
    if (t.gaze !== eye) {
      if (t.gaze) {
        facing = V(t.gaze.x - at.x, 0, t.gaze.z - at.z);
      } else {
        _f.set(0, 0, 1).applyQuaternion(t.orb.hover.getWorldQuaternion(_q));
        facing = V(_f.x, 0, _f.z);
      }
      facing = facing.lengthSq() > 1e-6 ? facing.normalize() : null;
    }
    const rest = V(-at.x, 0, -at.z);
    return {
      id,
      at,
      radius: R,
      ground: tributes.ground(id).y,
      facing,
      rest: !facing && rest.lengthSq() > 0.1 ? rest.normalize() : null,
    };
  }

  function subject(spec: SubjectSpec): Subject | null {
    if (spec == null) return null;
    if (typeof spec === "string") return seat(spec);
    if ("seat" in spec && spec.seat) return seat(spec.seat);
    if ("hex" in spec && spec.hex) {
      const [x, z] = centreOf(spec.hex, S);
      const g = field.heightAt(x, z);
      return { id: `hex:${spec.hex}`, at: V(x, g + 0.6, z), radius: 1.2, ground: g, facing: null, spot: true };
    }
    return null;
  }

  function allowed(p: THREE.Vector3): string | null {
    if (p.y < field.heightAt(p.x, p.z) + 0.3) return "ground";
    if (Math.hypot(p.x, p.z) > dome) return "dome";
    if (p.y < horn.hornTop + HORN_OVER && horn.inHorn(p.x, p.z, HORN_OFF)) return "horn";
    if (p.y < fogOver(p.x, p.z) + FOG_OVER) return "fog";
    if (scenery.inScenery(p)) return "scenery";
    for (const q of lyingNow()) {
      if (Math.abs(q.x - p.x) < POD_OFF && Math.abs(q.z - p.z) < POD_OFF && q.distanceTo(p) < POD_OFF) return "pod";
    }
    return null;
  }

  function settle(p: THREE.Vector3): THREE.Vector3 {
    for (let i = 0; i < 6; i++) {
      const why = allowed(p);
      if (why === "ground") {
        p.y = field.heightAt(p.x, p.z) + 0.4;
      } else if (why === "dome") {
        const k = (dome - 0.5) / Math.hypot(p.x, p.z);
        p.x *= k;
        p.z *= k;
      } else if (why === "horn") {
        horn.clear(p, HORN_OFF + 0.1);
      } else if (why === "fog") {
        p.y = fogOver(p.x, p.z) + FOG_OVER + 0.15;
      } else if (why === "scenery") {
        p.y = Math.max(p.y, scenery.sceneryTop(p) + 0.4);
      } else if (why === "pod") {
        for (const q of lyingNow()) {
          if (q.distanceTo(p) < POD_OFF) {
            const d = V(p.x - q.x, 0, p.z - q.z);
            if (d.lengthSq() < 1e-4) d.set(1, 0, 0);
            p.addScaledVector(d.normalize(), POD_OFF + 0.1 - Math.hypot(p.x - q.x, p.z - q.z));
          }
        }
      } else {
        let moved = false;
        for (const id of tributes.all()) {
          const q = tributes.middle(id);
          const far = q.distanceTo(p);
          if (far >= ORB_OFF) continue;
          const d = V(p.x - q.x, 0, p.z - q.z);
          if (d.lengthSq() < 1e-4) d.set(1, 0, 0);
          p.addScaledVector(d.normalize(), ORB_OFF + 0.05 - far);
          moved = true;
        }
        if (!moved) break;
      }
    }
    return p;
  }

  return {
    subject,
    subjects: () => tributes.all().map(seat),
    landmark: (name) => (name === "horn" ? horn.mouth.clone() : null),
    ground: (x, z) => field.heightAt(x, z),
    sun,
    allowed,
    blocked(a, b, rough = false) {
      if (horn.hornIn(a, b) || fogBetween(a, b) || scenery.crosses(a, b) || scenery.under(a, b)) return true;
      if (rough) return false;
      return scenery.throughSectors(a, b, 0.45, true);
    },
    near: scenery.near,
    warm: scenery.warm,
    things: (): readonly Round[] => lyingNow().map((at) => ({ at, radius: field.layout.pods.size * 0.6 })),
    settle,
    roof: horn.roof,
    get planned() {
      return scenery.planned;
    },
    clear: horn.clear,
    inHorn: horn.inHorn,
    hornBetween: horn.hornBetween,
    sunSide,
    hidden: scenery.hidden,
    crowded,
  };
}
