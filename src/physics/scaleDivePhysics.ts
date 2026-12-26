import { clamp } from './astrophysics';
import type { ScaleDiveBandId, ScaleDiveTargetId } from '../types/galaxy';

/** 100 Mpc in log10(meters): 100 * 3.08567758e22 m = 3.0857e24 m -> 24.489 */
export const SCALE_DIVE_MAX_LOG_M = 24.49;
/** 100 km in log10(meters): 10^5 m (Earth Kármán orbital horizon) */
export const SCALE_DIVE_SOLAR_MIN_LOG_M = 5.0;
/** ~1.26e7 km in log10(meters): ~1 R_s Schwarzschild horizon of Sagittarius A* */
export const SCALE_DIVE_SGRA_MIN_LOG_M = 10.1;

/** Orion Arm solar circle radius in Vortexia Observatory world units (8.2 kpc / 0.5 kpc/u). */
export const ORION_ARM_WORLD_X = 16.4;

export interface ScaleDiveMilestone {
  label: string;
  shortLabel: string;
  logMeters: number;
  band: ScaleDiveBandId;
}

export const SOLAR_DIVE_MILESTONES: ScaleDiveMilestone[] = [
  { label: 'Cosmic Web', shortLabel: '100 Mpc', logMeters: 24.49, band: 'cosmic-web' },
  { label: 'Laniakea', shortLabel: '1 Mpc', logMeters: 22.49, band: 'supercluster' },
  { label: 'Milky Way', shortLabel: '10 kpc', logMeters: 20.49, band: 'milky-way' },
  { label: 'Local Stars', shortLabel: '1 ly', logMeters: 15.98, band: 'interstellar' },
  { label: 'Solar System', shortLabel: '1 AU', logMeters: 11.17, band: 'solar-system' },
  { label: 'Blue Earth', shortLabel: '100 km', logMeters: 5.0, band: 'earth-horizon' },
];

export const SGRA_DIVE_MILESTONES: ScaleDiveMilestone[] = [
  { label: 'Cosmic Web', shortLabel: '100 Mpc', logMeters: 24.49, band: 'cosmic-web' },
  { label: 'Laniakea', shortLabel: '1 Mpc', logMeters: 22.49, band: 'supercluster' },
  { label: 'Milky Way', shortLabel: '10 kpc', logMeters: 20.49, band: 'milky-way' },
  { label: 'Nuclear Cluster', shortLabel: '10 pc', logMeters: 17.49, band: 'nuclear-cluster' },
  { label: 'S-Star Orbit', shortLabel: '100 AU', logMeters: 13.17, band: 'nuclear-cluster' },
  { label: 'Sgr A* Horizon', shortLabel: '1 R_s', logMeters: 10.1, band: 'event-horizon' },
];

export interface ScaleDiveRigState {
  target: ScaleDiveTargetId;
  logMeters: number;
  progress: number; // [0..1]
  band: ScaleDiveBandId;
  bandLabel: string;
  formattedScale: string;
  powerLabel: string;

  /** Smooth monotonic camera orbit radius around the dive pivot. */
  cameraDistance: number;
  /** Smoothly drifting world-space dive pivot X (0 for Sgr A*, glides 0 -> 16.4 for Orion Arm). */
  pivotX: number;

  /** Band 0: Cosmic Web & Laniakea Supercluster */
  webOpacity: number;
  webScale: number;

  /** Band 1: Live Observatory 340K-Star Milky Way */
  galaxyOpacity: number;
  /** Band 1B / End of Sgr A* dive: Live RK4 Schwarzschild Black Hole core reveal */
  sgrACoreReveal: number;

  /** Band 2: Interstellar Neighborhood (Solar) or Nuclear S-Star Cluster (Sgr A*) */
  interstellarOpacity: number;
  interstellarScale: number;

  /** Band 3: Procedural Solar System (Sun + Ringed Saturn + Orbits around Earth) */
  solarSystemOpacity: number;
  solarSystemScale: number;

  /** Band 4: Living Blue Earth + Moon + Rayleigh Atmosphere Close-Up */
  earthOpacity: number;
  earthScale: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / denom, 0, 1);
  return t * t * (3 - 2 * t);
}

export function getScaleDiveMinLogMeters(target: ScaleDiveTargetId): number {
  return target === 'sgr-a' ? SCALE_DIVE_SGRA_MIN_LOG_M : SCALE_DIVE_SOLAR_MIN_LOG_M;
}

export function diveProgressToLogMeters(
  progress: number,
  target: ScaleDiveTargetId
): number {
  const p = clamp(progress, 0, 1);
  const minLog = getScaleDiveMinLogMeters(target);
  return SCALE_DIVE_MAX_LOG_M - p * (SCALE_DIVE_MAX_LOG_M - minLog);
}

