import { describe, expect, it } from 'vitest';
import {
  computeOrbitalAngularSpeed,
  computePitchK,
  createSeededRng,
  evaluateParticlePosition,
  sampleExponentialRadius,
  srgbToLinearChannel,
  temperatureToColor,
  temperatureToLinearColor,
} from '../astrophysics';
import { generateGalaxyData } from '../galaxyGenerator';
import {
  evaluateLandmarkWorldPosition,
  getLandmarksForPreset,
} from '../landmarks';
import {
  GALAXY_PRESETS,
  getPresetById,
  QUALITY_PARTICLE_COUNTS,
  tierFromStarCount,
} from '../presets';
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

  it('converts sRGB blackbody colors to linear-light RGB cleanly', () => {
    expect(srgbToLinearChannel(0)).toBe(0);
    expect(srgbToLinearChannel(1)).toBeCloseTo(1, 5);
    expect(srgbToLinearChannel(0.5)).toBeCloseTo(0.214, 2);

    const coolLin = temperatureToLinearColor(3400);
    const hotLin = temperatureToLinearColor(22000);
    expect(coolLin[0]).toBeGreaterThan(coolLin[2] * 3);
    expect(hotLin[2]).toBeGreaterThan(hotLin[0] * 2);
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
      expect(data.totalParticles).toBeGreaterThan(14_000);
      expect(data.distantGalaxies.count).toBeGreaterThan(0);
      expect(data.background.spike.length).toBe(data.background.count);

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

    // Whirlpool M51 includes its co-rotating NGC 5195 companion beyond the outer arm tip
    const m51 = getPresetById('whirlpool-m51').config;
    const m51Data = generateGalaxyData({ ...m51, starCount: 12_000 });
    let companionMatches = 0;
    for (let i = 0; i < m51Data.stars.count; i++) {
      if (
        Math.abs((m51Data.stars.orbitSpeed[i] ?? 0) - m51.patternSpeed) < 1e-5 &&
        (m51Data.stars.orbitRadius[i] ?? 0) > m51.galaxyRadius * 0.95
      ) {
        companionMatches++;
      }
    }
    expect(companionMatches).toBeGreaterThan(200);
  });

  it('roundtrips customized galaxy config through URL query string', () => {
    const base = {
      ...getPresetById('whirlpool-m51').config,
      seed: 777123,
      numArms: 4,
      pitchAngleDeg: 24,
      alwaysShowCore: true,
      agnJets: true,
      densityWaveStrength: 0.45,
      infraredBlend: 0.75,
    };
    const query = encodeConfigToQuery(base);
    const decoded = decodeConfigFromQuery(query);

    expect(decoded.presetId).toBe('whirlpool-m51');
    expect(decoded.seed).toBe(777123);
    expect(decoded.numArms).toBe(4);
    expect(decoded.pitchAngleDeg).toBe(24);
    expect(decoded.alwaysShowCore).toBe(true);
    expect(decoded.agnJets).toBe(true);
    expect(decoded.densityWaveStrength).toBeCloseTo(0.45, 2);
    expect(decoded.infraredBlend).toBeCloseTo(0.75, 2);
  });

  it('maps 30K–340K quality tiers and omits n query parameter under auto quality', () => {
    expect(QUALITY_PARTICLE_COUNTS.eco).toBe(30_000);
    expect(QUALITY_PARTICLE_COUNTS.balanced).toBe(60_000);
    expect(QUALITY_PARTICLE_COUNTS.performance).toBe(90_000);
    expect(tierFromStarCount(30_000)).toBe('eco');
    expect(tierFromStarCount(60_000)).toBe('balanced');
    expect(tierFromStarCount(90_000)).toBe('performance');
    expect(tierFromStarCount(190_000)).toBe('ultra');
    expect(tierFromStarCount(340_000)).toBe('extreme');

    const autoConfig = {
      ...getPresetById('vortexia-grand').config,
      starCount: 30_000,
      infraredBlend: 1.0,
    };
    const autoQuery = encodeConfigToQuery(autoConfig, { omitStarCount: true });
    expect(autoQuery).not.toContain('n=');
    expect(autoQuery).toContain('ir=1');

    const manualQuery = encodeConfigToQuery(autoConfig, { omitStarCount: false });
    expect(manualQuery).toContain('n=30000');
  });

  it('evaluates finite co-rotating 3D landmark positions for all presets and Core Dive', () => {
    for (const preset of GALAXY_PRESETS) {
      const landmarks = getLandmarksForPreset(preset.id, false);
      expect(landmarks.length).toBeGreaterThanOrEqual(2);
      for (const lm of landmarks) {
        const [x0, y0, z0] = evaluateLandmarkWorldPosition(lm, preset.config, 0);
        const [x1, y1, z1] = evaluateLandmarkWorldPosition(lm, preset.config, 12);
        expect(Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(z0)).toBe(true);
        expect(Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(z1)).toBe(true);
        if (lm.anchor === 'spiral-arm' || lm.anchor === 'ngc-5195') {
          expect(Math.hypot(x1 - x0, z1 - z0)).toBeGreaterThan(0.5);
        }
      }
    }

    const coreLandmarks = getLandmarksForPreset('vortexia-grand', true);
    expect(coreLandmarks.length).toBeGreaterThanOrEqual(3);
    for (const lm of coreLandmarks) {
      const [x, y, z] = evaluateLandmarkWorldPosition(
        lm,
        getPresetById('vortexia-grand').config,
        0
      );
      expect(Math.hypot(x, y, z)).toBeGreaterThan(0.5);
    }
  });
});
