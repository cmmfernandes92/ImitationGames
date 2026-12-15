import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry } from 'three';

/** One upright strip standing in the space. */
export interface StandingQuad {
  /** Where its foot is. */
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  /** 0..1, unique enough. */
  seed: number;
  /** Which set the strip belongs to, for shaders that treat sets differently (default 0). */
  group?: number;
}

/**
 * Geometry for many upright strips in one draw call. Each instance is a unit
 * quad (x in -0.5..0.5, y in 0..1); STANDING_QUAD_GLSL turns it to face the
 * camera about the vertical and stands it on its foot.
 */
export function standingQuads(quads: readonly StandingQuad[]): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const foot = new Float32Array(quads.length * 3);
  const size = new Float32Array(quads.length * 2);
  const seed = new Float32Array(quads.length);
  const group = new Float32Array(quads.length);
  quads.forEach((q, i) => {
    foot.set([q.x, q.y, q.z], i * 3);
    size.set([q.width, q.height], i * 2);
    seed[i] = q.seed;
    group[i] = q.group ?? 0;
  });
  geometry.setAttribute('aFoot', new InstancedBufferAttribute(foot, 3));
  geometry.setAttribute('aSize', new InstancedBufferAttribute(size, 2));
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 1));
  geometry.setAttribute('aGroup', new InstancedBufferAttribute(group, 1));
  geometry.instanceCount = quads.length;
  return geometry;
}

/** Vertex-stage helper: the world position of this vertex of a standing quad. */
export const STANDING_QUAD_GLSL = /* glsl */ `
in vec3 aFoot;
in vec2 aSize;
in float aSeed;
in float aGroup;

vec3 standingQuad() {
  vec2 toEye = cameraPosition.xz - aFoot.xz;
  vec2 side = normalize(vec2(toEye.y, -toEye.x) + 1e-5);
  return aFoot + vec3(side.x, 0.0, side.y) * position.x * aSize.x + vec3(0.0, position.y * aSize.y, 0.0);
}
`;
