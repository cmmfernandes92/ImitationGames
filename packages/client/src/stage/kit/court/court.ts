import * as THREE from "three";
import type { Look } from "../../../cast/looks.ts";
import type { Framing, PlaceContext, PlacePost } from "../../place.ts";
import { Builder, type Triple } from "../builder.ts";
import { lightEmitters, makeCollector, waverEmitters } from "../emitters.ts";
import type { Prop } from "../facets.ts";
import { makeMaterials } from "../materials.ts";
import type { Orb } from "../orb.ts";
import { buildOutside } from "../outside.ts";
import { seatResident } from "../resident.ts";
import { range } from "../rng.ts";
import type { PropMaker } from "../prop.ts";
import { checkCourt, resolveCourt, standFrame, type CourtLayout, type CourtSource } from "./layout.ts";
import { PIECES } from "./pieces.ts";

/* ------------------------------------------------------------------ *
 * A court at night: an open-air place built from a layout (layout.ts).
 *
 * Paving under the moon, and on it the pieces the layout names: a
 * dais, slabs of stone standing behind it, fires, and whoever the court
 * belongs to floating over its stand. One layout is one such place;
 * another is other pieces in other places.
 *
 * It owns its THREE.Scene and nothing else: anything that needs the
 * renderer goes through `ctx`. It knows no game: the props a layout
 * names are made by the makers it is handed.
 * ------------------------------------------------------------------ */

export interface Court {
  readonly name: string;
  readonly layout: CourtLayout;
  /** What the layout gets wrong without being unbuildable. */
  readonly warnings: readonly string[];
  readonly scene: THREE.Scene;
  readonly home: Framing & { readonly fov: number };
  readonly post: PlacePost;
  /** Every piece's and prop's named points, in world space. */
  readonly anchors: Readonly<Record<string, Readonly<Record<string, THREE.Vector3>>>>;
  readonly resident: Orb;
  /** The emblem's middle, else about where the resident floats. */
  readonly focus: THREE.Vector3;
  /** resident, moon and, when the layout names an emblem, emblem. */
  readonly shots: Readonly<Record<string, () => Framing>>;
  /** Someone else takes the court: their stone and eyes. */
  setLook(look: Look): void;
  /** The resident turns to the camera and stays with it (true), or goes back to looking about. */
  attend(on: boolean): void;
  update(frame: { readonly dt: number; readonly time: number; readonly camera: THREE.Camera }): void;
  dispose(): void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const P = ([x, y, z]: Triple) => new THREE.Vector3(x, y, z);
const T = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
const turnY = (degrees: number | undefined) => new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(degrees ?? 0));

