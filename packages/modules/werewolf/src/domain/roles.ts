/** The old `role` is split: a team decides who wins, abilities decide what a seat can do. */
export type RoleId = "wolf" | "seer" | "villager";
export type Team = "village" | "wolves";
export type Ability = "kill" | "inspect";

export interface RoleDefinition {
  readonly team: Team;
  readonly abilities: readonly Ability[];
}

export const ROLE_IDS = ["wolf", "seer", "villager"] as const satisfies readonly RoleId[];

export const ROLES: Readonly<Record<RoleId, RoleDefinition>> = {
  wolf: { team: "wolves", abilities: ["kill"] },
  seer: { team: "village", abilities: ["inspect"] },
  villager: { team: "village", abilities: [] },
};

export function teamOf(role: RoleId): Team {
  return ROLES[role].team;
}
