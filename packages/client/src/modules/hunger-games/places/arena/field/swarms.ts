import * as THREE from "three";
import { makeMuttations, type Muttations, type MuttationsOptions, type MuttationState, type StingEvent } from "./muttations.ts";

/** Pool of arena tracker jacker swarms, one per targeted tribute, reused once a swarm departs. */

export interface FieldSwarms {
  readonly group: THREE.Group;
  onSting: ((id: string, sting: StingEvent) => void) | null;
  /** Pre-builds one unseen swarm so the first arrival avoids shader/geometry stalls. */
  warm(): void;
  stir(id: string, ground: THREE.Vector3): void;
  strike(id: string): void;
  leave(id?: string | null): void;
  clear(): void;
  settle(id: string): void;
  state(id: string): MuttationState;
  ids(): string[];
  ground(id: string): THREE.Vector3 | null;
  update(dt: number): void;
  dispose(): void;
}

interface PooledSwarm {
  swarm: Muttations;
  id: string | null;
  readonly ground: THREE.Vector3;
}

/** Creates the arena's muttation swarm pool. */
export function makeSwarms(options: Omit<MuttationsOptions, "onSting"> = {}): FieldSwarms {
  const group = new THREE.Group();
  group.name = "swarms";
  const at = new Map<string, PooledSwarm>();
  const spare: PooledSwarm[] = [];
  const all: PooledSwarm[] = [];

  const api: FieldSwarms = {
    group,
    onSting: null,
    warm() {
      if (!all.length) spare.push(make());
    },
    stir(id, ground) {
      let s = at.get(id);
      if (!s) {
        s = spare.pop() ?? make();
        s.id = id;
        at.set(id, s);
      }
      s.ground.copy(ground);
      s.swarm.stir();
    },
    strike(id) {
      at.get(id)?.swarm.strike();
    },
    leave(id = null) {
      for (const [k, s] of at) if (id === null || k === id) s.swarm.leave();
    },
    clear() {
      for (const [k, s] of [...at]) {
        s.swarm.vanish();
        free(k);
      }
    },
    settle(id) {
      const s = at.get(id);
      if (s) for (let i = 0; i < 160; i++) s.swarm.update(0.05, s.ground);
    },
    state: (id) => at.get(id)?.swarm.state ?? "gone",
    ids: () => [...at.keys()],
    ground: (id) => at.get(id)?.ground ?? null,
    update(dt) {
      for (const [k, s] of [...at]) {
        s.swarm.update(dt, s.ground);
        if (s.swarm.state === "gone") free(k);
      }
    },
    dispose() {
      for (const s of all) s.swarm.dispose();
    },
  };

  function make(): PooledSwarm {
    const ground = new THREE.Vector3();
    let entry: PooledSwarm;
    const swarm = makeMuttations({
      ...options,
      seed: (options.seed ?? 1) + all.length * 13,
      onSting: (sting) => {
        if (entry.id !== null) api.onSting?.(entry.id, sting);
      },
    });
    entry = { swarm, id: null, ground };
    group.add(swarm.group);
    all.push(entry);
    return entry;
  }

  function free(id: string): void {
    const s = at.get(id);
    if (!s) return;
    at.delete(id);
    s.id = null;
    spare.push(s);
  }

  return api;
}
