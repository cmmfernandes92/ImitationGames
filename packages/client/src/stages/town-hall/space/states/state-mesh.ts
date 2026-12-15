import { Group, LineSegments, Mesh } from 'three';
import { mergePieces } from '../geometry/merge-pieces.ts';
import type { Piece } from '../geometry/piece.ts';
import { createEdgeMaterial } from '../matter/edge-material.ts';
import { createMatterMaterial, createMatterUniforms, type MatterUniforms } from '../matter/matter-material.ts';
import type { SharedUniforms } from '../shared-uniforms.ts';

/**
 * One state of the space, ready to draw: its pieces merged into a face mesh
 * and an edge mesh that share one set of matter uniforms.
 */
export class StateMesh {
  readonly object = new Group();
  private readonly uniforms: MatterUniforms = createMatterUniforms();

  constructor(name: string, pieces: readonly Piece[], shared: SharedUniforms) {
    const { faces, edges } = mergePieces(pieces);
    const faceMesh = new Mesh(faces, createMatterMaterial(shared, this.uniforms));
    const edgeMesh = new LineSegments(edges, createEdgeMaterial(shared, this.uniforms));
    // Pieces reach across the whole space, and a state that is absent is hidden outright.
    faceMesh.frustumCulled = false;
    edgeMesh.frustumCulled = false;
    edgeMesh.renderOrder = 1;
    this.object.name = name;
    this.object.add(faceMesh, edgeMesh);
  }

  /** 0 = absent, 1 = fully material. */
  setPresence(presence: number): void {
    this.uniforms.uPresence.value = presence;
    this.object.visible = presence > 0.0005;
  }

  setUnrest(unrest: number): void {
    this.uniforms.uUnrest.value = unrest;
  }

  setLight(light: number): void {
    this.uniforms.uLight.value = light;
  }
}
