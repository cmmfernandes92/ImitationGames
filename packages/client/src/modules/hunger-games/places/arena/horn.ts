import * as THREE from "three";
import { rng } from "../../../../stage/kit/rng.ts";
import { buildHornBufferGeometry, buildHornGeometry } from "./horn/geometry.ts";
import { buildHornMaterials } from "./horn/materials.ts";
import type { Horn, HornBuffer, HornColors, HornOptions, HornPartName } from "./horn/types.ts";

/**
 * The Cornucopia horn of white and black-gold marble framed in gold ridges: authored 1 unit long along x on y = 0
 * (mouth at -x, curving crescent tail at +x) and scaled to `size` metres.
 */

export type { Horn, HornColors, HornOptions };

/** Builds the Cornucopia marble-and-gold horn of length `size` metres. */
export function makeHorn({
  size = 2.6,
  seed = 1,
  glow = 0,
  light = true,
  twist = 0.68,
  colors: {
    white = [236, 232, 224] as const,
    dark = [20, 28, 24] as const,
    gold = "#d6a23e",
    leaf = [222, 166, 70] as const,
    vein = [170, 136, 88] as const,
    lamp = "#ffab3d",
  } = {},
}: HornOptions = {}): Horn {
  const r = rng(seed * 11 + 7);
  const { parts, mouthCentre: c0, tipCentre: cEnd, lightOrigin, hull } = buildHornGeometry(twist, r);
  const materials = buildHornMaterials(seed, { white, dark, gold, leaf, vein, lamp });
  const { mats, lampColor } = materials;

  const body = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  for (const [name, buf] of Object.entries(parts) as [HornPartName, HornBuffer][]) {
    const g = buildHornBufferGeometry(buf);
    geos.push(g);
    const mesh = new THREE.Mesh(g, mats[name]);
    mesh.name = `horn-${name}`;
    mesh.castShadow = name !== "lining";
    mesh.receiveShadow = true;
    body.add(mesh);
  }
  const inside = light && glow > 0 ? new THREE.SpotLight(lampColor, 0, 1, 0.62, 0.7, 2) : null;
  if (inside) {
    inside.position.copy(lightOrigin);
    inside.target.position.copy(c0).add(new THREE.Vector3(-0.5, -0.1, 0));
    body.add(inside, inside.target);
  }

  const group = new THREE.Group();
  group.name = "cornucopia";
  group.add(body);
  const drawn = new THREE.Box3().setFromObject(body);

  let length = size;
  let lit = glow;
  function setGlow(g: number): void {
    lit = g;
    mats.lining.emissiveIntensity = 0.3 * g;
    if (inside) {
      inside.intensity = 1.1 * length * length * g;
      inside.distance = 4 * length;
    }
  }
  const made: Horn = {
    group,
    mount: "table",
    size: new THREE.Vector3(),
    reach: { along: 0, across: 0 },
    mouth: new THREE.Vector3(),
    tip: new THREE.Vector3(),
    footprint: [],
    setSize(metres) {
      length = metres;
      const k = length / (drawn.max.x - drawn.min.x);
      const dx = -((drawn.max.x + drawn.min.x) / 2) * k;
      body.scale.setScalar(k);
      body.position.set(dx, 0, 0);
      drawn.getSize(made.size).multiplyScalar(k);
      made.reach.along = length / 2;
      made.reach.across = Math.max(-drawn.min.z, drawn.max.z) * k;
      made.mouth.copy(c0).multiplyScalar(k).setX(c0.x * k + dx);
      made.tip.copy(cEnd).multiplyScalar(k).setX(cEnd.x * k + dx);
      made.footprint = hull.map(([x, z]) => [x * k + dx, z * k]);
      setGlow(lit);
      return made;
    },
    setGlow,
    dispose() {
      for (const g of geos) g.dispose();
      materials.dispose();
    },
  };
  return made.setSize(size);
}
