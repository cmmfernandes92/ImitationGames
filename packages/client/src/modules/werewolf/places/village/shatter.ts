import * as THREE from "three";
import type { Orb } from "../../../../stage/kit/orb.ts";
import { range, rng } from "../../../../stage/kit/rng.ts";
import { softFalloff } from "../../../../stage/kit/textures.ts";

/* ------------------------------------------------------------------ *
 * Effects for a seat's elimination: the orb bursting into shards of its
 * own stone, and the dust and light thrown up where the cross lands.
 * Every effect is driven by update(dt) and says when it is done; none
 * of them leaves anything in the scene.
 * ------------------------------------------------------------------ */

/** Something played out over time. update() → true once it is over. */
export interface Effect {
  update(dt: number): boolean;
  dispose(): void;
}

interface Shard {
  readonly geometry: THREE.BufferGeometry;
  readonly centre: THREE.Vector3;
  readonly dir: THREE.Vector3;
}
type Tri = readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3];

/**
 * A unit sphere broken into `count` wedge-shaped shards: each a patch of the surface (triangles
 * grouped round random seeds) closed by walls down to a point inside. Positions stay in the
 * sphere's own frame, so the orb's object-space stone shader paints each shard (inside faces
 * included) exactly as the whole orb was painted. Cached: every orb breaks along the same lines.
 */