export function logMetersToDiveProgress(
  logMeters: number,
  target: ScaleDiveTargetId
): number {
  const minLog = getScaleDiveMinLogMeters(target);
  const span = SCALE_DIVE_MAX_LOG_M - minLog;
  return clamp((SCALE_DIVE_MAX_LOG_M - logMeters) / Math.max(span, 1e-6), 0, 1);
}

export function getMilestonesForTarget(target: ScaleDiveTargetId): ScaleDiveMilestone[] {
  return target === 'sgr-a' ? SGRA_DIVE_MILESTONES : SOLAR_DIVE_MILESTONES;
}

/**
 * Formats an astronomical length given in log10(meters) into human-readable
 * astrophysical units (Mpc -> kpc -> pc -> ly -> AU -> km).
 */
export function formatCosmicScaleMeters(logMeters: number): string {
  const meters = Math.pow(10, logMeters);
  const MPC = 3.08567758e22;
  const KPC = 3.08567758e19;
  const PC = 3.08567758e16;
  const LY = 9.46073047e15;
  const AU = 1.49597871e11;

  if (meters >= 0.5 * MPC) {
    const v = meters / MPC;
    return v >= 10 ? `${v.toFixed(0)} Mpc` : `${v.toFixed(2)} Mpc`;
  }
  if (meters >= 0.5 * KPC) {
    const v = meters / KPC;
    return v >= 10 ? `${v.toFixed(1)} kpc` : `${v.toFixed(2)} kpc`;
  }
  if (meters >= 4.0 * LY) {
    const v = meters / PC;
    return v >= 10 ? `${v.toFixed(0)} pc` : `${v.toFixed(1)} pc`;
  }
  if (meters >= 0.05 * LY) {
    const v = meters / LY;
    return v >= 10 ? `${v.toFixed(1)} ly` : `${v.toFixed(2)} ly`;
  }
  if (meters >= 0.01 * AU) {
    const v = meters / AU;
    return v >= 100 ? `${v.toFixed(0)} AU` : v >= 10 ? `${v.toFixed(1)} AU` : `${v.toFixed(2)} AU`;
  }
  const km = meters / 1000;
  if (km >= 100_000) {
    return `${(km / 1e6).toFixed(2)}M km`;
  }
  if (km >= 1000) {
    return `${Math.round(km).toLocaleString()} km`;
  }
  return `${Math.round(km)} km`;
}

/**
 * Evaluates all nested floating-origin scale-band weights, exponential scale factors,
 * smooth camera distance, and Orion-Arm pivot offset for any continuous logarithmic
 * zoom depth across 19.5 orders of magnitude (100 Mpc -> 100 km / Sgr A* Horizon).
 */
