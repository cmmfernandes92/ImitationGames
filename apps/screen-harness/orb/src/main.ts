/**
 * The stream overlay: one contestant's orb, alone on a transparent page, for an OBS Browser Source laid
 * over the game. It listens to the harness's feed (src/stream.ts) and turns its whole body to face where
 * the model is about to act. When the feed sends a spoken line, the page plays the clip and the orb speaks
 * it: it faces the viewer and its eyes' light moves with the voice. No words are ever shown.
 *
 *   ?x=0.09&y=0.84       where the orb's centre sits, as fractions of the frame from the top-left
 *   ?size=0.16           the orb's diameter, as a fraction of the frame's height
 *   ?look=orange         which Look (default: the one Opus chose, from the client's cast record)
 *   ?feed=<url>          the Server-Sent Events feed (default: /events on this origin; `none`: no feed at all)
 *   ?demo=1              no feed: the page plays the cycle itself (deciding, a spoken line, a look, rest, sometimes paused)
 *   ?demoaudio=1         with the demo: its spoken lines can be heard (a made-up tone; silent without this)
 *   ?dpr=1               pixel ratio of the canvas (default 1, whatever the screen)
 *   ?fps=30              frame cap (0: every display frame); a dormant orb is drawn at 15 whatever this says
 *   ?shadow=0            no soft shadow under the orb
 *   ?bleed=1             how far the eyes' light seeps into the stone round them (there is no bloom here)
 *   ?bg=checker | dark | <url>
 *                        testing only: something busy behind the page, to check the transparency
 *   ?gpu=high | default  which GPU to ask for on a two-GPU machine (default: low-power, the integrated one)
 *   ?stats=1             testing only: times each frame through to the GPU (reads one pixel back)
 *
 * The canvas is only as big as the orb needs (about 1.6 diameters square) and never moves: the page
 * covers the frame, the GPU draws a small square of it. In the console, `__orb.event({...})` plays a
 * feed event by hand and `__orb.stats` holds the frame times.
 *
 * A plain browser tab plays no sound before the first click on the page (OBS's Browser Source has no
 * such rule): until then the orb mimes each line, silently, for as long as the feed says it lasts.
 */
import * as THREE from "three";
import { CAST } from "@client/cast/cast.ts";
import { LOOKS, type LookId } from "@client/cast/looks.ts";
import { FLOAT, makeOrb, type EyeSpec, type FloatSpec } from "@client/stage/kit/orb.ts";
import { makeCaptions, type Caption } from "./captions.ts";
import { makeVoice } from "./voice.ts";

/** The feed's events: the same shapes as OverlayEvent in the harness's src/stream.ts. */
type Mode = "starting" | "looking" | "deciding" | "acting" | "paused" | "stopped";
type FeedEvent =
  | { type: "state"; state: Mode }
  | { type: "look"; x: number; y: number }
  | { type: "rest" }
  /** A spoken line: the clip's address (beside the feed), its words, its length in seconds and its timed captions. */
  | { type: "say"; url?: string; text?: string; seconds?: number; captions?: Caption[] };
/** A point on the frame, as fractions from the top-left. */
interface FramePoint { readonly x: number; readonly y: number }

const params = new URLSearchParams(location.search);
const number = (name: string, fallback: number): number => {
  const value = params.get(name);
  return value !== null && value !== "" && Number.isFinite(Number(value)) ? Number(value) : fallback;
};

// Top left by default: the game keeps that corner dark, and its portrait is bottom left.
const AT: FramePoint = { x: number("x", 0.08), y: number("y", 0.15) };
const SIZE = THREE.MathUtils.clamp(number("size", 0.16), 0.02, 1);
const DPR = THREE.MathUtils.clamp(number("dpr", 1), 0.5, 2);
const FPS = Math.max(0, number("fps", 30));
const SHADOW = params.get("shadow") !== "0";
const STATS = params.get("stats") === "1";
const GPU: WebGLPowerPreference = params.get("gpu") === "high" ? "high-performance" : params.get("gpu") === "default" ? "default" : "low-power";
const opus = (CAST as Readonly<Record<string, LookId | undefined>>).opus ?? "orange";
const lookId = params.get("look") ?? opus;
const look = LOOKS[(lookId in LOOKS ? lookId : opus) as LookId];

/** The orb's radius in the scene (metres), as in the client's places. */
const RADIUS = 0.6;
/** The canvas is a square this many orb diameters across: room for the float, the sink and the shadow. */
const MARGIN = 1.6;
/** The camera stands this far above the orb's level (radians): just enough to see the shadow under it. */
const ELEVATION = THREE.MathUtils.degToRad(12);
const FOV = 16;

