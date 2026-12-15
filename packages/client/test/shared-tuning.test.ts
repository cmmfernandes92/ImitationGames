import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { HUNGER_GAMES_CAMERA } from "../src/modules/hunger-games/camera.ts";
import { hungerGamesPresentation } from "../src/modules/hunger-games/index.ts";
import { townHallPresentation } from "../src/modules/town-hall/index.ts";
import { WEREWOLF_CAMERA } from "../src/modules/werewolf/camera.ts";
import { werewolfPresentation } from "../src/modules/werewolf/index.ts";
import { makeCameraRig } from "../src/stage/camera-rig.ts";
import { makeFocus } from "../src/stage/kit/focus/focus.ts";
import { applyPlaceCamera, impactStrength, namedFocusAfter } from "../src/stage/stage.ts";

const SRC_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

const GAME_WORDS = /\b(?:werewolf|wolf|seer|hunger|tribute|gamemaker|cornucopia|town hall)\b/gi;

/** Strips `//` and `/* ... *\/` comments while keeping string and template literal contents intact. */
function stripComments(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    const next = source[i + 1];
    // Single-line comment
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < source.length && source[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }
    // Block comment
    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        out += source[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i < source.length) {
        out += "  ";
        i += 2;
      }
      continue;
    }
    // Single- or double-quoted string literal (preserved in full so game words inside strings are caught)
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < source.length) {
        const c = source[i]!;
        out += c;
        i += 1;
        if (c === "\\" && i < source.length) {
          out += source[i]!;
          i += 1;
          continue;
        }
        if (c === quote) break;
      }
      continue;
    }
    // Template literal (preserved in full)
    if (ch === "`") {
      out += ch;
      i += 1;
      while (i < source.length) {
        const c = source[i]!;
        out += c;
        i += 1;
        if (c === "\\" && i < source.length) {
          out += source[i]!;
          i += 1;
          continue;
        }
        if (c === "`") break;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function walkTs(dir: string, recursive: boolean): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive) out.push(...walkTs(full, true));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function fakeDomElement(): HTMLElement {
  const noop = () => {};
  const root = { addEventListener: noop, removeEventListener: noop };
  return {
    style: {},
    clientWidth: 1280,
    clientHeight: 720,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    getRootNode: () => root,
    ownerDocument: root,
    setAttribute: noop,
    removeAttribute: noop,
    addEventListener: noop,
    removeEventListener: noop,
    setPointerCapture: noop,
    releasePointerCapture: noop,
  } as unknown as HTMLElement;
}

function withFakeDOMRect<T>(fn: () => T): T {
  const prev = (globalThis as { DOMRect?: unknown }).DOMRect;
  if (prev === undefined) {
    (globalThis as { DOMRect?: unknown }).DOMRect = class {
      x = 0;
      y = 0;
      width = 0;
      height = 0;
      top = 0;
      right = 0;
      bottom = 0;
      left = 0;
    };
  }
  try {
    return fn();
  } finally {
    if (prev === undefined) delete (globalThis as { DOMRect?: unknown }).DOMRect;
  }
}

describe("shared client code keeps no game words (ADR 24)", () => {
  it("contains no game words outside comments in director/, overlay/, or top-level stage/*.ts", () => {
    const files = [
      ...walkTs(join(SRC_ROOT, "director"), true),
      ...walkTs(join(SRC_ROOT, "overlay"), true),
      ...walkTs(join(SRC_ROOT, "stage"), false),
    ];
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const stripped = stripComments(readFileSync(file, "utf8"));
      const lines = stripped.split("\n");
      lines.forEach((line, index) => {
        GAME_WORDS.lastIndex = 0;
        const match = GAME_WORDS.exec(line);
        if (match) violations.push(`${relative(SRC_ROOT, file)}:${index + 1} (${match[0]})`);
      });
    }
    expect(violations).toEqual([]);
  });

  it("comment stripper ignores comments while still catching game words in strings and code", () => {
    const clean = stripComments(`
      // werewolf, wolf, seer, hunger, tribute, gamemaker, cornucopia, town hall
      /* town hall and cornucopia */
      const label = "End the town hall for everyone?";
      const ok = "http://example.com";
    `);
    expect(clean.match(GAME_WORDS)).toEqual(["town hall"]);
  });
});

