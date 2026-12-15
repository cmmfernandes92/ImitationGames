/**
 * Camera presets, minimap metadata, and screen-size/distance detail tiers for the arena field.
 */
import type { SectorId } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { SECTOR_COMPASS_NAMES, sectorHexes, type BoardHex } from "../../../board/geometry.ts";
import { COLOURS, type Sector } from "../sectors/index.ts";
import type { FieldLayout } from "./layout.ts";
import type { FieldContext, FieldHome, FieldMap, FieldOrbEntry, FieldShot } from "./types.ts";

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const rad = THREE.MathUtils.degToRad;

/** Camera rig and minimap descriptors built for the arena field. */
export interface FieldViews {
  readonly home: FieldHome;
  readonly shots: Readonly<Record<string, () => FieldShot>>;
  look(hexKey: string): FieldShot;
  readonly map: FieldMap;
}

/** Builds the field's home camera view, named shots, hex lookup shot, and minimap metadata. */
export function buildFieldViews(params: {
  readonly layout: FieldLayout;
  readonly hexes: readonly BoardHex[];
  readonly byKey: ReadonlyMap<string, BoardHex>;
  readonly focus: readonly SectorId[];
  readonly skyDir: THREE.Vector3;
  readonly heightAt: (x: number, z: number) => number;
}): FieldViews {
  const { layout: L, hexes, byKey, focus, skyDir, heightAt } = params;
  const S = L.hex.size;

  const lead = focus.length === 6 ? null : (focus[0] ?? null);
  const leadHexes = lead ? sectorHexes(hexes, lead) : null;
  const centroid = (list: readonly BoardHex[]): THREE.Vector3 =>
    list.reduce((m, h) => m.add(V(h.centre[0], 0, h.centre[1])), V(0, 0, 0)).multiplyScalar(1 / list.length);
  const out = leadHexes ? centroid(leadHexes).normalize() : V(0, 0, 1);
  const aside = V(-out.z, 0, out.x);
  const homeBase = leadHexes
    ? { position: out.clone().multiplyScalar(-S * 3.2).addScaledVector(aside, S * 1.2).setY(S * 3.4), target: centroid(leadHexes).multiplyScalar(0.75).setY(1) }
    : { position: V(S * 2.6, S * 7.2, S * 8.6), target: V(0, 0, 0) };
  const home: FieldHome = {
    ...homeBase,
    fov: L.camera.fov,
    limits: { minDistance: 1.2, maxDistance: S * 16, minPolarAngle: 0.05, maxPolarAngle: 1.52, ...L.camera.limits },
  };
  const ofRole = (role: "landmark" | "middle" | "inner"): BoardHex[] => leadHexes?.filter((h) => h.role === role) ?? [];
  const lift = (v: THREE.Vector3, y: number): THREE.Vector3 => v.clone().setY(heightAt(v.x, v.z) + y);
  const shots: Record<string, () => FieldShot> = leadHexes
    ? {
        sector: () => {
          const c = centroid(leadHexes);
          return { position: c.clone().addScaledVector(out, S * 3.4).addScaledVector(aside, -S * 0.8).setY(S * 3.1), target: c.clone().addScaledVector(out, -S * 0.6).setY(0.5), time: 1.6 };
        },
        horn: () => {
          const p = out.clone().multiplyScalar(S * 0.62).addScaledVector(aside, S * 0.12).setY(0.55);
          return { position: p, target: centroid(ofRole("landmark")).setY(1.6), time: 1.5 };
        },
        landmark: () => {
          const m = centroid(ofRole("middle"));
          return { position: lift(m.clone().addScaledVector(aside, S * 0.25), 1.3), target: lift(centroid(ofRole("landmark")), 1.8), time: 1.5 };
        },
        middle: () => {
          const m = centroid(ofRole("middle"));
          return { position: m.clone().addScaledVector(aside, -S * 1.6).addScaledVector(out, -S * 0.5).setY(S * 1.5), target: m.clone().setY(0.3), time: 1.5 };
        },
        inner: () => {
          const c = centroid(ofRole("inner"));
          return { position: c.clone().multiplyScalar(0.15).addScaledVector(aside, S * 1.1).setY(S * 0.75), target: c.clone().setY(0.2), time: 1.5 };
        },
        above: () => {
          const c = centroid(leadHexes);
          return { position: c.clone().setY(S * 6.4).add(V(0, 0, 0.01)), target: c, time: 1.4 };
        },
      }
    : {
        above: () => ({ position: V(0, S * 13, 0.01), target: V(0, 0, 0), time: 1.4 }),
        ...(L.screen && {
          sunward: () => {
            const d = skyDir.clone().setY(0).normalize();
            return { position: d.clone().multiplyScalar(-S * 4.6).setY(S * 1.15), target: d.clone().multiplyScalar(S * 4).setY(S * 1.25), time: 1.8 };
          },
        }),
      };
  const look = (k: string): FieldShot => {
    const c = byKey.get(k)!.centre;
    return { position: V(c[0], heightAt(c[0], c[1]) + S * 1.9, c[1] + S * 1.75), target: V(c[0], heightAt(c[0], c[1]), c[1] - S * 0.05), time: 1.2 };
  };

  const map: FieldMap = {
    size: S,
    cells: hexes.map((h) => ({
      key: h.key,
      centre: h.centre,
      group: h.sector ?? "C",
      colour: h.sector ? (COLOURS[L.sectors[h.sector].kind] ?? COLOURS.plain!) : "#c9a54a",
      label: h.sector ? `${h.key} · ${SECTOR_COMPASS_NAMES[h.sector]}: ${L.sectors[h.sector].kind}, ${h.role}` : `${h.key} · the Cornucopia`,
    })),
    marked: focus.length === 6 ? [] : hexes.filter((h) => !h.sector || focus.includes(h.sector)).map((h) => h.key),
  };

  return { home, shots, look, map };
}

