import { seatNames, seatView } from "@ig/core/application";
import type { Request, SeatView } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { checkEnd, initialState, parseConfig } from "../src/index.ts";
import { werewolfPromptKit } from "../src/prompt/index.ts";
import { aimAt, forSeat, inRound, ofType, PINNED, play, SEATS, SEAT_IDS } from "./harness.ts";

const WOLVES = ["akela", "fenrir"];
const NO_DOCTOR = { wolf: 2, seer: 1, villager: 5 };
/** Wolves Akela and Fenrir, seer Lupin, doctor Ghost. */
const WITH_DOCTOR = { pins: { ...PINNED.pins, ghost: "doctor" } } as const;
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
    for (const m of messages) expect(m.audience).toEqual({ seats: WOLVES, spectator: true, opensAfterEpisode: true });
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
    const check = night.findIndex((e) => e.type === "seer_check");
    expect(night.slice(check, check + 2)).toEqual([
      { type: "seer_check", seer: "lupin", requestId: expect.any(String), target: "akela" },
      { type: "seer_result", seer: "lupin", target: "akela", isWolf: true },
    ]);
    // The kill alone waits for dawn.
    expect(inRound(events, 1, "dawn").map((e) => e.event).slice(1)).toEqual([{ type: "death", seat: "lupin", cause: "night", team: "village" }]);
    const result = ofType(events, "seer_result")[0];
    expect(result?.audience).toEqual({ seats: ["lupin"], spectator: true, opensAfterEpisode: true });
    // A dead seer doesn't act on later nights (WW1-NIGHT-4).
    expect(ofType(events, "seer_check").filter((c) => c.at.round > 1)).toEqual([]);
  });
});

describe("dawn", () => {
  it("[WW1-DAWN-1] announces the night's victim to everyone, without a role", async () => {
    const { events } = await play({ config: PINNED, overrides: killLobo });
    const death = ofType(inRound(events, 1, "dawn"), "death")[0];
    expect(death?.event).toEqual({ type: "death", seat: "lobo", cause: "night", team: "village" });
    expect(death?.audience).toEqual({ seats: "all", spectator: true });
  });
});

