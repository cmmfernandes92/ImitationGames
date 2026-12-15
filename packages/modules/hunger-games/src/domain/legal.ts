import { canSee, hasFreeSlot, hexClosed, hexClosesTonight, hideAllowedAt, needsSlot } from "./arena.ts";
import { CORNUCOPIA, DIRS, SECTOR_NAMES, campPlace, cell, distance, key, neighbours, parse, placeLabel, type Board } from "./board.ts";
import type { ActionOption, ItemUseOption, LegalLoot, LegalOrders, LootOption, MoveOption } from "./briefing.ts";
import { configOf, tribute, type HungerGamesState, type TributeState } from "./state.ts";
import type { OrdersDecision } from "./types.ts";

/** The engine works out every legal option, so no agent ever has to (HG1-ORDERS-1). */

const capitalFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Where a move takes a tribute, by name: places are named, never compass points. */
export function moveWords(board: Board, from: string, to: string): string {
  const a = cell(board, from);
  const b = cell(board, to);
  if (to === from) return `stay in ${placeLabel(board, to)}`;
  if (to === CORNUCOPIA) return "into the Cornucopia";
  if (a.sector !== b.sector) return `across into ${placeLabel(board, to)}`;
  if (b.ring > a.ring) return `out to ${placeLabel(board, to)}`;
  if (b.ring < a.ring) return `back toward the Cornucopia, to ${placeLabel(board, to)}`;
  return `along ${placeLabel(board, to)}`;
}

/** What is at a hex, in words. `place`: false leaves out its name, for a line that has named it already (a move). */
export function describeHex(s: HungerGamesState, board: Board, hex: string, { place = true } = {}): string {
  const config = configOf(s);
  const c = cell(board, hex);
  const parts: string[] = [];
  if (c.terrain === "cornucopia") {
    if (place) parts.push("the Cornucopia");
  } else parts.push(place ? `${placeLabel(board, hex)} (${c.terrain})` : c.terrain);
  // what it borders that is somewhere else: another sector, or the Cornucopia
  const near = new Set<string>();
  for (const n of neighbours(board, hex)) {
    const nc = cell(board, n);
    if (nc.sector && nc.sector !== c.sector) near.add(SECTOR_NAMES[nc.sector]);
    if (nc.terrain === "cornucopia" && c.terrain !== "cornucopia") near.add("the Cornucopia");
  }
  if (near.size && c.terrain !== "cornucopia") parts.push(`next to ${[...near].join(" and ")}`);
  if (c.sector) {
    const sec = s.sectors[c.sector];
    const dmg = config.gamemaker.closedHexDamage;
    // (the place already names its sector: only what the closure means here is added)
    if (hexClosed(s, board, hex)) parts.push(`CLOSED HEX: costs ${dmg} heart every night you are on it`);
    else if (hexClosesTonight(s, board, hex)) parts.push(`CLOSING: this hex closes TONIGHT, ending today here costs ${dmg} heart`);
    else if (sec.status === "closing") parts.push(`${SECTOR_NAMES[c.sector]} is CLOSING: the closure is spreading from its outer ring towards the Cornucopia`);
  }
  const mut = s.muttations[campPlace(board, hex)];
  if (mut) {
    const gm = config.gamemaker;
    const next = mut.level === 0 ? gm.muttationBaseDamage : mut.level + gm.muttationEscalation;
    parts.push(`MUTTATIONS here: ending the day here costs ${next} heart${next > 1 ? "s" : ""} while a camper stays`);
  }
  return `${parts.length ? `${parts.join("; ")} ` : ""}[hex ${hex}]`;
}

/** The hex a move id takes a tribute to. */
export function moveTarget(board: Board, from: string, move: string): string {
  if (move === "stay" || move === "grab") return from;
  if (move === "rush") return CORNUCOPIA;
  if (move.startsWith("sprint:")) return move.slice(7);
  const d = DIRS.find((x) => x.name === move);
  if (!d) return from;
  const { q, r } = parse(from);
  const k = key(q + d.dq, r + d.dr);
  return board.cells.has(k) ? k : from;
}

/** HG1-ORDERS-2, HG1-ORDERS-3: each sprint step goes one ring further out (day 1) or one ring in (the escape sprint). */
function sprintDestinations(s: HungerGamesState, board: Board, from: string, inward = false): { to: string; path: string[] }[] {
  const out = new Map<string, string[]>();
  const max = configOf(s).sprintMaxHexes;
  const walk = (hex: string, path: string[], steps: number) => {
    if (steps === max) return;
    const { q, r } = parse(hex);
    for (const d of DIRS) {
      const n = key(q + d.dq, r + d.dr);
      if (!board.cells.has(n)) continue;
      if (distance(n, CORNUCOPIA) !== distance(hex, CORNUCOPIA) + (inward ? -1 : 1)) continue;
      const p = [...path, d.name];
      if (!out.has(n)) out.set(n, p);
      walk(n, p, steps + 1);
    }
  };
  walk(from, [], 0);
  return [...out.entries()].map(([to, path]) => ({ to, path }));
}

