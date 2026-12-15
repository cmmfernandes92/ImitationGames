import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { LOOKS } from "../src/cast/looks.ts";
import { Builder } from "../src/stage/kit/builder.ts";
import type { CrackledMaps } from "../src/stage/kit/textures.ts";
import * as board from "../src/modules/hunger-games/board.ts";
import * as slots from "../src/modules/hunger-games/board/recipes/slots.ts";
import * as layout from "../src/modules/hunger-games/layout.ts";
import * as dome from "../src/modules/hunger-games/places/arena/dome.ts";
import * as horn from "../src/modules/hunger-games/places/arena/horn.ts";
import * as plinth from "../src/modules/hunger-games/places/arena/plinth.ts";
import * as arena from "../src/modules/hunger-games/places/room/arena.ts";
import * as hall from "../src/modules/hunger-games/places/room/hall.ts";
import * as landmarks from "../src/modules/hunger-games/places/room/landmarks/index.ts";
import * as miniature from "../src/modules/hunger-games/places/room/miniature.ts";
import * as table from "../src/modules/hunger-games/places/room/table.ts";
import * as gamemakers from "../src/modules/hunger-games/props/gamemakers.ts";
import * as items from "../src/modules/hunger-games/props/items/index.ts";
import type { ItemMaterials } from "../src/modules/hunger-games/props/items/materials.ts";
import * as parachute from "../src/modules/hunger-games/props/parachute.ts";
import * as podDrop from "../src/modules/hunger-games/props/pod-drop.ts";
import * as pod from "../src/modules/hunger-games/props/pod.ts";
import * as trackerJacker from "../src/modules/hunger-games/props/tracker-jacker.ts";

/**
 * Hunger Games arena props, fixtures, items, landmarks, board/slots, layout, and room assembly, compared bit for
 * bit against the sandbox modules they were ported from, with golden hashes so parity stays checked when
 * `references/` is absent.
 */

vi.mock("../../../references/wereolf/js/baked.js", () => ({ baked: (_name: string, make: unknown) => make }));
const SANDBOX = join(import.meta.dirname, "../../../references/wereolf/js/");
const hasSandbox = existsSync(SANDBOX);
const sandbox = async <T>(file: string): Promise<T> => (await import(/* @vite-ignore */ join(SANDBOX, file))) as T;

// Minimal headless canvas stub so builders that internally paint seeded stone/foil textures run cleanly in Node.
class StubCanvas {
  width = 0;
  height = 0;
  private ctx: CanvasRenderingContext2D | null = null;
  getContext(): CanvasRenderingContext2D {
    if (this.ctx) return this.ctx;
    const noop = (): void => {};
    const gradient = { addColorStop: noop };
    const own: Record<string, unknown> = {
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      createRadialGradient: () => gradient,
      createLinearGradient: () => gradient,
      putImageData: noop,
    };
    this.ctx = new Proxy({}, {
      get: (_, k: string) => own[k] ?? noop,
      set: (_, k: string, v: unknown) => { own[k] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    return this.ctx;
  }
}
const fakeDocument = { createElement: (tag: string) => (tag === "canvas" ? new StubCanvas() : null) };
const scope = globalThis as unknown as { document?: typeof fakeDocument };
beforeAll(() => { scope.document = fakeDocument; });
afterAll(() => { delete scope.document; });

function digest(values: Iterable<number>): string {
  const all = Float64Array.from(values);
  return createHash("sha256").update(new Uint8Array(all.buffer)).digest("hex").slice(0, 16);
}

function digestStrings(parts: readonly string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}

function pushGeom(out: number[], g: THREE.BufferGeometry | null): void {
  if (!g) { out.push(-999); return; }
  for (const name of Object.keys(g.attributes).sort()) {
    const a = g.getAttribute(name);
    out.push(a.count, a.itemSize);
    for (let i = 0; i < a.array.length; i++) out.push(a.array[i] as number);
  }
  const idx = g.getIndex();
  out.push(idx ? idx.count : -1);
  if (idx) for (let i = 0; i < idx.array.length; i++) out.push(idx.array[i] as number);
}

function pushObject(out: number[], root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    out.push(o.visible ? 1 : 0, ...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray());
    if (o instanceof THREE.InstancedMesh) {
      out.push(o.count);
      pushGeom(out, o.geometry);
      for (let i = 0; i < o.instanceMatrix.array.length; i++) out.push(o.instanceMatrix.array[i] as number);
    } else if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) {
      pushGeom(out, o.geometry);
    }
  });
}

