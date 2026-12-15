import { BoxGeometry, BufferAttribute, Euler, Matrix4, Quaternion, Vector3, type BufferGeometry, type Vector3Tuple } from 'three';

export interface SlabSpec {
  /** Width (x), height (y), depth (z) in metres, before rotation. */
  size: Vector3Tuple;
  /** Centre of the slab. */
  position: Vector3Tuple;
  /** Euler angles in radians, applied in YXZ order (yaw first). */
  rotation?: Vector3Tuple;
  /** Scale of the top face against the bottom: below 1 tapers the slab into a shard. */
  taper?: number;
  /** Sideways shift of the top face in metres: a leaning, sheared block. */
  shear?: [x: number, z: number];
}

// BoxGeometry lays its 24 vertices out face by face: +x, -x, +y, -y, +z, -z.
const FACE_AXES: readonly (readonly [u: 0 | 1 | 2, v: 0 | 1 | 2])[] = [
  [2, 1],
  [2, 1],
  [0, 2],
  [0, 2],
  [0, 1],
  [0, 1],
];

/**
 * A box, optionally tapered or sheared, placed in the world. Its uv run in metres from a corner of
 * each face, and `aFace` holds that face's size, so a shader knows how far a point is from an edge.
 */
export function slab(spec: SlabSpec): BufferGeometry {
  const [w, h, d] = spec.size;
  const box = new BoxGeometry(w, h, d);
  const uv = box.getAttribute('uv');
  const faceSize = new Float32Array(uv.count * 2);
  for (let face = 0; face < 6; face++) {
    const [ua, va] = FACE_AXES[face]!;
    for (let i = face * 4; i < face * 4 + 4; i++) {
      uv.setXY(i, uv.getX(i) * spec.size[ua], uv.getY(i) * spec.size[va]);
      faceSize.set([spec.size[ua], spec.size[va]], i * 2);
    }
  }
  box.setAttribute('aFace', new BufferAttribute(faceSize, 2));
  const geometry = box.toNonIndexed();
  box.dispose();

  const taper = spec.taper ?? 1;
  const [shearX, shearZ] = spec.shear ?? [0, 0];
  if (taper !== 1 || shearX !== 0 || shearZ !== 0) {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) <= 0) continue;
      position.setX(i, position.getX(i) * taper + shearX);
      position.setZ(i, position.getZ(i) * taper + shearZ);
    }
    geometry.computeVertexNormals();
  }

  const [rx, ry, rz] = spec.rotation ?? [0, 0, 0];
  const rotation = new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ'));
  geometry.applyMatrix4(new Matrix4().compose(new Vector3(...spec.position), rotation, new Vector3(1, 1, 1)));
  return geometry;
}
