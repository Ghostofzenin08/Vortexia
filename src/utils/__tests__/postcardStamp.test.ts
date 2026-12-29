import { describe, expect, it, vi } from 'vitest';
import type { SimTelemetry } from '../../types/galaxy';
import {
  buildPostcardStampData,
  POSTCARD_WATERMARK,
  renderPostcardStamp,
} from '../postcardStamp';

function makeTelemetry(overrides: Partial<SimTelemetry> = {}): SimTelemetry {
  return {
    fps: 60,
    simTimeMyr: 124.6,
    totalParticles: 193_464,
    starParticles: 190_000,
    nebulaParticles: 0,
    dustParticles: 0,
    backgroundParticles: 3_464,
    cameraDistanceKpc: 36.4,
    coreRadiusKpc: 0.36,
    blackHoleSpin: 0.70,
    eventHorizonRs: 0.86,
    iscoRs: 1.70,
    solarCircleVelocityKms: 220,
    mode: 'observatory',
    activeTier: 'ultra',
    autoQuality: true,
    coreSeparationKpc: 18.2,
    mergerPhase: 'tidal-tails',
    cosmosScenario: 'wormhole',
    wormholeSide: 1,
    bhMergerPhase: 'inspiral',
    bhSeparationRs: 3.1,
    gwChirpFactor: 2.8,
    voidInside: false,
    voidDistanceMpc: 72,
    voidGalaxyCount: 140,
    tdePhase: 'spaghettification',
    tdeStretchRatio: 28.4,
    supernovaPhase: 'red-supergiant',
    supernovaShockRadiusPc: 0,
    supernovaExpansionKms: 0,
    supernovaPulsarHz: 11.2,
    supernovaPulsarPower: 0,
    scaleDiveTarget: 'solar-system',
    scaleDiveLogMeters: 24.49,
    scaleDiveProgress: 0,
    scaleDiveBand: 'cosmic-web',
    scaleDiveBandLabel: 'Cosmic Web Filaments',
    scaleDiveFormattedScale: '100 Mpc',
    scaleDiveAutoPlaying: false,
    multiverseBubbleCount: 3,
    multiverseInsideId: null,
    multiverseInsideName: null,
    multiverseConstantsLabel: '5D Bulk',
    multiverseEvent: 'idle',
    rogueCount: 0,
    timeScale: 1.0,
    sandboxGalaxyCount: 2,
    sandboxHistoryMinMyr: 0,
    sandboxHistoryMaxMyr: 0,
    sandboxCanRewind: false,
    contextLost: false,
    ...overrides,
  };
}