/** Creates the per-frame detail-tier updater for minor foliage layers and orb sphere LODs. */
export function createDetailTiers(params: {
  readonly ctx: FieldContext;
  readonly layout: FieldLayout;
  readonly sectors: ReadonlyMap<SectorId, Sector>;
  readonly byKey: ReadonlyMap<string, BoardHex>;
  readonly orbs: ReadonlyMap<string, FieldOrbEntry>;
  readonly orbSpheres: readonly THREE.SphereGeometry[];
}): (camera: THREE.Camera, height: number) => number {
  const { ctx, layout: L, sectors, byKey, orbs, orbSpheres } = params;
  const T = L.tiers;
  const minors: { at: THREE.Vector3; layer: THREE.Group; on: boolean }[] = [];
  for (const s of sectors.values()) {
    for (const [k, h] of s.hexes) {
      if (h.layers?.minor) {
        const c = byKey.get(k)!.centre;
        minors.push({ at: V(c[0], 0, c[1]), layer: h.layers.minor, on: h.layers.minor.visible });
      }
    }
  }

  return function tier(camera: THREE.Camera, height: number): number {
    const eye = camera.position;
    let moved = false;
    for (const m of minors) {
      const d = T.minor == null ? 0 : eye.distanceTo(m.at);
      const on = T.minor == null || (m.on ? d < T.minor + T.margin : d < T.minor - T.margin);
      if (on !== m.on) {
        m.on = m.layer.visible = on;
        moved = true;
      }
    }
    if (moved) ctx.invalidateShadows();
    const fov = "fov" in camera && typeof camera.fov === "number" ? camera.fov : L.camera.fov;
    const perMetre = height / 2 / Math.tan(rad(fov) / 2);
    let biggest = 0;
    for (const o of orbs.values()) {
      const px = (L.orb.radius * perMetre) / Math.max(0.05, eye.distanceTo(o.orb.group.position));
      biggest = Math.max(biggest, px);
      const sphere = orbSpheres[px > T.orb.full ? 0 : px > T.orb.mid ? 1 : 2]!;
      if (o.orb.body.geometry !== sphere) o.orb.body.geometry = sphere;
    }
    return biggest;
  };
}
