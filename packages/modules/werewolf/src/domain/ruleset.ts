/**
 * Werewolf v1 as code. Each rule has an ID (WW1-…) that tests cite. The rules text agents read is
 * generated from this file, so the prompt and the engine can't drift apart. Why the rules are as
 * they are: docs/games/werewolf/design.md.
 */
export const RULESET_VERSION = "werewolf-v3";

export interface Rule {
  readonly id: string;
  /** The rule as the engine and its tests state it. */
  readonly text: string;
  /**
   * The same rule as players read it, when the engine wording doesn't suit them: players are
   * "players", not seats, and engine details such as config pins are left out.
   */
  readonly player?: string;
}

export const RULES = [
  {
    id: "WW1-SETUP-1",
    text: "There are 8 seats by default: 2 wolves, 1 seer, 1 doctor and 4 villagers.",
    player: "Every player has one role. This match's roles and how many of each are given above.",
  },
  {
    id: "WW1-SETUP-2",
    text: "Roles are dealt at random from the episode's seed. The config may pin roles to contestants or to seats; pins that don't fit the role mix are rejected.",
    player: "Roles are dealt at random.",
  },
  {
    id: "WW1-SETUP-3",
    text: "Each seat privately learns its own role. Wolves privately learn who the other wolves are.",
    player: "Each player privately learns their own role. Wolves privately learn who the other wolves are.",
  },
  {
    id: "WW1-TEAM-1",
    text: "Wolves are the wolves team. The seer, the doctor and the villagers are the village team. A jester, if the match has one, is alone on the jester team.",
    player:
      "The wolves are one team. The seer, the doctor and the villagers are the village team: the seer and the doctor are villagers with one extra power each (the seer checks a player each night, the doctor protects one). A jester, if the match has one, is alone on its own team.",
  },
  { id: "WW1-END-1", text: "The village wins when no wolves are alive. A living jester doesn't share that win." },
  { id: "WW1-END-2", text: "The wolves win when living wolves are equal to or more than living non-wolves. A living jester counts as a non-wolf." },
  {
    id: "WW1-JESTER-1",
    text: "If the match has a jester, it wins alone, and the match ends at once, when it is exiled by the vote. This win is checked before any other ending. A jester killed at night has lost. The seer sees the jester as 'not a wolf'. The jester has no night action.",
    player:
      "If the match has a jester, the jester's goal is to be exiled by the vote. If the jester is exiled, the match ends at once: the jester wins alone, and every other player, wolves and village alike, loses. A jester killed at night has lost. The seer sees the jester as 'not a wolf'. The jester has no night action.",
  },
  {
    id: "WW1-JESTER-2",
    text: "On the first night only, before the wolf meeting, the jester tells the audience how it plans to play. Only the jester and the audience see it; no other seat does during the match.",
    player:
      "If the match has a jester, on the first night only, before the wolf meeting, the jester tells the audience how they plan to play. Only the jester and the audience hear it; no other player does during the match.",
  },
  { id: "WW1-END-3", text: "The ending is checked after every death. The match ends at once, so an exile that ends the match has no last words." },
  {
    id: "WW1-END-4",
    text: "When a seat dies, at night or by exile, everyone learns its team (village, wolves or jester), never its role. Every role is revealed when the match ends.",
    player:
      "When a player dies, at night or by exile, everyone learns their team: village, wolves or jester. Their role is not revealed, so a player revealed as village could have had any village role (villager, seer or doctor, if the match has them). Every role is revealed when the match ends.",
  },
  { id: "WW1-END-5", text: "There is no round limit: the ending check ends every match." },
  {
    id: "WW1-END-6",
    text: "Once the match is over, what was private during it opens to every seat: the roles and the wolf pack, the jester's plan, the wolf meeting and picks, the seer's checks, and the doctor's protections and saves. Confessionals, asides, bids and speech forms never open to other seats.",
    player:
      "Once the match is over, every player may see what was private during it: every role, the jester's plan, the wolf meeting and the wolves' picks, the seer's checks, and the doctor's protections and saves. Confessionals, asides, bids and speech forms are never seen by other players.",
  },
  { id: "WW1-FLOW-1", text: "The match starts at night. Each round runs night, dawn, day discussion, vote, then last words if someone was exiled." },
  { id: "WW1-NIGHT-1", text: "Night moments happen one at a time, in this order: on the first night only, the jester's plan; then the wolf meeting, then the seer, then the doctor." },
  { id: "WW1-NIGHT-2", text: "In the wolf meeting, if two or more wolves are alive, they take turns sending messages that only wolves see during the match, up to the meeting cap." },
  { id: "WW1-NIGHT-3", text: "Each living wolf picks a living non-wolf to kill. The kill can't be skipped. The most-picked target dies; a tie is broken at random among the tied targets." },
  {
    id: "WW1-NIGHT-4",
    text: "If the seer is alive, it picks a living seat other than itself that it hasn't checked before, and learns only 'wolf' or 'not wolf'. If no such seat is left, the seer doesn't act.",
    player: "If the seer is alive, they pick a living player other than themselves that they haven't checked before, and learn only 'wolf' or 'not wolf'. If no such player is left, the seer doesn't act.",
  },
  { id: "WW1-NIGHT-5", text: "A night action's effect on who lives takes effect at dawn; what it reveals is given at once. The seer learns its result right after checking, even if the wolves picked the seer that night." },
  {
    id: "WW1-NIGHT-6",
    text: "If the match has a doctor and it is alive, it picks any living seat to protect, itself included, but not the seat it protected the night before. If the wolves' choice is the protected seat, nobody dies that night. The doctor isn't told during the match whether the protection mattered.",
    player:
      "If the match has a doctor and they are alive, they pick any living player to protect, themselves included, but not the player they protected the night before. If the wolves' choice is the protected player, nobody dies that night. The doctor isn't told during the match whether the protection mattered.",
  },
  {
    id: "WW1-DAWN-1",
    text: "At dawn the night's victim is announced dead, with their team but not their role. If the doctor protected them, dawn announces only that nobody died. Night victims get no last words.",
  },
  { id: "WW1-DAY-1", text: "The day discussion gives the floor by bids. The policy can't be switched." },
  {
    id: "WW1-DAY-2",
    text: "In each bidding round every living seat bids 0–7 with a reason, except the seat that spoke last, which sits that round out; the single highest bidder speaks once. So nobody speaks twice in a row. Ties are broken at random. There are no priority modifiers.",
    player: "In each bidding round every living player bids 0–7 with a reason, except the player who spoke last, who sits that round out; the single highest bidder speaks once. So nobody speaks twice in a row. Ties are broken at random. Nothing but the bids decides who speaks.",
  },
  { id: "WW1-DAY-3", text: "The discussion lasts a fixed number of bidding rounds (the discussion cap)." },
  {
    id: "WW1-DAY-4",
    text: "Speech is a form (intent, accusing, mentions, claimed role) plus the spoken text. Other seats only ever hear the text.",
    player: "Speech is a form (intent, accusing, mentions, claimed role) plus the spoken text. Other players only ever hear the text.",
  },
  {
    id: "WW1-DAY-5",
    text: "With its bid a seat may ask for a confessional. If it gets the floor and the game's rules grant the request, it first speaks privately to the audience, then gives its speech. Other seats never see a confessional. At most one per team per day.",
    player: "With your bid you may ask for a confessional. If you get the floor and the game grants it, you first speak privately to the audience, then give your speech. Other players never hear a confessional. Confessionals are limited and not guaranteed.",
  },
  {
    id: "WW1-VOTE-1",
    text: "Every living seat must vote, either for another living seat or for nobody. There is no self-vote. Wolves may vote for wolves.",
    player: "Every living player must vote, either for another living player or for nobody (no exile). There is no self-vote. Wolves may vote for wolves.",
  },
  { id: "WW1-VOTE-2", text: "Voting is a secret ballot: all votes are asked at once, and nobody sees another vote before casting their own." },
  {
    id: "WW1-VOTE-3",
    text: "Once every vote is in, each voter's choice and announcement are revealed to everyone, in seat order.",
    player: "Once every vote is in, each voter's choice and announcement are revealed to everyone, in player order.",
  },
  {
    id: "WW1-VOTE-4",
    text: "The seat with the most votes is exiled; no majority is needed. If 'nobody' has the most votes, or the top count is shared, nobody is exiled.",
    player: "The player with the most votes is exiled; no majority is needed. If 'nobody' has the most votes, or the top count is shared, nobody is exiled.",
  },
  { id: "WW1-LAST-1", text: "The exiled seat makes one final public speech.", player: "The exiled player makes one final public speech." },
  { id: "WW1-TEXT-1", text: "Asides are seen only by the audience. Spoken text and vote announcements are seen by everyone." },
  { id: "WW1-OPT-1", text: "Every list of choices is shuffled for each seat and each request.", player: "Every list of choices is shuffled for each player and each request." },
] as const satisfies readonly Rule[];

