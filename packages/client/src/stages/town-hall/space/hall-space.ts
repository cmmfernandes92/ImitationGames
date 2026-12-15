import { Scene, type Mesh, type Object3D, type PerspectiveCamera, type Texture, type Vector3, type WebGLRenderer } from 'three';
import type { SpaceFrame } from '../director/space-director.ts';
import { SPACE_STATES, type SpaceState } from '../director/space-state.ts';
import { CodeColumns } from './atmosphere/code-columns.ts';
import { HazeGlow } from './atmosphere/haze-glow.ts';
import { LightShafts } from './atmosphere/light-shafts.ts';
import { LightVeils } from './atmosphere/light-veils.ts';
import { MirrorPass } from './floor/mirror-pass.ts';
import { WetFloor } from './floor/wet-floor.ts';
import type { Piece } from './geometry/piece.ts';
import { BackLight } from './light/back-light.ts';
import { Ring } from './ring.ts';
import { createSharedUniforms, type SharedUniforms } from './shared-uniforms.ts';
import { cathedralPieces } from './states/cathedral.ts';
import { deconstructivistPieces } from './states/deconstructivist.ts';
import { infrastructurePieces } from './states/infrastructure.ts';
import { StateMesh } from './states/state-mesh.ts';
import { SurroundingsProbe } from './surroundings.ts';

const PIECES: Record<SpaceState, () => Piece[]> = {
  A: cathedralPieces,
  B: infrastructurePieces,
  C: deconstructivistPieces,
};

/**
 * The town hall's space: the three states that shift into each other, the code
 * and haze they stand in, and the wet floor. It owns the scene and shows
 * whatever SpaceFrame it is given; it decides nothing. The ring of the space it
 * was made from is built, for its light on the floor and the probe, but never
 * put in the scene: the orbs stand on the open floor.
 */
export class HallSpace {
  readonly scene = new Scene();
  /** The uniforms every shader of the space reads. */
  readonly shared: SharedUniforms = createSharedUniforms();
  private readonly states: Record<SpaceState, StateMesh>;
  private readonly columns = new CodeColumns(this.shared);
  private readonly shafts = new LightShafts(this.shared);
  private readonly haze = new HazeGlow(this.shared);
  private readonly veils = new LightVeils(this.shared);
  private readonly backLight: BackLight;
  private readonly ring = new Ring();
  private readonly mirror: MirrorPass;
  private readonly floor: WetFloor;
  private unrest = 0;

  constructor() {
    this.states = Object.fromEntries(
      SPACE_STATES.map((state) => [state, new StateMesh(state, PIECES[state](), this.shared)]),
    ) as Record<SpaceState, StateMesh>;
    this.mirror = new MirrorPass(this.scene, this.shared.uFacing);
    this.floor = new WetFloor(this.shared, this.mirror.texture);
    this.mirror.hide(this.floor.object);
    // The light that has no body is also drawn on its own, for the matter to let through.
    this.backLight = new BackLight(this.scene, this.shared);
    this.backLight.add(this.haze.object, this.veils.object, this.shafts.glow);
    this.scene.add(
      this.haze.object,
      this.veils.object,
      this.floor.object,
      ...SPACE_STATES.map((state) => this.states[state].object),
      this.columns.object,
      this.shafts.object,
      // No ring: the orbs stand on the open floor.
    );
  }

  /** Size of the picture's drawing buffer, in pixels. */
  setSize(width: number, height: number): void {
    this.shared.uResolution.value.set(width, height);
    this.mirror.setSize(width, height);
    this.backLight.setSize(width, height);
  }

  /** Show one moment of the space. */
  apply(frame: SpaceFrame): void {
    this.shared.uTime.value = frame.time;
    this.shared.uGlitch.value = frame.glitch;
    this.shared.uFlux.value = frame.flux;
    for (const state of SPACE_STATES) {
      const mesh = this.states[state];
      mesh.setPresence(frame.presence[state]);
      this.unrest = frame.unrest;
      mesh.setLight(frame.light.matter);
    }
    this.columns.setLight(frame.light.code);
    this.columns.setPresence(frame.presence.A, frame.presence.B, frame.presence.C);
    this.shafts.setLight(frame.light.code);
    this.haze.setLight(frame.light.haze);
    this.veils.setLight(frame.light.haze);
    this.ring.setLight(frame.light.ring);
    // No ring, so no ring of light on the floor either.
    this.floor.setLight(0, frame.light.haze);
  }

  /**
   * What a point in the space sees around it in each state, as environment maps for glossy things to
   * mirror. The floor and the ring are left out: under a mirror-bright ring every orb would wear an arc.
   * Captures each state alone and whole, then shows `frame` again. Slow (three cube renders): call once.
   */
  captureSurroundings(renderer: WebGLRenderer, at: Vector3, frame: SpaceFrame): Record<SpaceState, Texture> {
    const probe = new SurroundingsProbe(renderer);
    const hidden = [this.floor.object, this.ring.object];
    // The picture of the light behind belongs to the main camera's view, not to the cube's six.
    this.shared.uTransmit.value = 0;
    const captured = Object.fromEntries(
      SPACE_STATES.map((state) => {
        const alone = Object.fromEntries(SPACE_STATES.map((s) => [s, s === state ? 1 : 0])) as Record<SpaceState, number>;
        this.apply({ ...frame, presence: alone, glitch: 0, flux: 0, unrest: 0 });
        return [state, probe.capture(this.scene, at, hidden)];
      }),
    ) as Record<SpaceState, Texture>;
    probe.dispose();
    this.shared.uTransmit.value = 1;
    this.apply(frame);
    return captured;
  }

  /** Put something in the space: it is lit by the same clock, and the floor reflects it. */
  add(object: Object3D): void {
    this.scene.add(object);
  }

  remove(object: Object3D): void {
    this.scene.remove(object);
  }

  /**
   * The host's voice is the space's: `voice` (0..1) `voiceAge` seconds ago runs out through the light as a
   * wave, and `hush` (0..1) is the host's silence, in which the space holds still and dims.
   */
  setVoice(voiceAge: number, voice: number, hush: number): void {
    this.shared.uVoice.value.set(voiceAge, voice);
    this.shared.uHush.value = hush;
    // In the host's silence nothing slips: the matter holds.
    for (const state of SPACE_STATES) this.states[state].setUnrest(this.unrest * (1 - hush));
  }

  /** Draw what the picture needs before the picture itself: the light behind the matter, then the floor's reflection. */
  prepare(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    this.backLight.render(renderer, camera);
    this.backLight.mirrored(...this.mirror.size);
    this.mirror.render(renderer, camera);
    this.backLight.direct();
  }

  /** Frees everything the space made on the GPU: its meshes, its textures and its passes. Not what was added to it. */
  dispose(): void {
    const own: Object3D[] = [
      this.haze.object,
      this.veils.object,
      this.floor.object,
      ...SPACE_STATES.map((state) => this.states[state].object),
      this.columns.object,
      this.shafts.object,
      this.ring.object,
    ];
    for (const root of own) {
      root.traverse((object) => {
        const { geometry, material } = object as Partial<Mesh>;
        geometry?.dispose();
        for (const m of material ? [material].flat() : []) m.dispose();
      });
    }
    this.shared.tNoise.value.dispose();
    this.shared.tGlyphs.value.dispose();
    this.shared.tComb.value.dispose();
    this.mirror.dispose();
    this.backLight.dispose();
  }
}
