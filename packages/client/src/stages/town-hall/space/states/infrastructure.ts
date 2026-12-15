import { PieceKind, type Piece } from '../geometry/piece.ts';
import { slab } from '../geometry/slab.ts';
import { createRng, type Rng } from '../../util/rng.ts';

// The data hall is a grid of rack blocks. The widest aisle runs along z through the ring.
const AISLE_HALF_WIDTH = 7.5;
const RACK_DEPTH = 3.2;
const SIDE_AISLE = 5;
const ROWS_PER_SIDE = 3;
const BLOCK_LENGTH = 14;
const BLOCK_PITCH = 16.5; // a cross-aisle between blocks
const BLOCKS = { first: -6, last: 3 };
const TIER_HEIGHT = 3.24 * 4; // four tiers of twelve units (see shadeRack)
const DECK = 1.4; // the ceiling structure between two levels
/** Levels of racks: the rows along the main aisle climb out of sight, the rows behind them stop lower. */
const LEVELS = { aisle: 5, behind: 2 };
const HALL_HALF_WIDTH = AISLE_HALF_WIDTH + ROWS_PER_SIDE * (RACK_DEPTH + SIDE_AISLE);

function rowX(side: number, row: number): number {
  return side * (AISLE_HALF_WIDTH + RACK_DEPTH / 2 + row * (RACK_DEPTH + SIDE_AISLE));
}

function levelFloor(level: number): number {
  return level * (TIER_HEIGHT + DECK);
}

function racks(rng: Rng): Piece[] {
  const pieces: Piece[] = [];
  for (let level = 0; level < LEVELS.aisle; level++) {
    for (const side of [-1, 1]) {
      for (let row = 0; row < (level < LEVELS.behind ? ROWS_PER_SIDE : 1); row++) {
        for (let block = BLOCKS.first; block <= BLOCKS.last; block++) {
          pieces.push({
            geometry: slab({
              size: [RACK_DEPTH, TIER_HEIGHT, BLOCK_LENGTH],
              position: [rowX(side, row), levelFloor(level) + TIER_HEIGHT / 2, block * BLOCK_PITCH],
            }),
            kind: PieceKind.Rack,
            seed: rng(),
          });
        }
      }
    }
  }
  return pieces;
}

/** Beams across the hall above each level, with a panel of light over the main aisle under every one. */
function ceilings(rng: Rng): Piece[] {
  const pieces: Piece[] = [];
  for (let level = 0; level < LEVELS.aisle; level++) {
    const y = levelFloor(level) + TIER_HEIGHT;
    const span = level < LEVELS.behind ? HALL_HALF_WIDTH : AISLE_HALF_WIDTH + RACK_DEPTH;
    for (let z = BLOCKS.first * BLOCK_PITCH - BLOCK_LENGTH / 2; z <= BLOCKS.last * BLOCK_PITCH + BLOCK_LENGTH / 2; z += BLOCK_PITCH / 2) {
      pieces.push({
        geometry: slab({ size: [span * 2, 0.55, 0.7], position: [0, y + 0.7, z] }),
        kind: PieceKind.Stone,
        seed: rng(),
      });
      pieces.push({
        geometry: slab({ size: [AISLE_HALF_WIDTH * 0.62, 0.12, 0.8], position: [0, y + 0.3, z] }),
        kind: PieceKind.Emitter,
        seed: rng(),
      });
    }
    // Cable trays along the main aisle tie the beams together.
    for (const side of [-1, 1]) {
      pieces.push({
        geometry: slab({
          size: [0.9, 0.3, (BLOCKS.last - BLOCKS.first + 1) * BLOCK_PITCH],
          position: [side * (AISLE_HALF_WIDTH - 1.2), y + 1.15, ((BLOCKS.first + BLOCKS.last) / 2) * BLOCK_PITCH],
        }),
        kind: PieceKind.Stone,
        seed: rng(),
      });
    }
  }
  return pieces;
}

/** B / Infrastructure: modular, systemic, ordered. */
export function infrastructurePieces(): Piece[] {
  const rng = createRng(0xb2);
  return [...racks(rng), ...ceilings(rng)];
}
