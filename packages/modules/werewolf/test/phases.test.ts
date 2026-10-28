import type { Request, SeatView } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { aimAt, forSeat, inRound, ofType, PINNED, play, SEAT_IDS } from "./harness.ts";

const WOLVES = ["akela", "fenrir"];
const killLobo = { kill: () => aimAt("lobo") };

/** Seat → target votes; seats not listed use the script. */
const votes = (plan: Record<string, string>) => ({
  vote: (view: SeatView) => (plan[view.seat] ? aimAt(plan[view.seat] as string) : undefined),
});

describe("night", () => {
  it("[WW1-NIGHT-2] wolves take turns in the meeting, up to the cap, seen only by wolves", async () => {
    const { events, asked } = await play({ config: PINNED });
    const night1 = inRound(events, 1, "night");
    const messages = ofType(night1, "wolf_message");
    expect(messages.map((m) => m.event.seat)).toEqual(["akela", "fenrir", "akela", "fenrir"]);
    for (const m of messages) expect(m.audience).toEqual({ seats: WOLVES, spectator: true });
    const grants = ofType(night1, "floor_granted");
    expect(grants.map((g) => [g.event.seat, g.event.policy])).toEqual(messages.map((m) => [m.event.seat, "round-robin"]));
    const caps = asked.filter((a) => a.request.kind === "wolf-message").slice(0, 4).map((a) => a.request.cap);
    expect(caps).toEqual([1, 2, 3, 4].map((index) => ({ label: "wolf meeting message", index, of: 4 })));
  });

  it("[WW1-NIGHT-2] a lone wolf has no meeting", async () => {
    const { asked } = await play({ config: { roleMix: { wolf: 1, seer: 1, villager: 6 }, pins: { akela: "wolf" } } });
    expect(asked.some((a) => a.request.kind === "wolf-message")).toBe(false);
  });

  it("[WW1-NIGHT-3] wolves may only pick living non-wolves, and must pick", async () => {
    const { asked, events } = await play({ config: PINNED, seed: "kill-options" });
    const kills = asked.filter((a) => a.request.kind === "kill");
    expect(kills.length).toBeGreaterThan(0);
    for (const { request, seat } of kills) {
      expect(WOLVES).toContain(seat);
      for (const option of request.options) expect(WOLVES).not.toContain(option);
    }
    const nightRounds = new Set(ofType(events, "phase_started").filter((p) => p.event.phase === "night").map((p) => p.at.round));
    expect(ofType(events, "wolf_choice")).toHaveLength(nightRounds.size);
  });

  it("[WW1-NIGHT-3] a split pick is broken at random among the picked targets", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const { events } = await play({
        config: PINNED,
        seed: `split-${i}`,
        overrides: {
          kill: (view) => aimAt(view.seat === "akela" ? "ghost" : "hati"),
        },
      });
      const choice = ofType(inRound(events, 1), "wolf_choice")[0]?.event;
      expect(choice?.tieBreak).toBe(true);
      expect(["ghost", "hati"]).toContain(choice?.target);
      seen.add(choice?.target as string);
    }
    expect(seen).toEqual(new Set(["ghost", "hati"]));
  });

  it("[WW1-NIGHT-3] an agreed pick needs no tie-break", async () => {
    const { events } = await play({ config: PINNED, overrides: killLobo });
    expect(ofType(inRound(events, 1), "wolf_choice")[0]?.event).toEqual({ type: "wolf_choice", target: "lobo", tieBreak: false });
  });

  it("[WW1-NIGHT-4] the seer is offered only living seats it hasn't checked, never itself", async () => {
    for (let i = 0; i < 10; i++) {
      const { asked, events } = await play({ config: PINNED, seed: `seer-${i}` });
      const checked: string[] = [];
      for (const { request, view } of asked.filter((a) => a.request.kind === "inspect")) {
        const dead = new Set(ofType(view.events as never, "death").map((d) => (d.event as { seat: string }).seat));
        expect(request.options).not.toContain("lupin");
        for (const option of request.options) {
          expect(checked).not.toContain(option);
          expect(dead.has(option)).toBe(false);
        }
        const check = ofType(events, "seer_check").find((c) => c.event.requestId === request.requestId);
        checked.push(check?.event.target as string);
      }
    }
  });

  it("[WW1-NIGHT-5] the seer learns its result right after checking, even when the wolves picked it", async () => {
    const { events } = await play({
      config: PINNED,
      overrides: { kill: () => aimAt("lupin"), inspect: () => aimAt("akela") },
    });
    const night = inRound(events, 1, "night").map((e) => e.event);
    expect(night.slice(-2)).toEqual([
      { type: "seer_check", seer: "lupin", requestId: expect.any(String), target: "akela" },
      { type: "seer_result", seer: "lupin", target: "akela", isWolf: true },
    ]);
    // The kill alone waits for dawn.
    expect(inRound(events, 1, "dawn").map((e) => e.event).slice(1)).toEqual([{ type: "death", seat: "lupin", cause: "night" }]);
    const result = ofType(events, "seer_result")[0];
    expect(result?.audience).toEqual({ seats: ["lupin"], spectator: true });
    // A dead seer doesn't act on later nights (WW1-NIGHT-4).
    expect(ofType(events, "seer_check").filter((c) => c.at.round > 1)).toEqual([]);
  });
});

