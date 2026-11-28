import * as THREE from "three";
import type { Look } from "../../../cast/looks.ts";
import type { Framing, PlaceContext, PlacePost } from "../../place.ts";
import { makeDust } from "../air.ts";
import { Builder, type Triple } from "../builder.ts";
import { lightEmitters, makeCollector, waverEmitters, type Built, type Glow } from "../emitters.ts";
import type { Prop } from "../facets.ts";
import { makeMaterials } from "../materials.ts";
import type { EyeSpec, Orb } from "../orb.ts";
import { buildOutside } from "../outside.ts";
import type { PropMaker } from "../prop.ts";
import { seatResident } from "../resident.ts";
import { range } from "../rng.ts";
import { FURNITURE, SMALL_PROPS } from "./furniture.ts";
import type { Instrument, InstrumentKind } from "./instrument.ts";
import { checkHanging, checkHouse, pieceFrame, resolveHouse, type Hanging, type HouseLayout, type HouseSource, type Mounts } from "./layout.ts";
import type { Panel, WindowOptions } from "./openings.ts";
import { buildShell, makeWalls, type WallName } from "./walls.ts";

/* ------------------------------------------------------------------ *
 * A house at night: an indoor place built from a layout (layout.ts).
 *
 * One stone room, a window with the moon in it, and whoever lives
 * there floating before the thing it works at. One layout is one such
 * house; another is other furniture, other places for it, another
 * instrument, the window in another wall.
 *
 * It owns its THREE.Scene and nothing else: anything that needs the
 * renderer goes through `ctx`. It knows no game: the props and the
 * instrument a layout names are made by the makers it is handed.
 * ------------------------------------------------------------------ */

