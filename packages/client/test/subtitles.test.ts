import type { ContestantId, Seat, SeatId } from "@ig/core/domain";
import { h, render } from "preact";
import { describe, expect, it } from "vitest";
import { LOOK_IDS, LOOKS } from "../src/cast/looks.ts";
import type { Line } from "../src/director/beat.ts";
import { hungerGamesPresentation } from "../src/modules/hunger-games/index.ts";
import { buildArenaMap, HungerGamesSubtitle } from "../src/modules/hunger-games/overlay/index.ts";
import { drawArenaMinimap, viewSignature } from "../src/modules/hunger-games/overlay/minimap.ts";
import { COLOURS } from "../src/modules/hunger-games/places/arena/sectors/plain.ts";
import type { StageView } from "../src/modules/presentation.ts";
import { MODULE_IDS, presentationFor } from "../src/modules/registry.ts";
import { townHallPresentation } from "../src/modules/town-hall/index.ts";
import { werewolfPresentation } from "../src/modules/werewolf/index.ts";
import { BoxedSubtitle } from "../src/overlay/kit/boxed-subtitle.ts";
import { createOverlay } from "../src/overlay/overlay.ts";
import type { CastSeat } from "../src/stage/place.ts";

/**
 * Tests for per-module subtitles (ADR 24): every registered presentation supplies a subtitle, the shared
 * overlay renders only cards before a module is mounted, the Hunger Games subtitle formats every line kind
 * as the sandbox does, the boxed subtitle kit preserves its rules, and the minimap builds all 37 arena cells.
 */

class FakeNode {
  nodeType: number;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  data = "";
  constructor(nodeType: number) {
    this.nodeType = nodeType;
  }
  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }
  get nextSibling(): FakeNode | null {
    if (!this.parentNode) return null;
    const i = this.parentNode.childNodes.indexOf(this);
    return i >= 0 ? (this.parentNode.childNodes[i + 1] ?? null) : null;
  }
  appendChild(child: FakeNode): FakeNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore(child: FakeNode, ref: FakeNode | null): FakeNode {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const i = this.childNodes.indexOf(ref);
    child.parentNode = this;
    if (i < 0) this.childNodes.push(child);
    else this.childNodes.splice(i, 0, child);
    return child;
  }
  removeChild(child: FakeNode): FakeNode {
    const i = this.childNodes.indexOf(child);
    if (i >= 0) this.childNodes.splice(i, 1);
    child.parentNode = null;
    return child;
  }
}

class FakeElement extends FakeNode {
  tagName: string;
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  private classes = new Set<string>();
  constructor(tag: string) {
    super(1);
    this.tagName = tag.toUpperCase();
  }
  get className(): string {
    return [...this.classes].join(" ");
  }
  set className(value: string) {
    this.classes = new Set(String(value).split(/\s+/).filter(Boolean));
  }
  setAttribute(name: string, value: string): void {
    if (name === "class") this.className = value;
    else this.attributes.set(name, String(value));
  }
  getAttribute(name: string): string | null {
    return name === "class" ? this.className : (this.attributes.get(name) ?? null);
  }
  removeAttribute(name: string): void {
    if (name === "class") this.classes.clear();
    else this.attributes.delete(name);
  }
  get textContent(): string {
    return this.childNodes.map((c) => (c instanceof FakeElement ? c.textContent : c.data)).join("");
  }
  findAll(pred: (el: FakeElement) => boolean): FakeElement[] {
    const out: FakeElement[] = [];
    if (pred(this)) out.push(this);
    for (const c of this.childNodes) if (c instanceof FakeElement) out.push(...c.findAll(pred));
    return out;
  }
}

