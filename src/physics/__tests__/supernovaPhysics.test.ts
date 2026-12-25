import { describe, expect, it } from 'vitest';
import {
  buildDipoleFieldLineGeometryData,
  computeSafeVisualSpinHz,
  computeSupernovaState,
  MAX_SAFE_VISUAL_SPIN_HZ,
  SUPERNOVA_ACT1_END_SEC,
  SUPERNOVA_BOUNCE_SEC,
  SUPERNOVA_REMNANT_SEC,
} from '../supernovaPhysics';
import { decodeCosmosScenarioFromQuery } from '../../utils/urlState';

describe('Core-Collapse Supernova -> Spinning Pulsar physics', () => {
  it('progresses cleanly across all three acts from Red Supergiant to Pulsar remnant', () => {
    const act1 = computeSupernovaState(2.0);
    expect(act1.phase).toBe('red-supergiant');
    expect(act1.starRadius).toBeGreaterThan(4.2);
    expect(act1.starOpacity).toBe(1.0);
    expect(act1.pulsarPower).toBe(0.0);

    const collapse = computeSupernovaState(SUPERNOVA_ACT1_END_SEC + 0.3);
    expect(collapse.phase).toBe('core-collapse');
    expect(collapse.implosionProgress).toBeGreaterThan(0.5);
    expect(collapse.starRadius).toBeLessThan(act1.starRadius);

    const bounce = computeSupernovaState(SUPERNOVA_BOUNCE_SEC + 0.04);
    expect(bounce.phase).toBe('core-collapse');
    expect(bounce.anamorphicFlash).toBeGreaterThan(0.95);
    expect(bounce.detonationCoreFlash).toBeGreaterThan(0.8);
    expect(bounce.chromaticPulse).toBeGreaterThan(0.8);
    expect(bounce.expansionSpeedKms).toBeGreaterThan(10_000);

    const nebula = computeSupernovaState(7.8);
    expect(nebula.phase).toBe('nebula-expansion');
    expect(nebula.nebulaOpacity).toBeGreaterThan(0.75);
    expect(nebula.shockRadiusWorld).toBeGreaterThan(6.0);
    expect(nebula.pulsarPower).toBeGreaterThan(0.0);

    const pulsar = computeSupernovaState(SUPERNOVA_REMNANT_SEC + 2.0, {
      pulsarHz: 30.2,
    });
    expect(pulsar.phase).toBe('pulsar-remnant');
    expect(pulsar.pulsarPower).toBe(1.0);
    expect(pulsar.pulsarHz).toBeCloseTo(30.2, 4);
    expect(pulsar.shockRadiusWorld).toBeGreaterThan(nebula.shockRadiusWorld);
    expect(pulsar.expansionSpeedKms).toBeLessThan(bounce.expansionSpeedKms);
  });

  it('caps visual lighthouse spin rate safely below photosensitivity thresholds across all pulsar frequencies', () => {
    for (const hz of [0.5, 1.0, 11.2, 30.2, 90.0, 120.0]) {
      const safe = computeSafeVisualSpinHz(hz);
      expect(safe).toBeGreaterThan(0);
      expect(safe).toBeLessThanOrEqual(MAX_SAFE_VISUAL_SPIN_HZ);
    }
    expect(computeSafeVisualSpinHz(0.8)).toBeCloseTo(0.8, 3);
    expect(computeSafeVisualSpinHz(120)).toBeGreaterThan(computeSafeVisualSpinHz(11.2));
  });

  it('generates exact 3D magnetic dipole field lines following r(theta) = R_max * sin^2(theta)', () => {
    const shellR = 6.0;
    const data = buildDipoleFieldLineGeometryData({
      azimuthCount: 4,
      shellRadii: [shellR],
      segmentsPerLine: 20,
    });

    expect(data.vertexCount).toBe(4 * 20 * 2);
    expect(data.positions.length).toBe(data.vertexCount * 3);

    for (let i = 0; i < data.vertexCount; i++) {
      const x = data.positions[i * 3]!;
      const y = data.positions[i * 3 + 1]!;
      const z = data.positions[i * 3 + 2]!;
      const r = Math.hypot(x, y, z);
      expect(Number.isFinite(r)).toBe(true);
      const sinTheta = Math.hypot(x, z) / Math.max(r, 1e-6);
      const expectedR = shellR * sinTheta * sinTheta;
      expect(r).toBeCloseTo(expectedR, 4);
    }
  });

  it('decodes ?mode=cosmos&ph=supernova URL state cleanly', () => {
    expect(decodeCosmosScenarioFromQuery('?mode=cosmos&ph=supernova')).toBe('supernova');
  });
});
