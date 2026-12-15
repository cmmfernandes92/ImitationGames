import type * as THREE from "three";

/**
 * Shader patch for `polished-floor.ts`: per-slab stone rotation, crisp anti-aliased joints and brass inlays,
 * edge bevel normals, and depth-aware anisotropic planar mirror reflections.
 */

const VERT_COMMON = "#include <common>\nuniform mat4 uMirrorMatrix;\nvarying vec4 vMirror;\nvarying vec4 vMirrorUp;\nvarying vec2 vFloor;";

const VERT_PROJECT = /* glsl */ `#include <project_vertex>
        vec4 floorWorld = modelMatrix * vec4(transformed, 1.0);
        vMirror = uMirrorMatrix * floorWorld;
        vMirrorUp = uMirrorMatrix * (floorWorld + vec4(0.0, 0.5, 0.0, 0.0));   // a point straight over this one: where its streak runs
        vFloor = floorWorld.xz;`;

const FRAG_COMMON = /* glsl */ `#include <common>
        uniform sampler2D tMirror, tMirrorDepth, tStone, tStoneRough, tStoneNormal;
        uniform mat4 uMirrorUnproject;
        uniform vec2 uMirrorSize, uOrigin, uBrassEvery, uBrassPhase, uEnv;
        uniform vec3 uBrassColor, uAmbient;
        uniform float uFocal, uTile, uTexture, uJoint, uJointDark, uThin, uBevel, uVary, uRelief, uBrassWidth, uBrassRough;
        uniform float uBrassX[FLOOR_BRASS], uBrassZ[FLOOR_BRASS];
        #ifdef FLOOR_RINGS
        uniform float uRingTo[FLOOR_RINGS], uRingCount[FLOOR_RINGS], uRingTurn[FLOOR_RINGS], uRingShade[FLOOR_RINGS], uRingBrass[FLOOR_RINGS], uRingHaze[FLOOR_RINGS];
        #endif
        uniform float uPolish, uColour, uF0, uBlur, uStretch, uHaze, uSheen, uFade, uRipple, uTilt, uClamp;
        varying vec4 vMirror, vMirrorUp;
        varying vec2 vFloor;
        float floorHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        // the mirror's picture, kept finite: it holds lamps far brighter than white
        vec3 floorMirror(vec2 at, float lod) {
          vec3 c = textureLod(tMirror, at, lod).rgb;
          return (c.r + c.g + c.b < 1e5) ? clamp(c, vec3(0.0), vec3(uClamp)) : vec3(0.0);
        }`;

