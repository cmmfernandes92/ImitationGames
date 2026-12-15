import * as THREE from "three";
import { hexOutline } from "../../../board/recipes/slots.ts";
import type { Sector, SectorEnv, SectorLayers } from "./types.ts";

/**
 * Flat single-draw stand-in sector coloured by the sector kind it stands in for (`biome.stands`).
 */

/** Each sector kind's flat colour, for stand-ins and overview maps. */
export const COLOURS: Readonly<Record<string, string>> = {
  forest: "#3f5a2c",
  mountains: "#7a6e60",
  lagoon: "#8a7a3a",
  jungle: "#2f5a34",
  ruins: "#8a7a64",
  pond: "#4d6a4a",
  plain: "#6a6050",
};

const SHADE: Readonly<Record<string, number>> = { landmark: 0.78, middle: 1, inner: 1.18 };

/** Builds a flat six-hex stand-in sector mesh. */
export function makePlain({ hexes, size, biome }: SectorEnv): Sector {
  const stands = typeof biome.stands === "string" ? biome.stands : undefined;
  const base = new THREE.Color((stands && COLOURS[stands]) ?? COLOURS.plain);
  const outline = hexOutline(size);
  const positions: number[] = [];
  const colours: number[] = [];
  for (const h of hexes) {
    const c = base.clone().multiplyScalar(SHADE[h.role] ?? 1);
    for (let i = 0; i < 6; i++) {
      const [ax, az] = outline[i] as [number, number];
      const [bx, bz] = outline[(i + 1) % 6] as [number, number];
      positions.push(
        h.centre[0], 0, h.centre[1],
        h.centre[0] + ax, 0, h.centre[1] + az,
        h.centre[0] + bx, 0, h.centre[1] + bz,
      );
      for (let v = 0; v < 3; v++) colours.push(c.r, c.g, c.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ name: "plain", vertexColors: true, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `plain ${stands ?? ""}`.trim();
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.name = "plain";
  group.add(mesh);
  const empty = (): SectorLayers => ({ ground: mesh, major: null, minor: null, fx: null });
  return {
    name: "plain",
    group,
    heightAt: () => 0,
    setTaken() {},
    setTime() {},
    update() {},
    hexes: new Map(hexes.map((h) => [h.key, { layers: empty() }])),
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