/** The furthest the face turns from the viewer (radians): sideways, and up or down. Past this the eyes leave the picture. */
const MAX_YAW = THREE.MathUtils.degToRad(36);
const MAX_PITCH = THREE.MathUtils.degToRad(34);
/** A point this far away on the frame (in frame heights) gets about two thirds of the full turn. */
const REACH = 0.42;
/** How quickly the gaze settles (1/s; a critically damped spring): the turn to a point, the way back, the idle. */
const TURN = { look: 17, back: 5.5, speak: 7, idle: 3, sleep: 2.2 } as const;
/** After the move, the orb keeps looking at the spot this long (s) before it eases back to the viewer. */
const LINGER = 0.7;
/** While deciding, the face leans this share of the way toward the middle of the frame, and wanders this much (radians). */
const CONSIDER = 0.28;
const WANDER = { yaw: 0.17, pitch: 0.09, rate: 0.16 } as const;
/** Dormant: eyes lowered this far (radians), the picture this much darker. */
const LOWERED = 0.4;
const DIMMED = 0.5;
const BLEED = number("bleed", 1);
/** Once dormant, the orb is drawn this often (frames a second), whatever ?fps says. */
const DORMANT_FPS = 15;
/**
 * Speaking, as shares of the voice's loudness (0..1) unless said otherwise. The eyes carry it: there is no mouth.
 *   lit      the eyes' light while a line plays, even between its words (a share more than at rest)
 *   glow     how much more the eyes shine at the loudest
 *   bleed    how much more of that light seeps into the stone round them, and `reach` how much further
 *   through  light let through the whole stone at the loudest (the look's own `glow` is added to it)
 *   widen    how much the slits open
 *   lift     how far the orb rises with a phrase (metres; the orb is 1.2 across), and `nod` how far the face lifts (radians)
 */
const SPEAK = { lit: 0.15, glow: 1.0, bleed: 3.5, reach: 2.0, through: 0.03, widen: 0.55, lift: 0.022, nod: 0.035 } as const;

// ---- the page ---------------------------------------------------------------------------------

const background = params.get("bg");
if (background === "checker" || background === "dark") {
  const [one, other] = background === "dark" ? ["#16130f", "#3b2f4a"] : ["#d9d9d9", "#3a6ea5"];
  document.body.style.background = `repeating-conic-gradient(${one} 0% 25%, ${other} 0% 50%) 0 0 / 48px 48px`;
} else if (background) {
  document.body.style.background = `center / cover no-repeat url("${encodeURI(background)}")`;
}

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
// low-power: never the reason the discrete GPU wakes, and it has the game to draw
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: GPU });
renderer.setPixelRatio(DPR);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene(); // no background, no floor: whatever isn't the orb stays clear
{
  // reflections, as in the client's orb studio: a black room, one warm softbox behind the key, a faint card
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x020202);
  const card = (w: number, h: number, color: THREE.Color, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  card(5, 4, new THREE.Color(0xffe8d0).multiplyScalar(2.2), 4.2, 4.1, 3.2);
  card(3, 3, new THREE.Color(0x8a7c70).multiplyScalar(0.6), -5, 1, 4);
  card(8, 1.5, new THREE.Color(0x2a2420), 0, -3, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  room.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  });
}
// the key comes from the upper right: the orb sits in a corner, and the game is the bright thing beside it
const key = new THREE.DirectionalLight(0xffeedd, 2.1);
key.position.set(3.6, 3.6, 3.0);
const fill = new THREE.DirectionalLight(0xc8c0b8, 0.45);
fill.position.set(-4, 1, 3);
const rim = new THREE.DirectionalLight(0xfff0e0, 1.5);
rim.position.set(-2.5, 4.5, -6);
scene.add(key, fill, rim, new THREE.HemisphereLight(0x2a2c34, 0x140f0b, 0.2));

// The orb reads its float every frame, so this one object is the dial for how it hovers.
const float: { -readonly [K in keyof FloatSpec]: FloatSpec[K] } = { ...FLOAT, gazeTurn: 18 };
const orb = makeOrb({ stone: look.stone, eyes: look.eyes, radius: RADIUS, float, shadow: SHADOW, light: false, seed: 3 });
scene.add(orb.group);

