import React from 'react';
import { X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS: Array<[string, string]> = [
  ['Orbit / Pan / Zoom', 'Drag · Right-Drag · Wheel'],
  ['Bullet-Time Freeze / Resume', 'Space'],
  ['Time Scale Reverse / Fast-Forward', '[ / ]'],
  ['Reset View / Back to Galaxy', 'R'],
  ['Dive to Black Hole Core', 'C'],
  ['Toggle Bloom', 'G'],
  ['Toggle Dust Lanes', 'D'],
  ['Toggle Optical / JWST Infrared', 'I'],
  ['Toggle Star & Region Labels', 'N'],
  ['Toggle 2.39:1 Cinema Mode', 'F'],
  ['Hide / Show HUD', 'H'],
  ['Record Clean WebM Video', 'V'],
  ['Save Museum Postcard PNG', 'P'],
  ['Toggle Astrophysics Lab', 'L'],
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  return (
    <div
      className="modal-backdrop hud-interactive"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span className="lab-title">Controls</span>
          <button
            type="button"
            className="hud-btn icon-only"
            onClick={onClose}
            aria-label="Close shortcuts"
          >
            <X size={14} />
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
