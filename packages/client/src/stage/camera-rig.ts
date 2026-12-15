import CameraControls from "camera-controls";
import * as THREE from "three";
import type { Framing, PlaceCamera } from "./place.ts";

CameraControls.install({ THREE });

/** The subset of a place's camera style that the rig itself applies. */
export type CameraRigStyle = Pick<PlaceCamera, "glide" | "sway">;

/**
 * The camera rig, on camera-controls. The Director sends it to framings; between beats it stays
 * where it was put, with a slow sway when the place asks for one. The viewer doesn't steer:
 * the screen is the stream.
 */
export interface CameraRig {
  /** Applies a place's default glide and idle sway on entry. */
  configure(style: CameraRigStyle): void;
  /** Glide to a framing. Returns the seconds the move is given. */
  go(framing: Framing): number;
  /** Cut to a framing at once. */
  cut(framing: Framing): void;
  update(dt: number): void;
  dispose(): void;
}

/** Which way a camera at `from` looks to see `to`, and how far off `to` is. */
function heading(from: THREE.Vector3, to: THREE.Vector3): { yaw: number; pitch: number; reach: number } {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, reach = Math.hypot(dx, dy, dz) || 1;
  return { yaw: Math.atan2(dx, dz), pitch: Math.asin(THREE.MathUtils.clamp(dy / reach, -1, 1)), reach };
}

/** Eases in and out with no jolt at either end. */
const ease = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);

export function makeCameraRig(camera: THREE.PerspectiveCamera, dom: HTMLElement): CameraRig {
  const controls = new CameraControls(camera, dom);
  controls.enabled = false; // nobody steers
  controls.restThreshold = 0.05;
  let t = 0;
  let style: CameraRigStyle = { glide: 0, sway: { angle: 0, seconds: 0 } };
  const sway = () => (style.sway.angle === 0 || style.sway.seconds <= 0 ? 0 : Math.sin((t / style.sway.seconds) * Math.PI * 2) * style.sway.angle);
  /** A moving shot under way: the framing's own path, and how far along it the camera is. */
  let path: { readonly follow: NonNullable<Framing["follow"]>; t: number; readonly time: number } | null = null;
  /** A straight move under way: from where the camera was to the framing asked for. */
  let line: { readonly p0: THREE.Vector3; readonly q0: THREE.Vector3; readonly p1: THREE.Vector3; readonly q1: THREE.Vector3; t: number; readonly time: number } | null = null;
  const _p = new THREE.Vector3(), _q = new THREE.Vector3();

  return {
    configure(next) {
      style = next;
    },
    go(framing) {
      const time = framing.time ?? style.glide;
      const { position: p, target: q } = framing;
      path = null;
      if (framing.follow) {
        line = null;
        path = { follow: framing.follow, t: 0, time };
        return time;
      }
      if (framing.straight) {
        // from wherever the camera is now, a move under way included
        line = { p0: controls.getPosition(new THREE.Vector3(), false), q0: controls.getTarget(new THREE.Vector3(), false), p1: p.clone(), q1: q.clone(), t: 0, time };
        return time;
      }
      line = null;
      controls.smoothTime = time * 0.4; // the move eases in and out, and is all but there (95%) after `time`
      void controls.setLookAt(p.x, p.y, p.z, q.x, q.y, q.z, true);
      // Turn the short way round, from wherever the camera is now (a move may still be under way: it
      // carries on from there, with no jump). Left to itself the library goes from one angle to the
      // other as numbers, which can be most of a full turn the wrong way.
      const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z;
      const azimuth = Math.atan2(dx, dz), polar = Math.acos(THREE.MathUtils.clamp(dy / Math.hypot(dx, dy, dz), -1, 1));
      const from = controls.azimuthAngle, turn = THREE.MathUtils.euclideanModulo(azimuth - from + Math.PI, Math.PI * 2) - Math.PI;
      void controls.rotateTo(from + turn + sway(), polar, true);
      return time;
    },
    cut(framing) {
      line = null;
      path = null;
      const { position: p, target: q } = framing;
      void controls.setLookAt(p.x, p.y, p.z, q.x, q.y, q.z, false);
      controls.rotate(sway(), 0, false);
    },
    update(dt) {
      const before = sway();
      t += dt;
      if (path) {
        path.t = Math.min(path.t + dt, path.time);
        const { position: p, target: q } = path.follow(path.t);
        void controls.setLookAt(p.x, p.y, p.z, q.x, q.y, q.z, false);
        if (path.t >= path.time) path = null; // it stays where the path ends
      } else if (line) {
        line.t += dt;
        const k = ease(Math.min(line.t / line.time, 1));
        // the position goes along the line; the heading turns from the one to the other, the short way, so a
        // move that ends facing back the way it came is a slow turn on the way and never a flip over the top
        _p.lerpVectors(line.p0, line.p1, k);
        const a = heading(line.p0, line.q0), b = heading(line.p1, line.q1);
        const yaw = a.yaw + (THREE.MathUtils.euclideanModulo(b.yaw - a.yaw + Math.PI, Math.PI * 2) - Math.PI) * k;
        const pitch = a.pitch + (b.pitch - a.pitch) * k, reach = a.reach + (b.reach - a.reach) * k;
        _q.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(reach).add(_p);
        void controls.setLookAt(_p.x, _p.y, _p.z, _q.x, _q.y, _q.z, false);
        controls.rotate(sway() * k, 0, false); // the sway comes back in as the move lands
        if (line.t >= line.time) line = null;
      } else controls.rotate(sway() - before, 0, true);
      controls.update(dt);
    },
    dispose() {
      controls.dispose();
    },
  };
}