/** Where the orb hovers at rest: the middle of the picture. */
const CENTRE = new THREE.Vector3(0, RADIUS + FLOAT.height, 0);
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 40);
{
  const distance = (MARGIN * RADIUS) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  camera.position.set(0, Math.sin(ELEVATION), Math.cos(ELEVATION)).multiplyScalar(distance).add(CENTRE);
  camera.lookAt(CENTRE);
  camera.updateMatrixWorld();
}
/** The viewer's direction from the orb, and the frame's right and up as the viewer sees them. */
const TO_VIEWER = camera.position.clone().sub(CENTRE).normalize();
const FRAME_RIGHT = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
const FRAME_UP = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);

/** The frame is the window: OBS makes the Browser Source the size of the game's picture. */
let aspect = 16 / 9;
function layout(): void {
  const width = window.innerWidth, height = window.innerHeight;
  aspect = width / height;
  const side = Math.max(16, Math.round(SIZE * height * MARGIN));
  renderer.setSize(side, side);
  canvas.style.left = `${Math.round(AT.x * width - side / 2)}px`;
  canvas.style.top = `${Math.round(AT.y * height - side / 2)}px`;
  captions.place({ x: AT.x * width, y: AT.y * height, radius: (SIZE * height) / 2 }, { width, height });
}
window.addEventListener("resize", layout);

// ---- what the orb is doing --------------------------------------------------------------------

let mode: Mode = "starting";
/** The point on the frame the orb is turned to, while it is. */
let glance: FramePoint | null = null;
/** Seconds left looking at that point after the move. */
let linger = 0;
let resting = false;

/** Clips are served beside the feed: on the harness, whichever origin this page itself came from. */
const FEED = params.get("feed") ?? "events";
const FEED_BASE = new URL(FEED === "none" ? "." : FEED, location.href);
const DEMO_AUDIO = params.get("demoaudio") === "1";
const voice = makeVoice();
/** Film captions beside the orb (?captions=0 turns them off). */
const captions = makeCaptions(params.get("captions") !== "0");
layout();

function play(event: FeedEvent): void {
  if (event.type === "look") {
    if (!Number.isFinite(event.x) || !Number.isFinite(event.y)) return;
    glance = { x: THREE.MathUtils.clamp(event.x, 0, 1), y: THREE.MathUtils.clamp(event.y, 0, 1) };
    resting = false;
  } else if (event.type === "rest") {
    if (glance) { resting = true; linger = LINGER; }
  } else if (event.type === "state") {
    const wasAsleep = asleep();
    mode = event.state;
    if (asleep()) glance = null;
    else if (wasAsleep) orb.blink(); // waking
  } else if (event.type === "say") {
    // one line at a time: a new one cuts the old one off
    const url = typeof event.url === "string" && event.url !== "" ? new URL(event.url, FEED_BASE).href : undefined;
    voice.say({ url, seconds: event.seconds, tone: DEMO_AUDIO });
    const timed = Array.isArray(event.captions) ? event.captions.filter((c) => typeof c?.text === "string" && Number.isFinite(c?.start)) : [];
    captions.set(timed.length ? timed : typeof event.text === "string" && event.text ? [{ text: event.text, start: 0 }] : []);
  }
}
const asleep = (): boolean => mode === "paused" || mode === "stopped";
/** Dormant, unless it has a line to finish: the orb stays awake to the end of what it is saying. */
const dormant = (): boolean => asleep() && !voice.speaking;

/**
 * How far the face turns from the viewer to look at a point on the frame, as (right, up) in radians.
 * The frame is flat behind the orb and the viewer is in front of it, so the direction is the point's
 * direction on the frame, and the angle grows with its distance but stops while the eyes still show.
 */
function turnTo(point: FramePoint, out: THREE.Vector2): THREE.Vector2 {
  const dx = (point.x - AT.x) * aspect, dy = AT.y - point.y; // in frame heights, up positive
  const distance = Math.hypot(dx, dy);
  if (distance < 1e-4) return out.set(0, 0);
  const ux = dx / distance, uy = dy / distance;
  const most = 1 / Math.hypot(ux / MAX_YAW, uy / MAX_PITCH);
  const angle = most * (1 - Math.exp(-distance / REACH));
  return out.set(ux * angle, uy * angle);
}

/** Smooth noise in −1..1 (two sines out of step are enough for a gaze that wanders). */
const wander = (t: number, phase: number): number => 0.6 * Math.sin(t * 2 * Math.PI + phase) + 0.4 * Math.sin(t * 2 * Math.PI * 2.31 + phase * 1.7);

