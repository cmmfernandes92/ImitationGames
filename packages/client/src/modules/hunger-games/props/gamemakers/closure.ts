import * as THREE from "three";
import { CAGE, ease, FOG, VERT } from "./shaders.ts";
import type { CellEntry, GamemakersContext, ResolvedFogConfig } from "./types.ts";

/** Live controller for hex-closure light cages and low violet tabletop fog. */
export interface ClosureLayer {
  readonly closed: Set<string>;
  readonly busy: boolean;
  close(keys: readonly string[]): void;
  setClosed(keys: readonly string[]): void;
  update(dt: number): void;
}

/** Creates the hex-closure light cage and violet fog layer. */
export function createClosureLayer(ctx: GamemakersContext, F: ResolvedFogConfig): ClosureLayer {
  const { group, time, light, violet, geos, keep, centre } = ctx;
  const cells = new Map<string, CellEntry>();
  const closed = new Set<string>();

  function cellFor(hex: string): CellEntry {
    const existing = cells.get(hex);
    if (existing) return existing;
    const fogMat = keep(new THREE.ShaderMaterial({
      name: "gamemakers-fog",
      uniforms: { uColor: { value: violet.clone() }, uTime: time, uAmount: { value: 0 }, uOpacity: { value: F.opacity }, uEdge: { value: F.edge }, uApothem: { value: geos.apothem } },
      vertexShader: VERT,
      fragmentShader: FOG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const cageMat = keep(new THREE.ShaderMaterial({
      name: "gamemakers-cage",
      uniforms: { uColor: { value: light.clone() }, uTime: time, uShow: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: CAGE,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }));
    const barsMat = keep(new THREE.LineBasicMaterial({ name: "gamemakers-bars", color: light.clone(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    const at = centre(hex);
    const fog = [0.45, 1].map((h) => {
      const m = new THREE.Mesh(geos.tileGeo, fogMat);
      m.position.copy(at).y += F.height * h;
      m.renderOrder = 4;
      m.visible = false;
      return m;
    });
    const cage = new THREE.Mesh(geos.cageGeo, cageMat);
    const bars = new THREE.LineSegments(geos.barsGeo, barsMat);
    for (const o of [cage, bars]) {
      o.position.copy(at).y += 0.002;
      o.scale.y = 0.001;
      o.visible = false;
      o.renderOrder = 5;
    }
    group.add(...fog, cage, bars);
    const c: CellEntry = { fog, fogMat, cage, cageMat, bars, barsMat, t: null, wait: 0 };
    cells.set(hex, c);
    return c;
  }

  const setFog = (c: CellEntry, amount: number): void => {
    (c.fogMat.uniforms.uAmount as THREE.IUniform<number>).value = amount;
    for (const m of c.fog) m.visible = amount > 0.003;
  };
  const setCage = (c: CellEntry, show: number, height: number, colour: THREE.Color): void => {
    (c.cageMat.uniforms.uShow as THREE.IUniform<number>).value = show;
    c.barsMat.opacity = show * 0.85;
    c.cage.visible = c.bars.visible = show > 0.003;
    c.cage.scale.y = c.bars.scale.y = Math.max(0.001, height);
    (c.cageMat.uniforms.uColor as THREE.IUniform<THREE.Color>).value.copy(colour);
    c.barsMat.color.copy(colour);
  };
  const mixed = new THREE.Color();

  return {
    closed,
    get busy() { return [...cells.values()].some((c) => c.t !== null); },
    close(keys) {
      keys.filter((k) => !closed.has(k)).forEach((k, i) => {
        const c = cellFor(k);
        c.t = 0;
        c.wait = i * F.stagger;
        closed.add(k);
      });
    },
    setClosed(keys) {
      closed.clear();
      for (const k of keys) closed.add(k);
      for (const k of new Set([...keys, ...cells.keys()])) {
        const c = cellFor(k);
        c.t = null;
        setCage(c, 0, 0, light);
        setFog(c, closed.has(k) ? 1 : 0);
      }
    },
    update(dt) {
      const [rise, hold, sink] = F.times;
      for (const c of cells.values()) {
        if (c.t === null) continue;
        if (c.wait > 0) {
          c.wait -= dt;
          continue;
        }
        c.t += dt;
        const up1 = ease(c.t / rise);
        const down = ease((c.t - rise - hold) / sink);
        const flick = c.t < rise * 0.5 && Math.sin(c.t * 46) > 0.7 ? 0.35 : 1;
        setCage(c, Math.min(1, c.t / (rise * 0.4)) * flick * (1 - down * down), F.rise * up1 * (1 - down) + F.height * down, mixed.copy(light).lerp(violet, down));
        setFog(c, down);
        if (down >= 1) {
          c.t = null;
          setCage(c, 0, 0, light);
        }
      }
    },
  };
}
