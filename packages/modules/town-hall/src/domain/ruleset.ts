/**
 * The town hall v2 as code (ADR 28). Each rule has an ID (TH-…) that tests cite. Why the rules are as they
 * are: docs/social/town-hall/design.md. The words participants read are built from the config in
 * ../prompt/rules-text.ts.
 */
export const RULESET_VERSION = "town-hall-v2";

export interface Rule {
  readonly id: string;
  readonly text: string;
}

export const RULES = [
  { id: "TH-KIND-1", text: "A town hall is a gathering (linked to no match) or an aftermath (linked to the match it follows). The kind is configuration; the rules are the same." },
  { id: "TH-KIND-2", text: "An aftermath gives each seat its record of the match when it starts: what that seat saw, plus everything that opens after the match. Only that seat sees it. A gathering has none." },
  { id: "TH-FLOOR-1", text: "Moderated: the host is asked what comes next, only while no seat is being asked. It may speak, give the floor to any speaking seat, or close. There are no raised hands." },
  { id: "TH-FLOOR-2", text: "In turn: each speaking seat speaks once, in the configured order, and the host is never asked. When everyone speaking has spoken, the town hall closes, or switches to moderated if the config says so." },
  { id: "TH-FLOOR-3", text: "The host may send close, or switch to moderated, at any time. Either takes effect at the next floor decision, never during an utterance." },
  { id: "TH-LISTEN-1", text: "A listening seat is present and hears everything, but never speaks: it is never in the in-turn order and the host can never give it the floor." },
  { id: "TH-SPEAK-1", text: "A seat with the floor gives one utterance: spoken words only, and the ids of the seats it names or addresses. Everyone present and the audience hear it." },
  { id: "TH-SPEAK-2", text: "Empty text is a silence. An answer still invalid after its repair, or a failed call, is recorded as an answer that didn't come through, never as a silence." },
  { id: "TH-WORDS-1", text: "The request asks for at most `words.asked` words. An answer over `words.cut` is cut at the last full sentence within it (or to `words.cut` words when one sentence runs over), and the event records how many words it had." },
  { id: "TH-BUDGET-1", text: "The town hall closes when its utterances reach the budget: the config's; else one per speaking seat, or two per speaking seat when in turn goes on to moderated." },
  { id: "TH-END-1", text: "A town hall ends closed: by the host, by the budget, or when everyone has spoken in turn. It has no winners and no result line." },
] as const satisfies readonly Rule[];