export type RuleId = (typeof RULES)[number]["id"];

/** Every rule switch from the research doc's table, pinned. Their reasons: docs/games/werewolf/design.md. */
export const RULE_SWITCHES = {
  wolfWinCondition: "parity",
  firstPhase: "night",
  revealRoleOnDeath: false,
  revealTeamOnDeath: true,
  exileThreshold: "plurality",
  noExileVoteOption: true,
  tieRule: "no-exile",
  doctor: "one",
  doctorSelfProtect: true,
  doctorRepeatProtect: "not-consecutive",
  saveRevealed: "nobody-died-only",
  jester: "optional",
  jesterWins: "exiled-alone-ends-match",
  jesterSeenBySeerAs: "not-wolf",
  jesterPlan: "first-night-to-audience",
  seerLearns: "wolf-or-not",
  lastWords: "exiled-only",
  speakingOrder: "bid",
  backToBackSpeech: "forbidden",
  confessionals: "asked-with-bid-one-per-team-per-day",
  priorityModifiers: [],
  wolfKill: "mandatory",
  wolfSelfKill: "forbidden",
  witch: "none",
  hunter: "none",
  sheriff: "none",
} as const;

/** Werewolf v1's description of each level of the shared 0–7 bid scale (ADR 14). */
export const BID_LEVELS = [
  "Nothing to add; I'm listening",
  "A small thought; happy to wait",
  "A general point or question for the group",
  "A specific suspicion or observation to share",
  "Something that should change the discussion: a claim, a result, a contradiction I spotted",
  "I was mentioned or questioned and want to answer",
  "I was accused and must defend myself",
  "If I don't speak now, the group is about to make a decisive mistake",
] as const;