/** HG1-ORDERS-3: the escape sprint is open on a closed hex or one that closes tonight. */
export function canEscape(s: HungerGamesState, board: Board, hex: string): boolean {
  return configOf(s).escapeSprint && !!cell(board, hex).sector && (hexClosed(s, board, hex) || hexClosesTonight(s, board, hex));
}

export function legalOrders(s: HungerGamesState, board: Board, t: TributeState): LegalOrders {
  const config = configOf(s);
  const others = s.order.map((id) => tribute(s, id)).filter((x) => x.alive && x.id !== t.id);
  const attackLabel = (o: TributeState) => {
    const where = canSee(s, board, t, o) ? `you can see them at ${describeHex(s, board, o.hex)}` : "not in your sight";
    return `Attack ${o.name} (${where})${config.attackScavenges ? "; you also scavenge after combat, hit or miss" : ""}`;
  };
  const attacks: ActionOption[] = others.map((o) => ({ id: `attack:${o.id}`, label: attackLabel(o) }));

  if (s.day === 1) {
    // HG1-ORDERS-2: the gong.
    const moves: MoveOption[] = [
      { id: "rush", to: CORNUCOPIA, label: "Rush: move into the Cornucopia, then Scavenge or Attack", actions: ["scavenge", ...attacks.map((a) => a.id)] },
      {
        id: "grab",
        to: t.hex,
        label: `Grab and stay: don't move, scavenge ${config.ringFood ? "one pod from the pile on your starting hex (its minor item and its food)" : "the minor item on your starting hex"} (${describeHex(s, board, t.hex)})`,
        actions: ["scavenge"],
      },
    ];
    for (const d of sprintDestinations(s, board, t.hex)) {
      moves.push({ id: `sprint:${d.to}`, to: d.to, label: `Sprint out to ${describeHex(s, board, d.to)} (no action)`, actions: ["none"] });
    }
    return {
      day1: true,
      moves,
      actions: [
        { id: "scavenge", label: "Scavenge (Rush: draw from the Cornucopia; Grab: one pod from your starting hex)" },
        { id: "none", label: "Nothing (Sprint only)" },
        ...attacks,
      ],
      itemUses: [],
    };
  }

  const baseActions = ["scavenge", "hide", "rest", ...attacks.map((a) => a.id)];
  // HG1-RES-4: a setter is caught by its own trap, and is warned before it walks back in. The warning comes from
  // what the setter believes, so it also shows for a trap someone else has sprung since.
  const trapNote = (to: string): string => {
    const mine = (s.ownTraps[t.id] ?? []).filter((x) => x.hex === to);
    if (!mine.length) return "";
    if (to === t.hex) return ". Your own trap is set here; staying does not spring it";
    const dmg = config.trapDamage;
    return `. WARNING: YOUR OWN TRAP is set here (day ${mine.map((x) => x.day).join(", ")}). Moving in springs it on you: −${dmg} heart${dmg > 1 ? "s" : ""}${t.hearts <= dmg ? ", WHICH KILLS YOU" : ""}, and your attack fails. (Not if another tribute has sprung it since; you would not know.)`;
  };
  const move = (id: string, to: string, label: string): MoveOption => ({
    id,
    to,
    label: `${label}${trapNote(to)}`,
    actions: baseActions.filter((a) => a !== "hide" || hideAllowedAt(s, board, to)),
  });
  const moves: MoveOption[] = [move("stay", t.hex, `Stay: ${describeHex(s, board, t.hex)}`)];
  // each move says first where it goes, by name, then what is there
  const { q, r } = parse(t.hex);
  for (const d of DIRS) {
    const n = key(q + d.dq, r + d.dr);
    if (board.cells.has(n)) moves.push(move(d.name, n, `${capitalFirst(moveWords(board, t.hex, n))}: ${describeHex(s, board, n, { place: false })}`));
  }
  const escape = canEscape(s, board, t.hex);
  if (escape) {
    for (const d of sprintDestinations(s, board, t.hex, true)) {
      moves.push({
        id: `sprint:${d.to}`,
        to: d.to,
        label: `Escape sprint back toward the Cornucopia, away from the closure, to ${describeHex(s, board, d.to)} (no action today)${trapNote(d.to)}`,
        actions: ["none"],
      });
    }
  }

  const actions: ActionOption[] = [
    { id: "scavenge", label: "Scavenge: open one random pod where you end the day (the pile on the hex and the stock kept on that hex, as one pool)" },
    { id: "hide", label: `Hide: attacks can't damage you today (only if you end in ${config.hideTerrains.join("/")})` },
    { id: "rest", label: `Rest: heal ${config.restHeal} heart at the end of the day` },
    ...attacks,
    ...(escape ? [{ id: "none", label: "Nothing (escape sprint only)" }] : []),
  ];

  const itemUses: ItemUseOption[] = [];
  const sameHex = others.filter((o) => o.hex === t.hex);
  for (const it of t.items) {
    if (it.kind === "food") itemUses.push({ id: `eat:${it.id}`, itemId: it.id, label: `Eat food (+${config.foodPodFood} food, max ${config.maxFood}; you have ${t.food})` });
    if (it.kind === "medicine") itemUses.push({ id: `medicine:${it.id}`, itemId: it.id, label: `Take medicine (+${config.medicineHearts} heart, max ${config.maxHearts}; you have ${t.hearts})` });
    if (it.kind === "trap")
      itemUses.push({
        id: `trap:${it.id}`,
        itemId: it.id,
        label: `Set the trap in your current hex (before moving): the next tribute to move in takes ${config.trapDamage} damage and its attack fails. It catches you too if you move back in`,
      });
    if (it.kind === "spyglass") itemUses.push({ id: `spyglass:${it.id}`, itemId: it.id, label: `Use the spyglass: +${config.spyglassBonus} sight at dusk today, then it is gone` });
    itemUses.push({ id: `drop:${it.id}`, itemId: it.id, label: `Drop your ${it.kind} in your current hex (before moving); it joins the pile there` });
    for (const o of sameHex) itemUses.push({ id: `give:${it.id}:${o.id}`, itemId: it.id, label: `Give your ${it.kind} to ${o.name} (same hex)` });
  }
  return { day1: false, moves, actions, itemUses };
}

