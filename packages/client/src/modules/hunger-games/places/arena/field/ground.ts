/**
 * Arena ground assembly: 37-hex lookup, six biome sectors, Cornucopia plinth and horn, loot pods, and elevation queries.
 */
import type { SectorId } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { standStill } from "../../../../../stage/kit/still.ts";
import type { LocalMirror } from "../../../../../stage/kit/surfaces/local-mirror.ts";
import { boardHexes, CORNUCOPIA, key, SECTOR_AXIS, sectorHexes, SECTORS, type BoardHex } from "../../../board/geometry.ts";
import { cornerOffset, fitInSlot, hexOutline, slotOffset, slotSize, type CornerIndex, type SlotIndex } from "../../../board/recipes/slots.ts";
import { makeHorn, type Horn } from "../horn.ts";
import { makePlinth, type Plinth } from "../plinth.ts";
import { makeSector, SECTOR_BUILDERS, type Sector } from "../sectors/index.ts";
import type { FieldLayout } from "./layout.ts";
import { makePods, type FieldPods } from "./pods.ts";

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const rad = THREE.MathUtils.degToRad;

/** Built ground objects and board coordinate/elevation queries for the arena field. */
export interface FieldGround {
  readonly hexes: readonly BoardHex[];
  readonly byKey: ReadonlyMap<string, BoardHex>;
  readonly sectors: ReadonlyMap<SectorId, Sector>;
  readonly plinth: Plinth;
  readonly mirror: LocalMirror | null;
  readonly cornucopia: Horn;
  readonly pods: FieldPods;
  hexAt(x: number, z: number): string | null;
  landAt(x: number, z: number): number;
  heightAt(x: number, z: number): number;
  standAt(x: number, z: number, r?: number): number;
  slotPoint(hexKey: string, slot: SlotIndex): THREE.Vector3;
  cornerPoint(hexKey: string, corner: CornerIndex): THREE.Vector3;
}

