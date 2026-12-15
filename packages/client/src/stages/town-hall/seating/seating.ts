// From the prototype gathering's gathering/orbs.ts (its `Circle`). Changed: seats are the episode's
// CastSeats, keyed by seat; `present` re-seats the arc; one orb can be turned on its own (`look`).
//
// The contestants in their orbs, in a wide shallow arc opening toward the camera. The orbs are the
// client's own (stage/kit/orb.ts, with the cast's Looks): the same stones and eyes as everywhere else.
// Only they are lit by the lamps here; the space's shaders take no lamps.
import type { SeatId } from '@ig/core/domain';
import { Color, DirectionalLight, Group, HemisphereLight, Vector3, type Mesh, type Texture } from 'three';
import { makeOrb, type Orb } from '../../../stage/kit/orb.ts';
import type { CastSeat } from '../../../stage/place.ts';

/** Whom an orb looks at: another seat's orb, or the camera (the host is the camera). */
export type Gaze = SeatId | 'camera';

/** The orbs' radius. */
const RADIUS = 0.6;
/**
 * The arc, as seen from the hold shot: a wide, shallow arc across the view (a deep one squashes into a
 * line from this low camera), its ends a little nearer the camera than its middle. Its middle is on the
 * floor near the space's own middle; every seat stays within about 10 m of it, inside the cathedral's
 * open floor and short of the slabs' (12 m).
 */
const CENTRE = new Vector3(0.6, 0, 5.5);
/** Half the arc's width across the view, and how much nearer the camera its ends come (metres). */
const HALF_WIDTH = 6.8;
const CURVE = 2.0;
/** How much the reflections of the space are raised on the stones: the space is dark. */
const ENVIRONMENT_GAIN = 2.2;

export class Seating {
  readonly object = new Group();
  private readonly orbs = new Map<SeatId, Orb>();
  /** Where the host is looked for: the camera. */
  private readonly eye: Vector3;
  /** The camera's forward on the floor, and its right: the arc opens toward the camera. */
  private readonly forward: Vector3;
  private readonly right: Vector3;
  /** The seats in the arc, left to right. */
  private seated: readonly SeatId[] = [];
  /** Who has the floor: the others turn to it. Null: everyone looks at the camera. */
  private focus: SeatId | null = null;
  /** Orbs turned on their own since the floor last changed. */
  private readonly turned = new Map<SeatId, Gaze>();

  constructor(seats: readonly CastSeat[], eye: Vector3, environment: Texture) {
    this.eye = eye.clone();
    this.object.name = 'seating';
    this.object.add(lamps(eye));
    const toCamera = eye.clone().sub(CENTRE).setY(0).normalize();
    this.forward = toCamera.clone().negate();
    this.right = new Vector3(-this.forward.z, 0, this.forward.x);
    seats.forEach(({ seat, look }, i) => {
      const orb = makeOrb({ stone: look.stone, eyes: look.eyes, radius: RADIUS, shadow: true, light: false, seed: i + 1 });
      orb.material.envMap = environment;
      orb.material.envMapIntensity = (orb.material.envMapIntensity || 1) * ENVIRONMENT_GAIN;
      orb.group.name = `orb ${seat.seatId}`;
      this.object.add(orb.group);
      this.orbs.set(seat.seatId, orb);
    });
    this.present(seats.map(({ seat }) => seat.seatId));
  }

  /** Seats these seats in the arc, left to right, spread across its width; every other orb is put away. */
  present(seats: readonly SeatId[]): void {
    this.seated = [...new Set(seats)].filter((id) => this.orbs.has(id));
    for (const orb of this.orbs.values()) orb.group.visible = false;
    const count = this.seated.length;
    this.seated.forEach((id, i) => {
      const orb = this.orbs.get(id) as Orb;
      const u = count === 1 ? 0 : -1 + (2 * i) / (count - 1);
      orb.group.position.copy(CENTRE).addScaledVector(this.right, u * HALF_WIDTH).addScaledVector(this.forward, -CURVE * u * u);
      orb.group.visible = true;
    });
    this.lookAround();
  }

  /** Who has the floor: a seat (the others turn to it, and it looks at the camera), or null for everyone at the camera. */
  setFocus(seat: SeatId | null): void {
    this.focus = seat;
    this.turned.clear();
    this.lookAround();
  }

  /** One orb turns to another seat's orb, or to the camera, until the floor changes. */
  look(seat: SeatId, at: Gaze): void {
    if (!this.orbs.has(seat)) return;
    this.turned.set(seat, at);
    this.lookAround();
  }

  /** Every frame: the float, the blinks and the turning toward whatever each orb looks at. */
  update(dt: number): void {
    for (const orb of this.orbs.values()) orb.update(Math.min(dt, 0.1));
  }

  /** Where each seated orb stands on the floor, for the labels. */
  anchors(): Map<SeatId, Vector3> {
    return new Map(this.seated.map((id) => [id, (this.orbs.get(id) as Orb).group.position.clone()]));
  }

  /** Frees the orbs' meshes and materials. Their textures are shared (the kit's) or the hall's (the environment). */
  dispose(): void {
    this.object.traverse((object) => {
      const { geometry, material } = object as Partial<Mesh>;
      geometry?.dispose();
      for (const m of material ? [material].flat() : []) m.dispose();
    });
    this.object.removeFromParent();
  }

  private lookAround(): void {
    for (const [id, orb] of this.orbs) {
      const gaze = this.turned.get(id) ?? (this.focus !== null && id !== this.focus ? this.focus : 'camera');
      orb.lookAt(this.gazePoint(gaze));
    }
  }

  /** Where an orb looks to see `gaze`: the eyes of a seated orb, or the camera. */
  private gazePoint(gaze: Gaze): Vector3 {
    const other = gaze === 'camera' || !this.seated.includes(gaze) ? undefined : this.orbs.get(gaze);
    return other ? other.group.position.clone().setY(RADIUS * 1.2) : this.eye;
  }
}

/** A key from over the camera's shoulder, a violet rim from behind (the space's own light), a dim wash. */
function lamps(eye: Vector3): Group {
  const group = new Group();
  const key = new DirectionalLight(0xe6e0ff, 2.0);
  key.position.copy(eye).add(new Vector3(-6, 9, 0));
  key.target.position.copy(CENTRE);
  const rim = new DirectionalLight(0x7a4cff, 2.6);
  rim.position.set(9, 4, -12);
  rim.target.position.copy(CENTRE);
  const wash = new HemisphereLight(new Color(0x3b3360), new Color(0x120d22), 1.6);
  group.add(key, key.target, rim, rim.target, wash);
  return group;
}