const FRAG_MAP = /* glsl */ `
        #ifdef FLOOR_RINGS
        // laid in rings: a slab is a piece of a band. Its two ways are round the ring (x) and out from the middle (y)
        vec2 ringRel = vFloor - uOrigin;
        float ringRad = max(length(ringRel), 1e-4);
        vec2 ringOut = ringRel / ringRad, ringAlong = vec2(ringOut.y, -ringOut.x);
        int ringBand = 0;
        for (int i = 0; i < FLOOR_RINGS - 1; i++) if (ringRad > uRingTo[i]) ringBand = i + 1;
        float ringInner = ringBand > 0 ? uRingTo[ringBand - 1] : 0.0, ringOuter = uRingTo[ringBand];
        float ringCount = uRingCount[ringBand];
        float ringTurn = fract(atan(ringRel.x, ringRel.y) / 6.28318530718 + 0.5 + uRingTurn[ringBand]);
        float ringWithin = ringCount > 0.5 ? fract(ringTurn * ringCount) : 0.5;
        vec2 floorSlab = vec2((ringCount > 0.5 ? floor(ringTurn * ringCount) : 0.0) + 57.0 * float(ringBand), float(ringBand) + 11.0);
        vec2 floorIn = vec2(ringWithin, clamp((ringRad - ringInner) / (ringOuter - ringInner), 0.0, 1.0));
        vec2 floorSpan = vec2(ringCount > 0.5 ? 6.28318530718 * ringRad / ringCount : 1e3, ringOuter - ringInner);   // a slab's size, each way
        vec2 floorDx = dFdx(vFloor), floorDy = dFdy(vFloor);
        vec2 floorPx = max(vec2(abs(dot(ringAlong, floorDx)) + abs(dot(ringAlong, floorDy)), abs(dot(ringOut, floorDx)) + abs(dot(ringOut, floorDy))), vec2(1e-5));
        float ringToIn = ringBand > 0 ? ringRad - ringInner : 1e3, ringToOut = abs(ringOuter - ringRad);   // (the middle of a disc has no joint)
        vec2 floorToJoint = vec2(ringCount > 0.5 ? min(ringWithin, 1.0 - ringWithin) * floorSpan.x : 1e3, min(ringToIn, ringToOut));
        vec2 floorSide = vec2(sign(ringWithin - 0.5), ringToIn < ringToOut ? -1.0 : 1.0);   // which of its two joints is the nearer, each way
        vec2 floorLocal = ringRel;                                             // a place in the slab, metres: where its stone is read
        float floorShade = uRingShade[ringBand], floorHazy = uRingHaze[ringBand];
        #else
        vec2 floorGrid = (vFloor - uOrigin) / uTile;
        vec2 floorSlab = floor(floorGrid), floorIn = floorGrid - floorSlab;
        vec2 floorSpan = vec2(uTile);
        vec2 floorPx = max(fwidth(vFloor), vec2(1e-5));                        // metres to a pixel, along x and along z
        vec2 floorToJoint = min(floorIn, 1.0 - floorIn) * uTile;               // metres to the nearest joint line, each way
        vec2 floorSide = sign(floorIn - 0.5);
        vec2 floorLocal = (floorIn - 0.5) * uTile;
        float floorShade = 1.0, floorHazy = 1.0;
        #endif
        float floorOwn = floorHash(floorSlab);

        // a joint is never thinner on screen than uThin pixels: it gives up darkness instead, and only dissolves where slabs are a few pixels
        vec2 floorHalf = max(vec2(uJoint * 0.5), uThin * floorPx);
        vec2 floorLine = 1.0 - smoothstep(floorHalf - 0.5 * floorPx, floorHalf + 0.5 * floorPx, floorToJoint);
        floorLine *= clamp(uJoint * 0.5 / floorHalf, vec2(0.55), vec2(1.0)) * (1.0 - smoothstep(vec2(0.08), vec2(0.4), floorPx / floorSpan));

        // brass: let into the joint lines that were named, or every Nth
        #ifdef FLOOR_RINGS
        // (in rings: the joint between two bands, where the inner of the two asks for it)
        vec2 floorIsBrass = vec2(0.0, ringToIn < ringToOut ? uRingBrass[max(ringBand - 1, 0)] : uRingBrass[ringBand]);
        #else
        vec2 floorNo = floor(floorGrid + 0.5), floorIsBrass = vec2(0.0);
        for (int i = 0; i < FLOOR_BRASS; i++) {
          floorIsBrass = max(floorIsBrass, vec2(step(abs(floorNo.x - uBrassX[i]), 0.5), step(abs(floorNo.y - uBrassZ[i]), 0.5)));
        }
        vec2 floorNth = max(uBrassEvery, vec2(1.0));
        floorIsBrass = max(floorIsBrass, step(vec2(0.5), uBrassEvery) * step(abs(mod(floorNo - uBrassPhase + 0.5 * floorNth, floorNth) - 0.5 * floorNth), vec2(0.25)));
        #endif
        vec2 brassHalf = max(vec2(uBrassWidth * 0.5), 1.3 * uThin * floorPx);
        vec2 brassLine = (1.0 - smoothstep(brassHalf - 0.5 * floorPx, brassHalf + 0.5 * floorPx, floorToJoint)) * floorIsBrass;
        brassLine *= clamp(uBrassWidth * 0.5 / brassHalf, vec2(0.6), vec2(1.0)) * (1.0 - smoothstep(vec2(0.3), vec2(1.0), floorPx / floorSpan));
        float floorBrass = max(brassLine.x, brassLine.y);
        float floorJoint = max(floorLine.x, floorLine.y) * (1.0 - floorBrass);
        // the cut the brass lies in: a dark hairline down each side of it, where it is wide enough on screen to have sides
        vec2 brassCut = (1.0 - smoothstep(vec2(0.0), max(vec2(0.0012), floorPx), abs(floorToJoint - brassHalf))) * floorIsBrass * clamp(0.0012 / floorPx, vec2(0.0), vec2(1.0));
        float floorCut = max(brassCut.x, brassCut.y);
        floorBrass *= 1.0 - floorCut;
        floorJoint = max(floorJoint, floorCut);

        // the bevel: a hair's width of each slab's edge leans into the joint
        vec2 bevelBy = (1.0 - smoothstep(floorHalf, floorHalf + max(vec2(uBevel), floorPx), floorToJoint)) * clamp(uBevel / floorPx, vec2(0.0), vec2(1.0));
        float floorBevel = max(bevelBy.x, bevelBy.y) * (1.0 - floorBrass) * (1.0 - floorJoint);

        // this slab's own piece of the stone: turned and shifted, so no two are alike
        float floorTurn = floorHash(floorSlab + 3.7) * 6.2832;
        mat2 floorSpin = mat2(cos(floorTurn), sin(floorTurn), -sin(floorTurn), cos(floorTurn));
        vec2 stoneAt = floorSpin * floorLocal / uTexture + vec2(floorHash(floorSlab + 7.3), floorHash(floorSlab + 13.1));
        vec2 stoneDx = floorSpin * dFdx(vFloor) / uTexture, stoneDy = floorSpin * dFdy(vFloor) / uTexture;
        vec3 stoneColor = textureGrad(tStone, stoneAt, stoneDx, stoneDy).rgb;
        float stoneRough = textureGrad(tStoneRough, stoneAt, stoneDx, stoneDy).g;
        vec2 stoneSlope = (textureGrad(tStoneNormal, stoneAt, stoneDx, stoneDy).xy * 2.0 - 1.0) * floorSpin;   // back into the floor's own x and z
        float floorTone = 1.0 + (floorOwn - 0.5) * 2.0 * uVary;
        float floorWarm = (floorHash(floorSlab + 21.7) - 0.5) * 0.3 * uVary;
        stoneColor *= floorTone * floorShade * vec3(1.0 + floorWarm, 1.0, 1.0 - floorWarm);
        diffuseColor.rgb = mix(stoneColor * (1.0 - uJointDark * floorJoint), uBrassColor, floorBrass);`;

