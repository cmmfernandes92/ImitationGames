import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Look } from "../../../../cast/looks.ts";
import type { Title } from "../../../../director/beat.ts";
import { Builder, type Tone } from "../../../../stage/kit/builder.ts";
import { makeNameplate, type Nameplate } from "../../../../stage/kit/nameplate.ts";
import { FLOAT, makeOrb, type Orb } from "../../../../stage/kit/orb.ts";
import { range, type Random } from "../../../../stage/kit/rng.ts";
import { local, type Local } from "./houses.ts";
import type { VillageMaterials } from "./plaza.ts";
import { impact, shatter, type Transient } from "../../../../stage/kit/shatter.ts";

/* ------------------------------------------------------------------ *
 * The seats: a ring of altars round the well, one per seat, each with
 * its orb floating over it (an altar stripped to its tiers and dais,
 * and turned 45° so the orb faces a corner). When a seat is no longer
 * alive its orb gives way to a memorial: a small cross of stacked
 * blocks split by a negative cross of light, standing on the altar
 * square to the well.
 *
 * A seat with a name has its nameplate over the orb: the name and,
 * once it has one, its title. The plate stays when the orb is gone,
 * fainter, over the memorial. show(false) takes every plate away for
 * a while (the village does, while its light turns).
 *
 * The ring is generated from however many seats there are. State comes
 * in whole through set(seats), [{ look, alive, name, title }], and is
 * applied at once; eliminate(i) plays one seat's leaving out over time.
 *
 * Altar and memorial are each built once (one mesh per material) and
 * cloned per seat, so the ring costs a few draw calls per seat.
 * ------------------------------------------------------------------ */

export interface SeatSpec {
  readonly look: Look;
  readonly alive: boolean;
  /** Written on the seat's nameplate. Absent: the seat has no plate. */
  readonly name?: string;
  /** The plate's second line, once the seat has one. */
  readonly title?: Title | null;
}

/** The nameplate: how tall its name is, the air between the orb and it, and how it holds its size on screen. */
const PLATE = { size: 0.36, air: 0.1, hold: { at: 9, least: 0.62, most: 1.7 } };
/** How much of its plate a seat keeps once its orb is gone. */
const PLATE_GONE = 0.55;

const FLAT: Tone = [1, 1, 1];
const grey = (r: Random, lo: number, hi: number): Tone => {
  const k = range(r, lo, hi);
  return [k, k, k];
};
const nothing = () => ({ smoke: [], lanterns: [], doors: [], lamps: [] });

/** Lays a w×d tier of hewn blocks (about `unit` square) from y0 to y1, centred on (0, 0). */
function tier(k: Local, M: VillageMaterials, r: Random, w: number, d: number, y0: number, y1: number, unit = 0.85): void {
  const nx = Math.max(1, Math.round(w / unit)), nz = Math.max(1, Math.round(d / unit));
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const bw = w / nx, bd = d / nz;
      k.box(M.hewn, [bw - 0.04, y1 - y0 - 0.02, bd - 0.04], [-w / 2 + (i + 0.5) * bw, (y0 + y1) / 2, -d / 2 + (j + 0.5) * bd], { round: 0.03, tone: grey(r, 0.78, 1.05), shade: 0.45, top: true });
    }
  }
}

/** The altar, in its own frame: origin on the floor, square to its axes. Returns the point the orb hovers over. */
function buildAltar(b: Builder, M: VillageMaterials): THREE.Vector3 {
  const r = b.r, k = local(b, new THREE.Matrix4(), nothing());
  tier(k, M, r, 3.4, 3.4, 0, 0.35);
  tier(k, M, r, 2.7, 2.7, 0.35, 0.7);
  tier(k, M, r, 2.0, 2.0, 0.7, 1.05, 1.0);
  // the dais
  k.box(M.hewn, [1.2, 0.25, 1.2], [0, 1.175, 0], { round: 0.03, tone: grey(r, 0.95, 1.05), shade: 0.5, top: true });
  return new THREE.Vector3(0, 1.31, 0);
}

