import { answerSchema, renderPrompt, runEpisode, type RenderedPrompt } from "@ig/core/application";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import type { CoreEvent, EventEnvelope, Request, SeatId, SeatView } from "@ig/core/domain";
import type { Agent } from "@ig/core/ports";
import { describe, expect, it } from "vitest";
import { ANSWER_SCHEMAS, werewolf } from "../src/index.ts";
import { parseConfig } from "../src/domain/config.ts";
import { werewolfPromptKit } from "../src/prompt/index.ts";
import { FAMOUS_WOLVES, scriptedAgents } from "../src/scripted/index.ts";
import { play } from "./harness.ts";

const kit = werewolfPromptKit(parseConfig({}), FAMOUS_WOLVES.map((s) => s.seatId));
const identity = { contestantName: "Test Model" };

const UNSUPPORTED = ["minimum", "maximum", "multipleOf", "minLength", "maxLength", "minItems", "maxItems", "pattern"];

type Obj = { type: string; properties: Record<string, unknown>; required: string[]; additionalProperties: unknown };

/** Every (kind, request, view) the scripted match asked, one per kind, collected across a few seeds. */
async function sampleRequests() {
  const byKind = new Map<string, { request: Request; view: SeatView }>();
  for (const seed of ["test", "a", "b", "c", "d", "e"]) {
    const { asked } = await play({ seed });
    for (const a of asked) if (!byKind.has(a.request.kind)) byKind.set(a.request.kind, a);
  }
  // the jester's plan is only asked in a match that has a jester (WW1-JESTER-2)
  const withJester = await play({ seed: "test", config: { roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 } } });
  for (const a of withJester.asked) if (!byKind.has(a.request.kind)) byKind.set(a.request.kind, a);
  return byKind;
}

function walk(node: unknown, visit: (key: string, path: string) => void, path = "$"): void {
  if (Array.isArray(node)) node.forEach((n, i) => walk(n, visit, `${path}[${i}]`));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      visit(k, `${path}.${k}`);
      walk(v, visit, `${path}.${k}`);
    }
  }
}

function objects(node: unknown, out: Obj[] = []): Obj[] {
  if (Array.isArray(node)) node.forEach((n) => objects(n, out));
  else if (node && typeof node === "object") {
    if ((node as { type?: unknown }).type === "object") out.push(node as Obj);
    Object.values(node).forEach((v) => objects(v, out));
  }
  return out;
}

describe("werewolf prompt kit schemas", () => {
  it("has one answer schema per kind in ANSWER_SCHEMAS", () => {
    expect(Object.keys(kit.answers).sort()).toEqual(Object.keys(ANSWER_SCHEMAS).sort());
  });

  it("mirrors the Zod answer shapes but never asks for reasoning, is strict, and requires all keys but the optional speech fields", () => {
    for (const [kind, schema] of Object.entries(kit.answers)) {
      // reasoning is for scripted and human seats only; an AI seat's schema has none (ADR 23)
      const shape = Object.keys((ANSWER_SCHEMAS as Record<string, { shape: object }>)[kind]!.shape).filter((k) => k !== "reasoning");
      const root = schema as unknown as Obj;
      expect(Object.keys(root.properties).sort(), kind).toEqual([...shape].sort());
      for (const o of objects(schema)) expect(o.additionalProperties, kind).toBe(false);
      const optional = kind === "speech" ? ["accusing", "claimedRole"] : [];
      expect([...root.required].sort(), kind).toEqual(shape.filter((k) => !optional.includes(k)).sort());
    }
  });

  it("uses no unsupported JSON Schema keywords in the combined schema", () => {
    const schema = answerSchema(kit);
    walk(schema, (key, path) => {
      if (key !== "properties") expect(UNSUPPORTED, path).not.toContain(key);
    });
    const props = new Set<string>();
    objects(schema).forEach((o) => Object.keys(o.properties).forEach((k) => props.add(k)));
    for (const bad of UNSUPPORTED) expect(props.has(bad)).toBe(false);
  });

  it("covers every request kind in a scripted match", async () => {
    const seen = await sampleRequests();
    expect([...seen.keys()].sort()).toEqual(Object.keys(ANSWER_SCHEMAS).sort());
  });
});

interface Call {
  readonly seat: SeatId;
  readonly prompt: RenderedPrompt;
}

