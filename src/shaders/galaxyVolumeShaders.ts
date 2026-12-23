/**
 * Hybrid Volumetric Galactic Continuum & Beer-Lambert Filamentary Dust Shaders.
 *
 * Performance-first design:
 *   - Splits the ray into 3 exact analytical segments around the thin dust slab
 *     (|y| <= slabHalfH): near bulge halo (no noise), thin disk slab (10-14
 *     IGN-dithered steps using fast 2-octave 2D spiral-sheared ridged FBM * sech^2),
 *     and far bulge halo attenuated by the post-slab RGB transmittance.
 *   - Scale-invariant bulge normalization (1 / uBulgeRadius) prevents large bulges
 *     like Sombrero M104 from overexposing while keeping razor-sharp silicate dust.
 */

export const DISK_DUST_COMMON_GLSL = /* glsl */ `
  float hash21Dust(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2Dust(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21Dust(i);
    float b = hash21Dust(i + vec2(1.0, 0.0));
    float c = hash21Dust(i + vec2(0.0, 1.0));
    float d = hash21Dust(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  // Fast 2D Worley cellular edge-ridge web (produces cobwebby JWST MIRI skeletons & obsidian dust cavities)
  float worleyWeb2(vec2 p) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float md1 = 8.0;
    float md2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 cell = n + g;
        vec2 o = vec2(hash21Dust(cell), hash21Dust(cell + vec2(37.2, 17.9)));
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < md1) {
          md2 = md1;
          md1 = d;
        } else if (d < md2) {
          md2 = d;
        }
      }
    }
    float edgeDist = sqrt(md2) - sqrt(md1);
    return exp(-edgeDist * 5.8);
  }

  // High-frequency Worley-cellular + domain-warped 2D ridged spiral filaments
  float ridgedDust2(vec2 p) {
    vec2 warp = vec2(noise2Dust(p * 0.65 + vec2(3.7, -2.1)), noise2Dust(p * 0.65 + vec2(-5.2, 4.9))) - 0.5;
    vec2 pw = p + warp * 0.88;
    float cellWeb = worleyWeb2(pw * 1.15);
    float n1 = 1.0 - abs(noise2Dust(pw) * 2.0 - 1.0);
    vec2 p2 = vec2(pw.x * 0.80 - pw.y * 0.60, pw.x * 0.60 + pw.y * 0.80) * 2.35 + vec2(7.1, 15.9);
    float n2 = 1.0 - abs(noise2Dust(p2) * 2.0 - 1.0);
    float ridge = n1 * n1 * n1 * 0.55 + n2 * n2 * 0.45;
    return clamp(cellWeb * 0.54 + ridge * 0.58, 0.0, 1.0);
  }

  // Unwind XZ into co-rotating spiral coordinates (C-infinity smooth, zero +-pi seam)
  vec2 unwindSpiralXZ(vec2 xz, float pitchK, float barRadius, float patternAngle) {
    float r = length(xz);
    float twist = pitchK * log(1.0 + r / max(barRadius * 0.65, 2.2)) + patternAngle;
    float c = cos(twist);
    float s = sin(twist);
    return vec2(xz.x * c + xz.y * s, -xz.x * s + xz.y * c);
  }

  /**
   * Shared 2D disk dust column density [0..~3.5] in the galactic midplane.
   * morphologyMode: 0 = spiral, 1 = sombrero, 2 = ring, 3 = barred
   */
  float sampleDiskDustDensity(
    vec2 xz,
    float galaxyRadius,
    float barRadius,
    float numArms,
    float pitchK,
    float patternAngle,
    float morphologyMode
  ) {
    float r = length(xz);
    float rNorm = r / max(galaxyRadius, 1.0);
    if (rNorm > 1.06) return 0.0;

    float outerFade = smoothstep(1.06, 0.80, rNorm);

    // Sombrero M104: razor-sharp dense opaque silicate dust ring at r ~ 0.66..0.96 R
    if (morphologyMode > 0.5 && morphologyMode < 1.5) {
      float mainRing = exp(-pow((rNorm - 0.80) / 0.11, 2.0));
      float innerRim = exp(-pow((rNorm - 0.64) / 0.075, 2.0)) * 0.55;
      vec2 uxz = unwindSpiralXZ(xz, pitchK * 0.45, barRadius, patternAngle);
      float fil = ridgedDust2(uxz * 0.24 + vec2(2.3, -1.7));
      return (mainRing + innerRim) * (0.95 + 1.55 * fil) * outerFade * 2.85;
    }

    // Hoag's Ring: clean low-dust central gap with subtle dust inside outer blue ring
    if (morphologyMode > 1.5 && morphologyMode < 2.5) {
      float ringProfile = exp(-pow((rNorm - 0.65) / 0.10, 2.0));
      vec2 uxz = unwindSpiralXZ(xz, pitchK * 0.35, barRadius, patternAngle);
      float fil = ridgedDust2(uxz * 0.20);
      return ringProfile * fil * 0.65 * outerFade;
    }

    // Grand spiral, barred spiral, whirlpool, and quasar host:
    // Crisp dark filamentary lanes along inner spiral shock fronts + sheared radial spurs
    float theta = atan(xz.y, xz.x);
    float logTerm = pitchK * log(1.0 + r / max(barRadius * 0.65, 2.2));
    float spiralPhase = theta - logTerm - patternAngle;

    // Inner-edge shock dust lags slightly behind the bright blue star-forming ridge
    float laneWave = 0.5 + 0.5 * cos(numArms * (spiralPhase + 0.22));
    float sharpLane = pow(laneWave, 3.2);

    vec2 uxz = unwindSpiralXZ(xz, pitchK, barRadius, patternAngle);
    float filaments = ridgedDust2(uxz * 0.23 + vec2(1.4, -2.6));
    float spurTex = 1.0 - abs(noise2Dust(uxz * 0.42 + vec2(-5.3, 4.1)) * 2.0 - 1.0);
    float sharpFil = pow(filaments, 1.55);

    float innerCutoff = smoothstep(barRadius * 0.20, barRadius * 0.72, r);
    float radialEnv = exp(-rNorm * 1.25) * outerFade * innerCutoff;

    float barDust = 0.0;
    if (morphologyMode > 2.5) {
      float cb = cos(patternAngle);
      float sb = sin(patternAngle);
      vec2 barLocal = vec2(xz.x * cb + xz.y * sb, -xz.x * sb + xz.y * cb);
      float inBarX = smoothstep(barRadius * 1.45, barRadius * 0.30, abs(barLocal.x));
      float barLaneY = exp(-pow((abs(barLocal.y) - 0.85) / 0.65, 2.0));
      barDust = inBarX * barLaneY * (0.5 + 0.9 * sharpFil) * 1.15;
    }

    float spiralDust = radialEnv * (sharpLane * (0.65 + 1.95 * sharpFil) + 0.34 * spurTex * spurTex * sharpFil);
    return (spiralDust + barDust) * 1.85;
  }
`;