function dummyCrackled(): CrackledMaps {
  return {
    map: new THREE.Texture() as THREE.CanvasTexture,
    orm: new THREE.Texture() as THREE.CanvasTexture,
    bump: new THREE.Texture() as THREE.CanvasTexture,
  };
}

function dummyItemMaterials(): ItemMaterials {
  const m = (name: string) => new THREE.MeshStandardMaterial({ name });
  const p = (name: string) => new THREE.MeshPhysicalMaterial({ name });
  const set = { cream: m("c"), dark: p("d"), wine: p("w"), gold: m("g"), shadow: m("s"), glass: p("gl"), liquid: m("l"), lens: p("ln") };
  return { ...set, dispose() { for (const x of Object.values(set)) x.dispose(); } };
}

function dummyRoomMaterials(): Record<string, THREE.MeshStandardMaterial> {
  const names = ["basalt", "crimson", "bronze", "capitol", "ceiling", "strip", "cove", "seam", "uplight", "underglow", "marble", "plinth"];
  return Object.fromEntries(names.map((name) => [name, new THREE.MeshStandardMaterial({ name })]));
}

// ---------- samplers ----------

function boardSlotSamples(B: typeof board, Sl: typeof slots): number[] {
  const out: number[] = [];
  const b = B.buildBoard(3);
  out.push(b.radius, b.keys.length);
  for (const k of b.keys) {
    const c = b.cells.get(k)!;
    out.push(c.q, c.r, c.ring, c.sector ? B.SECTORS.indexOf(c.sector) : -1, ...B.hexCentre(k, 0.2), ...B.hexOutline(B.hexCentre(k, 0.2), 0.2).flat());
  }
  out.push(B.distance("0,0", "3,-2"), B.distance("-2,1", "1,2"));
  for (const e of B.sectorEdges(b, 0.2)) out.push(...e.at, ...e.along, e.length);
  for (const p of B.hexSlots(0.2, 0.58)) out.push(...p);
  const assigned = B.assignSlots([["a", "0,0"], ["b", "0,0"], ["c", "1,0"], ["d", "1,0"]], { taken: { "0,0": [0] }, order: { "0,0": [1, 4, 3, 6, 2, 5] } });
  for (const [, v] of assigned) out.push(v.slot);

  out.push(Sl.slotSize(12), ...Sl.RING.map((s) => Sl.slotBearing(s)));
  for (const s of Sl.SLOTS) out.push(...Sl.slotOffset(s, 12), ...Sl.slotOutline(s, 12).flat());
  for (const c of Sl.CORNERS) out.push(...Sl.cornerOffset(c, 12), ...Sl.cornerOutline(c, 12).flat());
  out.push(...Sl.hexOutline(12).flat());
  for (const [x, z] of [[0, 0], [3, -2], [-6, 4], [9.5, 0], [15, 0]] as const) {
    out.push(Sl.hexInset(x, z, 12));
    const w = Sl.whereIs(x, z, 12);
    out.push(w === null ? -1 : "slot" in w ? w.slot : 100 + w.corner);
  }
  const shape: [number, number][] = [[-1.2, -0.5], [1.4, -0.4], [0.9, 0.8], [-0.8, 0.7]];
  for (const grow of [false, true]) {
    const f = Sl.fitInSlot(shape, 12, { margin: 0.3, grow });
    out.push(f.scale, ...f.shift, f.slack);
  }
  return out;
}

function layoutSamples(L: typeof layout): string[] {
  const src = {
    name: "test-arena",
    seed: 19,
    board: { radius: 3, hex: 0.2 },
    sectors: { N: { kind: "forest" }, S: { kind: "jungle" } },
    tributes: [
      { id: "t1", character: "jade" as const, hex: "0,0" },
      { id: "t2", character: "basalt" as const, hex: "0,0" },
      { id: "t3", character: "obsidian" as const, hex: "-1,2" },
    ],
  };
  const resolved = L.resolveArena(src);
  const warnings = L.checkArena(resolved);
  const bad = L.resolveArena({ ...src, hall: { nave: 2 } });
  return [JSON.stringify(resolved), JSON.stringify(warnings), JSON.stringify(L.checkArena(bad)), JSON.stringify(L.TERRAINS)];
}

