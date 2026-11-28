/** The old `role` is split: a team decides who wins, abilities decide what a seat can do. */
export type RoleId = "wolf" | "seer" | "doctor" | "jester" | "villager";
/** The jester is alone on its own team (WW1-JESTER-1). */
export type Team = "village" | "wolves" | "jester";
export type Ability = "kill" | "inspect" | "protect";

export interface RoleDefinition {
  readonly team: Team;
  readonly abilities: readonly Ability[];
}

export const ROLE_IDS = ["wolf", "seer", "doctor", "jester", "villager"] as const satisfies readonly RoleId[];

export const ROLES: Readonly<Record<RoleId, RoleDefinition>> = {
  wolf: { team: "wolves", abilities: ["kill"] },
  seer: { team: "village", abilities: ["inspect"] },
  doctor: { team: "village", abilities: ["protect"] },
  jester: { team: "jester", abilities: [] },
  villager: { team: "village", abilities: [] },
};

export function teamOf(role: RoleId): Team {
  return ROLES[role].team;
}
