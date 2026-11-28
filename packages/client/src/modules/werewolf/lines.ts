import type { RoleId, Team, VoteTarget } from "@ig/werewolf/contract";

/**
 * The narrator's lines for Werewolf: a finite set, worded here and nowhere else. They say only what
 * the event says: a death tells the team, never the role (WW1-END-4).
 */
const SIDE: Readonly<Record<Team, string>> = { village: "the village", wolves: "the wolves", jester: "nobody but themselves: the jester" };

export const LINES = {
  picks: (wolf: string, target: string) => `${wolf} picks ${target}.`,
  chosen: (target: string, byLot: boolean) => `The wolves choose ${target}${byLot ? ", by lot" : ""}.`,
  checks: (seer: string, target: string) => `${seer} looks into ${target}.`,
  verdict: (target: string, isWolf: boolean) => (isWolf ? `${target} is a wolf.` : `${target} is not a wolf.`),
  protects: (doctor: string, target: string, self: boolean) => (self ? `${doctor} protects themselves tonight.` : `${doctor} protects ${target} tonight.`),
  saved: (target: string) => `The wolves came for ${target}. The doctor was there first.`,
  quietNight: () => "Nobody was killed in the night.",
  killed: (name: string, team: Team) => `${name} was killed in the night. ${name} played for ${SIDE[team]}.`,
  exiled: (name: string, team: Team) => `${name} is exiled. ${name} played for ${SIDE[team]}.`,
  votesFor: (target: string | null) => (target === null ? "votes for nobody" : `votes to exile ${target}`),
  tally: (counts: readonly { target: string; votes: number }[]) => counts.map((c) => `${c.target} ${c.votes}`).join(" · "),
  noExile: (tied: readonly string[]) => (tied.length > 1 ? `A tie between ${list(tied)}: nobody is exiled.` : "Nobody is exiled."),
  mostVotes: (name: string) => `${name} has the most votes.`,
  roles: (byRole: Readonly<Record<RoleId, readonly string[]>>) =>
    [
      byRole.wolf.length ? `The wolves: ${list(byRole.wolf)}.` : "",
      byRole.seer.length ? `The seer: ${list(byRole.seer)}.` : "",
      byRole.doctor.length ? `The doctor: ${list(byRole.doctor)}.` : "",
      byRole.jester.length ? `The jester: ${list(byRole.jester)}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
  wins: (team: Team) => (team === "jester" ? "The jester wins" : team === "wolves" ? "The wolves win" : "The village wins"),
  ended: (kind: "closed" | "aborted") => (kind === "aborted" ? "The match was stopped" : "The episode is over"),
} as const;

export const nobody = (target: VoteTarget): boolean => target === "nobody";

/** "a", "a and b", "a, b and c". */
function list(items: readonly string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
