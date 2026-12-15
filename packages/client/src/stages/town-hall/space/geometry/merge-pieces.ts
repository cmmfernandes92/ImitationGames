import { BufferAttribute, BufferGeometry, EdgesGeometry } from 'three';
import type { Piece } from './piece.ts';

/** Faces of the pieces as one geometry, and their hard edges as line segments. Both carry each piece's seed. */
export interface MergedPieces {
  faces: BufferGeometry;
  edges: BufferGeometry;
}

/** Creases sharper than this count as an edge: a box's corners and an arch's outline, not the facets of its curve. */
const EDGE_ANGLE = 28;

function constant(count: number, value: number): Float32Array {
  return new Float32Array(count).fill(value);
}

function concat(chunks: readonly ArrayLike<number>[]): Float32Array {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Merge pieces into two draw calls for one state of the space. The pieces'
 * own geometries are disposed: they were only ever a way to build this.
 */
export function mergePieces(pieces: readonly Piece[]): MergedPieces {
  const position: ArrayLike<number>[] = [];
  const normal: ArrayLike<number>[] = [];
  const uv: ArrayLike<number>[] = [];
  const face: ArrayLike<number>[] = [];
  const seed: Float32Array[] = [];
  const kind: Float32Array[] = [];
  const edgePosition: ArrayLike<number>[] = [];
  const edgeSeed: Float32Array[] = [];

  for (const piece of pieces) {
    const g = piece.geometry.index ? piece.geometry.toNonIndexed() : piece.geometry;
    const count = g.getAttribute('position').count;
    position.push(g.getAttribute('position').array);
    normal.push(g.getAttribute('normal').array);
    uv.push(g.getAttribute('uv').array);
    face.push(g.getAttribute('aFace').array);
    seed.push(constant(count, piece.seed));
    kind.push(constant(count, piece.kind));

    const edges = new EdgesGeometry(g, EDGE_ANGLE);
    const edgePoints = edges.getAttribute('position');
    edgePosition.push(edgePoints.array);
    edgeSeed.push(constant(edgePoints.count, piece.seed));
    edges.dispose();
    if (g !== piece.geometry) g.dispose();
    piece.geometry.dispose();
  }

  const faces = new BufferGeometry();
  faces.setAttribute('position', new BufferAttribute(concat(position), 3));
  faces.setAttribute('normal', new BufferAttribute(concat(normal), 3));
  faces.setAttribute('uv', new BufferAttribute(concat(uv), 2));
  faces.setAttribute('aFace', new BufferAttribute(concat(face), 2));
  faces.setAttribute('aSeed', new BufferAttribute(concat(seed), 1));
  faces.setAttribute('aKind', new BufferAttribute(concat(kind), 1));

  const edges = new BufferGeometry();
  edges.setAttribute('position', new BufferAttribute(concat(edgePosition), 3));
  edges.setAttribute('aSeed', new BufferAttribute(concat(edgeSeed), 1));
  return { faces, edges };
}
