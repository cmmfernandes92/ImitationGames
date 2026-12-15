import * as THREE from "three";
import type { SeatId } from "@ig/core/domain";
import type { Effect, Title } from "../../../director/beat.ts";
import type { Framing, PlaceFactory } from "../../../stage/place.ts";
import { makeClouds, makeMoon } from "../../../stage/kit/atmosphere.ts";
import { makeHeightFog } from "../../../stage/kit/fog.ts";
import { rng } from "../../../stage/kit/rng.ts";
import { AMBIENCE } from "../ambience.ts";
import { WEREWOLF_CAMERA } from "../camera.ts";
import { buildCircleFloor, CIRCLE, makeSpeakerLight } from "./meeting/circle.ts";
import { buildWood } from "./meeting/wood.ts";
import { makeMaterials } from "./village/houses.ts";
import { makeGroundMaterials, type VillageMaterials } from "./village/plaza.ts";
import { makeSeatRing } from "./village/seats.ts";

/* ------------------------------------------------------------------ *
 * Where the wolves meet at night: a paved circle in the dead wood under
 * a blood moon, its light coming in shafts through the bare branches.
 * Only the wolves are here: each present seat has an altar in the
 * circle, and a cool light finds whoever speaks.
 *
 *   shots     home (the circle, from outside it, low), a seat (from
 *             across the middle), moon (a tilt up over the altars);
 *             every move between them is slow
 *   present   who is in the circle
 *   speak     the light finds the speaker; the others turn to it
 *   title     the seat's nameplate, over its orb, takes its second line
 * ------------------------------------------------------------------ */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const MOON = V(-115, 86, -220);
/**
 * The camera's pace here: it turns to a speaker, never whips. A move takes as long as its turn needs at
 * `turn` degrees a second and its travel at `travel` metres a second, and never less than `least` seconds.
 */
const PACE = { turn: 22, travel: 2.2, least: 3.5 };

