import React, { useMemo, useSyncExternalStore } from 'react';
import { computeLigoSignalState } from '../audio/SpaceAudioEngine';
import type { SimTelemetry } from '../types/galaxy';

interface LigoStrainHudProps {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SimTelemetry;
  soundEnabled: boolean;
}

/**
 * Live LIGO h(t) strain oscilloscope HUD synced with the Binary Black Hole chirp engine.
 */
export const LigoStrainHud: React.FC<LigoStrainHudProps> = React.memo(
  ({ subscribe, getSnapshot, soundEnabled }) => {
    const telemetry = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const metrics = computeLigoSignalState(telemetry);

    const pathD = useMemo(() => {
      const w = 176;
      const midY = 20;
      const samples = 56;
      const cyclesBase =
        telemetry.bhMergerPhase === 'inspiral'
          ? 2.2 + (metrics.frequencyHz - 45) * 0.04
          : telemetry.bhMergerPhase === 'coalescence'
            ? 8.5
            : 4.5;
      const phaseOffset = telemetry.simTimeMyr * 1.4;
      const amp = 14.5 * metrics.strainNormalized;

      let d = '';
      for (let i = 0; i <= samples; i++) {
        const u = i / samples; // [0..1], right edge = present
        const x = (u * w).toFixed(1);
        let env: number;
        if (telemetry.bhMergerPhase === 'ringdown') {
          const decay = 0.28 + 0.72 * metrics.strainNormalized;
          env = Math.exp(-u * 2.4) * 0.55 + Math.exp(-(1 - u) * 3.0) * decay;
        } else {
          // Inspiral chirp climbs cleanly from left to right
          env = 0.14 + 0.86 * Math.pow(u, 1.85);
        }
        const localFreq = cyclesBase * (0.45 + 0.95 * u * u);
        const y = midY + Math.sin(u * Math.PI * 2 * localFreq - phaseOffset) * amp * env;
        d += `${i === 0 ? 'M' : 'L'}${x},${y.toFixed(1)} `;
      }
      return d.trim();
    }, [metrics.frequencyHz, metrics.strainNormalized, telemetry.bhMergerPhase, telemetry.simTimeMyr]);

    const strainDisplay = (metrics.strainNormalized * 1.8).toFixed(2);

    return (
      <aside className="ligo-strain-card hud-interactive" aria-label="LIGO Strain Waveform">
        <div className="ligo-strain-head">
          <span className="ligo-strain-title">LIGO h(t) · {metrics.phaseLabel}</span>
          <span className={`ligo-sound-tag ${soundEnabled ? 'live' : ''}`}>
            {soundEnabled ? 'AUDIO LIVE' : 'MUTED'}
          </span>
        </div>

        <svg
          className="ligo-strain-svg"
          viewBox="0 0 176 40"
          role="img"
          aria-label={`Gravitational wave frequency ${metrics.frequencyHz} Hertz`}
        >
          <line x1="0" y1="20" x2="176" y2="20" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
          <path
            d={pathD}
            fill="none"
            stroke={telemetry.bhMergerPhase === 'coalescence' ? '#fbbf24' : '#38bdf8'}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <div className="ligo-strain-meta">
          <span>
            f_GW <strong>{metrics.frequencyHz}</strong> Hz
          </span>
          <span>
            h_+ <strong>{strainDisplay}</strong>×10⁻²¹
          </span>
        </div>
      </aside>
    );
  }
);