export const DISK_MAP_VERTEX_SHADER = /* glsl */ `
  varying vec2 vDiskUv;

  void main() {
    vDiskUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const DISK_MAP_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uGalaxyRadius;
  uniform float uBulgeRadius;
  uniform float uNumArms;
  uniform float uPitchK;
  uniform float uMorphologyMode;
  uniform float uMapDiameter;

  varying vec2 vDiskUv;

  ${DISK_DUST_COMMON_GLSL}

  void main() {
    vec2 coXZ = (vDiskUv - 0.5) * uMapDiameter;
    float r = length(coXZ);

    float dust2D = sampleDiskDustDensity(
      coXZ,
      uGalaxyRadius,
      uBulgeRadius,
      uNumArms,
      uPitchK,
      0.0,
      uMorphologyMode
    );
    float cloudTex = noise2Dust(coXZ * 0.24);
    float knotMask = smoothstep(0.58, 0.86, noise2Dust(coXZ * 0.38 + vec2(4.3, -2.9)));

    float theta = atan(coXZ.y, coXZ.x);
    float logTerm = uPitchK * log(1.0 + r / max(uBulgeRadius * 0.65, 2.2));
    float armWave = 0.5 + 0.5 * cos(uNumArms * (theta - logTerm));

    gl_FragColor = vec4(
      clamp(dust2D / 4.5, 0.0, 1.0),
      clamp(cloudTex, 0.0, 1.0),
      clamp(knotMask, 0.0, 1.0),
      clamp(armWave, 0.0, 1.0)
    );
  }
`;

