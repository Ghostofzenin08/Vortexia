import React from 'react';
import { Crosshair, X } from 'lucide-react';
import type { StarLandmark } from '../types/galaxy';

interface LandmarkDockProps {
  landmarks: StarLandmark[];
  selectedLandmark: StarLandmark | null;
  onSelectLandmark: (landmark: StarLandmark | null) => void;
}

export const LandmarkDock: React.FC<LandmarkDockProps> = ({
  landmarks,
  selectedLandmark,
  onSelectLandmark,
}) => {
  return (
    <div className="landmark-dock hud-interactive">
      {selectedLandmark && (
        <div className="landmark-card glass-panel">
          <div className="landmark-card-top">
            <div>
              <div className="landmark-category">{selectedLandmark.category}</div>
              <div className="landmark-name">{selectedLandmark.name}</div>
              <div
                style={{
                  fontSize: 11.5,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: selectedLandmark.colorHex,
                    boxShadow: `0 0 8px ${selectedLandmark.colorHex}`,
                  }}
                />
                <span>{selectedLandmark.spectralClass}</span>
              </div>
            </div>
            <button
              type="button"
              className="hud-btn icon-only"
              title="Clear Target"
              onClick={() => onSelectLandmark(null)}
            >
              <X size={14} />
            </button>
          </div>

          <div className="landmark-metrics">
            <div>
              <span className="landmark-metric-label">Temp</span>
              {selectedLandmark.temperatureK.toLocaleString()} K
            </div>
            <div>
              <span className="landmark-metric-label">Mass</span>
              {selectedLandmark.massSolar}
            </div>
            <div>
              <span className="landmark-metric-label">Galactocentric</span>
              {selectedLandmark.distanceKly.toFixed(1)} kly
            </div>
            <div>
              <span className="landmark-metric-label">Orbital Speed</span>
              {selectedLandmark.orbitalVelocityKms > 0
                ? `${selectedLandmark.orbitalVelocityKms} km/s`
                : 'Singularity Frame'}
            </div>
          </div>

          <p className="landmark-desc">{selectedLandmark.description}</p>
        </div>
      )}

      <div className="landmark-pills" aria-label="Galactic Landmarks">
        {landmarks.map((lm) => {
          const isActive = selectedLandmark?.id === lm.id;
          return (
            <button
              key={lm.id}
              type="button"
              className={`landmark-chip ${isActive ? 'active' : ''}`}
              onClick={() => onSelectLandmark(isActive ? null : lm)}
            >
              <Crosshair size={11} style={{ color: lm.colorHex }} />
              <span>{lm.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
