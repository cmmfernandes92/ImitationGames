import { everyone, spectatorOnly, type SeatId } from "@ig/core/domain";
import { hexClosed } from "../domain/arena.ts";
import { SECTORS, SECTOR_NAMES, campPlace, campPlaceLabel, cell, sectorHexes } from "../domain/board.ts";
import type { SectorId } from "../domain/config.ts";
import { campersAt, closureWeights, finalRoom } from "../domain/gamemaker.ts";
import { weighted } from "../domain/random.ts";
import { alive } from "../domain/state.ts";
import { seenBy } from "./audience.ts";
import { live, type Live } from "./live.ts";
import { die, hurt } from "./deaths.ts";
import { checkVictory, showSky, tieRulePick } from "./ending.ts";
import type { HungerGamesContext, HungerGamesPhase } from "./types.ts";

/**
 * HG1-NIGHT-1..8: camp counts, hunger, the Gamemaker (muttations that strike, closures that spread and
 * start, closed hexes that hurt, sudden death, muttations that stir), then the night sky. A step that
 * ends the match stops the phase there.
 */
export const night: HungerGamesPhase = async (ctx) => {
  const now = live(ctx);
  const config = ctx.config;
  const gm = config.gamemaker;
  const night = ctx.round;

  // HG1-NIGHT-1: where everyone ended the day. "The same place" is one landmark, the Cornucopia, or one plains hex.
  for (const t of alive(now.state())) {
    const place = campPlace(now.board, t.hex);
    const prev = now.state().camp[t.id];
    ctx.emit({ type: "camp_count", tribute: t.id, place, count: prev && prev.place === place ? prev.count + 1 : 1 }, spectatorOnly);
  }

  // HG1-NIGHT-2: hunger.
  {
    const deaths: SeatId[] = [];
    for (const { id } of alive(now.state())) {
      const t = now.t(id);
      if (t.food > 0) {
        ctx.emit({ type: "hunger", tribute: id, foodAfter: Math.max(0, t.food - config.hungerFoodLoss), heartsAfter: t.hearts }, seenBy([id]));
        continue;
      }
      const heartsAfter = Math.max(0, t.hearts - config.starvationDamage);
      ctx.emit({ type: "hunger", tribute: id, foodAfter: 0, heartsAfter }, seenBy([id]));
      if (heartsAfter === 0) {
        die(ctx, id, "hunger");
        deaths.push(id);
      }
    }
    checkVictory(ctx, deaths);
  }

  // HG1-NIGHT-3: muttations strike first ("ending the day" damage lands before tonight's closures).
  {
    const deaths: SeatId[] = [];
    muttationsAttack(ctx, now, night, deaths);
    checkVictory(ctx, deaths);
  }

  // HG1-NIGHT-4: closures spread one ring inward, then tonight's new closure starts on a sector's outer ring.
  advanceClosures(ctx, now, night);
  gamemakerEvents(ctx, now, night);

  // HG1-NIGHT-5: everyone on a closed hex is hurt, the night it closes too.
  {
    const deaths: SeatId[] = [];
    for (const { id } of alive(now.state())) {
      const t = now.t(id);
      if (!hexClosed(now.state(), now.board, t.hex)) continue;
      const sector = cell(now.board, t.hex).sector;
      hurt(ctx, id, gm.closedHexDamage, "closed sector", `On a closed hex of ${sector ? SECTOR_NAMES[sector] : "the arena"} at night`, deaths);
    }
    checkVictory(ctx, deaths);
  }

  // HG1-NIGHT-6: sudden death starts the night the last sector closes.
  if (SECTORS.every((sid) => now.state().sectors[sid].status === "closed")) {
    const deaths: SeatId[] = [];
    ctx.emit({ type: "gamemaker_note", text: `Every sector is closed → sudden death: everyone loses ${gm.suddenDeathDamage} heart.` }, spectatorOnly);
    for (const { id } of alive(now.state())) hurt(ctx, id, gm.suddenDeathDamage, "sudden death", "Sudden death", deaths);
    checkVictory(ctx, deaths);
  }

  newCampers(ctx, now, night);

  // HG1-NIGHT-8.
  showSky(ctx);

  // HG1-END-3: a safety cap, not a rule. Reaching it is a rules bug; the match is aborted, with the tie rule's pick on record.
  if (night >= config.maxDays) {
    const { winner, why } = tieRulePick(ctx, alive(now.state()).map((t) => t.id));
    ctx.emit({ type: "game_over", ending: "day cap", winner, reason: `Day cap reached at day ${night}: a rules bug, so the match is aborted (the tie rule among the living would pick ${now.t(winner).name}: ${why})` }, everyone);
  }
};