const MIDDLE: FramePoint = { x: 0.5, y: 0.45 };
const gaze = new THREE.Vector2(), gazeSpeed = new THREE.Vector2(), aim = new THREE.Vector2(), toMiddle = new THREE.Vector2();
const gazePoint = new THREE.Vector3(), across = new THREE.Vector3();
/** 0 awake … 1 dormant; 0 … 1 thinking. Both ease. */
let sleep = 0, think = 0, shut = 0;
/** 0 … 1 speaking (eases); the voice's loudness now, and the same followed slowly (the phrase, not the syllable). */
let speak = 0, loud = 0, swell = 0;
let clock = 0;
const eyes: { -readonly [K in keyof EyeSpec]: EyeSpec[K] } = { ...look.eyes };
const ease = (from: number, to: number, rate: number, dt: number): number => to + (from - to) * Math.exp(-rate * dt);

function update(dt: number): void {
  clock += dt;
  if (resting && (linger -= dt) <= 0) { resting = false; glance = null; }

  loud = voice.level(dt);
  captions.update(voice.time, voice.speaking);
  speak = ease(speak, voice.speaking ? 1 : 0, voice.speaking ? 7 : 3, dt);
  swell = ease(swell, loud, 4.5, dt);

  // where the face should be turned, and how fast it goes there
  let rate: number;
  if (glance) {
    // a move made mid-line: the orb glances at it and comes back to the viewer, still speaking
    turnTo(glance, aim);
    rate = TURN.look;
  } else if (dormant()) {
    aim.set(0.05, -LOWERED);
    rate = TURN.sleep;
  } else if (voice.speaking) {
    // it is talking to the viewers: face them, the face lifting a touch with each phrase
    aim.set(0, SPEAK.nod * swell);
    rate = TURN.speak;
  } else if (mode === "deciding" || mode === "looking") {
    // considering the game: leaning toward the middle of the frame, the gaze drifting slowly
    turnTo(MIDDLE, toMiddle).multiplyScalar(CONSIDER);
    const t = clock * WANDER.rate;
    aim.set(toMiddle.x + wander(t, 0.3) * WANDER.yaw * think, toMiddle.y + wander(t * 0.83, 2.1) * WANDER.pitch * think);
    rate = TURN.idle;
  } else {
    aim.set(0, 0);
    rate = TURN.back;
  }
  // a critically damped spring, stepped exactly: it starts gently, arrives without overshoot
  for (const axis of ["x", "y"] as const) {
    const offset = gaze[axis] - aim[axis];
    const push = (gazeSpeed[axis] + rate * offset) * dt, decay = Math.exp(-rate * dt);
    gazeSpeed[axis] = (gazeSpeed[axis] - rate * push) * decay;
    gaze[axis] = aim[axis] + (offset + push) * decay;
  }
  const angle = gaze.length();
  across.copy(FRAME_RIGHT).multiplyScalar(gaze.x).addScaledVector(FRAME_UP, gaze.y);
  if (angle > 1e-5) across.multiplyScalar(Math.sin(angle) / angle);
  gazePoint.copy(TO_VIEWER).multiplyScalar(Math.cos(angle)).add(across).multiplyScalar(30).add(CENTRE);
  orb.lookAt(gazePoint);

  // dormant: sunk a little, breathing slower and smaller, eyes narrowed and low, the whole stone dimmer
  sleep = ease(sleep, dormant() ? 1 : 0, dormant() ? 1.3 : 3.5, dt);
  shut = ease(shut, mode === "stopped" && !voice.speaking ? 1 : 0, 1.3, dt);
  think = ease(think, mode === "deciding" && !voice.speaking ? 1 : 0, 1.5, dt);
  const mix = THREE.MathUtils.lerp;
  float.height = mix(FLOAT.height, 0.035, sleep) + SPEAK.lift * swell;
  float.bob = mix(FLOAT.bob, 0.012, sleep) * (1 + 0.25 * think);
  float.drift = mix(FLOAT.drift, 0.006, sleep);
  float.jitter = mix(FLOAT.jitter, 0, sleep);
  float.wobble = mix(FLOAT.wobble, 0.012, sleep);
  renderer.toneMappingExposure = mix(1, DIMMED, sleep);
  // thinking: the eyes' light breathes, slowly and only a little
  const glow = mix(1 + 0.1 * think * Math.sin(clock * 1.9), 0.3, sleep) * mix(1, 0.25, shut);
  // speaking: the eyes are the voice. Their light, its seep into the stone and the slits' width follow the loudness
  eyes.intensity = look.eyes.intensity * glow * (1 + SPEAK.lit * speak + SPEAK.glow * loud);
  eyes.bleed = look.eyes.bleed * BLEED * mix(1, 0.3, sleep) * (1 + SPEAK.bleed * loud);
  eyes.bleedRadius = look.eyes.bleedRadius * (1 + SPEAK.reach * loud);
  eyes.glow = (look.eyes.glow ?? 0) + SPEAK.through * loud;
  eyes.length = look.eyes.length * mix(1, 0.45, sleep) * mix(1, 0.3, shut);
  eyes.width = look.eyes.width * mix(1, 0.8, sleep) * (1 + SPEAK.widen * loud);
  orb.setEyes(eyes);

  orb.update(dt);
}