export const GALAXY_VOLUME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const GALAXY_VOLUME_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec3 uBoxHalfExtents;
  uniform float uGalaxyRadius;
  uniform float uBulgeRadius;
  uniform float uBulgeRatio;
  uniform float uBarStrength;
  uniform float uDiskThickness;
  uniform float uNumArms;
  uniform float uPitchK;
  uniform float uPatternSpeed;
  uniform float uMorphologyMode;
  uniform float uDustOpacity;
  uniform float uNebulaIntensity;
  uniform vec3 uCoreColor;
  uniform vec3 uArmColor;
  uniform float uRaySteps;
  uniform float uCoreReveal;
  uniform float uSchwarzschildR;
  uniform float uBlackHoleBoundR;
  uniform float uInfraredBlend;
  uniform float uSplitX;
  uniform float uViewportWidth;
  uniform sampler2D uDiskMap;
  uniform float uHasDiskMap;
  uniform float uInvMapDiameter;

  varying vec3 vWorldPos;

  ${DISK_DUST_COMMON_GLSL}

  // Interleaved Gradient Noise for band-free low-step dithering
  float ign(vec2 pixel) {
    return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
  }

  // GLSL 1.00-safe sech^2(x) vertical density falloff
  float sech2(float x) {
    float e2 = exp(-2.0 * min(abs(x), 8.0));
    float d = 1.0 + e2;
    return (4.0 * e2) / (d * d);
  }

  // Scale-invariant golden ellipsoidal bulge + bar continuum (zero noise — ultra fast)
  vec3 evalBulgeEmission(vec3 p, float patternAngle, float bulgeFlatten) {
    float cb = cos(patternAngle);
    float sb = sin(patternAngle);
    vec2 rotXZ = vec2(p.x * cb + p.z * sb, -p.x * sb + p.z * cb);

    float barStretch = 1.0 + uBarStrength * 0.78;
    float barSquash = 1.0 - uBarStrength * 0.34;
    vec3 q = vec3(rotXZ.x / barStretch, p.y / bulgeFlatten, rotXZ.y / barSquash);

    float r = length(q);
    float rb = max(uBulgeRadius, 2.5);
    float u = r / rb;
    if (u > 3.6) return vec3(0.0);

    bool isSombrero = (uMorphologyMode > 0.5 && uMorphologyMode < 1.5);
    // Smooth de Vaucouleurs-inspired profile normalized by 1/rb so large bulges (M104) never blow out
    float nucleus = exp(-pow(u * 2.55, 0.82)) * 0.85;
    float innerBulge = exp(-u * 1.75) * 0.26;
    float outerHalo = exp(-u * 0.82) * (isSombrero ? 0.055 : 0.022);
    float haloCutoff = smoothstep(3.5, 2.1, u);

    float bulgeWeight = isSombrero ? 0.88 : (0.48 + uBulgeRatio * 1.15);
    float density = (nucleus + innerBulge + outerHalo) * haloCutoff * bulgeWeight / rb;

    vec3 hotCore = mix(uCoreColor, vec3(1.0, 0.90, 0.72), 0.45);
    vec3 outerGold = uCoreColor * vec3(1.0, 0.74, 0.46);
    vec3 col = mix(hotCore, outerGold, clamp(u * 0.65, 0.0, 1.0));

    return col * density * 0.42;
  }

  // Attenuate volumetric haze near and behind the black hole shadow during Core Dive
  float computeCoreClearMask(vec3 p, float t, float tClosest, float bhShadowHit) {
    if (uCoreReveal <= 0.005) return 1.0;
    float r = length(p);
    float innerClear = smoothstep(uBlackHoleBoundR * 0.45, uBlackHoleBoundR * 1.55, r);
    float behindShadow = (bhShadowHit > 0.0 && t > tClosest) ? (1.0 - bhShadowHit) : 1.0;
    return mix(1.0, innerClear * behindShadow, uCoreReveal);
  }

  // Integrate pure analytical golden bulge over a dust-free ray segment [t0, t1]
  vec3 integrateBulgeSegment(
    vec3 ro,
    vec3 rd,
    float t0,
    float t1,
    int steps,
    float dither,
    float patternAngle,
    float bulgeFlatten,
    float tClosest,
    float bhShadowHit
  ) {
    float len = t1 - t0;
    if (len <= 1e-4) return vec3(0.0);
    float dt = len / float(steps);
    vec3 accum = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      if (i >= steps) break;
      float t = t0 + (float(i) + dither) * dt;
      vec3 p = ro + rd * t;
      float clearMask = computeCoreClearMask(p, t, tClosest, bhShadowHit);
      float camFade = smoothstep(1.5, 8.0, t);
      accum += evalBulgeEmission(p, patternAngle, bulgeFlatten) * clearMask * camFade * dt;
    }
    return accum;
  }

  void main() {
    vec3 ro = cameraPosition;
    vec3 rd = normalize(vWorldPos - cameraPosition);

    // 1. Exact ray-box intersection (handles camera-inside-box cleanly, GLSL 1.00-safe)
    vec3 safeRd = vec3(
      abs(rd.x) < 1e-6 ? (rd.x < 0.0 ? -1e-6 : 1e-6) : rd.x,
      abs(rd.y) < 1e-6 ? (rd.y < 0.0 ? -1e-6 : 1e-6) : rd.y,
      abs(rd.z) < 1e-6 ? (rd.z < 0.0 ? -1e-6 : 1e-6) : rd.z
    );
    vec3 invRd = 1.0 / safeRd;
    vec3 tA = (-uBoxHalfExtents - ro) * invRd;
    vec3 tB = ( uBoxHalfExtents - ro) * invRd;
    vec3 tMinV = min(tA, tB);
    vec3 tMaxV = max(tA, tB);
    float tNear = max(max(tMinV.x, tMinV.y), max(tMinV.z, 0.0));
    float tFar = min(min(tMaxV.x, tMaxV.y), tMaxV.z);
    if (tNear >= tFar) discard;

    float patternAngle = uPatternSpeed * uTime;
    float patCos = cos(patternAngle);
    float patSin = sin(patternAngle);
    bool isSombrero = (uMorphologyMode > 0.5 && uMorphologyMode < 1.5);
    float bulgeFlatten = isSombrero ? 0.56 : 0.44;
    float dither = ign(gl_FragCoord.xy);

    float tClosest = -dot(ro, rd);
    float bhShadowHit = 0.0;
    if (uCoreReveal > 0.005 && tClosest > 0.0) {
      float impactR = length(ro + rd * tClosest);
      bhShadowHit = smoothstep(uSchwarzschildR * 2.95, uSchwarzschildR * 2.40, impactR);
    }

    float lumaTrans = 0.0;
    float effectiveIr =
      uSplitX >= 0.0
        ? smoothstep(
            uSplitX - 0.002,
            uSplitX + 0.002,
            gl_FragCoord.x / max(uViewportWidth, 1.0)
          )
        : uInfraredBlend;

    // 2. Exact ray intersection with the thin galactic disk/dust slab |y| <= slabHalfH
    float slabHalfH = isSombrero
      ? max(1.85, uDiskThickness * 1.45)
      : max(1.55, uDiskThickness * 1.35);
    bool hasSlab = false;
    float tSlab0 = tNear;
    float tSlab1 = tFar;

    if (abs(rd.y) < 1e-5) {
      hasSlab = abs(ro.y) <= slabHalfH;
    } else {
      float sA = (-slabHalfH - ro.y) / rd.y;
      float sB = ( slabHalfH - ro.y) / rd.y;
      tSlab0 = max(tNear, min(sA, sB));
      tSlab1 = min(tFar, max(sA, sB));
      hasSlab = tSlab1 > tSlab0 + 1e-4;
    }

    vec3 accumLight = vec3(0.0);
    vec3 transmittance = vec3(1.0);

    if (!hasSlab) {
      accumLight = integrateBulgeSegment(
        ro, rd, tNear, tFar, 6, dither, patternAngle, bulgeFlatten, tClosest, bhShadowHit
      );
    } else {
      // 3A. Near-side bulge halo (in front of dust slab — zero noise)
      if (tSlab0 > tNear + 1e-4) {
        accumLight += integrateBulgeSegment(
          ro, rd, tNear, tSlab0, 4, dither, patternAngle, bulgeFlatten, tClosest, bhShadowHit
        );
      }

      // 3B. Thin disk & filamentary dust slab march (10-14 dithered steps, 2D spiral ridged FBM)
      int slabSteps = int(clamp(uRaySteps, 8.0, 16.0));
      float slabLen = tSlab1 - tSlab0;
      float dt = slabLen / float(slabSteps);
      float dustScaleH = isSombrero ? max(0.45, uDiskThickness * 0.42) : max(0.32, uDiskThickness * 0.28);
      float diskScaleH = max(0.55, uDiskThickness * 0.48);

      for (int i = 0; i < 16; i++) {
        if (i >= slabSteps) break;
        if (max(transmittance.r, max(transmittance.g, transmittance.b)) < 0.015) break;

        float t = tSlab0 + (float(i) + dither) * dt;
        vec3 p = ro + rd * t;
        float r = length(p.xz);
        float rNorm = r / max(uGalaxyRadius, 1.0);

        float clearMask = computeCoreClearMask(p, t, tClosest, bhShadowHit);
        float camFade = smoothstep(1.5, 8.0, t);
        vec3 emit = evalBulgeEmission(p, patternAngle, bulgeFlatten);

        if (rNorm < 1.06) {
          float vertDisk = sech2(p.y / diskScaleH);
          float vertDust = sech2(p.y / dustScaleH);
          float outerFade = smoothstep(1.05, 0.72, rNorm);

          vec2 coXZ = vec2(p.x * patCos + p.z * patSin, -p.x * patSin + p.z * patCos);
          float dust2D = 0.0;
          float cloudTex = 0.5;
          float knotMask = 0.0;
          float armWave = 0.5;

          if (uHasDiskMap > 0.5) {
            vec2 dUv = clamp(coXZ * uInvMapDiameter + 0.5, 0.002, 0.998);
            vec4 dSample = texture2D(uDiskMap, dUv);
            dust2D = (uDustOpacity > 0.01 && vertDust > 0.01) ? dSample.r * 4.5 : 0.0;
            cloudTex = dSample.g;
            knotMask = dSample.b;
            armWave = dSample.a;

            // Zoom-adaptive procedural micro-detail: sharpens dust veins & gas filaments up close
            float closeDetail = smoothstep(42.0, 9.0, t);
            if (closeDetail > 0.01) {
              if (dust2D > 0.02) {
                float fineVein = ridgedDust2(coXZ * 0.78 + vec2(3.1, -4.7));
                dust2D *= mix(1.0, 0.56 + 0.96 * fineVein, closeDetail * 0.75);
              }
              float fineGas = noise2Dust(coXZ * 1.35 + vec2(-2.4, 5.2));
              cloudTex = mix(cloudTex, clamp(cloudTex * 0.65 + fineGas * 0.55, 0.0, 1.0), closeDetail * 0.6);
              knotMask = mix(knotMask, smoothstep(0.46, 0.84, knotMask * 0.65 + fineGas * 0.45), closeDetail * 0.5);
            }
          } else {
            if (uDustOpacity > 0.01 && vertDust > 0.01) {
              dust2D = sampleDiskDustDensity(
                p.xz,
                uGalaxyRadius,
                uBulgeRadius,
                uNumArms,
                uPitchK,
                patternAngle,
                uMorphologyMode
              );
            }
            cloudTex = noise2Dust(coXZ * 0.24);
            knotMask = smoothstep(0.58, 0.86, noise2Dust(coXZ * 0.38 + vec2(4.3, -2.9)));
            float theta = atan(p.z, p.x);
            float logTerm = uPitchK * log(1.0 + r / max(uBulgeRadius * 0.65, 2.2));
            armWave = 0.5 + 0.5 * cos(uNumArms * (theta - logTerm - patternAngle));
          }

          // Subtle diffuse unresolved stellar disk & spiral continuum (avoids milky airbrushed look)
          float diskBase = exp(-rNorm * 1.72) * outerFade * vertDisk;
          float armMod = 1.0;
          float hiiSignal = 0.0;

          if (isSombrero) {
            float rim = exp(-pow((rNorm - 0.74) / 0.14, 2.0));
            diskBase = (diskBase * 0.18 + rim * 0.50 * vertDisk) * outerFade;
          } else if (uMorphologyMode > 1.5 && uMorphologyMode < 2.5) {
            float ring = exp(-pow((rNorm - 0.66) / 0.095, 2.0));
            diskBase = ring * 0.48 * vertDisk * outerFade;
            hiiSignal = ring * 0.36 * knotMask * vertDisk;
          } else {
            float ridge = pow(armWave, 2.8);
            float clump = 0.40 + 0.88 * cloudTex;
            armMod = 0.10 + 1.38 * ridge * clump;
            hiiSignal = pow(armWave, 7.0) * exp(-rNorm * 1.30) * vertDisk * outerFade * knotMask * (0.45 + 0.75 * cloudTex);
          }

          // Suppress diffuse self-emission where dense optical dust sits so dark lanes stay crisp
          float opticalDustSuppress = mix(1.0 / (1.0 + dust2D * 1.35), 1.0, effectiveIr);
          vec3 armTint = mix(uArmColor, uArmColor * vec3(0.86, 0.96, 1.12), (1.0 - effectiveIr) * 0.65);
          vec3 diskCol = mix(uCoreColor * vec3(1.0, 0.85, 0.65), armTint, smoothstep(0.14, 0.56, rNorm));
          vec3 irDiskCol = mix(vec3(0.88, 0.36, 0.10), vec3(0.62, 0.78, 1.0), smoothstep(0.20, 0.72, rNorm) * 0.55);
          diskCol = mix(diskCol, irDiskCol, effectiveIr * 0.65);
          emit += diskCol * diskBase * armMod * opticalDustSuppress * (0.020 + 0.030 * uNebulaIntensity);

          // Optical: localized H-alpha crimson-magenta knots; JWST Mid-IR: ionized star-forming hot spots
          vec3 hiiCol = mix(vec3(1.0, 0.05, 0.26), vec3(1.0, 0.44, 0.12), effectiveIr);
          emit += hiiCol * hiiSignal * opticalDustSuppress * 0.088 * uNebulaIntensity;

          // JWST Mid-IR PAH skeleton webs + Optical forward-scattered dust rim illumination
          if (dust2D > 1e-4) {
            if (effectiveIr < 0.995) {
              // Crisp starlight rimming along edges of velvety obsidian dust veins
              float rimEdge = smoothstep(0.16, 1.05, dust2D) * exp(-dust2D * 0.72);
              float coreLit = exp(-rNorm * 2.45) * 0.68 + 0.24 * armWave;
              vec3 rimTint = mix(vec3(0.42, 0.60, 0.95), vec3(1.0, 0.58, 0.24), exp(-rNorm * 2.1));
              emit += rimTint * rimEdge * coreLit * vertDust * uDustOpacity * (1.0 - effectiveIr) * 0.036;
            }
            if (effectiveIr > 0.005) {
              // High-contrast MIRI spiderweb PAH skeletons (dark cavities between incandescent fiery amber-crimson filaments)
              float pahFil = pow(clamp(dust2D * 0.76, 0.0, 1.8), 1.85);
              vec3 pahCol = mix(vec3(0.56, 0.020, 0.004), vec3(1.0, 0.36, 0.025), clamp(pahFil * 0.74, 0.0, 1.0));
              float pahGain = isSombrero ? 0.145 : 0.125;
              emit += pahCol * pahFil * vertDust * uDustOpacity * effectiveIr * pahGain;
            }

            // Optical Beer-Lambert dust extinction fades toward IR transparency under JWST filter
            float dustGain = isSombrero ? 0.92 : 0.68;
            float dustSigma = dust2D * vertDust * uDustOpacity * dustGain;
            vec3 opticalExt = exp(-dustSigma * dt * vec3(0.72, 1.0, 1.38));
            vec3 irExt = exp(-dustSigma * dt * vec3(0.08, 0.12, 0.18));
            vec3 stepExt = mix(opticalExt, irExt, effectiveIr);

            vec3 absorbedEmit = emit * clearMask * camFade * dt * mix(vec3(1.0), stepExt, 0.50);
            accumLight += transmittance * absorbedEmit;
            transmittance *= stepExt;
            continue;
          }
        }

        accumLight += transmittance * emit * clearMask * camFade * dt;
      }

      // 3C. Far-side bulge halo (silhouetted razor-sharply behind the dark dust ring!)
      if (tFar > tSlab1 + 1e-4 && max(transmittance.r, max(transmittance.g, transmittance.b)) > 0.01) {
        vec3 farBulge = integrateBulgeSegment(
          ro, rd, tSlab1, tFar, 4, dither, patternAngle, bulgeFlatten, tClosest, bhShadowHit
        );
        accumLight += transmittance * farBulge;
      }
    }

    lumaTrans = dot(transmittance, vec3(0.299, 0.587, 0.114));
    float alpha = clamp(1.0 - lumaTrans, 0.0, 1.0);
    float maxEmit = max(accumLight.r, max(accumLight.g, accumLight.b));
    if (alpha < 0.002 && maxEmit < 0.001) discard;

    gl_FragColor = vec4(accumLight, alpha);
  }
`;
