import { DISK_DUST_COMMON_GLSL } from './galaxyVolumeShaders';

const ORBIT_VERTEX_COMMON = /* glsl */ `
  attribute float aOrbitRadius;
  attribute float aBaseAngle;
  attribute float aElevation;
  attribute float aOrbitSpeed;
  attribute float aArmPhase;
  attribute float aDensityWaveAmp;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aBrightness;
  attribute float aTwinkle;
  attribute float aSpike;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uNumArms;
  uniform float uPitchK;
  uniform float uBarRadius;
  uniform float uPatternSpeed;
  uniform float uDensityWaveStrength;
  uniform float uTwinkleEnabled;
  uniform float uSpikesEnabled;
  uniform float uPointScale;
  uniform float uBrightnessScale;
  uniform float uCoreExposure;
  uniform float uGalaxyRadius;
  uniform float uDiskThickness;
  uniform float uMorphologyMode;
  uniform float uDustOpacity;
  uniform float uInfraredBlend;
  uniform sampler2D uDiskMap;
  uniform float uHasVertexDiskMap;
  uniform float uInvMapDiameter;

  varying vec3 vColor;
  varying float vBrightness;
  varying float vSpike;
  varying float vTwinkle;

  ${DISK_DUST_COMMON_GLSL}

  vec3 computeGalacticPosition(out float shockBoost) {
    float diffAngle = aBaseAngle + aOrbitSpeed * uTime;
    float ridgeAtZero =
      aArmPhase +
      uPitchK * log(1.0 + aOrbitRadius / max(uBarRadius * 0.65, 2.2));
    float waveAngle = ridgeAtZero + uPatternSpeed * uTime;

    float waveDelta = sin(uNumArms * (diffAngle - waveAngle));
    float baseOffset = aBaseAngle - ridgeAtZero;
    float lockedAngle =
      waveAngle +
      baseOffset * 0.48 +
      0.14 * sin(aOrbitSpeed * uTime + aArmPhase);

    float lockBlend = clamp(uDensityWaveStrength, 0.0, 1.0) * aDensityWaveAmp;
    float angle = mix(
      diffAngle - 0.14 * uDensityWaveStrength * aDensityWaveAmp * waveDelta,
      lockedAngle,
      lockBlend * 0.85
    );

    float waveCos = cos(uNumArms * (angle - waveAngle));
    float radialBreath = 1.0 - 0.045 * uDensityWaveStrength * aDensityWaveAmp * waveCos;
    float r = aOrbitRadius * radialBreath;

    shockBoost = 1.0 + 0.18 * max(waveCos, 0.0) * aDensityWaveAmp * clamp(uDensityWaveStrength, 0.0, 1.0);
    return vec3(cos(angle) * r, aElevation, sin(angle) * r);
  }

  /**
   * Exact analytical ray-midplane (y = 0) intersection + local dust column
   * extinction with interstellar reddening (A_B > A_V > A_R).
   * In JWST Infrared mode (uInfraredBlend -> 1.0), dust becomes largely transparent,
   * unveiling stars hidden inside dark optical lanes.
   */
  vec3 computeStarDustExtinction(vec3 worldPos) {
    if (uDustOpacity <= 0.01) return vec3(1.0);

    float patternAngle = uPatternSpeed * uTime;
    float cosP = cos(patternAngle);
    float sinP = sin(patternAngle);
    float dustScaleH = max(0.32, uDiskThickness * 0.28);
    vec3 toStar = worldPos - cameraPosition;
    float rayLen = max(length(toStar), 1e-4);
    float absSinElev = max(abs(toStar.y) / rayLen, 0.16);
    float secantPath = clamp(1.0 / absSinElev, 1.0, 5.2);

    float tau = 0.0;

    // 1. Exact ray-plane crossing at y = 0 when camera and star lie on opposite sides
    if (cameraPosition.y * worldPos.y < 0.0) {
      float tHit = -cameraPosition.y / (worldPos.y - cameraPosition.y);
      vec2 hitXZ = mix(cameraPosition.xz, worldPos.xz, tHit);
      float hitDust = 0.0;
      if (uHasVertexDiskMap > 0.5) {
        vec2 coHit = vec2(hitXZ.x * cosP + hitXZ.y * sinP, -hitXZ.x * sinP + hitXZ.y * cosP);
        hitDust = texture2D(uDiskMap, clamp(coHit * uInvMapDiameter + 0.5, 0.002, 0.998)).r * 4.5;
      } else {
        hitDust = sampleDiskDustDensity(
          hitXZ,
          uGalaxyRadius,
          uBarRadius,
          uNumArms,
          uPitchK,
          patternAngle,
          uMorphologyMode
        );
      }
      tau += hitDust * dustScaleH * 0.72 * secantPath;
    }

    // 2. Local embedding dust at the star's own position (for stars inside the dust layer)
    float localVert = exp(-pow(worldPos.y / (dustScaleH * 1.45), 2.0));
    if (localVert > 0.02) {
      float localDust = 0.0;
      if (uHasVertexDiskMap > 0.5) {
        vec2 coLocal = vec2(
          worldPos.x * cosP + worldPos.z * sinP,
          -worldPos.x * sinP + worldPos.z * cosP
        );
        localDust = texture2D(uDiskMap, clamp(coLocal * uInvMapDiameter + 0.5, 0.002, 0.998)).r * 4.5;
      } else {
        localDust = sampleDiskDustDensity(
          worldPos.xz,
          uGalaxyRadius,
          uBarRadius,
          uNumArms,
          uPitchK,
          patternAngle,
          uMorphologyMode
        );
      }
      float farBias = (cameraPosition.y * worldPos.y < 0.0) ? 0.65 : 0.28;
      tau += localDust * localVert * dustScaleH * farBias * min(secantPath, 3.0);
    }

    vec3 opticalTrans = exp(-tau * uDustOpacity * vec3(0.72, 1.0, 1.38));
    vec3 irTrans = exp(-tau * uDustOpacity * vec3(0.08, 0.12, 0.18));
    return mix(opticalTrans, irTrans, uInfraredBlend);
  }
`;

