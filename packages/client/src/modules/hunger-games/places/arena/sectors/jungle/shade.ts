import * as THREE from "three";
import { canopySheet, shadeMaterial } from "../../../../../../stage/kit/land/canopy.ts";
import { clamp01, lerp, smooth } from "../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../board/recipes/sector-frame.ts";
import type { MawConfig } from "./recipes/config.ts";
import type { JungleLand } from "./recipes/land-types.ts";

/**
 * Overhead canopy shade caster sheet and sun-projected offset state.
 */

/** Built overhead dappled-shade mesh and disposable GPU resources. */
export interface JungleShade {
  readonly shade: THREE.Mesh;
  readonly shadeGeo: THREE.BufferGeometry;
  readonly shadeMat: THREE.MeshBasicMaterial;
  readonly gaps: THREE.DataTexture;
  readonly hangBy: THREE.Vector3;
}

/** Builds the overhead dappled canopy shadow caster mesh and adds it to the sector group. */
export function buildJungleShade(
  O: MawConfig,
  F: SectorFrame,
  land: JungleLand,
  group: THREE.Group,
  seed: number,
): JungleShade {
  const { S, away, hexAt } = F;
  const { RIM, FOREIGN, OPEN } = F.edges;
  const height = land.height;
  const SH = O.shade;
  const shadeMid: [number, number] = [0, -(S * Math.sqrt(3) * 2.75)];
  const GRID = 128;
  const coverGrid = new Float32Array((GRID + 1) * (GRID + 1));

  for (let j = 0; j <= GRID; j++) {
    for (let i = 0; i <= GRID; i++) {
      const x = shadeMid[0] + (i / GRID - 0.5) * SH.side;
      const z = shadeMid[1] + (j / GRID - 0.5) * SH.side;
      const h = hexAt(x, z);
      const clearOfOthers = smooth(0.6, 1.8, away(FOREIGN, x, z));
      coverGrid[j * (GRID + 1) + i] = !h
        ? 0
        : h.role === "landmark"
          ? lerp(0.1, SH.cover, smooth(0.5, 6, land.depth(x, z))) * clearOfOthers * smooth(0.3, 1.2, away(RIM, x, z))
          : h.role === "middle"
            ? 0.1 * smooth(4, 0, away(OPEN, x, z)) * clearOfOthers
            : 0;
    }
  }
  const coverAt = (u: number, v: number): number => {
    const fx = clamp01(u) * GRID;
    const fz = clamp01(v) * GRID;
    const i = Math.min(GRID - 1, Math.floor(fx));
    const j = Math.min(GRID - 1, Math.floor(fz));
    const tx = fx - i;
    const tz = fz - j;
    const w = GRID + 1;
    return lerp(
      lerp(coverGrid[j * w + i] as number, coverGrid[j * w + i + 1] as number, tx),
      lerp(coverGrid[(j + 1) * w + i] as number, coverGrid[(j + 1) * w + i + 1] as number, tx),
      tz,
    );
  };
  const gaps = canopySheet(seed + 6, { side: SH.side, patch: SH.patch, cover: coverAt });
  const shadeGeo = (() => {
    const n = 48;
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const x = shadeMid[0] + (i / n - 0.5) * SH.side;
        const z = shadeMid[1] + (j / n - 0.5) * SH.side;
        position.push(x, Math.max(0, height(x, z)) + SH.lift, z);
        uv.push(i / n, j / n);
        if (i < n && j < n) {
          const a = j * (n + 1) + i;
          index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    return g;
  })();
  const shadeMat = shadeMaterial(gaps, "jungle-shade");
  const shade = new THREE.Mesh(shadeGeo, shadeMat);
  const hangBy = new THREE.Vector3();
  shade.name = "jungle-shade";
  shade.userData.moves = true; // it sways (stage/kit/still.ts)
  shade.castShadow = true;
  shade.frustumCulled = false;
  shade.userData.noRays = true;
  group.add(shade);

  return { shade, shadeGeo, shadeMat, gaps, hangBy };
}
