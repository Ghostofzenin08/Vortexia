import { clamp } from './astrophysics';
import type { SupernovaPhaseId } from '../types/galaxy';

export const SUPERNOVA_ACT1_END_SEC = 5.2;
export const SUPERNOVA_BOUNCE_SEC = 5.62;
export const SUPERNOVA_PULSAR_IGNITE_SEC = 7.35;
export const SUPERNOVA_REMNANT_SEC = 9.4;

/** Maximum visual lighthouse sweep rate (Hz) to prevent photosensitive strobing. */
export const MAX_SAFE_VISUAL_SPIN_HZ = 1.6;

export interface SupernovaSimOptions {
  /** Blast kinetic energy multiplier [0.6..1.8], default 1.0 */
  blastEnergy?: number;
  /** Real radio-pulsar spin frequency in Hz [0.5..120], default 11.2 (Vela pulsar) */
  pulsarHz?: number;
}

export interface SupernovaState {
  simTimeSec: number;
  phase: SupernovaPhaseId;
  /** Red Supergiant photosphere radius in world units (shrinks to 0 on core bounce). */
  starRadius: number;
  /** Opacity of Red Supergiant photosphere [0..1]. */
  starOpacity: number;
  /** Pre-collapse iron-core instability tremor & core glow [0..1]. */
  coreInstability: number;
  /** Core collapse inward pinch progress [0..1]. */
  implosionProgress: number;
  /** Blinding horizontal anamorphic detonation flash [0..1]. */
  anamorphicFlash: number;
  /** Incandescent central core detonation glow [0..1]. */
  detonationCoreFlash: number;
  /** Outer blast shock front radius in world units. */
  shockRadiusWorld: number;
  /** Outer blast shock shell opacity [0..1]. */
  shockOpacity: number;
  /** 3D Crab Nebula filamentary shell radius in world units. */
  nebulaRadiusWorld: number;
  /** 3D Crab Nebula shell visibility [0..1]. */
  nebulaOpacity: number;
  /** Physical remnant radius in parsecs for observatory telemetry. */
  shockRadiusPc: number;
  /** Instantaneous shock velocity in km/s (Sedov-Taylor deceleration). */
  expansionSpeedKms: number;
  /** Newborn pulsar ignition power [0..1] driving neutron star, beams, dipole lines & radio ticks. */
  pulsarPower: number;
  /** True synthesized radio pulsar frequency (Hz). */
  pulsarHz: number;
  /** Photosensitivity-safe slow-motion visual sweep frequency (Hz <= MAX_SAFE_VISUAL_SPIN_HZ). */
  visualSpinHz: number;
  /** Transient post-bounce chromatic aberration & FOV pulse strength [0..1.15]. */
  chromaticPulse: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Maps a true astrophysical radio pulsar frequency (0.5 Hz Magnetar -> 11.2 Hz Vela ->
 * 30.2 Hz Crab -> 120 Hz millisecond pulsar) to a smooth, photosensitivity-safe
 * visual lighthouse sweep rate (<= 1.6 Hz).
 */
export function computeSafeVisualSpinHz(pulsarHz: number): number {
  const hz = clamp(pulsarHz, 0.4, 150);
  if (hz <= 1.2) return hz;
  // Logarithmic slow-motion compression: 11.2 Hz -> ~0.92 Hz, 30.2 Hz -> ~1.18 Hz, 120 Hz -> ~1.52 Hz
  const compressed = 0.45 + 0.225 * Math.log(1 + hz * 0.95);
  return Number(clamp(compressed, 0.45, MAX_SAFE_VISUAL_SPIN_HZ).toFixed(3));
}

/**
 * Evaluates deterministic 3-Act Core-Collapse Supernova -> Spinning Pulsar state:
 *   Act 1 (0.0 -> 5.2 s): Boiling Betelgeuse-scale Red Supergiant + late iron-core instability
 *   Act 2A (5.2 -> 5.62 s): Sudden iron-core implosion -> nuclear core bounce at 5.62 s
 *   Act 2B (5.62 -> 9.4 s): Blinding horizontal anamorphic detonation + Sedov-Taylor Crab Nebula shell
 *   Act 3 (9.4 s+): Glowing Crab Nebula wreckage with spinning young Pulsar, twin beams & dipole lines
 */
export function computeSupernovaState(
  simTimeSec: number,
  options?: SupernovaSimOptions
): SupernovaState {
  const t = Math.max(0, simTimeSec);
  const energy = clamp(options?.blastEnergy ?? 1.0, 0.6, 1.8);
  const pulsarHz = clamp(options?.pulsarHz ?? 11.2, 0.5, 120.0);
  const visualSpinHz = computeSafeVisualSpinHz(pulsarHz);

  const baseStarR = 4.65;

  // Act 1: Boiling Red Supergiant
  if (t < SUPERNOVA_ACT1_END_SEC) {
    const instability = smoothstep(3.4, SUPERNOVA_ACT1_END_SEC, t);
    const breath = Math.sin(t * 1.45) * 0.08 + Math.sin(t * 9.5) * 0.06 * instability;
    return {
      simTimeSec: t,
      phase: 'red-supergiant',
      starRadius: baseStarR * (1.0 + breath * 0.035 - instability * 0.06),
      starOpacity: 1.0,
      coreInstability: instability,
      implosionProgress: 0.0,
      anamorphicFlash: 0.0,
      detonationCoreFlash: instability * 0.16,
      shockRadiusWorld: 0.0,
      shockOpacity: 0.0,
      nebulaRadiusWorld: 0.0,
      nebulaOpacity: 0.0,
      shockRadiusPc: 0.0,
      expansionSpeedKms: 0,
      pulsarPower: 0.0,
      pulsarHz,
      visualSpinHz,
      chromaticPulse: 0.0,
    };
  }

  // Act 2A: Sudden Iron-Core Implosion (5.2 -> 5.62 s)
  if (t < SUPERNOVA_BOUNCE_SEC) {
    const p = clamp(
      (t - SUPERNOVA_ACT1_END_SEC) / (SUPERNOVA_BOUNCE_SEC - SUPERNOVA_ACT1_END_SEC),
      0,
      1
    );
    const collapseCurve = p * p * p;
    const starRadius = baseStarR * (0.94 * (1 - collapseCurve) + 0.11 * collapseCurve);
    const preFlash = smoothstep(0.72, 1.0, p);
    return {
      simTimeSec: t,
      phase: 'core-collapse',
      starRadius,
      starOpacity: 1.0 - smoothstep(0.88, 1.0, p),
      coreInstability: 1.0,
      implosionProgress: p,
      anamorphicFlash: preFlash * 0.42,
      detonationCoreFlash: 0.2 + preFlash * 0.8,
      shockRadiusWorld: starRadius,
      shockOpacity: preFlash * 0.45,
      nebulaRadiusWorld: starRadius * 0.85,
      nebulaOpacity: 0.0,
      shockRadiusPc: 0.0,
      expansionSpeedKms: Math.round(2800 * preFlash),
      pulsarPower: 0.0,
      pulsarHz,
      visualSpinHz,
      chromaticPulse: preFlash * 0.55,
    };
  }

  // Post-bounce expansion (t >= 5.62 s)
  const postT = t - SUPERNOVA_BOUNCE_SEC;
  const energyScale = Math.pow(energy, 0.34);

  // Sedov-Taylor inspired expansion: fast initial breakout easing into sprawling luminous remnant
  // World radius reaches ~11.5 u around t=9.4s and slowly drifts out toward ~17-20 u
  const shockRadiusWorld =
    (0.75 + 6.9 * Math.pow(postT, 0.52) / (1.0 + 0.055 * Math.pow(postT, 0.48))) *
    energyScale;
  const nebulaRadiusWorld = shockRadiusWorld * 0.82;

  // Physical telemetry scale (comparable to the real ~1.7 pc Crab Nebula remnant radius)
  const shockRadiusPc = Number((shockRadiusWorld * 0.128).toFixed(2));
  const peakSpeedKms = 12_800 * Math.pow(energy, 0.5);
  const expansionSpeedKms = Math.round(
    peakSpeedKms / Math.pow(1.0 + postT * 1.45, 0.58)
  );

  // Blinding horizontal anamorphic detonation streak right at core bounce
  const anamorphicFlash = Math.exp(-postT / 0.52) * 0.92 + Math.exp(-postT / 1.85) * 0.18;
  const detonationCoreFlash = Math.exp(-postT / 0.34);

  // Forward blast shell shines brightly during breakout, then softens into an ethereal outer halo
  const shockOpacity =
    smoothstep(0.0, 0.12, postT) * (0.28 + 0.72 * Math.exp(-postT * 0.24));

  // 3D Crab Nebula filamentary shell blooms right behind the forward shock and persists warmly
  const nebulaOpacity =
    smoothstep(0.06, 0.85, postT) * (0.86 + 0.14 * Math.exp(-postT * 0.18));

  // Young Pulsar pierces the inner ejecta cavity starting at SUPERNOVA_PULSAR_IGNITE_SEC
  const pulsarPower = smoothstep(
    SUPERNOVA_PULSAR_IGNITE_SEC - SUPERNOVA_BOUNCE_SEC,
    SUPERNOVA_REMNANT_SEC - SUPERNOVA_BOUNCE_SEC,
    postT
  );

  const chromaticPulse = postT < 1.15 ? Math.exp(-postT / 0.26) * 1.12 : 0.0;

  let phase: SupernovaPhaseId;
  if (postT < 0.65) {
    phase = 'core-collapse';
  } else if (t < SUPERNOVA_REMNANT_SEC) {
    phase = 'nebula-expansion';
  } else {
    phase = 'pulsar-remnant';
  }

  return {
    simTimeSec: t,
    phase,
    starRadius: 0.0,
    starOpacity: 0.0,
    coreInstability: 0.0,
    implosionProgress: 1.0,
    anamorphicFlash: clamp(anamorphicFlash, 0, 1.1),
    detonationCoreFlash: clamp(detonationCoreFlash, 0, 1.0),
    shockRadiusWorld,
    shockOpacity: clamp(shockOpacity, 0, 1),
    nebulaRadiusWorld,
    nebulaOpacity: clamp(nebulaOpacity, 0, 1),
    shockRadiusPc,
    expansionSpeedKms,
    pulsarPower,
    pulsarHz,
    visualSpinHz,
    chromaticPulse,
  };
}

export interface DipoleFieldLineData {
  positions: Float32Array;
  curveProgress: Float32Array;
  linePhase: Float32Array;
  vertexCount: number;
}

/**
 * Generates exact 3D magnetic dipole field lines following r(theta) = R_max * sin^2(theta)
 * in the pulsar's magnetic dipole frame (magnetic axis along +Y / -Y) as GL_LINES segments.
 */
export function buildDipoleFieldLineGeometryData(options?: {
  azimuthCount?: number;
  shellRadii?: number[];
  segmentsPerLine?: number;
}): DipoleFieldLineData {
  const azimuthCount = options?.azimuthCount ?? 8;
  const shellRadii = options?.shellRadii ?? [4.8, 7.6];
  const segments = options?.segmentsPerLine ?? 44;

  const totalLines = azimuthCount * shellRadii.length;
  const vertexCount = totalLines * segments * 2;
  const positions = new Float32Array(vertexCount * 3);
  const curveProgress = new Float32Array(vertexCount);
  const linePhase = new Float32Array(vertexCount);

  const thetaMin = 0.16;
  const thetaMax = Math.PI - 0.16;

  let vCursor = 0;
  let lineIdx = 0;
  for (let sIdx = 0; sIdx < shellRadii.length; sIdx++) {
    const rMax = shellRadii[sIdx]!;
    const azOffset = sIdx * (Math.PI / azimuthCount);

    for (let a = 0; a < azimuthCount; a++) {
      const phi = (a / azimuthCount) * Math.PI * 2 + azOffset;
      const cosPhi = Math.cos(phi);
      const sinPhi = Math.sin(phi);
      const phaseSeed = (lineIdx * 0.37) % 1.0;

      for (let seg = 0; seg < segments; seg++) {
        const u0 = seg / segments;
        const u1 = (seg + 1) / segments;
        const th0 = thetaMin + (thetaMax - thetaMin) * u0;
        const th1 = thetaMin + (thetaMax - thetaMin) * u1;

        const sin0 = Math.sin(th0);
        const r0 = rMax * sin0 * sin0;
        const x0 = r0 * sin0 * cosPhi;
        const y0 = r0 * Math.cos(th0);
        const z0 = r0 * sin0 * sinPhi;

        const sin1 = Math.sin(th1);
        const r1 = rMax * sin1 * sin1;
        const x1 = r1 * sin1 * cosPhi;
        const y1 = r1 * Math.cos(th1);
        const z1 = r1 * sin1 * sinPhi;

        const o0 = vCursor * 3;
        positions[o0] = x0;
        positions[o0 + 1] = y0;
        positions[o0 + 2] = z0;
        curveProgress[vCursor] = u0;
        linePhase[vCursor] = phaseSeed;
        vCursor++;

        const o1 = vCursor * 3;
        positions[o1] = x1;
        positions[o1 + 1] = y1;
        positions[o1 + 2] = z1;
        curveProgress[vCursor] = u1;
        linePhase[vCursor] = phaseSeed;
        vCursor++;
      }

      lineIdx++;
    }
  }

  return { positions, curveProgress, linePhase, vertexCount };
}