export const STAR_VERTEX_SHADER = /* glsl */ `
  ${ORBIT_VERTEX_COMMON}

  void main() {
    float shockBoost;
    vec3 worldPos = computeGalacticPosition(shockBoost);

    vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(-mvPosition.z, 1.1);
    float twinkle = mix(
      1.0,
      0.88 + 0.12 * sin(uTime * 2.4 + aTwinkle),
      uTwinkleEnabled
    );

    float depthAtten = clamp(1.22 - dist / 280.0, 0.42, 1.16);
    float coreAdapt = mix(uCoreExposure, 1.0, smoothstep(6.0, 26.0, aOrbitRadius));

    vec3 dustTrans = computeStarDustExtinction(worldPos);
    // Embedded young star clusters shine brighter in JWST mid-infrared once dust lifts
    vec3 irTint = mix(aColor, mix(aColor, vec3(1.0, 0.62, 0.34), 0.38), uInfraredBlend);

    vColor = irTint * dustTrans;
    vBrightness =
      aBrightness *
      twinkle *
      shockBoost *
      depthAtten *
      uBrightnessScale *
      coreAdapt *
      (1.0 + 0.18 * uInfraredBlend);
    vSpike = aSpike;
    vTwinkle = aTwinkle;

    float sizeFactor = aSize * uPixelRatio * uPointScale * (114.0 / dist);
    float maxPt = aSpike > 0.05 ? 30.0 : 12.0;
    gl_PointSize = clamp(sizeFactor, 1.05, maxPt);
  }
`;

