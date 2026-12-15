import { BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { HalfFloatType, type PerspectiveCamera, type Scene, type Vector3, type WebGLRenderer } from 'three';
import { DofEffect } from './dof-effect.ts';
import { GlitchEffect } from './glitch-effect.ts';
import { DEFAULT_LENS, LensEffect, type LensParams } from './lens-effect.ts';
import { SanitizeEffect } from './sanitize-effect.ts';
import { StreakEffect, type StreakParams } from './streak-effect.ts';

export interface BloomParams {
  intensity: number;
  threshold: number;
  radius: number;
}

export interface DofParams {
  enabled: boolean;
  /** 0..1: how blurred the far and near get. */
  strength: number;
  /** Depth either side of the focus point that stays sharp (metres). */
  range: number;
}

/** Everything the post stack can be tuned with. Plain data for the panel. */
export interface PostParams {
  bloom: BloomParams;
  streak: StreakParams;
  dof: DofParams;
  lens: LensParams;
}

export const DEFAULT_POST: PostParams = {
  bloom: { intensity: 1.0, threshold: 0.85, radius: 0.78 },
  streak: { enabled: true, intensity: 0.5, threshold: 1.6, length: 0.86 },
  dof: { enabled: true, strength: 0.5, range: 26 },
  lens: { ...DEFAULT_LENS },
};

/**
 * pmndrs postprocessing, 4x MSAA in half float:
 * scene → sanitize → depth of field → bloom + vertical light streaks + tone mapping → glitch → lens.
 */
export class PostStack {
  private readonly composer: EffectComposer;
  private readonly dof: DofEffect;
  private readonly dofPass: EffectPass;
  private readonly bloom: BloomEffect;
  private readonly streak = new StreakEffect();
  private readonly glitch: GlitchEffect;
  private readonly lens = new LensEffect();

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    this.composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling: 4 });
    this.dof = new DofEffect(camera);
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceSmoothing: 0.3 });
    this.glitch = new GlitchEffect(camera);
    this.dofPass = new EffectPass(camera, this.dof);

    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(new EffectPass(camera, new SanitizeEffect()));
    this.composer.addPass(this.dofPass);
    this.composer.addPass(new EffectPass(camera, this.bloom, this.streak, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));
    this.composer.addPass(new EffectPass(camera, this.glitch));
    this.composer.addPass(new EffectPass(camera, this.lens));
    this.apply(DEFAULT_POST);
  }

  /** Keep this world point in focus. */
  setFocusTarget(target: Vector3): void {
    this.dof.target = target;
  }

  /** Focus as this shot asks, or as the post stack's own setting says when `focus` is null. */
  setFocus(focus: { range: number; strength: number } | null, fallback: DofParams): void {
    this.dof.strength = (focus ?? fallback).strength;
    this.dof.sharp = (focus ?? fallback).range;
  }

  /** Size in CSS pixels; the composer applies the renderer's pixel ratio itself. */
  setSize(width: number, height: number): void {
    this.composer.setSize(width, height, false);
  }

  apply(p: PostParams): void {
    this.bloom.intensity = p.bloom.intensity;
    this.bloom.luminanceMaterial.threshold = p.bloom.threshold;
    this.bloom.mipmapBlurPass.radius = p.bloom.radius;
    this.streak.apply(p.streak);
    this.dofPass.enabled = p.dof.enabled;
    this.dof.strength = p.dof.strength;
    this.dof.sharp = p.dof.range;
    this.lens.apply(p.lens);
  }

  /** What changes every frame: the glitch, the master exposure, and the scene time both are seeded by. */
  setFrame(time: number, glitch: number, exposure: number): void {
    this.glitch.set(glitch, time);
    this.lens.set(exposure, time);
  }

  render(dt: number): void {
    this.composer.render(dt);
  }

  /** Frees the passes, their effects and the composer's buffers. */
  dispose(): void {
    this.composer.dispose();
  }
}
