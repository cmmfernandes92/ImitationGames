import * as THREE from "three";
import type { Triple } from "../../../stage/kit/builder.ts";
import type { InstrumentKind } from "../../../stage/kit/room/instrument.ts";
import { makeCrystalBall } from "./crystal-ball.ts";
import { makeMortar } from "./doctor-tools.ts";

/* ------------------------------------------------------------------ *
 * Werewolf's instruments: the thing a role works at in its house. The
 * seer has the crystal ball, the doctor the mortar. A new role adds its
 * own here; a house layout names one by its key.
 * ------------------------------------------------------------------ */

const num = (v: unknown, fallback: number) => (typeof v === "number" ? v : fallback);
const air = (v: unknown): { color: Triple; radius: number } => v as { color: Triple; radius: number };

export const INSTRUMENTS: Readonly<Record<string, InstrumentKind>> = {
  /** The seer's: a quartz ball of slow violet smoke in a hammered-iron cradle. */
  "crystal-ball": {
    defaults: { radius: 0.16, idle: 0.35, air: { color: [0.007, 0.004, 0.018], radius: 1.1 } },
    make(o, room) {
      const far = new THREE.Vector3(0, -100, 0);
      const ball = makeCrystalBall({ radius: num(o.radius, 0.16), noise: room.noise, winPos: room.window, firePos: room.fire ?? far, lampPos: room.lamp ?? far });
      if (!room.fire) ball.uniforms.uFireColor.value.setScalar(0);
      if (!room.lamp) ball.uniforms.uLampColor.value.setScalar(0);
      return {
        group: ball.group,
        focus: ball.ball,
        air: air(o.air),
        get glow() {
          return ball.glow;
        },
        set glow(v) {
          ball.glow = v;
        },
        get level() {
          return ball.uniforms.uGlow.value;
        },
        /** Turn it so a short prong, not a tall one, stands between the ball and whoever sits at `from`. */
        face(from) {
          const away = new THREE.Vector3().subVectors(ball.group.position, from).setY(0).normalize();
          ball.group.rotation.y = Math.atan2(-away.z, away.x) - Math.PI;
        },
        update(dt, { fire }) {
          ball.uniforms.uFire.value = fire;
          ball.update(dt);
        },
        dispose: () => ball.dispose(),
      };
    },
  },

  /** The doctor's: a stone mortar, the pestle leaning in it, and what is being ground giving a green light. `color`. */
  mortar: {
    defaults: { size: 0.24, idle: 0.3, color: "#58d0a0", air: { color: [0.003, 0.012, 0.008], radius: 1.0 } },
    make(o) {
      const size = num(o.size, 0.24), color = typeof o.color === "string" ? o.color : "#58d0a0";
      const mortar = makeMortar({ size, fill: color, seed: num(o.seed, 3) });
      const focus = new THREE.Object3D();
      focus.position.copy(mortar.heart);
      const light = new THREE.PointLight(color, 0, 0, 2);
      light.position.copy(mortar.heart).setY(mortar.heart.y + size * 0.3);
      mortar.group.add(focus, light);
      let glow = o.idle, target = glow, level = glow, t = 0;
      return {
        group: mortar.group,
        focus,
        air: air(o.air),
        get glow() {
          return target;
        },
        set glow(v) {
          target = v;
        },
        get level() {
          return level;
        },
        update(dt) {
          glow += (target - glow) * (1 - Math.exp(-dt * 0.8)); // wakes over a few seconds, not at once
          t += dt;
          level = glow * (1 + Math.sin(t * 0.7) * 0.06 * (0.4 + glow)); // a long, even breath
          mortar.glow?.(level);
          light.intensity = 0.45 * (0.25 + level * 2.2);
        },
        dispose: () => mortar.dispose(),
      };
    },
  },
};