export function computeScaleDiveRigState(
  logMetersInput: number,
  target: ScaleDiveTargetId
): ScaleDiveRigState {
  const minLog = getScaleDiveMinLogMeters(target);
  const logMeters = clamp(logMetersInput, minLog, SCALE_DIVE_MAX_LOG_M);
  const progress = logMetersToDiveProgress(logMeters, target);

  // Band 0: Cosmic Web & Laniakea Supercluster (24.49 -> 21.1)
  const webOpacity = smoothstep(21.1, 22.35, logMeters);
  const webScale = Math.pow(10, clamp((23.85 - logMeters) * 0.72, -0.55, 2.0));

  // Band 1: Live 340K-Star Observatory Milky Way
  const galFadeIn = smoothstep(22.85, 21.65, logMeters);
  const galFadeOut =
    target === 'sgr-a'
      ? smoothstep(15.2, 17.6, logMeters)
      : smoothstep(18.0, 19.35, logMeters);
  const galaxyOpacity = galFadeIn * galFadeOut;

  // Pivot smoothly glides to Orion Arm (8.2 kpc = 16.4 world units) for Solar System dive
  const pivotX =
    target === 'solar-system'
      ? ORION_ARM_WORLD_X * smoothstep(21.1, 19.2, logMeters)
      : 0.0;

  // Smooth monotonic camera orbit radius (zero abrupt jumps across all 19 orders of magnitude)
  let cameraDistance: number;
  if (logMeters >= 22.3) {
    // Band 0 outer web framing: 175 -> 160
    const u = (SCALE_DIVE_MAX_LOG_M - logMeters) / (SCALE_DIVE_MAX_LOG_M - 22.3);
    cameraDistance = 175 - u * 15;
  } else if (logMeters >= 19.2) {
    // Band 1 Milky Way plunge: 160 -> 18 (native Observatory scale!)
    const u = (22.3 - logMeters) / (22.3 - 19.2);
    const logD = Math.log(160) * (1 - u) + Math.log(18) * u;
    cameraDistance = Math.exp(logD);
  } else if (target === 'sgr-a') {
    // Plunge cleanly from galactic core (18) straight up to Sgr A* Schwarzschild photon ring (6.4)
    const u = clamp((19.2 - logMeters) / (19.2 - SCALE_DIVE_SGRA_MIN_LOG_M), 0, 1);
    cameraDistance = 18.0 - 11.6 * Math.pow(u, 0.72);
  } else if (logMeters >= 7.5) {
    // Local Stars -> Heliosphere -> Solar System -> Blue Marble Earth approach: 18 -> 9.6
    const u = (19.2 - logMeters) / (19.2 - 7.5);
    cameraDistance = 18.0 - 8.4 * u;
  } else {
    // Final Blue Marble -> 100 km Kármán atmospheric horizon plunge: 9.6 -> 5.4
    const u = clamp((7.5 - logMeters) / (7.5 - SCALE_DIVE_SOLAR_MIN_LOG_M), 0, 1);
    cameraDistance = 9.6 - 4.2 * u;
  }

  // Band 1B: Sagittarius A* RK4 Geodesic Event Horizon Reveal
  const sgrACoreReveal =
    target === 'sgr-a' ? smoothstep(17.6, 13.4, logMeters) : 0.0;

  // Band 2: Interstellar Neighborhood (Solar) or Galactic Nuclear S-Star Cluster (Sgr A*)
  const interstellarOpacity =
    target === 'sgr-a'
      ? smoothstep(19.6, 18.2, logMeters) * smoothstep(11.6, 14.0, logMeters)
      : smoothstep(19.5, 18.1, logMeters) * smoothstep(12.2, 14.2, logMeters);
  const interstellarAnchor = target === 'sgr-a' ? 16.5 : 16.0;
  const interstellarScale = Math.pow(
    10,
    clamp((interstellarAnchor - logMeters) * 0.42, -1.1, 1.55)
  );

  // Band 3: Procedural Solar System (Blazing Sun + Ringed Saturn + Planetary Orbits)
  const solarSystemOpacity =
    target === 'solar-system'
      ? smoothstep(14.8, 13.0, logMeters) * smoothstep(6.6, 8.2, logMeters)
      : 0.0;
  // At logM = 11.17 (1 AU), solarSystemScale = 1.0 (full Sun + Saturn + Earth framing!)
  const solarSystemScale = Math.pow(10, clamp((11.17 - logMeters) * 0.46, -1.65, 1.95));

  // Band 4: Living Blue Earth + Moon + Rayleigh Atmosphere
  const earthOpacity =
    target === 'solar-system' ? smoothstep(11.9, 9.8, logMeters) : 0.0;
  // Smoothly swells Earth from a crisp pale blue dot (0.14 at 1 AU) -> full hero Blue Marble (2.5 at 7.4) -> sweeping orbital horizon (4.65 at 5.0 / 100 km)
  let earthScale = 0.14;
  if (target === 'solar-system') {
    if (logMeters >= 7.5) {
      const u = clamp((11.9 - logMeters) / (11.9 - 7.5), 0, 1);
      earthScale = 0.14 + 2.38 * Math.pow(u, 2.25);
    } else {
      const u = clamp((7.5 - logMeters) / (7.5 - SCALE_DIVE_SOLAR_MIN_LOG_M), 0, 1);
      earthScale = 2.52 + 2.05 * Math.pow(u, 1.15);
    }
  }

  // Classify current cosmic scale band & label
  let band: ScaleDiveBandId;
  let bandLabel: string;
  if (logMeters >= 23.0) {
    band = 'cosmic-web';
    bandLabel = 'Cosmic Web Filaments';
  } else if (logMeters >= 21.6) {
    band = 'supercluster';
    bandLabel = 'Laniakea Supercluster';
  } else if (logMeters >= 19.1) {
    band = 'milky-way';
    bandLabel = target === 'sgr-a' ? 'Milky Way Core Approach' : 'Milky Way · Orion Arm';
  } else if (target === 'sgr-a') {
    if (logMeters >= 13.6) {
      band = 'nuclear-cluster';
      bandLabel = 'Galactic Center S-Stars';
    } else {
      band = 'event-horizon';
      bandLabel = 'Sagittarius A* Horizon';
    }
  } else if (logMeters >= 13.8) {
    band = 'interstellar';
    bandLabel = 'Local Interstellar Bubble';
  } else if (logMeters >= 8.9) {
    band = 'solar-system';
    bandLabel = 'Inner Solar System';
  } else {
    band = 'earth-horizon';
    bandLabel = logMeters <= 6.2 ? 'Earth Kármán Horizon' : 'Living Blue Earth';
  }

  const formattedScale = formatCosmicScaleMeters(logMeters);
  const powerLabel = `10^${logMeters.toFixed(1)} m`;

  return {
    target,
    logMeters,
    progress,
    band,
    bandLabel,
    formattedScale,
    powerLabel,
    cameraDistance,
    pivotX,
    webOpacity,
    webScale,
    galaxyOpacity,
    sgrACoreReveal,
    interstellarOpacity,
    interstellarScale,
    solarSystemOpacity,
    solarSystemScale,
    earthOpacity,
    earthScale,
  };
}
