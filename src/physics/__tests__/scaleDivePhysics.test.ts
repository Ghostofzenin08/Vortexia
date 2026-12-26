import { describe, expect, it } from 'vitest';
import {
  computeScaleDiveRigState,
  diveProgressToLogMeters,
  formatCosmicScaleMeters,
  logMetersToDiveProgress,
  ORION_ARM_WORLD_X,
  SCALE_DIVE_MAX_LOG_M,
  SCALE_DIVE_SGRA_MIN_LOG_M,
  SCALE_DIVE_SOLAR_MIN_LOG_M,
} from '../scaleDivePhysics';
import { decodeCosmosScenarioFromQuery } from '../../utils/urlState';

describe('Powers of 10 Seamless Cosmic Scale Dive physics', () => {
  it('round-trips dive progress <-> logMeters cleanly for both Solar System and Sagittarius A*', () => {
    for (const target of ['solar-system', 'sgr-a'] as const) {
      for (const p of [0, 0.25, 0.5, 0.75, 1]) {
        const logM = diveProgressToLogMeters(p, target);
        const back = logMetersToDiveProgress(logM, target);
        expect(back).toBeCloseTo(p, 6);
      }
    }
    expect(diveProgressToLogMeters(0, 'solar-system')).toBeCloseTo(SCALE_DIVE_MAX_LOG_M, 4);
    expect(diveProgressToLogMeters(1, 'solar-system')).toBeCloseTo(SCALE_DIVE_SOLAR_MIN_LOG_M, 4);
    expect(diveProgressToLogMeters(1, 'sgr-a')).toBeCloseTo(SCALE_DIVE_SGRA_MIN_LOG_M, 4);
  });

  it('maintains monotonically non-increasing camera distance and non-empty layer visibility across all 19.5 orders of magnitude', () => {
    for (const target of ['solar-system', 'sgr-a'] as const) {
      let prevDist = Infinity;
      for (let i = 0; i <= 100; i++) {
        const p = i / 100;
        const logM = diveProgressToLogMeters(p, target);
        const rig = computeScaleDiveRigState(logM, target);

        expect(Number.isFinite(rig.cameraDistance)).toBe(true);
        expect(rig.cameraDistance).toBeLessThanOrEqual(prevDist + 1e-6);
        prevDist = rig.cameraDistance;

        // Guarantees zero empty black-screen gaps anywhere along the dive
        const activeLayerSum =
          rig.webOpacity +
          rig.galaxyOpacity +
          rig.sgrACoreReveal +
          rig.interstellarOpacity +
          rig.solarSystemOpacity +
          rig.earthOpacity;
        expect(activeLayerSum).toBeGreaterThan(0.25);
      }
    }
  });

  it('transitions cleanly through Cosmic Web -> Milky Way Orion Arm -> Solar System -> Living Blue Earth', () => {
    const web = computeScaleDiveRigState(24.49, 'solar-system');
    expect(web.band).toBe('cosmic-web');
    expect(web.webOpacity).toBe(1);
    expect(web.pivotX).toBe(0);

    const mw = computeScaleDiveRigState(20.49, 'solar-system');
    expect(mw.band).toBe('milky-way');
    expect(mw.galaxyOpacity).toBeGreaterThan(0.9);

    const solar = computeScaleDiveRigState(11.17, 'solar-system');
    expect(solar.band).toBe('solar-system');
    expect(solar.solarSystemOpacity).toBe(1);
    expect(solar.pivotX).toBeCloseTo(ORION_ARM_WORLD_X, 3);

    const earth = computeScaleDiveRigState(5.0, 'solar-system');
    expect(earth.band).toBe('earth-horizon');
    expect(earth.earthOpacity).toBe(1);
    expect(earth.earthScale).toBeGreaterThan(4.0);
  });

  it('plunges cleanly into Sagittarius A* Event Horizon while keeping pivot at galactic center', () => {
    const horizon = computeScaleDiveRigState(SCALE_DIVE_SGRA_MIN_LOG_M, 'sgr-a');
    expect(horizon.band).toBe('event-horizon');
    expect(horizon.pivotX).toBe(0);
    expect(horizon.sgrACoreReveal).toBe(1);
    expect(horizon.solarSystemOpacity).toBe(0);
    expect(horizon.earthOpacity).toBe(0);
  });

  it('formats astronomical scale labels accurately and decodes ?ph=scale-dive URLs', () => {
    expect(formatCosmicScaleMeters(24.49)).toContain('Mpc');
    expect(formatCosmicScaleMeters(20.49)).toContain('kpc');
    expect(formatCosmicScaleMeters(15.98)).toContain('ly');
    expect(formatCosmicScaleMeters(11.17)).toContain('AU');
    expect(formatCosmicScaleMeters(5.0)).toBe('100 km');
    expect(decodeCosmosScenarioFromQuery('?mode=cosmos&ph=scale-dive')).toBe('scale-dive');
  });
});