export const STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uSpikesEnabled;
  uniform float uInfraredBlend;

  varying vec3 vColor;
  varying float vBrightness;
  varying float vSpike;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float edgeFade = smoothstep(0.5, 0.20, d);
    float core = exp(-d * d * 56.0);
    float halo = exp(-d * 10.5) * 0.42;

    float spikes = 0.0;
    if (vSpike > 0.05 && uSpikesEnabled > 0.5) {
      // 4-point Hubble spikes -> 6-point JWST hexagonal primary-mirror spikes
      float h4 =
        exp(-abs(uv.y) * 44.0) * exp(-abs(uv.x) * 6.0) +
        exp(-abs(uv.x) * 44.0) * exp(-abs(uv.y) * 6.0);
      vec2 r60 = vec2(uv.x * 0.5 - uv.y * 0.8660254, uv.x * 0.8660254 + uv.y * 0.5);
      vec2 r120 = vec2(uv.x * 0.5 + uv.y * 0.8660254, -uv.x * 0.8660254 + uv.y * 0.5);
      float j6 =
        (exp(-abs(uv.x) * 48.0) * exp(-abs(uv.y) * 5.8) +
         exp(-abs(r60.x) * 48.0) * exp(-abs(r60.y) * 5.8) +
         exp(-abs(r120.x) * 48.0) * exp(-abs(r120.y) * 5.8)) *
        0.78;
      spikes = mix(h4, j6, uInfraredBlend) * vSpike * (0.92 + 0.35 * uInfraredBlend);
    }

    float intensity = (core * 1.75 + halo + spikes) * edgeFade * vBrightness;
    vec3 finalColor = mix(vColor, vec3(1.0), smoothstep(0.72, 1.0, core) * 0.22);
    gl_FragColor = vec4(finalColor * min(intensity, 2.2), clamp(intensity, 0.0, 1.0));
  }
`;

export const NEBULA_VERTEX_SHADER = /* glsl */ `
  ${ORBIT_VERTEX_COMMON}

  void main() {
    float shockBoost;
    vec3 worldPos = computeGalacticPosition(shockBoost);

    vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(-mvPosition.z, 2.0);
    float coreAdapt = mix(uCoreExposure * 0.25, 1.0, smoothstep(7.0, 26.0, aOrbitRadius));
    vec3 dustTrans = computeStarDustExtinction(worldPos);
    // In JWST infrared, H-II & reflection knots shift into intense fiery amber-red PAH hot-spots
    vec3 irColor = mix(aColor, vec3(1.0, 0.28, 0.05), uInfraredBlend * 0.82);

    vColor = irColor * mix(vec3(1.0), dustTrans, 0.72);
    vBrightness =
      aBrightness *
      shockBoost *
      uBrightnessScale *
      coreAdapt *
      smoothstep(5.5, 22.0, dist);
    vSpike = 0.0;
    vTwinkle = aTwinkle;

    float sizeFactor = aSize * uPixelRatio * uPointScale * (96.0 / dist);
    gl_PointSize = clamp(sizeFactor, 2.2, 44.0);
  }
`;

export const NEBULA_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vBrightness;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float angle = atan(uv.y, uv.x);
    float wisp = 0.78 + 0.22 * sin(angle * 3.0 + vTwinkle) * cos(d * 11.0 - vTwinkle);
    float coreKnot = exp(-d * d * 24.0) * 0.85;
    float softCloud = exp(-d * d * 10.5) * 0.45;
    float falloff = (coreKnot + softCloud) * smoothstep(0.5, 0.14, d);
    float alpha = falloff * wisp * vBrightness;

    gl_FragColor = vec4(vColor * alpha * 1.45, clamp(alpha, 0.0, 1.0));
  }
`;

export const DUST_VERTEX_SHADER = /* glsl */ `
  ${ORBIT_VERTEX_COMMON}

  void main() {
    float shockBoost;
    vec3 worldPos = computeGalacticPosition(shockBoost);

    vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(-mvPosition.z, 2.0);
    vColor = aColor;
    vBrightness = aBrightness * uBrightnessScale * smoothstep(4.5, 18.0, dist);
    vSpike = 0.0;
    vTwinkle = aTwinkle;

    float sizeFactor = aSize * uPixelRatio * uPointScale * (95.0 / dist);
    gl_PointSize = clamp(sizeFactor, 2.0, 42.0);
  }
`;

export const DUST_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vBrightness;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float wisp = 0.82 + 0.18 * sin(uv.x * 13.0 + vTwinkle) * cos(uv.y * 13.0 - vTwinkle);
    float mask = exp(-d * d * 13.0) * smoothstep(0.5, 0.16, d);
    float alpha = clamp(mask * wisp * vBrightness, 0.0, 0.65);

    gl_FragColor = vec4(vColor, alpha);
  }
`;

export const BACKGROUND_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aTwinkle;
  attribute float aSpike;

  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpike;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(-mvPosition.z, 50.0);
    vColor = aColor;
    vAlpha = 0.84 + 0.16 * sin(uTime * 1.1 + aTwinkle);
    vSpike = aSpike;
    gl_PointSize = clamp(aSize * uPixelRatio * (360.0 / dist), 1.0, 14.0);
  }
`;

