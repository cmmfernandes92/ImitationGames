// From the prototype gathering's camera/camera-rig.ts. Changed: no orbit controls and no free camera.
// The town hall's labels are laid over the picture, so nothing but a shot may move the camera.
import { PerspectiveCamera, Vector3 } from 'three';
import { SHOTS, type ShotName } from './shots.ts';

/** The camera. It follows a named shot, a function of scene time. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(40, 16 / 9, 0.1, 500);
  private readonly target = new Vector3();
  private current: ShotName;

  constructor(shot: ShotName) {
    this.current = shot;
  }

  /** The shot being followed. */
  get shot(): ShotName {
    return this.current;
  }

  setShot(name: ShotName): void {
    this.current = name;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Place the camera for this moment of scene time. */
  update(time: number): void {
    const shot = SHOTS[this.current];
    const framing = shot.at(time);
    this.camera.position.set(...framing.position);
    this.target.set(...framing.target);
    if (this.camera.fov !== shot.fov) {
      this.camera.fov = shot.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
}
