import * as THREE from "three";
import { rng } from "../../../stage/kit/rng.ts";
import type { CrackledMaps } from "../../../stage/kit/textures.ts";
import { createPodMaterials } from "./pod/materials.ts";
import { buildHaloGeometry, buildPodShells, buildSlitGeometry, LIFT, SEAT, WELL } from "./pod/parts.ts";

/**
 * Loot pod: patinated bronze capsule with gold seams, a domed lid that lifts straight up, and a glowing front slit
 * and inner well. Authored 1 design unit tall on y = 0 facing +z, scaled to `size` metres.
 */

/** Optional palette overrides for a loot pod. */
export interface PodColors {
  readonly bronze?: readonly [number, number, number];
  readonly gold?: readonly [number, number, number];
  readonly lamp?: THREE.ColorRepresentation;
}

/** Configuration options for `makePod`. */
export interface PodOptions {
  /** Pod height in metres when closed. */
  readonly size?: number;
  readonly seed?: number;
  /** Start open when true. */
  readonly open?: boolean;
  /** Add local point lights for the slit and well (set false when placing many pods). */
  readonly light?: boolean;
  /** Emissive brightness multiplier for the slit and interior light. */
  readonly glow?: number;
  /** Shared `patinaBronze()` maps; when supplied, the caller owns their disposal. */
  readonly skin?: CrackledMaps | null;
  readonly colors?: PodColors;
}

/** Animated patinated-bronze loot pod prop with open/close control and disposal. */
export interface Pod {
  readonly group: THREE.Group;
  readonly size: THREE.Vector3;
  readonly mount: "table";
  readonly lid: THREE.Group;
  /** Top centre of the closed lid in group coordinates (metres), where a parachute attaches. */
  readonly crown: THREE.Vector3;
  /** Current opening fraction (0 closed .. 1 open). */
  readonly open: number;
  /** True while open or opening. */
  readonly opening: boolean;
  /** Command the lid open or shut, optionally snapping immediately. */
  setOpen(on: boolean, atOnce?: boolean): void;
  /** Toggles open/shut; returns the new target state. */
  act(): boolean;
  update(dt: number): void;
  dispose(): void;
}

const smoother = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** Builds a machined patinated-bronze loot pod of height `size` metres. */
export function makePod({
  size = 0.9,
  seed = 1,
  open = false,
  light = true,
  glow = 1,
  skin = null,
  colors: { bronze = [64, 45, 26] as const, gold = [220, 162, 68] as const, lamp = "#ffab3d" } = {},
}: PodOptions = {}): Pod {
  const r = rng(seed * 7 + 3);
  const { body: bodyGeo, lid: lidGeo } = buildPodShells(r);
  const { bronzeMat, coreMat, lampColor, slitMat, wellMat, beamGain, beamMat, haloGain, haloMat, all, ownedTextures } =
    createPodMaterials({ seed, skin, bronze, gold, lamp });

  // Assembly
  const built = new THREE.Group();
  built.add(new THREE.Mesh(bodyGeo.plates, bronzeMat), new THREE.Mesh(bodyGeo.core, coreMat));
  const lid = new THREE.Group();
  lid.name = "pod-lid";
  const collarGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.056, 48, 1, true).translate(0, -0.022, 0);
  lid.add(new THREE.Mesh(lidGeo.plates, bronzeMat), new THREE.Mesh(lidGeo.core, coreMat), new THREE.Mesh(collarGeo, coreMat));
  built.add(lid);

  const slit = new THREE.Mesh(buildSlitGeometry(), slitMat);
  slit.name = "pod-slit";

  const wellGeo = new THREE.CircleGeometry(WELL.radius - 0.004, 40).rotateX(-Math.PI / 2).translate(0, WELL.floor + 0.012, 0);
  const well = new THREE.Mesh(wellGeo, wellMat);
  const beamGeo = new THREE.CylinderGeometry(0.2, 0.2, 1, 40, 1, true).translate(0, 0.5, 0);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.name = "pod-beam";
  beam.position.y = WELL.floor + 0.02;
  beam.renderOrder = 4;

  const halo = new THREE.Mesh(buildHaloGeometry(), haloMat);
  halo.name = "pod-halo";
  halo.renderOrder = 3;
  built.add(slit, well, beam, halo);

  const k = size * size;
  const slitLight = light ? new THREE.PointLight(lampColor, 0, 0.5 * size, 2) : null;
  const wellLight = light ? new THREE.PointLight(lampColor, 0, 1.4 * size, 2) : null;
  if (slitLight && wellLight) {
    slitLight.position.set(0, 0.67, 0.3);
    wellLight.position.set(0, 0.64, 0);
    built.add(slitLight, wellLight);
  }

  let want = open ? 1 : 0;
  let now = want;
  let pulse = 0;
  function pose(): void {
    const e = smoother(now);
    lid.position.y = SEAT + LIFT * e;
    beam.scale.y = Math.max(0.001, lid.position.y + 0.006 - beam.position.y);
    beam.visible = e > 0.01;
    const breath = 1 + 0.06 * Math.sin(pulse * 1.7);
    beamGain.value = 1.3 * e * breath * glow;
    slitMat.color.copy(lampColor).multiplyScalar((5 + 3 * e) * breath * glow);
    haloGain.value = (0.5 + 0.25 * e) * breath * glow;
    wellMat.color.copy(lampColor).multiplyScalar((0.4 + 5 * e) * glow);
    if (slitLight && wellLight) {
      slitLight.intensity = 0.03 * k * (1 + e) * breath * glow;
      wellLight.intensity = 0.7 * k * e * breath * glow;
    }
  }
  pose();

  const made = finish(built, size, all, ownedTextures);
  for (const m of [slit, well]) m.castShadow = m.receiveShadow = false;

  return {
    ...made,
    mount: "table",
    lid,
    crown: new THREE.Vector3(0, size, 0),
    get open() { return now; },
    get opening() { return want > 0.5; },
    setOpen(on, atOnce = false) {
      want = on ? 1 : 0;
      if (atOnce) {
        now = want;
        pose();
      }
    },
    act() {
      want = want > 0.5 ? 0 : 1;
      return want > 0.5;
    },
    update(dt) {
      pulse += dt;
      if (now !== want) now = want > now ? Math.min(want, now + dt / 1.8) : Math.max(want, now - dt / 1.4);
      pose();
    },
  };
}

function finish(
  built: THREE.Group,
  size: number,
  materials: readonly THREE.Material[],
  textures: readonly THREE.Texture[],
): { group: THREE.Group; size: THREE.Vector3; dispose(): void } {
  const group = new THREE.Group();
  group.name = "pod";
  built.scale.setScalar(size);
  group.add(built);
  built.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) o.castShadow = o.receiveShadow = true;
  });
  return {
    group,
    size: new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3()),
    dispose() {
      built.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
      });
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
