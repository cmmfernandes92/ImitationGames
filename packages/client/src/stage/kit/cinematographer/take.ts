import type * as THREE from "three";
import type { Aim, Path, Previous } from "./context.ts";
import { V, smooth } from "./maths.ts";

/** The share of a move left for its last, slow creep: the camera never quite stops under a line. */
const CREEP = 0.07;
/** The least the camera keeps over the ground along a take, metres. */
const OVER_GROUND = 0.35;

/** A camera move for one beat: where the camera is and where it looks, at every moment of it. */
export interface Take extends Previous {
  /** Where the camera is now and where it looks (live: `follow` and `pose` move them). */
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  /** Different for every take: the same key twice is the same take. */
  readonly key: string;
  /** How long the move lasts, seconds of the show's clock. */
  readonly seconds: number;
  readonly coverage: string;
  /** Whose face it ends on. */
  readonly face: string;
  /** Who it filmed, and where they stood. */
  readonly who: readonly { readonly id: string; readonly at: THREE.Vector3 }[];
  /** True: it goes on from where the camera is, with no cut. */
  readonly carried?: boolean;
  /** How many ways an orbit had to choose from. */
  readonly tried?: number;
  /** Moves the camera on by `dt` seconds of the show's clock. */
  follow(dt?: number): { readonly position: THREE.Vector3; readonly target: THREE.Vector3 };
  /** Puts the camera where it is `seconds` into the take (from its start; the same path as `follow`). */
  pose(seconds: number): { readonly position: THREE.Vector3; readonly target: THREE.Vector3 };
}

/**
 * The take: the camera eased along `pos`, looking by `aim`, over `seconds` of the show's clock. Most of the way is
 * done `hold` seconds before the end (default 1); the rest is a creep that lasts the whole beat, so it never stands still.
 */
export function makeTake(
  of: { readonly name: string; readonly hold?: number | undefined; readonly key: string; readonly ground: (x: number, z: number) => number },
  pos: Path,
  aim: Aim,
  seconds: number,
  info: Pick<Take, "face" | "who" | "carried" | "tried">,
): Take {
  const position = V(), target = V(), main = Math.max(1, seconds - (of.hold ?? 1));
  let t = 0;
  const at = (e: number) => {
    pos(e, position);
    position.y = Math.max(position.y, of.ground(position.x, position.z) + OVER_GROUND);
    aim(position, e, target);
  };
  const pose = (s: number) => {
    t = Math.min(seconds, s);
    at((1 - CREEP) * smooth(t / main) + CREEP * (t / seconds));
    return { position, target };
  };
  at(0);
  return {
    position,
    target,
    key: of.key,
    seconds,
    coverage: of.name,
    ...info,
    follow: (dt = 0) => pose(t + dt),
    pose: (s) => pose(Math.max(0, s)),
  };
}
