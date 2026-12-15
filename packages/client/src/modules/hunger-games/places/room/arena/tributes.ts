import * as THREE from "three";
import { LOOKS } from "../../../../../cast/looks.ts";
import { assignSlots, CORNUCOPIA, hexCentre, type Board } from "../../../board.ts";
import type { ArenaLayout } from "../../../layout.ts";
import { LANDMARKS, type Landmark } from "../landmarks/index.ts";
import { makeMiniature } from "../miniature.ts";
import type { ArenaContext, ArenaTributePiece, ArenaTributeState } from "./types.ts";

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const rad = THREE.MathUtils.degToRad;

/** Builds and attaches the tabletop sector landmarks for every configured sector. */
export function buildRoomLandmarks(params: {
  readonly layout: ArenaLayout;
  readonly board: Board;
  readonly slots: readonly (readonly [number, number])[];
  readonly ground: number;
  readonly scene: THREE.Scene;
  readonly warnings: string[];
}): Map<string, Landmark> {
  const { layout: L, board, slots, ground, scene, warnings } = params;
  const S = L.board.hex;
  const landmarks = new Map<string, Landmark>();
  for (const [id, spec] of Object.entries(L.sectors)) {
    if (!spec) continue;
    const makeMark = LANDMARKS[spec.kind];
    if (!makeMark) {
      warnings.push(`sector ${id}: no landmark for "${spec.kind}" yet`);
      continue;
    }
    const { kind: _kind, ...own } = spec;
    const hexes = board.keys
      .map((k) => board.cells.get(k))
      .filter((c): c is NonNullable<typeof c> => Boolean(c && c.sector === id))
      .map((c) => ({ ...c, centre: hexCentre(c.key, S) }));
    const mark = makeMark({ hexes, size: S, slots, radius: L.board.radius, seed: L.seed + id.charCodeAt(0), ...own });
    mark.group.position.y = ground;
    scene.add(mark.group);
    landmarks.set(id, mark);
  }
  return landmarks;
}

/** Controller for the tabletop tribute miniatures and their slot assignments. */
export interface RoomTributes {
  readonly tributes: readonly ArenaTributePiece[];
  setTributes(list: readonly ArenaTributeState[]): void;
  setPositions(next: Readonly<Record<string, string>>): void;
}

/** Creates the tabletop tribute miniatures, places them on slots, and wires slot updates. */
export function createRoomTributes(params: {
  readonly ctx: ArenaContext;
  readonly layout: ArenaLayout;
  readonly board: Board;
  readonly landmarks: ReadonlyMap<string, Landmark>;
  readonly ground: number;
  readonly scene: THREE.Scene;
  readonly hexPoint: (hexKey: string, slot?: number) => THREE.Vector3;
}): RoomTributes {
  const { ctx, layout: L, board, landmarks, ground, scene, hexPoint } = params;
  const slotRules = { taken: { [CORNUCOPIA]: [0] }, order: { [CORNUCOPIA]: L.cornucopia.slotOrder } };
  const placed = assignSlots(L.tributes.map((t) => [t.id, t.hex] as const), slotRules);
  const tributes: ArenaTributePiece[] = L.tributes.map((t, i) => {
    const who = t.look ?? LOOKS[t.character];
    const bearing = rad(L.seats.first + (360 / L.tributes.length) * i);
    const miniature = makeMiniature(who, { radius: L.miniature.radius, seed: i + 1 });
    scene.add(miniature.group);
    return {
      id: t.id,
      character: t.character,
      miniature,
      hex: t.hex,
      slot: 0,
      bearing,
      seat: V(Math.sin(bearing) * L.seats.ring, ground + 0.6, -Math.cos(bearing) * L.seats.ring),
    };
  });

  function stand(): void {
    for (const t of tributes) {
      const p = placed.get(t.id);
      t.miniature.group.visible = !!p;
      if (!p) {
        t.hex = null;
        continue;
      }
      t.hex = p.hex;
      t.slot = p.slot;
      t.miniature.group.position.copy(hexPoint(p.hex, p.slot));
      t.miniature.orb.lookAt(t.seat);
    }
    for (const [id, mark] of landmarks) {
      for (const c of board.cells.values()) {
        if (c.sector === id) mark.setTaken(c.key, tributes.filter((t) => t.hex === c.key).map((t) => t.slot));
      }
    }
    ctx.invalidateShadows();
  }
  stand();

  return {
    tributes,
    setTributes(list) {
      const SLOT = [0, 2, 1, 6, 5, 4, 3] as const;
      placed.clear();
      for (const t of list) if (t.alive) placed.set(t.id, { hex: t.hex, slot: SLOT[t.slot] ?? 0 });
      stand();
    },
    setPositions(next) {
      for (const hex of Object.values(next)) if (!board.cells.has(hex)) throw new Error(`"${hex}" is not a hex`);
      const all: [string, string][] = tributes.map((t) => [t.id, next[t.id] ?? t.hex ?? CORNUCOPIA]);
      placed.clear();
      for (const [id, p] of assignSlots(all, slotRules)) placed.set(id, p);
      stand();
    },
  };
}
