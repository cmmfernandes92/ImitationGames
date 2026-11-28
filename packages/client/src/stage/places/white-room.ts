import type { SeatId } from "@ig/core/domain";
import * as THREE from "three";
import type { Effect } from "../../director/beat.ts";
import { FLOAT, makeOrb, type Orb } from "../kit/orb.ts";
import type { CastSeat, Framing, Place, PlaceFactory } from "../place.ts";

/**
 * The white room: a stand-in for a place that hasn't been built yet. The real orbs float in an
 * empty white room, with a labelled cube for each thing the real place will have. It takes every
 * effect a real place takes, so the Director and a module's presenter can be watched end to end
 * before their places exist.
 *
 * whiteRoom({ title, props }) → a PlaceFactory. `title`: the place's name, written on the floor.
 * `props`: a labelled cube each (the first is what the place's "instrument" shot looks at, and what
 * wakes).
 */
export interface WhiteRoomOptions {
  readonly title: string;
  readonly props?: readonly string[];
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ORB_RADIUS = 0.42;
/** Light levels by day: enough to read the stones, not enough to wash the room out. */
const SKY = 0.55, KEY = 1.5;
const DAY = new THREE.Color(0xb9b9be), NIGHT = new THREE.Color(0x1c2030);

/** Text on a transparent plane, `height` metres tall. */
function label(text: string, height: number, color = "#1d1d1b"): THREE.Mesh {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const font = "600 64px ui-monospace, Menlo, monospace";
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 32;
  canvas.height = 96;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(text, 16, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry((height * canvas.width) / canvas.height, height),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.name = "label";
  return mesh;
}

interface Figure {
  readonly seat: SeatId;
  readonly orb: Orb;
  readonly name: THREE.Mesh;
  /** What marks the seat once it has left play. */
  readonly marker: THREE.Mesh;
  out: boolean;
  present: boolean;
  /** 0 in play, rising to 1 as it leaves. */
  leaving: number;
}

export function whiteRoom(options: WhiteRoomOptions): PlaceFactory {
  return (ctx, cast) => buildWhiteRoom(options, cast, ctx.bakeEnvironment.bind(ctx));
}

function buildWhiteRoom(options: WhiteRoomOptions, cast: readonly CastSeat[], bake: (scene: THREE.Scene, o?: { sigma?: number }) => THREE.Texture): Place {
  const scene = new THREE.Scene();
  scene.name = `white-room:${options.title}`;
  const background = DAY.clone();
  scene.background = background;

  const floorMaterial = new THREE.MeshStandardMaterial({ color: 0xa8a8ad, roughness: 0.95 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const sky = new THREE.HemisphereLight(0xffffff, 0x9a9aa0, SKY);
  const key = new THREE.DirectionalLight(0xffffff, KEY);
  key.position.set(3, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  key.shadow.radius = 4;
  scene.add(sky, key);

  // a plain room for the stones to reflect
  {
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: 0x8a8a90, side: THREE.BackSide })));
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.2), side: THREE.DoubleSide }));
    lamp.position.set(4, 9, 6);
    lamp.lookAt(0, 0, 0);
    env.add(lamp);
    scene.environment = bake(env, { sigma: 0.03 });
    scene.environmentIntensity = 0.8;
    env.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }

  const title = label(options.title, 0.34, "#9a9aa0");
  title.rotation.x = -Math.PI / 2;
  title.position.set(0, 0.01, 3.6);
  scene.add(title);

  // ---------- the stand-in cubes ----------
  const cubes = (options.props ?? []).map((text, i, all) => {
    const size = 0.5;
    const material = new THREE.MeshStandardMaterial({ color: 0xbfc1c8, roughness: 0.7, emissive: 0x7aa2ff, emissiveIntensity: 0 });
    const cube = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), material);
    cube.position.set((i - (all.length - 1) / 2) * 1.1, size / 2, -0.2);
    cube.castShadow = cube.receiveShadow = true;
    const name = label(text, 0.13);
    name.position.set(0, size / 2 + 0.16, 0);
    cube.add(name);
    scene.add(cube);
    return { cube, material, name };
  });
  const instrument = cubes[0];
  let wake = 0, wakeTarget = 0;

  // ---------- the orbs ----------
  const figures: Figure[] = cast.map(({ seat, look }, i) => {
    const orb = makeOrb({ stone: look.stone, eyes: look.eyes, radius: ORB_RADIUS, seed: i + 1, light: false, float: { ...FLOAT, height: 0.55 } });
    const name = label(seat.displayName, 0.16);
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, 0.12), new THREE.MeshStandardMaterial({ color: 0x8c8c92, roughness: 0.9 }));
    marker.castShadow = true;
    marker.visible = false;
    scene.add(orb.group, name, marker);
    return { seat: seat.seatId, orb, name, marker, out: false, present: true, leaving: 0 };
  });
  const byseat = new Map(figures.map((f) => [f.seat, f]));
  let speaker: SeatId | null = null;
  const lookTargets = new Map<SeatId, SeatId | "camera">();

  /** Stand the present orbs in an arc open to the camera (one orb stands alone in the middle). */
  function arrange(): void {
    const here = figures.filter((f) => f.present);
    const radius = Math.max(1.5, here.length * 0.42);
    here.forEach((f, i) => {
      // spread over the back three quarters of a circle; the camera looks in from +z
      const a = here.length === 1 ? Math.PI : Math.PI * (0.3 + (1.4 * i) / Math.max(1, here.length - 1));
      const x = here.length === 1 ? (instrument ? 1.0 : 0) : Math.sin(a) * radius, z = here.length === 1 ? 0.2 : Math.cos(a) * radius - 0.4;
      f.orb.group.position.set(x, 0, z);
      f.marker.position.set(x, 0.25, z);
      f.name.position.set(x, 0.3, z + ORB_RADIUS + 0.25);
      f.name.rotation.x = -Math.PI / 2;
    });
    for (const f of figures) {
      f.orb.group.visible = f.present && f.leaving < 1;
      f.marker.visible = f.present && f.out && f.leaving >= 1;
      f.name.visible = f.present;
    }
  }
  arrange();

  const home = { position: V(0, 2.6, 7.2), target: V(0, 1.0, 0), fov: 40 };
  const centreOf = (f: Figure) => f.orb.group.position.clone().setY(0.55 + ORB_RADIUS);
  const tmp = V(0, 0, 0);

  function apply(effect: Effect, instant: boolean): number {
    switch (effect.type) {
      case "present":
        for (const f of figures) f.present = effect.seats.includes(f.seat);
        arrange();
        return 0;
      case "speak":
        speaker = effect.seat;
        return 0;
      case "look":
        lookTargets.set(effect.seat, effect.at);
        return 0;
      case "out": {
        const f = byseat.get(effect.seat);
        if (!f || f.out) return 0;
        f.out = true;
        if (instant) f.leaving = 1;
        arrange();
        return instant ? 0 : 1.6;
      }
      case "wake":
        wakeTarget = effect.on ? 1 : 0;
        if (instant) wake = wakeTarget;
        return 0;
      case "light":
        nightTarget = effect.name === "night" ? 1 : 0;
        if (instant) night = nightTarget;
        return instant ? 0 : 2.5;
    }
  }
  let night = 0, nightTarget = 0;

  return {
    scene,
    home,
    post: { exposure: 0.9, bloom: { strength: 0.1, radius: 0.4, threshold: 1.0 } },
    frame(shot): Framing | undefined {
      if ("name" in shot) {
        if (shot.name === "home") return home;
        if (shot.name === "instrument" && instrument) {
          const at = instrument.cube.position;
          return { position: V(at.x - 1.6, 1.5, at.z + 3.4), target: V(at.x + 0.4, 0.8, at.z) };
        }
        return undefined;
      }
      const f = byseat.get(shot.seat);
      if (!f || !f.present) return undefined;
      const c = centreOf(f), outward = V(c.x, 0, c.z + 0.4).normalize();
      // from in front of the orb, a little to one side, so its neighbours frame it
      return { position: c.clone().addScaledVector(outward, -0.2).add(V(outward.z * 0.7, 0.25, 3.0)), target: c };
    },
    play: (effect) => apply(effect, false),
    set(effects) {
      for (const effect of effects) apply(effect, true);
    },
    update({ dt, camera }) {
      night += (nightTarget - night) * (1 - Math.exp(-dt * 1.4));
      background.copy(DAY).lerp(NIGHT, night);
      floorMaterial.color.setRGB(0.4 - night * 0.3, 0.4 - night * 0.29, 0.42 - night * 0.26);
      sky.intensity = SKY * (1 - night * 0.6);
      key.intensity = KEY * (1 - night * 0.65);
      wake += (wakeTarget - wake) * (1 - Math.exp(-dt * 1.2));
      if (instrument) instrument.material.emissiveIntensity = wake * 2.4;

      const speaking = speaker ? byseat.get(speaker) : undefined;
      for (const f of figures) {
        if (!f.present) continue;
        if (f.out && f.leaving < 1) {
          // leaving: the orb sinks and is gone; a grey block stands where it was
          f.leaving = Math.min(1, f.leaving + dt / 1.4);
          f.orb.group.position.y = -f.leaving * (0.55 + ORB_RADIUS * 2.2);
          if (f.leaving >= 1) arrange();
        }
        const at = lookTargets.get(f.seat);
        const target = at === "camera" ? camera.getWorldPosition(tmp) : at ? byseat.get(at) : undefined;
        if (target instanceof THREE.Vector3) f.orb.lookAt(target);
        else if (target && target !== f) f.orb.lookAt(centreOf(target));
        else if (speaking && speaking !== f) f.orb.lookAt(centreOf(speaking));
        else f.orb.lookAt(camera.getWorldPosition(tmp));
        // whoever has the floor rises a little
        const lift = f === speaking ? 0.22 : 0;
        if (!f.out) f.orb.group.position.y += (lift - f.orb.group.position.y) * (1 - Math.exp(-dt * 3));
        f.orb.update(dt);
      }
    },
    dispose() {
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as THREE.Material[]) {
          (m as THREE.MeshBasicMaterial).map?.dispose();
          m.dispose();
        }
      });
      scene.environment = null;
    },
  };
}
