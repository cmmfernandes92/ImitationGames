import { isVisibleTo, matchLog, matchRecord, runEpisode, seatNames } from "@ig/core/application";
import type { EventEnvelope, Seat, SeatId } from "@ig/core/domain";
import type { Agent } from "@ig/core/ports";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { parseConfig, werewolf } from "@ig/werewolf";
import { describeWerewolfEvent } from "@ig/werewolf/presentation";
import { werewolfPromptKit } from "@ig/werewolf/prompt";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { describe, expect, it } from "vitest";
import { createTerminalHumanAgent } from "../src/human.ts";
import { createTerminalView, formatStartLines } from "../src/terminal-view.ts";

const clock = { now: () => "2026-12-09T12:00:00.000Z" };

/**
 * Feeds valid plain-text answers to `createTerminalHumanAgent` so a whole scripted match can run
 * with the real terminal human prompt path (no stdin, no LLM calls).
 */
function autoHumanInput() {
  const prompts: string[] = [];
  return {
    prompts,
    input: {
      async question(prompt: string): Promise<string> {
        prompts.push(prompt);
        if (prompt.includes("Your bid")) return "2";
        if (prompt.includes("Why")) return "";
        if (prompt.includes("What you say")) return "Watching closely.";
        if (prompt.includes("What it mainly does")) return "";
        if (prompt.includes("Who you accuse")) return "";
        if (prompt.includes("Role you claim")) return "";
        if (prompt.includes("Your vote")) return "1";
        if (prompt.includes("Your announcement")) return "Going with my read.";
        if (prompt.includes("Your last words")) return "Good luck everyone.";
        if (prompt.includes("Target")) return "1";
        if (prompt.includes("One line to the audience")) return "";
        if (prompt.includes("Your plan")) return "Act suspicious.";
        if (prompt.includes("Your message to the wolves")) return "Let's stay calm.";
        return "";
      },
    },
  };
}

