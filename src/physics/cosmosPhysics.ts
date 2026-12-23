import type { BhMergerPhaseId } from '../types/galaxy';

export interface BinaryBhState {
  core0Pos: [number, number, number];
  core1Pos: [number, number, number];
  rs0: number;
  rs1: number;
  separationRs: number;
  orbitalAngleRad: number;
  phase: BhMergerPhaseId;
  coalesceProgress: number;
  gwWaveAmp: number;
  gwWavePhase: number;
  gwWaveRadius: number;
  gwChirpFactor: number;
}

/**
 * Morris–Thorne / Ellis traversable wormhole radial metric function:
 *   r(l) = sqrt(b0^2 + l^2)
 * where l in (-inf, +inf) spans Universe A (l > 0) and Universe B (l < 0)
 * joined seamlessly at minimum throat radius b0.
 */
export function computeMorrisThorneRadius(properL: number, throatRadius: number): number {
  const b0 = Math.max(throatRadius, 0.25);
  return Math.hypot(b0, properL);
}

/**
 * Analytic Peters–Mathews quadrupole gravitational-wave inspiral, coalescence chirp,
 * and post-merger ringdown state for an unequal-mass binary black hole system.
 */
export function computeBinaryBhMergerState(
  simTimeSec: number,
  massRatio = 0.65,
  totalMassScale = 1.0
): BinaryBhState {
  const q = Math.max(0.2, Math.min(1.0, massRatio));
  const mTotal = Math.max(0.6, Math.min(1.8, totalMassScale));
  const rsTotal = 2.0 * mTotal;
  const f0 = q / (1 + q);
  const f1 = 1 / (1 + q);

  const inspiralDuration = 12.5;
  const plungeDuration = 1.6;
  const t = Math.max(0, simTimeSec);

  // Normalized inspiral decay u = 1 -> 0 following Peters–Mathews a(t) ~ (1 - t/tau)^(1/4)
  if (t < inspiralDuration) {
    const tauFrac = Math.max(0, Math.min(1, t / inspiralDuration));
    const rem = Math.max(0.001, 1 - tauFrac * 0.965);
    const sep = 9.0 * mTotal * Math.pow(rem, 0.25);
    // Analytic integral of Keplerian frequency Omega ~ a^(-3/2) ~ rem^(-3/8) -> phase ~ 1 - rem^(5/8)
    const phaseAngle = 14.5 * (1 - Math.pow(rem, 0.625)) + t * 0.45;
    const chirp = 1.0 + 4.2 * Math.pow(tauFrac, 2.2);

    const r0 = sep * f0;
    const r1 = sep * f1;
    const cosA = Math.cos(phaseAngle);
    const sinA = Math.sin(phaseAngle);

    return {
      core0Pos: [r0 * cosA, 0, r0 * sinA],
      core1Pos: [-r1 * cosA, 0, -r1 * sinA],
      rs0: rsTotal * f1,
      rs1: rsTotal * f0,
      separationRs: Number((sep / rsTotal).toFixed(2)),
      orbitalAngleRad: phaseAngle,
      phase: 'inspiral',
      coalesceProgress: tauFrac * 0.78,
      gwWaveAmp: 0.14 + 0.42 * Math.pow(tauFrac, 2.0),
      gwWavePhase: phaseAngle * 2.0,
      gwWaveRadius: 6.0 + t * 3.8,
      gwChirpFactor: Number(chirp.toFixed(2)),
    };
  }

  // Horizon contact & plunge chirp
  if (t < inspiralDuration + plungeDuration) {
    const p = (t - inspiralDuration) / plungeDuration;
    const smoothP = p * p * (3 - 2 * p);
    const startSep = 9.0 * mTotal * Math.pow(0.035, 0.25);
    const sep = startSep * (1 - smoothP);
    const baseAngle = 14.5 * (1 - Math.pow(0.035, 0.625)) + inspiralDuration * 0.45;
    const phaseAngle = baseAngle + p * 6.8;

    const r0 = sep * f0;
    const r1 = sep * f1;
    const cosA = Math.cos(phaseAngle);
    const sinA = Math.sin(phaseAngle);

    // Merged shadow swells toward total Kerr-remnant radius cleanly as cores coincide
    const mergeBlend = Math.pow(smoothP, 1.35);
    const rs0 = rsTotal * (f1 * (1 - mergeBlend) + 0.94 * mergeBlend);
    const rs1 = rsTotal * f0 * (1 - mergeBlend);

    return {
      core0Pos: [r0 * cosA, 0, r0 * sinA],
      core1Pos: [-r1 * cosA, 0, -r1 * sinA],
      rs0,
      rs1,
      separationRs: Number((sep / rsTotal).toFixed(2)),
      orbitalAngleRad: phaseAngle,
      phase: 'coalescence',
      coalesceProgress: 0.78 + smoothP * 0.22,
      gwWaveAmp: 0.56 + 0.54 * Math.sin(smoothP * Math.PI * 0.5),
      gwWavePhase: phaseAngle * 2.0,
      gwWaveRadius: 8.5 + (t - inspiralDuration) * 8.5,
      gwChirpFactor: Number((5.2 + smoothP * 1.6).toFixed(2)),
    };
  }

  // Post-merger ringdown: single perturbed horizon + expanding gravitational wave train
  const postT = t - (inspiralDuration + plungeDuration);
  const ringEnvelope = Math.exp(-postT * 0.16);
  const waveRadius = 9.0 + postT * 6.8;

  return {
    core0Pos: [0, 0, 0],
    core1Pos: [0, 0, 0],
    rs0: rsTotal * 0.94,
    rs1: 0,
    separationRs: 0,
    orbitalAngleRad: 21.3 + postT * 3.4,
    phase: 'ringdown',
    coalesceProgress: 1.0,
    gwWaveAmp: 0.22 + 0.88 * ringEnvelope,
    gwWavePhase: postT * 5.2,
    gwWaveRadius: waveRadius,
    gwChirpFactor: Number((6.8 * ringEnvelope + 1.0 * (1 - ringEnvelope)).toFixed(2)),
  };
}
