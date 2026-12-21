import React, { useMemo } from 'react';
import {
  buildPotentialParams,
  computeCircularVelocityKms,
  sampleRotationCurve,
} from '../physics/potentials';

interface RotationCurvePlotProps {
  darkMatterHalo: number;
  blackHoleMass: number;
}

const WIDTH = 292;
const HEIGHT = 118;
const PAD_L = 32;
const PAD_R = 10;
const PAD_T = 10;
const PAD_B = 22;
const MAX_R_KPC = 26;
const MAX_V_KMS = 320;

export const RotationCurvePlot: React.FC<RotationCurvePlotProps> = ({
  darkMatterHalo,
  blackHoleMass,
}) => {
  const { baryPath, totalPath, v8Total, v20Total, v20Bary } = useMemo(() => {
    const samples = sampleRotationCurve(darkMatterHalo, blackHoleMass, MAX_R_KPC, 52);
    const plotW = WIDTH - PAD_L - PAD_R;
    const plotH = HEIGHT - PAD_T - PAD_B;

    const toX = (r: number) => PAD_L + (r / MAX_R_KPC) * plotW;
    const toY = (v: number) =>
      PAD_T + plotH - Math.min(1, Math.max(0, v / MAX_V_KMS)) * plotH;

    const baryPts = samples
      .map((s, idx) => `${idx === 0 ? 'M' : 'L'}${toX(s.radiusKpc).toFixed(1)},${toY(s.baryonicKms).toFixed(1)}`)
      .join(' ');
    const totalPts = samples
      .map((s, idx) => `${idx === 0 ? 'M' : 'L'}${toX(s.radiusKpc).toFixed(1)},${toY(s.totalKms).toFixed(1)}`)
      .join(' ');

    const totalP = buildPotentialParams(darkMatterHalo, blackHoleMass, 1.0);
    const baryP = buildPotentialParams(0, blackHoleMass, 1.0);

    return {
      baryPath: baryPts,
      totalPath: totalPts,
      v8Total: Math.round(computeCircularVelocityKms(8.2, totalP)),
      v20Total: Math.round(computeCircularVelocityKms(20.0, totalP)),
      v20Bary: Math.round(computeCircularVelocityKms(20.0, baryP)),
    };
  }, [darkMatterHalo, blackHoleMass]);

  const yTicks = [0, 100, 200, 300];
  const xTicks = [0, 8, 16, 24];
  const plotW = WIDTH - PAD_L - PAD_R;
  const plotH = HEIGHT - PAD_T - PAD_B;

  return (
    <div className="rot-curve-box">
      <div className="rot-curve-header">
        <span>Rotation Curve v(r)</span>
        <span className="mono-dim">
          8.2 kpc: {v8Total} km/s · 20 kpc: {v20Total} ({v20Bary} bary)
        </span>
      </div>

      <svg
        width="100%"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="rot-curve-svg"
        role="img"
        aria-label="Galactic circular velocity curve comparing baryonic-only and total NFW halo velocities"
      >
        {yTicks.map((v) => {
          const y = PAD_T + plotH - (v / MAX_V_KMS) * plotH;
          return (
            <g key={v}>
              <line
                x1={PAD_L}
                x2={WIDTH - PAD_R}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
              />
              <text
                x={PAD_L - 5}
                y={y + 3}
                textAnchor="end"
                fill="rgba(255,255,255,0.45)"
                fontSize="8.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {v}
              </text>
            </g>
          );
        })}

        {xTicks.map((r) => {
          const x = PAD_L + (r / MAX_R_KPC) * plotW;
          return (
            <text
              key={r}
              x={x}
              y={HEIGHT - 6}
              textAnchor="middle"
              fill="rgba(255,255,255,0.45)"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {r} kpc
            </text>
          );
        })}

        {/* Baryonic only (Hernquist + Miyamoto-Nagai) */}
        <path
          d={baryPath}
          fill="none"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.25"
          strokeDasharray="3.5 3"
        />

        {/* Total (Baryonic + NFW Halo) */}
        <path
          d={totalPath}
          fill="none"
          stroke="#f1f5f9"
          strokeWidth="1.75"
        />
      </svg>

      <div className="rot-curve-legend">
        <span>
          <i className="legend-line solid" /> Total (+NFW)
        </span>
        <span>
          <i className="legend-line dashed" /> Baryonic only
        </span>
      </div>
    </div>
  );
};
