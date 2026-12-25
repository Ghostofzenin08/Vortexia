import { describe, expect, it } from 'vitest';
import {
  createMergerSandbox,
  MAX_SANDBOX_CORES,
  spawnCustomGalaxy,
  spawnRogueBody,
  stepVelocityVerlet,
} from '../nbodySolver';
import { SandboxHistoryBuffer } from '../sandboxHistory';

describe('Play-God Multi-Galaxy Sandbox & Time Reversal History', () => {
  it('supports Solo Canvas, dropping up to 4 custom galaxies, and slinging black holes & rogue stars', () => {
    const state = createMergerSandbox({
      scenario: 'solo-sandbox',
      starCount: 4_000,
      darkMatterHalo: 1.0,
      blackHoleMass: 1.0,
      seed: 10101,
    });

    expect(state.cores.length).toBe(1);
    expect(state.starCount).toBe(4_000);

    const g2 = spawnCustomGalaxy(state, {
      x: 32,
      y: 2,
      z: -14,
      vx: -4.2,
      vy: 0,
      vz: 2.1,
      blackHoleMass: 1.0,
      addStarCount: 2_000,
    });
    expect(g2).not.toBeNull();
    expect(state.cores.length).toBe(2);
    expect(state.starCount).toBe(6_000);

    const g3 = spawnCustomGalaxy(state, {
      x: -28,
      y: -3,
      z: 22,
      vx: 3.1,
      vy: 0.4,
      vz: -2.8,
      blackHoleMass: 1.0,
      addStarCount: 2_000,
    });
    expect(g3).not.toBeNull();
    expect(state.cores.length).toBe(3);

    const g4 = spawnCustomGalaxy(state, {
      x: 0,
      y: 4,
      z: 36,
      vx: 1.2,
      vy: -0.3,
      vz: -5.0,
      blackHoleMass: 1.0,
      addStarCount: 2_000,
    });
    expect(g4).not.toBeNull();
    expect(state.cores.length).toBe(MAX_SANDBOX_CORES);

    // Enforces core cap cleanly
    const g5 = spawnCustomGalaxy(state, {
      x: 20,
      y: 0,
      z: 20,
      vx: -2,
      vy: 0,
      vz: -2,
      blackHoleMass: 1.0,
      addStarCount: 2_000,
    });
    expect(g5).toBeNull();
    expect(state.cores.length).toBe(MAX_SANDBOX_CORES);

    const bh = spawnRogueBody(state, {
      x: 12,
      y: 0,
      z: 8,
      vx: -4,
      vy: 0,
      vz: -3,
      kind: 'black-hole',
    });
    const star = spawnRogueBody(state, {
      x: -14,
      y: 1,
      z: -6,
      vx: 5,
      vy: -0.2,
      vz: 2,
      kind: 'rogue-star',
    });
    expect(bh.kind).toBe('black-hole');
    expect(star.kind).toBe('rogue-star');
    expect(state.rogues.length).toBe(2);

    for (let i = 0; i < 20; i++) {
      stepVelocityVerlet(state, 0.032);
    }

    for (let i = 0; i < state.positions.length; i++) {
      expect(Number.isFinite(state.positions[i])).toBe(true);
      expect(Number.isFinite(state.velocities[i])).toBe(true);
    }
  });

  it('rewinds cleanly across friction, rogue bodies, and dynamic galaxy drops, then branches forward without drift or NaNs', () => {
    const state = createMergerSandbox({
      scenario: 'mw-andromeda',
      starCount: 4_000,
      darkMatterHalo: 1.0,
      blackHoleMass: 1.0,
      dynamicalFriction: 0.65,
      seed: 777,
    });

    const initialCore0X = state.cores[0]!.x;
    const initialStar0X = state.positions[0]!;
    const history = new SandboxHistoryBuffer(60);
    history.reset(state);

    // Advance 32 steps (~10.2 Myr), recording every 4 steps
    for (let s = 1; s <= 32; s++) {
      stepVelocityVerlet(state, 0.032);
      if (s % 4 === 0) history.record(state);
    }
    const midTime = state.simTime;

    // Inject a Rogue Star and a 3rd Galaxy mid-collision
    spawnRogueBody(state, {
      x: 15,
      y: 0,
      z: 10,
      vx: -5,
      vy: 0,
      vz: -3,
      kind: 'rogue-star',
    });
    spawnCustomGalaxy(state, {
      x: -24,
      y: 2,
      z: 18,
      vx: 4,
      vy: 0,
      vz: -3,
      blackHoleMass: 1.0,
      addStarCount: 2_000,
    });
    history.markTopologyChanged(state);
    expect(state.cores.length).toBe(3);
    expect(state.starCount).toBe(6_000);

    for (let s = 1; s <= 24; s++) {
      stepVelocityVerlet(state, 0.032);
      if (s % 4 === 0) history.record(state);
    }

    // Rewind smoothly to t = 0 (must undo the 3rd galaxy drop & rogue star cleanly!)
    const rewoundZero = history.restoreAtTime(0, state);
    expect(rewoundZero.topologyChanged).toBe(true);
    expect(rewoundZero.clampedTime).toBeCloseTo(0, 5);
    expect(state.cores.length).toBe(2);
    expect(state.starCount).toBe(4_000);
    expect(state.rogues.length).toBe(0);
    expect(state.cores[0]!.x).toBeCloseTo(initialCore0X, 3);
    expect(state.positions[0]!).toBeCloseTo(initialStar0X, 2);

    // Scrub halfway between checkpoints before galaxy drop (smooth interpolation)
    const interp = history.restoreAtTime(midTime * 0.5, state);
    expect(interp.topologyChanged).toBe(false);
    expect(state.simTime).toBeCloseTo(midTime * 0.5, 4);

    // Branch timeline forward from the midpoint after rewinding
    history.prepareForwardResume(state);
    for (let s = 0; s < 16; s++) {
      stepVelocityVerlet(state, 0.032);
    }
    for (let i = 0; i < state.positions.length; i++) {
      expect(Number.isFinite(state.positions[i])).toBe(true);
      expect(Number.isFinite(state.velocities[i])).toBe(true);
    }
  });
});
