import * as THREE from "three";
import { range, rng } from "../../../../../stage/kit/rng.ts";
import { makeTrackerJacker, type TrackerJacker } from "../../../props/tracker-jacker.ts";

/** Full-size arena tracker jacker muttation ring around one tribute: stir, strike with stings, and leave. */

export type MuttationState = "gone" | "stir" | "strike" | "leave";

export interface StingEvent {
  readonly from: THREE.Vector3;
  readonly at: THREE.Vector3;
}

export interface MuttationRingSpec {
  readonly ring: number;
  readonly high: number;
  readonly pace: number;
}

export interface MuttationStrikeSpec extends MuttationRingSpec {
  readonly every: number;
  readonly stings: number;
  readonly reach: number;
  readonly low: number;
  readonly time: number;
}

export interface MuttationsOptions {
  readonly count?: number;
  readonly size?: number;
  readonly seed?: number;
  readonly from?: MuttationRingSpec;
  readonly stir?: MuttationRingSpec;
  readonly strike?: MuttationStrikeSpec;
  readonly heart?: number;
  readonly flash?: THREE.ColorRepresentation;
  readonly onSting?: (sting: StingEvent) => void;
}

export interface Muttations {
  readonly group: THREE.Group;
  readonly wasps: readonly TrackerJacker[];
  readonly state: MuttationState;
  stir(): void;
  strike(): void;
  leave(): void;
  vanish(): void;
  update(dt: number, tribute: THREE.Vector3): void;
  dispose(): void;
}

/** Default flight parameters for an arena tracker jacker muttation ring. */
export const MUTTATIONS_DEFAULTS = {
  count: 5,
  size: 0.5,
  from: { ring: 4.6, high: 11, pace: 1.5 } as MuttationRingSpec,
  stir: { ring: 2.7, high: 1.9, pace: 0.5 } as MuttationRingSpec,
  strike: { ring: 1.05, high: 0.8, pace: 1.35, every: 0.95, stings: 4, reach: 0.5, low: 0.36, time: 0.75 } as MuttationStrikeSpec,
  heart: 0.3,
  flash: "#ffd9a0" as THREE.ColorRepresentation,
};

interface WaspState {
  readonly wasp: TrackerJacker;
  angle: number;
  readonly wide: number;
  readonly tall: number;
  readonly quick: number;
  readonly follows: number;
  bob: number;
  ring: number;
  high: number;
  pace: number;
  show: number;
  lunge: number;
}

