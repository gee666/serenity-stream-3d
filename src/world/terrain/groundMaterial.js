// Ground material: MeshStandardMaterial + onBeforeCompile.
// Blends river bed (silt, gravel, sand, pale stones), wet waterline, damp earth
// and moss, meadow, forest floor, rock and distant forest canopy by height,
// slope, shore distance and noise. World-space / triplanar detail with a
// derivative bump so it holds up in first person.
import * as THREE from 'three';

export const GROUND_GLSL = /* glsl */ `
uniform sampler2D uDetail;
uniform sampler2D uNoise;
uniform float uWetness;
uniform float uNight;
uniform vec3 uTintLand;
uniform vec3 uTintSand;
varying vec3 vGPos;
varying vec3 vGNrm;
varying float vShore;

vec3 gBump(vec3 pos, vec3 n, float h){
  vec3 sx = dFdx(pos), sy = dFdy(pos);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec2 dh = vec2(dFdx(h), dFdy(h));
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - g);
}
vec2 gRot(vec2 p){ return mat2(.8, -.6, .6, .8) * p; }
`;

const VERT_PARS = /* glsl */ `
attribute float aShore;
varying vec3 vGPos;
varying vec3 vGNrm;
varying float vShore;
`;

// Writes: vec3 gAlb; float gRough; float gH (bump height, metres).
const FRAG_SURFACE = /* glsl */ `
  vec3 P = vGPos;
  vec3 Ng = normalize(vGNrm);
  float sd = vShore;
  float camDist = length(P - cameraPosition);
  float slope = 1. - Ng.y;
  vec4 nA = texture2D(uNoise, P.xz * (1. / 37.));
  vec4 nB = texture2D(uNoise, P.xz * (1. / 151.) + .37);
  vec4 nC = texture2D(uNoise, gRot(P.xz) * (1. / 6.3) + .71);
  vec4 g1 = texture2D(uDetail, P.xz * (1. / 1.15));
  vec4 g2 = texture2D(uDetail, gRot(P.xz) * (1. / 3.9) + .5);
  vec4 g3 = texture2D(uDetail, gRot(gRot(P.xz)) * (1. / 0.47) + .2);
  vec3 bw = pow(abs(Ng), vec3(4.)); bw /= dot(bw, vec3(1.));
  vec4 rk = texture2D(uDetail, P.zy * (1. / 5.3)) * bw.x + texture2D(uDetail, P.xz * (1. / 5.3) + .5) * bw.y
          + texture2D(uDetail, P.xy * (1. / 5.3) + .25) * bw.z;
  vec4 rk2 = texture2D(uDetail, P.zy * (1. / 1.7) + .6) * bw.x + texture2D(uDetail, P.xz * (1. / 1.7) + .1) * bw.y
           + texture2D(uDetail, P.xy * (1. / 1.7) + .8) * bw.z;
  float macro = nB.r * .6 + nA.g * .4;

  // ---------- river bed: loose stones scattered over a sand / fine-gravel matrix ----------
  float depth = max(-P.y, 0.);
  // matrix: fine gravel speckle (g3 = 3 cm cells) blended with sand
  vec3 fineC = mix(vec3(.16, .14, .105), vec3(.25, .215, .16), g3.g) * (.8 + .2 * g3.r);
  vec3 sandC = mix(vec3(.20, .172, .125), vec3(.27, .235, .17), g3.a) * (.85 + .3 * nC.b);
  float sandW = smoothstep(.45, .65, nA.r * .7 + nC.g * .3 + smoothstep(-1.5, 0., sd) * .12 - smoothstep(1.6, 2.6, depth) * .2);
  vec3 matrixC = mix(fineC, sandC, sandW);
  float rip = sin(dot(P.xz, vec2(.35, 2.6)) + nC.r * 6.) * .5 + .5;
  float hMat = mix(g3.r * .008, rip * .012 + g3.a * .004, sandW);
  // gravel stones (8 cm): presence by random cell value, density by noise
  float gDens = mix(.55, .12, sandW) * (.5 + .6 * nC.g);
  float gOn = step(1. - gDens, fract(g1.g * 3.7)) * smoothstep(.04, .3, g1.r);
  vec3 gravelC = mix(vec3(.10, .092, .075), vec3(.26, .235, .19), fract(g1.g * 11.3));
  gravelC = mix(gravelC, gravelC * vec3(1.12, .95, .8), step(.72, fract(g1.g * 5.1)));
  gravelC *= .6 + .4 * g1.r;
  // cobbles (28 cm) and the odd pale stone
  float cobDens = smoothstep(.4, .8, nA.b * .5 + nC.r * .5) * mix(.38, .06, sandW);
  float cOn = step(1. - cobDens, fract(g2.g * 2.9)) * smoothstep(.05, .35, g2.r);
  vec3 cobC = mix(vec3(.11, .105, .095), vec3(.28, .255, .205), fract(g2.g * 7.7));
  float pale = step(.86, fract(g2.g * 4.3)) * smoothstep(.3, .6, nC.g);
  cobC = mix(cobC, vec3(.50, .48, .43), pale);
  cobC *= .55 + .45 * g2.r;
  vec3 bed = mix(matrixC, gravelC, gOn);
  float hBed = mix(hMat, g1.r * .03, gOn);
  bed = mix(bed, cobC, cOn);
  hBed = mix(hBed, g2.r * .08, cOn);
  // dark silt settles in the deep channel, stones poke through
  vec3 siltC = mix(vec3(.045, .042, .03), vec3(.075, .068, .045), nC.b);
  float siltW = smoothstep(1.3, 2.4, depth + (nA.g - .5) * 1.4) * .85 * (1. - cOn * .6) * (1. - pale * .7);
  bed = mix(bed, siltC, siltW);
  hBed *= 1. - siltW * .7;

  // ---------- waterline: wet sand + pebbles ----------
  float pebMask = smoothstep(.45, .65, nC.r * .55 + nA.b * .45 + smoothstep(.8, -.3, sd) * .12);
  float bOn = step(1. - (.2 + .6 * pebMask), fract(g1.g * 3.7)) * smoothstep(.04, .3, g1.r);
  float bCob = step(1. - .3 * pebMask, fract(g2.g * 2.9)) * smoothstep(.05, .35, g2.r);
  vec3 beach = mix(sandC, fineC, pebMask * .5);
  float hBeach = mix(rip * .004 + g3.a * .006, g3.r * .008, pebMask * .5);
  beach = mix(beach, gravelC, bOn); hBeach = mix(hBeach, g1.r * .03, bOn);
  beach = mix(beach, cobC, bCob); hBeach = mix(hBeach, g2.r * .08, bCob);

  // ---------- land ----------
  vec3 earthC = mix(vec3(.085, .06, .04), vec3(.14, .10, .065), nC.b) * (.75 + .5 * g3.a);
  vec3 mossC = mix(vec3(.04, .07, .02), vec3(.09, .12, .03), nC.g) * (.8 + .4 * g3.a);
  float mossW = smoothstep(.4, .65, nA.g * .6 + g2.b * .4);
  vec3 damp = mix(earthC, mossC, mossW);
  // meadow: large patch colour variation
  vec3 grassA = vec3(.062, .100, .030);   // lush
  vec3 grassB = vec3(.135, .135, .055);   // sun-dried yellow-green
  vec3 grassC = vec3(.042, .072, .042);   // cool dark
  vec3 grassD = vec3(.090, .120, .036);   // fresh
  vec3 meadow = mix(grassA, grassB, smoothstep(.45, .72, nA.r));
  meadow = mix(meadow, grassC, smoothstep(.5, .75, nB.g) * .8);
  meadow = mix(meadow, grassD, smoothstep(.55, .8, nC.r) * .5);
  float blades = g3.a * .6 + g1.a * .4;
  meadow *= .62 + .7 * blades;
  // mid-scale clumps and tussocks (breaks the lawn look)
  vec4 nD = texture2D(uNoise, gRot(P.xz) * (1. / 1.9) + .13);
  meadow *= .78 + .45 * nD.r * nC.g + .15 * (nD.g - .5);
  meadow = mix(meadow, meadow * vec3(1.35, 1.2, .75), smoothstep(.62, .8, nD.b * .6 + nC.r * .4) * .5);
  meadow = mix(meadow, vec3(.035, .05, .025), smoothstep(.7, .85, nD.a * .5 + nC.g * .5) * .45);
  // bare earth patches + clover-ish flecks
  meadow = mix(meadow, earthC * 1.05, smoothstep(.72, .85, nC.b * .7 + nA.b * .3) * .7);
  float hMeadow = blades * .02 + nD.r * .05;

  vec3 forestC = mix(vec3(.06, .045, .028), vec3(.10, .075, .042), g2.a) * (.75 + .5 * nC.r);
  forestC = mix(forestC, mossC * .9, smoothstep(.55, .75, nA.b) * .5);
  float hForest = g2.a * .03 + g1.a * .01;

  vec3 rockC = mix(vec3(.13, .125, .115), vec3(.27, .26, .24), rk.b);
  rockC *= .7 + .4 * rk2.b;
  rockC = mix(rockC, rockC * vec3(.9, 1.0, .75) + vec3(.02, .03, .0), smoothstep(.55, .75, nC.r) * .6); // lichen
  rockC = mix(rockC, mossC, smoothstep(.15, .0, slope - .55) * .5 * mossW);
  float hRock = rk.b * .18 + rk2.b * .05;

  // forested slopes: clumpy crowns (triplanar noise), conifer / deciduous patches
  // tree crowns = Voronoi domes of the detail map at ~6 m (14 cells per 83 m tile), two rotated layers
  vec2 cp1 = P.xz + P.y * vec2(.35, .2);
  vec4 cq = texture2D(uDetail, cp1 * (1. / 57.));
  vec4 cq2 = texture2D(uDetail, gRot(cp1) * (1. / 43.) + .37);
  float cSel = step(.5, nC.a * .5 + nA.r * .5);
  float crown = mix(cq.r, cq2.r, cSel);
  crown = mix(crown, nC.b * .6 + cq.a * .4, .5);
  float cid = mix(cq.g, cq2.g, cSel);
  float decid = smoothstep(.5, .7, nB.r * .6 + nA.g * .4 + (cid - .5) * .25);
  vec3 conifer = mix(vec3(.016, .028, .016), vec3(.030, .046, .024), crown) * (.85 + .3 * cid);
  vec3 broad = mix(vec3(.03, .046, .02), vec3(.058, .076, .03), crown) * (.8 + .4 * fract(cid * 5.3));
  vec3 canopy = mix(conifer, broad, decid);
  canopy = mix(canopy, canopy * vec3(1.6, 1.25, .7), smoothstep(.7, .85, nA.b) * .35 * decid); // autumn-ish tints
  float hCan = crown * .32;

  // weights along the cross-section
  float nEdge = (nA.g - .5) * 3. + (nC.b - .5) * 1.2;
  vec3 land = beach;
  float hLand = hBeach;
  float tDamp = smoothstep(.6, 1.8, sd + nEdge * .4);
  land = mix(land, damp, tDamp); hLand = mix(hLand, g3.a * .01 + g2.b * .01, tDamp);
  float tGrass = smoothstep(2., 4.2, sd + nEdge);
  land = mix(land, meadow, tGrass); hLand = mix(hLand, hMeadow, tGrass);
  float tForest = smoothstep(14., 22., sd + nEdge * 2.5 + (macro - .5) * 8.);
  float sl = smoothstep(.22, .42, slope + (nC.r - .5) * .15);
  float tF = max(tForest, sl * smoothstep(2.5, 5., sd));
  land = mix(land, forestC, tF); hLand = mix(hLand, hForest, tF);
  float tRock = smoothstep(.5, .68, slope + (rk.b - .5) * .35 + (nA.a - .5) * .2) * smoothstep(.5, 2., sd);
  land = mix(land, rockC, tRock); hLand = mix(hLand, hRock, tRock);
  float tCan = smoothstep(15., 26., sd + nEdge * 3. + (macro - .5) * 10.) * smoothstep(8., 22., camDist) * (1. - tRock * .7);
  land = mix(land, canopy, tCan);

  // shore band: the bed blends into the beach over the last metre of water
  float tBeach = smoothstep(-1.2, -0.25, sd);
  gAlb = sd < 0. ? mix(bed, beach, tBeach) : land;
  gH = sd < 0. ? mix(hBed, hBeach, tBeach) : hLand;
  gRough = .92 - tRock * .1 + tCan * .08;

  // wet: below the water, the waterline band, rain
  float wetBand = 1. - smoothstep(.12, .27 + (nC.g - .5) * .08, P.y);
  float wet = max(wetBand, uWetness * (1. - tCan * .5));
  gAlb *= mix(1., .58, wetBand);
  gAlb *= mix(1., .7, uWetness * (1. - wetBand));
  gRough = mix(gRough, .5 + pebMask * .1, wetBand * smoothstep(-.3, .05, P.y));
  gRough = mix(gRough, .42 + tGrass * .25, uWetness * (1. - wetBand));
  gRough = P.y < -.3 ? .6 : gRough;

  // vegetation and dry soil scatter little specular; wet surfaces keep full Fresnel
  gSpec = mix(mix(.25, .6, tRock), 1., max(wetBand, uWetness * .8));
  gSpec = sd < 0. ? 1. : gSpec;
  // mild palette tint
  gAlb *= sd < .8 ? uTintSand : uTintLand;
  gH *= 1. - smoothstep(22., 70., camDist);
  gH += (sd > 0. ? tCan : 0.) * hCan * (1. - smoothstep(250., 500., camDist));
`;