const fractures = new Map<string, Shard[]>();
function fracture(count: number, seed = 9): Shard[] {
  const key = `${count}:${seed}`;
  const cached = fractures.get(key);
  if (cached) return cached;
  const r = rng(seed);
  const src = new THREE.IcosahedronGeometry(1, 5); // coarse: the breaks run in a few straight steps, like cleaved stone
  const P = src.getAttribute("position");
  // seeds spread over the sphere (Fibonacci), jittered so the breaks don't read as a pattern
  const seeds: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count, rr = Math.sqrt(1 - y * y), a = i * 2.39996 + range(r, -0.4, 0.4);
    seeds.push(new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr).addScaledVector(new THREE.Vector3(range(r, -1, 1), range(r, -1, 1), range(r, -1, 1)), 0.18).normalize());
  }
  const tris: Tri[][] = seeds.map(() => []);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
  for (let t = 0; t < P.count; t += 3) {
    a.fromBufferAttribute(P, t);
    b.fromBufferAttribute(P, t + 1);
    c.fromBufferAttribute(P, t + 2);
    m.copy(a).add(b).add(c).normalize();
    let best = 0, bd = Infinity;
    seeds.forEach((s, i) => {
      const d = m.distanceToSquared(s);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    (tris[best] as Tri[]).push([a.clone(), b.clone(), c.clone()]);
  }
  src.dispose();
  const k = (v: THREE.Vector3) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
  const shards = tris.filter((t) => t.length).map((list): Shard => {
    const centre = new THREE.Vector3();
    for (const [p, q, s] of list) centre.add(p).add(q).add(s);
    centre.divideScalar(list.length * 3);
    const dir = centre.clone().normalize();
    // a slab of shell: the outer patch, the same patch sunk toward the middle, and walls between them
    const depth = range(r, 0.26, 0.42);
    const sink = (v: THREE.Vector3) => v.clone().multiplyScalar(1 - depth);
    // edges used once inside the patch are its rim
    const edges = new Map<string, readonly [THREE.Vector3, THREE.Vector3]>();
    for (const tri of list) {
      for (let e = 0; e < 3; e++) {
        const p = tri[e] as THREE.Vector3, q = tri[(e + 1) % 3] as THREE.Vector3, ek = `${k(q)}|${k(p)}`;
        if (edges.has(ek)) edges.delete(ek);
        else edges.set(`${k(p)}|${k(q)}`, [p, q]);
      }
    }
    const pos: number[] = [], nor: number[] = [];
    const face = (vs: readonly THREE.Vector3[], n?: THREE.Vector3) => {
      for (const v of vs) {
        pos.push(v.x, v.y, v.z);
        const from = n ?? v;
        nor.push(from.x, from.y, from.z);
      }
    };
    for (const [p, q, s] of list) {
      face([p, q, s]); // outside: the orb's own surface
      const ni = p.clone().add(q).add(s).normalize().negate();
      face([sink(s), sink(q), sink(p)], ni); // inside, facing in
    }
    // the broken faces along the rim: a quad from each outer edge down to its sunk copy, wound to face out
    const n = new THREE.Vector3(), out = new THREE.Vector3();
    for (const [p, q] of edges.values()) {
      let quad = [q, p, sink(q), sink(q), p, sink(p)];
      n.subVectors(quad[1] as THREE.Vector3, quad[0] as THREE.Vector3).cross(out.subVectors(quad[2] as THREE.Vector3, quad[0] as THREE.Vector3)).normalize();
      out.copy(p).add(q).multiplyScalar(0.5).sub(centre);
      if (n.dot(out) < 0) quad = [p, q, sink(p), sink(p), q, sink(q)];
      // shade by the way the rim faces (out from the shard, along the sphere), not by each zigzag step,
      // or the stepped rim reads as stripes
      const mid = p.clone().add(q).normalize();
      face(quad, out.addScaledVector(mid, -out.dot(mid)).normalize().clone());
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    return { geometry, centre, dir };
  });
  fractures.set(key, shards);
  return shards;
}

/** A soft additive point cloud, faded and moved on the CPU (a few dozen points). */
function cloud(n: number, color: THREE.ColorRepresentation, size: number, blending: THREE.Blending = THREE.AdditiveBlending, opacity = 1) {
  const geometry = new THREE.BufferGeometry();
  // rewritten every frame: a plain attribute on our own array (a Float32BufferAttribute would copy it)
  const position = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
  geometry.setAttribute("position", position);
  const material = new THREE.PointsMaterial({ map: softFalloff(), color, size, transparent: true, opacity, depthWrite: false, blending, fog: false });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return { points, position, geometry, material };
}

const G = 9.8;

/**
 * The orb bursts: its shards fly out of it and shrink away, a flash in its eye colour, sparks.
 * `orb`: from makeOrb (its body is hidden here). `parent`: an untransformed group to fly in.
 */
export function shatter(orb: Orb, parent: THREE.Object3D, { seed = 1, color = 0xffffff, count = 34 }: { seed?: number; color?: THREE.ColorRepresentation; count?: number } = {}): Effect {
  const r = rng(seed * 31 + 7);
  const body = orb.body;
  body.updateWorldMatrix(true, false);
  const bp = new THREE.Vector3(), bq = new THREE.Quaternion(), bs = new THREE.Vector3();
  body.matrixWorld.decompose(bp, bq, bs);
  const radius = bs.x;
  const group = new THREE.Group();
  group.name = "shatter";
  parent.add(group);

  const pieces = fracture(count).map(({ geometry, centre, dir }) => {
    // the shard turns about its own middle, but its vertices keep the orb's frame, so the
    // object-space stone pattern stays exactly where it was on the orb
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(geometry, body.material);
    mesh.position.copy(centre).negate();
    pivot.add(mesh);
    pivot.position.copy(centre).multiplyScalar(radius).applyQuaternion(bq).add(bp);
    pivot.quaternion.copy(bq);
    pivot.scale.setScalar(radius);
    group.add(pivot);
    const out = dir.clone().applyQuaternion(bq);
    out.y = Math.max(out.y, -0.2); // the lower half goes out sideways, not down into the altar
    out.normalize();
    return {
      pivot,
      v: out.multiplyScalar(range(r, 2.0, 4.0)).add(new THREE.Vector3(range(r, -0.4, 0.4), range(r, 0.5, 2.0), range(r, -0.4, 0.4))),
      spin: new THREE.Vector3(range(r, -1, 1), range(r, -1, 1), range(r, -1, 1)).normalize(),
      rate: range(r, 4, 11),
      fade: range(r, 0.35, 0.75), // when it starts to shrink away
    };
  });

  // the flash, and sparks in the eye colour
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: softFalloff(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  flash.position.copy(bp);
  flash.renderOrder = 4;
  group.add(flash);
  const SPARKS = 70;
  const sparks = cloud(SPARKS, color, 0.09);
  group.add(sparks.points);
  const sv: THREE.Vector3[] = [], sp = sparks.position;
  for (let i = 0; i < SPARKS; i++) {
    const d = new THREE.Vector3(range(r, -1, 1), range(r, -0.6, 1), range(r, -1, 1)).normalize();
    sv.push(d.multiplyScalar(range(r, 3, 8)));
    sp.setXYZ(i, bp.x, bp.y, bp.z);
  }

  body.visible = false;
  let t = 0;
  const q = new THREE.Quaternion(), tmp = new THREE.Vector3();
  return {
    update(dt) {
      t += dt;
      for (const p of pieces) {
        p.v.y -= G * 0.75 * dt;
        p.pivot.position.addScaledVector(p.v, dt);
        p.pivot.quaternion.premultiply(q.setFromAxisAngle(p.spin, p.rate * dt));
        const k = THREE.MathUtils.clamp((t - p.fade) / 0.35, 0, 1);
        p.pivot.scale.setScalar(radius * (1 - k * k) + 1e-4);
      }
      const f = t / 0.32;
      flash.material.opacity = f < 1 ? (1 - f) * (1 - f) * 0.9 : 0;
      flash.scale.setScalar(radius * (2 + 5 * Math.min(f, 1)));
      sv.forEach((v, i) => {
        v.multiplyScalar(Math.exp(-2.6 * dt));
        v.y -= G * 0.3 * dt;
        tmp.fromBufferAttribute(sp, i).addScaledVector(v, dt);
        sp.setXYZ(i, tmp.x, tmp.y, tmp.z);
      });
      sp.needsUpdate = true;
      sparks.material.opacity = Math.max(0, 1 - t / 0.8);
      return t > 1.3;
    },
    dispose() {
      parent.remove(group);
      flash.material.dispose();
      sparks.geometry.dispose();
      sparks.material.dispose();
      body.visible = true;
    },
  };
}

/** Where the cross lands: dust thrown out low along the dais, and a breath of its light. */
export function impact(at: THREE.Vector3, parent: THREE.Object3D, { seed = 1, dust = 0x6b625a, glow = 0xffc888, reach = 1 }: { seed?: number; dust?: THREE.ColorRepresentation; glow?: THREE.ColorRepresentation; reach?: number } = {}): Effect {
  const r = rng(seed * 17 + 3);
  const group = new THREE.Group();
  group.name = "impact";
  parent.add(group);
  const N = 46;
  const puff = cloud(N, dust, 0.32 * reach, THREE.NormalBlending, 0.55);
  group.add(puff.points);
  const vel: THREE.Vector3[] = [], pos = puff.position;
  for (let i = 0; i < N; i++) {
    const a = range(r, 0, Math.PI * 2), s = range(r, 1.2, 2.8) * reach;
    vel.push(new THREE.Vector3(Math.cos(a) * s, range(r, 0.15, 0.9) * reach, Math.sin(a) * s));
    pos.setXYZ(i, at.x + Math.cos(a) * 0.15, at.y + 0.05, at.z + Math.sin(a) * 0.15);
  }
  const light = new THREE.Sprite(new THREE.SpriteMaterial({ map: softFalloff(), color: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  light.position.copy(at).setY(at.y + 0.25);
  light.renderOrder = 4;
  group.add(light);
  let t = 0;
  const tmp = new THREE.Vector3();
  return {
    update(dt) {
      t += dt;
      vel.forEach((v, i) => {
        v.multiplyScalar(Math.exp(-3.2 * dt));
        v.y -= 0.6 * dt;
        tmp.fromBufferAttribute(pos, i).addScaledVector(v, dt);
        pos.setXYZ(i, tmp.x, Math.max(tmp.y, at.y + 0.02), tmp.z);
      });
      pos.needsUpdate = true;
      puff.material.opacity = 0.55 * Math.max(0, 1 - t / 1.1);
      puff.material.size = 0.32 * reach * (1 + t * 1.5);
      light.material.opacity = Math.max(0, 1 - t / 0.45) * 0.7;
      light.scale.setScalar((1.2 + t * 2) * reach);
      return t > 1.2;
    },
    dispose() {
      parent.remove(group);
      puff.geometry.dispose();
      puff.material.dispose();
      light.material.dispose();
    },
  };
}