describe("terminal view role-leak protection (ADR 22, ADR 33)", () => {
  it("never prints other seats' fixed roles in the start line when a human or puppetmaster is at the terminal", () => {
    const seatPins = { akela: "wolf", fenrir: "wolf", lupin: "seer", ghost: "doctor", hati: "jester" };
    // Human viewer whose own role is not pinned
    const humanLines = formatStartLines({
      episodeId: "ww-1",
      who: "Test Human (you)",
      mixBase: "with a jester",
      seatPins,
      effort: undefined,
      memory: "no minds",
      seed: "s1",
      cap: "budget $3",
      viewer: "testhuman",
    }).join("\n");
    expect(humanLines).not.toMatch(/fixed roles:/i);
    expect(humanLines).not.toMatch(/akela=wolf|fenrir=wolf|lupin=seer|ghost=doctor|hati=jester/);
    expect(humanLines).not.toMatch(/\b(wolf|seer|doctor)\b/i);

    // Human viewer whose own role IS pinned: may show only their own pin, never others'
    const ownPinned = formatStartLines({
      episodeId: "ww-1",
      who: "Test Human (you)",
      mixBase: "with a jester",
      seatPins: { ...seatPins, testhuman: "villager" },
      effort: undefined,
      memory: "no minds",
      seed: "s1",
      cap: "budget $3",
      viewer: "testhuman",
    }).join("\n");
    expect(ownPinned).toContain("your role is fixed: villager");
    expect(ownPinned).not.toMatch(/akela=wolf|fenrir=wolf|lupin=seer|ghost=doctor|hati=jester/);

    // Spectator (no viewer): still prints all fixed roles
    const spectatorLines = formatStartLines({
      episodeId: "ww-1",
      who: "all AI",
      mixBase: "with a jester",
      seatPins,
      effort: undefined,
      memory: "no minds",
      seed: "s1",
      cap: "budget $3",
    }).join("\n");
    expect(spectatorLines).toContain("fixed roles: akela=wolf fenrir=wolf lupin=seer ghost=doctor hati=jester");
  });

  it("prints only the human seat's own projection, human prompts, and start line before roles_revealed", async () => {
    const humanSeat: Seat = { seatId: "testhuman", contestantId: "test-human", displayName: "Test Human", agentKind: "human" };
    // Replace the last seat with the human; pin every other role so we know exact secret roles to check against.
    const seats: Seat[] = [...FAMOUS_WOLVES.slice(0, 7), humanSeat];
    const seatPins: Record<SeatId, string> = { akela: "wolf", fenrir: "wolf", lupin: "seer", ghost: "doctor", hati: "jester", testhuman: "villager" };
    const config = parseConfig({ roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 }, seatPins });
    const kit = werewolfPromptKit(config, seats.map((s) => s.seatId));

    const startLines = formatStartLines({
      episodeId: "ww-human",
      who: "7 scripted, Test Human (you)",
      mixBase: "with a jester",
      seatPins,
      effort: undefined,
      memory: "no minds",
      seed: "leak-human",
      cap: "no spend cap",
      viewer: "testhuman",
    });
    const eventLinesBeforeReveal: string[] = [];
    const promptLinesBeforeReveal: string[] = [];
    let revealed = false;

    const { onEvent } = createTerminalView({
      viewer: "testhuman",
      kit,
      describe: describeWerewolfEvent,
      print: (line) => {
        if (!revealed) eventLinesBeforeReveal.push(line);
      },
    });

    const scripted = scriptedAgents(seats, "leak-human");
    const auto = autoHumanInput();
    const humanAgent = createTerminalHumanAgent({
      input: auto.input,
      print: (line) => {
        if (!revealed) promptLinesBeforeReveal.push(line);
      },
      kit,
    });
    const agents: Record<SeatId, Agent> = { ...scripted, testhuman: humanAgent };

    const seenEnvelopesBeforeReveal: EventEnvelope[] = [];
    const result = await runEpisode({
      module: werewolf,
      episodeId: "ww-human",
      seed: "leak-human",
      config,
      seats,
      agents,
      store: createMemoryEventStore(),
      clock,
      onEvent: (envelope) => {
        if (envelope.event.type === "roles_revealed") revealed = true;
        if (!revealed) seenEnvelopesBeforeReveal.push(envelope);
        onEvent(envelope);
      },
    });

    const names = seatNames(result.events);
    const expectedEventLines = seenEnvelopesBeforeReveal
      .filter((e) => isVisibleTo(e, { kind: "seat", seat: "testhuman" }))
      .map((e) => kit.describe(e, "testhuman", names))
      .filter((line): line is string => line !== undefined);

    // Every event line printed before roles_revealed is strictly the viewer's own projection.
    expect(eventLinesBeforeReveal).toEqual(expectedEventLines);

    // Start line, event lines, and human prompts never contain secret role assignments or private night lines of other seats.
    const allBeforeReveal = [...startLines, ...eventLinesBeforeReveal, ...promptLinesBeforeReveal].join("\n");
    expect(allBeforeReveal).not.toMatch(/\[wolf meeting\]|\[seer\]|\[doctor\]|\[jester\]/);
    expect(allBeforeReveal).not.toMatch(/akela=wolf|fenrir=wolf|lupin=seer|ghost=doctor|hati=jester/);
    expect(allBeforeReveal).not.toMatch(/The wolves are /);
  });

  it("shows direction_given to the guided seat's puppetmaster, never leaks other seats' roles, and hides directions from other seats", async () => {
    const seats: Seat[] = FAMOUS_WOLVES.map((s) => (s.seatId === "white-fang" ? { ...s, puppetmaster: "test-puppetmaster" } : s));
    const seatPins: Record<SeatId, string> = { akela: "wolf", fenrir: "wolf", lupin: "seer", ghost: "doctor", hati: "jester", "white-fang": "villager" };
    const config = parseConfig({ roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 }, seatPins });
    const kit = werewolfPromptKit(config, seats.map((s) => s.seatId));

    const startLines = formatStartLines({
      episodeId: "ww-guided",
      who: "8 scripted, white-fang guided by Test Puppetmaster",
      mixBase: "with a jester",
      seatPins,
      effort: undefined,
      memory: "no minds",
      seed: "leak-guided-day",
      cap: "no spend cap",
      viewer: "white-fang",
    });
    const eventLinesBeforeReveal: string[] = [];
    let revealed = false;
    const { onEvent } = createTerminalView({
      viewer: "white-fang",
      kit,
      describe: describeWerewolfEvent,
      print: (line) => {
        if (!revealed) eventLinesBeforeReveal.push(line);
      },
    });

    const asked = new Set<string>();
    const seenEnvelopesBeforeReveal: EventEnvelope[] = [];
    const result = await runEpisode({
      module: werewolf,
      episodeId: "ww-guided",
      seed: "leak-guided-day",
      config,
      seats,
      agents: scriptedAgents(seats, "leak-guided-day"),
      store: createMemoryEventStore(),
      clock,
      direction: async (seat, view) => {
        const started = [...view.events].reverse().find((e) => e.event.type === "phase_started")?.event as { round: number; phase: string } | undefined;
        if (!started || seat !== "white-fang") return undefined;
        const when = started.phase === "night" ? "night" : "day";
        const key = `${started.round}:${when}`;
        if (asked.has(key)) return undefined;
        asked.add(key);
        return asked.size === 1 ? "Question Akela gently." : undefined;
      },
      onEvent: (envelope) => {
        if (envelope.event.type === "roles_revealed") revealed = true;
        if (!revealed) seenEnvelopesBeforeReveal.push(envelope);
        onEvent(envelope);
      },
    });

    const names = seatNames(result.events);
    const expectedEventLines = seenEnvelopesBeforeReveal
      .filter((e) => isVisibleTo(e, { kind: "seat", seat: "white-fang" }))
      .map((e) => kit.describe(e, "white-fang", names))
      .filter((line): line is string => line !== undefined);
    expect(eventLinesBeforeReveal).toEqual(expectedEventLines);

    // Puppetmaster sees the dated direction_given line for white-fang, and the match log names their puppetmaster.
    expect(asked.size).toBeGreaterThan(0);
    expect(eventLinesBeforeReveal).toContain('Your puppetmaster\'s direction for day 1: "Question Akela gently." It applies to that day only.');
    expect(matchLog(result.events, describeWerewolfEvent).join("\n")).toContain('(White Fang\'s puppetmaster) "Question Akela gently."');
    // Start lines and event lines before reveal never leak other seats' secret roles.
    const beforeText = [...startLines, ...eventLinesBeforeReveal].join("\n");
    expect(beforeText).not.toMatch(/\[wolf meeting\]|\[seer\]|\[doctor\]|\[jester\]/);
    expect(beforeText).not.toMatch(/akela=wolf|fenrir=wolf|lupin=seer|ghost=doctor|hati=jester/);

    // No other seat sees direction_given during play OR in its post-episode MatchRecord; white-fang DOES see it in its MatchRecord.
    const dirEnvelope = result.events.find((e) => e.event.type === "direction_given");
    expect(dirEnvelope).toBeDefined();
    for (const seat of seats) {
      const record = matchRecord(result.events, seat.seatId, (e, self, n, ctx) => kit.describe(e, self, n, ctx))
        .flatMap((r) => r.lines)
        .join("\n");
      if (seat.seatId === "white-fang") {
        expect(isVisibleTo(dirEnvelope!, { kind: "seat", seat: seat.seatId })).toBe(true);
        expect(record).toContain("Question Akela gently.");
      } else {
        expect(isVisibleTo(dirEnvelope!, { kind: "seat", seat: seat.seatId })).toBe(false);
        expect(record).not.toContain("Question Akela gently.");
      }
    }
  });
});