describe("dawn", () => {
  it("[WW1-DAWN-1] announces the night's victim to everyone, without a role", async () => {
    const { events } = await play({ config: PINNED, overrides: killLobo });
    const death = ofType(inRound(events, 1, "dawn"), "death")[0];
    expect(death?.event).toEqual({ type: "death", seat: "lobo", cause: "night" });
    expect(death?.audience).toEqual({ seats: "all", spectator: true });
  });
});

describe("day discussion", () => {
  it("[WW1-DAY-2] the single highest bidder speaks; bids are private to the bidder and the spectator", async () => {
    const { events } = await play({
      config: PINNED,
      overrides: { ...killLobo, bid: (view) => ({ bid: view.seat === "ghost" ? 7 : 2, reason: "" }) },
    });
    const day = inRound(events, 1, "day-discussion");
    expect(ofType(day, "utterance").map((u) => u.event.seat)).toEqual(["ghost", "ghost", "ghost"]);
    for (const b of ofType(day, "bid_placed")) expect(b.audience).toEqual({ seats: [b.event.seat], spectator: true });
    for (const g of ofType(day, "floor_granted")) {
      expect(g.audience).toEqual({ seats: [], spectator: true });
      expect(g.event).toMatchObject({ seat: "ghost", policy: "bid", tieBreak: false });
      expect(g.event.breakdown.find((b) => b.seat === "ghost")).toEqual({ seat: "ghost", raw: 7, modifiers: [], total: 7 });
    }
  });

  it("[WW1-DAY-2] equal top bids are broken at random", async () => {
    const { events } = await play({ config: PINNED, overrides: { ...killLobo, bid: () => ({ bid: 3, reason: "" }) } });
    const grants = ofType(inRound(events, 1, "day-discussion"), "floor_granted");
    expect(grants.every((g) => g.event.tieBreak)).toBe(true);
    expect(new Set(grants.map((g) => g.event.seat)).size).toBeGreaterThan(1);
  });

  it("[WW1-DAY-3] lasts exactly the discussion cap in bidding rounds", async () => {
    const { events, asked } = await play({ config: { ...PINNED, caps: { discussionRounds: 5, wolfMessagesPerWolf: 1 } } });
    expect(ofType(inRound(events, 1, "day-discussion"), "utterance")).toHaveLength(5);
    const speechCaps = asked.filter((a) => a.request.kind === "speech").slice(0, 5).map((a) => a.request.cap?.index);
    expect(speechCaps).toEqual([1, 2, 3, 4, 5]);
  });

  it("[WW1-DAY-4] the speech form stays with the speaker; everyone hears only the text", async () => {
    const { events } = await play({ config: PINNED });
    const forms = ofType(events, "speech_form");
    expect(forms.length).toBeGreaterThan(0);
    for (const f of forms) expect(f.audience).toEqual({ seats: [f.event.seat], spectator: false });
    for (const u of ofType(events, "utterance")) {
      expect(u.audience).toEqual({ seats: "all", spectator: true });
      expect(Object.keys(u.event).sort()).toEqual(["conversationId", "requestId", "seat", "text", "type"]);
    }
  });
});