/** Builds the 37-hex board, six biome sectors, Cornucopia plinth, horn, and loot pods. */
export function buildFieldGround(params: {
  readonly layout: FieldLayout;
  readonly focus: readonly SectorId[];
  readonly alphaToCoverage: boolean | undefined;
  readonly scene: THREE.Scene;
  readonly warnings: string[];
}): FieldGround {
  const { layout: L, focus, alphaToCoverage, scene, warnings } = params;
  const S = L.hex.size;
  const hexes = boardHexes(S);
  const byKey = new Map(hexes.map((h) => [h.key, h]));

  function hexAt(x: number, z: number): string | null {
    const fq = ((2 / 3) * x) / S;
    const fr = (-x / 3 + (Math.sqrt(3) / 3) * z) / S;
    const fs = -fq - fr;
    let q = Math.round(fq);
    let r = Math.round(fr);
    const s = Math.round(fs);
    const dq = Math.abs(q - fq);
    const dr = Math.abs(r - fr);
    const ds = Math.abs(s - fs);
    if (dq > dr && dq > ds) q = -r - s;
    else if (dr > ds) r = -q - s;
    const k = key(q, r);
    return byKey.has(k) ? k : null;
  }

  // ---------- the six sectors ----------
  const sectors = new Map<SectorId, Sector>();
  SECTORS.forEach((id, i) => {
    const spec = L.sectors[id];
    const wanted = focus.includes(id);
    const have = spec.kind in SECTOR_BUILDERS;
    if (wanted && !have) warnings.push(`sector ${id}: there is no sector "${spec.kind}" yet; it stands in as plain ground`);
    const biome = wanted && have ? spec : { kind: "plain", stands: spec.kind };
    const cwId = SECTORS[(i + 1) % 6] as SectorId;
    const ccwId = SECTORS[(i + 5) % 6] as SectorId;
    const sector = makeSector({
      id,
      axis: SECTOR_AXIS[id],
      size: S,
      seed: L.seed * 13 + i * 7,
      biome,
      hexes: sectorHexes(hexes, id),
      neighbours: { cw: L.sectors[cwId].kind, ccw: L.sectors[ccwId].kind },
      paving: { ...L.paving, seed: 31 + L.seed },
      ...(alphaToCoverage !== undefined ? { alphaToCoverage } : {}),
    });
    sector.group.name = `sector ${id} (${sector.name})`;
    standStill(sector.group);
    scene.add(sector.group);
    sectors.set(id, sector);
  });

  // ---------- the Cornucopia's floor ----------
  const { inset: floorInset, ...floorSpec } = L.cornucopia.floor ?? {};
  const plinth = makePlinth({
    centre: [0, 0],
    seed: 31 + L.seed,
    ...floorSpec,
    outline: hexOutline(S - ((floorInset ?? L.hex.border.width / 2) * 2) / Math.sqrt(3)),
  });
  scene.add(plinth.group);
  const mirror = plinth.mirror;

  function landAt(x: number, z: number): number {
    const k = hexAt(x, z);
    if (!k || k === CORNUCOPIA) return 0;
    const cell = byKey.get(k);
    if (!cell?.sector) return 0;
    return sectors.get(cell.sector)!.heightAt(x, z);
  }
  const heightAt = (x: number, z: number): number => (hexAt(x, z) === CORNUCOPIA ? plinth.heightAt(x, z) : landAt(x, z));
  const standAt = (x: number, z: number, r = L.orb.radius): number => {
    let y = heightAt(x, z);
    for (let i = 0; i < 6; i++) y = Math.max(y, heightAt(x + Math.cos(i * 1.0472) * r * 0.8, z + Math.sin(i * 1.0472) * r * 0.8));
    return y;
  };
  const slotPoint = (k: string, slot: SlotIndex): THREE.Vector3 => {
    const c = byKey.get(k)!.centre;
    const [x, z] = slotOffset(slot, S);
    return V(c[0] + x, standAt(c[0] + x, c[1] + z), c[1] + z);
  };
  const cornerPoint = (k: string, corner: CornerIndex): THREE.Vector3 => {
    const c = byKey.get(k)!.centre;
    const [x, z] = cornerOffset(corner, S);
    return V(c[0] + x, standAt(c[0] + x, c[1] + z), c[1] + z);
  };

  // ---------- the horn and pods ----------
  const cornucopia = (() => {
    const C = L.cornucopia;
    const bearing = C.corner != null ? 60 * C.corner : 30 + 60 * ((C.faces ?? 5) - 1);
    const grow = C.size === "max";
    const horn = makeHorn({ size: slotSize(S) * Math.sqrt(3) * (grow ? 0.9 : (C.size as number)), seed: L.seed, glow: C.glow });
    const turn = rad(bearing + 180);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    horn.group.rotation.y = turn;
    const fit = fitInSlot(horn.footprint.map(([x, z]): [number, number] => [x * cos + z * sin, -x * sin + z * cos]), S, { margin: C.margin, grow });
    if (grow) horn.setSize(horn.reach.along * 2 * fit.scale);
    horn.group.position.set(fit.shift[0], plinth.height, fit.shift[1]);
    if (!grow && fit.slack < -1e-3) warnings.push(`cornucopia: it reaches ${(-fit.slack).toFixed(2)} m out of the centre slot`);
    scene.add(horn.group);
    mirror?.show(horn.group);
    return horn;
  })();

  const pods = makePods({
    size: L.pods.size,
    seed: L.seed,
    hexes,
    hexSize: S,
    heightAt: (x, z) => standAt(x, z, L.pods.size * 0.35),
    onShown: (pod, hex, on) => {
      if (hex === CORNUCOPIA) mirror?.show(pod.group, on);
    },
  });
  scene.add(pods.group);
  pods.set({ [CORNUCOPIA]: L.pods.corners });

  return { hexes, byKey, sectors, plinth, mirror, cornucopia, pods, hexAt, landAt, heightAt, standAt, slotPoint, cornerPoint };
}