async function withFakeDom<T>(run: (root: FakeElement) => Promise<T> | T): Promise<T> {
  const root = new FakeElement("div");
  const fakeDoc = {
    body: root,
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => {
      const n = new FakeNode(3);
      n.data = text;
      return n;
    },
  };
  const origDoc = globalThis.document;
  Object.defineProperty(globalThis, "document", { configurable: true, value: fakeDoc });
  try {
    return await run(root);
  } finally {
    if (origDoc === undefined) Reflect.deleteProperty(globalThis, "document");
    else Object.defineProperty(globalThis, "document", { configurable: true, value: origDoc });
  }
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const SEATS: readonly Seat[] = [
  { seatId: "t1" as SeatId, contestantId: "c1" as ContestantId, displayName: "Astra", agentKind: "scripted" },
  { seatId: "t2" as SeatId, contestantId: "c2" as ContestantId, displayName: "Carbon", agentKind: "scripted" },
];
const CAST: readonly CastSeat[] = SEATS.map((seat, i) => ({ seat, look: LOOKS[LOOK_IDS[i]!]! }));
const NAMES = new Map<string, string>(SEATS.map((s) => [s.seatId, s.displayName]));
const nameOf = (seat: string): string => NAMES.get(seat) ?? seat;

describe("registered module presentations", () => {
  it("each registered presentation supplies a subtitle component", () => {
    expect(MODULE_IDS.length).toBeGreaterThanOrEqual(3);
    for (const id of MODULE_IDS) {
      const presentation = presentationFor(id);
      expect(presentation).toBeDefined();
      expect(typeof presentation?.subtitle).toBe("function");
    }
    expect(werewolfPresentation.subtitle).toBe(BoxedSubtitle);
    expect(townHallPresentation.subtitle).toBe(BoxedSubtitle);
    expect(hungerGamesPresentation.subtitle).toBe(HungerGamesSubtitle);
  });
});

describe("shared overlay subtitle mounting", () => {
  it("renders only cards and faults before any module is mounted, then delegates non-card lines to the module's subtitle", async () => {
    await withFakeDom(async (root) => {
      const overlay = createOverlay(root as unknown as HTMLElement);
      overlay.names(nameOf);

      // Before any module is shown, non-card lines produce nothing.
      overlay.line({ kind: "said", seat: "t1" as SeatId, text: "Hello." });
      await flush();
      expect(root.findAll((el) => el.className.includes("show-line") || el.className.includes("line"))).toEqual([]);

      // Cards stay in the shared overlay even with no module mounted.
      overlay.line({ kind: "card", text: "Waiting", note: "soon" });
      await flush();
      expect(root.findAll((el) => el.className === "card-text")[0]?.textContent).toBe("Waiting");
      expect(root.findAll((el) => el.className === "card-note")[0]?.textContent).toBe("soon");

      // Mounting a module mounts its subtitle for non-card lines while keeping faults shared.
      overlay.module(null, { cast: CAST, subtitle: HungerGamesSubtitle });
      overlay.line({ kind: "said", seat: "t1" as SeatId, text: "Ready." });
      await flush();
      expect(root.findAll((el) => el.className === "show-line-text")[0]?.textContent).toBe("“Ready.”");

      overlay.fault("Lost graphics.");
      await flush();
      expect(root.findAll((el) => el.className === "card-text")[0]?.textContent).toBe("Lost graphics.");
      expect(root.findAll((el) => el.className === "show-line-text")).toEqual([]);

      overlay.dispose();
    });
  });
});

describe("HungerGamesSubtitle", () => {
  function renderLine(root: FakeElement, line: Line): FakeElement {
    render(h(HungerGamesSubtitle, { line, nameOf, cast: CAST }), root as unknown as HTMLElement);
    return root.findAll((el) => el.className.split(" ").includes("show-line"))[0]!;
  }

  it("renders said with seat name, Look eye accent diamond, no default note, and curly quotation marks", async () => {
    await withFakeDom((root) => {
      const el = renderLine(root, { kind: "said", seat: "t1" as SeatId, text: "Hold the ridge." });
      expect(el.getAttribute("data-kind")).toBe("said");
      const who = el.findAll((n) => n.className === "show-line-who")[0]!;
      expect(who.findAll((n) => n.tagName === "I")[0]?.style.background).toBe(CAST[0]!.look.eyes.color);
      expect(who.findAll((n) => n.tagName === "B")[0]?.textContent).toBe("Astra");
      expect(who.findAll((n) => n.tagName === "SPAN")).toEqual([]);
      expect(el.findAll((n) => n.className === "show-line-text")[0]?.textContent).toBe("“Hold the ridge.”");
      render(null, root as unknown as HTMLElement);
    });
  });

  it("renders voiced captions without quotation marks", async () => {
    await withFakeDom((root) => {
      const el = renderLine(root, {
        kind: "said",
        seat: "t1" as SeatId,
        text: "Hold the ridge.",
        caption: { index: 0, whole: "Hold the ridge." },
      });
      expect(el.className.split(" ")).toContain("caption");
      expect(el.findAll((n) => n.className === "show-line-text")[0]?.textContent).toBe("Hold the ridge.");
      render(null, root as unknown as HTMLElement);
    });
  });

  it("renders aside with 'to the audience' note and no quotation marks", async () => {
    await withFakeDom((root) => {
      const el = renderLine(root, { kind: "aside", seat: "t1" as SeatId, text: "I trust nobody." });
      expect(el.getAttribute("data-kind")).toBe("aside");
      const who = el.findAll((n) => n.className === "show-line-who")[0]!;
      expect(who.findAll((n) => n.tagName === "B")[0]?.textContent).toBe("Astra");
      expect(who.findAll((n) => n.tagName === "SPAN")[0]?.textContent).toBe("to the audience");
      expect(el.findAll((n) => n.className === "show-line-text")[0]?.textContent).toBe("I trust nobody.");
      render(null, root as unknown as HTMLElement);
    });
  });

  it("renders whisper with 'whispers to <name>' note and no quotation marks", async () => {
    await withFakeDom((root) => {
      const el = renderLine(root, { kind: "whisper", seat: "t1" as SeatId, to: "t2" as SeatId, text: "Meet me north." });
      expect(el.getAttribute("data-kind")).toBe("whisper");
      const who = el.findAll((n) => n.className === "show-line-who")[0]!;
      expect(who.findAll((n) => n.tagName === "B")[0]?.textContent).toBe("Astra");
      expect(who.findAll((n) => n.tagName === "SPAN")[0]?.textContent).toBe("whispers to Carbon");
      expect(el.findAll((n) => n.className === "show-line-text")[0]?.textContent).toBe("Meet me north.");
      render(null, root as unknown as HTMLElement);
    });
  });

  it("renders choice with 'orders' note and no quotation marks, and respects an explicit line note", async () => {
    await withFakeDom((root) => {
      const el = renderLine(root, { kind: "choice", seat: "t2" as SeatId, text: "Move north, scavenge" });
      expect(el.getAttribute("data-kind")).toBe("choice");
      const who = el.findAll((n) => n.className === "show-line-who")[0]!;
      expect(who.findAll((n) => n.tagName === "I")[0]?.style.background).toBe(CAST[1]!.look.eyes.color);
      expect(who.findAll((n) => n.tagName === "B")[0]?.textContent).toBe("Carbon");
      expect(who.findAll((n) => n.tagName === "SPAN")[0]?.textContent).toBe("orders");
      expect(el.findAll((n) => n.className === "show-line-text")[0]?.textContent).toBe("Move north, scavenge");

      const custom = renderLine(root, { kind: "choice", seat: "t2" as SeatId, note: "secretly", text: "Hide" });
      expect(custom.findAll((n) => n.tagName === "SPAN")[0]?.textContent).toBe("secretly");
      render(null, root as unknown as HTMLElement);
    });
  });

  it("renders narration with no name block and no quotation marks", async () => {
    await withFakeDom((root) => {
      const el = renderLine(root, { kind: "narration", text: "The Gamemakers announce a feast." });
      expect(el.getAttribute("data-kind")).toBe("narration");
      expect(el.findAll((n) => n.className === "show-line-who")).toEqual([]);
      expect(el.findAll((n) => n.className === "show-line-text")[0]?.textContent).toBe("The Gamemakers announce a feast.");
      render(null, root as unknown as HTMLElement);
    });
  });
});

describe("arena minimap data", () => {
  it("builds all 37 hex cells with Cornucopia gold and every sector in its field colour", () => {
    const map = buildArenaMap();
    expect(map.cells).toHaveLength(37);
    const center = map.cells.find((c) => c.key === "0,0")!;
    expect(center.group).toBe("C");
    expect(center.colour).toBe("#c9a54a");

    const expected: Record<string, string> = {
      N: COLOURS.forest!,
      NE: COLOURS.mountains!,
      SE: COLOURS.lagoon!,
      S: COLOURS.jungle!,
      SW: COLOURS.ruins!,
      NW: COLOURS.pond!,
    };
    for (const [sector, colour] of Object.entries(expected)) {
      const cells = map.cells.filter((c) => c.group === sector);
      expect(cells).toHaveLength(6);
      for (const c of cells) expect(c.colour).toBe(colour);
    }
  });

  it("changes redraw signature and widens the drawn camera wedge when view fov increases", () => {
    const base: StageView = {
      position: { x: 0, y: 12, z: 20 },
      direction: { x: 0, y: -0.5, z: -0.866 },
      fov: 28,
      aspect: 16 / 9,
      place: "arena",
    };
    const wide: StageView = { ...base, fov: 56 };
    expect(viewSignature(base)).not.toBe(viewSignature(wide));

    const sweeps: number[] = [];
    const fakeCtx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      lineJoin: "",
      font: "",
      textAlign: "",
      fillRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      fill: () => {},
      stroke: () => {},
      fillText: () => {},
      arc: (_x: number, _y: number, _r: number, start: number, end: number) => {
        const span = end - start;
        if (span < Math.PI * 1.9) sweeps.push(span);
      },
    } as unknown as CanvasRenderingContext2D;

    drawArenaMinimap(fakeCtx, base);
    drawArenaMinimap(fakeCtx, wide);
    expect(sweeps).toHaveLength(2);
    expect(sweeps[1]!).toBeGreaterThan(sweeps[0]!);
    expect(sweeps[1]! / sweeps[0]!).toBeCloseTo(2, 4);
  });
});