describe("vote", () => {
  it("[WW1-VOTE-1] every living seat votes for another living seat", async () => {
    const { asked, events } = await play({ config: PINNED, overrides: killLobo });
    const voteRequests = asked.filter((a) => a.request.kind === "vote" && a.view.events.at(-1)?.at.round === 1);
    const living = SEAT_IDS.filter((s) => s !== "lobo");
    expect(voteRequests.map((a) => a.seat).sort()).toEqual([...living].sort());
    for (const { seat, request } of voteRequests) {
      expect([...request.options].sort()).toEqual(living.filter((s) => s !== seat).sort());
    }
    expect(ofType(inRound(events, 1, "vote"), "vote_revealed")).toHaveLength(living.length);
  });

  it("[WW1-VOTE-2] nobody sees another vote before casting their own", async () => {
    const { asked } = await play({ config: PINNED });
    for (const { request, view } of asked.filter((a) => a.request.kind === "vote")) {
      const round = view.events.at(-1)?.at.round;
      const seenThisRound = view.events.filter((e) => e.event.type === "vote_revealed" && e.at.round === round);
      expect(seenThisRound, `${request.seat} saw votes before voting`).toEqual([]);
    }
  });

  it("[WW1-VOTE-3] reveals every vote and its announcement to everyone, in seat order", async () => {
    const { events } = await play({ config: PINNED, overrides: killLobo });
    const reveals = ofType(inRound(events, 1, "vote"), "vote_revealed");
    expect(reveals.map((r) => r.event.voter)).toEqual(SEAT_IDS.filter((s) => s !== "lobo"));
    for (const r of reveals) {
      expect(r.audience).toEqual({ seats: "all", spectator: true });
      expect(r.event.text.length).toBeGreaterThan(0);
    }
  });

  it("[WW1-VOTE-4] plurality exiles without a majority", async () => {
    const { events } = await play({
      config: PINNED,
      overrides: {
        ...killLobo,
        ...votes({ akela: "ghost", fenrir: "ghost", lupin: "ghost", "white-fang": "akela", skoll: "akela", ghost: "hati", hati: "lupin" }),
      },
    });
    const result = ofType(inRound(events, 1, "vote"), "vote_result")[0]?.event;
    expect(result).toMatchObject({ exiled: "ghost", tied: [] });
    expect(ofType(inRound(events, 1, "vote"), "death")[0]?.event).toEqual({ type: "death", seat: "ghost", cause: "exile" });
  });

  it("[WW1-VOTE-4] a tie exiles nobody, and there are no last words", async () => {
    const { events } = await play({
      config: PINNED,
      overrides: {
        ...killLobo,
        ...votes({ akela: "ghost", fenrir: "ghost", lupin: "ghost", "white-fang": "akela", skoll: "akela", hati: "akela", ghost: "hati" }),
      },
    });
    const vote = inRound(events, 1, "vote");
    expect(ofType(vote, "vote_result")[0]?.event).toMatchObject({ exiled: null, tied: ["ghost", "akela"] });
    expect(ofType(vote, "death")).toEqual([]);
    expect(ofType(events, "phase_started").map((p) => `${p.event.round}:${p.event.phase}`)).toContain("2:night");
    expect(inRound(events, 1, "last-words")).toEqual([]);
  });
});

describe("last words and ending", () => {
  it("[WW1-LAST-1] only the exiled seat gets last words; night victims never do", async () => {
    for (let i = 0; i < 10; i++) {
      const { asked, events } = await play({ config: PINNED, seed: `last-${i}` });
      const exiled = new Set(ofType(events, "vote_result").map((r) => r.event.exiled).filter(Boolean));
      const nightVictims = new Set(ofType(events, "death").filter((d) => d.event.cause === "night").map((d) => d.event.seat));
      for (const { seat } of asked.filter((a) => a.request.kind === "last-words")) {
        expect(exiled.has(seat)).toBe(true);
        expect(nightVictims.has(seat)).toBe(false);
      }
      for (const words of ofType(events, "last_words")) expect(words.audience).toEqual({ seats: "all", spectator: true });
    }
  });

  it("[WW1-END-3] an exile that ends the match ends it at once: no last words", async () => {
    const lastVoteFor = (request: Request) => aimAt(request.options.includes("akela") ? "akela" : "ghost");
    const { events, outcome } = await play({
      config: { roleMix: { wolf: 1, seer: 1, villager: 6 }, pins: { akela: "wolf", lupin: "seer" } },
      overrides: { kill: () => aimAt("lobo"), vote: (_view, request) => lastVoteFor(request) },
    });
    expect(outcome).toMatchObject({ winningTeam: "village", reason: "no wolves are alive" });
    expect(ofType(events, "last_words")).toEqual([]);
    expect(events.at(-3)?.event).toEqual({ type: "death", seat: "akela", cause: "exile" });
  });

  it("[WW1-END-2] [WW1-END-3] the wolves win at the dawn a night kill brings parity", async () => {
    // Everyone votes for the next living seat, so every vote ties and nobody is exiled.
    const nextLiving = (view: SeatView, request: Request) => {
      const from = SEAT_IDS.indexOf(view.seat);
      const order = [...SEAT_IDS.slice(from + 1), ...SEAT_IDS.slice(0, from)];
      return aimAt(order.find((s) => request.options.includes(s)) as string);
    };
    const { events, outcome } = await play({ config: PINNED, overrides: { vote: nextLiving } });
    expect(outcome).toMatchObject({ winningTeam: "wolves", winningSeats: ["akela", "fenrir"] });
    expect(ofType(events, "death").every((d) => d.event.cause === "night")).toBe(true);
    const finalDeath = events.at(-3);
    expect(finalDeath?.event.type).toBe("death");
    expect(finalDeath?.at).toEqual({ round: 4, phase: "dawn" });
  });

  it("asks only the seat a forSeat override names", async () => {
    const { events } = await play({ config: PINNED, overrides: { kill: forSeat("akela", () => aimAt("hati")) } });
    expect(ofType(inRound(events, 1), "wolf_pick").find((p) => p.event.seat === "akela")?.event.target).toBe("hati");
  });
});