function itemSamples(It: typeof items): number[] {
  const out: number[] = [];
  const mats = dummyItemMaterials();
  const built = [
    It.makeFood({ seed: 2, materials: mats }),
    It.makeMedicine({ seed: 3, vials: 3, materials: mats }),
    It.makeKnife({ seed: 4, materials: mats }),
    It.makeSpear({ seed: 5, materials: mats }),
    It.makeBow({ seed: 6, arrows: 4, materials: mats }),
    It.makeArrow({ seed: 7, materials: mats }),
    It.makeArmour({ seed: 8, materials: mats }),
    It.makeTrap({ seed: 9, materials: mats }),
    It.makeSpyglass({ seed: 10, materials: mats }),
    It.makeItem("knife", { seed: 4, materials: mats }),
  ];
  for (const item of built) {
    pushObject(out, item.group);
    out.push(...item.size.toArray());
    item.dispose();
  }
  mats.dispose();
  return out;
}

function podParachuteSamples(Po: typeof pod, Pa: typeof parachute, PD: typeof podDrop): number[] {
  const out: number[] = [];
  const skin = dummyCrackled();
  const p = Po.makePod({ size: 0.9, seed: 3, open: false, skin });
  pushObject(out, p.group);
  p.setOpen(true);
  p.update(0.7);
  out.push(p.open, p.lid.position.y, ...p.crown.toArray(), ...p.size.toArray());
  p.dispose();

  const ch = Pa.makeParachute({ radius: 1.4, seed: 3 });
  pushObject(out, ch.group);
  ch.update(0.5);
  out.push(ch.centre, ch.top, ch.hem, ...ch.group.children[0]!.scale.toArray());
  ch.dispose();

  const drop = PD.makePodDrop({ size: 0.9, seed: 2, pod: { skin } });
  drop.update(0.6);
  out.push(drop.height, ...drop.group.children[0]!.rotation.toArray().slice(0, 3) as number[]);
  drop.dispose();
  return out;
}

function jackerGamemakersSamples(TJ: typeof trackerJacker, GM: typeof gamemakers, B: typeof board): number[] {
  const out: number[] = [];
  const w1 = TJ.makeTrackerJacker({ size: 0.5, seed: 3, action: "perch" });
  w1.update(0.4);
  pushObject(out, w1.group);
  w1.play("hover");
  w1.update(0.5);
  pushObject(out, w1.group);
  w1.dispose();

  const swarm = TJ.makeSwarm({ count: 3, size: 0.4, spread: 1.2, seed: 5 });
  swarm.update(0.6);
  pushObject(out, swarm.group);
  swarm.dispose();

  const b = B.buildBoard(3);
  const gm = GM.makeGamemakers({ board: b, size: 0.2, gap: 0.012, ground: 0.885, seed: 7 });
  gm.mutts("0,0");
  gm.close(["0,-3", "1,-3"]);
  gm.update(1.2);
  pushObject(out, gm.group);
  gm.update(1.6);
  out.push(gm.busy ? 1 : 0, gm.swarms.length, gm.closed.size);
  gm.setClosed(["-1,2"]);
  gm.setMutts(["1,-1"]);
  out.push(gm.busy ? 1 : 0, gm.swarms.length, gm.closed.size);
  gm.dispose();
  return out;
}

function arenaFixturesSamples(H: typeof horn, Pl: typeof plinth, D: typeof dome): number[] {
  const out: number[] = [];
  const h = H.makeHorn({ size: 2.6, seed: 2, glow: 0.5, light: true });
  pushObject(out, h.group);
  out.push(...h.size.toArray(), h.reach.along, h.reach.across, ...h.mouth.toArray(), ...h.tip.toArray(), ...h.footprint.flat());
  h.setSize(0.34);
  out.push(...h.size.toArray(), ...h.mouth.toArray(), ...h.tip.toArray());
  h.dispose();

  const outline: [number, number][] = Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    return [Math.cos(a) * 6, Math.sin(a) * 6];
  });
  const pl = Pl.makePlinth({ outline, centre: [0.5, -0.5], y: 0.1, rise: 0.08, seed: 5, stone: { size: 64 } });
  pushObject(out, pl.group);
  out.push(pl.height, pl.heightAt(0.5, -0.5), pl.heightAt(20, 20));
  pl.setSky(0.4);
  out.push((pl.uniforms.uEnv as THREE.IUniform<THREE.Vector3>).value.y);
  pl.dispose();

  const d = D.makeDome({ radius: 1.3, frequency: 6, seed: 7 });
  d.auto = false;
  d.summon({ at: 3, size: 18 });
  d.update(0.65);
  pushObject(out, d.group);
  out.push(d.counts.cells, d.counts.pentagons, d.counts.edges, d.counts.nodes, d.presence, d.lit, ...d.glow.toArray());
  d.dismiss();
  d.update(0.8);
  out.push(d.presence, d.lit);
  d.dispose();
  return out;
}