// ---- the loop ---------------------------------------------------------------------------------

const stats = { frames: 0, firstMs: 0, cpuMs: 0, gpuMs: 0, intervalMs: 0, worstMs: 0 };
const pixel = new Uint8Array(4);
let last = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = now - last;
  const cap = sleep > 0.97 ? Math.min(FPS || DORMANT_FPS, DORMANT_FPS) : FPS; // dormant: it hardly moves, so half the frames do
  if (cap > 0 && elapsed < 1000 / cap - 3) return; // not yet: the cap skips display frames
  last = now;
  const started = performance.now();
  update(Math.min(elapsed / 1000, 0.1));
  renderer.render(scene, camera);
  const drawn = performance.now();
  // the first frames carry the shaders' compiling: not counted
  if (++stats.frames > 10) {
    const k = 1 / Math.min(stats.frames - 10, 40);
    stats.cpuMs += (drawn - started - stats.cpuMs) * k;
    stats.intervalMs += (elapsed - stats.intervalMs) * k;
    if (STATS) {
      // one pixel read back makes the GPU finish this frame before the clock is read
      const gl = renderer.getContext();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const through = performance.now() - started;
      stats.gpuMs += (through - stats.gpuMs) * k;
      stats.worstMs = Math.max(stats.worstMs, through);
    }
  } else if (stats.frames === 1) stats.firstMs = drawn - started;
}
requestAnimationFrame(frame);

// ---- the feed, or the demo --------------------------------------------------------------------

const pause = (seconds: number) => new Promise<void>((done) => setTimeout(done, seconds * 1000));

/** The cycle, played by the page itself: for setting up OBS and for looking at the orb without the harness. */
async function demo(): Promise<void> {
  const corners: FramePoint[] = [{ x: 0.93, y: 0.08 }, { x: 0.93, y: 0.93 }, { x: 0.06, y: 0.07 }, { x: 0.5, y: 0.5 }, { x: 0.03, y: 0.97 }];
  for (let turn = 0; ; turn++) {
    play({ type: "state", state: "looking" });
    await pause(0.8);
    play({ type: "state", state: "deciding" });
    await pause(3 + Math.random() * 3);
    // a spoken line: on even turns it is said through before the move, on odd ones the move comes mid-line
    const seconds = 2.8 + Math.random() * 2.4;
    play({ type: "say", seconds });
    await pause(turn % 2 === 0 ? seconds + 0.5 : seconds * 0.45);
    play({ type: "state", state: "acting" });
    play({ type: "look", ...(corners[turn % 7] ?? { x: Math.random(), y: Math.random() }) });
    await pause(0.45 + 0.25);
    play({ type: "rest" });
    await pause(1.6);
    if (turn % 4 === 3) {
      play({ type: "state", state: "paused" });
      await pause(6);
    }
  }
}

function listen(url: string): void {
  const source = new EventSource(url);
  source.onmessage = (message) => {
    try {
      play(JSON.parse(message.data as string) as FeedEvent);
    } catch {
      // not an event of ours
    }
  };
  // the harness is gone (it reconnects by itself, and the feed then says the state again)
  source.onerror = () => play({ type: "state", state: "stopped" });
}

if (params.get("demo") === "1") void demo();
else if (FEED !== "none") listen(FEED); // relative: /events beside the page, wherever it is served

Object.assign(window, {
  __orb: {
    event: play, stats,
    get mode() { return mode; },
    get gaze() { return gaze.toArray(); },
    /** Speaking: is a line playing, how loud it is now (0..1), and where that comes from ("clip" | "envelope" | "none"). */
    get speaking() { return voice.speaking; },
    get loud() { return loud; },
    get voice() { return voice.source; },
  },
});
