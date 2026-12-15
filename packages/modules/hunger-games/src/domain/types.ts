import type { PodKind } from "./config.ts";

/** One item, inside a pod or in a tribute's slot. Ids are "i1", "i2"… in the order items are made. */
export interface Item {
  readonly id: string;
  readonly kind: PodKind;
}

export type Weapon = "hands" | "knife" | "spear" | "bow";

export type DeathCause = "attack" | "trap" | "hunger" | "closed sector" | "muttation" | "sudden death";

/** One tribute's orders for a day (HG1-ORDERS-1): a move id, an action id, and item-use ids. */
export interface OrdersDecision {
  readonly move: string;
  readonly action: string;
  readonly itemUses: readonly string[];
}
