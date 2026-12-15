import * as THREE from "three";
import type { ActionPose, BodyRig, JackerMaterials, LegRig, WingRig } from "./types.ts";

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const DOWN = new THREE.Vector3(0, -1, 0);
const WINGBEAT = 13;

/** Full articulated rig posed every frame for one tracker jacker wasp. */
export interface JackerPoseRig {
  readonly frame: THREE.Group;
  readonly body: BodyRig;
  readonly wings: readonly WingRig[];
  readonly legs: readonly LegRig[];
  readonly materials: JackerMaterials;
  readonly airborne: boolean;
  readonly now: ActionPose;
}

/** Creates the per-frame procedural animation and two-bone leg IK poser. */
export function createJackerPoser(rig: JackerPoseRig, initialFlutter: number): (t: number, dt: number) => void {
  const { frame, body: { head, feelers, rings, sting }, wings, legs, materials: { eyeColor, eyeMat, ghostMat, ghostVeins }, airborne, now } = rig;
  let flutter = initialFlutter;
  let fluttering = 0;
  const _hip = new THREE.Vector3();
  const _foot = new THREE.Vector3();
  const _tip = new THREE.Vector3();
  const _knee = new THREE.Vector3();
  const _axis = new THREE.Vector3();
  const _perp = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const lay = (g: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void => {
    g.position.copy(from);
    g.quaternion.setFromUnitVectors(DOWN, _v.subVectors(to, from).normalize());
  };

  return (t: number, dt: number): void => {
    const p = now;
    const fly = airborne ? 1 : p.fly;
    const buzz = Math.sin(t * 57) * 0.004 * p.beat;

    const drift = fly * (1 - p.pitch * 0.6);
    frame.position.set(
      0.035 * drift * Math.sin(t * 0.9) + buzz,
      (airborne ? 0 : p.lift * (1 + 0.07 * fly * Math.sin(t * 2.1))) + 0.004 * Math.sin(t * 2.3) * (1 - fly),
      0.03 * drift * Math.sin(t * 0.7 + 1),
    );
    frame.rotation.set(p.pitch + 0.03 * fly * Math.sin(t * 1.7), 0.05 * drift * Math.sin(t * 0.6), 0.06 * drift * Math.sin(t * 0.9 + 0.5));

    head.rotation.set(0.12 * Math.sin(t * 0.7) - 0.3 * p.pitch * fly, 0.25 * Math.sin(t * 0.43), 0.08 * Math.sin(t * 0.61));
    feelers.forEach((f, i) => f.rotation.set(0.16 * Math.sin(t * 1.9 + i * 2.1), 0.12 * Math.sin(t * 1.3 + i), 0));
    eyeMat.color.copy(eyeColor).multiplyScalar(1.05 * p.glow);

    rings.forEach((ring, i) => ring.rotation.set(-0.085 - 0.34 * p.curl + 0.02 * Math.sin(t * 3.1 - i * 0.6), 0.02 * fly * Math.sin(t * 1.1 - i * 0.5), 0));
    sting.rotation.x = -0.05 - 0.12 * p.curl;

    if ((flutter -= dt) < 0) {
      flutter = 2.5 + Math.random() * 5;
      fluttering = 0.5;
    }
    fluttering = Math.max(0, fluttering - dt);
    const beat = Math.max(p.beat, 0.35 * Math.sin((fluttering / 0.5) * Math.PI) * (1 - fly));
    for (const w of wings) {
      const fore = w.name === "fore";
      w.sweepBack.rotation.y = lerp(fore ? 1.2 : 1.32, fore ? 0.22 : 0.42, p.spread);
      const rest = lerp(fore ? 0.47 : 0.3, 0.12, p.spread);
      const swing = beat * (fore ? 0.9 : 0.75);
      const at = (when: number): number => rest + swing * Math.sin(when * WINGBEAT * Math.PI * 2 - w.lag);
      w.real.flap.rotation.z = at(t);
      const edge = lerp(-0.95, 0, p.spread);
      w.real.twist.rotation.x = edge + 0.45 * beat * Math.cos(t * WINGBEAT * Math.PI * 2 - w.lag);
      w.ghost.flap.rotation.z = at(t - 0.4 / WINGBEAT);
      w.ghost.twist.rotation.x = edge + 0.45 * beat * Math.cos((t - 0.4 / WINGBEAT) * WINGBEAT * Math.PI * 2 - w.lag);
      w.ghost.flap.visible = beat > 0.05;
    }
    ghostMat.opacity = 0.2 * Math.min(1, beat * 1.4);
    ghostVeins.opacity = 0.45 * Math.min(1, beat * 1.4);

    for (const L of legs) {
      _hip.copy(L.hip).applyEuler(frame.rotation).add(frame.position);
      const dangle = 0.02 * Math.sin(t * 2.4 + L.sway);
      _v.copy(L.tuck).setZ(L.tuck.z + dangle).applyEuler(frame.rotation).add(_hip);
      _foot.copy(L.foot).lerp(_v, fly);
      _tip.set(L.foot.x + L.side * 0.085, 0, L.foot.z + (L.foot.z > 0.3 ? 0.05 : L.foot.z < 0 ? -0.05 : 0));
      _v.set(L.side * 0.02, -0.07, -0.07).applyEuler(frame.rotation).add(_foot);
      _tip.lerp(_v, fly);
      _axis.subVectors(_foot, _hip);
      const d = Math.min(Math.max(_axis.length(), Math.abs(L.a - L.b) + 1e-3), L.a + L.b - 1e-3);
      _axis.normalize();
      _perp.set(L.side * 0.45, 1, 0);
      _perp.addScaledVector(_axis, -_perp.dot(_axis)).normalize();
      const cos = (L.a * L.a + d * d - L.b * L.b) / (2 * L.a * d);
      _knee.copy(_hip).addScaledVector(_axis, L.a * cos).addScaledVector(_perp, L.a * Math.sqrt(Math.max(0, 1 - cos * cos)));
      lay(L.thigh, _hip, _knee);
      lay(L.shin, _knee, _foot);
      lay(L.toe, _foot, _tip);
    }
  };
}
