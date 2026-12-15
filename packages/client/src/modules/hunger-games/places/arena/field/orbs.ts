import type { SectorId } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { LOOKS, type Look, type LookId } from "../../../../../cast/looks.ts";
import { makeOrb } from "../../../../../stage/kit/orb.ts";
import type { LocalMirror } from "../../../../../stage/kit/surfaces/local-mirror.ts";
import type { CastSeat } from "../../../../../stage/place.ts";
import { CORNUCOPIA, sectorHexes, type BoardHex } from "../../../board/geometry.ts";
import type { SlotIndex } from "../../../board/recipes/slots.ts";
import type { Sector } from "../sectors/index.ts";
import type { FieldLayout, FieldOrbSpec } from "./layout.ts";
import type { FieldOrbEntry } from "./types.ts";

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const DEFAULT_CAST: readonly LookId[] = ["rose", "jade", "amethyst", "jasper", "pearl", "obsidian", "lapis", "smoky", "larimar", "basalt"];

/** Controller managing tribute orbs, shared LOD sphere geometries, and Cornucopia mirror sync. */
export interface FieldOrbs {
  readonly group: THREE.Group;
  readonly entries: ReadonlyMap<string, FieldOrbEntry>;
  readonly spheres: readonly THREE.SphereGeometry[];
  readonly shown: boolean;
  setOrbs(list: readonly FieldOrbSpec[]): void;
  carry(id: string, x: number, z: number): THREE.Vector3;
  showOrbs(on: boolean): boolean;
  dispose(): void;
}