export function createCourt(ctx: PlaceContext, source: CourtSource, { look, props = {} }: { readonly look: Look; readonly props?: Readonly<Record<string, PropMaker>> }): Court {
  const L = resolveCourt(source);
  const warnings = checkCourt(L, props);

  const scene = new THREE.Scene();
  scene.name = `court-${L.name}`;
  scene.fog = new THREE.FogExp2(0x000000, 0); // switches the fog path on; the height fog patches only the outside

  // ---------- the paving and the pieces on it, one mesh per material ----------
  const M = makeMaterials(L.materials);
  const b = new Builder(L.seed);
  const { anchors, surfaces, emitters, takeIn } = makeCollector();
  const objects: Prop[] = [], lamps: THREE.PointLight[] = [];

  b.scope(`${L.seed}:court`, null, () => {
    const paving = new THREE.CircleGeometry(L.court.radius, 48);
    paving.rotateX(-Math.PI / 2);
    b.add(M.floor, paving, { tone: [0.9, 0.9, 0.9] });
  });

  for (const f of L.pieces) {
    const kind = PIECES[f.type];
    if (!kind) continue;
    const frame = standFrame(f, surfaces);
    const built = b.scope(`${L.seed}:${f.id}`, frame, () => kind.build(b, M, f as Record<string, unknown>));
    takeIn(f, frame, built);
    const top = surfaces[f.id];
    if (top && built.levels) top.levels = built.levels;
    // props are made on their own: hung on the piece's face, or stood on its top
    for (const p of f.props) {
      const make = props[p.type];
      if (!make) continue;
      let at: THREE.Matrix4;
      let made: Prop;
      if (p.face) {
        if (!built.face) continue;
        made = make(p);
        // +z out of the wall, its back just clear of the stone
        const back = new THREE.Box3().setFromObject(made.group).min.z;
        at = T(p.face[0], p.face[1], built.face.z + (p.out ?? 0.01 - back));
      } else {
        if (!built.surface || !p.at) continue;
        made = make(p);
        at = T(built.surface.at[0] + p.at[0], built.surface.y, built.surface.at[1] + p.at[1]);
      }
      made.group.applyMatrix4(frame.clone().multiply(at).multiply(turnY(p.turn)));
      made.group.updateMatrixWorld(true);
      objects.push(made);
      anchors[p.id] = { centre: new THREE.Box3().setFromObject(made.group).getCenter(V(0, 0, 0)), origin: V(0, 0, 0).applyMatrix4(made.group.matrix) };
      // a prop may bring a small light of its own, placed from its origin (x across, y up, z out of the wall)
      if (p.light) {
        const lamp = new THREE.PointLight(p.light.color ?? "#ffb070", p.light.intensity ?? 4, 0, 2);
        lamp.position.copy(P(p.light.at ?? [0, -0.6, 1.2]).applyMatrix4(made.group.matrix));
        lamps.push(lamp);
      }
    }
  }
  scene.add(b.build("court"), ...objects.map((o) => o.group), ...lamps);

  // ---------- outside: moon, mountain, pines in a cold fog ----------
  const MOON_DIR = P(L.light.moon.disc).normalize(); // where the disc sits
  const LIGHT_FROM = P(L.light.moon.from).normalize(); // where the moonlight comes from: steeper, as in film
  const outside = buildOutside(L.outside, MOON_DIR, -L.court.radius);
  scene.add(outside.sky, outside.group);

  // ---------- the resident: an orb over its stand ----------
  const R = L.resident;
  const seated = seatResident(R, look);
  seated.group.applyMatrix4(standFrame(R, surfaces));
  scene.add(seated.group);
  const resident = seated.orb;
  const seatAt = V(0, 0, 0).applyMatrix4(seated.group.matrix);
  const residentPos = () => resident.body.getWorldPosition(V(0, 0, 0));
  const restAt = seatAt.clone().add(V(0, R.plinth.height + R.orb.radius + 0.15, 0)); // about where it floats

  // ---------- environment: what glossy things reflect (a night sky, the moon, the fires) ----------
  {
    const E = L.light.env;
    const env = new THREE.Scene();
    const made: (THREE.BufferGeometry | THREE.Material)[] = [];
    const add = (geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, side: THREE.Side): THREE.Mesh => {
      const material = new THREE.MeshBasicMaterial({ color, side });
      made.push(geometry, material);
      const mesh = new THREE.Mesh(geometry, material);
      env.add(mesh);
      return mesh;
    };
    add(new THREE.SphereGeometry(40, 16, 8), E.sky, THREE.BackSide);
    const pane = (width: number, height: number, color: Triple, at: THREE.Vector3) => {
      const m = add(new THREE.PlaneGeometry(width, height), new THREE.Color(...color), THREE.DoubleSide);
      m.position.copy(at);
      m.lookAt(0, 0, 0);
    };
    pane(6, 6, E.moon, MOON_DIR.clone().multiplyScalar(30));
    for (const e of emitters) if (e.kind === "fire") pane(0.5, 0.8, E.fire, e.pos.clone().sub(restAt));
    scene.environment = ctx.bakeEnvironment(env, { sigma: 0.02, near: 0.1, far: 60 });
    scene.environmentIntensity = E.intensity;
    for (const thing of made) thing.dispose();
  }

  // ---------- lights ----------
  const HL = L.light.hemi;
  scene.add(new THREE.HemisphereLight(HL.sky, HL.ground, HL.intensity));
  const moonLight = new THREE.DirectionalLight(L.light.moon.color, L.light.moon.intensity);
  moonLight.target.position.copy(seatAt);
  moonLight.position.copy(seatAt).addScaledVector(LIGHT_FROM, 30);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  const reach = L.court.radius;
  Object.assign(moonLight.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 5, far: 60 });
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.03;
  moonLight.shadow.radius = 3;
  scene.add(moonLight, moonLight.target);

  const rimLight = new THREE.PointLight(L.light.rim.color, L.light.rim.intensity, 0, 2);
  rimLight.position.copy(restAt).add(P(L.light.rim.at));
  scene.add(rimLight);

  const glows = lightEmitters(scene, emitters, L.light);
  if (emitters.length + lamps.length > 6) warnings.push(`${emitters.length + lamps.length} lights: every point light costs every lit pixel; six is plenty`);

  // ---------- what the court is about: the emblem, if the layout names one ----------
  const emblem = L.emblem ? (anchors[L.emblem]?.centre ?? null) : null;
  const focus = (emblem ?? restAt).clone();

  // ---------- camera: home is out front, the whole court in view ----------
  const home = { position: P(L.camera.home.position), target: P(L.camera.home.target), fov: L.camera.fov };

  /** A shot the layout may set outright (`camera.shots.<name>`), else worked out. */
  const shot = (name: string, time: number, work: () => { position: THREE.Vector3; target: THREE.Vector3 }) => (): Framing => {
    const own = L.camera.shots[name];
    return own ? { position: P(own.position), target: P(own.target), time } : { ...work(), time };
  };
  const shots: Record<string, () => Framing> = {
    /** Face to face: from the audience's side, a little aside and level with it. */
    resident: shot("resident", 1.0, () => {
      const p = residentPos();
      return { position: p.clone().add(V(0.55, 0.1, 2.3)), target: p.clone().add(V(0, 0.04, 0)) };
    }),
    /** The moon: from the audience's side, turned to where it hangs. */
    moon: shot("moon", 1.2, () => {
      const position = home.position.clone().lerp(seatAt, 0.35).setY(1.25);
      return { position, target: position.clone().addScaledVector(MOON_DIR, 12).add(V(-0.8, -0.9, 0)) };
    }),
  };
  /** The emblem: from low in front of it, over the resident's head. */
  if (emblem) shots.emblem = shot("emblem", 1.1, () => ({ position: V(seatAt.x + 0.9, emblem.y - 1.0, emblem.z + 3.9), target: emblem.clone().add(V(0, -0.05, 0)) }));

  // ---------- gaze: mostly you, out front; now and then the moon ----------
  const gaze = { target: home.position.clone(), until: 5, what: "you" as "you" | "moon" };
  const moonPoint = restAt.clone().addScaledVector(MOON_DIR, 30);
  function pickGaze(dt: number, camera: THREE.Camera): void {
    if (gaze.what === "you") gaze.target.copy(camera.position);
    if ((gaze.until -= dt) > 0) return;
    if (gaze.what === "you" && Math.random() < 0.5) {
      gaze.what = "moon";
      gaze.until = range(Math.random, 2, 3.5);
      gaze.target.copy(moonPoint);
    } else {
      gaze.what = "you";
      gaze.until = range(Math.random, 6, 12);
    }
  }

  ctx.invalidateShadows();

  return {
    name: L.name,
    layout: L,
    warnings,
    scene,
    home,
    // there is no moonbeam out of doors: the air holds only the fires' glow
    post: { exposure: L.post.exposure, bloom: L.post.bloom, grade: L.post.grade, air: { noise: outside.fog.uniforms.uFogNoise.value, glows } },
    anchors,
    resident,
    focus,
    shots,
    setLook(next) {
      resident.setStone(next.stone);
      resident.setEyes(next.eyes);
    },
    attend(on) {
      gaze.what = "you";
      gaze.until = on ? Infinity : range(Math.random, 6, 12);
    },
    update({ dt, time, camera }) {
      pickGaze(dt, camera);
      resident.lookAt(gaze.target);
      const fire = waverEmitters(emitters, { dt, time, camera });
      M.ember.emissiveIntensity = 1.4 + fire * 0.6;
      outside.update(dt);
      resident.update(dt);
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
      for (const o of objects) o.dispose();
      scene.environment = null;
    },
  };
}
