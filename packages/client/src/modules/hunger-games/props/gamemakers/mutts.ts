import * as THREE from "three";
import { makeSwarm, makeTrackerJacker } from "../tracker-jacker.ts";
import { applyLightMaterial, CAGE, ease, makeLightMaterial, VERT } from "./shaders.ts";
import type { GamemakersContext, ResolvedMuttsConfig, SwarmEntry } from "./types.ts";

/** Live controller for holographic tracker jacker deployments on the tabletop. */
export interface MuttsLayer {
  readonly swarms: string[];
  readonly busy: boolean;
  mutts(hex: string): void;
  setMutts(keys: readonly string[]): void;
  clearMutts(hex?: string | null): void;
  update(dt: number): void;
  dispose(): void;
}

/** Creates the holographic tracker jacker deployment and orbiting-swarm layer. */
export function createMuttsLayer(ctx: GamemakersContext, M: ResolvedMuttsConfig): MuttsLayer {
  const { board, ground, seed, group, time, light, geos, keep, centre } = ctx;

  const big = makeTrackerJacker({ size: M.size, seed, action: "hover", airborne: true });
  const bigMat = makeLightMaterial(light, time, keep, 520);
  applyLightMaterial(big.group, bigMat);
  big.group.visible = false;
  group.add(big.group);

  const threadMat = keep(new THREE.MeshBasicMaterial({ name: "gamemakers-thread", color: light, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  const thread = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0025, 0.0025, 1, 6, 1, true).translate(0, 0.5, 0)), threadMat);
  thread.visible = false;
  thread.renderOrder = 6;
  group.add(thread);

  const swarms = new Map<string, SwarmEntry>();
  const queue: string[] = [];
  let send: { hex: string; t: number; from: THREE.Vector3; to: THREE.Vector3; heading: number } | null = null;
  const up = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  function swarmFor(hex: string): SwarmEntry {
    const existing = swarms.get(hex);
    if (existing) return existing;
    const swarm = makeSwarm({ count: M.swarm.count, size: M.swarm.size, spread: M.swarm.spread, seed: seed + swarms.size * 7 + 3 });
    const material = makeLightMaterial(light, time, keep, 1400);
    applyLightMaterial(swarm.group, material);
    swarm.group.position.copy(centre(hex, M.swarm.hover));
    const ringMat = keep(new THREE.LineBasicMaterial({ name: "gamemakers-mark", color: light, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    const ring = new THREE.LineLoop(geos.outlineGeo, ringMat);
    ring.position.copy(centre(hex, 0.003));
    ring.renderOrder = 6;
    const rimMat = keep(new THREE.ShaderMaterial({
      name: "gamemakers-rim",
      uniforms: { uColor: { value: light.clone() }, uTime: time, uShow: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: CAGE,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }));
    const rim = new THREE.Mesh(geos.cageGeo, rimMat);
    rim.position.copy(centre(hex, 0.002));
    rim.scale.y = 0.03;
    rim.renderOrder = 5;
    group.add(swarm.group, ring, rim);
    const s: SwarmEntry = { swarm, material, ring, ringMat, rim, rimMat, show: 0, mark: undefined, leaving: false };
    swarms.set(hex, s);
    return s;
  }

  function removeSwarm(hex: string): void {
    const s = swarms.get(hex);
    if (!s) return;
    group.remove(s.swarm.group, s.ring, s.rim);
    s.swarm.dispose();
    swarms.delete(hex);
  }

  function mutts(hex: string): void {
    if (!board.cells.has(hex)) throw new Error(`"${hex}" is not a hex`);
    if (send) {
      queue.push(hex);
      return;
    }
    const s = swarmFor(hex);
    s.leaving = false;
    const from = new THREE.Vector3(0, ground + M.height, 0);
    const to = centre(hex, M.swarm.hover);
    const heading = Math.hypot(to.x - from.x, to.z - from.z) > 1e-4 ? Math.atan2(to.x - from.x, to.z - from.z) : 0;
    send = { hex, t: 0, from, to, heading };
    big.play("hover");
  }

  return {
    get swarms() { return [...swarms.keys()]; },
    get busy() { return !!send; },
    mutts,
    setMutts(keys) {
      send = null;
      queue.length = 0;
      big.group.visible = thread.visible = false;
      for (const k of [...swarms.keys()]) if (!keys.includes(k)) removeSwarm(k);
      for (const k of keys) {
        const s = swarmFor(k);
        s.show = 1;
        s.mark = 0.45;
        s.leaving = false;
      }
    },
    clearMutts(hex = null) {
      for (const [k, s] of swarms) if (!hex || k === hex) s.leaving = true;
    },
    update(dt) {
      if (send) {
        send.t += dt;
        const [gather, dive, breakUp] = M.times;
        const t = send.t;
        const s = swarms.get(send.hex) as SwarmEntry;
        const d = ease((t - gather) / dive);
        const gone = ease((t - gather - dive) / breakUp);
        a.copy(send.from).lerp(send.to, d * d);
        a.y += Math.sin(d * Math.PI) * 0.05;
        big.group.visible = gone < 1;
        big.group.position.copy(a);
        big.group.scale.setScalar(ease(t / (gather * 0.7)) * (1 + (M.swarm.size / M.size - 1) * d));
        big.group.rotation.set(0, send.heading, 0);
        (bigMat.uniforms.uShow as THREE.IUniform<number>).value = Math.min(1, t / (gather * 0.5)) * (t < gather * 0.6 && Math.sin(t * 50) > 0.72 ? 0.25 : 1) * (1 - gone);
        big.update(dt);
        const lit = ease((t - gather * 0.35) / (gather * 0.4)) * (1 - d);
        thread.visible = lit > 0.01;
        b.copy(send.to).setY(ground + 0.004);
        thread.position.copy(b);
        thread.quaternion.setFromUnitVectors(up, a.clone().sub(b).normalize());
        thread.scale.set(1, a.distanceTo(b), 1);
        threadMat.opacity = lit * (0.55 + 0.25 * Math.sin(time.value * 23));
        s.show = Math.max(s.show, gone);
        s.mark = Math.max(lit, gone * 0.45);
        if (gone >= 1) {
          send = null;
          big.group.visible = false;
          thread.visible = false;
          const next = queue.shift();
          if (next) mutts(next);
        }
      }
      for (const [k, s] of swarms) {
        if (s.leaving) {
          s.show = Math.max(0, s.show - dt / 1.2);
          s.mark = Math.min(s.mark ?? 0, s.show * 0.45);
        }
        (s.material.uniforms.uShow as THREE.IUniform<number>).value = s.show;
        s.swarm.group.visible = s.show > 0.003;
        s.ringMat.opacity = (s.mark ?? 0) * (0.75 + 0.25 * Math.sin(time.value * 3.1));
        s.ring.visible = s.rim.visible = s.ringMat.opacity > 0.003;
        (s.rimMat.uniforms.uShow as THREE.IUniform<number>).value = (s.mark ?? 0) * 2.4;
        if (s.swarm.group.visible) s.swarm.update(dt);
        if (s.leaving && s.show <= 0 && send?.hex !== k) removeSwarm(k);
      }
    },
    dispose() {
      big.dispose();
      for (const s of swarms.values()) s.swarm.dispose();
    },
  };
}
