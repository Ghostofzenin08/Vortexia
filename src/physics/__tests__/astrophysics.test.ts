import { describe, expect, it } from 'vitest';
import {
  computeOrbitalAngularSpeed,
  computePitchK,
  createSeededRng,
  evaluateParticlePosition,
  sampleExponentialRadius,
  temperatureToColor,
} from '../astrophysics';
import { generateGalaxyData } from '../galaxyGenerator';
import { GALAXY_PRESETS, getPresetById } from '../presets';
import { decodeConfigFromQuery, encodeConfigToQuery } from '../../utils/urlState';

describe('Astrophysics & Blackbody Mapping', () => {
  it('maps cool stars to warm amber/red and hot stars to blue-white', () => {
    const cool = temperatureToColor(3200);
    const solar = temperatureToColor(5800);
    const hot = temperatureToColor(22000);

    expect(cool[0]).toBeGreaterThan(cool[2]);
    expect(solar[0]).toBeGreaterThan(0.85);
    expect(solar[1]).toBeGreaterThan(0.75);
    expect(hot[2]).toBe(1);
    expect(hot[2]).toBeGreaterThan(hot[0]);
  });

  it('produces deterministic seeded sequences for shareable galaxy URLs', () => {
    const a = createSeededRng(202609);
    const b = createSeededRng(202609);
    const seqA = Array.from({ length: 12 }, () => a.next());
    const seqB = Array.from({ length: 12 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('samples exponential radii within [0, maxRadius]', () => {
    const rng = createSeededRng(42);
    for (let i = 0; i < 500; i++) {
      const r = sampleExponentialRadius(rng, 14, 48);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(48);
    }
  });

  it('maintains flat dark-matter halo orbital support compared to no-halo curve', () => {
    const withHalo = computeOrbitalAngularSpeed(40, 48, 1.1, 1.0);
    const withoutHalo = computeOrbitalAngularSpeed(40, 48, 0.0, 1.0);
    expect(withHalo).toBeGreaterThan(withoutHalo);
  });

  it('keeps density-wave orbital positions finite over long cosmic epochs', () => {
    const [x, y, z] = evaluateParticlePosition({
      orbitRadius: 24,
      baseAngle: 1.1,
      elevation: 0.4,
      orbitSpeed: 0.14,
      armPhase: 0,
      densityWaveAmp: 1.0,
      simTime: 500,
      numArms: 2,
      pitchK: computePitchK(14),
      barRadius: 7.4,
      patternSpeed: 0.18,
      densityWaveStrength: 1.0,
    });
    expect(Number.isFinite(x)).toBe(true);
    expect(Number.isFinite(y)).toBe(true);
    expect(Number.isFinite(z)).toBe(true);
    expect(Math.hypot(x, z)).toBeGreaterThan(20);
  });
});

describe('Galaxy Particle Generator & URL Serialization', () => {
  it('generates valid NaN-free GPU buffers across all presets', () => {
    for (const preset of GALAXY_PRESETS) {
      const data = generateGalaxyData({
        ...preset.config,
        starCount: 12_000,
      });

      expect(data.stars.count).toBe(12_000);
      expect(data.totalParticles).toBeGreaterThan(15_000);
      expect(data.landmarks.length).toBeGreaterThanOrEqual(5);

      let invalidCount = 0;
      for (let i = 0; i < data.stars.count; i++) {
        const orbitRadius = data.stars.orbitRadius[i] ?? NaN;
        const orbitSpeed = data.stars.orbitSpeed[i] ?? NaN;
        const size = data.stars.size[i] ?? 0;
        if (!Number.isFinite(orbitRadius) || !Number.isFinite(orbitSpeed) || size <= 0) {
          invalidCount++;
        }
      }
      expect(invalidCount).toBe(0);
    }
  });

  it('roundtrips customized galaxy config through URL query string', () => {
    const base = {
      ...getPresetById('whirlpool-m51').config,
      seed: 777123,
      numArms: 4,
      pitchAngleDeg: 24,
      agnJets: true,
      densityWaveStrength: 0.45,
    };
    const query = encodeConfigToQuery(base);
    const decoded = decodeConfigFromQuery(query);

    expect(decoded.presetId).toBe('whirlpool-m51');
    expect(decoded.seed).toBe(777123);
    expect(decoded.numArms).toBe(4);
    expect(decoded.pitchAngleDeg).toBe(24);
    expect(decoded.agnJets).toBe(true);
    expect(decoded.densityWaveStrength).toBeCloseTo(0.45, 2);
  });
});
