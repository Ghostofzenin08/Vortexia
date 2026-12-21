import * as THREE from 'three';
import type { DirectorRailId } from '../types/galaxy';

export interface DirectorRailSpec {
  id: DirectorRailId;
  name: string;
  durationSec: number;
  requiresMerger: boolean;
}

export const DIRECTOR_RAILS: DirectorRailSpec[] = [
  {
    id: 'grand-flythrough',
    name: 'Grand Flythrough',
    durationSec: 18,
    requiresMerger: false,
  },
  {
    id: 'core-dive',
    name: 'Core Dive',
    durationSec: 16,
    requiresMerger: false,
  },
  {
    id: 'merger-timelapse',
    name: 'Merger Time-Lapse',
    durationSec: 20,
    requiresMerger: true,
  },
];

export interface ActiveDirectorTrack {
  id: DirectorRailId;
  durationSec: number;
  elapsedSec: number;
  positionCurve: THREE.CatmullRomCurve3;
  targetCurve: THREE.CatmullRomCurve3;
  trackBarycenter: boolean;
}

export function createDirectorTrack(
  id: DirectorRailId,
  blackHoleMass: number
): ActiveDirectorTrack {
  const m = Math.max(0.4, Math.min(3.0, blackHoleMass));
  const spec = DIRECTOR_RAILS.find((r) => r.id === id) ?? DIRECTOR_RAILS[0]!;

  if (id === 'grand-flythrough') {
    const positionCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 3.8, 86),
        new THREE.Vector3(34, 7.2, 42),
        new THREE.Vector3(24, 4.6, -12),
        new THREE.Vector3(-12, 14.5, -36),
        new THREE.Vector3(-34, 34, 24),
        new THREE.Vector3(-8, 46, 68),
      ],
      false,
      'centripetal',
      0.5
    );

    const targetCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(8, 0, 6),
        new THREE.Vector3(4, -0.5, -4),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 0),
      ],
      false,
      'centripetal',
      0.5
    );

    return {
      id,
      durationSec: spec.durationSec,
      elapsedSec: 0,
      positionCurve,
      targetCurve,
      trackBarycenter: false,
    };
  }

  if (id === 'core-dive') {
    const rClose = 9.4 * m;
    const positionCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(14, 36, 66),
        new THREE.Vector3(20, 18, 34),
        new THREE.Vector3(12, 7.5, 16),
        new THREE.Vector3(rClose * 0.85, rClose * 0.28, rClose * 0.92),
        new THREE.Vector3(-rClose * 0.25, rClose * 0.14, rClose * 0.98),
        new THREE.Vector3(-rClose * 0.95, rClose * 0.22, rClose * 0.35),
      ],
      false,
      'centripetal',
      0.5
    );

    const targetCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 0),
      ],
      false,
      'centripetal',
      0.5
    );

    return {
      id,
      durationSec: spec.durationSec,
      elapsedSec: 0,
      positionCurve,
      targetCurve,
      trackBarycenter: false,
    };
  }

  // Merger Time-Lapse: orbits continuously around the live moving barycenter
  const positionCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, 58, 78),
      new THREE.Vector3(64, 42, 44),
      new THREE.Vector3(74, 24, -36),
      new THREE.Vector3(14, 38, -82),
      new THREE.Vector3(-62, 52, -32),
      new THREE.Vector3(-42, 62, 64),
    ],
    false,
    'centripetal',
    0.5
  );

  const targetCurve = new THREE.CatmullRomCurve3(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0)],
    false,
    'centripetal',
    0.5
  );

  return {
    id,
    durationSec: spec.durationSec,
    elapsedSec: 0,
    positionCurve,
    targetCurve,
    trackBarycenter: true,
  };
}

/** Smooth cubic ease-in-out parameterization for gentle start/end velocity. */
export function easeRailProgress(tRaw: number): number {
  const t = Math.max(0, Math.min(1, tRaw));
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
