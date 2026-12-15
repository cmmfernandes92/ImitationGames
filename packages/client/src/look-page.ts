/**
 * Look development: one place of a module on its own, with stand-in seats, no feed and no Director
 * (the `?timeline` preview strip lives on `main.ts`, where a Director and received events run).
 *
 *   ?module=<id>         which module (default: the first one there is)
 *   ?place=<id>          which of its places (default: its opening, else its first)
 *   ?seats=8             how many stand-in seats
 *   ?present=1,3         which of them are there, by number (default: all)
 *   ?shot=home | <name> | seat:3
 *   ?dpr=1               cap the pixel ratio
 *   ?looks=pearl,jade    the Looks the stand-in seats take, in seat order (default: Looks by seat, as in a match);
 *                        without ?seats, one seat for each
 *   ?names=Opus,Sonnet   what the stand-in seats are called, in seat order (default: Seat 1, Seat 2…)
 *   ?titles              each stand-in seat's nameplate takes one of the module's titles, in turn
 *   ?prepare            build and compile every place of the module first (as an episode does): `__look.ready` turns
 *                        true when they are, and everything they made for the asset store has been kept
 *   ?baked=0 | check     the asset store off, or checked against its recipes (assets/page.ts)
 *   ?eyes=basalt:c0a0ff:faf5ff:c4a8ff:4:0.3
 *                        try other eyes on one Look, on this page only: its id, then the eye colour, the core and the
 *                        eye light's colour (hex, no #), the intensity and the bleed; leave any of them empty to keep it
 *
 * And one place that belongs to no module: ?place=orbs, a dark studio with every seat's orb on a plinth,
 * for working on stones and eyes. Its shots: home (the lineup) and seat:N (that orb, close up).
 *   ?orbit=30            the camera stands this many degrees round the orb it is looking at
 *   ?still               the orbs hold still: no float, no blink (two stills can then be compared)
 *   ?hq                  per-pixel bump on the stones
 *
 * In the console, `__look` plays the rest: __look.shot("seat:2"), __look.play({ type: "wake", on: true }),
 * __look.show("<place>").
 */
import type { ContestantId, Seat, SeatId } from "@ig/core/domain";
import * as THREE from "three";
import { storeOptions } from "./assets/page.ts";
import { assets } from "./assets/store.ts";
import { castSeats } from "./cast/cast.ts";
import { LOOKS, type LookId } from "./cast/looks.ts";
import type { Effect, Shot } from "./director/beat.ts";
import { MODULE_IDS, presentationFor } from "./modules/registry.ts";
import { createOverlay } from "./overlay/overlay.ts";
import { FLOAT, makeOrb } from "./stage/kit/orb.ts";
import { makePlinth } from "./stage/kit/plinth.ts";
import type { CastSeat, Framing, PlaceFactory } from "./stage/place.ts";
import { createStage } from "./stage/stage.ts";

/** The place of no module: the studio. */
const ORBS = "orbs";

const params = new URLSearchParams(location.search);
const moduleId = params.get("module") ?? MODULE_IDS[0] ?? "";
const presentation = presentationFor(moduleId);
if (!presentation) throw new Error(`no module called "${moduleId}"`);
const places: Readonly<Record<string, PlaceFactory>> = { ...presentation.places, [ORBS]: orbStudio };
const placeIds = Object.keys(places);
const placeId = params.get("place") ?? presentation.opening ?? placeIds[0] ?? "";

const lookIds = (params.get("looks")?.split(",") ?? []).filter((id): id is LookId => id in LOOKS);
const names = params.get("names")?.split(",") ?? [];
const count = Math.max(1, Number(params.get("seats")) || lookIds.length || names.length || 8);
const seats: Seat[] = Array.from({ length: count }, (_, i) => ({
  seatId: `seat-${i + 1}` as SeatId,
  contestantId: `stand-in-${i + 1}` as ContestantId,
  displayName: names[i] || `Seat ${i + 1}`,
  agentKind: "scripted",
}));
const seatId = (n: number): SeatId => (seats[Math.min(Math.max(n, 1), count) - 1] as Seat).seatId;
const present = (params.get("present")?.split(",").map(Number).filter(Boolean) ?? seats.map((_, i) => i + 1)).map(seatId);