/**
 * The memorial: a cross of stacked blocks split by a seam of light along both bars, built at monument
 * scale with its foot at y = 0 and its face to +z; the ring stands it, scaled down, on the altar.
 */
const CROSS = { top: 4.8, W: 1.5, D: 0.95, A: 3.4, AH: 1.15, g: 0.08, yc: 4.8 * 0.66 };

function buildCross(b: Builder, M: VillageMaterials): THREE.Vector3 {
  const r = b.r, k = local(b, new THREE.Matrix4(), nothing());
  const base = 0, { top, W, D, A, AH, yc, g } = CROSS;
  /** Fills a rectangle of the cross face with stacked blocks of their own height and depth. */
  const fill = (x0: number, x1: number, y0: number, y1: number, d: number) => {
    let y = y0;
    while (y < y1 - 0.05) {
      let h = range(r, 0.5, 0.9);
      if (y1 - y - h < 0.35) h = y1 - y;
      const dd = d + range(r, -0.05, 0.08);
      k.box(M.hewn, [x1 - x0 - 0.035, h - 0.035, dd], [(x0 + x1) / 2 + range(r, -0.015, 0.015), y + h / 2, range(r, -0.02, 0.02)], { round: 0.035, tone: grey(r, 0.78, 1.06), shade: 0.4 });
      y += h;
    }
  };
  for (const s of [-1, 1]) {
    const inner = (s * g) / 2, outer = (s * W) / 2, tip = (s * A) / 2;
    const [sx0, sx1] = s < 0 ? [outer, inner] : [inner, outer];
    const [ax0, ax1] = s < 0 ? [tip, outer] : [outer, tip];
    fill(sx0, sx1, base, yc - g / 2, D); // the shaft below the arms
    fill(sx0, sx1, yc + g / 2, top, D); // the shaft above them
    fill(ax0, ax1, yc - AH / 2, yc - g / 2, D + 0.2); // the arms, a little deeper than the shaft
    fill(ax0, ax1, yc + g / 2, yc + AH / 2, D + 0.2);
  }
  // the light inside: a core along each seam, set back so it shows only through the gap
  k.box(M.seam, [g * 0.7, top - base, D * 0.6], [0, (base + top) / 2, 0], { tone: FLAT });
  k.box(M.seam, [A - 0.1, g * 0.7, D * 0.6], [0, yc, 0], { tone: FLAT });
  return new THREE.Vector3(0, yc, 0.6); // where its glow sits: just in front of the crossing
}

/**
 * The light the memorial gives off, in the cross's own frame: a glow hugging the seams on its front
 * and back faces (one plane on the shaft, one on each deeper arm, so the glow sits on the stone it
 * crosses), fading out as the face turns edge-on, and a faint pool on the dais at its foot.
 * Additive and depth-tested, so the blocks hide whatever is behind them.
 */
