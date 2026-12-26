import React, { useSyncExternalStore } from 'react';
import { Compass, Orbit, Pause, Play, RotateCcw } from 'lucide-react';
import {
  getMilestonesForTarget,
  logMetersToDiveProgress,
} from '../physics/scaleDivePhysics';
import type { ScaleDiveTargetId, SimTelemetry } from '../types/galaxy';

interface ScaleRulerHudProps {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SimTelemetry;
  onSetProgress: (progress: number) => void;
  onSelectTarget: (target: ScaleDiveTargetId) => void;
  onToggleAutoDive: () => void;
  onResetDive: () => void;
}

export const ScaleRulerHud: React.FC<ScaleRulerHudProps> = React.memo(
  ({
    subscribe,
    getSnapshot,
    onSetProgress,
    onSelectTarget,
    onToggleAutoDive,
    onResetDive,
  }) => {
    const telemetry = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const target = telemetry.scaleDiveTarget;
    const milestones = getMilestonesForTarget(target);
    const progress = telemetry.scaleDiveProgress;
    const logExp = telemetry.scaleDiveLogMeters.toFixed(1);

    return (
      <div
        className="scale-ruler-card hud-interactive"
        role="region"
        aria-label="Powers of 10 Logarithmic Cosmic Scale Ruler"
      >
        <div className="scale-ruler-top">
          <div className="scale-ruler-readout">
            <span className="scale-ruler-power">
              10<sup>{logExp}</sup> m
            </span>
            <span className="scale-ruler-sep" aria-hidden="true" />
            <span className="scale-ruler-unit">{telemetry.scaleDiveFormattedScale}</span>
            <span className="scale-ruler-band">{telemetry.scaleDiveBandLabel}</span>
          </div>

          <div className="scale-ruler-controls">
            <div className="scale-target-switch" role="group" aria-label="Scale Dive Destination">
              <button
                type="button"
                className={`scale-target-btn ${target === 'solar-system' ? 'active' : ''}`}
                onClick={() => onSelectTarget('solar-system')}
                title="Dive through the Orion Arm to the Solar System & Living Blue Earth"
              >
                <Compass size={11} />
                <span>Solar System</span>
              </button>
              <button
                type="button"
                className={`scale-target-btn ${target === 'sgr-a' ? 'active' : ''}`}
                onClick={() => onSelectTarget('sgr-a')}
                title="Plunge straight into Sagittarius A*'s Schwarzschild Event Horizon"
              >
                <Orbit size={11} />
                <span>Sgr A*</span>
              </button>
            </div>

            <button
              type="button"
              className={`scale-action-btn ${telemetry.scaleDiveAutoPlaying ? 'active' : ''}`}
              onClick={onToggleAutoDive}
              title={
                telemetry.scaleDiveAutoPlaying
                  ? 'Stop automatic scale dive'
                  : 'Run unbroken cinematic Auto-Dive across all powers of 10'
              }
            >
              {telemetry.scaleDiveAutoPlaying ? <Pause size={11} /> : <Play size={11} />}
              <span>{telemetry.scaleDiveAutoPlaying ? 'Diving' : 'Auto-Dive'}</span>
            </button>

            <button
              type="button"
              className="scale-action-btn icon-only"
              onClick={onResetDive}
              title="Reset to 100 Mpc Cosmic Web"
              aria-label="Reset scale dive to 100 Mpc"
            >
              <RotateCcw size={11} />
            </button>
          </div>
        </div>

        <div className="scale-ruler-track-wrap">
          <div className="scale-ruler-ticks" aria-hidden="true">
            {Array.from({ length: 21 }).map((_, idx) => (
              <span
                key={idx}
                className={`scale-tick ${idx % 4 === 0 ? 'major' : ''}`}
              />
            ))}
          </div>

          <div
            className="scale-ruler-fill"
            style={{ width: `${(progress * 100).toFixed(2)}%` }}
            aria-hidden="true"
          />

          <input
            type="range"
            className="scale-ruler-slider"
            aria-label="Logarithmic cosmic scale dive"
            min={0}
            max={1}
            step={0.0005}
            value={progress}
            onChange={(e) => onSetProgress(parseFloat(e.target.value))}
          />
        </div>

        <div className="scale-ruler-milestones">
          {milestones.map((ms) => {
            const msProg = logMetersToDiveProgress(ms.logMeters, target);
            const isNear = Math.abs(msProg - progress) < 0.085;
            return (
              <button
                key={ms.shortLabel}
                type="button"
                className={`scale-ms-btn ${isNear ? 'active' : ''}`}
                style={{ left: `${(msProg * 100).toFixed(2)}%` }}
                onClick={() => onSetProgress(msProg)}
                title={`Jump to ${ms.label} (${ms.shortLabel})`}
              >
                {ms.shortLabel}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
);
