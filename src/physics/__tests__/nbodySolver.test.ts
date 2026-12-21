import { describe, expect, it } from 'vitest';
import {
  computeCorePairEnergy,
  computeCorePairMomentum,
  createMergerSandbox,
  spawnRogueBlackHole,
  stepVelocityVerlet,
  updateSandboxDarkMatter,
} from '../nbodySolver';
import {
  buildPotentialParams,
  computeCircularVelocityKms,
  sampleRotationCurve,
} from '../potentials';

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

    const e0 = computeCorePairEnergy(state.cores[0], state.cores[1]);
    const p0 = computeCorePairMomentum(state.cores[0], state.cores[1]);

    // Integrate 400 symplectic steps (~128 Myr)
    for (let i = 0; i < 400; i++) {
      stepVelocityVerlet(state, 0.025);
    }

    const e1 = computeCorePairEnergy(state.cores[0], state.cores[1]);
    const p1 = computeCorePairMomentum(state.cores[0], state.cores[1]);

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

    const e0 = computeCorePairEnergy(state.cores[0], state.cores[1]);
    for (let i = 0; i < 200; i++) {
      stepVelocityVerlet(state, 0.032);
    }
    const e1 = computeCorePairEnergy(state.cores[0], state.cores[1]);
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
    expect(state.cores[0].potential.haloMass).toBe(0);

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
  });
});