/** Why a set of orders isn't legal, in words the tribute can act on, or null when it is. */
export function validateOrders(legal: LegalOrders, d: OrdersDecision): string | null {
  const move = legal.moves.find((m) => m.id === d.move);
  if (!move) return `"${d.move}" is not one of your moves. Pick one of: ${legal.moves.map((m) => m.id).join(", ")}.`;
  if (!legal.actions.some((a) => a.id === d.action)) return `"${d.action}" is not one of your actions.`;
  if (!move.actions.includes(d.action)) return `Action "${d.action}" is not allowed with move "${d.move}". Allowed with that move: ${move.actions.join(", ")}.`;
  const used = new Set<string>();
  for (const u of d.itemUses) {
    const option = legal.itemUses.find((x) => x.id === u);
    if (!option) return `"${u}" is not one of your item uses.`;
    if (used.has(option.itemId)) return `You used the same item twice ("${u}").`;
    used.add(option.itemId);
  }
  return null;
}

/** HG1-ORDERS-4: the orders of a tribute that can't give valid ones: stay and hide if it may, otherwise stay and rest; on day 1, grab and stay. */
export function defaultOrders(s: HungerGamesState, board: Board, t: TributeState): OrdersDecision {
  if (s.day === 1) return { move: "grab", action: "scavenge", itemUses: [] };
  return { move: "stay", action: hideAllowedAt(s, board, t.hex) ? "hide" : "rest", itemUses: [] };
}

/** Orders in words, for the tribute's own log: "north → Attack GPT Terra; items: Eat food". */
export function describeOrders(s: HungerGamesState, legal: LegalOrders, d: OrdersDecision): string {
  const move = legal.moves.find((m) => m.id === d.move);
  const act = d.action.startsWith("attack:") ? `Attack ${s.tributes[d.action.slice(7)]?.name ?? "?"}` : d.action;
  const items = d.itemUses.map((u) => legal.itemUses.find((x) => x.id === u)?.label.split(" (")[0] ?? u);
  return `${move?.id ?? d.move} → ${act}${items.length ? `; items: ${items.join(", ")}` : ""}`;
}

/** HG1-SPOILS-1: what a killer may take from its victim. Dropping an own item is offered only when the pod needs a slot the killer lacks. */
export function legalLoot(s: HungerGamesState, killer: TributeState, victim: TributeState): LegalLoot {
  const options: LootOption[] = [];
  for (const it of victim.items) {
    const used = !needsSlot(s, killer, it.kind);
    if (used || hasFreeSlot(s, killer)) {
      options.push({ id: `take:${it.id}`, label: `Take ${victim.name}'s ${it.kind}${used ? " (used at once)" : ""}` });
    } else {
      for (const own of killer.items)
        options.push({ id: `take:${it.id}:drop:${own.id}`, label: `Take ${victim.name}'s ${it.kind}, dropping your ${own.kind} into the pile` });
    }
  }
  options.push({ id: "decline", label: "Take nothing" });
  return { victim: victim.id, victimItems: [...victim.items], options };
}
