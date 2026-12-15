import * as THREE from "three";
import { hexCentre } from "../board.ts";
import { createClosureLayer } from "./gamemakers/closure.ts";
import { createMuttsLayer } from "./gamemakers/mutts.ts";
import { buildHexGeometries } from "./gamemakers/shaders.ts";
import { GAMEMAKERS_DEFAULTS, type Gamemakers, type GamemakersContext, type GamemakersOptions } from "./gamemakers/types.ts";

/**
 * Gamemakers' table effects: holographic tracker jacker deployments (`mutts`) and hex-closure light cages settling
 * into low violet tabletop fog (`close`). Driven externally by match events.
 */

export {
  GAMEMAKERS_DEFAULTS,
  type Gamemakers,
  type GamemakersFogOptions,
  type GamemakersMuttsOptions,
  type GamemakersOptions,
} from "./gamemakers/types.ts";

/** Builds the Gamemakers' tabletop effects layer (muttation deployments and hex closures). */
export function makeGamemakers(options: GamemakersOptions): Gamemakers {
  const M = {
    ...GAMEMAKERS_DEFAULTS.mutts,
    ...options.mutts,
    swarm: { ...GAMEMAKERS_DEFAULTS.mutts.swarm, ...options.mutts?.swarm },
  };
  const F = { ...GAMEMAKERS_DEFAULTS.fog, ...options.fog };
  const lightColor = options.light ?? GAMEMAKERS_DEFAULTS.light;
  const gain = options.gain ?? GAMEMAKERS_DEFAULTS.gain;
  const { board, size: S, ground } = options;
  const inner = S - (options.gap ?? 0.012) / 2;

  const group = new THREE.Group();
  group.name = "gamemakers";
  const time = { value: 0 };
  const light = new THREE.Color(lightColor).multiplyScalar(gain);
  const violet = new THREE.Color(F.color);
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };
  const centre = (k: string, y = 0): THREE.Vector3 => {
    const [x, z] = hexCentre(k, S);
    return new THREE.Vector3(x, ground + y, z);
  };

  const geos = buildHexGeometries(inner, keep);
  const ctx: GamemakersContext = {
    board,
    ground,
    seed: options.seed ?? 1,
    group,
    time,
    light,
    violet,
    geos,
    keep,
    centre,
  };

  const muttsLayer = createMuttsLayer(ctx, M);
  const closureLayer = createClosureLayer(ctx, F);

  return {
    group,
    closed: closureLayer.closed,
    get swarms() { return muttsLayer.swarms; },
    get busy() { return muttsLayer.busy || closureLayer.busy; },
    mutts(hex) { muttsLayer.mutts(hex); },
    setMutts(keys) { muttsLayer.setMutts(keys); },
    clearMutts(hex = null) { muttsLayer.clearMutts(hex); },
    close(keys) { closureLayer.close(keys); },
    setClosed(keys) { closureLayer.setClosed(keys); },
    update(dt) {
      time.value += dt;
      muttsLayer.update(dt);
      closureLayer.update(dt);
    },
    dispose() {
      muttsLayer.dispose();
      for (const x of owned) x.dispose();
    },
  };
}
