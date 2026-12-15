import type { ContestantId, EventEnvelope, Seat, SeatId } from "@ig/core/domain";
import { h } from "preact";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { LOOK_IDS, LOOKS } from "../src/cast/looks.ts";
import type { AnyEffect } from "../src/director/beat.ts";
import { createDirector, type Director, type DirectorScreen, type DirectorStage } from "../src/director/director.ts";
import type { HungerGamesEffect } from "../src/modules/hunger-games/beats.ts";
import { applyHudEffects, HungerGamesOverlay, ITEM_CARDS } from "../src/modules/hunger-games/overlay/index.ts";
import { applyToScreen, initialScreen, type HungerGamesScreen } from "../src/modules/hunger-games/state.ts";
import type { ModuleOverlayProps, ModulePresentation } from "../src/modules/presentation.ts";
import { bridgeOverlay } from "../src/overlay/bridge.ts";
import { createOverlay } from "../src/overlay/overlay.ts";
import { mountTimeline } from "../src/overlay/timeline-host.ts";
import type { CastSeat } from "../src/stage/place.ts";
import { bakeSceneEnvironment, frameMoveSeconds, namedFocusAfter } from "../src/stage/stage.ts";

/**
 * Tests for the shared client hooks: module overlay contract & Hunger Games HUD, `cinematic` standing-UI hiding,
 * `bakeEnvironment` (`position`/`size` and unchanged defaults), moving-shot named focus delay, and `?timeline` host.
 */

// Minimal DOM tree stub sufficient for Preact `render()` and `createTimelineStrip()` in Node.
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
  remove(): void {
    this.parentNode?.removeChild(this);
  }
}