export const meetingPlace: PlaceFactory = (ctx, cast) => {
  const scene = new THREE.Scene();
  scene.name = "meeting";
  scene.fog = new THREE.FogExp2(0x000000, 0); // switches the fog path on; the height fog does the work
  const moonDir = MOON.clone().normalize();
  const fog = makeHeightFog({ moonDir, base: 0x3a3a4a, glow: 0x8c1610 });

  scene.add(new THREE.HemisphereLight(0x2c3044, 0x0a0809, 1.0));
  const moonLight = new THREE.DirectionalLight(0xff5040, 2.2);
  moonLight.position.copy(moonDir).multiplyScalar(120);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  Object.assign(moonLight.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 260 });
  moonLight.shadow.bias = -0.0008;
  moonLight.shadow.normalBias = 0.04;
  scene.add(moonLight, moonLight.target);
  // cold rim from the far side: a red key against a blue-black fill
  const fill = new THREE.DirectionalLight(0x3c4c70, 0.35);
  fill.position.set(60, 30, 90);
  scene.add(fill);

  scene.add(fog.makeSky());
  const moon = makeMoon(MOON, { disc: new THREE.Color(0xe8180c).multiplyScalar(1.25), rim: 0xff3020, halo: 0xa01810, rimOpacity: 0.5, haloOpacity: 0.32, haloScale: 150 });
  moon.userData.noRays = true; // the shafts' own source stands in for it
  scene.add(moon);
  const clouds = makeClouds(rng(99));
  clouds.group.traverse((o) => {
    if (o instanceof THREE.Sprite) o.material.color.set(0x1a0f12);
  });
  scene.add(clouds.group);

  const wood = buildWood();
  scene.add(wood.group);

  const M: VillageMaterials = { ...makeMaterials(), ...makeGroundMaterials() };
  M.pave.roughness = 0.82; // dry flags: wet ones hold the moon as a hot red glare
  scene.add(buildCircleFloor(M));
  const ring = makeSeatRing({ M, radius: CIRCLE.seats, floor: CIRCLE.floor, seed: 5, prepare: (o) => fog.apply(o), onChange: () => ctx.invalidateShadows() });
  scene.add(ring.group);
  fog.apply(scene);
  const speakerLight = makeSpeakerLight(scene);

  /** Who is in the circle, in ring order. */
  let here: SeatId[] = [];
  let speaker: number | null = null;
  const looks = new Map(cast.map((c) => [c.seat.seatId, c.look]));
  const names = new Map(cast.map((c) => [c.seat.seatId, c.seat.displayName]));
  const titles = new Map<SeatId, Title | null>();
  /** Where the camera is and which way it looks, as of the last frame: a move is paced from there. */
  const eye = new THREE.Vector3(), heading = new THREE.Vector3(0, 0, -1);
  const paced = (framing: { readonly position: THREE.Vector3; readonly target: THREE.Vector3 }): Framing => {
    const turn = THREE.MathUtils.radToDeg(heading.angleTo(framing.target.clone().sub(framing.position)));
    return { ...framing, time: Math.max(PACE.least, turn / PACE.turn, eye.distanceTo(framing.position) / PACE.travel) };
  };
  const orbAt = (i: number) => ring.seat(i)?.orb.body.getWorldPosition(new THREE.Vector3());

  function apply(effect: Effect): number {
    switch (effect.type) {
      case "present": {
        const seats = effect.seats.filter((s) => looks.has(s));
        if (seats.length !== here.length || seats.some((s, i) => s !== here[i])) {
          here = [...seats];
          ring.set(here.flatMap((s) => {
            const look = looks.get(s);
            return look ? [{ look, alive: true, name: names.get(s) ?? s, title: titles.get(s) ?? null }] : [];
          }));
          speaker = null;
          speakerLight.clear();
          // new orbs are where they were built until they have floated once: settle them before a shot asks where they are
          ring.update(0);
        }
        return 0;
      }
      case "speak": {
        const i = effect.seat === null ? -1 : here.indexOf(effect.seat);
        speaker = i < 0 ? null : i;
        const p = speaker === null ? undefined : orbAt(speaker);
        if (!p) speakerLight.clear();
        else {
          const toward = V(-p.x, 0, -p.z).normalize(), side = V(toward.z, 0, -toward.x);
          speakerLight.focus(p, p.clone().addScaledVector(toward, 3.0).addScaledVector(side, -0.8).setY(p.y + 2.6));
        }
        return 0;
      }
      case "title": {
        titles.set(effect.seat, effect.title);
        const i = here.indexOf(effect.seat);
        if (i >= 0) ring.title(i, effect.title);
        return 0;
      }
      case "look":
      case "out":
      case "wake":
      case "light":
      case "host":
        return 0;
    }
  }

  const home = { position: V(0, 3.4, 15.5), target: V(0, 1.4, 0), fov: 52 }; // up the gap between two old trees

  return {
    scene,
    home,
    post: { exposure: 1.0, bloom: { strength: 0.35, radius: 0.6, threshold: 0.85 }, rays: { source: MOON } },
    camera: WEREWOLF_CAMERA,
    ambience: AMBIENCE.meeting,
    frame(shot): Framing | undefined {
      if ("name" in shot) {
        if (shot.name === "home") return paced(home);
        if (shot.name === "moon") {
          // from across the ring, a tilt up over the altars to the moon
          const position = V(-moonDir.x, 0, -moonDir.z).normalize().multiplyScalar(10).setY(1.3);
          return paced({ position, target: position.clone().addScaledVector(moonDir, 25) });
        }
        return undefined;
      }
      const p = orbAt(here.indexOf(shot.seat));
      if (!p) return undefined;
      // from across the middle, a little to one side
      const toward = V(-p.x, 0, -p.z).normalize(), side = V(toward.z, 0, -toward.x);
      return paced({ position: p.clone().addScaledVector(toward, 4.4).addScaledVector(side, 0.5).setY(p.y + 0.1), target: p.clone().setY(p.y - 0.45) });
    },
    play: apply,
    set(effects) {
      for (const effect of effects) apply(effect);
    },
    update({ dt, camera }) {
      camera.getWorldPosition(eye);
      camera.getWorldDirection(heading);
      const speaking = speaker === null ? undefined : orbAt(speaker);
      for (let i = 0; i < ring.count; i++) {
        const orb = ring.seat(i)?.orb;
        if (!orb) continue;
        if (i === speaker) orb.lookAt(eye);
        else orb.lookAt(speaking ?? ring.middle);
      }
      fog.update(dt);
      clouds.update(dt);
      ring.update(dt);
      speakerLight.update(dt);
    },
    dispose() {
      ring.dispose();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        for (const m of mesh.material ? [mesh.material].flat() : []) {
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
          m.dispose();
        }
        (o as THREE.DirectionalLight).shadow?.map?.dispose();
      });
    },
  };
};