describe('buildPostcardStampData', () => {
  it('formats Observatory optical, JWST, split, and Schwarzschild core dive telemetry', () => {
    const optical = buildPostcardStampData({
      telemetry: makeTelemetry(),
      presetName: 'Vortexia Grand',
      mergerScenario: 'mw-andromeda',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: false,
    });
    expect(optical.subject).toBe('VORTEXIA GRAND');
    expect(optical.telemetryLine).toBe('DIST 36.4 kpc · T +124.6 Myr · OPTICAL');
    expect(optical.watermark).toBe(POSTCARD_WATERMARK);
    expect(optical.bulletTime).toBe(false);

    const jwstSplit = buildPostcardStampData({
      telemetry: makeTelemetry({ cameraDistanceKpc: 8.5, coreRadiusKpc: 0.48 }),
      presetName: 'Milky Way Barred',
      mergerScenario: 'mw-andromeda',
      infraredBlend: 1,
      splitEnabled: true,
      alwaysShowCore: false,
      paused: true,
    });
    expect(jwstSplit.subject).toBe('MILKY WAY BARRED · SCHWARZSCHILD CORE');
    expect(jwstSplit.telemetryLine).toBe('DIST 8.5 kpc · R_s 0.48 kpc · OPTICAL / JWST SPLIT');
    expect(jwstSplit.bulletTime).toBe(true);
  });

  it('formats Merger Sandbox telemetry including scenario and active rogue black holes', () => {
    const merger = buildPostcardStampData({
      telemetry: makeTelemetry({
        mode: 'merger',
        coreSeparationKpc: 11.4,
        mergerPhase: 'pericenter',
        simTimeMyr: 82.0,
        rogueCount: 2,
      }),
      presetName: 'Vortexia Grand',
      mergerScenario: 'm51-flyby',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: true,
    });
    expect(merger.subject).toBe('M51 TIDAL FLYBY');
    expect(merger.telemetryLine).toBe('SEP 11.4 kpc · PERICENTER · T +82.0 Myr · 2 ROGUE');
    expect(merger.bulletTime).toBe(true);

    const playGod = buildPostcardStampData({
      telemetry: makeTelemetry({
        mode: 'merger',
        coreSeparationKpc: 15.6,
        simTimeMyr: 64.5,
        sandboxGalaxyCount: 3,
        rogueCount: 1,
      }),
      presetName: 'Vortexia Grand',
      mergerScenario: 'solo-sandbox',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: false,
    });
    expect(playGod.subject).toBe('PLAY-GOD GALACTIC SANDBOX');
    expect(playGod.telemetryLine).toBe('SEP 15.6 kpc · 3 GALAXIES · T +64.5 Myr · 1 ROGUE');
  });

  it('formats all Cosmos phenomena cleanly', () => {
    const bh = buildPostcardStampData({
      telemetry: makeTelemetry({
        mode: 'cosmos',
        cosmosScenario: 'bh-merger',
        bhMergerPhase: 'coalescence',
        bhSeparationRs: 0.2,
        gwChirpFactor: 6.1,
      }),
      presetName: 'Vortexia Grand',
      mergerScenario: 'mw-andromeda',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: true,
    });
    expect(bh.subject).toBe('BINARY BLACK HOLE MERGER');
    expect(bh.telemetryLine).toContain('CHIRP PEAK · SEP 0.2 R_s · f_GW ');
    expect(bh.telemetryLine).toMatch(/Hz$/);

    const wormhole = buildPostcardStampData({
      telemetry: makeTelemetry({
        mode: 'cosmos',
        cosmosScenario: 'wormhole',
        wormholeSide: -1,
      }),
      presetName: 'Vortexia Grand',
      mergerScenario: 'mw-andromeda',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: false,
      wormholeThroatRadius: 4.1,
    });
    expect(wormhole.subject).toBe('MORRIS–THORNE WORMHOLE');
    expect(wormhole.telemetryLine).toBe('UNIVERSE B (l < 0) · b₀ 4.10');

    const cosmicVoid = buildPostcardStampData({
      telemetry: makeTelemetry({
        mode: 'cosmos',
        cosmosScenario: 'cosmic-void',
        voidInside: true,
        voidDistanceMpc: 14,
      }),
      presetName: 'Vortexia Grand',
      mergerScenario: 'mw-andromeda',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: false,
      voidLambda: 0.85,
    });
    expect(cosmicVoid.subject).toBe('BOÖTES COSMIC VOID');
    expect(cosmicVoid.telemetryLine).toBe('VOID INTERIOR · R 14 Mpc · Λ 0.85');

    const tde = buildPostcardStampData({
      telemetry: makeTelemetry({
        mode: 'cosmos',
        cosmosScenario: 'tde',
        tdePhase: 'accretion-flare',
        tdeStretchRatio: 44.8,
      }),
      presetName: 'Vortexia Grand',
      mergerScenario: 'mw-andromeda',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: false,
    });
    expect(tde.subject).toBe('TIDAL DISRUPTION EVENT');
    expect(tde.telemetryLine).toBe('ACCRETION FLARE · STRETCH 44.8×');

    const supernovaPulsar = buildPostcardStampData({
      telemetry: makeTelemetry({
        mode: 'cosmos',
        cosmosScenario: 'supernova',
        supernovaPhase: 'pulsar-remnant',
        supernovaShockRadiusPc: 1.84,
        supernovaExpansionKms: 3420,
        supernovaPulsarHz: 11.2,
        supernovaPulsarPower: 1.0,
      }),
      presetName: 'Vortexia Grand',
      mergerScenario: 'mw-andromeda',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: true,
    });
    expect(supernovaPulsar.subject).toBe('SUPERNOVA · SPINNING PULSAR');
    expect(supernovaPulsar.telemetryLine).toBe('REMNANT 1.84 pc · 11.2 Hz RADIO');
    expect(supernovaPulsar.bulletTime).toBe(true);

    const scaleDive = buildPostcardStampData({
      telemetry: makeTelemetry({
        mode: 'cosmos',
        cosmosScenario: 'scale-dive',
        scaleDiveTarget: 'solar-system',
        scaleDiveLogMeters: 11.17,
        scaleDiveProgress: 0.68,
        scaleDiveBand: 'solar-system',
        scaleDiveBandLabel: 'Inner Solar System',
        scaleDiveFormattedScale: '1.00 AU',
      }),
      presetName: 'Vortexia Grand',
      mergerScenario: 'mw-andromeda',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: false,
    });
    expect(scaleDive.subject).toBe('POWERS OF 10 · COSMIC DIVE');
    expect(scaleDive.telemetryLine).toBe('INNER SOLAR SYSTEM · 1.00 AU · 10^11.2 m');

    const multiverse = buildPostcardStampData({
      telemetry: makeTelemetry({
        mode: 'cosmos',
        cosmosScenario: 'multiverse',
        multiverseEvent: 'colliding',
        multiverseConstantsLabel: 'Ekpyrotic Brane Contact',
      }),
      presetName: 'Vortexia Grand',
      mergerScenario: 'mw-andromeda',
      infraredBlend: 0,
      splitEnabled: false,
      alwaysShowCore: false,
      paused: true,
    });
    expect(multiverse.subject).toBe('5D M-THEORY BRANES');
    expect(multiverse.telemetryLine).toBe('EKPYROTIC COLLISION · EKPYROTIC BRANE CONTACT');
  });
});

