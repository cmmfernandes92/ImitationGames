/**
 * How an episode ends. The core never looks inside an outcome: what an outcome holds
 * (teams, seats, reasons) belongs to the module (principle 1, ADR 9).
 */
export type Ending<O = unknown> =
  | { readonly kind: "outcome"; readonly outcome: O }
  | { readonly kind: "closed"; readonly reason: string }
  | { readonly kind: "aborted"; readonly reason: string };