export interface House {
  readonly name: string;
  readonly layout: HouseLayout;
  /** What the layout gets wrong without being unbuildable. */
  readonly warnings: readonly string[];
  readonly scene: THREE.Scene;
  readonly home: Framing & { readonly fov: number };
  /** `air` carries the moonbeam through the window and the glow round each light; its glows are live. */
  readonly post: PlacePost;
  /** Every opening's and piece's named points, in world space. */
  readonly anchors: Readonly<Record<string, Readonly<Record<string, THREE.Vector3>>>>;
  readonly resident: Orb;
  readonly instrument: Instrument | null;
  /** The instrument's heart, else a point before the resident. */
  readonly focus: THREE.Vector3;
  /** resident, instrument, moon. */
  readonly shots: Readonly<Record<string, () => Framing>>;
  readonly acting: boolean;
  /** Someone else lives here: their stone and eyes. */
  setLook(look: Look): void;
  /** The resident works at the instrument, or stops. `instant`: its eyes turn at once. */
  act(on: boolean, instant?: boolean): void;
  /** The resident turns to the camera and stays with it (true), or goes back to its own business. */
  attend(on: boolean): void;
  update(frame: { readonly dt: number; readonly time: number; readonly camera: THREE.Camera }): void;
  dispose(): void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const P = ([x, y, z]: Triple) => new THREE.Vector3(x, y, z);

export function createHouse(
  ctx: PlaceContext,
  source: HouseSource,
  { look, props = {}, instruments = {} }: { readonly look: Look; readonly props?: Readonly<Record<string, PropMaker>>; readonly instruments?: Readonly<Record<string, InstrumentKind>> },
): House {
  const L = resolveHouse(source, instruments);
  const warnings = checkHouse(L, props);
  const { x: [x0, x1], z: [z0, z1], height: H } = L.shell;
  const walls = makeWalls(L.shell);

  const scene = new THREE.Scene();
  scene.name = `house-${L.name}`;
  scene.fog = new THREE.FogExp2(0x000000, 0); // switches the fog path on; the height fog patches only the outside

  // ---------- the room: shell, openings, furniture, one mesh per material ----------
  const M = makeMaterials(L.materials);
  const b = new Builder(L.seed);
  const { anchors, surfaces, emitters, takeIn } = makeCollector();
  const objects: Prop[] = [];

  // what hangs on the walls is made first: its size says how much of the cladding to leave bare behind it
  const hung: { h: Hanging; made: Prop; rect: Panel; back: number }[] = [];
  const bare: Partial<Record<WallName, Panel[]>> = {};
  for (const h of L.hangings) {
    const made = props[h.type]?.(h);
    if (!made) continue;
    const box = new THREE.Box3().setFromObject(made.group);
    const rect: Panel = [h.u + box.min.x - h.margin, h.u + box.max.x + h.margin, h.y + box.min.y - h.margin, h.y + box.max.y + h.margin];
    warnings.push(...checkHanging(L, walls, h, rect, hung.filter((o) => o.h.wall === h.wall).map((o) => [o.h.id, o.rect] as const)));
    hung.push({ h, made, rect, back: Math.max(0, -box.min.z) });
    (bare[h.wall] ??= []).push(rect);
  }

  const openings = buildShell(b, M, L, walls, L.openings, bare);
  for (const { h, made, rect, back } of hung) {
    const wall = walls[h.wall], [u0, u1, y0, y1] = rect, board = h.board, thick = board ? 0.05 : 0;
    // a board set in the bare panel, and the object on it: +x along the wall, +z into the room
    if (board) b.scope(`${L.seed}:${h.id}`, wall.matrix, () => b.block(M.named(board), [u1 - u0 - 0.04, y1 - y0 - 0.04, thick], [wall.a + (u0 + u1) / 2, (y0 + y1) / 2, wall.c + thick / 2], { round: 0.012, skew: 0 }));
    made.group.applyMatrix4(wall.frame(h.u, thick + back).multiply(new THREE.Matrix4().makeTranslation(0, h.y, 0)));
    made.group.updateMatrixWorld(true);
    objects.push(made);
    anchors[h.id] = { centre: new THREE.Box3().setFromObject(made.group).getCenter(V(0, 0, 0)) };
  }
  const mounts: Record<string, Mounts> = {};
  for (const o of L.openings) {
    takeIn(o, walls[o.wall].matrix, openings[o.id]);
    mounts[o.id] = { wall: walls[o.wall], mounts: openings[o.id]?.mounts };
  }
  for (const f of L.furniture) {
    const kind = FURNITURE[f.type];
    if (!kind) continue;
    const frame = pieceFrame(f, walls, mounts);
    let built: Built = b.scope(`${L.seed}:${f.id}`, frame, () => kind.build(b, M, f));
    // props stand on the piece's surface, each from its own random stream
    (f.props ?? []).forEach((p, i) => {
      const s = built.surface;
      if (!s) return;
      const [px, pz] = p.at ?? [0, 0];
      const make = props[p.type], small = SMALL_PROPS[p.type];
      if (make) {
        // a thing made on its own: stood on the surface as it is
        const made = make({ ...p, id: p.id ?? p.type });
        made.group.applyMatrix4(
          frame.clone()
            .multiply(new THREE.Matrix4().makeTranslation(s.at[0] + px, s.y, s.at[1] + pz))
            .multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(p.turn ?? 0))),
        );
        objects.push(made);
      } else if (small) {
        const more = b.scope(`${L.seed}:${f.id}:${i}`, frame, () => small(b, M, p, [s.at[0] + px, s.y, s.at[1] + pz]));
        if (more?.emitters) built = { ...built, emitters: [...(built.emitters ?? []), ...more.emitters] };
      }
    });
    takeIn(f, frame, built);
  }
  scene.add(b.build("room"), ...objects.map((o) => o.group));

  // ---------- the window the moon is in ----------
  const win = L.openings.find((o) => o.id === L.light.moon.window);
  const aperture = win && openings[win.id]?.aperture;
  const WIN = win && anchors[win.id]?.centre;
  if (!win || !aperture || !WIN) throw new Error(`house "${L.name}": the moon's window was not built`);
  const pane = win as typeof win & WindowOptions;
  const wall = walls[win.wall];
  const MOON_DIR = P(L.light.moon.disc).transformDirection(wall.matrix); // where the disc sits
  const LIGHT_FROM = P(L.light.moon.from).transformDirection(wall.matrix); // where the moonlight comes from: steeper, as in film
  const beamDir = LIGHT_FROM.clone().negate();

  // ---------- outside: moon, mountain, pines in a cold fog, turned to face whichever wall the window is in ----------
  const outside = buildOutside(L.outside, MOON_DIR, wall.c, wall.matrix);
  scene.add(outside.sky, outside.group);
  const noise = outside.fog.uniforms.uFogNoise.value;

  // ---------- environment: what glossy things reflect (a dark room, a cold window, the fires) ----------
  {
    const E = L.light.env;
    const from = E.from ? P(E.from) : V((x0 + x1) / 2, 1.2, (z0 + z1) / 2);
    const env = new THREE.Scene();
    const made: (THREE.BufferGeometry | THREE.Material)[] = [];
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
      made.push(geometry, material);
      const mesh = new THREE.Mesh(geometry, material);
      env.add(mesh);
      return mesh;
    };
    add(new THREE.BoxGeometry(x1 - x0, 4, z1 - z0), new THREE.MeshBasicMaterial({ color: E.dark, side: THREE.BackSide })).position.set((x0 + x1) / 2, 1.9, (z0 + z1) / 2).sub(from);
    const glass = add(new THREE.CircleGeometry(Math.max(pane.hw, pane.hh) + 0.05, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(...E.window) }));
    glass.position.copy(wall.world([wall.a + win.u, pane.cy, wall.c + 0.05])).sub(from);
    glass.rotation.y = wall.angle;
    for (const e of emitters) {
      if (!e.mirror) continue;
      const m = add(new THREE.PlaneGeometry(...e.mirror.size), new THREE.MeshBasicMaterial({ color: new THREE.Color(...E.fire) }));
      m.quaternion.setFromRotationMatrix(e.frame);
      m.position.copy(e.mirror.pos).sub(from);
    }
    scene.environment = ctx.bakeEnvironment(env, { sigma: 0.02, near: 0.1, far: 50 });
    scene.environmentIntensity = E.intensity;
    for (const thing of made) thing.dispose();
  }

  // ---------- the resident: an orb on a low drum ----------
  const R = L.resident;
  const seatAt = V(R.at[0], 0, R.at[1]);
  const seated = seatResident(R, look);
  seated.group.position.copy(seatAt);
  scene.add(seated.group);
  const resident = seated.orb;
  const residentPos = () => resident.body.getWorldPosition(V(0, 0, 0));

  // ---------- lights ----------
  const HL = L.light.hemi;
  scene.add(new THREE.HemisphereLight(HL.sky, HL.ground, HL.intensity));
  const moonLight = new THREE.DirectionalLight(L.light.moon.color, L.light.moon.intensity);
  moonLight.target.position.copy(L.light.moon.target ? P(L.light.moon.target) : seatAt);
  moonLight.position.copy(moonLight.target.position).addScaledVector(LIGHT_FROM, 25);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  const reach = Math.max(7, Math.hypot(x1 - x0, z1 - z0) / 2 + 1);
  Object.assign(moonLight.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 5, far: 45 });
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.03;
  moonLight.shadow.radius = 3;
  scene.add(moonLight, moonLight.target);

  const rimLight = new THREE.PointLight(L.light.rim.color, L.light.rim.intensity, 0, 2);
  rimLight.position.copy(wall.world([wall.local(seatAt).x + 0.45, 1.75, wall.c + 0.8]));
  scene.add(rimLight);

  // one point light per emitter, flames where there is fire, and a glow in the air for those that have one
  const glows = lightEmitters(scene, emitters, L.light);
  if (emitters.length > 6) warnings.push(`${emitters.length} lights: every point light costs every lit pixel; six is plenty`);

  // ---------- the instrument, on its surface ----------
  const firstOf = (kind: "fire" | "lantern", name: string): THREE.Vector3 | undefined => {
    const e = emitters.find((x) => x.kind === kind);
    return e && (anchors[e.id]?.[name] ?? e.pos);
  };
  let instrument: Instrument | null = null;
  let instrumentGlow: Glow | undefined;
  const focus = seatAt.clone().setY(1);
  const I = L.instrument;
  const idle = I?.idle ?? 0;
  if (I) {
    const kind = instruments[I.type], top = surfaces[I.on];
    if (!kind || !top) throw new Error(`house "${L.name}": the instrument has nothing to stand on`);
    const made = kind.make(I, { noise, window: WIN, fire: firstOf("fire", "heart"), lamp: firstOf("lantern", "glass"), materials: M });
    made.group.position.copy(top.point(...I.offset));
    made.face?.(seatAt);
    if (I.turn !== undefined) made.group.rotation.y = THREE.MathUtils.degToRad(I.turn);
    made.glow = idle;
    scene.add(made.group);
    made.group.updateMatrixWorld(true);
    made.focus.getWorldPosition(focus);
    if (made.air) glows.push((instrumentGlow = { pos: focus, color: new THREE.Color(), radius: made.air.radius, base: made.air.color }));
    instrument = made;
  }

  // ---------- air: dust that only shows in the moonbeam ----------
  const B = L.post.beam;
  const dust = makeDust({
    count: B.dust, box: [[x0 + 1, 0.1, z0 + 0.1], [x1 - 1, H - 0.3, z1 - 1]],
    outline: aperture.outline, lightDir: beamDir, wallZ: aperture.wallZ, frame: wall.matrix,
  });
  scene.add(dust.points);

  // ---------- camera: home is from the far side of the room, the window and the moon behind the resident ----------
  const local = wall.local(seatAt), far = wall.c + (win.wall === "back" || win.wall === "front" ? z1 - z0 : x1 - x0);
  const own = L.camera.home;
  const home = {
    position: own ? P(own.position) : wall.world([local.x - 0.55, 1.05, Math.min(far - 0.45, local.z + 5.6)]),
    target: own ? P(own.target) : wall.world([local.x - 0.15, 1.45, local.z - 0.75]),
    fov: L.camera.fov,
  };

  // a room is entered slowly: the camera comes in on whoever lives there, and only later leans over what they work at
  const COME_IN_SECONDS = 7, TO_WORK_SECONDS = 5;
  const shots: Record<string, () => Framing> = {
    /** Face to face: from just past the instrument, so the resident looks almost into the lens; the instrument soft in the foreground. */
    resident() {
      const p = residentPos();
      const dir = focus.clone().sub(p).setY(0).normalize().multiplyScalar(0.6).addScaledVector(wall.normal, 0.45).normalize();
      return { position: p.clone().addScaledVector(dir, 2.1).setY(p.y + 0.08), target: p.clone().addScaledVector(wall.along, 0.12).setY(p.y - 0.02), time: COME_IN_SECONDS };
    },
    /** Into the instrument: close behind it, on the line from the resident, a little aside so both read. */
    instrument() {
      const c = focus, p = residentPos();
      const away = c.clone().sub(p).setY(0).normalize();
      const side = V(-away.z, 0, away.x);
      const span = instrument?.span ?? 0; // a long instrument is seen from further back and higher, so all of it reads
      return { position: c.clone().addScaledVector(away, 0.85 + span * 0.8).addScaledVector(side, -0.4 - span * 0.3).setY(c.y + 0.3 + span * 0.45), target: c.clone().lerp(p, 0.42).setY(c.y + 0.06), time: TO_WORK_SECONDS };
    },
    /** The moon: low, nearly on the line from the moon through the resident, so the disc rises over its shoulder. */
    moon() {
      const p = residentPos();
      const side = new THREE.Vector3().crossVectors(MOON_DIR, V(0, 1, 0)).normalize();
      return {
        position: p.clone().addScaledVector(MOON_DIR, -2.4).addScaledVector(side, 0.3).add(V(0, 0.32, 0)), // above the line: the resident sinks below the moon
        target: p.clone().addScaledVector(MOON_DIR, 1.2).add(V(0, 0.05, 0)),
        time: 1.2,
      };
    },
  };

  // ---------- acting: the resident bends to the instrument, it wakes, the eyes turn ----------
  let acting = false, eyeMix = 0, baseEyes: EyeSpec = resident.eyes;
  const ACT = I?.acting.eyes;
  const _ca = new THREE.Color(), _cb = new THREE.Color();
  const lerpHex = (a: string, c: string, t: number) => "#" + _ca.set(a).lerp(_cb.set(c), t).getHexString();
  function applyEyes(): void {
    const e = baseEyes;
    if (!ACT) return resident.setEyes(e);
    resident.setEyes({
      ...e,
      color: lerpHex(e.color, ACT.color, eyeMix),
      core: lerpHex(e.core, ACT.core, eyeMix),
      intensity: e.intensity * (1 + eyeMix * 0.4),
      light: { ...e.light, color: lerpHex(e.light.color, ACT.light, eyeMix), intensity: e.light.intensity + eyeMix * 0.08 },
    });
  }

  // ---------- gaze: mostly the instrument; now and then the moon, or you ----------
  const gaze = { target: focus.clone(), until: 6, what: "instrument" as "instrument" | "moon" | "you" };
  let attending = false;
  const moonPoint = WIN.clone().addScaledVector(MOON_DIR, 30);
  function pickGaze(dt: number, camera: THREE.Camera): void {
    if (attending) {
      gaze.target.copy(camera.position);
      return;
    }
    if (acting) {
      gaze.what = "instrument";
      gaze.target.copy(focus);
      return;
    }
    if ((gaze.until -= dt) > 0) {
      if (gaze.what === "you") gaze.target.copy(camera.position);
      return;
    }
    if (gaze.what !== "instrument") {
      gaze.what = "instrument";
      gaze.until = range(Math.random, 6, 12);
    } else if (Math.random() < 0.4) {
      gaze.what = "moon";
      gaze.until = range(Math.random, 2, 3.5);
    } else {
      gaze.what = "you";
      gaze.until = range(Math.random, 1.8, 3);
    }
    gaze.target.copy(gaze.what === "instrument" ? focus : gaze.what === "moon" ? moonPoint : camera.position);
  }

  ctx.invalidateShadows();

  return {
    name: L.name,
    layout: L,
    warnings,
    scene,
    home,
    post: {
      exposure: L.post.exposure,
      bloom: L.post.bloom,
      grade: L.post.grade,
      air: { outline: aperture.outline, lightDir: beamDir, wallZ: aperture.wallZ, frame: wall.matrix, noise, glows, beamColor: B.color, beam: B.strength, g: B.g },
    },
    anchors,
    resident,
    instrument,
    focus,
    shots,
    get acting() {
      return acting;
    },
    act(on, instant = false) {
      acting = on;
      if (instrument) instrument.glow = on ? 1 : idle;
      if (instant) {
        eyeMix = on ? 1 : 0;
        applyEyes();
      }
    },
    setLook(next) {
      resident.setStone(next.stone);
      baseEyes = next.eyes;
      applyEyes();
    },
    attend(on) {
      attending = on;
      if (!on) {
        gaze.what = "instrument";
        gaze.until = 8;
        gaze.target.copy(focus);
      }
    },
    update({ dt, time, camera }) {
      pickGaze(dt, camera);
      resident.lookAt(gaze.target);
      eyeMix += ((acting ? 1 : 0) - eyeMix) * (1 - Math.exp(-dt * 1.5));
      if (Math.abs(eyeMix - (acting ? 1 : 0)) > 1e-3) applyEyes();

      const fire = waverEmitters(emitters, { dt, time, camera });
      M.ember.emissiveIntensity = 1.4 + fire * 0.6;
      instrument?.update(dt, { fire });
      if (instrument && instrumentGlow) instrumentGlow.color.setRGB(...instrumentGlow.base).multiplyScalar(0.3 + instrument.level * 0.8);

      outside.update(dt);
      resident.update(dt);
      dust.update(dt);
      for (const o of objects) o.update?.(dt);
    },
    dispose() {
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        for (const m of mesh.material ? [mesh.material].flat() : []) {
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
          m.dispose();
        }
        (o as THREE.DirectionalLight).shadow?.map?.dispose();
      });
      M.dispose();
      instrument?.dispose?.();
      for (const o of objects) o.dispose();
      scene.environment = null;
    },
  };
}