/** Close one ring of a sector: its hexes at that distance from the Cornucopia. */
function closeRing(ctx: HungerGamesContext, now: Live, sector: SectorId, ring: number): void {
  const hexes = sectorHexes(now.board, sector).filter((k) => cell(now.board, k).ring === ring);
  ctx.emit({ type: "hexes_closed", sector, ring, hexes }, everyone);
  if (ring === 1) ctx.emit({ type: "sector_closed", sector }, everyone);
}

/** Every closing sector closes its next ring inward, one a night. */
function advanceClosures(ctx: HungerGamesContext, now: Live, night: number): void {
  for (const sid of SECTORS) {
    const sec = now.state().sectors[sid];
    if (sec.status !== "closing" || sec.front === null || sec.front <= 1) continue;
    const ring = sec.front - 1;
    closeRing(ctx, now, sid, ring);
    ctx.emit({ type: "gamemaker_note", text: `Night ${night}: the closure of ${SECTOR_NAMES[sid]} spreads to ring ${ring}.` }, spectatorOnly);
  }
}

/**
 * The Gamemaker's nightly pick: a closure, a feast or nothing, closures and feasts likelier the longer
 * nobody dies. Then the guarantee (from a set night, at least one sector starts closing every night)
 * and the deadline it implies (every sector closed by a set night).
 */
function gamemakerEvents(ctx: HungerGamesContext, now: Live, night: number): void {
  const config = ctx.config;
  const gm = config.gamemaker;
  const note = (text: string) => ctx.emit({ type: "gamemaker_note", text }, spectatorOnly);
  if (night <= gm.graceDays) {
    note(`Night ${night}: grace period (days 1–${gm.graceDays}) → no events.`);
    return;
  }
  const open = (): SectorId[] => SECTORS.filter((sid) => now.state().sectors[sid].status === "open");
  const sectorOfTribute = (hex: string) => {
    const sector = cell(now.board, hex).sector;
    return sector ? SECTOR_NAMES[sector] : "the Cornucopia";
  };
  const startClosure = (why: string): boolean => {
    const { pool, loners, gap } = closureWeights(now.state(), now.board);
    const sid = weighted(ctx.rng, pool);
    if (!sid) return false;
    closeRing(ctx, now, sid, config.boardRadius);
    const lean = loners.length
      ? `leaning towards ${loners.map((t) => `${t.name} (${sectorOfTribute(t.hex)})`).join(", ")}, ${gap} hexes from anyone; that sector weighs ${1 + gm.isolationWeight}, other open sectors 1`
      : "nobody is alone (everyone has a tribute within 1 hex), open sectors weighted equally";
    note(`${why} → ${SECTOR_NAMES[sid]} starts closing from its outer ring (${lean}).`);
    return true;
  };

  const s = now.state();
  const sinceDeath = night - s.lastDeathDay;
  const escalation = 1 + gm.escalationPerNight * Math.max(0, sinceDeath - 1);
  const allClosing = open().length === 0;
  const options = [
    { item: "closure", weight: open().length ? gm.weights.closure * escalation : 0 },
    // No new feasts once every sector is closing or closed.
    { item: "feast", weight: s.feastRestockDay === null && !allClosing ? gm.weights.feast * escalation : 0 },
    { item: "nothing", weight: gm.weights.nothing },
  ];
  const pick = weighted(ctx.rng, options) ?? "nothing";
  const deathText = s.lastDeathDay === 0 ? `no deaths yet (${sinceDeath} days)` : sinceDeath === 0 ? "a death today" : sinceDeath === 1 ? "a death yesterday" : `no deaths for ${sinceDeath - 1} day(s)`;
  const weights = options.map((o) => `${o.item} ${o.weight.toFixed(1)}`).join(", ");
  let startedTonight = false;
  if (pick === "closure") startedTonight = startClosure(`Night ${night}: ${deathText}, escalation ×${escalation.toFixed(1)} [${weights}] → closure`);
  else if (pick === "feast") {
    ctx.emit({ type: "feast_announced", restockDay: night + 1 }, everyone);
    note(`Night ${night}: ${deathText}, escalation ×${escalation.toFixed(1)} [${weights}] → feast at the Cornucopia tomorrow.`);
  } else note(`Night ${night}: ${deathText} [${weights}] → no event.`);

  if (night >= gm.guaranteeStartNight && !startedTonight && open().length) startedTonight = startClosure(`Night ${night} ≥ ${gm.guaranteeStartNight}: guarantee, no sector warned yet tonight`);
  // A sector takes boardRadius nights to close, so the last one must start by this night.
  const lastStartNight = gm.allClosedByNight - (config.boardRadius - 1);
  while (open().length > 0 && open().length > lastStartNight - night + 1) {
    if (!startClosure(`Deadline: all sectors closed by night ${gm.allClosedByNight}, ${open().length} still open`)) break;
  }
}