describe("stage and camera rig use each place's camera style", () => {
  it("applies a place's default glide duration and idle sway angle on rig.configure()", () => {
    withFakeDOMRect(() => {
      const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
      const rig = makeCameraRig(camera, fakeDomElement());
      const home = { position: new THREE.Vector3(0, 2, 10), target: new THREE.Vector3(0, 1, 0) };

      // Place with sway enabled and 1.0s default glide (Werewolf)
      rig.configure(WEREWOLF_CAMERA);
      expect(rig.go(home)).toBe(1.0);
      rig.cut(home);
      rig.update(0);
      const beforeSway = camera.position.x;
      for (let i = 0; i < 65; i++) rig.update(0.1); // quarter period (~6.5s) reaches peak sway
      const swayedDelta = Math.abs(camera.position.x - beforeSway);
      expect(swayedDelta).toBeGreaterThan(0.1);

      // Switching to a place with sway disabled and 1.2s default glide (Hunger Games)
      rig.configure(HUNGER_GAMES_CAMERA);
      expect(rig.go(home)).toBe(1.2);
      rig.cut(home);
      rig.update(0);
      const beforeStill = camera.position.x;
      for (let i = 0; i < 65; i++) rig.update(0.1);
      expect(Math.abs(camera.position.x - beforeStill)).toBeLessThan(1e-4);

      rig.dispose();
    });
  });

  it("computes impact jolt strength and named focus delay from the active place's camera style", () => {
    // Jolt strength and falloff change with the place's style
    expect(impactStrength(0, { strength: 0.07, falloff: 30 })).toBeCloseTo(0.07);
    expect(impactStrength(15, { strength: 0.07, falloff: 30 })).toBeCloseTo(0.035);
    expect(impactStrength(0, { strength: 0.2, falloff: 10 })).toBeCloseTo(0.2);
    expect(impactStrength(5, { strength: 0.2, falloff: 10 })).toBeCloseTo(0.1);

    // Named focus delay changes with arrived and movingFocusAfter
    const follow = () => ({ position: new THREE.Vector3(), target: new THREE.Vector3() });
    expect(namedFocusAfter({ follow }, 6, { arrived: 0.9, movingFocusAfter: 0.25 })).toBe(0.25);
    expect(namedFocusAfter({ follow }, 6, { arrived: 0.5, movingFocusAfter: 0.8 })).toBe(0.8);
    expect(namedFocusAfter({}, 6, { arrived: 0.9, movingFocusAfter: 0.25 })).toBeCloseTo(5.4);
    expect(namedFocusAfter({}, 6, { arrived: 0.5, movingFocusAfter: 0.25 })).toBeCloseTo(3.0);
  });

  it("applies the place's namedFocus.subject on entry and updates it when changing place without rebuilding passes", () => {
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
    camera.position.set(0, 1, 10);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld();

    const named = makeFocus(camera);
    const initialPass = named.pass;
    const initialTap = named.tap;
    const rigStub = { configure: () => {} };
    const point = new THREE.Vector3(0, 1, 0);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);

    // Enter Hunger Games place (subject = 0.375)
    applyPlaceCamera(rigStub, named, HUNGER_GAMES_CAMERA);
    named.set([point]);
    named.update(0.1);
    expect(named.pass).toBe(initialPass);
    expect(named.tap).toBe(initialTap);
    expect(named.pass.uniforms.uA.value.z).toBeCloseTo((0.375 / 10 / tan) * 0.5, 5);

    // Change to Werewolf place (subject = 0.6)
    applyPlaceCamera(rigStub, named, WEREWOLF_CAMERA);
    named.update(0.1);
    expect(named.pass).toBe(initialPass);
    expect(named.pass.uniforms.uA.value.z).toBeCloseTo((0.6 / 10 / tan) * 0.5, 5);

    // Change back to Hunger Games place (subject = 0.375)
    applyPlaceCamera(rigStub, named, HUNGER_GAMES_CAMERA);
    named.update(0.1);
    expect(named.pass.uniforms.uA.value.z).toBeCloseTo((0.375 / 10 / tan) * 0.5, 5);

    named.dispose();
  });
});

describe("module tuning values", () => {
  it("keeps Werewolf's pacing and camera style equal to today's constants", () => {
    expect(werewolfPresentation.pacing).toEqual({
      focusHold: 4,
      settle: 0.3,
      moveShare: 0.6,
      moveCap: 1.2,
    });
    expect(WEREWOLF_CAMERA).toEqual({
      subjectRadius: 0.65,
      focusIn: 0.9,
      focusOut: 0.45,
      arrived: 0.9,
      movingFocusAfter: 0.25,
      jolt: { strength: 0.07, falloff: 30 },
      glide: 1.0,
      sway: { angle: 0.035, seconds: 26 },
      namedFocus: { subject: 0.6, reach: 0.24, outer: 0.42, easeIn: 0.9, easeOut: 0.5 },
    });
  });

  it("sets town hall pacing and host close confirm text, and Hunger Games sandbox values", () => {
    expect(townHallPresentation.pacing).toEqual({
      focusHold: 4,
      settle: 0.3,
      moveShare: 0.6,
      moveCap: 1.2,
    });
    expect(townHallPresentation.hostCloseConfirm).toBe("End the town hall for everyone?");

    expect(hungerGamesPresentation.pacing).toEqual({
      focusHold: 2.4,
      settle: 0.3,
      moveShare: 0.6,
      moveCap: 1.2,
    });
    expect(HUNGER_GAMES_CAMERA).toEqual({
      subjectRadius: 0.375,
      focusIn: 0.9,
      focusOut: 0.5,
      arrived: 0.9,
      movingFocusAfter: 0.25,
      jolt: { strength: 0.07, falloff: 30 },
      glide: 1.2,
      sway: { angle: 0, seconds: 26 },
      namedFocus: { subject: 0.375, reach: 0.24, outer: 0.42, easeIn: 0.9, easeOut: 0.5 },
    });
  });
});
