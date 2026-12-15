import { PieceKind, type Piece } from '../geometry/piece.ts';
import { slab, type SlabSpec } from '../geometry/slab.ts';
import { ARENA_CLEAR_HEIGHT, ARENA_RADIUS, SPACE_REACH } from '../layout.ts';
import { createRng, type Rng } from '../../util/rng.ts';

/**
 * The pieces the eye lands on, placed by hand around the ring: beams that
 * cross above it, slabs that lean over it, a wedge in the foreground. None of
 * them could stand.
 */
const HEROES: readonly SlabSpec[] = [
  // The great beam: crosses behind the ring, rising to the right.
  { size: [84, 5.5, 3.4], position: [5, 17, -15], rotation: [0.05, 0.22, 0.3] },
  // A slab leaning in from the left, its head over the arena.
  { size: [3.2, 50, 17], position: [-17, 17, -9], rotation: [0.1, 0.45, -0.46] },
  // A second beam, higher and deeper, crossing the other way.
  { size: [96, 4.2, 5], position: [-8, 31, -38], rotation: [-0.08, -0.35, -0.2] },
  // A wedge in the right foreground.
  { size: [15, 9, 11], position: [17, 3.4, 5], rotation: [0.12, -0.6, 0.16], taper: 0.45, shear: [3, -2] },
  // A great plate tilted against nothing, back right.
  { size: [34, 46, 1.8], position: [30, 17, -30], rotation: [0.32, -0.5, 0.22] },
  // A shard driven into the floor, back left.
  { size: [9, 44, 7], position: [-30, 16, -34], rotation: [-0.3, 0.8, 0.34], taper: 0.2, shear: [4, 3] },
  // A low slab sliding out of the floor on the left.
  { size: [20, 3, 10], position: [-22, 0.8, 6], rotation: [0.0, 0.5, 0.14] },
  // A beam passing over the camera side.
  { size: [70, 3.4, 3], position: [-4, 24, 22], rotation: [0.1, 1.15, 0.26] },
];

/** How much larger the hand-placed pieces stand than they were first drawn: sizes and positions alike. */
const HERO_SCALE = 1.75;

function scaled(spec: SlabSpec): SlabSpec {
  const by = (v: readonly number[]) => v.map((n) => n * HERO_SCALE) as [number, number, number];
  return { ...spec, size: by(spec.size), position: by(spec.position), ...(spec.shear && { shear: [spec.shear[0] * HERO_SCALE, spec.shear[1] * HERO_SCALE] }) };
}

/** True if a slab of this reach, centred here, could cut into the clear arena. */
function crowdsArena(position: readonly number[], reach: number): boolean {
  const [x, y, z] = position as [number, number, number];
  return Math.hypot(x, z) - reach < ARENA_RADIUS && y - reach < ARENA_CLEAR_HEIGHT;
}

/** Shards standing and leaning further out, thinning into the haze. */
function shards(rng: Rng, count: number): SlabSpec[] {
  const specs: SlabSpec[] = [];
  while (specs.length < count) {
    const angle = rng() * Math.PI * 2;
    const radius = 30 + rng() * (SPACE_REACH - 32);
    const height = 24 + rng() * 96;
    const spec: SlabSpec = {
      size: [4 + rng() * 12, height, 3 + rng() * 10],
      position: [Math.cos(angle) * radius, height * (0.25 + rng() * 0.2), Math.sin(angle) * radius],
      rotation: [(rng() - 0.5) * 0.9, rng() * Math.PI, (rng() - 0.5) * 0.9],
      taper: 0.08 + rng() * 0.7,
      shear: [(rng() - 0.5) * 10, (rng() - 0.5) * 10],
    };
    if (!crowdsArena(spec.position, height * 0.5)) specs.push(spec);
  }
  return specs;
}

/** Fragments that hang in the air: plates and splinters with nothing under them. */
function fragments(rng: Rng, count: number): SlabSpec[] {
  const specs: SlabSpec[] = [];
  while (specs.length < count) {
    const angle = rng() * Math.PI * 2;
    const radius = 12 + rng() * 60;
    const long = 4 + rng() * 22;
    const spec: SlabSpec = {
      size: [long, 0.3 + rng() * 1.6, 1 + rng() * 5],
      position: [Math.cos(angle) * radius, 12 + rng() * 80, Math.sin(angle) * radius],
      rotation: [(rng() - 0.5) * 2.4, rng() * Math.PI, (rng() - 0.5) * 2.4],
      taper: 0.3 + rng() * 0.7,
    };
    if (!crowdsArena(spec.position, long * 0.6)) specs.push(spec);
  }
  return specs;
}

/** C / Deconstructivist: fragmented, dynamic, impossible. */
export function deconstructivistPieces(): Piece[] {
  const rng = createRng(0xc3);
  return [...HEROES.map(scaled), ...shards(rng, 24), ...fragments(rng, 30)].map((spec) => ({
    geometry: slab(spec),
    kind: PieceKind.Stone,
    seed: rng(),
  }));
}
