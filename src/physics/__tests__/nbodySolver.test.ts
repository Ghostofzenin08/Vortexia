import { describe, expect, it } from 'vitest';
import {
  advanceMergerPhaseTracker,
  computeAllStarAccelerations,
  computeCorePairAccelerations,
  computeCorePairEnergy,
  computeCorePairMomentum,
  createMergerPhaseTracker,
  createMergerSandbox,
  spawnRogueBlackHole,
  stepVelocityVerlet,
  updateSandboxDarkMatter,
} from '../nbodySolver';
import {
  addGalaxyAcceleration,
  buildPotentialParams,
  computeCircularVelocityKms,
  rotateByTilt,
  sampleRotationCurve,
} from '../potentials';

/** Returns the eigenvector (unit normal) and RMS thickness (sqrt(lambda_min)) of a 3x3 symmetric matrix via Jacobi iteration. */
function smallestPrincipalAxis(m: [number, number, number, number, number, number]): {
  normal: [number, number, number];
  rmsThickness: number;
} {
  // Symmetric 3x3 matrix [m00, m01, m02, m11, m12, m22]
  const a = [
    [m[0], m[1], m[2]],
    [m[1], m[3], m[4]],
    [m[2], m[4], m[5]],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let iter = 0; iter < 30; iter++) {
    let p = 0;
    let q = 1;
    let maxVal = Math.abs(a[0]![1]!);
    for (const [i, j] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const) {
      const val = Math.abs(a[i]![j]!);
      if (val > maxVal) {
        maxVal = val;
        p = i;
        q = j;
      }
    }
    if (maxVal < 1e-12) break;

    const app = a[p]![p]!;
    const aqq = a[q]![q]!;
    const apq = a[p]![q]!;
    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    a[p]![p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    a[q]![q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    a[p]![q] = 0;
    a[q]![p] = 0;

    for (let r = 0; r < 3; r++) {
      if (r !== p && r !== q) {
        const arp = a[r]![p]!;
        const arq = a[r]![q]!;
        a[r]![p] = c * arp - s * arq;
        a[p]![r] = a[r]![p]!;
        a[r]![q] = s * arp + c * arq;
        a[q]![r] = a[r]![q]!;
      }
      const vrp = v[r]![p]!;
      const vrq = v[r]![q]!;
      v[r]![p] = c * vrp - s * vrq;
      v[r]![q] = s * vrp + c * vrq;
    }
  }

  let minIdx = 0;
  for (let i = 1; i < 3; i++) {
    if (a[i]![i]! < a[minIdx]![minIdx]!) {
      minIdx = i;
    }
  }
  return {
    normal: [v[0]![minIdx]!, v[1]![minIdx]!, v[2]![minIdx]!],
    rmsThickness: Math.sqrt(Math.max(0, a[minIdx]![minIdx]!)),
  };
}

function measureDiskTiltAndThickness(
  positions: Float32Array,
  velocities: Float32Array,
  cx: number,
  cy: number,
  cz: number,
  vxCore: number,
  vyCore: number,
  vzCore: number,
  startStar: number,
  endStar: number
): { geometricTiltDeg: number; angularMomentumTiltDeg: number; rmsThickness: number } {
  let m00 = 0;
  let m01 = 0;
  let m02 = 0;
  let m11 = 0;
  let m12 = 0;
  let m22 = 0;
  let lxSum = 0;
  let lySum = 0;
  let lzSum = 0;
  const count = endStar - startStar;

  for (let i = startStar; i < endStar; i++) {
    const o3 = i * 3;
    const dx = positions[o3]! - cx;
    const dy = positions[o3 + 1]! - cy;
    const dz = positions[o3 + 2]! - cz;
    const dvx = velocities[o3]! - vxCore;
    const dvy = velocities[o3 + 1]! - vyCore;
    const dvz = velocities[o3 + 2]! - vzCore;

    m00 += dx * dx;
    m01 += dx * dy;
    m02 += dx * dz;
    m11 += dy * dy;
    m12 += dy * dz;
    m22 += dz * dz;

    lxSum += dy * dvz - dz * dvy;
    lySum += dz * dvx - dx * dvz;
    lzSum += dx * dvy - dy * dvx;
  }

  const { normal, rmsThickness } = smallestPrincipalAxis([
    m00 / count,
    m01 / count,
    m02 / count,
    m11 / count,
    m12 / count,
    m22 / count,
  ]);
  const geometricTiltDeg =
    (Math.acos(Math.min(1, Math.abs(normal[1]))) * 180) / Math.PI;
  const lMag = Math.hypot(lxSum, lySum, lzSum);
  const angularMomentumTiltDeg =
    (Math.acos(Math.min(1, Math.abs(lySum / Math.max(lMag, 1e-12)))) * 180) /
    Math.PI;

  return { geometricTiltDeg, angularMomentumTiltDeg, rmsThickness };
}

describe('Gravitational Potentials & Rotation Curve', () => {
  it('reproduces Milky Way scale circular velocity (~200-230 km/s at 8.2 kpc) with NFW halo', () => {
    const params = buildPotentialParams(1.0, 1.0, 1.0);
    const vSolar = computeCircularVelocityKms(8.2, params);
    expect(vSolar).toBeGreaterThan(195);
    expect(vSolar).toBeLessThan(245);
  });

  it('drops outer rotation curve when NFW dark matter halo is reduced to zero', () => {
    const curveWithHalo = sampleRotationCurve(1.0, 1.0, 24, 24);
    const outer = curveWithHalo[curveWithHalo.length - 1]!;
    expect(outer.totalKms).toBeGreaterThan(outer.baryonicKms + 45);

    const curveNoHalo = sampleRotationCurve(0.0, 1.0, 24, 24);
    const outerNoHalo = curveNoHalo[curveNoHalo.length - 1]!;
    expect(outerNoHalo.totalKms).toBeCloseTo(outerNoHalo.baryonicKms, 4);
  });
});

describe('Velocity-Verlet (Leapfrog) N-Body Core & Merger Integrator', () => {
  it('conserves energy and linear momentum for conservative core-pair orbits (friction = 0)', () => {
    const state = createMergerSandbox({
      scenario: 'mw-andromeda',
      starCount: 4_000,
      darkMatterHalo: 1.0,
      blackHoleMass: 1.0,
      dynamicalFriction: 0.0,
      seed: 12345,
    });

    const e0 = computeCorePairEnergy(state.cores[0]!, state.cores[1]!);
    const p0 = computeCorePairMomentum(state.cores[0]!, state.cores[1]!);

    // Integrate 400 symplectic steps (~128 Myr)
    for (let i = 0; i < 400; i++) {
      stepVelocityVerlet(state, 0.025);
    }

    const e1 = computeCorePairEnergy(state.cores[0]!, state.cores[1]!);
    const p1 = computeCorePairMomentum(state.cores[0]!, state.cores[1]!);

    const relEnergyDrift = Math.abs((e1 - e0) / Math.abs(e0));
    expect(relEnergyDrift).toBeLessThan(1e-3);
    expect(Math.abs(p1[0] - p0[0])).toBeLessThan(1e-6);
    expect(Math.abs(p1[1] - p0[1])).toBeLessThan(1e-6);
    expect(Math.abs(p1[2] - p0[2])).toBeLessThan(1e-6);
  });

  it('dissipates orbital energy and shrinks separation under Chandrasekhar dynamical friction', () => {
    const state = createMergerSandbox({
      scenario: 'mw-andromeda',
      starCount: 4_000,
      darkMatterHalo: 1.0,
      blackHoleMass: 1.0,
      dynamicalFriction: 0.8,
      seed: 12345,
    });

    const e0 = computeCorePairEnergy(state.cores[0]!, state.cores[1]!);
    for (let i = 0; i < 200; i++) {
      stepVelocityVerlet(state, 0.032);
    }
    const e1 = computeCorePairEnergy(state.cores[0]!, state.cores[1]!);
    expect(e1).toBeLessThan(e0);
  });

  it('injects a Plummer rogue black hole and alters dark matter potential cleanly without NaNs', () => {
    const state = createMergerSandbox({
      scenario: 'm51-flyby',
      starCount: 4_000,
      darkMatterHalo: 1.0,
      blackHoleMass: 1.0,
      seed: 99,
    });

    spawnRogueBlackHole(state, 10, 0, 10, -5, 0, -4, 6.0);
    updateSandboxDarkMatter(state, 0.0, 1.0);
    expect(state.cores[0]!.potential.haloMass).toBe(0);

    for (let i = 0; i < 40; i++) {
      stepVelocityVerlet(state, 0.032);
    }

    let invalid = 0;
    for (let i = 0; i < state.positions.length; i++) {
      if (!Number.isFinite(state.positions[i]) || !Number.isFinite(state.velocities[i])) {
        invalid++;
      }
    }
    expect(invalid).toBe(0);
    expect(state.rogues.length).toBe(1);
    expect(state.cores[1]!.potential.tiltX).toBe(state.cores[1]!.tiltX);
    expect(state.cores[1]!.potential.tiltZ).toBe(state.cores[1]!.tiltZ);
  });

  it('rotates acceleration equivariantly with the galaxy tilt in addGalaxyAcceleration', () => {
    const tiltX = 0.48;
    const tiltZ = 0.26;
    const flat = buildPotentialParams(1.0, 1.0, 0.65, 0, 0);
    const tilted = buildPotentialParams(1.0, 1.0, 0.65, tiltX, tiltZ);

    const localOffset: [number, number, number] = [9.5, 1.4, -4.2];
    const localAcc = new Float64Array(3);
    addGalaxyAcceleration(
      localOffset[0],
      localOffset[1],
      localOffset[2],
      0,
      0,
      0,
      flat,
      localAcc,
      0
    );

    const center: [number, number, number] = [12, -3, 7];
    const [wx, wy, wz] = rotateByTilt(...localOffset, tiltX, tiltZ);
    const worldAcc = new Float64Array(3);
    addGalaxyAcceleration(
      center[0] + wx,
      center[1] + wy,
      center[2] + wz,
      center[0],
      center[1],
      center[2],
      tilted,
      worldAcc,
      0
    );

    const [expectedAx, expectedAy, expectedAz] = rotateByTilt(
      localAcc[0]!,
      localAcc[1]!,
      localAcc[2]!,
      tiltX,
      tiltZ
    );
    expect(worldAcc[0]).toBeCloseTo(expectedAx, 10);
    expect(worldAcc[1]).toBeCloseTo(expectedAy, 10);
    expect(worldAcc[2]).toBeCloseTo(expectedAz, 10);
  });

  it('keeps tilt and disk thickness when an isolated tilted disk evolves over 320 Myr', () => {
    const state = createMergerSandbox({
      scenario: 'mw-andromeda',
      starCount: 4_000,
      darkMatterHalo: 1.0,
      blackHoleMass: 1.0,
      dynamicalFriction: 0.0,
      seed: 202612,
    });

    // Isolate the ~31 deg tilted companion galaxy (core 1) by removing core 0's gravity
    const c0 = state.cores[0]!;
    const c1 = state.cores[1]!;
    c0.effectiveMass = 0;
    c0.massScale = 0;
    c0.potential = {
      bulgeMass: 0,
      bulgeScale: 1,
      diskMass: 0,
      diskScaleA: 1,
      diskScaleB: 1,
      haloMass: 0,
      haloScaleR: 1,
      smbhMass: 0,
      tiltX: 0,
      tiltZ: 0,
    };

    computeCorePairAccelerations(c0, c1, 0);
    computeAllStarAccelerations(state);

    const primaryStars = Math.floor(state.starCount * 0.58);
    const companionCount = state.starCount - primaryStars;
    const companionBulgeCount = Math.floor(companionCount * 0.16);
    const diskStart = primaryStars + companionBulgeCount;
    const diskEnd = state.starCount;

    const before = measureDiskTiltAndThickness(
      state.positions,
      state.velocities,
      c1.x,
      c1.y,
      c1.z,
      c1.vx,
      c1.vy,
      c1.vz,
      diskStart,
      diskEnd
    );

    // 1000 steps * 0.032 = 32.0 simTime = 320 Myr
    for (let step = 0; step < 1000; step++) {
      stepVelocityVerlet(state, 0.032);
    }

    const after = measureDiskTiltAndThickness(
      state.positions,
      state.velocities,
      c1.x,
      c1.y,
      c1.z,
      c1.vx,
      c1.vy,
      c1.vz,
      diskStart,
      diskEnd
    );

    expect(before.geometricTiltDeg).toBeGreaterThan(29);
    expect(before.geometricTiltDeg).toBeLessThan(33);
    expect(Math.abs(after.geometricTiltDeg - before.geometricTiltDeg)).toBeLessThan(1.0);
    expect(
      Math.abs(after.angularMomentumTiltDeg - before.angularMomentumTiltDeg)
    ).toBeLessThan(0.5);
    expect(after.rmsThickness).toBeLessThan(before.rmsThickness * 1.4);
  });

  it('populates linear spectral colors plus gas and H-II starburst tracer kinds in Merger sandbox', () => {
    const state = createMergerSandbox({
      scenario: 'mw-andromeda',
      starCount: 4_000,
      darkMatterHalo: 1.0,
      blackHoleMass: 1.0,
      seed: 4242,
    });

    let stars = 0;
    let gas = 0;
    let hii = 0;
    let invalid = 0;
    for (let i = 0; i < state.starCount; i++) {
      const k = state.particleKind[i];
      if (k === 0) stars++;
      else if (k === 1) gas++;
      else if (k === 2) hii++;
      const o3 = i * 3;
      if (
        !Number.isFinite(state.colors[o3]) ||
        !Number.isFinite(state.colors[o3 + 1]) ||
        !Number.isFinite(state.colors[o3 + 2])
      ) {
        invalid++;
      }
    }
    expect(invalid).toBe(0);
    expect(stars).toBeGreaterThan(3_000);
    expect(gas).toBeGreaterThan(50);
    expect(hii).toBeGreaterThan(30);
  });

  it('tracks merger encounter phases from initial infall through pericenter and tidal tails', () => {
    const state = createMergerSandbox({
      scenario: 'mw-andromeda',
      starCount: 4_000,
      darkMatterHalo: 1.0,
      blackHoleMass: 1.0,
      dynamicalFriction: 0.55,
      seed: 202612,
    });

    const c0 = state.cores[0]!;
    const c1 = state.cores[1]!;
    const initSep = Math.hypot(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z);
    const tracker = createMergerPhaseTracker(initSep);
    const seen = new Set<string>([tracker.phase]);

    for (let i = 0; i < 650; i++) {
      stepVelocityVerlet(state, 0.032);
      const sep = Math.hypot(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z);
      seen.add(advanceMergerPhaseTracker(tracker, sep, state.simTime));
    }

    expect(seen.has('approach')).toBe(true);
    expect(seen.has('pericenter')).toBe(true);
    expect(seen.has('tidal-tails') || seen.has('coalescence')).toBe(true);
  });
});
