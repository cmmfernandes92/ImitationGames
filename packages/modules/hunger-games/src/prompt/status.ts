import { CORNUCOPIA, DIRS, SECTORS, capital, cell, distance, key, landmarkName, parse, sectorHexes, type Board } from "../domain/board.ts";
import type { TributeView } from "../domain/briefing.ts";
import type { HungerGamesConfig } from "../domain/config.ts";
import { away } from "./words.ts";

/** The status block every request opens with, read from the tribute's briefing. */

/** How far the Cornucopia and each outer ring are from a hex, and the first move toward each. */
function fromHere(b: Board, from: string, outerRing: number): string {
  const step = (to: string): string => {
    const { q, r } = parse(from);
    let best: { d: number; id: string } | null = null;
    for (const d of DIRS) {
      const next = key(q + d.dq, r + d.dr);
      if (!b.cells.has(next)) continue;
      const dd = distance(next, to);
      if (!best || dd < best.d) best = { d: dd, id: d.name };
    }
    return best?.id ?? "stay";
  };
  const line = (label: string, to: string) => {
    const d = distance(from, to);
    return `- ${label}: ${d === 0 ? "you are here" : `${d} step${d > 1 ? "s" : ""} (first move: "${step(to)}")`}`;
  };
  const lines = [line("The Cornucopia", CORNUCOPIA)];
  for (const sid of SECTORS) {
    const outer = sectorHexes(b, sid).filter((k) => cell(b, k).ring === outerRing);
    const near = outer.reduce((best, k) => (distance(from, k) < distance(from, best) ? k : best));
    lines.push(line(capital(landmarkName(sid)), near));
  }
  return lines.join("\n");
}

/** The public pod counts, one place to a clause: "the forest's outer ring 2 [hex 0,-3], 2 [hex 1,-3]; the Cornucopia 13". */
function podsLeft(v: TributeView, b: Board): string {
  const groups = new Map<string, string[]>();
  for (const l of v.public.loot) {
    const place = l.place === "Cornucopia" ? "the Cornucopia" : (b.cells.get(l.place)?.landmark ?? l.place);
    const at = b.cells.has(l.place) ? `${l.count} [hex ${l.place}]` : String(l.count);
    groups.set(place, [...(groups.get(place) ?? []), at]);
  }
  return [...groups].map(([place, counts]) => `${place} ${counts.join(", ")}`).join("; ");
}

/** The tribute's status: who and where it is, what it sees, and the public news. */
export function statusText(v: TributeView, b: Board, c: HungerGamesConfig): string {
  const gm = c.gamemaker;
  const seen = v.seen.length
    ? v.seen.map((s) => `- ${s.name}${s.hearts !== undefined ? ` (hearts ${s.hearts}/${c.maxHearts})` : ""}: ${away(v.me.hex, s.hex)}, ${s.where}`).join("\n")
    : "- Nobody in sight.";
  const piles = v.piles.length ? `\nPiles on the ground: ${v.piles.map((p) => `${p.count} pod(s) ${away(v.me.hex, p.hex)}, ${p.where}`).join("; ")}.` : "";
  const sectors = v.public.sectors
    .map((s) => `${s.name} ${s.status === "closing" ? `CLOSING (${s.front === c.boardRadius ? "outer hexes closed, middle hexes close tonight" : "outer and middle hexes closed, the hex next to the Cornucopia closes tonight"})` : s.status.toUpperCase()}`)
    .join("; ");
  const feast = v.public.feastRestockDay ? `a feast restocks the Cornucopia on the morning of day ${v.public.feastRestockDay}` : "none announced";
  const mut = v.public.muttations.length
    ? v.public.muttations.map((m) => `${m.label} (${m.level === 0 ? `stirring: first strike ${gm.muttationBaseDamage}` : `struck for ${m.level}; next ${m.level + gm.muttationEscalation}`})`).join("; ")
    : "none";
  const camp =
    v.me.campDays > 0
      ? `\nYou have ended ${v.me.campDays} day(s) in a row at this place${v.me.campDays >= gm.campThreshold ? " (you are a camper)" : v.me.campDays === gm.campThreshold - 1 ? " (ending today here makes you a camper)" : ""}.`
      : "";
  const traps = v.me.traps.length
    ? `\nYour traps, as far as you know: ${v.me.traps.map((x) => `${away(v.me.hex, x.hex)}, ${x.where} (set day ${x.day})`).join("; ")}. A trap catches you too if you move into its hex.`
    : "";
  const sky = v.public.sky.length ? v.public.sky.map((s) => `night ${s.day}: ${s.faces.length ? s.faces.join(", ") : "empty"}`).join("; ") : "no nights yet";
  const items = v.me.items.length ? v.me.items.map((i) => i.kind).join(", ") : "none";
  return `DAY ${v.day}

YOU: ${v.me.name}. Hearts ${v.me.hearts}/${c.maxHearts}. Food ${v.me.food}/${c.maxFood}. Items (${v.me.items.length}/${c.itemSlots} slots): ${items}. Kills ${v.me.kills}. Damage dealt ${v.me.damageDealt}.
You are at: ${v.here}. Your sight range: ${v.sightRange}.${camp}${traps}

HOW FAR THINGS ARE FROM YOU
${fromHere(b, v.me.hex, c.boardRadius)}

WHAT YOU SEE NOW
${seen}${piles}

PUBLIC
- Sectors: ${sectors}.
- Feast: ${feast}.
- Muttations: ${mut}.
- Pods left: ${podsLeft(v, b)}.
- Night sky so far: ${sky}.
- Not yet shown in the sky: ${v.public.notInSky.join(", ")}.`;
}
