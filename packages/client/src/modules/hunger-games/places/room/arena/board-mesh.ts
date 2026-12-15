import * as THREE from "three";
import { Builder } from "../../../../../stage/kit/builder.ts";
import type { FrameLamp } from "../../../../../stage/kit/building/wall-frame.ts";
import { makeStripLights, type StripLightSpec } from "../../../../../stage/kit/lighting/strip-light.ts";
import { hexCentre, hexOutline, sectorEdges, type Board } from "../../../board.ts";
import { TERRAINS, type ArenaLayout, type TerrainKind } from "../../../layout.ts";
import { buildHall, type BuiltHall } from "../hall.ts";
import { buildTable, type BuiltTable } from "../table.ts";

/** Built architectural mesh group alongside hall and table lighting metadata. */
export interface RoomArchitecture {
  readonly group: THREE.Group;
  readonly hall: BuiltHall;
  readonly table: BuiltTable;
}

/** Builds the hall, hexagonal table, hex tiles, sector inlay lines, and applies strip lights. */
export function buildRoomArchitecture(params: {
  readonly layout: ArenaLayout;
  readonly board: Board;
  readonly materials: Readonly<Record<string, THREE.MeshStandardMaterial>>;
  readonly domeRadius: number;
}): RoomArchitecture {
  const { layout: L, board, materials: M, domeRadius } = params;
  const S = L.board.hex;
  const top = L.table.height;
  const matOf = (name: string): THREE.MeshStandardMaterial => {
    const m = M[name];
    if (!m) throw new Error(`arena "${L.name}": missing material "${name}"`);
    return m;
  };

  const b = new Builder(L.seed);
  const hall = b.scope(`${L.seed}:hall`, null, () => buildHall(b, M, L.hall));
  const table = b.scope(`${L.seed}:table`, null, () => buildTable(b, M, L.table, (domeRadius + L.table.margin) / Math.cos(Math.PI / 6)));
  const lift = new THREE.Matrix4().makeTranslation(0, top, 0);
  for (const k of board.keys) {
    const cell = board.cells.get(k);
    if (!cell) continue;
    const kind = cell.sector ? L.sectors[cell.sector]?.kind : undefined;
    const terrainKey: TerrainKind =
      L.board.terrain[k]
      ?? (cell.ring === 0 ? L.board.centre : cell.ring === 1 ? L.board.inner : undefined)
      ?? (kind && kind in TERRAINS ? (kind as TerrainKind) : "plains");
    const terrain = TERRAINS[terrainKey];
    b.scope(`${L.seed}:bed:${k}`, lift, () => b.prism(matOf("paved"), hexOutline(hexCentre(k, S), S), -0.02, L.board.lift * 0.4, matOf("paved")));
    b.scope(`${L.seed}:hex:${k}`, lift, () => b.prism(matOf(terrain.side), hexOutline(hexCentre(k, S), S - L.board.gap / 2), -0.02, L.board.lift, matOf(terrain.top)));
  }
  b.scope(`${L.seed}:lines`, lift, () => {
    for (const e of sectorEdges(board, S)) {
      b.box(matOf("capitol"), [e.length * 0.98, 0.008, L.board.gap + 0.006], [e.at[0], L.board.lift - 0.001, e.at[1]], { ry: Math.atan2(-e.along[1], e.along[0]), round: 0.002 });
    }
  });
  const group = b.build("arena");

  // Strip lighting on walls and table
  const glow = (name: string): THREE.Color => {
    const m = matOf(name);
    return new THREE.Color(m.emissive).multiplyScalar(m.emissiveIntensity);
  };
  const SL = L.light.strips;
  const strip = (l: FrameLamp): StripLightSpec => ({
    a: l.a,
    b: l.b,
    facing: l.facing,
    color: glow(l.material).multiplyScalar(l.width * (SL.kinds[l.material] ?? 1)),
  });
  const reaches = (l: FrameLamp, [x0, z0, x1, z1]: readonly [number, number, number, number]): boolean =>
    [l.a, l.b].some(([x, , z]) => x > x0 - SL.cross && x < x1 + SL.cross && z > z0 - SL.cross && z < z1 + SL.cross);
  const lit = hall.lamps.filter((l) => l.lights);
  for (const g of hall.groups) {
    const lights = makeStripLights(lit.filter((l) => g.lamps.includes(l) || (g.key !== "overhead" && reaches(l, g.box))).map(strip), SL);
    for (const m of g.materials) lights.apply(m);
  }
  const tableLights = makeStripLights(table.lamps.filter((l) => l.lights).map(strip), SL);
  for (const m of table.materials) tableLights.apply(m);

  return { group, hall, table };
}
