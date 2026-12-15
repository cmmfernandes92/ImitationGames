import type { Rng } from "@ig/core/domain";
import type { PodKind, StockSpec } from "./config.ts";
import type { Item } from "./types.ts";

/** One item of a weighted list, drawn with the seeded RNG; undefined when every weight is 0. Negative weights count as 0. */
export function weighted<T>(rng: Rng, items: readonly { readonly item: T; readonly weight: number }[]): T | undefined {
  const total = items.reduce((sum, x) => sum + Math.max(0, x.weight), 0);
  if (total <= 0) return undefined;
  let r = rng.next() * total;
  for (const x of items) {
    r -= Math.max(0, x.weight);
    if (r < 0) return x.item;
  }
  return items[items.length - 1]?.item;
}

/** The items a stock spec describes, numbered from `firstId` in the spec's order, then shuffled. */
export function makeItems(rng: Rng, spec: StockSpec, firstId: number): Item[] {
  const items: Item[] = [];
  let n = firstId;
  for (const [kind, count] of Object.entries(spec) as [PodKind, number][]) for (let i = 0; i < count; i++) items.push({ id: `i${n++}`, kind });
  return rng.shuffle(items);
}

/**
 * HG1-TALK-1: who speaks when in a conversation of two or more: one order of its members for each round, drawn at
 * random among those that don't open with whoever spoke last, so nobody has two turns in a row.
 */
export function speakingOrders<T>(rng: Rng, members: readonly T[], rounds: number): T[][] {
  const orders: T[][] = [];
  for (let r = 0; r < rounds; r++) {
    const order = rng.shuffle(members);
    const last = orders.at(-1)?.at(-1);
    // Trading places with a random later speaker keeps every order left equally likely.
    if (r > 0 && order.length > 1 && order[0] === last) {
      const swap = 1 + rng.int(order.length - 1);
      [order[0], order[swap]] = [order[swap] as T, order[0] as T];
    }
    orders.push(order);
  }
  return orders;
}
