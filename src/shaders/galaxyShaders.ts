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
  uniform float uPointScale;
  uniform float uBrightnessScale;
  uniform float uCoreExposure;
  uniform float uGalaxyRadius;
  uniform float uDiskThickness;
  uniform float uMorphologyMode;
  uniform float uDustOpacity;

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
   * Prevents thin edge-on dust belts (e.g. Sombrero M104) from being skipped.
   */
  vec3 computeStarDustExtinction(vec3 worldPos) {
    if (uDustOpacity <= 0.01) return vec3(1.0);

    float patternAngle = uPatternSpeed * uTime;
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
      float hitDust = sampleDiskDustDensity(
        hitXZ,
        uGalaxyRadius,
        uBarRadius,
        uNumArms,
        uPitchK,
        patternAngle,
        uMorphologyMode
      );
      // Full midplane column traversed along line of sight
      tau += hitDust * dustScaleH * 0.72 * secantPath;
    }

    // 2. Local embedding dust at the star's own position (for stars inside the dust layer)
    float localVert = exp(-pow(worldPos.y / (dustScaleH * 1.45), 2.0));
    if (localVert > 0.02) {
      float localDust = sampleDiskDustDensity(
        worldPos.xz,
        uGalaxyRadius,
        uBarRadius,
        uNumArms,
        uPitchK,
        patternAngle,
        uMorphologyMode
      );
      // Stars on the far half of the slab suffer deeper self-embedding extinction
      float farBias = (cameraPosition.y * worldPos.y < 0.0) ? 0.65 : 0.28;
      tau += localDust * localVert * dustScaleH * farBias * min(secantPath, 3.0);
    }

    return exp(-tau * uDustOpacity * vec3(0.72, 1.0, 1.38));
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
    // Smooth exposure adaptation when camera dives close to the galactic core
    float coreAdapt = mix(uCoreExposure, 1.0, smoothstep(6.0, 26.0, aOrbitRadius));

    // Exact analytical Beer-Lambert dust dimming + reddening
    vec3 dustTrans = computeStarDustExtinction(worldPos);

    vColor = aColor * dustTrans;
    vBrightness = aBrightness * twinkle * shockBoost * depthAtten * uBrightnessScale * coreAdapt;
    vSpike = aSpike;
    vTwinkle = aTwinkle;

    float sizeFactor = aSize * uPixelRatio * uPointScale * (114.0 / dist);
    gl_PointSize = clamp(sizeFactor, 1.1, 34.0);
  }
`;

export const STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uSpikesEnabled;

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
      float sx = exp(-abs(uv.y) * 44.0) * exp(-abs(uv.x) * 6.0);
      float sy = exp(-abs(uv.x) * 44.0) * exp(-abs(uv.y) * 6.0);
      spikes = (sx + sy) * vSpike * 0.85;
    }

    // Drive true HDR linear radiance; AgXToneMapping naturally desaturates hot cores to white
    float intensity = (core * 2.35 + halo + spikes) * edgeFade * vBrightness;
    vec3 finalColor = mix(vColor, vec3(1.0), smoothstep(0.72, 1.0, core) * 0.22);
    gl_FragColor = vec4(finalColor * intensity, clamp(intensity, 0.0, 1.0));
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

    vColor = aColor * mix(vec3(1.0), dustTrans, 0.72);
    vBrightness =
      aBrightness *
      shockBoost *
      uBrightnessScale *
      coreAdapt *
      smoothstep(5.5, 22.0, dist);
    vSpike = 0.0;
    vTwinkle = aTwinkle;

    float sizeFactor = aSize * uPixelRatio * uPointScale * (96.0 / dist);
    gl_PointSize = clamp(sizeFactor, 2.5, 64.0);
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
      float sx = exp(-abs(uv.y) * 48.0) * exp(-abs(uv.x) * 6.5);
      float sy = exp(-abs(uv.x) * 48.0) * exp(-abs(uv.y) * 6.5);
      spikes = (sx + sy) * vSpike * 0.65;
    }

    float intensity = (core * 1.85 + halo + spikes) * smoothstep(0.5, 0.16, d) * vAlpha;
    gl_FragColor = vec4(vColor * intensity, clamp(intensity, 0.0, 1.0));
  }
`;

export const SANDBOX_STAR_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aBrightness;

  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vBrightness;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(-mvPosition.z, 1.5);
    vColor = aColor;
    vBrightness = aBrightness * clamp(1.25 - dist / 320.0, 0.45, 1.18);
    gl_PointSize = clamp(aSize * uPixelRatio * (135.0 / dist), 1.3, 28.0);
  }
`;

export const SANDBOX_STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vBrightness;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float edgeFade = smoothstep(0.5, 0.2, d);
    float core = exp(-d * d * 48.0);
    float halo = exp(-d * 9.5) * 0.44;
    float intensity = (core * 2.1 + halo) * edgeFade * vBrightness;
    vec3 finalColor = mix(vColor, vec3(1.0), smoothstep(0.75, 1.0, core) * 0.20);
    gl_FragColor = vec4(finalColor * intensity, clamp(intensity, 0.0, 1.0));
  }
`;