const FRAG_ROUGH = /* glsl */ `
        float roughnessFactor = mix(clamp(roughness * stoneRough * (1.0 + (floorHash(floorSlab + 17.9) - 0.5) * uVary), 0.03, 1.0), uBrassRough, floorBrass);`;

const FRAG_NORMAL = /* glsl */ `
        {
          vec2 bevelLean = floorSide * bevelBy;
          #ifdef FLOOR_RINGS
          bevelLean = ringAlong * bevelLean.x + ringOut * bevelLean.y;       // back into the floor's own x and z
          #endif
          vec2 lean = stoneSlope * uRelief * (1.0 - floorBrass) - bevelLean * 0.6 * (1.0 - floorBrass);
          normal = normalize((viewMatrix * vec4(lean.x, 1.0, lean.y, 0.0)).xyz);
        }`;

const FRAG_LIGHTS = /* glsl */ `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * uEnv.x + uAmbient * material.diffuseContribution;
        reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * uEnv.y + uAmbient * uBrassColor * (0.5 * floorBrass);`;

const FRAG_OPAQUE = /* glsl */ `
        {
          float facing = clamp(dot(nonPerturbedNormal, normalize(vViewPosition)), 0.0, 1.0);
          float glance = 1.0 - facing, glance2 = glance * glance;
          vec3 f0 = mix(vec3(uF0), uBrassColor, floorBrass);
          vec3 fresnel = f0 + (1.0 - f0) * (glance2 * glance2 * glance);
          vec3 seen = vec3(0.0), wide = vec3(0.0);
          if (vMirror.w > 0.0) {
            vec2 at = vMirror.xy / vMirror.w, px = 1.0 / uMirrorSize;
            // how far behind the floor the thing mirrored here is: 0 where it stands on the floor. Read from the four
            // depths round this point and blended, the nearer counting for more: one pixel of far wall seen through a
            // gap would else blur its own pixel more than its neighbours, and show as a dark nick in a streak
            float toFloor = length(vViewPosition);
            vec2 texel = at * uMirrorSize - 0.5, within = fract(texel);
            ivec2 corner = ivec2(floor(texel)), last = ivec2(uMirrorSize) - 1;
            vec4 ray = uMirrorUnproject * vec4(at * 2.0 - 1.0, -1.0, 1.0), rayStep = uMirrorUnproject[2] * 2.0;
            float part = 0.0, weight = 0.0;
            for (int i = 0; i < 4; i++) {
              ivec2 o = ivec2(i & 1, i >> 1);
              float depth = texelFetch(tMirrorDepth, clamp(corner + o, ivec2(0), last), 0).x;
              // nothing there (a slit of the void seen between two stones): ask a little further out to that side
              if (depth >= 0.999999) depth = texelFetch(tMirrorDepth, clamp(corner + o + ivec2(o.x * 4 - 2, 0), ivec2(0), last), 0).x;
              vec4 hit = ray + rayStep * depth;
              bool found = depth < 0.999999 && hit.w > 1e-6;
              float toHit = found ? length(hit.xyz) / hit.w : toFloor + 200.0;
              float gone = clamp(toHit - toFloor, 0.0, 200.0);
              float p = gone / (toFloor + gone);                               // of the way from the floor to it, as the eye sees it
              float w = mix(1.0 - within.x, within.x, float(o.x)) * mix(1.0 - within.y, within.y, float(o.y)) / ((0.05 + p) * (0.05 + p));
              if (!found) w *= 1e-3;                                           // counts only if nothing else was found
              part += w * p;
              weight += w;
            }
            part /= max(weight, 1e-6);
            float behind = part * toFloor / max(1.0 - part, 5e-3);
            // the streak's own direction in the picture: toward the point straight over this one
            vec2 axis = (vMirrorUp.xy / max(vMirrorUp.w, 1e-4) - at) * uMirrorSize;
            float reach = length(axis);
            axis = (vMirrorUp.w > 0.0 && reach > 1e-4) ? axis / reach : vec2(0.0, 1.0);
            vec2 perp = vec2(axis.y, -axis.x);
            // the stone's relief and the slab's own lie bend the picture, by more the further off the mirrored thing is
            vec2 lie = (vec2(floorHash(floorSlab + 29.3), floorHash(floorSlab + 41.9)) - 0.5) * uTilt;
            vec2 bend = (stoneSlope * uRipple + lie) * 2.0 * part * uFocal;
            at += (perp * bend.x + axis * bend.y) * px;
            // the blur: as wide as the stone's roughness opens it over that distance, longer along the streak than across
            float across = uBlur * roughnessFactor * roughnessFactor * part * uFocal;
            float along = across * min(1.0 / max(facing, 0.05), uStretch);
            float lod = log2(max(across * 1.4, 1.0));
            float sum = 0.0;
            for (int i = 0; i < FLOOR_TAPS; i++) {
              float t = (float(i) + 0.5) / float(FLOOR_TAPS) * 2.0 - 1.0;
              float w = exp(-2.2 * t * t);
              float side = mod(float(i), 2.0) - 0.5;                           // a zigzag across: it smooths the picture's coarse levels
              seen += w * floorMirror(at + (axis * (t * along) + perp * (side * across)) * px, lod);
              sum += w;
            }
            seen /= sum;
            // the wide soft lobe: the same picture from far coarser levels, tighter near what stands on the floor
            float hazeLod = clamp(log2(max(0.1 * part * uFocal, 1.0)), 1.0, 5.5);
            vec2 step2 = axis * exp2(hazeLod) * 1.3 * px;
            wide = (2.0 * floorMirror(at, hazeLod) + floorMirror(at + step2, hazeLod) + floorMirror(at - step2, hazeLod)) * 0.25;
            // rougher stone gives more of the picture to the haze; so does distance, if the floor is told to fade
            float keep = 1.0 - clamp(uHaze * floorHazy * (0.3 + 2.8 * (stoneRough - 0.55)), 0.0, 1.0) * (1.0 - floorBrass);
            if (uFade > 0.0) keep *= exp(-0.6931 * behind / uFade);
            seen = seen * keep + wide * (1.0 - keep) * uSheen;
            seen = mix(vec3(dot(seen, vec3(0.2126, 0.7152, 0.0722))), seen, uColour);
            wide = mix(vec3(dot(wide, vec3(0.2126, 0.7152, 0.0722))), wide, uColour);
          }
          vec3 mirrored = seen * fresnel * uPolish * (1.0 - floorJoint) + wide * floorBevel * 0.5 * uPolish;
          outgoingLight = outgoingLight * (1.0 - uJointDark * floorJoint) + mirrored * mix(1.0, floorTone, 0.5);
        }
        #include <opaque_fragment>`;

/** Patches a `MeshStandardMaterial` shader program with polished honed-stone slabs and planar mirror reflections. */
export function patchPolishedFloorShader(shader: THREE.WebGLProgramParametersWithUniforms, uniforms: Record<string, THREE.IUniform>): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", VERT_COMMON)
    .replace("#include <project_vertex>", VERT_PROJECT);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", FRAG_COMMON)
    .replace("#include <map_fragment>", FRAG_MAP)
    .replace("#include <roughnessmap_fragment>", FRAG_ROUGH)
    .replace("#include <metalnessmap_fragment>", "float metalnessFactor = floorBrass;")
    .replace("#include <normal_fragment_maps>", FRAG_NORMAL)
    .replace("#include <lights_fragment_end>", FRAG_LIGHTS)
    .replace("#include <opaque_fragment>", FRAG_OPAQUE);
}
