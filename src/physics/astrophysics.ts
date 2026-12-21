/**
 * Core astrophysical math & deterministic RNG utilities for Vortexia.
 * Preserves and extends the blackbody temperature mapping and exponential radial
 * sampling originally prototyped in legacy/main.py and legacy/spiral_3d.py.
 */

export interface SeededRng {
  next: () => number;
  range: (min: number, max: number) => number;
  gaussian: (mean?: number, stdDev?: number) => number;
  int: (minInclusive: number, maxExclusive: number) => number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Mulberry32 deterministic PRNG so shareable galaxy seeds reproduce identically. */
export function createSeededRng(seed: number): SeededRng {
  let state = (seed >>> 0) || 1;
  let spareGaussian: number | null = null;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (min: number, max: number): number => min + next() * (max - min);

  const gaussian = (mean = 0, stdDev = 1): number => {
    if (spareGaussian !== null) {
      const value = spareGaussian;
      spareGaussian = null;
      return mean + value * stdDev;
    }
    const u1 = Math.max(next(), 1e-7);
    const u2 = next();
    const mag = Math.sqrt(-2.0 * Math.log(u1));
    const z0 = mag * Math.cos(Math.PI * 2 * u2);
    const z1 = mag * Math.sin(Math.PI * 2 * u2);
    spareGaussian = z1;
    return mean + z0 * stdDev;
  };

  const int = (minInclusive: number, maxExclusive: number): number =>
    Math.floor(range(minInclusive, maxExclusive));

  return { next, range, gaussian, int };
}

/**
 * Blackbody Kelvin-to-RGB color mapping (normalized 0..1) derived from
 * Tanner Helland's Planckian locus approximation used in legacy/spiral_3d.py.
 */
export function temperatureToColor(kelvin: number): [number, number, number] {
  const t = clamp(kelvin, 1000, 40000) / 100.0;

  let r: number;
  if (t <= 66) {
    r = 255;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
  }

  let g: number;
  if (t <= 66) {
    g = 99.4708025861 * Math.log(Math.max(t, 1)) - 161.1195681661;
  } else {
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  }

  let b: number;
  if (t >= 66) {
    b = 255;
  } else if (t <= 19) {
    b = 0;
  } else {
    b = 138.5177312231 * Math.log(Math.max(t - 10, 1)) - 305.0447927307;
  }

  return [
    clamp(r, 0, 255) / 255,
    clamp(g, 0, 255) / 255,
    clamp(b, 0, 255) / 255,
  ];
}

export function rgbToHex(rgb: [number, number, number]): string {
  const toHex = (c: number) =>
    Math.round(clamp(c, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

/**
 * Truncated exponential radial sampling for Freeman Type-I galactic disks.
 */
export function sampleExponentialRadius(
  rng: SeededRng,
  scaleLength: number,
  maxRadius: number
): number {
  const safeScale = Math.max(scaleLength, 0.001);
  const cutoff = 1.0 - Math.exp(-maxRadius / safeScale);
  const u = rng.next() * cutoff;
  const r = -safeScale * Math.log(Math.max(1.0 - u, 1e-7));
  return Math.min(r, maxRadius);
}

/**
 * Logarithmic spiral pitch coefficient k = 1 / tan(pitchAngle).
 */
export function computePitchK(pitchAngleDeg: number): number {
  const rad = (clamp(pitchAngleDeg, 4, 60) * Math.PI) / 180;
  return 1.0 / Math.tan(rad);
}

/**
 * Computes logarithmic spiral angle with an optional central galactic bar blend.
 */
export function computeSpiralAngle(
  radius: number,
  armIndex: number,
  numArms: number,
  pitchAngleDeg: number,
  barStrength: number,
  barRadius: number
): number {
  const safeArms = Math.max(1, numArms);
  const armOffset = ((Math.PI * 2) / safeArms) * armIndex;
  const pitchK = computePitchK(pitchAngleDeg);

  // Smooth logarithmic spiral outside the core bar transition
  const rNorm = Math.max(radius, 0.4);
  const logTerm = pitchK * Math.log(1.0 + rNorm / Math.max(barRadius * 0.65, 2.2));

  if (barStrength <= 0.01) {
    return armOffset + logTerm;
  }

  // Bar alignment pulls inner stars toward 0 / pi axis before sweeping into arms
  const barAngle = (armIndex % 2) * Math.PI;
  const barBlend = clamp(
    (radius - barRadius * 0.45) / Math.max(barRadius * 0.9, 1.5),
    0,
    1
  );
  const smoothBlend = barBlend * barBlend * (3 - 2 * barBlend);
  const spiralTarget = barAngle + logTerm;
  return lerp(barAngle, spiralTarget, lerp(1, smoothBlend, clamp(barStrength, 0, 1)));
}

/**
 * Rotation curve combining central SMBH/bulge Keplerian rise + dark matter halo
 * flat asymptotic velocity (v_c(r) ~ const at large r, solving naive falloff).
 */
export function computeOrbitalAngularSpeed(
  radius: number,
  galaxyRadius: number,
  darkMatterHalo: number,
  blackHoleMass: number
): number {
  const safeR = Math.max(radius, 0.55);
  const rCore = Math.max(galaxyRadius * 0.14, 3.0);

  // Central SMBH + bulge component (Keplerian peak near inner radii)
  const bulgeV =
    (0.85 + 0.35 * blackHoleMass) *
    Math.sqrt(safeR / (safeR + rCore * 0.45)) /
    Math.pow(1 + safeR / (rCore * 1.4), 0.32);

  // Flat dark-matter halo component (v_halo approaches constant at large radii)
  const haloV =
    darkMatterHalo * 1.15 * Math.sqrt(1.0 - Math.exp(-safeR / rCore));

  const orbitalVelocity = bulgeV + haloV;
  // Angular velocity omega = v / r, softened near origin for numeric stability
  return orbitalVelocity / Math.max(safeR, 1.8);
}

/**
 * Evaluates a particle's 3D world position under Lin-Shu density-wave modulation.
 * Mirrors the exact vertex shader math in src/shaders/galaxyShaders.ts.
 */
export function evaluateParticlePosition(params: {
  orbitRadius: number;
  baseAngle: number;
  elevation: number;
  orbitSpeed: number;
  armPhase: number;
  densityWaveAmp: number;
  simTime: number;
  numArms: number;
  pitchK: number;
  barRadius: number;
  patternSpeed: number;
  densityWaveStrength: number;
}): [number, number, number] {
  const {
    orbitRadius,
    baseAngle,
    elevation,
    orbitSpeed,
    armPhase,
    densityWaveAmp,
    simTime,
    numArms,
    pitchK,
    barRadius,
    patternSpeed,
    densityWaveStrength,
  } = params;

  // Differential rotation of the star
  const diffAngle = baseAngle + orbitSpeed * simTime;

  // Rigid pattern rotation of the spiral density wave
  const waveAngle =
    armPhase +
    pitchK * Math.log(1.0 + orbitRadius / Math.max(barRadius * 0.65, 2.2)) +
    patternSpeed * simTime;

  // Epicyclic phase trapping keeps spiral arms crisp without winding up
  const waveDelta = Math.sin(numArms * (diffAngle - waveAngle));
  const lockedAngle =
    waveAngle +
    (baseAngle - armPhase) * 0.35 +
    0.18 * Math.sin(orbitSpeed * simTime + armPhase);

  const lockBlend = clamp(densityWaveStrength, 0, 1) * densityWaveAmp;
  const angle = lerp(
    diffAngle - 0.14 * densityWaveStrength * densityWaveAmp * waveDelta,
    lockedAngle,
    lockBlend * 0.85
  );

  // Subtle radial epicyclic compression inside spiral shock front
  const radialBreath =
    1.0 - 0.045 * densityWaveStrength * densityWaveAmp * Math.cos(numArms * (angle - waveAngle));

  const r = orbitRadius * radialBreath;
  return [Math.cos(angle) * r, elevation, Math.sin(angle) * r];
}