/**
 * HG1-NIGHT-3: muttations strike everyone who ended the day at their place, harder each night, while a
 * camper keeps ending its days there. With no camper left (or once the Cornucopia is the final room),
 * they leave before striking. Armour and hiding don't help, and nobody is credited with the kill.
 */
function muttationsAttack(ctx: HungerGamesContext, now: Live, night: number, deaths: SeatId[]): void {
  const gm = ctx.config.gamemaker;
  for (const [place, m] of Object.entries(now.state().muttations)) {
    const campers = campersAt(now.state(), place);
    const final = finalRoom(now.state(), place);
    if (!campers.length || final) {
      ctx.emit({ type: "muttations_leave", place, label: m.label }, everyone);
      ctx.emit(
        {
          type: "gamemaker_note",
          text: `Night ${night}: ${final ? "every sector is closed or warned, so the Cornucopia is the final room" : `no camper ended the day at ${m.label}`} → the muttations leave, escalation resets.`,
        },
        spectatorOnly,
      );
      continue;
    }
    const damage = m.level === 0 ? gm.muttationBaseDamage : m.level + gm.muttationEscalation;
    ctx.emit({ type: "muttations_attack", place, label: m.label, damage }, spectatorOnly);
    const there = alive(now.state()).filter((t) => campPlace(now.board, t.hex) === place);
    ctx.emit(
      { type: "gamemaker_note", text: `Night ${night}: camper(s) ${campers.map((t) => t.name).join(", ")} still at ${m.label} → muttations strike for ${damage} (${there.length} there).` },
      spectatorOnly,
    );
    for (const t of there) hurt(ctx, t.id, damage, "muttation", `Muttations at ${m.label} (strength ${damage})`, deaths);
  }
}

/**
 * HG1-NIGHT-7: muttations stir at every place with a camper, never naming who. A tribute that was
 * already a camper when the grace period ended triggers them on the first night allowed.
 */
function newCampers(ctx: HungerGamesContext, now: Live, night: number): void {
  const gm = ctx.config.gamemaker;
  if (night <= gm.graceDays) return;
  for (const { id } of alive(now.state())) {
    const s = now.state();
    const t = now.t(id);
    const c = s.camp[id];
    if (!c || c.count < gm.campThreshold || s.muttations[c.place] || finalRoom(s, c.place)) continue;
    const label = campPlaceLabel(c.place);
    ctx.emit({ type: "muttations_stir", place: c.place, label }, everyone);
    ctx.emit({ type: "gamemaker_note", text: `Night ${night}: ${t.name} has ended ${c.count} days in a row at ${label} → "Muttations stir at ${label}."` }, spectatorOnly);
  }
}
