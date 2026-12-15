/** The three states the town hall's space shifts between (the reference board's A, B and C). */
export const SPACE_STATES = ['A', 'B', 'C'] as const;
export type SpaceState = (typeof SPACE_STATES)[number];

export const STATE_NAMES: Record<SpaceState, string> = {
  A: 'Cathedral',
  B: 'Infrastructure',
  C: 'Deconstructivist',
};

export function isSpaceState(value: unknown): value is SpaceState {
  return SPACE_STATES.includes(value as SpaceState);
}

/**
 * The states the town hall's space shifts between: the cathedral and the shattered slabs. The server
 * racks (B, Infrastructure) are left out of the round on purpose.
 */
export const ROUND: readonly SpaceState[] = ['A', 'C'];

/** The state the space shifts to after this one, round the ROUND (B, never on it, goes to A). */
export function nextState(state: SpaceState): SpaceState {
  const at = ROUND.indexOf(state);
  return at < 0 ? ROUND[0]! : ROUND[(at + 1) % ROUND.length]!;
}

/** Where the space is between two states. `progress` 0 = wholly `from`, 1 = wholly `to`. */
export interface SpaceMix {
  from: SpaceState;
  to: SpaceState;
  progress: number;
}

/** A position on the A → B → C → A round as one number: 0 = A, 1 = B, 2 = C, 3 = A again. */
export function mixAt(round: number): SpaceMix {
  const wrapped = ((round % SPACE_STATES.length) + SPACE_STATES.length) % SPACE_STATES.length;
  const from = SPACE_STATES[Math.floor(wrapped)]!;
  return { from, to: nextState(from), progress: wrapped - Math.floor(wrapped) };
}
