import { describe, expect, it } from 'vitest';
import { computeLigoSignalState } from '../../audio/SpaceAudioEngine';
import {
  COSMIC_VOID_RADIUS,
  computeBinaryBhMergerState,
  computeMorrisThorneRadius,
  createTdeSimulation,
  generateCosmicVoidField,
  stepTdeSimulation,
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

    const voidQuery = encodeConfigToQuery(base, {
      mode: 'cosmos',
      cosmosScenario: 'cosmic-void',
    });
    expect(decodeCosmosScenarioFromQuery(voidQuery)).toBe('cosmic-void');

    const tdeQuery = encodeConfigToQuery(base, {
      mode: 'cosmos',
      cosmosScenario: 'tde',
    });
    expect(decodeCosmosScenarioFromQuery(tdeQuery)).toBe('tde');
  });

  it('carves a genuine >90% underdense central Boötes Void enclosed by cosmic-web filaments', () => {
    const field = generateCosmicVoidField(6_000, 12345);
    let insideCount = 0;
    let outsideCount = 0;
    for (let i = 0; i < field.count; i++) {
      const o = i * 3;
      const r = Math.hypot(field.positions[o]!, field.positions[o + 1]!, field.positions[o + 2]!);
      if (r < COSMIC_VOID_RADIUS * 0.9) {
        insideCount++;
      } else {
        outsideCount++;
      }
      expect(Number.isFinite(r)).toBe(true);
    }
    expect(insideCount).toBeGreaterThan(20);
    expect(insideCount / field.count).toBeLessThan(0.02);
    expect(outsideCount).toBeGreaterThan(field.count * 0.98);
    expect(field.filamentVertexCount).toBeGreaterThan(100);
    expect(field.filamentPositions.length).toBe(field.filamentVertexCount * 3);
    expect(field.filamentColors.length).toBe(field.filamentVertexCount * 3);
    for (let i = 0; i < field.filamentPositions.length; i++) {
      expect(Number.isFinite(field.filamentPositions[i]!)).toBe(true);
    }
  });

  it('computes monotonically rising LIGO chirp frequency from inspiral to merger peak and ringdown', () => {
    const baseTelemetry = {
      fps: 60,
      simTimeMyr: 1.0,
      totalParticles: 0,
      starParticles: 0,
      nebulaParticles: 0,
      dustParticles: 0,
      backgroundParticles: 0,
      cameraDistanceKpc: 11,
      coreRadiusKpc: 0.4,
      blackHoleSpin: 0.70,
      eventHorizonRs: 0.86,
      iscoRs: 1.70,
      solarCircleVelocityKms: 215,
      mode: 'cosmos' as const,
      activeTier: 'balanced' as const,
      autoQuality: true,
      coreSeparationKpc: 10,
      mergerPhase: 'approach' as const,
      cosmosScenario: 'bh-merger' as const,
      wormholeSide: 1 as const,
      bhMergerPhase: 'inspiral' as const,
      bhSeparationRs: 4.4,
      gwChirpFactor: 1.1,
      voidInside: false,
      voidDistanceMpc: 120,
      voidGalaxyCount: 140,
      tdePhase: 'approach' as const,
      tdeStretchRatio: 1.0,
      supernovaPhase: 'red-supergiant' as const,
      supernovaShockRadiusPc: 0,
      supernovaExpansionKms: 0,
      supernovaPulsarHz: 11.2,
      supernovaPulsarPower: 0,
      scaleDiveTarget: 'solar-system' as const,
      scaleDiveLogMeters: 24.49,
      scaleDiveProgress: 0,
      scaleDiveBand: 'cosmic-web' as const,
      scaleDiveBandLabel: 'Cosmic Web Filaments',
      scaleDiveFormattedScale: '100 Mpc',
      scaleDiveAutoPlaying: false,
      multiverseBubbleCount: 3,
      multiverseInsideId: null,
      multiverseInsideName: null,
      multiverseConstantsLabel: '5D Bulk',
      multiverseEvent: 'idle' as const,
      rogueCount: 0,
      timeScale: 1.0,
      sandboxGalaxyCount: 2,
      sandboxHistoryMinMyr: 0,
      sandboxHistoryMaxMyr: 0,
      sandboxCanRewind: false,
      contextLost: false,
    };

    const early = computeLigoSignalState(baseTelemetry);
    const lateInspiral = computeLigoSignalState({
      ...baseTelemetry,
      bhSeparationRs: 1.6,
      gwChirpFactor: 4.8,
    });
    const peak = computeLigoSignalState({
      ...baseTelemetry,
      bhMergerPhase: 'coalescence',
      bhSeparationRs: 0.4,
      gwChirpFactor: 6.5,
    });
    const ringdown = computeLigoSignalState({
      ...baseTelemetry,
      bhMergerPhase: 'ringdown',
      bhSeparationRs: 0.0,
      gwChirpFactor: 1.4,
    });

    expect(early.frequencyHz).toBeGreaterThanOrEqual(45);
    expect(lateInspiral.frequencyHz).toBeGreaterThan(early.frequencyHz);
    expect(peak.frequencyHz).toBeGreaterThanOrEqual(260);
    expect(peak.strainNormalized).toBeGreaterThan(early.strainNormalized);
    expect(ringdown.frequencyHz).toBeLessThan(peak.frequencyHz);
  });

  it('stretches and heats an infalling star cleanly through Hills tidal disruption and fallback flare', () => {
    const tde = createTdeSimulation({ particleCount: 400, bhMass: 1.0, impactFactor: 0.62 });
    expect(tde.phase).toBe('approach');
    expect(tde.disrupted).toBe(false);

    for (let s = 0; s < 160; s++) {
      stepTdeSimulation(tde, 0.02);
    }
    expect(tde.disrupted).toBe(true);
    expect(tde.stretchRatio).toBeGreaterThan(3.0);
    expect(tde.phase === 'spaghettification' || tde.phase === 'accretion-flare').toBe(true);

    for (let i = 0; i < tde.count * 3; i++) {
      expect(Number.isFinite(tde.positions[i]!)).toBe(true);
    }
  });
});