/** A scripted match whose reasoning and asides carry unique tokens; every call is rendered as an AI seat would see it. */
async function playRendered(seed: string) {
  const calls: Call[] = [];
  const base = scriptedAgents(FAMOUS_WOLVES, seed);
  let n = 0;
  const agents: Record<SeatId, Agent> = Object.fromEntries(
    FAMOUS_WOLVES.map((seat) => {
      const inner = base[seat.seatId]!;
      const agent: Agent = {
        async act(view, request) {
          calls.push({ seat: seat.seatId, prompt: renderPrompt({ identity, kit, view, request }) });
          const answer = (await inner.act(view, request)) as Record<string, unknown>;
          n++;
          if (typeof answer.reasoning === "string") answer.reasoning = `RSN-${seat.seatId}-${n}-token`;
          if (typeof answer.aside === "string") answer.aside = `ASD-${seat.seatId}-${n}-token`;
          return answer;
        },
      };
      return [seat.seatId, agent];
    }),
  );
  const result = await runEpisode({
    module: werewolf,
    episodeId: `ep-${seed}`,
    seed,
    config: {},
    seats: FAMOUS_WOLVES,
    agents,
    store: createMemoryEventStore(),
    clock: { now: () => "2026-10-26T12:00:00.000Z" },
  });
  return { calls, events: result.events as readonly EventEnvelope[] };
}

const join = (blocks: readonly { text: string }[]) => blocks.map((b) => b.text).join("");

describe("werewolf prompt caching and leaks", () => {
  it("keeps system text identical and the previous log a prefix, per seat", async () => {
    const { calls } = await playRendered("cache");
    const bySeat = new Map<SeatId, Call[]>();
    for (const c of calls) bySeat.set(c.seat, [...(bySeat.get(c.seat) ?? []), c]);
    // a seat killed before its first request may never be asked
    expect(bySeat.size).toBeGreaterThan(FAMOUS_WOLVES.length / 2);
    let compared = 0;
    for (const [seat, list] of bySeat) {
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1]!.prompt;
        const next = list[i]!.prompt;
        expect(join(next.system), seat).toBe(join(prev.system));
        expect(join(next.user).startsWith(join(prev.user.slice(0, -1))), seat).toBe(true);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(20);
  });

  it("calls them players, never seats, in everything a model reads", async () => {
    const { calls } = await playRendered("players");
    for (const c of calls) {
      const read = `${join(c.prompt.system)}${join(c.prompt.user)}${JSON.stringify(c.prompt.schema)}`;
      expect(read).not.toMatch(/\bseats?\b/i);
    }
  });

  it("tells the seer it is on the village team", async () => {
    const { calls } = await playRendered("players");
    const seerCall = calls.find((c) => join(c.prompt.user).includes("Your role: seer"));
    expect(seerCall).toBeDefined();
    expect(join(seerCall!.prompt.user)).toContain("Your role: seer (village team).");
    expect(join(seerCall!.prompt.user)).toMatch(/the seer \(village team\)/);
  });

  it("renders a byte-identical output schema for every call", async () => {
    const { calls } = await playRendered("schema");
    const first = JSON.stringify(calls[0]!.prompt.schema);
    expect(calls.length).toBeGreaterThan(20);
    for (const c of calls) expect(JSON.stringify(c.prompt.schema)).toBe(first);
  });

  it("marks at most 4 blocks for caching and never the request", async () => {
    const { calls } = await playRendered("marks");
    for (const { prompt } of calls) {
      const marked = [...prompt.system, ...prompt.user].filter((b) => b.cache).length;
      expect(marked).toBeLessThanOrEqual(4);
      expect(prompt.user.at(-1)!.cache).toBeUndefined();
    }
  });

  it("never shows a seat any reasoning, its own included, or any aside (ADR 23)", async () => {
    const { calls, events } = await playRendered("leaks");
    const reasoning = events.flatMap((e) => (e.event.type === "reasoning" ? [{ seat: (e.event as Extract<CoreEvent, { type: "reasoning" }>).seat, text: (e.event as Extract<CoreEvent, { type: "reasoning" }>).text }] : []));
    const asides = events.flatMap((e) => (e.event.type === "aside" ? [(e.event as Extract<CoreEvent, { type: "aside" }>).text] : []));
    expect(reasoning.length).toBeGreaterThan(10);
    expect(asides.length).toBeGreaterThan(0);
    for (const { seat, prompt } of calls) {
      const text = [...prompt.system, ...prompt.user].map((b) => b.text).join("\n");
      for (const r of reasoning) expect(text.includes(r.text), `${seat} sees ${r.seat}'s reasoning`).toBe(false);
      for (const a of asides) expect(text.includes(a), `${seat} sees an aside`).toBe(false);
    }
  });
});