describe('renderPostcardStamp', () => {
  function createMockCtx() {
    const gradient = { addColorStop: vi.fn() };
    const drawnChars: string[] = [];
    const ctx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      textAlign: 'left' as CanvasTextAlign,
      textBaseline: 'alphabetic' as CanvasTextBaseline,
      shadowColor: '',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      createRadialGradient: vi.fn(() => gradient),
      createLinearGradient: vi.fn(() => gradient),
      measureText: vi.fn((text: string) => ({ width: text.length * 7 })),
      fillText: vi.fn((text: string) => {
        drawnChars.push(text);
      }),
    } as unknown as CanvasRenderingContext2D;
    return { ctx, drawnChars };
  }

  it('skips rendering on tiny canvases below threshold', () => {
    const { ctx } = createMockCtx();
    renderPostcardStamp(ctx, 80, 80, {
      subject: 'VORTEXIA GRAND',
      telemetryLine: 'DIST 36.4 kpc',
      watermark: POSTCARD_WATERMARK,
      bulletTime: false,
    });
    expect(ctx.save).not.toHaveBeenCalled();
  });

  it('draws subject, telemetry, watermark, and bullet-time marker cleanly on standard and narrow portrait frames', () => {
    const { ctx, drawnChars } = createMockCtx();
    renderPostcardStamp(ctx, 1920, 1080, {
      subject: 'BINARY BLACK HOLE MERGER',
      telemetryLine: 'CHIRP PEAK · SEP 0.2 R_s · f_GW 275 Hz',
      watermark: POSTCARD_WATERMARK,
      bulletTime: true,
    });
    const combined = drawnChars.join('');
    expect(combined).toContain('BULLET-TIME');
    expect(combined).toContain('BINARY BLACK HOLE MERGER');
    expect(combined).toContain('CHIRP PEAK · SEP 0.2 R_s · f_GW 275 Hz');
    expect(combined).toContain(POSTCARD_WATERMARK);
    expect(ctx.arc).toHaveBeenCalledTimes(1);

    const portrait = createMockCtx();
    renderPostcardStamp(portrait.ctx, 360, 640, {
      subject: 'MILKY WAY BARRED · SCHWARZSCHILD CORE',
      telemetryLine: 'DIST 8.5 kpc · R_s 0.48 kpc · OPTICAL / JWST SPLIT',
      watermark: POSTCARD_WATERMARK,
      bulletTime: false,
    });
    expect(portrait.ctx.stroke).toHaveBeenCalledTimes(1);
    expect(portrait.ctx.arc).not.toHaveBeenCalled();
  });
});