/** Creates one arena tracker jacker swarm orbiting and striking a tribute position. */
export function makeMuttations(options: MuttationsOptions = {}): Muttations {
  const O = { ...MUTTATIONS_DEFAULTS, ...options };
  const r = rng((options.seed ?? 1) * 17 + 5);
  const group = new THREE.Group();
  group.name = "muttations";
  const wasps: WaspState[] = Array.from({ length: O.count }, (_, i) => {
    const wasp = makeTrackerJacker({ size: O.size, seed: (options.seed ?? 1) + i, action: "hover", airborne: true });
    wasp.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = false;
    });
    wasp.group.visible = false;
    group.add(wasp.group);
    return {
      wasp,
      angle: (i / O.count) * Math.PI * 2 + range(r, -0.3, 0.3),
      wide: range(r, 0.85, 1.15),
      tall: range(r, 0.7, 1.3),
      quick: range(r, 0.8, 1.2),
      follows: range(r, 0.8, 1.5),
      bob: r() * 6.28,
      ring: O.from.ring,
      high: O.from.high,
      pace: O.from.pace,
      show: 0,
      lunge: -1,
    };
  });
  const flashMat = new THREE.MeshBasicMaterial({
    name: "sting",
    color: O.flash,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), flashMat);
  flash.visible = false;
  group.add(flash);
  let state: MuttationState = "gone";
  let goal: MuttationRingSpec = O.from;
  let clock = 0;
  let stung = 0;
  let next = 0;
  let lit = 0;
  const at = new THREE.Vector3();
  const from = new THREE.Vector3();

  return {
    group,
    wasps: wasps.map((w) => w.wasp),
    get state() {
      return state;
    },
    stir() {
      if (state === "gone") {
        for (const w of wasps) {
          w.ring = O.from.ring * w.wide;
          w.high = O.from.high;
          w.pace = O.from.pace;
          w.show = 0;
          w.lunge = -1;
        }
      }
      state = "stir";
      goal = O.stir;
    },
    strike() {
      if (state !== "stir") return;
      state = "strike";
      goal = O.strike;
      clock = -1.1;
      stung = 0;
      next = 0;
    },
    vanish() {
      state = "gone";
      lit = 0;
      flash.visible = false;
      for (const w of wasps) {
        w.wasp.group.visible = false;
        w.show = 0;
        w.lunge = -1;
      }
    },
    leave() {
      if (state === "gone") return;
      state = "leave";
      goal = O.from;
      for (const w of wasps) w.lunge = -1;
    },
    update(dt, tribute) {
      if (state === "gone") return;
      const S = O.strike;
      if (state === "strike") {
        clock += dt;
        if (clock >= 0 && stung < S.stings && clock >= stung * S.every) {
          const target = wasps[next];
          if (target) target.lunge = 0;
          next = (next + 1) % wasps.length;
          stung++;
        }
        if (stung >= S.stings && clock > stung * S.every + 0.5) {
          state = "stir";
          goal = O.stir;
        }
      }
      let shown = 0;
      for (const w of wasps) {
        const k = 1 - Math.exp(-dt * 1.15 * w.follows);
        w.ring += (goal.ring * w.wide - w.ring) * k;
        w.high += (goal.high * w.tall - w.high) * k;
        w.pace += (goal.pace * w.quick - w.pace) * k;
        w.show += ((state === "leave" ? 0 : 1) - w.show) * (1 - Math.exp(-dt * (state === "leave" ? 0.9 : 1.6) * w.follows));
        w.angle += w.pace * dt;
        w.bob += dt * 1.3;
        let go = 0;
        if (w.lunge >= 0) {
          const was = w.lunge;
          w.lunge += dt / S.time;
          go = Math.sin(Math.PI * Math.min(1, w.lunge));
          if (was < 0.5 && w.lunge >= 0.5) {
            from.copy(w.wasp.group.position);
            at.copy(tribute).setY(tribute.y + O.heart).lerp(from, 0.3);
            flash.position.copy(at);
            lit = 1;
            O.onSting?.({ from: from.clone(), at: at.clone() });
          }
          if (w.lunge >= 1) w.lunge = -1;
        }
        const ring = w.ring + (S.reach - w.ring) * go;
        const high = w.high + Math.sin(w.bob) * 0.14 + (S.low - w.high) * go;
        w.wasp.group.position.set(tribute.x + Math.sin(w.angle) * ring, tribute.y + high, tribute.z + Math.cos(w.angle) * ring);
        w.wasp.group.rotation.set(0, Math.atan2(tribute.x - w.wasp.group.position.x, tribute.z - w.wasp.group.position.z), 0);
        w.wasp.group.scale.setScalar(0.15 + 0.85 * w.show);
        w.wasp.group.visible = w.show > 0.02;
        const pose = go > 0.25 ? "dive" : "hover";
        if (w.wasp.action !== pose) w.wasp.play(pose);
        if (w.wasp.group.visible) {
          w.wasp.update(dt);
          shown++;
        }
      }
      lit = Math.max(0, lit - dt / 0.28);
      flash.visible = lit > 0.01;
      flash.scale.setScalar(0.08 + 0.22 * (1 - lit));
      flashMat.opacity = lit;
      if (state === "leave" && !shown) state = "gone";
    },
    dispose() {
      for (const w of wasps) w.wasp.dispose();
      flash.geometry.dispose();
      flashMat.dispose();
    },
  };
}
