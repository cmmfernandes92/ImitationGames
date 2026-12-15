import * as THREE from "three";
import { makePolishedFloor } from "../../../../../stage/kit/surfaces/polished-floor.ts";
import { hexOutline } from "../../../board/recipes/slots.ts";
import type { Biome, BiomeEnv } from "./types.ts";

/** Paved single-hex biome: dark honed Capitol stone cut to the hex outline for the Cornucopia hex. */
export function makePaved({ size, seed, hex }: BiomeEnv): Biome {
  const floor = makePolishedFloor({ ...hex?.paving, seed: 31 + seed, outline: hexOutline(size) });
  floor.mesh.name = "hex-paving";
  const group = new THREE.Group();
  group.name = "paved";
  group.add(floor.mesh);
  return {
    name: "paved",
    terrain: "cornucopia",
    group,
    floor,
    heightAt: () => 0,
    reach: 0,
    sunken: false,
    surround: null,
    setTaken() {},
    setTime() {},
    update() {},
    dispose() {
      floor.dispose();
    },
  };
}