export const BACKGROUND_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uInfraredBlend;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpike;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float core = exp(-d * d * 54.0);
    float halo = exp(-d * 11.0) * 0.28;
    float spikes = 0.0;
    if (vSpike > 0.05) {
      float h4 =
        exp(-abs(uv.y) * 48.0) * exp(-abs(uv.x) * 6.5) +
        exp(-abs(uv.x) * 48.0) * exp(-abs(uv.y) * 6.5);
      vec2 r60 = vec2(uv.x * 0.5 - uv.y * 0.8660254, uv.x * 0.8660254 + uv.y * 0.5);
      vec2 r120 = vec2(uv.x * 0.5 + uv.y * 0.8660254, -uv.x * 0.8660254 + uv.y * 0.5);
      float j6 =
        (exp(-abs(uv.x) * 50.0) * exp(-abs(uv.y) * 6.0) +
         exp(-abs(r60.x) * 50.0) * exp(-abs(r60.y) * 6.0) +
         exp(-abs(r120.x) * 50.0) * exp(-abs(r120.y) * 6.0)) *
        0.78;
      spikes = mix(h4, j6, uInfraredBlend) * vSpike * (0.78 + 0.35 * uInfraredBlend);
    }

    float intensity = (core * 1.65 + halo + spikes) * smoothstep(0.5, 0.16, d) * vAlpha;
    gl_FragColor = vec4(vColor * min(intensity, 2.0), clamp(intensity, 0.0, 1.0));
  }
`;

export const SANDBOX_STAR_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aBrightness;
  attribute float aKind;

  uniform float uPixelRatio;
  uniform vec3 uCore0Pos;
  uniform vec3 uCore1Pos;
  uniform float uCoreSep;
  uniform float uSimTime;
  uniform float uInfraredBlend;

  varying vec3 vColor;
  varying float vBrightness;
  varying float vKind;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(-mvPosition.z, 1.5);

    float d0 = length(position - uCore0Pos);
    float d1 = length(position - uCore1Pos);
    float pericenterStress = smoothstep(48.0, 14.0, uCoreSep);
    // Peak tidal shear occurs in the overlap/bridge zone between the two galaxies
    float bridgeZone =
      exp(-pow((d0 - d1) / 14.5, 2.0)) *
      smoothstep(56.0, 16.0, min(d0, d1));
    float timeRamp = smoothstep(1.5, 14.0, uSimTime);
    float starburst = clamp(pericenterStress * (0.45 + 0.85 * bridgeZone) * timeRamp, 0.0, 1.0);

    vec3 col = aColor;
    float bright = aBrightness;
    float sz = aSize;

    if (aKind > 1.5) {
      // H-II starburst knots ignite vividly in crimson H-alpha (or fiery amber in JWST IR) during encounter
      vec3 optHii = vec3(1.0, 0.04, 0.22);
      vec3 irPah = vec3(1.0, 0.30, 0.04);
      vec3 burstCol = mix(optHii, irPah, uInfraredBlend);
      col = mix(col, burstCol, 0.55 + 0.45 * starburst);
      bright *= (0.75 + 2.35 * starburst) * (1.0 + 0.35 * uInfraredBlend);
      sz *= (0.85 + 1.15 * starburst);
    } else if (aKind > 0.5) {
      // Diffuse spiral & tidal stream gas clouds
      vec3 irGas = vec3(0.95, 0.26, 0.04);
      col = mix(col, irGas, uInfraredBlend * 0.78);
      col = mix(col, vec3(0.85, 0.16, 0.42), starburst * 0.45 * (1.0 - uInfraredBlend));
      bright *= (1.0 + 0.95 * starburst) * (1.0 + 0.45 * uInfraredBlend);
    } else {
      col = mix(col, mix(col, vec3(1.0, 0.65, 0.36), 0.35), uInfraredBlend);
    }

    vColor = col;
    vBrightness = bright * clamp(1.24 - dist / 320.0, 0.45, 1.16);
    vKind = aKind;

    float px = sz * uPixelRatio * (132.0 / dist);
    gl_PointSize = clamp(px, aKind > 0.5 ? 2.5 : 1.2, aKind > 0.5 ? 48.0 : 26.0);
  }
`;

