import { BufferAttribute, ExtrudeGeometry, Matrix4, Shape, type BufferGeometry } from 'three';

export interface ArchOpening {
  /** Centre of the opening along the wall, measured from the wall's centre. */
  offset: number;
  width: number;
  /** Height at which the arch springs from its piers. */
  spring: number;
  /** A pointed (equilateral) arch instead of a round one. */
  pointed?: boolean;
}

export interface ArchSlabSpec {
  width: number;
  height: number;
  depth: number;
  openings: readonly ArchOpening[];
  /** Where the middle of the wall's foot stands. */
  position: [x: number, z: number];
  /** Rotation about the vertical, in radians. 0 = the wall faces +z. */
  yaw?: number;
}

const ARC_SEGMENTS = 20;

/**
 * A monumental slab with arched openings (round or pointed) cut through it, standing on the
 * floor. Extruded from one outline, so its uv are already in metres. On its two
 * great faces the uv run from a corner and `aFace` holds the wall's size (see
 * slab.ts); the walls of its thickness carry no face size.
 */
export function archSlab(spec: ArchSlabSpec): BufferGeometry {
  const half = spec.width / 2;
  const outline = new Shape();
  outline.moveTo(-half, 0);
  outline.lineTo(-half, spec.height);
  outline.lineTo(half, spec.height);
  outline.lineTo(half, 0);
  // Back along the foot from right to left, stepping up and over each opening.
  for (const opening of [...spec.openings].sort((a, b) => b.offset - a.offset)) {
    const radius = opening.width / 2;
    outline.lineTo(opening.offset + radius, 0);
    outline.lineTo(opening.offset + radius, opening.spring);
    if (opening.pointed) {
      // Two arcs, each struck from the opposite springing point, meeting at the apex.
      outline.absarc(opening.offset - radius, opening.spring, opening.width, 0, Math.PI / 3, false);
      outline.absarc(opening.offset + radius, opening.spring, opening.width, (Math.PI * 2) / 3, Math.PI, false);
    } else {
      outline.absarc(opening.offset, opening.spring, radius, 0, Math.PI, false);
    }
    outline.lineTo(opening.offset - radius, 0);
  }
  outline.closePath();

  const geometry = new ExtrudeGeometry(outline, { depth: spec.depth, bevelEnabled: false, curveSegments: ARC_SEGMENTS });
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const faceSize = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(normal.getZ(i)) < 0.9) continue;
    uv.setX(i, uv.getX(i) + half);
    faceSize.set([spec.width, spec.height], i * 2);
  }
  geometry.setAttribute('aFace', new BufferAttribute(faceSize, 2));
  geometry.translate(0, 0, -spec.depth / 2);
  geometry.applyMatrix4(new Matrix4().makeRotationY(spec.yaw ?? 0).setPosition(spec.position[0], 0, spec.position[1]));
  return geometry;
}
