import React from 'react';
import { Dices, RotateCcw, X } from 'lucide-react';
import { QUALITY_PARTICLE_COUNTS } from '../physics/presets';
import type { GalaxyConfig, QualityTier } from '../types/galaxy';

interface AstrophysicsLabProps {
  config: GalaxyConfig;
  glowEnabled: boolean;
  dustEnabled: boolean;
  nebulaEnabled: boolean;
  onUpdateConfig: (partial: Partial<GalaxyConfig>, rebuild: boolean) => void;
  onToggleGlow: () => void;
  onToggleDust: () => void;
  onToggleNebula: () => void;
  onResetPreset: () => void;
  onClose: () => void;
}

interface SliderControlProps {
  label: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

const SliderControl: React.FC<SliderControlProps> = ({
  label,
  value,
  displayValue,
  min,
  max,
  step,
  onChange,
}) => (
  <label className="slider-row">
    <div className="slider-label-row">
      <span>{label}</span>
      <span className="slider-value">{displayValue}</span>
    </div>
    <input
      type="range"
      className="vortex-slider"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
  </label>
);

export const AstrophysicsLab: React.FC<AstrophysicsLabProps> = ({
  config,
  glowEnabled,
  dustEnabled,
  nebulaEnabled,
  onUpdateConfig,
  onToggleGlow,
  onToggleDust,
  onToggleNebula,
  onResetPreset,
  onClose,
}) => {
  const currentTier: QualityTier =
    config.starCount <= 115_000
      ? 'performance'
      : config.starCount >= 260_000
        ? 'extreme'
        : 'ultra';

  return (
    <aside className="lab-drawer glass-panel hud-interactive" aria-label="Astrophysics Lab">
      <div className="lab-header">
        <span className="lab-title">Astrophysics Lab</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="hud-btn icon-only"
            title="Randomize Cosmic Seed"
            onClick={() =>
              onUpdateConfig(
                { seed: Math.floor(100_000 + Math.random() * 899_999) },
                true
              )
            }
          >
            <Dices size={15} />
          </button>
          <button
            type="button"
            className="hud-btn icon-only"
            title="Restore Preset Defaults"
            onClick={onResetPreset}
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            className="hud-btn icon-only"
            title="Close Lab"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="lab-scroll">
        {/* Particle Fidelity */}
        <section className="lab-section">
          <div className="lab-section-title">GPU Particle Density</div>
          <div className="tier-row">
            {(['performance', 'ultra', 'extreme'] as QualityTier[]).map((tier) => (
              <button
                key={tier}
                type="button"
                className={`tier-btn ${currentTier === tier ? 'active' : ''}`}
                onClick={() =>
                  onUpdateConfig({ starCount: QUALITY_PARTICLE_COUNTS[tier] }, true)
                }
              >
                {`${Math.round(QUALITY_PARTICLE_COUNTS[tier] / 1000)}K`}
              </button>
            ))}
          </div>
        </section>

        {/* Density-Wave & Dark Matter Physics */}
        <section className="lab-section">
          <div className="lab-section-title">Orbital &amp; Density-Wave Physics</div>
          <SliderControl
            label="Time Dilation"
            value={config.rotationSpeed}
            displayValue={`${config.rotationSpeed.toFixed(2)}×`}
            min={0}
            max={3.5}
            step={0.05}
            onChange={(v) => onUpdateConfig({ rotationSpeed: v }, false)}
          />
          <SliderControl
            label="Density-Wave Lock"
            value={config.densityWaveStrength}
            displayValue={`${Math.round(config.densityWaveStrength * 100)}%`}
            min={0}
            max={1.3}
            step={0.02}
            onChange={(v) => onUpdateConfig({ densityWaveStrength: v }, false)}
          />
          <p className="lab-hint">
            Set Density-Wave Lock to 0% to observe raw differential winding, or 100%
            for Lin–Shu quasi-stationary spiral shock stabilization.
          </p>
          <SliderControl
            label="Dark Matter Halo"
            value={config.darkMatterHalo}
            displayValue={`${config.darkMatterHalo.toFixed(2)}`}
            min={0}
            max={1.5}
            step={0.05}
            onChange={(v) => onUpdateConfig({ darkMatterHalo: v }, true)}
          />
        </section>

        {/* Black Hole & AGN */}
        <section className="lab-section">
          <div className="lab-section-title">Supermassive Black Hole (Vortexia A*)</div>
          <SliderControl
            label="Singularity Mass"
            value={config.blackHoleMass}
            displayValue={`${(config.blackHoleMass * 4.3).toFixed(1)}M M☉`}
            min={0.4}
            max={2.6}
            step={0.05}
            onChange={(v) => onUpdateConfig({ blackHoleMass: v }, true)}
          />
          <div className="toggle-grid">
            <button
              type="button"
              className={`toggle-pill ${config.agnJets ? 'active' : ''}`}
              onClick={() => onUpdateConfig({ agnJets: !config.agnJets }, false)}
            >
              <span>AGN Relativistic Jets</span>
              <span className="toggle-indicator" />
            </button>
            <button
              type="button"
              className={`toggle-pill ${config.diffractionSpikes ? 'active' : ''}`}
              onClick={() =>
                onUpdateConfig(
                  { diffractionSpikes: !config.diffractionSpikes },
                  false
                )
              }
            >
              <span>Starburst Spikes</span>
              <span className="toggle-indicator" />
            </button>
          </div>
          {config.agnJets && (
            <SliderControl
              label="Jet Power"
              value={config.jetIntensity}
              displayValue={`${config.jetIntensity.toFixed(2)}`}
              min={0.2}
              max={2.0}
              step={0.05}
              onChange={(v) => onUpdateConfig({ jetIntensity: v }, false)}
            />
          )}
        </section>

        {/* Morphology */}
        <section className="lab-section">
          <div className="lab-section-title">Galactic Morphology</div>
          <SliderControl
            label="Spiral Arms"
            value={config.numArms}
            displayValue={`${config.numArms}`}
            min={1}
            max={6}
            step={1}
            onChange={(v) => onUpdateConfig({ numArms: v }, true)}
          />
          <SliderControl
            label="Arm Pitch Angle"
            value={config.pitchAngleDeg}
            displayValue={`${config.pitchAngleDeg}°`}
            min={7}
            max={36}
            step={1}
            onChange={(v) => onUpdateConfig({ pitchAngleDeg: v }, true)}
          />
          <SliderControl
            label="Arm Scatter"
            value={config.armSpread}
            displayValue={`${config.armSpread.toFixed(2)}`}
            min={0.14}
            max={0.85}
            step={0.02}
            onChange={(v) => onUpdateConfig({ armSpread: v }, true)}
          />
          <SliderControl
            label="Core Bulge Radius"
            value={config.bulgeRadius}
            displayValue={`${config.bulgeRadius.toFixed(1)} kly`}
            min={3.5}
            max={18}
            step={0.5}
            onChange={(v) => onUpdateConfig({ bulgeRadius: v }, true)}
          />
          <SliderControl
            label="Disk Thickness"
            value={config.diskThickness}
            displayValue={`${config.diskThickness.toFixed(1)} kly`}
            min={0.8}
            max={5.0}
            step={0.1}
            onChange={(v) => onUpdateConfig({ diskThickness: v }, true)}
          />
        </section>

        {/* Optics & Layers */}
        <section className="lab-section">
          <div className="lab-section-title">Optics &amp; Interstellar Medium</div>
          <div className="toggle-grid">
            <button
              type="button"
              className={`toggle-pill ${glowEnabled ? 'active' : ''}`}
              onClick={onToggleGlow}
            >
              <span>HDR Bloom (G)</span>
              <span className="toggle-indicator" />
            </button>
            <button
              type="button"
              className={`toggle-pill ${dustEnabled ? 'active' : ''}`}
              onClick={onToggleDust}
            >
              <span>Dust Lanes (D)</span>
              <span className="toggle-indicator" />
            </button>
            <button
              type="button"
              className={`toggle-pill ${nebulaEnabled ? 'active' : ''}`}
              onClick={onToggleNebula}
            >
              <span>H-II Nebulae</span>
              <span className="toggle-indicator" />
            </button>
            <button
              type="button"
              className={`toggle-pill ${config.twinkleEnabled ? 'active' : ''}`}
              onClick={() =>
                onUpdateConfig({ twinkleEnabled: !config.twinkleEnabled }, false)
              }
            >
              <span>Scintillation</span>
              <span className="toggle-indicator" />
            </button>
          </div>
          <SliderControl
            label="Bloom Intensity"
            value={config.bloomStrength}
            displayValue={`${config.bloomStrength.toFixed(2)}`}
            min={0}
            max={1.9}
            step={0.05}
            onChange={(v) => onUpdateConfig({ bloomStrength: v }, false)}
          />
          <SliderControl
            label="Nebula Luminance"
            value={config.nebulaIntensity}
            displayValue={`${config.nebulaIntensity.toFixed(2)}`}
            min={0}
            max={1.9}
            step={0.05}
            onChange={(v) => onUpdateConfig({ nebulaIntensity: v }, false)}
          />
          <SliderControl
            label="Dust Absorption"
            value={config.dustOpacity}
            displayValue={`${config.dustOpacity.toFixed(2)}`}
            min={0}
            max={1.6}
            step={0.05}
            onChange={(v) => onUpdateConfig({ dustOpacity: v }, false)}
          />
        </section>
      </div>
    </aside>
  );
};
