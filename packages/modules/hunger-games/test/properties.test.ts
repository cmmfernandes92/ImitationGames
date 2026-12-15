import { seatView, spectatorView } from "@ig/core/application";
import { foldEvents, type EventEnvelope } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { hungerGames } from "../src/index.ts";
import { ofType, play, SEATS, SEAT_IDS } from "./harness.ts";

/** Whole-match properties over many scripted matches. Every match must end through `game_over` with one victor. */
const MATCHES = Number(process.env.PROPERTY_MATCHES ?? 200);

/** Events no tribute ever sees: hidden stocks, the Gamemaker's reasons, the config, camp counts. */
const SPECTATOR_ONLY = new Set(["arena_opened", "stock_seeded", "pile_added", "cornucopia_restocked", "camp_count", "muttations_attack", "gamemaker_note", "trap_sprung", "death_cause", "items_dropped"]);
/** Events only the tribute named in `tribute` sees (with the spectator). */
const OWN_ONLY = new Set(["placed", "sighting", "orders_submitted", "item_used", "trap_set", "spyglass_used", "drew", "scavenged_nothing", "healed", "hunger", "damaged", "moved", "struck", "pod_used", "parachute_opened"]);
const BRIEFINGS = new Set(["talk_briefing", "orders_briefing", "loot_briefing"]);

describe(`whole-match properties over ${MATCHES} scripted matches`, async () => {
  const matches: ({ seed: string } & Awaited<ReturnType<typeof play>>)[] = [];
  for (let i = 0; i < MATCHES; i++) matches.push({ seed: `prop-${i}`, ...(await play({ seed: `prop-${i}` })) });

  it("HG1-END-1, HG1-END-2: every match ends with one living victor, never aborted", () => {
    for (const m of matches) {
      expect(m.error, m.seed).toBeUndefined();
      expect(m.ending.kind, m.seed).toBe("outcome");
      const winner = m.outcome?.winner;
      expect(winner, m.seed).toBeDefined();
      expect(m.state.tributes[winner as string]?.alive, m.seed).toBe(true);
      expect(Object.values(m.state.tributes).filter((t) => t.alive), m.seed).toHaveLength(1);
      expect(ofType(m.events, "game_over"), m.seed).toHaveLength(1);
    }
  });

  it("the state is the fold of the log (ADR 3)", () => {
    for (const m of matches.slice(0, 50)) expect(foldEvents(hungerGames, SEATS, m.events), m.seed).toEqual(m.state);
  });

  it("the same seed plays the same match", async () => {
    const again = await play({ seed: matches[0]?.seed ?? "prop-0" });
    expect(again.events).toEqual(matches[0]?.events);
  });

  it("no request falls back: the scripted tributes always answer legally", () => {
    for (const m of matches) expect(m.telemetry.filter((t) => t.fallback || !t.validFirstTry), m.seed).toEqual([]);
  });

  it("every request is answered from the asked tribute's own latest briefing for it", () => {
    for (const m of matches.slice(0, 50)) {
      for (const { seat, request, view } of m.asked) {
        const briefings = view.events.filter((e) => BRIEFINGS.has(e.event.type));
        const last = briefings.at(-1)?.event as { type: string; tribute: string } | undefined;
        expect(last?.type, m.seed).toBe(`${request.kind}_briefing`);
        expect(last?.tribute, m.seed).toBe(seat);
      }
    }
  });

  it("principle 3: no tribute sees another's briefing, whisper, sighting or own-only event, nor anything hidden", () => {
    const tributeOf = (e: EventEnvelope) => (e.event as unknown as { tribute?: string }).tribute;
    for (const m of matches.slice(0, 50)) {
      for (const seat of SEAT_IDS) {
        for (const e of seatView(m.events, seat).events) {
          const type = e.event.type;
          expect(SPECTATOR_ONLY.has(type), `${m.seed} ${seat} sees ${type}`).toBe(false);
          if (BRIEFINGS.has(type) || OWN_ONLY.has(type)) expect(tributeOf(e), `${m.seed} ${seat} sees ${type}`).toBe(seat);
          if (type === "whisper") {
            const w = e.event as unknown as { speaker: string; to: string };
            expect([w.speaker, w.to], m.seed).toContain(seat);
          }
          if (type === "reasoning") expect((e.event as unknown as { seat: string }).seat, m.seed).toBe(seat);
          expect(type, m.seed).not.toBe("aside");
        }
      }
    }
  });

  it("ADR 5: no tribute learns another's hearts or food, a trap's setter, or what is inside a pile, field by field", async () => {
    // With hearts in sight off, hearts reach a tribute only in events about itself.
    const blind = await Promise.all(Array.from({ length: 30 }, (_, i) => play({ seed: `blind-${i}`, config: { heartsInSight: false } })));
    const about = (e: Record<string, unknown>) => (e.tribute ?? e.victim) as string | undefined;
    for (const m of blind) {
      expect(m.ending.kind).toBe("outcome");
      for (const seat of SEAT_IDS) {
        for (const env of seatView(m.events, seat).events) {
          const e = env.event as unknown as Record<string, unknown>;
          if (BRIEFINGS.has(e.type as string) || e.type === "revived") continue;
          const where = `${e.type} seen by ${seat}`;
          if ("heartsAfter" in e || "foodAfter" in e) expect(about(e), where).toBe(seat);
          if ("items" in e) expect(about(e), where).toBe(seat);
          expect("setter" in e && e.type !== "trap_set", where).toBe(false);
        }
      }
    }
  });

  it("the spectator sees every event but the briefings and private reasoning", () => {
    for (const m of matches.slice(0, 50)) {
      const seen = new Set(spectatorView(m.events).map((e) => e.seq));
      for (const e of m.events) {
        const hidden = BRIEFINGS.has(e.event.type) || e.event.type === "reasoning";
        expect(seen.has(e.seq), `${m.seed} ${e.event.type}`).toBe(!hidden);
      }
    }
  });

  it("HG1-SLOT-1: no two living tributes ever share a slot on a hex", () => {
    for (const m of matches.slice(0, 50)) {
      const at: Record<string, { hex: string; slot: number }> = {};
      const alive = new Set(SEAT_IDS);
      for (const e of m.events) {
        if (e.event.type === "placed") at[e.event.tribute] = { hex: e.event.hex, slot: e.event.slot };
        if (e.event.type === "moved") at[e.event.tribute] = { hex: e.event.to, slot: e.event.slot };
        if (e.event.type === "died") alive.delete(e.event.tribute);
        if (e.event.type === "revived") alive.add(e.event.tribute);
        // Moves are recorded one by one, so a slot can look shared mid-step; check between phases.
        if (e.event.type !== "phase_started") continue;
        const taken = [...alive].filter((id) => at[id]).map((id) => `${at[id]?.hex}#${at[id]?.slot}`);
        expect(new Set(taken).size, `${m.seed} seq ${e.seq}`).toBe(taken.length);
      }
    }
  });
});
