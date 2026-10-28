/**
 * Werewolf v1 (ADR 21), as code. Each rule has an ID that tests cite. The rules text agents
 * read is generated from this file, so the prompt and the engine can't drift apart.
 */
export const RULESET_VERSION = "werewolf-v1";

export interface Rule {
  readonly id: string;
  readonly text: string;
}

export const RULES = [
  { id: "WW1-SETUP-1", text: "There are 8 seats by default: 2 wolves, 1 seer and 5 villagers." },
  { id: "WW1-SETUP-2", text: "Roles are dealt at random from the episode's seed. The config may pin roles to contestants; pins that don't fit the role mix are rejected." },
  { id: "WW1-SETUP-3", text: "Each seat privately learns its own role. Wolves privately learn who the other wolves are." },
  { id: "WW1-TEAM-1", text: "There are two teams. Wolves are the wolves team; every other seat, the seer included, is the village team." },
  { id: "WW1-END-1", text: "The village wins when no wolves are alive." },
  { id: "WW1-END-2", text: "The wolves win when living wolves are equal to or more than living non-wolves." },
  { id: "WW1-END-3", text: "The ending is checked after every death. The match ends at once, so an exile that ends the match has no last words." },
  { id: "WW1-END-4", text: "Roles are never revealed on death. Every role is revealed when the match ends." },
  { id: "WW1-END-5", text: "There is no round limit: the ending check ends every match." },
  { id: "WW1-FLOW-1", text: "The match starts at night. Each round runs night, dawn, day discussion, vote, then last words if someone was exiled." },
  { id: "WW1-NIGHT-1", text: "Night moments happen one at a time, in this order: the wolf meeting, then the seer." },
  { id: "WW1-NIGHT-2", text: "In the wolf meeting, if two or more wolves are alive, they take turns sending messages that only wolves see, up to the meeting cap." },
  { id: "WW1-NIGHT-3", text: "Each living wolf picks a living non-wolf to kill. The kill can't be skipped. The most-picked target dies; a tie is broken at random among the tied targets." },
  { id: "WW1-NIGHT-4", text: "If the seer is alive, it picks a living seat other than itself that it hasn't checked before, and learns only 'wolf' or 'not wolf'. If no such seat is left, the seer doesn't act." },
  { id: "WW1-NIGHT-5", text: "A night action's effect on who lives takes effect at dawn; what it reveals is given at once. The seer learns its result right after checking, even if the wolves picked the seer that night." },
  { id: "WW1-DAWN-1", text: "At dawn the night's victim is announced dead, without their role. Night victims get no last words." },
  { id: "WW1-DAY-1", text: "The day discussion gives the floor by bids. The policy can't be switched." },
  { id: "WW1-DAY-2", text: "In each bidding round every living seat bids 0–7 with a reason; the single highest bidder speaks once. Ties are broken at random. There are no priority modifiers." },
  { id: "WW1-DAY-3", text: "The discussion lasts a fixed number of bidding rounds (the discussion cap)." },
  { id: "WW1-DAY-4", text: "Speech is a form (intent, accusing, mentions, claimed role) plus the spoken text. Other seats only ever hear the text." },
  { id: "WW1-VOTE-1", text: "Every living seat must vote for another living seat. There is no abstaining, no self-vote and no 'no exile' option. Wolves may vote for wolves." },
  { id: "WW1-VOTE-2", text: "Voting is a secret ballot: all votes are asked at once, and nobody sees another vote before casting their own." },
  { id: "WW1-VOTE-3", text: "Once every vote is in, each voter's choice and announcement are revealed to everyone, in seat order." },
  { id: "WW1-VOTE-4", text: "The seat with the most votes is exiled; no majority is needed. A tie means nobody is exiled." },
  { id: "WW1-LAST-1", text: "The exiled seat makes one final public speech." },
  { id: "WW1-TEXT-1", text: "Your reasoning is seen only by you, in your later turns, and by the developers and analysts; never by other players or the audience, during or after the match. Asides are seen only by the audience. Spoken text and vote announcements are seen by everyone." },
  { id: "WW1-OPT-1", text: "Every list of choices is shuffled for each seat and each request." },
] as const satisfies readonly Rule[];

export type RuleId = (typeof RULES)[number]["id"];

/**
 * Every rule switch from the research doc's table, pinned for v1 (ADR 21). Decided with Carlos
 * on 26 October 2026: no doctor, no "no exile" vote option, no priority modifiers.
 */
export const RULE_SWITCHES = {
  wolfWinCondition: "parity",
  firstPhase: "night",
  revealRoleOnDeath: false,
  exileThreshold: "plurality",
  noExileVoteOption: false,
  tieRule: "no-exile",
  doctor: "none",
  seerLearns: "team",
  lastWords: "exiled-only",
  speakingOrder: "bid",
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