class FakeElement extends FakeNode {
  tagName: string;
  attributes = new Map<string, string>();
  style: Record<string, unknown> = {
    setProperty(name: string, value: string) {
      (this as Record<string, unknown>)[name] = value;
    },
  };
  listeners = new Map<string, ((e: unknown) => void)[]>();
  private classes = new Set<string>();
  title = "";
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
  classList = {
    add: (...names: string[]) => names.forEach((n) => this.classes.add(n)),
    remove: (...names: string[]) => names.forEach((n) => this.classes.delete(n)),
    toggle: (name: string, force?: boolean) => {
      const on = force === undefined ? !this.classes.has(name) : force;
      if (on) this.classes.add(name);
      else this.classes.delete(name);
      return on;
    },
    contains: (name: string) => this.classes.has(name),
  };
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
  append(...items: (FakeNode | string)[]): void {
    for (const item of items) {
      if (typeof item === "string") {
        const t = new FakeNode(3);
        t.data = item;
        this.appendChild(t);
      } else {
        this.appendChild(item);
      }
    }
  }
  get textContent(): string {
    return this.childNodes.map((c) => (c instanceof FakeElement ? c.textContent : c.data)).join("");
  }
  set textContent(value: string) {
    this.childNodes = [];
    if (value) this.append(value);
  }
  addEventListener(type: string, fn: (e: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  removeEventListener(type: string, fn: (e: unknown) => void): void {
    const list = this.listeners.get(type);
    if (!list) return;
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }
  dispatch(type: string, event: unknown): void {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event);
  }
  findAll(pred: (el: FakeElement) => boolean): FakeElement[] {
    const out: FakeElement[] = [];
    if (pred(this)) out.push(this);
    for (const c of this.childNodes) if (c instanceof FakeElement) out.push(...c.findAll(pred));
    return out;
  }
}

async function withFakeDom<T>(run: (doc: { body: FakeElement; win: FakeElement }) => Promise<T> | T): Promise<T> {
  const body = new FakeElement("body");
  const win = new FakeElement("window");
  const fakeDoc = {
    body,
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => {
      const n = new FakeNode(3);
      n.data = text;
      return n;
    },
  };
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  Object.defineProperty(globalThis, "document", { configurable: true, value: fakeDoc });
  Object.defineProperty(globalThis, "window", { configurable: true, value: win });
  try {
    return await run({ body, win });
  } finally {
    if (origDoc === undefined) Reflect.deleteProperty(globalThis, "document");
    else Object.defineProperty(globalThis, "document", { configurable: true, value: origDoc });
    if (origWin === undefined) Reflect.deleteProperty(globalThis, "window");
    else Object.defineProperty(globalThis, "window", { configurable: true, value: origWin });
  }
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function sampleState(): { state: HungerGamesScreen; cast: CastSeat[]; seats: [SeatId, SeatId] } {
  const seats: Seat[] = [
    { seatId: "t1" as SeatId, contestantId: "c1" as ContestantId, displayName: "Astra", agentKind: "scripted" },
    { seatId: "t2" as SeatId, contestantId: "c2" as ContestantId, displayName: "Carbon", agentKind: "scripted" },
  ];
  const env = (seq: number, event: unknown): EventEnvelope =>
    ({ id: `e${seq}`, episodeId: "ep", seq, at: { round: 1, phase: "morning" }, audience: { seats: "all", spectator: true }, event }) as EventEnvelope;
  let state = initialScreen();
  state = applyToScreen(state, env(1, { type: "episode_started", moduleId: "hunger-games", rulesetVersion: "1", seed: "s", seats }));
  state = applyToScreen(state, env(2, { type: "arena_opened", config: { startHearts: 3, maxHearts: 3, startFood: 3, maxFood: 3, itemSlots: 3 } }));
  state = applyToScreen(state, env(3, { type: "phase_started", round: 1, phase: "talk" }));
  const cast: CastSeat[] = seats.map((seat, i) => ({ seat, look: LOOKS[LOOK_IDS[i]!]! }));
  return { state, cast, seats: ["t1" as SeatId, "t2" as SeatId] };
}

describe("module overlay contract and Hunger Games HUD", () => {
  it("applies mid-event effects carrying hearts, food, phase, items, and deaths", () => {
    const { state, seats: [a, b] } = sampleState();
    const effects: readonly HungerGamesEffect[] = [
      { type: "clock", day: 2, phase: "resolution" },
      { type: "draw", seat: a, hex: "0,0", kind: "bow", disposition: "kept", food: 2, hearts: 3 },
      { type: "strike", seat: a, at: b, weapon: "bow", hit: true, hearts: 1 },
      { type: "hunger", tributes: { [a]: { food: 1, hearts: 2 }, [b]: { food: 0, hearts: 1 } } },
      { type: "out", seat: b },
    ];
    const next = applyHudEffects(state, effects);
    expect(next.day).toBe(2);
    expect(next.phase).toBe("resolution");
    expect(next.tributes[a]?.food).toBe(1);
    expect(next.tributes[a]?.hearts).toBe(2);
    expect(next.tributes[a]?.items.map((i) => i.kind)).toEqual(["bow"]);
    expect(next.tributes[b]?.alive).toBe(false);
    expect(next.tributes[b]?.hearts).toBe(0);
    expect(Object.keys(ITEM_CARDS).sort()).toEqual(["armour", "bow", "empty", "food", "knife", "medicine", "spear", "spyglass", "trap"]);
  });

  it("passes state, effects, portraits, and cinematic hiding through createOverlay to the module overlay", async () => {
    await withFakeDom(async ({ body }) => {
      const root = new FakeElement("div");
      body.appendChild(root);
      const overlay = createOverlay(root as unknown as HTMLElement);
      const { state, cast, seats: [a, b] } = sampleState();
      const received: ModuleOverlayProps<HungerGamesScreen, HungerGamesEffect>[] = [];

      function SpyOverlay(props: ModuleOverlayProps<HungerGamesScreen, HungerGamesEffect>) {
        received.push(props);
        return h(HungerGamesOverlay, props);
      }

      overlay.module(SpyOverlay as never, { state, cast });
      overlay.portraits({ [a]: "data:image/png;base64,AAA", [b]: "data:image/png;base64,BBB" });
      const strikeEffect: HungerGamesEffect = { type: "strike", seat: a, at: b, weapon: "knife", hit: true, hearts: 1 };
      overlay.effect(strikeEffect);
      overlay.line({ kind: "said", seat: a, text: "Stay back." });
      await flush();

      const last = received.at(-1)!;
      expect(last.state).toBe(state);
      expect(last.effects).toEqual([{ type: "strike", seat: a, at: b, weapon: "knife", hit: true, hearts: 1 }]);
      expect(last.portraits[a]).toBe("data:image/png;base64,AAA");
      expect(last.cinematic).toBe(false);

      // Card for b shows 1 lit heart and 2 empty hearts; card for a is lit and has its portrait.
      const cardA = root.findAll((el) => el.getAttribute("data-seat") === a)[0]!;
      const cardB = root.findAll((el) => el.getAttribute("data-seat") === b)[0]!;
      expect(cardA.classList.contains("lit")).toBe(true);
      expect(cardA.findAll((el) => el.tagName === "IMG")[0]?.getAttribute("src")).toBe("data:image/png;base64,AAA");
      const bHearts = cardB.findAll((el) => el.classList.contains("hud-hearts"))[0]!;
      expect(bHearts.findAll((el) => el.tagName === "I" && el.classList.contains("on")).length).toBe(1);
      expect(bHearts.findAll((el) => el.tagName === "I" && el.classList.contains("off")).length).toBe(2);

      // Standing parts are visible before cinematic, then hidden when cinematic turns true.
      const slot = root.findAll((el) => el.classList.contains("overlay-module"))[0]!;
      const hud = root.findAll((el) => el.classList.contains("hud"))[0]!;
      expect(slot.classList.contains("away")).toBe(false);
      expect(hud.classList.contains("away")).toBe(false);

      overlay.cinematic(true);
      await flush();
      expect(received.at(-1)!.cinematic).toBe(true);
      expect(slot.classList.contains("away")).toBe(true);
      expect(hud.classList.contains("away")).toBe(true);

      // Committing new state clears mid-beat effects.
      overlay.state(state);
      await flush();
      expect(received.at(-1)!.effects).toEqual([]);
      overlay.dispose();
    });
  });

  it("bridges Director beats (state, effects, and cinematic) into the overlay without editing Director", () => {
    const states: number[] = [];
    const played: AnyEffect[] = [];
    const cinematics: boolean[] = [];

    const presentation: ModulePresentation<number, AnyEffect> = {
      moduleId: "test-mod",
      initialState: () => 0,
      apply: (n) => n + 1,
      present: (e) =>
        e.event.type === "cin"
          ? [{ place: "room", effects: [{ type: "ping" }], cinematic: true, seconds: 1 }]
          : [{ place: "room", effects: [{ type: "pong" }], seconds: 1 }],
      settle: () => [],
      places: {},
      subtitle: () => null,
      seats: () => [],
      pacing: { focusHold: 4, settle: 0.3, moveShare: 0.6, moveCap: 1.2 },
    };
    let place: string | undefined;
    const rawStage: DirectorStage = {
      get place() {
        return place;
      },
      arrange: () => {},
      arranged: true,
      show(id) {
        place = id;
      },
      frame: () => 0,
      play: () => 0,
      focus: () => {},
      set: () => {},
    };
    const screen: DirectorScreen = { line: () => {}, veil: () => {} };
    let dir: Director<number> | undefined;
    const bridge = bridgeOverlay({
      presentation,
      stage: rawStage,
      overlay: {
        state: (s) => states.push(s as number),
        effect: (e) => played.push(e),
        cinematic: (on) => cinematics.push(on),
      },
      getDirector: () => dir,
    });
    dir = createDirector({ presentation, stage: bridge.stage, screen });
    const env = (seq: number, type: string): EventEnvelope =>
      ({ id: `e${seq}`, episodeId: "ep", seq, at: { round: 1, phase: "p" }, audience: { seats: "all", spectator: true }, event: { type } }) as EventEnvelope;
    dir.receive(env(1, "cin"));
    dir.receive(env(2, "plain"));
    dir.start();

    // Advance past opening veil (0.5s) into beat 1 (cinematic: true).
    dir.update(0.6);
    bridge.sync();
    expect(played).toEqual([{ type: "ping" }]);
    expect(cinematics.at(-1)).toBe(true);

    // Advance past beat 1 (1s) so event 1 commits and beat 2 (cinematic: false) begins.
    dir.update(1.1);
    bridge.sync();
    expect(states).toContain(1);
    expect(played).toEqual([{ type: "ping" }, { type: "pong" }]);
    expect(cinematics.at(-1)).toBe(false);
  });
});

describe("bakeEnvironment options and named focus on moving shots", () => {
  it("leaves pmrem.fromScene unchanged when position and size are absent", () => {
    const target = { texture: new THREE.Texture() } as THREE.WebGLRenderTarget;
    const fromScene = vi.fn((..._args: unknown[]) => target);
    const scene = new THREE.Scene();

    expect(bakeSceneEnvironment({ fromScene }, scene)).toBe(target);
    expect(fromScene).toHaveBeenCalledTimes(1);
    expect(fromScene.mock.calls[0]).toEqual([scene, 0, 0.1, 1000]);

    fromScene.mockClear();
    bakeSceneEnvironment({ fromScene }, scene, { sigma: 0.04, near: 0.2, far: 500 });
    expect(fromScene.mock.calls[0]).toEqual([scene, 0.04, 0.2, 500]);
  });

  it("forwards position and size to pmrem.fromScene when provided", () => {
    const target = { texture: new THREE.Texture() } as THREE.WebGLRenderTarget;
    const fromScene = vi.fn((..._args: unknown[]) => target);
    const scene = new THREE.Scene();
    const position = new THREE.Vector3(0, 1.5, 0);

    bakeSceneEnvironment({ fromScene }, scene, { sigma: 0.012, near: 0.1, far: 80, position, size: 512 });
    expect(fromScene.mock.calls[0]).toEqual([scene, 0.012, 0.1, 80, { position, size: 512 }]);

    fromScene.mockClear();
    bakeSceneEnvironment({ fromScene }, scene, { near: 1, far: 1000, size: 256 });
    expect(fromScene.mock.calls[0]).toEqual([scene, 0, 1, 1000, { size: 256 }]);
  });

  it("starts named focus 0.25s into a moving take (Framing.follow), keeping plain glides on ARRIVED", () => {
    const pos = new THREE.Vector3();
    const target = new THREE.Vector3();
    const style = { arrived: 0.9, movingFocusAfter: 0.25 };
    expect(namedFocusAfter({ follow: () => ({ position: pos, target }) }, 8, style)).toBe(0.25);
    expect(namedFocusAfter({}, 2, style)).toBeCloseTo(1.8);
  });

  it("reports 0 move seconds for a moving take (Framing.follow) and full glide time for plain glides", () => {
    const pos = new THREE.Vector3();
    const target = new THREE.Vector3();
    const follow = () => ({ position: pos, target });
    const style = { arrived: 0.9, movingFocusAfter: 0.25 };
    expect(frameMoveSeconds({ follow }, 8)).toBe(0);
    expect(frameMoveSeconds({}, 6)).toBe(6);
    // namedFocusAfter still receives the full rig time and behaves unchanged
    expect(namedFocusAfter({ follow }, 8, style)).toBe(0.25);
    expect(namedFocusAfter({}, 6, style)).toBeCloseTo(5.4);
  });
});

describe("preview timeline host (?timeline)", () => {
  it("controls pause, step, restart, and fast pace via keyboard using Director's public interface", async () => {
    await withFakeDom(({ body, win }) => {
      const presentation: ModulePresentation<number> = {
        moduleId: "fake",
        initialState: () => 0,
        apply: (n) => n + 1,
        present: (e) => [{ place: "room", line: { kind: "said", text: e.event.type } }],
        settle: () => [],
        places: {},
        subtitle: () => null,
        seats: () => [],
        pacing: { focusHold: 4, settle: 0.3, moveShare: 0.6, moveCap: 1.2 },
      };
      let place: string | undefined;
      const stage = {
        get place() {
          return place;
        },
        arrange: () => {},
        arranged: true,
        show(id: string) {
          place = id;
        },
        frame: () => 0,
        play: () => 0,
        focus: () => {},
        set: () => {},
        speed: 1,
      };
      const director = createDirector({ presentation, stage, screen: { line: () => {}, veil: () => {} } });
      for (let i = 1; i <= 3; i++) {
        director.receive({
          id: `e${i}`,
          episodeId: "ep",
          seq: i,
          at: { round: 1, phase: "p" },
          audience: { seats: "all", spectator: true },
          event: { type: `ev${i}` },
        });
      }
      director.start();

      const onSeek = vi.fn();
      const mounted = mountTimeline({ director, presentation, stage, parent: body as unknown as HTMLElement, onSeek });
      expect(body.classList.contains("has-timeline")).toBe(true);

      const press = (key: string) => win.dispatch("keydown", { key, metaKey: false, ctrlKey: false, altKey: false, preventDefault: () => {} });

      // Space pauses both director and stage; pressing again resumes.
      press(" ");
      expect(director.speed).toBe(0);
      expect(stage.speed).toBe(0);
      press(" ");
      expect(director.speed).toBe(1);
      expect(stage.speed).toBe(1);

      // F toggles 3x fast pace and back.
      press("f");
      expect(director.speed).toBe(3);
      expect(stage.speed).toBe(3);
      press("F");
      expect(director.speed).toBe(1);
      expect(stage.speed).toBe(1);

      // ArrowRight steps to next event, R restarts to 0.
      mounted.update();
      press("ArrowRight");
      expect(director.presented.length).toBe(1);
      expect(onSeek).toHaveBeenCalledTimes(1);
      press("r");
      expect(director.presented.length).toBe(0);
      expect(onSeek).toHaveBeenCalledTimes(2);

      mounted.dispose();
      expect(body.classList.contains("has-timeline")).toBe(false);
    });
  });
});
