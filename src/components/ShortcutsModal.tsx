import React from 'react';
import { X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS: Array<[string, string]> = [
  ['Orbit / Pan / Zoom', 'Drag · Right-Drag · Wheel'],
  ['Pause / Resume Simulation', 'Space'],
  ['Reset Camera Framing', 'R'],
  ['Dive to Black Hole Core', 'C'],
  ['Toggle HDR Bloom Glow', 'G'],
  ['Toggle Dark Dust Lanes', 'D'],
  ['Toggle Clean Photo Mode (Hide HUD)', 'H'],
  ['Capture PNG Snapshot', 'P'],
  ['Toggle Astrophysics Lab', 'L'],
  ['Show Shortcuts', '?'],
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  return (
    <div
      className="modal-backdrop hud-interactive"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Controls and Keyboard Shortcuts"
    >
      <div
        className="modal-card glass-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div className="lab-title" style={{ fontSize: 16 }}>
              Vortexia Observatory Controls
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              Preserves classic keyboard bindings from the Python prototype
            </div>
          </div>
          <button
            type="button"
            className="hud-btn icon-only"
            onClick={onClose}
            aria-label="Close shortcuts"
          >
            <X size={15} />
          </button>
        </div>

        <div className="shortcut-list">
          {SHORTCUTS.map(([action, keyLabel]) => (
            <React.Fragment key={action}>
              <span>{action}</span>
              <span className="kbd-key">{keyLabel}</span>
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
};
