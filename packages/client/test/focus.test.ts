import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { makeFocus, type FocusControl } from "../src/stage/kit/focus/focus.ts";
import { BLUR, COMPOSITE, VERT } from "../src/stage/kit/focus/shaders.ts";

/** The sandbox's original, when the sandbox is checked out beside the repo (it is git-ignored). */
const SANDBOX = join(import.meta.dirname, "../../../references/wereolf/js/show/focus.js");

interface SandboxFocus {
  readonly pass: { enabled: boolean; readonly uniforms: FocusControl["pass"]["uniforms"] };
  set(points: readonly THREE.Vector3[] | null, dials?: Record<string, number>): void;
  update(dt: number): void;
}

function camera() {
  const c = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 900);
  c.position.set(3, 1.6, 6);
  c.lookAt(0, 0.8, 0);
  c.updateMatrixWorld();
  return c;
}

/** A run of focus changes, frame by frame: what each pass is set to after every frame. */
function play(focus: Pick<SandboxFocus, "set" | "update"> & { readonly pass: { enabled: boolean; readonly uniforms: FocusControl["pass"]["uniforms"] } }, cam: THREE.PerspectiveCamera) {
  const a = new THREE.Vector3(0, 0.8, 0), b = new THREE.Vector3(1.4, 0.7, -0.5), far = new THREE.Vector3(-1, 0.9, 5.4);
  const script: Record<number, () => void> = {
    2: () => focus.set([a], { after: 0.25 }),
    20: () => focus.set([a, b], { blur: 0, dim: 0.8, flat: 1, outer: 0.2 }),
    40: () => focus.set([b, far, a], { blur: 0.3 }),
    50: () => focus.set(null),
    86: () => focus.set([far], { dim: 0.7, after: 0.05 }),
  };
  const frames = [];
  for (let i = 0; i < 96; i++) {
    script[i]?.();
    if (i === 45) a.set(0.2, 0.85, 0.3); // a subject that moves is followed
    if (i === 60) cam.position.set(2, 1.2, 4), cam.lookAt(0, 0.8, 0), cam.updateMatrixWorld();
    focus.update(1 / 30);
    const u = focus.pass.uniforms;
    frames.push({
      enabled: focus.pass.enabled,
      amount: u.uAmount.value,
      dials: [u.uBlur.value, u.uDim.value, u.uFlat.value, u.uOuter.value],
      a: u.uA.value.toArray(),
      b: u.uB.value.toArray(),
    });
  }
  return frames;
}

describe("the focus", () => {
  it("eases in once the camera has arrived, follows two subjects, and eases out", () => {
    const cam = camera();
    const focus = makeFocus(cam, { subject: 0.5 });
    const frames = play(focus, cam);
    expect(frames[1]!.enabled).toBe(false);
    expect(frames[3]!.amount).toBe(0); // still waiting for the camera
    expect(frames[19]!.amount).toBeGreaterThan(0.5);
    expect(frames[25]!.b[2]).toBeGreaterThan(0); // two subjects
    expect(frames[19]!.b[2]).toBe(0); // one
    expect(frames[85]!.enabled).toBe(false); // eased all the way out
    expect(frames[95]!.amount).toBeGreaterThan(0); // and in again
    focus.dispose();
  });
});

describe.skipIf(!existsSync(SANDBOX))("the focus, against the sandbox's", () => {
  it("has the same shaders", () => {
    const source = readFileSync(SANDBOX, "utf8");
    const shader = (name: string) => source.match(new RegExp(`const ${name} = /\\* glsl \\*/ \`([\\s\\S]*?)\`;`))?.[1];
    expect(VERT).toBe(shader("VERT"));
    expect(BLUR).toBe(shader("BLUR"));
    expect(COMPOSITE).toBe(shader("COMPOSITE"));
  });

  it("sets the same uniforms, frame by frame", async () => {
    const sandbox = (await import(SANDBOX)) as { makeFocus(camera: THREE.PerspectiveCamera, options: Record<string, number>): SandboxFocus };
    const options = { subject: 0.5, reach: 0.24, outer: 0.42 };
    const [mine, its] = [camera(), camera()];
    expect(play(makeFocus(mine, options), mine)).toEqual(play(sandbox.makeFocus(its, options), its));
  });
});
