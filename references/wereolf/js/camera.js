import * as THREE from 'three';
import CameraControls from 'camera-controls';

CameraControls.install({ THREE });

/* ------------------------------------------------------------------ *
 * Camera rig on camera-controls.
 *
 * The viewer orbits freely (drifting slowly when nobody steers), and the
 * game can take the camera for named shots: damped moves that resolve a
 * promise once the camera settles, so shots can be sequenced.
 *
 * Scene changes go through the sky: tilt up to the moon and fade out,
 * then arrive on the next scene's moon and tilt down into it.
 * ------------------------------------------------------------------ */

const OPEN = { minDistance: 0.1, maxDistance: 1000, minPolarAngle: 0, maxPolarAngle: Math.PI, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity };

/** Full-screen black veil for scene changes. */
function makeVeil(opaque) {
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'fixed', inset: '0', background: '#000', pointerEvents: 'none', zIndex: '10',
    opacity: opaque ? '1' : '0', transitionProperty: 'opacity', transitionTimingFunction: 'ease-in-out',
  });
  document.body.appendChild(el);
  const to = (opacity, ms) => new Promise((done) => {
    el.style.transitionDuration = `${ms}ms`;
    requestAnimationFrame(() => { el.style.opacity = String(opacity); });
    setTimeout(done, ms);
  });
  return { reveal: (ms) => to(0, ms), cover: (ms) => to(1, ms) };
}

export function makeCameraRig(camera, dom, {
  position, target,          // home framing for free orbit
  limits = {},               // free-orbit limits: min/maxDistance, min/maxPolarAngle
  idleSpeed = 0.03,          // rad/s drift while nobody steers
  idleSway = 0,              // instead: sway this far (rad) either way and back, for rooms where a full orbit hits walls
  idleDelay = 4,             // seconds after the last drag before drifting again
  smoothTime = 0.35,
  arriving = true,           // start veiled, ready for arrive()
} = {}) {
  const controls = new CameraControls(camera, dom);
  const freeLimits = { ...OPEN, ...limits };
  Object.assign(controls, freeLimits);
  controls.smoothTime = smoothTime;
  // "settled" = within 5 cm / 0.05 rad of the end: invisible here, and shots resolve
  // seconds sooner than the 0.01 default, which waits out the damping tail
  controls.restThreshold = 0.05;
  controls.setLookAt(position.x, position.y, position.z, target.x, target.y, target.z, false);

  const veil = makeVeil(arriving);
  let mode = 'free';         // 'free' | 'shot'
  let idleIn = 0, idleT = 0;
  let take = 0;              // bumps per shot, so a stale shot can't undo a newer one
  controls.addEventListener('controlstart', () => { idleIn = Infinity; });
  controls.addEventListener('controlend', () => { idleIn = idleDelay; });

  const _p = new THREE.Vector3();
  const skyward = (from, dir) => from.clone().addScaledVector(dir, 25);

  /** Glide to a framing; resolves when the camera settles. */
  function shot(pos, look, { time = 0.8 } = {}) {
    const id = ++take;
    mode = 'shot';
    Object.assign(controls, OPEN);
    controls.smoothTime = time;
    return controls.setLookAt(pos.x, pos.y, pos.z, look.x, look.y, look.z, true).then(() => {
      if (id === take) controls.smoothTime = smoothTime;
      return id === take;
    });
  }

  /** Hand the camera back to the viewer at the home framing. */
  function free({ time = 1.0 } = {}) {
    return shot(position, target, { time }).then((current) => {
      if (!current) return;
      Object.assign(controls, freeLimits);
      mode = 'free';
      idleIn = idleDelay;
    });
  }

  /** Enter the scene from the sky: open on the moon, fade up, settle on home. */
  async function arrive(skyDir) {
    take++;
    mode = 'shot';
    Object.assign(controls, OPEN);
    const look = skyward(position, skyDir);
    controls.setLookAt(position.x, position.y, position.z, look.x, look.y, look.z, false);
    await new Promise((r) => setTimeout(r, 350));   // let the first frames land under the veil
    veil.reveal(1600);
    await new Promise((r) => setTimeout(r, 500));
    return free({ time: 1.2 });
  }

  /** Leave through the sky: tilt up to the moon, fade out, then go. */
  async function depart(skyDir, url) {
    controls.getPosition(_p);
    shot(_p, skyward(_p, skyDir), { time: 0.7 });
    await new Promise((r) => setTimeout(r, 450));
    await veil.cover(1000);
    location.href = url;
  }

  return {
    controls,
    shot,
    free,
    arrive,
    depart,
    get mode() { return mode; },
    update(dt) {
      if (mode === 'free' && (idleIn -= dt) <= 0) {
        if (idleSway) {
          const w = idleSpeed / idleSway;   // peak speed stays idleSpeed
          controls.rotate(idleSway * (Math.sin(w * (idleT + dt)) - Math.sin(w * idleT)), 0, true);
          idleT += dt;
        } else controls.rotate(idleSpeed * dt, 0, true);
      }
      controls.update(dt);
    },
  };
}