// the store first: places ask it for their textures while they are built
await assets.load(moduleId, storeOptions(params));

const pixelRatio = Number(params.get("dpr")) || undefined;
const stage = createStage(document.getElementById("stage") as HTMLElement, pixelRatio ? { pixelRatio } : {});
const overlay = createOverlay(document.getElementById("overlay") as HTMLElement);
overlay.veil(false);
const cast: CastSeat[] = (lookIds.length ? seats.map((seat, i) => ({ seat, look: LOOKS[lookIds[i % lookIds.length] as LookId] })) : castSeats(seats)).map(withTrialEyes);

/** The seat as cast, or with the eyes ?eyes asks to try on its Look. */
function withTrialEyes(seated: CastSeat): CastSeat {
  const [id, color, core, light, intensity, bleed] = params.get("eyes")?.split(":") ?? [];
  if (!id || !(id in LOOKS) || seated.look !== LOOKS[id as LookId]) return seated;
  const now = seated.look.eyes;
  const eyes = {
    ...now,
    ...(color && { color: `#${color}` }),
    ...(core && { core: `#${core}` }),
    ...(intensity && { intensity: Number(intensity) }),
    ...(bleed && { bleed: Number(bleed) }),
    light: { ...now.light, ...(light && { color: `#${light}` }) },
  };
  return { seat: seated.seat, look: { ...seated.look, eyes } };
}
stage.cast(places, cast);

const toShot = (text: string): Shot => (text.startsWith("seat:") ? { seat: seatId(Number(text.slice(5))) } : { name: text });
const look = {
  stage,
  /** True once `?prepare` has built every place and the store has kept what they made. */
  ready: false,
  seats,
  places: placeIds,
  show(id: string, who: readonly SeatId[] = present): void {
    stage.show(id);
    stage.play({ type: "present", seats: who });
    const titles = params.has("titles") ? (presentation.titles ?? []) : [];
    if (titles.length) seats.forEach((seat, i) => stage.play({ type: "title", seat: seat.seatId, title: titles[i % titles.length] ?? null }));
    overlay.status(`${moduleId} · ${id}`);
  },
  shot: (text: string): number => stage.frame(toShot(text)),
  play: (effect: Effect): number => stage.play(effect),
  seat: seatId,
};
if (params.has("prepare")) {
  await stage.prepare();
  await assets.settled();
  assets.release();
}
look.show(placeId);
const shot = params.get("shot");
if (shot) look.shot(shot);
look.ready = true;
console.info("asset store", assets.report());
Object.assign(window, { __look: look, __assets: assets });

/**
 * The studio: every seat's orb on its own plinth in the dark, in tiered rows, under one warm key light.
 * It carries the camera itself, so a shot is the same picture every time it is asked for.
 */
