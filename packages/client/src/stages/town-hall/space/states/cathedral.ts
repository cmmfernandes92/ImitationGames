import { archSlab, type ArchOpening, type ArchSlabSpec } from '../geometry/arch-slab.ts';
import { PieceKind, type Piece } from '../geometry/piece.ts';
import { ARENA_RADIUS, SPACE_REACH } from '../layout.ts';
import { createRng, type Rng } from '../../util/rng.ts';

const round = (width: number, spring: number, offset = 0): ArchOpening => ({ offset, width, spring });
const pointed = (width: number, spring: number, offset = 0): ArchOpening => ({ offset, width, spring, pointed: true });

/** A row of equal pointed arches along a wall of this length. */
function arcade(length: number, bays: number, width: number, spring: number): ArchOpening[] {
  const pitch = length / bays;
  return Array.from({ length: bays }, (_, i) => pointed(width, spring, (i - (bays - 1) / 2) * pitch));
}

/**
 * The nave: an arcade down each side of the long axis, and great arches across
 * it, each framing the next and the far light. This is what says "cathedral"
 * in one look. The two sides are not alike, and nothing is quite square.
 */
const NAVE: readonly ArchSlabSpec[] = [
  // The arcades, in two lengths a side. Seen from the ring they recede as rows of tall pointed arches.
  { position: [-21, -24], yaw: Math.PI / 2 + 0.03, width: 30, height: 84, depth: 3.4, openings: arcade(30, 4, 4.6, 22) },
  { position: [-22.5, -57], yaw: Math.PI / 2 + 0.05, width: 34, height: 96, depth: 3.6, openings: arcade(34, 4, 5.2, 26) },
  { position: [23, -30], yaw: -Math.PI / 2 + 0.04, width: 32, height: 102, depth: 3.6, openings: arcade(32, 4, 4.8, 24) },
  { position: [24.5, -62], yaw: -Math.PI / 2 + 0.02, width: 28, height: 90, depth: 3.4, openings: arcade(28, 3, 5.6, 28) },
  // The arches across the nave: each stands inside the one before it.
  { position: [1, -14], yaw: 0.02, width: 42, height: 70, depth: 2.6, openings: [pointed(23, 15)] },
  { position: [1.5, -31], yaw: -0.03, width: 43, height: 104, depth: 3.2, openings: [pointed(16.5, 23)] },
  { position: [1, -48], yaw: 0.02, width: 44, height: 124, depth: 3.6, openings: [pointed(11.5, 27)] },
  // The wall that closes the far end: the light stands in its slits.
  { position: [1.5, -76], yaw: 0.01, width: 100, height: 140, depth: 6, openings: [pointed(6, 40, -26), pointed(8.5, 34), pointed(6, 40, 26)] },
];

/** Slabs that break the symmetry, close to the ring and behind the camera. */
const HEROES: readonly ArchSlabSpec[] = [
  // Close on the left, cut by the frame.
  { position: [-16, 9], yaw: 0.52, width: 17, height: 78, depth: 3.6, openings: [round(6.5, 13)] },
  // Turned away on the right.
  { position: [19, 3], yaw: -0.78, width: 16, height: 66, depth: 3.2, openings: [round(6.2, 17)] },
  // Behind the camera, so the floor and the reverse angles have something to hold.
  { position: [-24, 34], yaw: 2.5, width: 22, height: 90, depth: 4, openings: [round(8, 40)] },
  { position: [22, 40], yaw: -2.6, width: 24, height: 104, depth: 4.4, openings: [round(9, 50)] },
];

/** Further slabs out toward the haze, where only their silhouettes count. */
function outliers(rng: Rng, count: number): ArchSlabSpec[] {
  const specs: ArchSlabSpec[] = [];
  while (specs.length < count) {
    const angle = rng() * Math.PI * 2;
    const radius = 52 + rng() * (SPACE_REACH - 52);
    const width = 14 + rng() * 14;
    const x = Math.sin(angle) * radius;
    // Keep the nave, and the arena, clear.
    if (Math.abs(x) < 34 || radius - width < ARENA_RADIUS) continue;
    const height = 60 + rng() * 70;
    specs.push({
      position: [x, Math.cos(angle) * radius],
      yaw: angle + Math.PI + (rng() - 0.5) * 1.1,
      width,
      height,
      depth: 3 + rng() * 2,
      openings: [pointed(width * (0.3 + rng() * 0.15), height * (0.3 + rng() * 0.15))],
    });
  }
  return specs;
}

/** A / Cathedral: arcades, monumental, abstract. */
export function cathedralPieces(): Piece[] {
  const rng = createRng(0xa1);
  return [...NAVE, ...HEROES, ...outliers(rng, 7)].map((spec) => ({ geometry: archSlab(spec), kind: PieceKind.Stone, seed: rng() }));
}