/** Creates the arena field's tribute orb pool and initializes its layout or preview orbs. */
export function createFieldOrbs(params: {
  readonly layout: FieldLayout;
  readonly cast: readonly CastSeat[] | undefined;
  readonly hexes: readonly BoardHex[];
  readonly byKey: ReadonlyMap<string, BoardHex>;
  readonly focus: readonly SectorId[];
  readonly sectors: ReadonlyMap<SectorId, Sector>;
  readonly mirror: LocalMirror | null;
  readonly scene: THREE.Scene;
  readonly hexAt: (x: number, z: number) => string | null;
  readonly standAt: (x: number, z: number, r?: number) => number;
  readonly slotPoint: (hexKey: string, slot: SlotIndex) => THREE.Vector3;
}): FieldOrbs {
  const { layout: L, cast, hexes, byKey, focus, sectors, mirror, scene, hexAt, standAt, slotPoint } = params;
  const castLooks = new Map<string, Look>((cast ?? []).map((c) => [c.seat.seatId, c.look]));
  const orbs = new Map<string, FieldOrbEntry>();
  const orbGroup = new THREE.Group();
  orbGroup.name = "orbs";
  scene.add(orbGroup);
  const orbSpheres = ([[160, 120], [64, 48], [32, 24]] as const).map(([w, h]) => new THREE.SphereGeometry(1, w, h));

  const lookFor = (id: string, entry: FieldOrbSpec): Look => {
    const found = entry.look ?? castLooks.get(id) ?? (entry.character ? LOOKS[entry.character] : undefined);
    if (!found) throw new Error(`field "${L.name}": no look for orb "${id}"`);
    return found;
  };

  let orbsShown = true;
  let lastOrbs: readonly FieldOrbSpec[] = [];

  function applyOrbs(list: readonly FieldOrbSpec[]): void {
    const next = list
      .filter((o) => o.alive !== false)
      .map((o, i) => {
        const id = o.id ?? `t${i + 1}`;
        return { ...o, id, look: lookFor(id, o) };
      });
    const held = new Set<string>();
    for (const n of next) {
      if (!byKey.has(n.hex)) throw new Error(`board: no hex "${n.hex}" for ${n.id}`);
      if (n.hex === CORNUCOPIA && n.slot === 0) throw new Error(`board: ${n.id} is in the Cornucopia's centre slot, which the horn holds`);
      const at = `${n.hex}/${n.slot}`;
      if (held.has(at)) throw new Error(`board: two orbs in slot ${n.slot} of ${n.hex}`);
      held.add(at);
    }
    for (const [id, o] of orbs) {
      if (next.some((n) => n.id === id && n.look === o.look)) continue;
      orbGroup.remove(o.orb.group);
      o.orb.dispose();
      orbs.delete(id);
    }
    next.forEach((n, i) => {
      let o = orbs.get(n.id);
      if (!o) {
        const orb = makeOrb({
          stone: n.look.stone,
          eyes: n.look.eyes,
          radius: L.orb.radius,
          seed: L.seed + i + 1,
          shadow: false,
          light: false,
          sphere: orbSpheres[2]!,
        });
        orb.body.castShadow = true;
        orbGroup.add(orb.group);
        o = { id: n.id, look: n.look, ...(n.character ? { character: n.character } : {}), orb, hex: n.hex, slot: n.slot, mirrored: false };
        orbs.set(n.id, o);
      }
      o.hex = n.hex;
      o.slot = n.slot;
      const at = slotPoint(n.hex, n.slot);
      o.orb.group.position.copy(at);
      o.orb.lookAt(V(0, at.y + L.orb.radius * 1.1, 0));
      o.mirrored = n.hex === CORNUCOPIA;
      mirror?.show(o.orb.group, o.mirrored);
    });
    for (const h of hexes) {
      if (!h.sector) continue;
      sectors.get(h.sector)!.setTaken(h.key, next.filter((n) => n.hex === h.key && orbsShown).map((n) => n.slot));
    }
  }

  function carry(id: string, x: number, z: number): THREE.Vector3 {
    const o = orbs.get(id);
    if (!o) throw new Error(`field "${L.name}": no orb "${id}" to carry`);
    o.orb.group.position.set(x, standAt(x, z), z);
    const on = hexAt(x, z) === CORNUCOPIA;
    if (mirror && o.mirrored !== on) {
      o.mirrored = on;
      mirror.show(o.orb.group, on);
    }
    return o.orb.group.position;
  }

  function showOrbs(on: boolean): boolean {
    orbsShown = !!on;
    orbGroup.visible = orbsShown;
    applyOrbs(lastOrbs);
    return orbsShown;
  }

  const autoOrbs = (): FieldOrbSpec[] => {
    const list: FieldOrbSpec[] = [];
    let c = 0;
    const add = (hex: string, slot: SlotIndex): void => {
      if (cast && cast.length) {
        const pick = cast[c++ % cast.length]!;
        list.push({ id: `o${list.length + 1}`, look: pick.look, hex, slot });
      } else {
        list.push({ id: `o${list.length + 1}`, character: DEFAULT_CAST[c++ % DEFAULT_CAST.length]!, hex, slot });
      }
    };
    for (const s of [1, 2, 3, 4, 5, 6] as const) add(CORNUCOPIA, s);
    for (const id of focus) {
      const sec = sectorHexes(hexes, id);
      for (const h of sec) {
        if (h.role === "inner") add(h.key, 0);
        if (h.role === "middle") add(h.key, 0);
        if (h.role === "landmark") {
          add(h.key, 0);
          if (h.inward) add(h.key, h.inward.slot);
        }
      }
    }
    return list;
  };

  lastOrbs = L.orbs === "auto" ? autoOrbs() : L.orbs;
  applyOrbs(lastOrbs);

  const setOrbs = (list: readonly FieldOrbSpec[]): void => {
    lastOrbs = list;
    applyOrbs(list);
  };

  return {
    group: orbGroup,
    entries: orbs,
    spheres: orbSpheres,
    get shown() { return orbsShown; },
    setOrbs,
    carry,
    showOrbs,
    dispose() {
      for (const o of orbs.values()) o.orb.dispose();
      for (const g of orbSpheres) g.dispose();
    },
  };
}