/**
 * @param {object} ctx module ctx
 * @param {THREE.Texture} detailTex from makeDetailTexture()
 */
export function createGroundMaterial(ctx, detailTex) {
  const U = ctx.env.uniforms;
  const shared = {
    uDetail: { value: detailTex },
    uTintLand: { value: new THREE.Color(1, 1, 1) },
    uTintSand: { value: new THREE.Color(1, 1, 1) },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.name = 'terrainGround';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetail = shared.uDetail;
    shader.uniforms.uNoise = U.uNoise;
    shader.uniforms.uWetness = U.uWetness;
    shader.uniforms.uNight = U.uNight;
    shader.uniforms.uTintLand = shared.uTintLand;
    shader.uniforms.uTintSand = shared.uTintSand;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  vGPos = (modelMatrix * vec4(transformed, 1.)).xyz;
  vGNrm = normalize(mat3(modelMatrix) * objectNormal);
  vShore = aShore;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GROUND_GLSL)
      .replace('#include <map_fragment>', `vec3 gAlb; float gRough; float gH; float gSpec;
${FRAG_SURFACE}
  diffuseColor.rgb = gAlb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  material.specularColor *= gSpec; material.specularColorBlended *= gSpec; material.specularF90 = gSpec;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = gBump(-vViewPosition, normal, gH);`);
  };
  mat.customProgramCacheKey = () => 'terrainGround1';
  return { material: mat, uniforms: shared };
}

const tmpC = new THREE.Color();
/** Per-frame tint from the sim palette (mild, about 18%). */
export function updateGroundTint(shared, pal) {
  const t = (dst, src, amt) => {
    tmpC.copy(src);
    const l = tmpC.r * 0.2126 + tmpC.g * 0.7152 + tmpC.b * 0.0722;
    if (l > 1e-4) tmpC.multiplyScalar(1 / l); else tmpC.setRGB(1, 1, 1);
    tmpC.r = Math.min(1.6, tmpC.r); tmpC.g = Math.min(1.6, tmpC.g); tmpC.b = Math.min(1.6, tmpC.b);
    dst.setRGB(1, 1, 1).lerp(tmpC, amt);
  };
  t(shared.uTintLand.value, pal.bankNear, 0.16);
  t(shared.uTintSand.value, pal.sand, 0.14);
}
