import type { BufferGeometry } from 'three';

/** What a piece of the space is made of, once it is solid. The matter shader reads the same numbers. */
export const PieceKind = {
  /** Dark iridescent stone: arches, slabs, beams, shards. */
  Stone: 0,
  /** A wall of server racks: units, vents and status lights. */
  Rack: 1,
  /** A surface that gives light: ceiling panels. */
  Emitter: 2,
} as const;
export type PieceKind = (typeof PieceKind)[keyof typeof PieceKind];

/**
 * One piece of architecture, already placed in the world. Pieces are the unit
 * of materialisation: each is computed into existence on its own beat.
 */
export interface Piece {
  /** World space, with uv in metres along each face and `aFace`, the size of that face (0 where unknown). */
  geometry: BufferGeometry;
  kind: PieceKind;
  /** 0..1, unique enough: decides when this piece materialises and how it glitches. */
  seed: number;
}
