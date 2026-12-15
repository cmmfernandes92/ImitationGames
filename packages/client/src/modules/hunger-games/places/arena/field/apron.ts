import * as THREE from "three";
import { honedStone, type HonedOptions } from "../../../../../stage/kit/textures.ts";
import { ARENA_DEFAULTS } from "../../../layout.ts";

/**
 * Circular white-marble apron surrounding the arena board out to the force-field dome's edge, with the board's
 * zigzag outline cut out of its centre and a straight vertical rim.
 */

export interface ApronStoneOptions extends HonedOptions {
  /** Metres per texture repeat. */
  readonly tile?: number;
  /** Vertical rim depth below the top surface (metres). */
  readonly depth?: number;
  readonly color?: THREE.ColorRepresentation;
  readonly rough?: number;
}

export interface ApronOptions {
  /** Board outer perimeter loop `[[x, z], …]` in metres. */
  readonly loop: readonly (readonly [number, number])[];
  /** Outer circle radius in metres. */
  readonly radius: number;
  readonly stone?: ApronStoneOptions;
}

export interface Apron {
  readonly group: THREE.Group;
  dispose(): void;
}

const marble = ARENA_DEFAULTS.materials.marble as {
  readonly tint: readonly [number, number, number];
  readonly seed: number;
  readonly mottle: number;
  readonly speckle: number;
  readonly veins: number;
  readonly relief: number;
  readonly rough: number;
};

/** Builds the circular white-marble apron plate and vertical rim around the arena board. */
export function makeApron({ loop, radius, stone = {} }: ApronOptions): Apron {
  const O = {
    tint: marble.tint,
    seed: marble.seed,
    mottle: marble.mottle,
    speckle: marble.speckle,
    veins: marble.veins,
    relief: marble.relief,
    size: 1024,
    tile: 15,
    depth: 2.6,
    color: "#d9d6d1" as THREE.ColorRepresentation,
    rough: 0.34,
    ...stone,
  };
  const group = new THREE.Group();
  group.name = "apron";
  const tex = honedStone({
    size: O.size,
    tint: O.tint,
    seed: O.seed,
    mottle: O.mottle,
    speckle: O.speckle,
    veins: O.veins,
    relief: O.relief,
  });
  for (const t of [tex.map, tex.rough, tex.normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / O.tile, 1 / O.tile);
    t.anisotropy = 8;
  }
  const material = new THREE.MeshStandardMaterial({
    name: "apron-marble",
    color: O.color,
    map: tex.map,
    roughnessMap: tex.rough,
    normalMap: tex.normal,
    roughness: O.rough,
    metalness: 0,
  });
  material.customProgramCacheKey = () => "apron-marble";
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      "#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0);",
    );
  };
  const shape = new THREE.Shape().absarc(0, 0, radius, 0, Math.PI * 2);
  shape.holes.push(new THREE.Path(loop.map(([x, z]) => new THREE.Vector2(x, -z))));
  const top = new THREE.Mesh(new THREE.ShapeGeometry(shape, 180).rotateX(-Math.PI / 2), material);
  top.position.y = -0.012;
  top.receiveShadow = true;
  top.name = "apron";
  const side = new THREE.CylinderGeometry(radius, radius, O.depth, 180, 1, true);
  const uv = side.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * radius, uv.getY(i) * O.depth);
  const edge = new THREE.Mesh(side, material);
  edge.position.y = -0.012 - O.depth / 2;
  edge.name = "apron edge";
  group.add(top, edge);
  return {
    group,
    dispose() {
      top.geometry.dispose();
      side.dispose();
      material.dispose();
      for (const t of [tex.map, tex.rough, tex.normal]) t.dispose();
    },
  };
}