function roomPiecesSamples(
  Ha: typeof hall,
  Ta: typeof table,
  Lm: typeof landmarks,
  Mi: typeof miniature,
  B: typeof board,
  BuilderCtor: typeof Builder,
  look: typeof LOOKS.jade,
): number[] {
  const out: number[] = [];
  const M = dummyRoomMaterials();
  const b = new BuilderCtor(41);
  const builtHall = b.scope("41:hall", null, () => Ha.buildHall(b, M, layout.ARENA_DEFAULTS.hall));
  const builtTable = b.scope("41:table", null, () => Ta.buildTable(b, M, layout.ARENA_DEFAULTS.table, 1.8));
  const builtGroup = b.build("room-test");
  pushObject(out, builtGroup);
  builtGroup.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  out.push(builtHall.lamps.length, builtHall.groups.length, ...builtHall.rows, builtHall.reach.x, builtHall.reach.back, builtHall.reach.front, builtHall.reach.deep, builtHall.reach.top);
  out.push(builtTable.radius, builtTable.apothem, builtTable.lamps.length, builtTable.bars.length);
  for (const bar of builtTable.bars) out.push(...bar.a, ...bar.b, ...bar.out);
  const pool = Ta.makePool(builtTable.bars, layout.ARENA_DEFAULTS.table.pool);
  pushGeom(out, pool.mesh.geometry);
  pool.dispose();

  const bd = B.buildBoard(3);
  const slotOffsets = B.hexSlots(0.2, 0.58);
  const sectorKinds = [
    ["N", "forest"], ["NE", "mountains"], ["SE", "lagoon"], ["S", "jungle"], ["SW", "ruins"], ["NW", "pond"],
  ] as const;
  for (const [sec, kind] of sectorKinds) {
    const hexes = bd.keys.map((k) => bd.cells.get(k)!).filter((c) => c.sector === sec).map((c) => ({ ...c, centre: B.hexCentre(c.key, 0.2) }));
    const mark = Lm.LANDMARKS[kind]!({ hexes, size: 0.2, slots: slotOffsets, radius: 3, seed: 41 + sec.charCodeAt(0) });
    mark.setTaken(hexes[0]!.key, [0, 2]);
    out.push(mark.count);
    pushObject(out, mark.group);
    mark.dispose();
  }

  const mini = Mi.makeMiniature(look, { radius: 0.036, seed: 2 });
  out.push(mini.foot, ...mini.top.toArray());
  pushGeom(out, (mini.group.children[0] as THREE.Mesh).geometry);
  mini.dispose();

  for (const m of Object.values(M)) m.dispose();
  return out;
}

function arenaShaders(
  Po: typeof pod,
  GM: typeof gamemakers,
  Pl: typeof plinth,
  D: typeof dome,
  It: typeof items,
  B: typeof board,
): string[] {
  const val = (v: unknown): string => {
    if (v instanceof THREE.Texture) return "texture";
    if (v instanceof Float32Array) return JSON.stringify(Array.from(v));
    if (typeof v === "object" && v !== null && "toArray" in v) return JSON.stringify((v as { toArray(): number[] }).toArray());
    return JSON.stringify(v ?? null);
  };
  const compiled = (m: THREE.Material): string[] => {
    const lib = THREE.ShaderLib.physical;
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(shader, undefined as never);
    const uniforms = Object.entries(shader.uniforms).sort(([a], [b]) => a.localeCompare(b)).map(([k, u]) => `${k}=${val(u.value)}`);
    const cacheKey = Object.hasOwn(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "";
    return [cacheKey, JSON.stringify(m.defines ?? null), ...uniforms, shader.vertexShader, shader.fragmentShader];
  };
  const raw = (m: THREE.ShaderMaterial): string[] => [
    m.name,
    ...Object.keys(m.uniforms).sort().map((k) => `${k}=${val(m.uniforms[k]?.value)}`),
    m.vertexShader,
    m.fragmentShader,
  ];

  const out: string[] = [];
  const p = Po.makePod({ skin: dummyCrackled(), light: false });
  p.group.traverse((o) => { if (o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial) out.push(...raw(o.material)); });
  p.dispose();

  const gm = GM.makeGamemakers({ board: B.buildBoard(3), size: 0.2, ground: 0.885, seed: 7 });
  gm.mutts("0,0");
  gm.close(["0,-3"]);
  const seen = new Set<string>();
  gm.group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial && !seen.has(o.material.name)) {
      seen.add(o.material.name);
      out.push(...raw(o.material));
    }
  });
  gm.dispose();

  const pl = Pl.makePlinth({ outline: [[-2, -2], [2, -2], [2, 2], [-2, 2]], stone: { size: 64 } });
  out.push(...compiled(pl.material));
  pl.dispose();

  const d = D.makeDome({ radius: 1.3, frequency: 4, seed: 7 });
  d.group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      if (o.material instanceof THREE.ShaderMaterial) out.push(...raw(o.material));
      else if (o.material instanceof THREE.MeshPhysicalMaterial) out.push(...compiled(o.material));
    }
  });
  d.dispose();

  const im = It.itemMaterials({ seed: 1 });
  out.push(...compiled(im.glass), ...compiled(im.liquid));
  im.dispose();
  return out;
}