function orbStudio(ctx: Parameters<PlaceFactory>[0], seated: readonly CastSeat[]): ReturnType<PlaceFactory> {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const still = params.has("still"), orbit = THREE.MathUtils.degToRad(Number(params.get("orbit")) || 0);
  const scene = new THREE.Scene();
  scene.name = "orb-studio";
  scene.background = new THREE.Color(0x0b0a09);
  scene.fog = new THREE.Fog(0x0b0a09, 12, 40);

  // reflections: a black room, one big warm softbox behind the key light (one highlight on a glossy stone, not two), a faint card
  {
    const room = new THREE.Scene();
    room.background = new THREE.Color(0x020202);
    const card = (w: number, h: number, color: THREE.Color, at: THREE.Vector3) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
      m.position.copy(at);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    card(5, 4, new THREE.Color(0xffe8d0).multiplyScalar(2.2), V(4.8, 4.1, 1.45));
    card(3, 3, new THREE.Color(0x8a7c70).multiplyScalar(0.5), V(-5, 1, 4));
    card(8, 1.5, new THREE.Color(0x2a2420), V(0, -3, 0));
    scene.environment = ctx.bakeEnvironment(room, { sigma: 0.04 });
    scene.environmentIntensity = 0.5;
    room.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
  const key = new THREE.DirectionalLight(0xffeedd, 2.0);
  key.position.set(4.0, 3.4, 1.2);
  const fill = new THREE.DirectionalLight(0xc8c0b8, 0.3);
  fill.position.set(-4, 1, 3);
  const rim = new THREE.DirectionalLight(0xfff0e0, 1.6);
  rim.position.set(2.5, 4.5, -6);
  scene.add(key, fill, rim, new THREE.HemisphereLight(0x2a2c34, 0x140f0b, 0.12));

  // a plain floor: stone here would cost more than every orb on it
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.96 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // rows of up to seven, as even as they come
  const RADIUS = 0.6, rows = Math.ceil(seated.length / 7), PER_ROW = Math.ceil(seated.length / rows);
  const float = still ? { ...FLOAT, bob: 0, drift: 0, jitter: 0, wobble: 0, gazeTurn: 60, blinkEvery: [1e9, 1e9] as const } : FLOAT;
  const figures = seated.map(({ seat, look }, i) => {
    const row = Math.floor(i / PER_ROW), inRow = Math.min(PER_ROW, seated.length - row * PER_ROW), col = i % PER_ROW;
    const x = (col - (inRow - 1) / 2) * 1.8 + (row % 2) * 0.9; // a back row stands in the gaps of the one before it,
    const plinth = makePlinth({ seed: 30 + i, radius: 0.85, height: 0.45 + row * 1.0 }); // and taller, so nobody hides
    plinth.position.set(x, 0, -Math.abs(x) * 0.25 - row * 2.6);
    const orb = makeOrb({ stone: look.stone, eyes: look.eyes, radius: RADIUS, seed: i + 2, float, light: false, hq: params.has("hq") });
    orb.group.position.set(x, plinth.userData.top as number, plinth.position.z);
    scene.add(plinth, orb.group);
    const centre = orb.group.position.clone().add(V(0, RADIUS + float.height, 0));
    // where the camera stands for this orb's close-up when nothing swings it round: the orb faces that spot
    const front = centre.clone().add(V(-0.4, 0.12, 3.0));
    return { seat: seat.seatId, orb, centre, front };
  });

  const home = { position: V(0.45, 2.7, 12.4 + rows * 0.6), target: V(0.45, 1.25 + rows * 0.15, -1.6), fov: 30 };
  let view: Framing = home;
  let subject: (typeof figures)[number] | undefined;
  const swung = (framing: Framing): Framing => {
    if (!orbit) return framing;
    const position = framing.position.clone().sub(framing.target).applyAxisAngle(V(0, 1, 0), orbit).add(framing.target);
    return { position, target: framing.target };
  };

  return {
    scene,
    home,
    post: { exposure: 1.0, bloom: { strength: 0.3, radius: 0.35, threshold: 0.95 } },
    camera: {
      subjectRadius: 0.65,
      focusIn: 0.9,
      focusOut: 0.45,
      arrived: 0.9,
      movingFocusAfter: 0.25,
      jolt: { strength: 0.07, falloff: 30 },
      glide: 1.0,
      sway: { angle: 0, seconds: 26 },
      namedFocus: { subject: 0.6, reach: 0.24, outer: 0.42, easeIn: 0.9, easeOut: 0.5 },
    },
    frame(shot) {
      subject = "seat" in shot ? figures.find((f) => f.seat === shot.seat) : undefined;
      if ("seat" in shot && !subject) return undefined;
      view = swung(subject ? { position: subject.front, target: subject.centre } : home);
      return view;
    },
    direct: () => ({ ...view, fov: home.fov }),
    play: () => 0,
    set() {},
    update({ dt }) {
      for (const f of figures) {
        // each orb faces where its own close-up is taken from; in the lineup they all face the camera
        f.orb.lookAt(subject ? f.front : home.position);
        f.orb.update(dt);
      }
    },
    dispose() {
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as THREE.Material[]) m.dispose();
      });
      scene.environment = null;
    },
  };
}
