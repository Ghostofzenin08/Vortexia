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

  varying vec3 vColor;
  varying float vBrightness;
  varying float vSpike;
  varying float vTwinkle;

  vec3 computeGalacticPosition(out float shockBoost) {
    float diffAngle = aBaseAngle + aOrbitSpeed * uTime;
    float waveAngle =
      aArmPhase +
      uPitchK * log(1.0 + aOrbitRadius / max(uBarRadius * 0.65, 2.2)) +
      uPatternSpeed * uTime;

    float waveDelta = sin(uNumArms * (diffAngle - waveAngle));
    float lockedAngle =
      waveAngle +
      (aBaseAngle - aArmPhase) * 0.35 +
      0.18 * sin(aOrbitSpeed * uTime + aArmPhase);

    float lockBlend = clamp(uDensityWaveStrength, 0.0, 1.0) * aDensityWaveAmp;
    float angle = mix(
      diffAngle - 0.14 * uDensityWaveStrength * aDensityWaveAmp * waveDelta,
      lockedAngle,
      lockBlend * 0.85
    );

    float waveCos = cos(uNumArms * (angle - waveAngle));
    float radialBreath = 1.0 - 0.045 * uDensityWaveStrength * aDensityWaveAmp * waveCos;
    float r = aOrbitRadius * radialBreath;

    shockBoost = 1.0 + 0.16 * max(waveCos, 0.0) * aDensityWaveAmp * clamp(uDensityWaveStrength, 0.0, 1.0);
    return vec3(cos(angle) * r, aElevation, sin(angle) * r);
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
      0.86 + 0.14 * sin(uTime * 2.4 + aTwinkle),
      uTwinkleEnabled
    );

    float depthAtten = clamp(1.18 - dist / 280.0, 0.35, 1.12);
    // Smooth exposure adaptation when camera dives close to the galactic core
    float coreAdapt = mix(uCoreExposure, 1.0, smoothstep(5.0, 18.0, aOrbitRadius));
    vColor = aColor;
    vBrightness = aBrightness * twinkle * shockBoost * depthAtten * uBrightnessScale * coreAdapt;
    vSpike = aSpike;
    vTwinkle = aTwinkle;

    float sizeFactor = aSize * uPixelRatio * uPointScale * (112.0 / dist);
    gl_PointSize = clamp(sizeFactor, 1.15, 36.0);
  }
`;

export const STAR_FRAGMENT_SHADER = /* glsl */ `
  uniform float uSpikesEnabled;

  varying vec3 vColor;
  varying float vBrightness;
  varying float vSpike;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float edgeFade = smoothstep(0.5, 0.22, d);
    float core = exp(-d * d * 46.0);
    float halo = exp(-d * 9.5) * 0.45;

    float spikes = 0.0;
    if (vSpike > 0.05 && uSpikesEnabled > 0.5) {
      float sx = exp(-abs(uv.y) * 38.0) * exp(-abs(uv.x) * 6.2);
      float sy = exp(-abs(uv.x) * 38.0) * exp(-abs(uv.y) * 6.2);
      spikes = (sx + sy) * vSpike * 0.72;
    }

    float intensity = (core + halo + spikes) * edgeFade * vBrightness;
    vec3 finalColor = mix(vColor, vec3(1.0), clamp(core * 0.55, 0.0, 0.65));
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
    float coreAdapt = mix(uCoreExposure * 0.45, 1.0, smoothstep(6.0, 22.0, aOrbitRadius));
    vColor = aColor;
    vBrightness =
      aBrightness *
      shockBoost *
      uBrightnessScale *
      coreAdapt *
      smoothstep(6.0, 24.0, dist);
    vSpike = 0.0;
    vTwinkle = aTwinkle;

    float sizeFactor = aSize * uPixelRatio * uPointScale * (96.0 / dist);
    gl_PointSize = clamp(sizeFactor, 3.0, 74.0);
  }
`;

export const NEBULA_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vBrightness;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float angle = atan(uv.y, uv.x);
    float wisp = 0.86 + 0.14 * sin(angle * 3.0 + vTwinkle) * cos(d * 10.0 - vTwinkle);
    float falloff = exp(-d * d * 12.5) * smoothstep(0.5, 0.12, d);
    float alpha = falloff * wisp * vBrightness;

    gl_FragColor = vec4(vColor * alpha, alpha);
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
    gl_PointSize = clamp(sizeFactor, 3.0, 66.0);
  }
`;

export const DUST_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vBrightness;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float wisp = 0.88 + 0.12 * sin(uv.x * 11.0 + vTwinkle) * cos(uv.y * 11.0 - vTwinkle);
    float mask = exp(-d * d * 11.0) * smoothstep(0.5, 0.14, d);
    float alpha = clamp(mask * wisp * vBrightness, 0.0, 0.72);

    gl_FragColor = vec4(vColor, alpha);
  }
`;

export const BACKGROUND_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aTwinkle;

  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(-mvPosition.z, 50.0);
    vColor = aColor;
    vAlpha = 0.72 + 0.28 * sin(uTime * 1.3 + aTwinkle);
    gl_PointSize = clamp(aSize * uPixelRatio * (340.0 / dist), 1.0, 4.5);
  }
`;

export const BACKGROUND_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float glow = exp(-d * d * 24.0) * smoothstep(0.5, 0.15, d);
    gl_FragColor = vec4(vColor * glow * vAlpha, glow * vAlpha);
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
    vBrightness = aBrightness * clamp(1.2 - dist / 320.0, 0.4, 1.15);
    gl_PointSize = clamp(aSize * uPixelRatio * (135.0 / dist), 1.3, 28.0);
  }
`;

export const SANDBOX_STAR_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vBrightness;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float edgeFade = smoothstep(0.5, 0.2, d);
    float core = exp(-d * d * 42.0);
    float halo = exp(-d * 9.0) * 0.42;
    float intensity = (core + halo) * edgeFade * vBrightness;
    vec3 finalColor = mix(vColor, vec3(1.0), clamp(core * 0.48, 0.0, 0.6));
    gl_FragColor = vec4(finalColor * intensity, clamp(intensity, 0.0, 1.0));
  }
`;