describe("day discussion", () => {
  it("[WW1-DAY-2] the single highest bidder speaks; bids are private to the bidder", async () => {
    const { events } = await play({
      config: PINNED,
      overrides: { ...killLobo, bid: (view) => ({ bid: view.seat === "ghost" ? 7 : view.seat === "hati" ? 5 : 2, reason: "" }) },
    });
    const day = inRound(events, 1, "day-discussion");
    // Ghost always bids highest, but can't speak twice in a row: Hati, the next highest, takes the round in between.
    expect(ofType(day, "utterance").map((u) => u.event.seat)).toEqual(["ghost", "hati", "ghost"]);
    for (const b of ofType(day, "bid_placed")) expect(b.audience).toEqual({ seats: [b.event.seat], spectator: false });
    for (const g of ofType(day, "floor_granted")) {
      expect(g.audience).toEqual({ seats: [], spectator: true });
      expect(g.event).toMatchObject({ policy: "bid", tieBreak: false });
      expect(g.event.breakdown).toEqual([]);
    }
  });

  it("[WW1-DAY-2] equal top bids are broken at random", async () => {
    const { events } = await play({ config: PINNED, overrides: { ...killLobo, bid: () => ({ bid: 3, reason: "" }) } });
    const grants = ofType(inRound(events, 1, "day-discussion"), "floor_granted");
    expect(grants.every((g) => g.event.tieBreak)).toBe(true);
    expect(new Set(grants.map((g) => g.event.seat)).size).toBeGreaterThan(1);
  });

  it("[WW1-DAY-2] whoever just spoke isn't asked to bid in the next round", async () => {
    const { events, asked } = await play({ config: { ...PINNED, caps: { discussionRounds: 4, wolfMessagesPerWolf: 1 } }, overrides: killLobo });
    const speakers = ofType(inRound(events, 1, "day-discussion"), "utterance").map((u) => u.event.seat);
    const bidRounds = [1, 2, 3, 4].map((i) =>
      asked.filter((a) => a.request.kind === "bid" && a.request.cap?.index === i && a.view.events.at(-1)?.at.round === 1).map((a) => a.seat),
    );
    expect(bidRounds[0]).toHaveLength(7);
    for (let i = 1; i < 4; i++) {
      expect(bidRounds[i]).toHaveLength(6);
      expect(bidRounds[i]).not.toContain(speakers[i - 1]);
      expect(speakers[i]).not.toBe(speakers[i - 1]);
    }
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
  it("[WW1-VOTE-1] every living seat votes for another living seat or for nobody", async () => {
    const { asked, events } = await play({ config: PINNED, overrides: killLobo });
    const voteRequests = asked.filter((a) => a.request.kind === "vote" && a.view.events.at(-1)?.at.round === 1);
    const living = SEAT_IDS.filter((s) => s !== "lobo");
    expect(voteRequests.map((a) => a.seat).sort()).toEqual([...living].sort());
    for (const { seat, request } of voteRequests) {
      expect([...request.options].sort()).toEqual([...living.filter((s) => s !== seat), "nobody"].sort());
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
    expect(ofType(inRound(events, 1, "vote"), "death")[0]?.event).toEqual({ type: "death", seat: "ghost", cause: "exile", team: "village" });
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
    expect(events.at(-3)?.event).toEqual({ type: "death", seat: "akela", cause: "exile", team: "wolves" });
  });

  it("[WW1-END-2] [WW1-END-3] the wolves win at the dawn a night kill brings parity", async () => {
    // Everyone votes for the next living seat, so every vote ties and nobody is exiled.
    const nextLiving = (view: SeatView, request: Request) => {
      const from = SEAT_IDS.indexOf(view.seat);
      const order = [...SEAT_IDS.slice(from + 1), ...SEAT_IDS.slice(0, from)];
      return aimAt(order.find((s) => request.options.includes(s)) as string);
    };
    // No doctor here, so every night kill lands and the timing is fixed.
    const { events, outcome } = await play({ config: { ...PINNED, roleMix: NO_DOCTOR }, overrides: { vote: nextLiving } });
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

describe("doctor", () => {
  it("[WW1-NIGHT-1] [WW1-NIGHT-6] protects after the seer, offered every living player including themselves", async () => {
    const { events, asked } = await play({ config: WITH_DOCTOR });
    const night = inRound(events, 1, "night").map((e) => e.event.type);
    expect(night.indexOf("doctor_protect")).toBeGreaterThan(night.indexOf("seer_result"));
    const first = asked.find((a) => a.request.kind === "protect");
    expect(first?.seat).toBe("ghost");
    expect([...(first?.request.options ?? [])].sort()).toEqual([...SEAT_IDS].sort());
    const protect = ofType(events, "doctor_protect")[0];
    expect(protect?.audience).toEqual({ seats: ["ghost"], spectator: true, opensAfterEpisode: true });
  });

  it("[WW1-NIGHT-6] never offers last night's choice, but offers it again a night later", async () => {
    const { asked, events } = await play({
      config: WITH_DOCTOR,
      // Wolves kill a different living non-doctor each night, and nobody is ever exiled, so there are at least three nights.
      overrides: { protect: () => aimAt("ghost"), kill: (_view: SeatView, request: Request) => aimAt(request.options.find((s) => s !== "ghost") as string), vote: () => aimAt("nobody") },
    });
    // One entry per request: a rejected answer is asked again with the same request id.
    const protects = asked.filter(
      (a, i) => a.request.kind === "protect" && asked.findIndex((b) => b.request.requestId === a.request.requestId) === i,
    );
    expect(protects.length).toBeGreaterThanOrEqual(2);
    // Night 1: ghost protects ghost. Night 2: ghost is barred, so the script's answer falls back to an offered player.
    expect(protects[0]?.request.options).toContain("ghost");
    expect(protects[1]?.request.options).not.toContain("ghost");
    const targets = ofType(events, "doctor_protect").map((p) => [p.at.round, p.event.target] as const);
    for (let i = 1; i < targets.length; i++) {
      const [round, target] = targets[i]!;
      const [prevRound, prevTarget] = targets[i - 1]!;
      if (round === prevRound + 1) expect(target).not.toBe(prevTarget);
    }
    expect(protects.length).toBeGreaterThanOrEqual(3);
    expect(protects[2]?.request.options).toContain("ghost");
  });

  it("[WW1-NIGHT-6] [WW1-DAWN-1] a protected victim survives; everyone hears only that nobody died", async () => {
    const { events } = await play({
      config: WITH_DOCTOR,
      overrides: { kill: () => aimAt("lobo"), protect: () => aimAt("lobo") },
    });
    const dawn = inRound(events, 1, "dawn");
    expect(ofType(dawn, "death")).toEqual([]);
    const prevented = ofType(dawn, "kill_prevented")[0];
    expect(prevented?.event).toEqual({ type: "kill_prevented", target: "lobo", doctor: "ghost" });
    expect(prevented?.audience).toEqual({ seats: [], spectator: true, opensAfterEpisode: true });
    const quiet = ofType(dawn, "no_night_death")[0];
    expect(quiet?.audience).toEqual({ seats: "all", spectator: true });
  });

  it("[WW1-NIGHT-6] an unprotected victim dies as before", async () => {
    const { events } = await play({
      config: WITH_DOCTOR,
      overrides: { kill: () => aimAt("lobo"), protect: () => aimAt("hati") },
    });
    expect(ofType(inRound(events, 1, "dawn"), "death")[0]?.event).toEqual({ type: "death", seat: "lobo", cause: "night", team: "village" });
    expect(ofType(events, "no_night_death").filter((e) => e.at.round === 1)).toEqual([]);
  });

  it("[WW1-NIGHT-6] a dead doctor protects nobody", async () => {
    const { asked, events } = await play({ config: WITH_DOCTOR, overrides: { kill: () => aimAt("ghost"), protect: () => aimAt("hati") } });
    const death = ofType(events, "death").find((d) => d.event.seat === "ghost");
    expect(death).toBeDefined();
    const afterDeath = asked.filter((a) => a.request.kind === "protect" && a.view.events.some((e) => e.seq === death!.seq));
    expect(afterDeath).toEqual([]);
  });
});

describe("vote for nobody", () => {
  const everyone = (target: string) => ({ vote: () => aimAt(target) });

  it("[WW1-VOTE-4] nobody with the most votes means no exile and no last words", async () => {
    const { events } = await play({ config: PINNED, overrides: { ...killLobo, ...everyone("nobody") } });
    const vote = inRound(events, 1, "vote");
    const result = ofType(vote, "vote_result")[0]?.event;
    expect(result?.exiled).toBeNull();
    expect(result?.counts).toEqual([{ target: "nobody", votes: 7 }]);
    expect(ofType(vote, "death")).toEqual([]);
    expect(inRound(events, 1, "last-words")).toEqual([]);
    for (const v of ofType(vote, "vote_revealed")) expect(v.event.target).toBe("nobody");
  });

  it("[WW1-VOTE-4] a tie between a player and nobody exiles nobody", async () => {
    // Seven living players: three vote Ghost, three vote nobody, Hati votes Lupin. Ghost and nobody tie 3–3.
    const plan: Record<string, string> = { akela: "ghost", fenrir: "ghost", lupin: "ghost", "white-fang": "nobody", ghost: "nobody", skoll: "nobody", hati: "lupin" };
    const { events } = await play({
      config: PINNED,
      overrides: { ...killLobo, vote: (view: SeatView) => aimAt(plan[view.seat] as string) },
    });
    const result = ofType(inRound(events, 1, "vote"), "vote_result")[0]?.event;
    expect(result?.exiled).toBeNull();
    expect([...(result?.tied ?? [])].sort()).toEqual(["ghost", "nobody"]);
  });

  it("[WW1-VOTE-4] a player with more votes than nobody is exiled", async () => {
    const plan: Record<string, string> = { akela: "ghost", fenrir: "ghost", lupin: "ghost", "white-fang": "ghost" };
    const { events } = await play({
      config: PINNED,
      overrides: { ...killLobo, vote: (view: SeatView) => aimAt(plan[view.seat] ?? "nobody") },
    });
    expect(ofType(inRound(events, 1, "vote"), "vote_result")[0]?.event.exiled).toBe("ghost");
  });
});

describe("jester", () => {
  /** Wolves Akela and Fenrir, seer Lupin, doctor Ghost, jester Hati. */
  const WITH_JESTER = {
    roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 },
    pins: { akela: "wolf", fenrir: "wolf", lupin: "seer", ghost: "doctor", hati: "jester" },
  } as const;

  it("[WW1-SETUP-1] deals a jester only when the config asks for one", async () => {
    const { events } = await play({ config: WITH_JESTER });
    expect(ofType(events, "role_assigned").find((r) => r.event.seat === "hati")?.event).toMatchObject({ role: "jester", team: "jester" });
    const plain = await play({ config: PINNED });
    expect(ofType(plain.events, "role_assigned").some((r) => r.event.role === "jester")).toBe(false);
  });

  it("[WW1-JESTER-2] [WW1-NIGHT-1] on the first night only, before the wolf meeting, the jester tells the audience its plan", async () => {
    const { asked, events } = await play({ config: WITH_JESTER, overrides: { kill: () => aimAt("lobo"), vote: () => aimAt("nobody") } });
    const plans = ofType(events, "jester_plan");
    expect(plans).toHaveLength(1);
    expect(plans[0]?.at).toEqual({ round: 1, phase: "night" });
    expect(plans[0]?.event).toMatchObject({ seat: "hati" });
    // the jester and the audience only: no other player sees it during the match (it opens after, WW1-END-6)
    expect(plans[0]?.audience).toEqual({ seats: ["hati"], spectator: true, opensAfterEpisode: true });
    const firstNight = inRound(events, 1, "night").map((e) => e.event.type);
    expect(firstNight.indexOf("jester_plan")).toBeLessThan(firstNight.indexOf("wolf_message"));
    expect(asked.filter((a) => a.request.kind === "jester-plan").map((a) => a.seat)).toEqual(["hati"]);
    // its reasoning stays private to the jester, like any other (ADR 7)
    const reasoning = events.find((e) => e.event.type === "reasoning" && e.event.requestId === plans[0]?.event.requestId);
    expect(reasoning?.audience).toEqual({ seats: ["hati"], spectator: false });
  });

  it("[WW1-JESTER-2] a match without a jester asks for no plan", async () => {
    const { asked, events } = await play({ config: PINNED });
    expect(ofType(events, "jester_plan")).toEqual([]);
    expect(asked.some((a) => a.request.kind === "jester-plan")).toBe(false);
  });

  it("[WW1-JESTER-2] the jester reads its own plan back in later prompts; nobody else does", async () => {
    const { events } = await play({ config: WITH_JESTER });
    const kit = werewolfPromptKit(parseConfig(WITH_JESTER), SEAT_IDS);
    const names = seatNames(events);
    const plan = ofType(events, "jester_plan")[0]!;
    expect(kit.describe(plan, "hati", names)).toBe(`[jester] You told the audience your plan: "${plan.event.text}"`);
    expect(seatView(events, "akela").events.some((e) => e.event.type === "jester_plan")).toBe(false);
    expect(seatView(events, "hati").events.some((e) => e.event.type === "jester_plan")).toBe(true);
  });

  it("[WW1-JESTER-1] an exiled jester wins alone and the match ends at once, with no last words", async () => {
    const { events, outcome } = await play({ config: WITH_JESTER, overrides: { kill: () => aimAt("lobo"), vote: () => aimAt("hati") } });
    // Hati can't vote for itself, so its answer falls back to an offered target; the other six votes exile it anyway.
    expect(outcome).toEqual({ winningTeam: "jester", winningSeats: ["hati"], reason: "the jester was exiled" });
    const death = ofType(events, "death").at(-1);
    expect(death?.event).toEqual({ type: "death", seat: "hati", cause: "exile", team: "jester" });
    expect(ofType(events, "last_words")).toEqual([]);
    expect(events.at(-2)?.event.type).toBe("roles_revealed");
  });

  it("[WW1-JESTER-1] [WW1-END-4] a jester killed at night is revealed as jester and has lost", async () => {
    const { events, outcome } = await play({
      config: WITH_JESTER,
      overrides: { kill: () => aimAt("hati"), protect: () => aimAt("lobo") },
    });
    const night = ofType(inRound(events, 1, "dawn"), "death")[0];
    expect(night?.event).toEqual({ type: "death", seat: "hati", cause: "night", team: "jester" });
    expect(outcome?.winningTeam).not.toBe("jester");
  });

  it("[WW1-JESTER-1] the seer sees the jester as not a wolf", async () => {
    const { events } = await play({ config: WITH_JESTER, overrides: { inspect: () => aimAt("hati") } });
    expect(ofType(events, "seer_result")[0]?.event).toMatchObject({ target: "hati", isWolf: false });
  });

  it("[WW1-JESTER-1] the jester never wins with the village", async () => {
    // Exile both wolves on days 1 and 2.
    const order = ["akela", "fenrir"];
    const { outcome } = await play({
      config: WITH_JESTER,
      overrides: {
        kill: () => aimAt("lobo"),
        vote: (view: SeatView) => {
          const round = view.events.at(-1)?.at.round ?? 1;
          const target = order[round - 1] ?? "nobody";
          return aimAt(view.seat === target ? "nobody" : target);
        },
      },
    });
    expect(outcome?.winningTeam).toBe("village");
    expect(outcome?.winningSeats).not.toContain("hati");
  });

  it("[WW1-JESTER-1] the jester's win comes first, even when its exile also brings wolf parity", () => {
    const state = {
      ...initialState(SEATS),
      roles: { akela: "wolf", fenrir: "wolf", lupin: "seer", ghost: "doctor", hati: "jester", "white-fang": "villager", skoll: "villager", lobo: "villager" },
      alive: { akela: true, fenrir: true, lupin: false, ghost: false, hati: false, "white-fang": true, skoll: false, lobo: false },
      jesterExiled: "hati",
    } as const;
    // Two wolves against one villager: parity, but the jester was just exiled.
    expect(checkEnd(state)).toEqual({ kind: "outcome", outcome: { winningTeam: "jester", winningSeats: ["hati"], reason: "the jester was exiled" } });
  });

  it("[WW1-END-4] a jester killed at night reads as jester in every player's prompt", async () => {
    const { events } = await play({ config: WITH_JESTER, overrides: { kill: () => aimAt("hati"), protect: () => aimAt("lobo") } });
    const kit = werewolfPromptKit(parseConfig(WITH_JESTER), SEAT_IDS);
    const death = ofType(events, "death").find((d) => d.event.seat === "hati")!;
    const names = { name: (s: string) => s };
    expect(kit.describe(death, "akela", names)).toBe("Dawn: hati was killed in the night. Team revealed: jester.");
    expect(kit.describe(death, "hati", names)).toBe("Dawn: you were killed in the night. Team revealed: jester.");
  });
});

