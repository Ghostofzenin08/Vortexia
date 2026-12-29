import React, { useSyncExternalStore } from 'react';
import { Dices, Film, RotateCcw, Video, X } from 'lucide-react';
import { DIRECTOR_RAILS } from '../engine/directorSplines';
import { MAX_SANDBOX_CORES, type MergerScenarioId } from '../physics/nbodySolver';
import {
  QUALITY_PARTICLE_COUNTS,
  QUALITY_TIERS,
  tierFromStarCount,
} from '../physics/presets';
import type {
  CosmosScenarioId,
  DirectorRailId,
  GalaxyConfig,
  QualityTier,
  RecordAspectRatio,
  SandboxToolId,
  ScaleDiveTargetId,
  SimTelemetry,
  SimulationMode,
} from '../types/galaxy';
import { RotationCurvePlot } from './RotationCurvePlot';

interface AstrophysicsLabProps {
  mode: SimulationMode;
  mergerScenario: MergerScenarioId;
  cosmosScenario: CosmosScenarioId;
  cosmosSettings: {
    throatRadius: number;
    wormholeLensing: number;
    wormholeShowHalo: boolean;
    bhMassRatio: number;
    bhSpeed: number;
    bhDiskIntensity: number;
    voidLambda: number;
    voidDepth: number;
    tdeBhMass: number;
    tdeImpact: number;
    tdeSpeed: number;
    supernovaEnergy: number;
    supernovaPulsarHz: number;
    supernovaFilaments: number;
  };
  config: GalaxyConfig;
  subscribeTelemetry: (listener: () => void) => () => void;
  getTelemetrySnapshot: () => SimTelemetry;
  glowEnabled: boolean;
  dustEnabled: boolean;
  nebulaEnabled: boolean;
  activeRail: DirectorRailId | null;
  aspectRatio: RecordAspectRatio;
  isRecording: boolean;
  postcardStampEnabled: boolean;
  timeScale: number;
  sandboxTool: SandboxToolId | null;
  autoQuality: boolean;
  onUpdateConfig: (partial: Partial<GalaxyConfig>, rebuild: boolean) => void;
  onUpdateCosmosSettings: (partial: Partial<AstrophysicsLabProps['cosmosSettings']>) => void;
  onSelectCosmosScenario: (scenario: CosmosScenarioId) => void;
  onTraverseWormhole: () => void;
  onToggleWormholeSide: () => void;
  onRestartBhMerger: (jumpToPlunge?: boolean) => void;
  onToggleVoidFlight: () => void;
  onRestartTde: (jumpToTear?: boolean) => void;
  onTriggerSupernovaDetonation: () => void;
  onJumpToSupernovaPulsar: () => void;
  onRestartSupernova: () => void;
  onSelectScaleDiveTarget: (target: ScaleDiveTargetId) => void;
  onSetScaleDiveProgress: (progress: number) => void;
  onToggleScaleDiveAutoPlay: () => void;
  onResetScaleDive: () => void;
  onBetweenBranes: () => void;
  onCollideMultiverse: () => void;
  onFractureMultiverse: () => void;
  onTogglePhaseSplit: () => void;
  onResetMultiverse: () => void;
  onSetAutoQuality: (enabled: boolean) => void;
  onSelectQualityTier: (tier: QualityTier) => void;
  onToggleGlow: () => void;
  onToggleDust: () => void;
  onToggleNebula: () => void;
  onSelectMergerScenario: (scenario: MergerScenarioId) => void;
  onSelectSandboxTool: (tool: SandboxToolId | null) => void;
  onSetTimeScale: (scale: number) => void;
  onStartRail: (railId: DirectorRailId, record: boolean) => void;
  onSetAspectRatio: (ratio: RecordAspectRatio) => void;
  onToggleRecording: () => void;
  onTogglePostcardStamp: () => void;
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
  mode,
  mergerScenario,
  cosmosScenario,
  cosmosSettings,
  config,
  subscribeTelemetry,
  getTelemetrySnapshot,
  glowEnabled,
  dustEnabled,
  nebulaEnabled,
  activeRail,
  aspectRatio,
  isRecording,
  postcardStampEnabled,
  timeScale,
  sandboxTool,
  autoQuality,
  onUpdateConfig,
  onUpdateCosmosSettings,
  onSelectCosmosScenario,
  onTraverseWormhole,
  onToggleWormholeSide,
  onRestartBhMerger,
  onToggleVoidFlight,
  onRestartTde,
  onTriggerSupernovaDetonation,
  onJumpToSupernovaPulsar,
  onRestartSupernova,
  onSelectScaleDiveTarget,
  onSetScaleDiveProgress,
  onToggleScaleDiveAutoPlay,
  onResetScaleDive,
  onBetweenBranes,
  onCollideMultiverse,
  onFractureMultiverse,
  onTogglePhaseSplit,
  onResetMultiverse,
  onSetAutoQuality,
  onSelectQualityTier,
  onToggleGlow,
  onToggleDust,
  onToggleNebula,
  onSelectMergerScenario,
  onSelectSandboxTool,
  onSetTimeScale,
  onStartRail,
  onSetAspectRatio,
  onToggleRecording,
  onTogglePostcardStamp,
  onResetPreset,
  onClose,
}) => {
  const telemetry = useSyncExternalStore(
    subscribeTelemetry,
    getTelemetrySnapshot,
    getTelemetrySnapshot
  );
  const currentTier = tierFromStarCount(config.starCount);

  return (
    <aside className="lab-drawer hud-interactive" aria-label="Astrophysics Lab">
      <div className="lab-header">
        <span className="lab-title">Astrophysics Lab</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className="hud-btn icon-only"
            title="New Seed"
            onClick={() =>
              onUpdateConfig(
                { seed: Math.floor(100_000 + Math.random() * 899_999) },
                true
              )
            }
          >
            <Dices size={14} />
          </button>
          <button
            type="button"
            className="hud-btn icon-only"
            title="Reset Defaults"
            onClick={onResetPreset}
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            className="hud-btn icon-only"
            title="Close Lab (L)"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="lab-scroll">
        {/* Rotation Curve & Potential (Observatory + Merger) */}
        {mode !== 'cosmos' && (
          <section className="lab-section">
            <div className="lab-section-title">Gravitational Potential (Hernquist + MN + NFW)</div>
            <RotationCurvePlot
              darkMatterHalo={config.darkMatterHalo}
              blackHoleMass={config.blackHoleMass}
            />
            <SliderControl
              label="NFW Dark Matter Halo"
              value={config.darkMatterHalo}
              displayValue={`${config.darkMatterHalo.toFixed(2)}×`}
              min={0}
              max={1.5}
              step={0.05}
              onChange={(v) => onUpdateConfig({ darkMatterHalo: v }, mode === 'observatory')}
            />
            <SliderControl
              label="Time Scale (-2× Reverse ↔ +4× Fast)"
              value={timeScale}
              displayValue={
                timeScale === 0
                  ? '0× Frozen'
                  : `${timeScale > 0 ? '+' : ''}${timeScale.toFixed(1)}×`
              }
              min={-2.0}
              max={4.0}
              step={0.25}
              onChange={(v) => onSetTimeScale(v)}
            />
            <div className="btn-row">
              {[-2, -1, 0, 1, 2, 4].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`seg-btn ${Math.abs(timeScale - preset) < 0.06 ? 'active' : ''}`}
                  onClick={() => onSetTimeScale(preset)}
                >
                  {preset === 0 ? '0×' : `${preset > 0 ? '+' : ''}${preset}×`}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Cosmos Phenomena Controls */}
        {mode === 'cosmos' && (
          <section className="lab-section">
            <div className="lab-section-title">Relativistic &amp; Cosmic Phenomena</div>
            <div className="btn-row-2">
              <button
                type="button"
                className={`seg-btn ${cosmosScenario === 'wormhole' ? 'active' : ''}`}
                onClick={() => onSelectCosmosScenario('wormhole')}
              >
                Wormhole
              </button>
              <button
                type="button"
                className={`seg-btn ${cosmosScenario === 'bh-merger' ? 'active' : ''}`}
                onClick={() => onSelectCosmosScenario('bh-merger')}
              >
                Binary BH
              </button>
              <button
                type="button"
                className={`seg-btn ${cosmosScenario === 'cosmic-void' ? 'active' : ''}`}
                onClick={() => onSelectCosmosScenario('cosmic-void')}
              >
                Cosmic Void
              </button>
              <button
                type="button"
                className={`seg-btn ${cosmosScenario === 'tde' ? 'active' : ''}`}
                onClick={() => onSelectCosmosScenario('tde')}
              >
                Spaghettification
              </button>
              <button
                type="button"
                className={`seg-btn ${cosmosScenario === 'supernova' ? 'active' : ''}`}
                onClick={() => onSelectCosmosScenario('supernova')}
              >
                Supernova
              </button>
              <button
                type="button"
                className={`seg-btn ${cosmosScenario === 'multiverse' ? 'active' : ''}`}
                onClick={() => onSelectCosmosScenario('multiverse')}
              >
                Multiverse 5D
              </button>
              <button
                type="button"
                className={`seg-btn ${cosmosScenario === 'scale-dive' ? 'active' : ''}`}
                onClick={() => onSelectCosmosScenario('scale-dive')}
                style={{ gridColumn: '1 / -1' }}
              >
                Cosmic Dive · Powers of 10 (100 Mpc → 100 km)
              </button>
            </div>

            {cosmosScenario === 'wormhole' ? (
              <>
                <SliderControl
                  label="Throat Radius b₀"
                  value={cosmosSettings.throatRadius}
                  displayValue={`${cosmosSettings.throatRadius.toFixed(2)}`}
                  min={1.8}
                  max={5.2}
                  step={0.1}
                  onChange={(v) => onUpdateCosmosSettings({ throatRadius: v })}
                />
                <SliderControl
                  label="Lensing Deflection"
                  value={cosmosSettings.wormholeLensing}
                  displayValue={`${cosmosSettings.wormholeLensing.toFixed(2)}×`}
                  min={0.4}
                  max={1.6}
                  step={0.05}
                  onChange={(v) => onUpdateCosmosSettings({ wormholeLensing: v })}
                />
                <button
                  type="button"
                  className={`toggle-pill ${cosmosSettings.wormholeShowHalo ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateCosmosSettings({
                      wormholeShowHalo: !cosmosSettings.wormholeShowHalo,
                    })
                  }
                  style={{ width: '100%' }}
                >
                  <span>Exotic Throat Shimmer</span>
                  <span className="toggle-dot" />
                </button>
                <div className="btn-row-2">
                  <button type="button" className="seg-btn active" onClick={onTraverseWormhole}>
                    Traverse Portal
                  </button>
                  <button type="button" className="seg-btn" onClick={onToggleWormholeSide}>
                    {`Universe ${telemetry.wormholeSide > 0 ? 'A → B' : 'B → A'}`}
                  </button>
                </div>
                <p className="lab-note">
                  Integrates null geodesics across the Morris–Thorne metric r(l) = √(b₀² + l²).
                  Rays inside impact radius b₀ cross l = 0 seamlessly into Universe B.
                </p>
              </>
            ) : cosmosScenario === 'bh-merger' ? (
              <>
                <SliderControl
                  label="Mass Ratio q (m₂ / m₁)"
                  value={cosmosSettings.bhMassRatio}
                  displayValue={`${cosmosSettings.bhMassRatio.toFixed(2)}`}
                  min={0.25}
                  max={1.0}
                  step={0.05}
                  onChange={(v) => onUpdateCosmosSettings({ bhMassRatio: v })}
                />
                <SliderControl
                  label="Inspiral Speed"
                  value={cosmosSettings.bhSpeed}
                  displayValue={`${cosmosSettings.bhSpeed.toFixed(2)}×`}
                  min={0.4}
                  max={2.4}
                  step={0.1}
                  onChange={(v) => onUpdateCosmosSettings({ bhSpeed: v })}
                />
                <SliderControl
                  label="Circumbinary Plasma"
                  value={cosmosSettings.bhDiskIntensity}
                  displayValue={`${cosmosSettings.bhDiskIntensity.toFixed(2)}×`}
                  min={0.3}
                  max={2.0}
                  step={0.05}
                  onChange={(v) => onUpdateCosmosSettings({ bhDiskIntensity: v })}
                />
                <div className="btn-row-2">
                  <button
                    type="button"
                    className="seg-btn active"
                    onClick={() => onRestartBhMerger(true)}
                  >
                    Jump to Merger
                  </button>
                  <button
                    type="button"
                    className="seg-btn"
                    onClick={() => onRestartBhMerger(false)}
                  >
                    Restart Inspiral
                  </button>
                </div>
                <div className="btn-row">
                  {[-2, -1, 0, 1, 2, 4].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`seg-btn ${Math.abs(timeScale - preset) < 0.06 ? 'active' : ''}`}
                      onClick={() => onSetTimeScale(preset)}
                    >
                      {preset === 0 ? '0×' : `${preset > 0 ? '+' : ''}${preset}×`}
                    </button>
                  ))}
                </div>
                <p className="lab-note">
                  Analytic Peters–Mathews quadrupole orbital decay a(t) ∝ (1 − t/τ)^(1/4)
                  feeding a dual-center null-geodesic raymarcher and ringdown GW strain
                  waves (Phase: {telemetry.bhMergerPhase}, Sep: {telemetry.bhSeparationRs.toFixed(1)} R_s).
                </p>
              </>
            ) : cosmosScenario === 'cosmic-void' ? (
              <>
                <SliderControl
                  label="Dark Energy Expansion (Λ)"
                  value={cosmosSettings.voidLambda}
                  displayValue={`${cosmosSettings.voidLambda.toFixed(2)}`}
                  min={0.0}
                  max={1.5}
                  step={0.05}
                  onChange={(v) => onUpdateCosmosSettings({ voidLambda: v })}
                />
                <SliderControl
                  label="Void Desolation"
                  value={cosmosSettings.voidDepth}
                  displayValue={`${Math.round(cosmosSettings.voidDepth * 100)}%`}
                  min={0.0}
                  max={1.0}
                  step={0.05}
                  onChange={(v) => onUpdateCosmosSettings({ voidDepth: v })}
                />
                <button
                  type="button"
                  className="seg-btn active"
                  onClick={onToggleVoidFlight}
                  style={{ width: '100%' }}
                >
                  {telemetry.voidInside ? 'Exit to Supercluster Web' : 'Dive Into Boötes Void'}
                </button>
                <p className="lab-note">
                  Boötes Void (~352 Mly cavity): Voronoi cosmic-web filaments &amp; rich
                  supercluster walls surround an underdense sphere holding ~{telemetry.voidGalaxyCount}{' '}
                  isolated void galaxies vs {telemetry.totalParticles.toLocaleString()} total.
                </p>
              </>
            ) : cosmosScenario === 'tde' ? (
              <>
                <SliderControl
                  label="SMBH Mass Scale"
                  value={cosmosSettings.tdeBhMass}
                  displayValue={`${cosmosSettings.tdeBhMass.toFixed(2)}×`}
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  onChange={(v) => onUpdateCosmosSettings({ tdeBhMass: v })}
                />
                <SliderControl
                  label="Plunge Impact b"
                  value={cosmosSettings.tdeImpact}
                  displayValue={`${cosmosSettings.tdeImpact.toFixed(2)}`}
                  min={0.35}
                  max={1.1}
                  step={0.05}
                  onChange={(v) => onUpdateCosmosSettings({ tdeImpact: v })}
                />
                <SliderControl
                  label="Simulation Speed"
                  value={cosmosSettings.tdeSpeed}
                  displayValue={`${cosmosSettings.tdeSpeed.toFixed(2)}×`}
                  min={0.3}
                  max={2.4}
                  step={0.1}
                  onChange={(v) => onUpdateCosmosSettings({ tdeSpeed: v })}
                />
                <div className="btn-row-2">
                  <button
                    type="button"
                    className="seg-btn active"
                    onClick={() => onRestartTde(true)}
                  >
                    Jump to Tear
                  </button>
                  <button
                    type="button"
                    className="seg-btn"
                    onClick={() => onRestartTde(false)}
                  >
                    Restart Plunge
                  </button>
                </div>
                <p className="lab-note">
                  Paczyński–Wiita SMBH potential (3 R_s ISCO + apsidal precession) tears a
                  polytrope star crossing Hills radius R_t into a {telemetry.tdeStretchRatio.toFixed(1)}×{' '}
                  stretched tidal ribbon &amp; circularizing Eddington flare.
                </p>
              </>
            ) : cosmosScenario === 'supernova' ? (
              <>
                <div className="btn-row">
                  {[
                    { label: 'Magnetar', hz: 0.8 },
                    { label: 'Vela', hz: 11.2 },
                    { label: 'Crab', hz: 30.2 },
                    { label: 'ms Pulsar', hz: 90.0 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className={`seg-btn ${Math.abs(cosmosSettings.supernovaPulsarHz - preset.hz) < 1.2 ? 'active' : ''}`}
                      onClick={() => onUpdateCosmosSettings({ supernovaPulsarHz: preset.hz })}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <SliderControl
                  label="Pulsar Radio Spin Rate"
                  value={cosmosSettings.supernovaPulsarHz}
                  displayValue={`${cosmosSettings.supernovaPulsarHz.toFixed(1)} Hz`}
                  min={0.5}
                  max={120.0}
                  step={0.5}
                  onChange={(v) => onUpdateCosmosSettings({ supernovaPulsarHz: v })}
                />
                <SliderControl
                  label="Blast Kinetic Energy"
                  value={cosmosSettings.supernovaEnergy}
                  displayValue={`${cosmosSettings.supernovaEnergy.toFixed(2)}×`}
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  onChange={(v) => onUpdateCosmosSettings({ supernovaEnergy: v })}
                />
                <SliderControl
                  label="Crab Nebula Filaments"
                  value={cosmosSettings.supernovaFilaments}
                  displayValue={`${cosmosSettings.supernovaFilaments.toFixed(2)}×`}
                  min={0.4}
                  max={1.6}
                  step={0.05}
                  onChange={(v) => onUpdateCosmosSettings({ supernovaFilaments: v })}
                />
                <div className="btn-row-2">
                  <button
                    type="button"
                    className="seg-btn active"
                    onClick={onTriggerSupernovaDetonation}
                  >
                    Detonate Core
                  </button>
                  <button
                    type="button"
                    className="seg-btn"
                    onClick={onJumpToSupernovaPulsar}
                  >
                    Skip to Pulsar
                  </button>
                </div>
                <button
                  type="button"
                  className="seg-btn"
                  onClick={onRestartSupernova}
                  style={{ width: '100%' }}
                >
                  Replay Act 1 · Red Supergiant
                </button>
                <div className="btn-row">
                  {[-2, -1, 0, 1, 2, 4].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`seg-btn ${Math.abs(timeScale - preset) < 0.06 ? 'active' : ''}`}
                      onClick={() => onSetTimeScale(preset)}
                    >
                      {preset === 0 ? '0×' : `${preset > 0 ? '+' : ''}${preset}×`}
                    </button>
                  ))}
                </div>
                <p className="lab-note">
                  Act 1 boiling Red Supergiant → iron-core bounce &amp; Sedov–Taylor Crab Nebula
                  shell → spinning Neutron Star with dipole lines r = R·sin²θ. Enable Sound for
                  synthesized Vela/Crab radio ticks (visual beams time-dilate ≤ 1.6 Hz to avoid
                  strobing).
                </p>
              </>
            ) : cosmosScenario === 'scale-dive' ? (
              <>
                <div className="btn-row-2">
                  <button
                    type="button"
                    className={`seg-btn ${telemetry.scaleDiveTarget === 'solar-system' ? 'active' : ''}`}
                    onClick={() => onSelectScaleDiveTarget('solar-system')}
                  >
                    Solar System / Earth
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${telemetry.scaleDiveTarget === 'sgr-a' ? 'active' : ''}`}
                    onClick={() => onSelectScaleDiveTarget('sgr-a')}
                  >
                    Sagittarius A*
                  </button>
                </div>
                <SliderControl
                  label="Logarithmic Scale Depth"
                  value={telemetry.scaleDiveProgress}
                  displayValue={`${telemetry.scaleDiveFormattedScale} (10^${telemetry.scaleDiveLogMeters.toFixed(1)} m)`}
                  min={0}
                  max={1}
                  step={0.002}
                  onChange={(v) => onSetScaleDiveProgress(v)}
                />
                <div className="btn-row-2">
                  <button
                    type="button"
                    className={`seg-btn ${telemetry.scaleDiveAutoPlaying ? 'active' : ''}`}
                    onClick={onToggleScaleDiveAutoPlay}
                  >
                    {telemetry.scaleDiveAutoPlaying ? 'Stop Auto-Dive' : 'Run Auto-Dive'}
                  </button>
                  <button
                    type="button"
                    className="seg-btn"
                    onClick={onResetScaleDive}
                  >
                    Reset 100 Mpc
                  </button>
                </div>
                <p className="lab-note">
                  Scroll wheel or drag the bottom logarithmic ruler to plunge seamlessly across
                  19.5 orders of magnitude: Cosmic Web → Laniakea → live Milky Way spiral →
                  Orion Arm Solar System (Sun, ringed Saturn, living Blue Earth) or straight into
                  Sagittarius A*&apos;s Schwarzschild Event Horizon.
                </p>
              </>
            ) : (
              <>
                <div className="btn-row-2">
                  <button
                    type="button"
                    className={`seg-btn ${telemetry.multiverseEvent === 'between-branes' ? 'active' : ''}`}
                    onClick={onBetweenBranes}
                  >
                    Between Branes
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${telemetry.multiverseEvent === 'colliding' ? 'active' : ''}`}
                    onClick={onCollideMultiverse}
                  >
                    Collide Branes
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${telemetry.multiverseEvent === 'fracturing' ? 'active' : ''}`}
                    onClick={onFractureMultiverse}
                  >
                    Timeline Fracture
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${telemetry.multiverseEvent === 'phase-split' ? 'active' : ''}`}
                    onClick={onTogglePhaseSplit}
                  >
                    Phase Split
                  </button>
                </div>
                <button
                  type="button"
                  className="seg-btn"
                  onClick={onResetMultiverse}
                  style={{ width: '100%' }}
                >
                  Reset 5D Branes
                </button>
                <p className="lab-note">
                  Three stacked M-Theory universe branes (α 1/118 antimatter · Home G 1.0× ·
                  Ancient high-G 2.6×) deformed by Lorentzian gravity wells &amp; linked via
                  Einstein–Rosen hourglass flux bridges across the 5D bulk.
                </p>
              </>
            )}
          </section>
        )}

        {/* Spectral Filter (Hubble Optical <-> JWST Infrared) */}
        {mode !== 'cosmos' && (
          <section className="lab-section">
          <div className="lab-section-title">Spectral Filter (Hubble ↔ JWST)</div>
          <div className="btn-row">
            {[
              { label: 'Optical', val: 0.0 },
              { label: 'Composite', val: 0.5 },
              { label: 'JWST IR', val: 1.0 },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                className={`seg-btn ${Math.abs(config.infraredBlend - item.val) < 0.08 ? 'active' : ''}`}
                onClick={() => onUpdateConfig({ infraredBlend: item.val }, false)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <SliderControl
            label="Infrared Blend (I)"
            value={config.infraredBlend}
            displayValue={`${Math.round(config.infraredBlend * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            onChange={(v) => onUpdateConfig({ infraredBlend: v }, false)}
          />
          <p className="lab-note">
            Optical highlights dark silicate dust absorption and blue starlight; JWST
            penetrates dust to ignite fiery PAH filaments and 6-point hexagonal spikes.
          </p>
        </section>
        )}

        {/* Merger Sandbox Controls */}
        {mode === 'merger' && (
          <section className="lab-section">
            <div className="lab-section-title">Play-God N-Body Sandbox</div>
            <div className="btn-row">
              <button
                type="button"
                className={`seg-btn ${mergerScenario === 'mw-andromeda' ? 'active' : ''}`}
                onClick={() => onSelectMergerScenario('mw-andromeda')}
              >
                MW × M31
              </button>
              <button
                type="button"
                className={`seg-btn ${mergerScenario === 'm51-flyby' ? 'active' : ''}`}
                onClick={() => onSelectMergerScenario('m51-flyby')}
              >
                M51 Flyby
              </button>
              <button
                type="button"
                className={`seg-btn ${mergerScenario === 'solo-sandbox' ? 'active' : ''}`}
                onClick={() => onSelectMergerScenario('solo-sandbox')}
              >
                Solo Canvas
              </button>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className={`seg-btn ${sandboxTool === 'black-hole' ? 'active' : ''}`}
                onClick={() =>
                  onSelectSandboxTool(sandboxTool === 'black-hole' ? null : 'black-hole')
                }
              >
                Black Hole
              </button>
              <button
                type="button"
                className={`seg-btn ${sandboxTool === 'rogue-star' ? 'active' : ''}`}
                onClick={() =>
                  onSelectSandboxTool(sandboxTool === 'rogue-star' ? null : 'rogue-star')
                }
              >
                Rogue Star
              </button>
              <button
                type="button"
                className={`seg-btn ${sandboxTool === 'galaxy' ? 'active' : ''}`}
                disabled={telemetry.sandboxGalaxyCount >= MAX_SANDBOX_CORES}
                onClick={() =>
                  onSelectSandboxTool(sandboxTool === 'galaxy' ? null : 'galaxy')
                }
                title={
                  telemetry.sandboxGalaxyCount >= MAX_SANDBOX_CORES
                    ? `Maximum ${MAX_SANDBOX_CORES} live galaxies active`
                    : 'Click and drag on the galactic grid to sling a custom spiral galaxy'
                }
              >
                {`+Galaxy (${telemetry.sandboxGalaxyCount}/${MAX_SANDBOX_CORES})`}
              </button>
            </div>
            <p className="lab-note">
              Pick a tool and drag on the translucent galactic grid to sling custom Black
              Holes, Hypergiant Rogue Stars, or up to {MAX_SANDBOX_CORES} live galaxies at
              any angle &amp; velocity. Use the Time Machine bar (-2× ↔ +4×) or scrubber to
              rewind entire collisions cleanly through checkpoint history.
            </p>
            <p className="lab-note">
              Toomre &amp; Toomre restricted N-body (
              {telemetry.starParticles.toLocaleString()} tracer stars/gas across{' '}
              {telemetry.sandboxGalaxyCount} {telemetry.sandboxGalaxyCount === 1 ? 'galaxy' : 'galaxies'}):
              cores attract pairwise with optional Chandrasekhar friction; rogue bodies
              scatter stars one-way.
            </p>
          </section>
        )}

        {/* Observatory Mode Controls */}
        {mode === 'observatory' && (
          <>
            <section className="lab-section">
              <div className="lab-section-title">Star Particle Tier</div>
              <div className="btn-row">
                <button
                  type="button"
                  className={`seg-btn ${autoQuality ? 'active' : ''}`}
                  onClick={() => onSetAutoQuality(!autoQuality)}
                  title="Adapt particle tier and resolution scale to device & FPS"
                >
                  Auto
                </button>
                {QUALITY_TIERS.map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    className={`seg-btn ${
                      !autoQuality && currentTier === tier
                        ? 'active'
                        : autoQuality && currentTier === tier
                          ? 'current-auto'
                          : ''
                    }`}
                    onClick={() => onSelectQualityTier(tier)}
                  >
                    {`${Math.round(QUALITY_PARTICLE_COUNTS[tier] / 1000)}K`}
                  </button>
                ))}
              </div>
              <p className="lab-note">
                {autoQuality ? 'Auto mode active · ' : 'Manual tier · '}
                Sets galactic stars ({telemetry.starParticles.toLocaleString()}). HUD total (
                {telemetry.totalParticles.toLocaleString()}) also includes{' '}
                {telemetry.nebulaParticles.toLocaleString()} nebulae
                {telemetry.dustParticles > 0
                  ? `, ${telemetry.dustParticles.toLocaleString()} dust,`
                  : ''}{' '}
                and {telemetry.backgroundParticles.toLocaleString()} deep-field stars &amp;
                galaxies (dust lanes are volumetric).
              </p>
            </section>

            <section className="lab-section">
              <div className="lab-section-title">Spiral Structure &amp; Density Wave</div>
              <SliderControl
                label="Lin–Shu Phase Lock"
                value={config.densityWaveStrength}
                displayValue={`${Math.round(config.densityWaveStrength * 100)}%`}
                min={0}
                max={1.3}
                step={0.02}
                onChange={(v) => onUpdateConfig({ densityWaveStrength: v }, false)}
              />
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
                label="Pitch Angle"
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
            </section>

            <section className="lab-section">
              <div className="lab-section-title">Kerr Black Hole Core (Vortexia A*)</div>
              <SliderControl
                label="Kerr Spin (a*)"
                value={config.blackHoleSpin}
                displayValue={config.blackHoleSpin.toFixed(3)}
                min={0.0}
                max={0.998}
                step={0.002}
                onChange={(v) => onUpdateConfig({ blackHoleSpin: v }, false)}
              />
              <SliderControl
                label="Core Scale"
                value={config.blackHoleMass}
                displayValue={`${config.blackHoleMass.toFixed(2)}×`}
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
                  <span>AGN Jets</span>
                  <span className="toggle-dot" />
                </button>
                <button
                  type="button"
                  className={`toggle-pill ${config.diffractionSpikes ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateConfig({ diffractionSpikes: !config.diffractionSpikes }, false)
                  }
                >
                  <span>PSF Spikes</span>
                  <span className="toggle-dot" />
                </button>
              </div>
              <button
                type="button"
                className={`toggle-pill ${config.alwaysShowCore ? 'active' : ''}`}
                onClick={() =>
                  onUpdateConfig({ alwaysShowCore: !config.alwaysShowCore }, false)
                }
                style={{ width: '100%' }}
              >
                <span>Always Show Enlarged Core</span>
                <span className="toggle-dot" />
              </button>
              <p className="lab-note">
                {`a* ${telemetry.blackHoleSpin.toFixed(3)} · r_+ ${telemetry.eventHorizonRs.toFixed(2)} R_s · ISCO ${telemetry.iscoRs.toFixed(2)} R_s · ${telemetry.blackHoleSpin < 0.005 ? 'Schwarzschild' : 'Kerr'}. `}
                Higher spin flattens the prograde shadow into a D-shape, pulls the ISCO inward,
                and ignites Blandford–Znajek relativistic AGN jets (R_s ≈{' '}
                {telemetry.coreRadiusKpc.toFixed(2)} kpc).
              </p>
            </section>

            <section className="lab-section">
              <div className="lab-section-title">Rendering Layers</div>
              <div className="toggle-grid">
                <button
                  type="button"
                  className={`toggle-pill ${glowEnabled ? 'active' : ''}`}
                  onClick={onToggleGlow}
                >
                  <span>Bloom (G)</span>
                  <span className="toggle-dot" />
                </button>
                <button
                  type="button"
                  className={`toggle-pill ${dustEnabled ? 'active' : ''}`}
                  onClick={onToggleDust}
                >
                  <span>Dust (D)</span>
                  <span className="toggle-dot" />
                </button>
                <button
                  type="button"
                  className={`toggle-pill ${nebulaEnabled ? 'active' : ''}`}
                  onClick={onToggleNebula}
                >
                  <span>Nebulae</span>
                  <span className="toggle-dot" />
                </button>
                <button
                  type="button"
                  className={`toggle-pill ${config.twinkleEnabled ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateConfig({ twinkleEnabled: !config.twinkleEnabled }, false)
                  }
                >
                  <span>Twinkle</span>
                  <span className="toggle-dot" />
                </button>
              </div>
              <SliderControl
                label="Bloom Strength"
                value={config.bloomStrength}
                displayValue={`${config.bloomStrength.toFixed(2)}`}
                min={0}
                max={1.8}
                step={0.05}
                onChange={(v) => onUpdateConfig({ bloomStrength: v }, false)}
              />
            </section>
          </>
        )}

        {/* Director Splines & Video Capture (Milestone 3) */}
        <section className="lab-section">
          <div className="lab-section-title">Director Splines &amp; Capture</div>
          <div className="btn-row">
            {(['native', '16:9', '9:16'] as RecordAspectRatio[]).map((ratio) => (
              <button
                key={ratio}
                type="button"
                className={`seg-btn ${aspectRatio === ratio ? 'active' : ''}`}
                onClick={() => onSetAspectRatio(ratio)}
              >
                {ratio}
              </button>
            ))}
          </div>

          {DIRECTOR_RAILS.map((rail) => (
            <div key={rail.id} className="btn-row-2">
              <button
                type="button"
                className={`seg-btn ${activeRail === rail.id ? 'active' : ''}`}
                onClick={() => onStartRail(rail.id, false)}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
              >
                <Film size={12} />
                <span>{rail.name}</span>
              </button>
              <button
                type="button"
                className="seg-btn"
                onClick={() => onStartRail(rail.id, true)}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
              >
                <Video size={12} />
                <span>Rec {rail.durationSec}s</span>
              </button>
            </div>
          ))}

          <button
            type="button"
            className={`seg-btn ${isRecording ? 'active' : ''}`}
            onClick={onToggleRecording}
          >
            {isRecording ? 'Stop Recording (V)' : 'Record Canvas WebM (V)'}
          </button>

          <button
            type="button"
            className={`toggle-pill ${postcardStampEnabled ? 'active' : ''}`}
            onClick={onTogglePostcardStamp}
            style={{ width: '100%' }}
          >
            <span>Museum Postcard Stamp (P)</span>
            <span className="toggle-dot" />
          </button>
          <p className="lab-note">
            Adds a bottom-corner observatory telemetry stamp and VORTEXIA · BY OLDEST DREAM
            watermark to PNG exports (P). Turn off for clean raw frames.
          </p>
        </section>
      </div>
    </aside>
  );
};