const GOLDEN = {
  boardSlots: "478d648caf8ff9a6",
  layout: "ca0a27082d1a63ce",
  items: "d586285a329a3a19",
  podParachute: "f4095373078a5294",
  jackerGamemakers: "28b5265acbe7067b",
  arenaFixtures: "66979c9d3626e2fc",
  roomPieces: "519a1793659627c6",
  shaders: "27de82a21c091e78",
};

describe("Hunger Games arena props, items, landmarks and room, against the sandbox", () => {
  describe.skipIf(!hasSandbox)("run side by side", () => {
    it("board and slots match bit for bit", async () => {
      expect(boardSlotSamples(board, slots)).toEqual(boardSlotSamples(await sandbox("arena/board.js"), await sandbox("arena/slots.js")));
    });
    it("arena layout resolution and checks match", async () => {
      expect(layoutSamples(layout)).toEqual(layoutSamples(await sandbox("arena/layout.js")));
    });
    it("all 8 Capitol items and flight arrow match bit for bit", async () => {
      const sItems: typeof items = {
        ...(await sandbox("arena/items/index.js")),
        makeFood: (await sandbox<{ makeFood: typeof items.makeFood }>("arena/items/food.js")).makeFood,
        makeMedicine: (await sandbox<{ makeMedicine: typeof items.makeMedicine }>("arena/items/medicine.js")).makeMedicine,
        makeKnife: (await sandbox<{ makeKnife: typeof items.makeKnife }>("arena/items/knife.js")).makeKnife,
        makeSpear: (await sandbox<{ makeSpear: typeof items.makeSpear }>("arena/items/spear.js")).makeSpear,
        makeBow: (await sandbox<{ makeBow: typeof items.makeBow }>("arena/items/bow.js")).makeBow,
        makeArrow: (await sandbox<{ makeArrow: typeof items.makeArrow }>("arena/items/bow.js")).makeArrow,
        makeArmour: (await sandbox<{ makeArmour: typeof items.makeArmour }>("arena/items/armour.js")).makeArmour,
        makeTrap: (await sandbox<{ makeTrap: typeof items.makeTrap }>("arena/items/trap.js")).makeTrap,
        makeSpyglass: (await sandbox<{ makeSpyglass: typeof items.makeSpyglass }>("arena/items/spyglass.js")).makeSpyglass,
      };
      expect(itemSamples(items)).toEqual(itemSamples(sItems));
    });
    it("pod, parachute, and pod-drop match bit for bit", async () => {
      expect(podParachuteSamples(pod, parachute, podDrop)).toEqual(
        podParachuteSamples(await sandbox("arena/pod.js"), await sandbox("arena/parachute.js"), await sandbox("arena/pod-drop.js")),
      );
    });
    it("tracker jacker, swarm, and gamemakers effects match bit for bit", async () => {
      expect(jackerGamemakersSamples(trackerJacker, gamemakers, board)).toEqual(
        jackerGamemakersSamples(await sandbox("arena/tracker-jacker.js"), await sandbox("arena/gamemakers.js"), await sandbox("arena/board.js")),
      );
    });
    it("horn, plinth, and dome match bit for bit", async () => {
      expect(arenaFixturesSamples(horn, plinth, dome)).toEqual(
        arenaFixturesSamples(await sandbox("arena/horn.js"), await sandbox("arena/plinth.js"), await sandbox("arena/dome.js")),
      );
    });
    it("hall, table, light pool, all 6 landmarks, and miniature match bit for bit", async () => {
      const sBuilder = (await sandbox<{ Builder: typeof Builder }>("room/builder.js")).Builder;
      const sChars = (await sandbox<{ CHARACTERS: { jade: typeof LOOKS.jade } }>("characters.js")).CHARACTERS;
      expect(roomPiecesSamples(hall, table, landmarks, miniature, board, Builder, LOOKS.jade)).toEqual(
        roomPiecesSamples(
          await sandbox("arena/hall.js"),
          await sandbox("arena/table.js"),
          await sandbox("arena/landmarks/index.js"),
          await sandbox("arena/miniature.js"),
          await sandbox("arena/board.js"),
          sBuilder,
          sChars.jade,
        ),
      );
    });
    it("all custom shaders (pod, gamemakers, plinth, dome, items) match character for character", async () => {
      expect(arenaShaders(pod, gamemakers, plinth, dome, items, board)).toEqual(
        arenaShaders(
          await sandbox("arena/pod.js"),
          await sandbox("arena/gamemakers.js"),
          await sandbox("arena/plinth.js"),
          await sandbox("arena/dome.js"),
          await sandbox("arena/items/index.js"),
          await sandbox("arena/board.js"),
        ),
      );
    });
  });

  it("board and slots match golden hash", () => {
    expect(digest(boardSlotSamples(board, slots))).toBe(GOLDEN.boardSlots);
  });
  it("layout matches golden hash", () => {
    expect(digestStrings(layoutSamples(layout))).toBe(GOLDEN.layout);
  });
  it("items match golden hash", () => {
    expect(digest(itemSamples(items))).toBe(GOLDEN.items);
  });
  it("pod, parachute, and pod-drop match golden hash", () => {
    expect(digest(podParachuteSamples(pod, parachute, podDrop))).toBe(GOLDEN.podParachute);
  });
  it("tracker jacker, swarm, and gamemakers match golden hash", () => {
    expect(digest(jackerGamemakersSamples(trackerJacker, gamemakers, board))).toBe(GOLDEN.jackerGamemakers);
  });
  it("horn, plinth, and dome match golden hash", () => {
    expect(digest(arenaFixturesSamples(horn, plinth, dome))).toBe(GOLDEN.arenaFixtures);
  });
  it("hall, table, landmarks, and miniature match golden hash", () => {
    expect(digest(roomPiecesSamples(hall, table, landmarks, miniature, board, Builder, LOOKS.jade))).toBe(GOLDEN.roomPieces);
  });
  it("all arena shaders match golden hash", () => {
    expect(digestStrings(arenaShaders(pod, gamemakers, plinth, dome, items, board))).toBe(GOLDEN.shaders);
  });

  it("createArena assembles the full Gamemakers room, handles updates, positions, shots, and disposal", () => {
    let invalidations = 0;
    const bakedTex = new THREE.Texture();
    const ctx: arena.ArenaContext = {
      bakeEnvironment: () => bakedTex,
      invalidateShadows: () => { invalidations++; },
    };
    const smallMats = Object.fromEntries(
      Object.entries(layout.ARENA_DEFAULTS.materials).map(([k, v]) => [k, v.kind === "honed" ? { ...v, size: 64 } : v]),
    );
    const room = arena.createArena(ctx, {
      name: "smoke",
      sectors: { N: { kind: "forest" }, NE: { kind: "mountains" }, SE: { kind: "lagoon" }, S: { kind: "jungle" }, SW: { kind: "ruins" }, NW: { kind: "pond" } },
      tributes: [
        { id: "t1", character: "jade", hex: "0,-3" },
        { id: "t2", character: "basalt", hex: "0,0" },
      ],
      materials: smallMats,
      floor: { stone: { size: 64 } },
    });
    expect(room.warnings).toEqual([]);
    expect(room.landmarks.size).toBe(6);
    expect(room.tributes.length).toBe(2);
    expect(invalidations).toBeGreaterThanOrEqual(1);
    expect(room.shots.board().position.y).toBeGreaterThan(room.layout.table.height);
    expect(room.shots.cornucopia().time).toBe(1.1);
    expect(room.shots.dome().time).toBe(1.3);
    room.setPositions({ t1: "1,-1" });
    expect(room.tributes[0]!.hex).toBe("1,-1");
    room.setTributes([{ id: "t1", hex: "0,0", slot: 1, alive: true }, { id: "t2", hex: "0,0", slot: 2, alive: false }]);
    expect(room.tributes[0]!.slot).toBe(2);
    expect(room.tributes[1]!.miniature.group.visible).toBe(false);
    room.update({ dt: 0.25 });
    room.dispose();
  });
});