describe("prompt wording (ADR 23)", () => {
  it("no prompt says reasoning or thinking, and every prompt forbids talking about the answer format", async () => {
    const { calls } = await playRendered("wording");
    expect(calls.length).toBeGreaterThan(50);
    for (const { seat, prompt } of calls) {
      const text = [...prompt.system, ...prompt.user].map((b) => b.text).join("\n");
      expect(/reasoning|thinking/i.test(text), `${seat}: ${text.match(/.{0,60}(reasoning|thinking).{0,60}/i)?.[0]}`).toBe(false);
      expect(text).toContain("Never mention the JSON, the schema, field names or the form in it, and call players by their names, never by their ids.");
      expect(JSON.stringify(prompt.schema)).not.toMatch(/reasoning/i);
    }
  });

  it("the bid offers a confessional, and the confessional request says it's private and to leave bids out", async () => {
    const { calls } = await playRendered("wording");
    const bid = calls.find((c) => c.prompt.user.at(-1)?.text.includes("bids for the floor"));
    expect(bid?.prompt.user.at(-1)?.text).toMatch(/confessional \(would you like a confessional\?/);
    expect(bid?.prompt.user.at(-1)?.text).toContain("Ask for a confessional when what you say in public can't be the whole truth");
    const confessional = calls.find((c) => c.prompt.user.at(-1)?.text.includes("You asked for a confessional, and it was granted."));
    expect(confessional, "a scripted match asks for at least one confessional").toBeDefined();
    const request = confessional!.prompt.user.at(-1)!.text;
    expect(request).toContain("The other players can't hear this.");
    expect(request).toContain("Don't mention bids");
  });

  it("dates each puppetmaster direction by its round and night/day, and keeps old directions dated when a later day starts", async () => {
    // Pin Akela as a wolf so Akela acts on night 1 and survives into day 1 (wolves never kill each other).
    const seats = FAMOUS_WOLVES.map((s) => (s.seatId === "akela" ? { ...s, puppetmaster: "test-puppetmaster" } : s));
    const config = parseConfig({ seatPins: { akela: "wolf" } });
    const guidedKit = werewolfPromptKit(config, seats.map((s) => s.seatId));
    const base = scriptedAgents(seats, "dated-dir");
    const akelaPrompts: { round: number; phase: string; prompt: RenderedPrompt }[] = [];
    const agents: Record<SeatId, Agent> = Object.fromEntries(
      seats.map((seat) => {
        const inner = base[seat.seatId]!;
        if (seat.seatId !== "akela") return [seat.seatId, inner];
        return [
          seat.seatId,
          {
            async act(view, request) {
              const started = [...view.events].reverse().find((e) => e.event.type === "phase_started")?.at;
              if (started) akelaPrompts.push({ round: started.round, phase: started.phase, prompt: renderPrompt({ identity, kit: guidedKit, view, request }) });
              return inner.act(view, request);
            },
          } satisfies Agent,
        ];
      }),
    );

    const asked = new Set<string>();
    await runEpisode({
      module: werewolf,
      episodeId: "ep-dated-dir",
      seed: "dated-dir",
      config,
      seats,
      agents,
      store: createMemoryEventStore(),
      clock: { now: () => "2026-12-10T00:00:00.000Z" },
      direction: async (seat, view) => {
        if (seat !== "akela") return undefined;
        const started = [...view.events].reverse().find((e) => e.event.type === "phase_started")?.event as { round: number; phase: string } | undefined;
        if (!started) return undefined;
        const when = started.phase === "night" ? "night" : "day";
        const key = `${started.round}:${when}`;
        if (asked.has(key)) return undefined;
        asked.add(key);
        if (key === "1:night") return "Pick someone quiet tonight.";
        if (key === "1:day") return "Defend Fenrir softly.";
        return undefined;
      },
    });

    const night1 = akelaPrompts.find((p) => p.round === 1 && p.phase === "night");
    const day1 = akelaPrompts.find((p) => p.round === 1 && p.phase === "day-discussion");
    expect(night1).toBeDefined();
    expect(day1).toBeDefined();

    const night1Text = join(night1!.prompt.user);
    const day1Text = join(day1!.prompt.user);

    expect(night1Text).toContain('Your puppetmaster\'s direction for night 1: "Pick someone quiet tonight." It applies to that night only.');
    // After day 1 starts, the night 1 direction still shows verbatim with night 1, alongside the new day 1 direction.
    expect(day1Text).toContain('Your puppetmaster\'s direction for night 1: "Pick someone quiet tonight." It applies to that night only.');
    expect(day1Text).toContain('Your puppetmaster\'s direction for day 1: "Defend Fenrir softly." It applies to that day only.');
    // Prompt cache prefix stays intact across the phase transition.
    expect(day1Text.startsWith(join(night1!.prompt.user.slice(0, -1)))).toBe(true);
  });
});
