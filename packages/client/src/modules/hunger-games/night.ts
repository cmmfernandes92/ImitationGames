import type { HungerGamesBeat } from "./beats.ts";
import { SECTOR_NAMES, placeHexes } from "./board.ts";
import { afterNight, diedBy, droppedBy, fogNights, hungered, hurtBy, nameOf, standing, type HeldDeath, type HungerGamesScreen, type ShownOf } from "./state.ts";
import { capital, closingText, deathLine, names, narration } from "./words.ts";

/**
 * The night: the Gamemakers' room first (each ring they close, a sector gone, where their muttations go), then
 * the arena again with everything the night did shown together.
 */

/** The room is seen whole before anything is done in it. */
const entering = (state: HungerGamesScreen): HungerGamesBeat[] =>
  state.night.room ? [] : [{ place: "room", cut: true, shot: { name: "room" }, effects: [{ type: "speak", seat: null }], seconds: 3.6, cinematic: true }];

export function closing(e: ShownOf<"hexes_closed">, state: HungerGamesScreen): HungerGamesBeat[] {
  return [
    ...entering(state),
    { place: "room", cut: true, shot: { name: "closing", hexes: e.hexes }, effects: [{ type: "close", hexes: e.hexes }], line: narration(closingText(e.sector, e.ring)), seconds: 5.6, cinematic: true },
  ];
}

export function gone(e: ShownOf<"sector_closed">): HungerGamesBeat[] {
  const it = SECTOR_NAMES[e.sector];
  return [{ line: narration(`${capital(it)} ${it.endsWith("s") ? "are" : "is"} gone.`), seconds: 2.6 }];
}

export function stir(e: ShownOf<"muttations_stir">, state: HungerGamesScreen): HungerGamesBeat[] {
  const hexes = placeHexes(e.place);
  const there = standing(state, hexes);
  const text = there.length ? `They send muttations to ${names(state, there)}.` : "They send muttations.";
  return [...entering(state), { place: "room", cut: true, shot: { name: "send", hexes }, effects: [{ type: "mutts", hexes }], line: narration(text), seconds: 6.2, cinematic: true }];
}

export function sting(e: ShownOf<"muttations_attack">, state: HungerGamesScreen): HungerGamesBeat[] {
  const seats = standing(state, placeHexes(e.place));
  const first = seats[0];
  if (!first) return [];
  return [{ place: "arena", cut: true, shot: { name: "swarm", seat: first }, effects: [{ type: "sting", seats }], line: narration(`The tracker jackers sting ${names(state, seats)}.`), seconds: 6.5, cinematic: true }];
}

/** Back in the arena: the fog comes in, the night's harm and deaths in turn, and the swarms gather. */
export function morningAfter(state: HungerGamesScreen): HungerGamesBeat[] {
  const N = state.night;
  const beats: HungerGamesBeat[] = [];
  let s = hungered(state);
  const hunger = Object.fromEntries(N.hunger.map((e) => [e.tribute, { food: e.foodAfter, hearts: e.heartsAfter }]));
  const leaving = N.leaves.flat();
  const hasFog = N.closed.length > 0 || Object.keys(state.closing).length > 0;
  beats.push({
    place: "arena",
    cut: true,
    shot: { name: "arena" },
    effects: [
      { type: "hunger", tributes: hunger },
      ...(hasFog ? [{ type: "fog", nights: fogNights(afterNight(state)) } as const] : []),
      ...(N.closed.length || N.leaves.length ? [{ type: "leave", seats: standing(state, leaving), hexes: leaving } as const] : []),
    ],
    seconds: N.closed.length ? 9.5 : N.leaves.length ? 4 : 3,
  });

  const dead = new Set(N.deaths.map((d) => d.tribute));
  const hurt = new Set(N.hurts.map((e) => e.tribute));
  // a death the night held: its orb breaks and its things fall out of it, as by day; then they close into pods
  const dies = (d: HeldDeath) => {
    const t = s.tributes[d.tribute];
    if (!t) return;
    const kinds = t.items.map((i) => i.kind);
    const drop = N.drops.find((x) => x.tribute === d.tribute);
    beats.push({ shot: { name: "seat", seat: t.id }, effects: [...(kinds.length ? [{ type: "fall", seat: t.id, kinds } as const] : []), { type: "out", seat: t.id }], line: deathLine(state, t.id, d.cause), seconds: 3.6, cinematic: true });
    s = diedBy(s, t.id);
    if (!drop) return;
    if (drop.items.length) beats.push({ effects: [{ type: "pile", seat: t.id, hex: drop.hex, slot: t.slot, count: drop.items.length }], seconds: 1 });
    s = droppedBy(s, drop);
  };
  for (const harm of N.hurts) {
    const seat = harm.tribute;
    const fog = harm.cause === "closed sector";
    beats.push({
      shot: { name: fog ? "choke" : "seat", seat },
      effects: [{ type: fog ? "choke" : "hurt", seat, hearts: harm.heartsAfter }],
      line: narration(fog ? `The fog takes a heart from ${nameOf(state, seat)}.` : `${nameOf(state, seat)} loses a heart.`),
      seconds: 4.4,
      cinematic: true,
    });
    s = hurtBy(s, harm);
    // a death shows after the last harm the night did to that tribute
    const last = N.hurts.findLast((x) => x.tribute === seat) === harm;
    const d = N.deaths.find((x) => x.tribute === seat);
    if (d && last) dies(d);
  }
  // and those the night killed with no harm to show first (hunger: the cards showed it going)
  for (const d of N.deaths) if (!hurt.has(d.tribute)) dies(d);
  for (const hexes of N.stirs) {
    const seats = standing(state, hexes).filter((id) => !dead.has(id));
    const first = seats[0];
    if (!first) continue;
    beats.push({ shot: { name: "swarm", seat: first }, effects: [{ type: "swarm", seats }], line: narration(`Tracker jackers gather round ${names(state, seats)}.`), seconds: 8, cinematic: true });
  }
  return beats;
}