export const SANDBOX_STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vBrightness;
  varying float vKind;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float intensity = 0.0;
    if (vKind > 1.5) {
      // Compact glowing H-II starburst knot
      float edgeFade = smoothstep(0.5, 0.16, d);
      float knot = exp(-d * d * 26.0) * 1.15 + exp(-d * d * 9.5) * 0.42;
      intensity = knot * edgeFade * vBrightness;
    } else if (vKind > 0.5) {
      // Soft diffuse tidal gas / nebular cloud
      float edgeFade = smoothstep(0.5, 0.12, d);
      float cloud = exp(-d * d * 11.5) * 0.68;
      intensity = cloud * edgeFade * vBrightness;
    } else {
      // Crisp star sprite (no premature white-washing; AgX handles HDR cores)
      float edgeFade = smoothstep(0.5, 0.22, d);
      float core = exp(-d * d * 52.0);
      float halo = exp(-d * 10.0) * 0.38;
      intensity = (core * 1.85 + halo) * edgeFade * vBrightness;
    }

    vec3 finalColor = mix(vColor, vec3(1.0), vKind < 0.5 ? smoothstep(0.75, 1.0, exp(-d * d * 52.0)) * 0.18 : 0.0);
    gl_FragColor = vec4(finalColor * min(intensity, 2.2), clamp(intensity, 0.0, 1.0));
  }
`;

export const SANDBOX_CORE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SANDBOX_CORE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uCoreCenter;
  uniform float uBoundRadius;
  uniform float uBulgeScale;
  uniform mat3 uInvRotMat;
  uniform float uCoreBrightness;
  uniform float uInfraredBlend;

  varying vec3 vWorldPos;

  float ignCore(vec2 pixel) {
    return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
  }

  void main() {
    vec3 ro = cameraPosition - uCoreCenter;
    vec3 rd = normalize(vWorldPos - cameraPosition);

    float b = dot(ro, rd);
    float c = dot(ro, ro) - uBoundRadius * uBoundRadius;
    float disc = b * b - c;
    if (disc < 0.0) discard;

    float sqrtDisc = sqrt(disc);
    float tNear = max(0.0, -b - sqrtDisc);
    float tFar = -b + sqrtDisc;
    if (tNear >= tFar) discard;

    const int STEPS = 7;
    float dt = (tFar - tNear) / float(STEPS);
    float dither = ignCore(gl_FragCoord.xy);
    vec3 accum = vec3(0.0);

    vec3 innerCol = mix(vec3(1.0, 0.88, 0.68), vec3(1.0, 0.72, 0.42), uInfraredBlend * 0.45);
    vec3 outerGold = mix(vec3(0.95, 0.56, 0.24), vec3(1.0, 0.34, 0.08), uInfraredBlend * 0.65);

    for (int i = 0; i < STEPS; i++) {
      float t = tNear + (float(i) + dither) * dt;
      vec3 wp = ro + rd * t;
      float boundFade = smoothstep(uBoundRadius, uBoundRadius * 0.35, length(wp));
      vec3 lp = uInvRotMat * wp;

      // Smooth golden ellipsoidal bulge + subtle tilted inner disk sheath
      float rBulge = length(vec3(lp.x, lp.y / 0.54, lp.z)) / max(uBulgeScale, 1.0);
      float bulgeGlow = exp(-pow(rBulge * 2.25, 0.82)) * 0.92 + exp(-rBulge * 1.48) * 0.24;

      float rDisk = length(lp.xz) / max(uBulgeScale * 2.75, 2.0);
      float diskGlow = exp(-rDisk * 1.65) * exp(-pow(lp.y / max(uBulgeScale * 0.24, 0.35), 2.0)) * 0.22;

      vec3 col = mix(innerCol, outerGold, clamp(rBulge * 0.55, 0.0, 1.0));
      accum += col * (bulgeGlow + diskGlow) * boundFade * uCoreBrightness * dt;
    }

    float maxC = max(accum.r, max(accum.g, accum.b));
    if (maxC < 0.002) discard;
    gl_FragColor = vec4(accum, clamp(maxC, 0.0, 1.0));
  }
`;
