import { describe, expect, it } from 'vitest';
import {
  computeBinaryBhMergerState,
  computeMorrisThorneRadius,
} from '../cosmosPhysics';
import { GALAXY_PRESETS } from '../presets';
import {
  decodeCosmosScenarioFromQuery,
  decodeModeFromQuery,
  encodeConfigToQuery,
} from '../../utils/urlState';

describe('Cosmos Phenomena Physics & URL Serialization', () => {
  it('enforces Morris–Thorne minimum throat radius b0 at l = 0 and symmetric flare', () => {
    expect(computeMorrisThorneRadius(0, 3.6)).toBeCloseTo(3.6, 6);
    expect(computeMorrisThorneRadius(-5, 3.6)).toBeCloseTo(
      computeMorrisThorneRadius(5, 3.6),
      6
    );
    expect(computeMorrisThorneRadius(4.8, 3.6)).toBeGreaterThan(3.6);
  });

  it('evolves Peters–Mathews binary black holes cleanly from inspiral to coalescence to ringdown', () => {
    const early = computeBinaryBhMergerState(1.0, 0.65, 1.0);
    const late = computeBinaryBhMergerState(10.0, 0.65, 1.0);
    const plunge = computeBinaryBhMergerState(13.2, 0.65, 1.0);
    const ringdown = computeBinaryBhMergerState(16.0, 0.65, 1.0);

    expect(early.phase).toBe('inspiral');
    expect(late.phase).toBe('inspiral');
    expect(late.separationRs).toBeLessThan(early.separationRs);
    expect(late.gwChirpFactor).toBeGreaterThan(early.gwChirpFactor);

    expect(plunge.phase).toBe('coalescence');
    expect(plunge.separationRs).toBeLessThan(late.separationRs);

    expect(ringdown.phase).toBe('ringdown');
    expect(ringdown.separationRs).toBe(0);
    expect(ringdown.rs1).toBe(0);
    expect(ringdown.gwWaveRadius).toBeGreaterThan(plunge.gwWaveRadius);
  });

  it('round-trips cosmos mode and phenomenon slug cleanly via query params', () => {
    const base = GALAXY_PRESETS[0]!.config;
    const wormholeQuery = encodeConfigToQuery(base, {
      mode: 'cosmos',
      cosmosScenario: 'wormhole',
    });
    expect(wormholeQuery).toBe('?mode=cosmos&ph=wormhole');
    expect(decodeModeFromQuery(wormholeQuery)).toBe('cosmos');
    expect(decodeCosmosScenarioFromQuery(wormholeQuery)).toBe('wormhole');

    const bhQuery = encodeConfigToQuery(base, {
      mode: 'cosmos',
      cosmosScenario: 'bh-merger',
    });
    expect(bhQuery).toBe('?mode=cosmos&ph=bh-merger');
    expect(decodeModeFromQuery(bhQuery)).toBe('cosmos');
    expect(decodeCosmosScenarioFromQuery(bhQuery)).toBe('bh-merger');
  });
});
