import * as THREE from "three";
import { finishProp } from "../../../stage/kit/facets.ts";
import { rng } from "../../../stage/kit/rng.ts";
import { buildBody, createPieceBuilder } from "./tracker-jacker/body.ts";
import { buildLegs } from "./tracker-jacker/legs.ts";
import { createJackerMaterials } from "./tracker-jacker/materials.ts";
import { createJackerPoser } from "./tracker-jacker/pose.ts";
import {
  TRACKER_JACKER_ACTIONS,
  type ActionPose,
  type SwarmOptions,
  type TrackerJacker,
  type TrackerJackerAction,
  type TrackerJackerOptions,
  type TrackerJackerSwarm,
} from "./tracker-jacker/types.ts";
import { buildWings } from "./tracker-jacker/wings.ts";

/**
 * Tracker jacker muttation wasp and swarm: articulated faceted stone-and-gold body, glowing compound eyes, veined
 * amber wings with motion-blur ghosts, and procedural two-bone IK legs. Authored 1 design unit long facing +z.
 */

export {
  TRACKER_JACKER_ACTIONS,
  type SwarmOptions,
  type TrackerJacker,
  type TrackerJackerAction,
  type TrackerJackerColors,
  type TrackerJackerOptions,
  type TrackerJackerSwarm,
} from "./tracker-jacker/types.ts";

/** Builds a procedural articulated tracker jacker wasp of length `size` metres. */
export function makeTrackerJacker({
  size = 0.5,
  seed = 1,
  action = "perch",
  airborne = false,
  colors = {},
}: TrackerJackerOptions = {}): TrackerJacker {
  const r = rng(seed * 23 + 5);
  const materials = createJackerMaterials(colors);
  const geos: THREE.BufferGeometry[] = [];
  const root = new THREE.Group();
  const frame = new THREE.Group();
  frame.name = "body";
  root.add(frame);

  const piece = createPieceBuilder(r, materials.mat, materials.goldMat, geos);
  const body = buildBody(frame, piece, seed, materials);
  const wings = buildWings(frame, r, geos, materials);
  const legs = buildLegs(root, r, piece, materials);

  const names = Object.keys(TRACKER_JACKER_ACTIONS) as TrackerJackerAction[];
  let doing: TrackerJackerAction = action in TRACKER_JACKER_ACTIONS ? action : "perch";
  if (airborne && !TRACKER_JACKER_ACTIONS[doing].fly) doing = "hover";
  const now: ActionPose = { ...TRACKER_JACKER_ACTIONS[doing] };
  let t = r() * 30;
  const pose = createJackerPoser({ frame, body, wings, legs, materials, airborne, now }, 3 + r() * 4);
  pose(t, 0);

  const made = finishProp("tracker-jacker", root, 1, size, materials.all, "table");
  frame.traverse((o) => {
    if (o instanceof THREE.Mesh && (o.material === materials.wingMat || o.material === materials.ghostMat || o.material === materials.ghostVeins)) {
      o.castShadow = false;
    }
  });

  const actionKeys = Object.keys(now) as (keyof ActionPose)[];
  return {
    ...made,
    actions: airborne ? names.filter((n) => TRACKER_JACKER_ACTIONS[n].fly) : names,
    get action() { return doing; },
    play(name) {
      if (!(name in TRACKER_JACKER_ACTIONS)) throw new Error(`the tracker jacker has no move called "${name}"`);
      doing = name;
      return name;
    },
    act() {
      doing = names[(names.indexOf(doing) + 1) % names.length] as TrackerJackerAction;
      return doing;
    },
    update(dt) {
      t += dt;
      const want = TRACKER_JACKER_ACTIONS[doing];
      const ease = 1 - Math.exp(-dt * 3.4);
      for (const k of actionKeys) now[k] += (want[k] - now[k]) * ease;
      pose(t, dt);
    },
    dispose() {
      for (const g of geos) g.dispose();
      made.dispose();
    },
  };
}

/** Builds a hovering swarm of tracker jackers orbiting on independent seeded Lissajous loops. */
export function makeSwarm({ count = 5, size = 0.5, spread = 1.5, seed = 1 }: SwarmOptions = {}): TrackerJackerSwarm {
  const r = rng(seed * 31 + 11);
  const group = new THREE.Group();
  group.name = "tracker-jacker-swarm";
  const wasps = Array.from({ length: count }, (_, i) => {
    const wasp = makeTrackerJacker({ size, seed: seed + i, action: "hover", airborne: true });
    group.add(wasp.group);
    return {
      wasp,
      wide: spread * (0.45 + 0.55 * r()),
      tall: spread * (0.18 + 0.2 * r()),
      rate: [0.5 + 0.5 * r(), 0.7 + 0.6 * r(), 0.45 + 0.5 * r()] as const,
      start: [r() * 6.3, r() * 6.3, r() * 6.3] as const,
      was: new THREE.Vector3(),
    };
  });
  let t = 0;
  const at = (w: (typeof wasps)[number], when: number, out: THREE.Vector3): THREE.Vector3 =>
    out.set(Math.sin(when * w.rate[0] + w.start[0]) * w.wide, Math.sin(when * w.rate[1] + w.start[1]) * w.tall, Math.cos(when * w.rate[2] + w.start[2]) * w.wide);
  const ahead = new THREE.Vector3();
  function update(dt: number): void {
    t += dt;
    for (const w of wasps) {
      at(w, t, w.wasp.group.position);
      at(w, t + 0.1, ahead).sub(w.wasp.group.position);
      w.wasp.group.rotation.set(0, Math.atan2(ahead.x, ahead.z), 0);
      const falling = ahead.y / 0.1 < -spread * 0.12;
      if (falling !== (w.wasp.action === "dive")) w.wasp.play(falling ? "dive" : "hover");
      w.wasp.update(dt);
    }
  }
  update(0);
  return {
    group,
    wasps: wasps.map((w) => w.wasp),
    mount: "air",
    size: new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3()),
    update,
    dispose() { for (const w of wasps) w.wasp.dispose(); },
  };
}
