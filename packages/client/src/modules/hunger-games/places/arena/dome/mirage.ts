import { range } from "../../../../../stage/kit/rng.ts";
import type { DomeStructure } from "./structure.ts";
import type { DomeEvent, ResolvedDomeOptions } from "./types.ts";

const smoother = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** Stateful controller for the dome's rippling mirage illumination waves. */
export interface DomeMirage {
  readonly presence: number;
  readonly lit: number;
  auto: boolean;
  summon(options?: { readonly at?: number; readonly size?: number }): DomeEvent;
  dismiss(): void;
  update(dt: number): void;
}

/** Creates the mirage ripple simulation that drives the dome's cell-state texture and glow. */
export function createDomeMirage(
  structure: DomeStructure,
  O: ResolvedDomeOptions,
  cellCount: number,
  r: () => number,
): DomeMirage {
  const N = cellCount;
  const { touching, state, cellTex, shared, field, seatMat, light, glow, color } = structure;
  const F = O.mirage;
  const events: DomeEvent[] = [];
  let auto = true;
  let wait = F.first;
  let presence = 0;
  let wasLit = false;
  let clock = 0;

  function rings(seedCell: number, size = N): { i: number; depth: number }[] {
    const depth = new Int32Array(N).fill(-1);
    const out = [{ i: seedCell, depth: 0 }];
    depth[seedCell] = 0;
    for (let k = 0; k < out.length && out.length < size; k++) {
      const cur = out[k] as { i: number; depth: number };
      for (const n of touching[cur.i] as readonly number[]) {
        if ((depth[n] as number) >= 0) continue;
        depth[n] = cur.depth + 1;
        out.push({ i: n, depth: depth[n] as number });
        if (out.length >= size) break;
      }
    }
    return out;
  }

  function summon({ at = Math.floor(r() * N), size = N }: { readonly at?: number; readonly size?: number } = {}): DomeEvent {
    const ripple = range(r, F.ripple[0], F.ripple[1]);
    const ev: DomeEvent = {
      t: 0,
      cut: Infinity,
      rise: range(r, F.rise[0], F.rise[1]),
      hold: range(r, F.hold[0], F.hold[1]),
      fall: range(r, F.fall[0], F.fall[1]),
      cells: rings(at, size).map((c) => ({ i: c.i, delay: (c.depth + (r() - 0.5) * F.jitter) * ripple })),
      span: 0,
    };
    for (const c of ev.cells) c.delay = Math.max(0, c.delay);
    ev.span = Math.max(...ev.cells.map((c) => c.delay));
    events.push(ev);
    return ev;
  }

  function dismiss(): void {
    for (const ev of events) ev.cut = Math.min(ev.cut, ev.t);
  }

  function lit(): number {
    let n = 0;
    for (let i = 0; i < N; i++) if ((state[i * 4] as number) > 0.01) n++;
    return n;
  }

  function envelope(ev: DomeEvent, c: { readonly i: number; readonly delay: number }): [number, number] {
    const local = ev.t - c.delay;
    if (local <= 0) return [0, 0];
    const holdEnd = Math.min(ev.rise + ev.hold, ev.cut - c.delay);
    if (local < holdEnd) {
      if (local >= ev.rise) return [1, 0];
      const x = local / ev.rise;
      return [smoother(x), 4 * x * (1 - x)];
    }
    const top = holdEnd >= ev.rise ? 1 : smoother(Math.max(0, holdEnd) / ev.rise);
    return [top * (1 - smoother((local - holdEnd) / ev.fall)), 0];
  }

  function update(dt: number): void {
    clock += dt;
    shared.uTime.value = clock;
    state.fill(0);
    for (let k = events.length - 1; k >= 0; k--) {
      const ev = events[k] as DomeEvent;
      ev.t += dt;
      if (ev.t > Math.min(ev.rise + ev.hold, ev.cut) + ev.span + ev.fall + 0.05) {
        events.splice(k, 1);
        continue;
      }
      for (const c of ev.cells) {
        const [p, f] = envelope(ev, c);
        if (p <= 0) continue;
        const j = c.i * 4;
        state[j] = Math.max(state[j] as number, p);
        state[j + 1] = Math.max(state[j + 1] as number, f * p);
      }
    }
    if (auto && !events.length && (wait -= dt) <= 0) {
      summon();
      wait = range(r, F.rest[0], F.rest[1]);
    }
    let sum = 0;
    for (let i = 0; i < N; i++) sum += state[i * 4] as number;
    presence = sum / N;
    const isLit = events.length > 0;
    if (isLit || wasLit) cellTex.needsUpdate = true;
    wasLit = isLit;
    field.visible = isLit;
    const warm = Math.min(1, presence * 4);
    seatMat.emissiveIntensity = presence * 0.9;
    light.intensity = warm * O.light.intensity;
    glow.copy(color).multiplyScalar(warm);
  }

  return {
    get presence() { return presence; },
    get lit() { return lit(); },
    get auto() { return auto; },
    set auto(on: boolean) { auto = !!on; },
    summon,
    dismiss,
    update,
  };
}
