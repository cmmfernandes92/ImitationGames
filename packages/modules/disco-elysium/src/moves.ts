export type Move =
  | { readonly kind: "key"; readonly key: string }
  | { readonly kind: "click" | "double-click"; readonly x: number; readonly y: number }
  | { readonly kind: "wait" };

export function describeMove(move: Move): string {
  switch (move.kind) {
    case "key": return `pressed ${move.key}`;
    case "click": return `clicked at (${move.x}, ${move.y})`;
    case "double-click": return `double-clicked at (${move.x}, ${move.y})`;
    case "wait": return "waited";
  }
}