function makeSeamGlow(): THREE.Group {
  const { top, W, D, A, AH, yc } = CROSS, lift = 0.05;
  const plane = (x0: number, x1: number, y0: number, y1: number, z: number) => new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, z);
  const face = [
    plane(-W / 2 - 0.2, W / 2 + 0.2, -0.05, top + 0.3, D / 2 + lift),
    plane(W / 2, A / 2 + 0.3, yc - AH / 2 - 0.2, yc + AH / 2 + 0.2, (D + 0.2) / 2 + lift),
    plane(-A / 2 - 0.3, -W / 2, yc - AH / 2 - 0.2, yc + AH / 2 + 0.2, (D + 0.2) / 2 + lift),
  ];
  const faces = mergeGeometries([...face, ...face.map((f) => f.clone().rotateY(Math.PI))]);
  const color = { value: new THREE.Color(0xffc888) };
  const glow = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uColor: color, uStrength: { value: 0.3 }, uWidth: { value: 0.07 } },
    vertexShader: /* glsl */ `
      varying vec2 vP; varying float vFace;
      void main(){
        vP = position.xy;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vFace = abs(dot(normalize(mat3(modelMatrix) * normal), normalize(cameraPosition - wp.xyz)));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uStrength; uniform float uWidth; varying vec2 vP; varying float vFace;
      void main(){
        float dV = abs(vP.x) + max(0.0, max(-vP.y, vP.y - ${top.toFixed(3)}));
        float dH = abs(vP.y - ${yc.toFixed(3)}) + max(0.0, abs(vP.x) - ${(A / 2).toFixed(3)});
        float a = exp(-min(dV, dH) / uWidth) * smoothstep(0.1, 0.6, vFace) * uStrength;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
  // the pool: light falling out of the foot of the upright slot, front and back, kept inside the dais
  const R = 1.35;
  const pool = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uColor: color, uStrength: { value: 0.35 } },
    vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uStrength; varying vec2 vP;
      void main(){
        float a = exp(-abs(vP.x) / 0.3) * exp(-max(0.0, abs(vP.y) - ${(D / 2).toFixed(3)}) / 0.5);
        a *= (1.0 - smoothstep(${(R * 0.6).toFixed(2)}, ${R.toFixed(2)}, length(vP))) * uStrength;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(faces, glow), new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2).rotateX(-Math.PI / 2).translate(0, 0.01, 0), pool));
  for (const m of group.children) m.renderOrder = 3;
  return group;
}

/** The elimination, in seconds: the orb trembles and swells, bursts, and the cross drops onto the altar. */
const ELIM = {
  tremor: 0.4, // shaking and swelling before the burst
  shake: 0.045, // how far it shakes at the end of the tremor (m)
  swell: 0.06, // how much it swells (share of its radius)
  drop: 3.2, // the cross appears this far above the altar…
  v0: 1.4, // …already falling at this speed (m/s)
  g: 11, // and gathers speed (m/s²)
  sink: 0.035, // it lands a little heavy, and settles back
  settle: 0.16,
};
/** How long an elimination takes from the first tremor to the cross at rest. */
export const ELIMINATION_SECONDS = ELIM.tremor + (-ELIM.v0 + Math.sqrt(ELIM.v0 * ELIM.v0 + 2 * ELIM.g * ELIM.drop)) / ELIM.g + ELIM.settle;

interface SeatParts {
  spec: SeatSpec;
  readonly root: THREE.Group;
  readonly altar: THREE.Object3D;
  readonly cross: THREE.Object3D;
  readonly orb: Orb;
  readonly plate: Nameplate | null;
}
interface Play {
  t: number;
  burst: boolean;
  /** When the cross landed, once it has. */
  landed: number | null;
  fx: Transient[];
  readonly radius: number;
  readonly i: number;
}

export type SeatRing = ReturnType<typeof makeSeatRing>;

/**
 * The ring. `M`: the village materials. `prepare(object)`: called on anything new (the village uses it
 * to put its fog on the orbs). `onChange()`: what casts shadows has changed. `onImpact(point)`: a cross
 * has landed.
 */
export function makeSeatRing({ M, radius = 8.5, floor = 0.1, seed = 3, prepare = () => {}, onChange = () => {}, onImpact = () => {} }: {
  readonly M: VillageMaterials;
  readonly radius?: number;
  readonly floor?: number;
  readonly seed?: number;
  readonly prepare?: (object: THREE.Object3D) => void;
  readonly onChange?: () => void;
  readonly onImpact?: (point: THREE.Vector3) => void;
}) {
  const group = new THREE.Group();
  group.name = "seats";

  const ab = new Builder(seed);
  const hover = buildAltar(ab, M);
  const altar = ab.build("altar");
  const cb = new Builder(seed + 1);
  const glowAt = buildCross(cb, M);
  const cross = cb.build("memorial");
  cross.add(makeSeamGlow()); // clones share its geometry and materials
  // the altar stands turned 45° so the orb, facing the well, looks over a corner; the cross stands
  // square to the well on that turned altar: the dissonance is the point
  const ALTAR_TURN = Math.PI / 4, CROSS_SCALE = 0.42;
  const crossGlow = glowAt.clone().multiplyScalar(CROSS_SCALE).add(hover);

  // no point lights here: each one costs every lit pixel in the scene (8 of them cost ~16 ms at 1080p)
  let seats: SeatParts[] = [];
  /** Where an orb looks when nothing says otherwise: the middle of the ring, where the camera stands. */
  const middle = new THREE.Vector3(0, 2.7, 0);

  /** False while the plates are taken away. */
  let plates = true;
  /** How much of a seat's plate shows: all of it, less once its orb is gone, none while the plates are away. */
  const plateShows = (alive: boolean): number => (plates ? (alive ? 1 : PLATE_GONE) : 0);

  function clear(): void {
    for (const s of seats) {
      group.remove(s.root);
      s.plate?.dispose();
      s.orb.dispose();
    }
    seats = [];
  }

  function build(specs: readonly SeatSpec[]): void {
    clear();
    const n = specs.length;
    specs.forEach((spec, i) => {
      const a = Math.PI / n + (i / n) * Math.PI * 2; // half a step off the main street
      const root = new THREE.Group();
      root.name = `seat-${i}`;
      root.position.set(Math.sin(a) * radius, floor, Math.cos(a) * radius);
      root.rotation.y = a + Math.PI; // +z toward the well
      const al = altar.clone(), cr = cross.clone();
      al.rotation.y = ALTAR_TURN;
      cr.position.copy(hover);
      cr.scale.setScalar(CROSS_SCALE);
      const orb = makeOrb({ stone: spec.look.stone, eyes: spec.look.eyes, float: { ...FLOAT, height: 0.6, bob: 0.05 }, light: false, seed: i + 1 });
      orb.group.position.copy(hover);
      orb.lookAt(middle);
      root.add(al, cr, orb.group);
      // the plate stands where the orb's middle rests, and floats from there: over the orb (and over the memorial, which is as tall)
      const plate = spec.name === undefined ? null : makeNameplate({ name: spec.name, title: spec.title ?? null, size: PLATE.size, rise: orb.radius + PLATE.air, hold: PLATE.hold, seed: i + 1 });
      if (plate) {
        plate.object.position.copy(hover).setY(hover.y + orb.rest);
        plate.fade(plateShows(spec.alive), true);
        root.add(plate.object);
      }
      group.add(root);
      prepare(root);
      seats.push({ spec, root, altar: al, cross: cr, orb, plate });
    });
  }

  // ---- elimination: played over time by update(dt); set() cuts it short ----
  const plays = new Map<SeatParts, Play>();
  const _shake = new THREE.Vector3();

  function finish(s: SeatParts): void {
    const p = plays.get(s);
    if (!p) return;
    for (const f of p.fx) f.dispose();
    s.orb.group.position.copy(hover);
    s.orb.body.scale.setScalar(p.radius);
    s.cross.position.copy(hover);
    plays.delete(s);
  }

  /** Seat i is eliminated: its orb bursts and the cross drops onto its altar. Ends as set() with alive: false. */
  function eliminate(i: number): void {
    const s = seats[i];
    if (!s || !s.spec.alive) return;
    finish(s);
    s.spec = { ...s.spec, alive: false };
    s.plate?.fade(plateShows(false));
    plays.set(s, { t: 0, burst: false, landed: null, fx: [], radius: s.orb.body.scale.x, i });
  }

  function play(s: SeatParts, p: Play, dt: number): void {
    p.t += dt;
    const { tremor } = ELIM;
    if (!p.burst) {
      // the tremor: shaking harder and swelling as it comes apart
      const k = Math.min(p.t / tremor, 1), a = ELIM.shake * k * k;
      s.orb.group.position.copy(hover).add(_shake.set((Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * 2 * a));
      s.orb.body.scale.setScalar(p.radius * (1 + ELIM.swell * k * k * k));
      if (p.t >= tremor) {
        p.burst = true;
        p.fx.push(shatter(s.orb, group, { seed: p.i + 1, color: s.spec.look.eyes.color }));
        s.orb.group.visible = false;
        s.cross.visible = true;
      }
    }
    if (p.burst && p.landed === null) {
      // the cross falls, already moving, gathering speed
      const ft = p.t - tremor, y = Math.max(0, ELIM.drop - ELIM.v0 * ft - 0.5 * ELIM.g * ft * ft);
      s.cross.position.copy(hover).setY(hover.y + y);
      if (y === 0) {
        p.landed = p.t;
        const at = s.root.localToWorld(hover.clone());
        p.fx.push(impact(at, group, { seed: p.i + 1 }));
        onChange();
        onImpact(at);
      }
    }
    if (p.landed !== null) {
      const k = Math.min((p.t - p.landed) / ELIM.settle, 1);
      s.cross.position.copy(hover).setY(hover.y - ELIM.sink * Math.sin(Math.PI * k) * (1 - k * 0.5));
    }
    p.fx = p.fx.filter((f) => {
      if (!f.update(dt)) return true;
      f.dispose();
      return false;
    });
    if (p.landed !== null && p.fx.length === 0 && p.t - p.landed > ELIM.settle) finish(s);
  }

  /** Applies seat state at once. Rebuilds the ring when the seats themselves change. */
  function set(specs: readonly SeatSpec[]): void {
    const same = specs.length === seats.length && specs.every((s, i) => s.look === seats[i]?.spec.look && (s.name === undefined) === (seats[i]?.spec.name === undefined));
    if (!same) {
      for (const s of seats) finish(s);
      build(specs);
    }
    specs.forEach((spec, i) => {
      const s = seats[i];
      if (!s) return;
      if (!spec.alive && plays.has(s)) {
        s.spec = spec; // already being eliminated: let it play out
        return;
      }
      finish(s);
      s.spec = spec;
      // the altar stays; the orb gives way to the cross
      s.orb.group.visible = spec.alive;
      s.cross.visible = !spec.alive;
      if (spec.name !== undefined) s.plate?.write({ name: spec.name, title: spec.title ?? null });
      s.plate?.fade(plateShows(spec.alive), true);
    });
    onChange();
  }

  /** What seat i's nameplate says from now on; nothing else about the seat changes. */
  function title(i: number, next: Title | null): void {
    const s = seats[i];
    if (!s || s.spec.name === undefined) return;
    s.spec = { ...s.spec, title: next };
    s.plate?.write({ name: s.spec.name as string, title: next });
  }

  const at = (i: number) => seats[((i % seats.length) + seats.length) % seats.length] as SeatParts;

  return {
    group,
    set,
    title,
    /** Takes every nameplate away (false) or brings them back; they ease, unless `atOnce`. */
    show(on: boolean, atOnce = false): void {
      plates = on;
      for (const s of seats) s.plate?.fade(plateShows(s.spec.alive), atOnce);
    },
    eliminate,
    get count() {
      return seats.length;
    },
    /** The middle of the ring, where the orbs look when left alone. */
    middle,
    update(dt: number): void {
      for (const s of seats) {
        s.plate?.update(dt);
        if (s.orb.group.visible) s.orb.update(dt);
        const p = plays.get(s);
        if (p) play(s, p, dt);
      }
    },
    /** Frees what a scene's own sweep of its meshes doesn't reach: the nameplates' textures. */
    dispose(): void {
      for (const s of seats) s.plate?.dispose();
    },
    /** Seat i's parts, e.g. to turn its orb's gaze. */
    seat: (i: number): SeatParts | undefined => seats[i],
    alive: (i: number): boolean => seats[i]?.spec.alive ?? false,
    /** World position of seat i's orb (or of its cross), for a camera to look at. */
    focus(i: number): THREE.Vector3 {
      const s = at(i);
      const p = s.orb.group.visible ? hover.clone().setY(hover.y + 0.6 + 0.75) : crossGlow.clone().setZ(0);
      return s.root.localToWorld(p);
    },
  };
}
