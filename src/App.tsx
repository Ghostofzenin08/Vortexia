import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  Columns2,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  HelpCircle,
  MoreHorizontal,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Tag,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SpaceAudioEngine } from './audio/SpaceAudioEngine';
import { AboutOverlay } from './components/AboutOverlay';
import { AstrophysicsLab } from './components/AstrophysicsLab';
import { IntroSequence } from './components/IntroSequence';
import { LigoStrainHud } from './components/LigoStrainHud';
import { ScaleRulerHud } from './components/ScaleRulerHud';
import { ShortcutsModal } from './components/ShortcutsModal';
import { VortexiaEngine, type AboutBackdropPreset } from './engine/VortexiaEngine';
import { MAX_SANDBOX_CORES, type MergerScenarioId } from './physics/nbodySolver';
import {
  GALAXY_PRESETS,
  getPresetById,
  QUALITY_PARTICLE_COUNTS,
  QUALITY_TIERS,
  tierFromStarCount,
} from './physics/presets';
import type {
  CosmosScenarioId,
  DirectorRailId,
  GalaxyConfig,
  MergerPhaseId,
  MultiverseAudioEvent,
  ProjectedLandmark,
  QualityTier,
  RecordAspectRatio,
  SandboxToolId,
  ScaleDiveTargetId,
  SimTelemetry,
  SimulationMode,
  SupernovaAudioEvent,
} from './types/galaxy';
import { copyTextToClipboard, downloadBlob } from './utils/snapshot';
import {
  decodeConfigFromQuery,
  decodeCosmosScenarioFromQuery,
  decodeModeFromQuery,
  encodeConfigToQuery,
} from './utils/urlState';
import {
  startCanvasRecording,
  type ActiveRecorderHandle,
} from './utils/videoRecorder';

const HINT_STORAGE_KEY = 'vortexia:hint-dismissed:v1';

function shouldPlayOpeningIntro(search: string, initialMode: SimulationMode): boolean {
  const params = new URLSearchParams(search);
  if (params.get('intro') === '1') return true;
  if (params.get('nointro') === '1') return false;
  return initialMode === 'observatory';
}

const QUALITY_TIER_NOTES: Record<QualityTier, string> = {
  eco: 'Mobile / Smooth',
  balanced: 'Balanced',
  performance: 'Standard',
  ultra: 'High Detail',
  extreme: 'Max Density',
};

const INITIAL_TELEMETRY: SimTelemetry = {
  fps: 60,
  simTimeMyr: 0,
  totalParticles: 0,
  starParticles: 0,
  nebulaParticles: 0,
  dustParticles: 0,
  backgroundParticles: 0,
  cameraDistanceKpc: 40.0,
  coreRadiusKpc: 0.36,
  blackHoleSpin: 0.70,
  eventHorizonRs: 0.86,
  iscoRs: 1.70,
  solarCircleVelocityKms: 218,
  mode: 'observatory',
  activeTier: 'ultra',
  autoQuality: true,
  coreSeparationKpc: 23.4,
  mergerPhase: 'approach',
  cosmosScenario: 'wormhole',
  wormholeSide: 1,
  bhMergerPhase: 'inspiral',
  bhSeparationRs: 5.4,
  gwChirpFactor: 1.0,
  voidInside: false,
  voidDistanceMpc: 126,
  voidGalaxyCount: 140,
  tdePhase: 'approach',
  tdeStretchRatio: 1.0,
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
};

const TIME_SCALE_STEPS = [-2, -1, -0.5, 0, 0.5, 1, 2, 4] as const;

const POSTCARD_STAMP_STORAGE_KEY = 'vortexia_postcard_stamp';

function readInitialPostcardStampState(): boolean {
  try {
    return window.localStorage.getItem(POSTCARD_STAMP_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

function persistPostcardStampState(enabled: boolean): void {
  try {
    window.localStorage.setItem(POSTCARD_STAMP_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors in restricted contexts
  }
}

function readInitialHintState(): boolean {
  try {
    return window.localStorage.getItem(HINT_STORAGE_KEY) !== '1';
  } catch {
    return true;
  }
}

function persistHintDismissed(): void {
  try {
    window.localStorage.setItem(HINT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors in private browsing or restricted embeds
  }
}

function formatMergerCaption(
  phase: MergerPhaseId,
  separationKpc: number,
  scenario: MergerScenarioId,
  isInfrared: boolean
): { title: string; body: string } {
  const sep = `${separationKpc.toFixed(1)} kpc`;
  if (phase === 'pericenter') {
    return {
      title: `Phase 2 · Pericenter Starburst (${sep})`,
      body: isInfrared
        ? 'Closest pass drives intense tidal shear, lighting PAH dust & starburst knots along the bridge.'
        : 'Closest pass drives intense tidal shear, igniting crimson H-II starburst knots along the bridge.',
    };
  }
  if (phase === 'tidal-tails') {
    return {
      title:
        scenario === 'm51-flyby'
          ? `Phase 3 · Tidal Bridge & Tail (${sep})`
          : `Phase 3 · Tidal Tails & Turnaround (${sep})`,
      body:
        scenario === 'm51-flyby'
          ? 'Tidal torque strips outer spiral arms into sweeping Toomre tails and a luminous bridge.'
          : 'Stripped stars arc into Toomre tidal tails as dynamical friction drains orbital energy.',
    };
  }
  if (phase === 'coalescence') {
    return {
      title: `Phase 4 · Core Coalescence (${sep})`,
      body: 'Orbital decay draws both galactic nuclei together into a dynamically mixed merger remnant.',
    };
  }
  return {
    title: `Phase 1 · Initial Infall (${sep})`,
    body: 'Mutual dark-matter and disk gravity pulls both galaxies inward before tidal disruption begins.',
  };
}

function formatParticleCount(n: number): string {
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

interface TimeScrubberBarProps {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SimTelemetry;
  timeScale: number;
  onSetTimeScale: (scale: number) => void;
  onScrubMyr: (targetMyr: number) => void;
}

const TimeScrubberBar: React.FC<TimeScrubberBarProps> = React.memo(
  ({ subscribe, getSnapshot, timeScale, onSetTimeScale, onScrubMyr }) => {
    const telemetry = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const minMyr = telemetry.sandboxHistoryMinMyr;
    const maxMyr = Math.max(telemetry.sandboxHistoryMaxMyr, minMyr + 0.1);
    const curMyr = Math.max(minMyr, Math.min(maxMyr, telemetry.simTimeMyr));
    const speedPresets = [-2, -1, 0, 1, 2, 4];

    return (
      <div
        className="time-scrubber-bar hud-interactive"
        role="group"
        aria-label="Sandbox Time Reversal and Speed Scrubber"
      >
        <div className="time-speed-group">
          {speedPresets.map((speed) => {
            const isActive = Math.abs(timeScale - speed) < 0.06;
            const toneClass = speed < 0 ? 'reverse' : speed === 0 ? 'frozen' : '';
            return (
              <button
                key={speed}
                type="button"
                className={`time-speed-btn ${isActive ? `active ${toneClass}` : ''}`}
                onClick={() => onSetTimeScale(speed)}
                title={
                  speed < 0
                    ? `Reverse ${speed}×`
                    : speed === 0
                      ? 'Bullet-Time Freeze (Space)'
                      : `Play ${speed}×`
                }
              >
                {speed === 0 ? '0×' : `${speed > 0 ? '+' : ''}${speed}×`}
              </button>
            );
          })}
        </div>

        <div className="time-scrubber-track">
          <input
            type="range"
            className="time-range-slider"
            aria-label="Scrub collision timeline"
            min={minMyr}
            max={maxMyr}
            step={0.1}
            value={curMyr}
            disabled={!telemetry.sandboxCanRewind}
            onChange={(e) => onScrubMyr(parseFloat(e.target.value))}
          />
        </div>

        <div className="time-scrubber-meta">
          <strong>{`T +${telemetry.simTimeMyr.toFixed(1)}`}</strong> Myr ·{' '}
          <strong>{telemetry.sandboxGalaxyCount}</strong>{' '}
          {telemetry.sandboxGalaxyCount === 1 ? 'gal' : 'gals'}
          {telemetry.rogueCount > 0 ? ` · ${telemetry.rogueCount} rogue` : ''}
        </div>
      </div>
    );
  }
);

interface TelemetryReadoutProps {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SimTelemetry;
}

const TelemetryReadout: React.FC<TelemetryReadoutProps> = React.memo(
  ({ subscribe, getSnapshot }) => {
    const telemetry = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    if (telemetry.mode === 'cosmos') {
      return (
        <div className="telemetry-line">
          <span>
            <strong>{telemetry.fps}</strong> fps
          </span>
          {telemetry.cosmosScenario === 'wormhole' ? (
            <>
              <span>
                Universe <strong>{telemetry.wormholeSide > 0 ? 'A' : 'B'}</strong>
              </span>
              <span className="telemetry-secondary">
                Metric <strong>Morris–Thorne</strong>
              </span>
            </>
          ) : telemetry.cosmosScenario === 'bh-merger' ? (
            <>
              <span>
                Sep <strong>{telemetry.bhSeparationRs.toFixed(1)}</strong> R_s
              </span>
              <span className="telemetry-secondary">
                <strong>{telemetry.gwChirpFactor.toFixed(1)}×</strong> chirp
              </span>
            </>
          ) : telemetry.cosmosScenario === 'cosmic-void' ? (
            <>
              <span>
                <strong>
                  {telemetry.voidInside
                    ? telemetry.voidGalaxyCount
                    : formatParticleCount(telemetry.totalParticles)}
                </strong>{' '}
                {telemetry.voidInside ? 'void gal' : 'galaxies'}
              </span>
              <span className="telemetry-secondary">
                {telemetry.voidInside
                  ? `Inside Void (${telemetry.voidDistanceMpc} Mpc)`
                  : `Web · ${telemetry.voidDistanceMpc} Mpc`}
              </span>
            </>
          ) : telemetry.cosmosScenario === 'tde' ? (
            <>
              <span>
                Stretch <strong>{telemetry.tdeStretchRatio.toFixed(1)}×</strong>
              </span>
              <span className="telemetry-secondary">
                {telemetry.tdePhase === 'accretion-flare'
                  ? 'Eddington flare'
                  : telemetry.tdePhase === 'spaghettification'
                    ? 'Tidal tear'
                    : 'Infall'}
              </span>
            </>
          ) : telemetry.cosmosScenario === 'supernova' ? (
            <>
              <span>
                {telemetry.supernovaPhase === 'pulsar-remnant' ? (
                  <>
                    Pulsar <strong>{telemetry.supernovaPulsarHz.toFixed(1)}</strong> Hz
                  </>
                ) : telemetry.supernovaExpansionKms > 0 ? (
                  <>
                    Shock <strong>{telemetry.supernovaExpansionKms.toLocaleString()}</strong> km/s
                  </>
                ) : (
                  <>
                    Stage <strong>Red Supergiant</strong>
                  </>
                )}
              </span>
              <span className="telemetry-secondary">
                {telemetry.supernovaShockRadiusPc > 0
                  ? `Remnant ${telemetry.supernovaShockRadiusPc.toFixed(2)} pc`
                  : 'Iron-core collapse'}
              </span>
            </>
          ) : telemetry.cosmosScenario === 'scale-dive' ? (
            <>
              <span>
                Scale <strong>{telemetry.scaleDiveFormattedScale}</strong>
              </span>
              <span className="telemetry-secondary">
                {telemetry.scaleDiveBandLabel}
              </span>
            </>
          ) : (
            <>
              <span>
                <strong>{telemetry.multiverseBubbleCount}</strong> Parallel Branes
              </span>
              <span className="telemetry-secondary">
                <strong>{formatParticleCount(telemetry.starParticles)}</strong> Galaxies/Stars
              </span>
              <span className="telemetry-secondary telemetry-dim">
                {telemetry.multiverseConstantsLabel}
              </span>
            </>
          )}
        </div>
      );
    }

    const isCoreTelemetry =
      telemetry.mode === 'observatory' && telemetry.cameraDistanceKpc <= 15.5;
    if (isCoreTelemetry) {
      const regime = telemetry.blackHoleSpin < 0.005 ? 'Schwarzschild' : 'Kerr';
      return (
        <div className="telemetry-line">
          <span>
            <strong>{telemetry.fps}</strong> fps
          </span>
          <span>
            a* <strong>{telemetry.blackHoleSpin.toFixed(3)}</strong>
          </span>
          <span className="telemetry-secondary">
            r_+ <strong>{telemetry.eventHorizonRs.toFixed(2)}</strong> R_s
          </span>
          <span className="telemetry-secondary">
            ISCO <strong>{telemetry.iscoRs.toFixed(2)}</strong> R_s
          </span>
          <span className="telemetry-secondary">
            <strong>{regime}</strong>
          </span>
        </div>
      );
    }

    const extraParticles =
      telemetry.nebulaParticles + telemetry.dustParticles + telemetry.backgroundParticles;
    const extraShortLabel =
      telemetry.mode === 'merger'
        ? 'bg'
        : telemetry.dustParticles > 0
          ? 'neb/dust/bg'
          : 'neb/bg';
    const particleBreakdownTitle =
      telemetry.mode === 'merger'
        ? `${telemetry.totalParticles.toLocaleString()} total (${telemetry.starParticles.toLocaleString()} tracer stars + ${telemetry.backgroundParticles.toLocaleString()} deep-field)`
        : `${telemetry.totalParticles.toLocaleString()} total (${telemetry.starParticles.toLocaleString()} stars + ${telemetry.nebulaParticles.toLocaleString()} nebulae${telemetry.dustParticles > 0 ? ` + ${telemetry.dustParticles.toLocaleString()} dust` : ''} + ${telemetry.backgroundParticles.toLocaleString()} deep-field)`;

    return (
      <div className="telemetry-line">
        <span>
          <strong>{telemetry.fps}</strong> fps
        </span>
        <span title={particleBreakdownTitle}>
          <strong>{formatParticleCount(telemetry.totalParticles)}</strong> pts
          {extraParticles > 0 && (
            <span className="telemetry-secondary telemetry-dim">
              {' '}
              ({formatParticleCount(telemetry.starParticles)}+
              {formatParticleCount(extraParticles)} {extraShortLabel})
            </span>
          )}
        </span>
        <span className="telemetry-secondary">
          <strong>{telemetry.simTimeMyr.toFixed(1)}</strong> Myr
        </span>
        <span className="telemetry-secondary">
          <strong>{telemetry.cameraDistanceKpc.toFixed(1)}</strong> kpc
        </span>
      </div>
    );
  }
);

interface LandmarkOverlayProps {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ProjectedLandmark[];
  selectedId: string | null;
  onSelectLandmark: (landmark: ProjectedLandmark) => void;
  onClearSelected: () => void;
}

const LandmarkOverlay: React.FC<LandmarkOverlayProps> = React.memo(
  ({ subscribe, getSnapshot, selectedId, onSelectLandmark, onClearSelected }) => {
    const landmarks = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    if (landmarks.length === 0) return null;

    const selected = selectedId
      ? landmarks.find((item) => item.id === selectedId) ?? null
      : null;

    return (
      <>
        <div className="landmark-layer" aria-label="Celestial Landmarks">
          {landmarks.map(
            (lm) =>
              lm.visible && (
                <button
                  key={lm.id}
                  type="button"
                  className={`landmark-pin hud-interactive ${
                    selectedId === lm.id ? 'active' : ''
                  }`}
                  style={{ left: `${lm.xPct}%`, top: `${lm.yPct}%` }}
                  onClick={() => onSelectLandmark(lm)}
                  title={`${lm.name} (${lm.spectralClass}) — Click to fly here`}
                >
                  <span className={`landmark-dot cat-${lm.category}`} />
                  <span className="landmark-label">{lm.name}</span>
                </button>
              )
          )}
        </div>

        {selected && (
          <div
            className="landmark-card hud-interactive"
            role="region"
            aria-label={selected.name}
          >
            <div className="landmark-card-head">
              <div>
                <div className="landmark-card-name">{selected.name}</div>
                <div className="landmark-card-meta">
                  <span>{selected.spectralClass}</span>
                  {selected.radiusKpc > 0.3 && (
                    <>
                      <span>·</span>
                      <span>r = {selected.radiusKpc.toFixed(1)} kpc</span>
                      <span>·</span>
                      <span>v = {selected.orbitalVelocityKms} km/s</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="pill-dismiss-btn"
                onClick={onClearSelected}
                aria-label="Close star info"
                title="Close"
              >
                <X size={12} />
              </button>
            </div>
            <p className="landmark-card-body">{selected.summary}</p>
          </div>
        )}
      </>
    );
  }
);

interface ContextualBottomBarProps {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SimTelemetry;
  mode: SimulationMode;
  mergerScenario: MergerScenarioId;
  cosmosScenario: CosmosScenarioId;
  blackHoleSpin: number;
  infraredBlend: number;
  splitEnabled: boolean;
  labOpen: boolean;
  showFirstVisitHint: boolean;
  isCoarsePointer: boolean;
  onBackToGalaxy: () => void;
  onSelectKerrSpin: (spin: number) => void;
  onTryCore: () => void;
  onTryJwst: () => void;
  onTryMerger: () => void;
  onTryCosmos: () => void;
  onDismissHint: () => void;
}

const KERR_SPIN_PRESETS = [
  { label: 'a* 0.00', value: 0.0, title: 'Schwarzschild static metric (a* = 0.000)' },
  { label: '0.75', value: 0.75, title: 'Spinning Kerr metric (a* = 0.750)' },
  { label: '0.998', value: 0.998, title: 'Extremal Kerr / Gargantua (a* = 0.998 Thorne limit)' },
] as const;

const ContextualBottomBar: React.FC<ContextualBottomBarProps> = React.memo(
  ({
    subscribe,
    getSnapshot,
    mode,
    mergerScenario,
    cosmosScenario,
    blackHoleSpin,
    infraredBlend,
    splitEnabled,
    labOpen,
    showFirstVisitHint,
    isCoarsePointer,
    onBackToGalaxy,
    onSelectKerrSpin,
    onTryCore,
    onTryJwst,
    onTryMerger,
    onTryCosmos,
    onDismissHint,
  }) => {
    const telemetry = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const [dismissedMoments, setDismissedMoments] = useState<Record<string, boolean>>({});

    const isInCoreView = mode === 'observatory' && telemetry.cameraDistanceKpc <= 15.5;
    const isJwst = infraredBlend >= 0.5;

    let momentKey:
      | 'core'
      | 'merger'
      | 'wormhole-a'
      | 'wormhole-b'
      | 'bh-merger'
      | 'void-web'
      | 'void-in'
      | 'tde'
      | 'supernova-red-supergiant'
      | 'supernova-core-collapse'
      | 'supernova-nebula-expansion'
      | 'supernova-pulsar-remnant'
      | 'scale-dive-solar'
      | 'scale-dive-sgra'
      | 'multiverse-idle'
      | 'multiverse-between-branes'
      | 'multiverse-colliding'
      | 'multiverse-fracturing'
      | 'multiverse-phase-split'
      | 'split'
      | 'jwst'
      | null = null;
    let caption: { title: string; body: string } | null = null;

    if (isInCoreView) {
      momentKey = 'core';
      const regime = telemetry.blackHoleSpin < 0.005 ? 'Schwarzschild' : 'Kerr';
      caption = {
        title: `a* ${telemetry.blackHoleSpin.toFixed(3)} · r_+ ${telemetry.eventHorizonRs.toFixed(2)} R_s · ISCO ${telemetry.iscoRs.toFixed(2)} R_s · ${regime}`,
        body:
          telemetry.blackHoleSpin < 0.005
            ? 'Static Schwarzschild metric: circular shadow & 3.00 R_s ISCO. Switch spin to 0.998 to watch the D-shape shadow and ISCO collapse.'
            : 'Frame-dragging twists geodesics around the spin axis, flattening the prograde shadow edge and pulling the blazing ISCO inward.',
      };
    } else if (mode === 'cosmos') {
      if (cosmosScenario === 'wormhole') {
        momentKey = telemetry.wormholeSide > 0 ? 'wormhole-a' : 'wormhole-b';
        caption =
          telemetry.wormholeSide > 0
            ? {
                title: 'Morris–Thorne Throat · r(l) = √(b₀² + l²)',
                body: 'Rays inside critical radius b₀ pass seamlessly through l = 0 into Universe B; click Traverse Portal to fly through.',
              }
            : {
                title: 'Universe B · Beyond the Throat',
                body: 'Emerged on the opposite branch of the spacetime metric — orbit back to view Universe A inside the portal.',
              };
      } else if (cosmosScenario === 'bh-merger') {
        momentKey = 'bh-merger';
        const p = telemetry.bhMergerPhase;
        caption =
          p === 'ringdown'
            ? {
                title: 'Ringdown · Quadrupole GW Ripples',
                body: 'Both horizons coalesced into one remnant, radiating spiral h₊ / h× spacetime strain waves across the sky.',
              }
            : p === 'coalescence'
              ? {
                  title: `Horizon Contact · ${telemetry.gwChirpFactor.toFixed(1)}× Chirp Peak`,
                  body: 'Plunge phase! Gravitational-wave strain peaks as the asymmetric shadows snap into one.',
                }
              : {
                  title: `GW Inspiral · Sep ${telemetry.bhSeparationRs.toFixed(1)} R_s`,
                  body: 'Gravitational radiation drains orbital energy via Peters–Mathews decay; drag to inspect warped double shadows.',
                };
      } else if (cosmosScenario === 'cosmic-void') {
        momentKey = telemetry.voidInside ? 'void-in' : 'void-web';
        caption = telemetry.voidInside
          ? {
              title: `Inside Boötes Void · ~352 Mly Empty Cavity`,
              body: `Over 90% sparser than the surrounding web — only ~${telemetry.voidGalaxyCount} isolated void dwarfs drift inside this silent sphere.`,
            }
          : {
              title: 'Boötes Cosmic Web · Supercluster Filaments',
              body: 'Golden cluster nodes and arching filaments enclose a 352 Mly supervoid. Click Dive Into Void to punch through the wall.',
            };
      } else if (cosmosScenario === 'tde') {
        momentKey = 'tde';
        const tp = telemetry.tdePhase;
        caption =
          tp === 'accretion-flare'
            ? {
                title: `Eddington Flare · ${telemetry.tdeStretchRatio.toFixed(1)}× Stretched Stream`,
                body: 'Apsidal precession causes bound stellar debris to self-intersect & shock into a luminous accretion ring.',
              }
            : tp === 'spaghettification'
              ? {
                  title: `Spaghettification · ${telemetry.tdeStretchRatio.toFixed(1)}× Elongation`,
                  body: 'Inside Hills tidal radius R_t, differential black-hole gravity rips the star radially along its orbit.',
                }
              : {
                  title: 'Tidal Plunge · Approaching Hills Radius R_t',
                  body: 'A self-bound star plunges toward the Paczyński–Wiita event horizon before tidal forces tear it apart.',
                };
      } else if (cosmosScenario === 'supernova') {
        const sn = telemetry.supernovaPhase;
        momentKey = `supernova-${sn}`;
        caption =
          sn === 'red-supergiant'
            ? {
                title: 'Act 1 · Boiling Red Supergiant (Betelgeuse Scale)',
                body: 'Giant convective plasma cells churn across the envelope as the iron core nears Chandrasekhar collapse — or click Detonate Core.',
              }
            : sn === 'core-collapse'
              ? {
                  title: 'Act 2 · Iron-Core Bounce & Shock Breakout',
                  body: 'Nuclear core rebound ignites a blinding anamorphic flare and relativistic shockwave — press Space anytime for Bullet-Time Orbit.',
                }
              : sn === 'nebula-expansion'
                ? {
                    title: `Act 2 · Crab Nebula Shock Shell (${telemetry.supernovaShockRadiusPc.toFixed(2)} pc)`,
                    body: `Rayleigh–Taylor O III teal and H-α crimson filaments blast outward at ${telemetry.supernovaExpansionKms.toLocaleString()} km/s as a neutron star wakes inside.`,
                  }
                : {
                    title: `Act 3 · Spinning Pulsar (${telemetry.supernovaPulsarHz.toFixed(1)} Hz Radio)`,
                    body: 'Twin electric-blue relativistic beams and curved dipole field lines sweep inside the glowing Crab wreckage. Enable Sound for real radio-pulsar ticks.',
                  };
      } else if (cosmosScenario === 'scale-dive') {
        momentKey =
          telemetry.scaleDiveTarget === 'sgr-a' ? 'scale-dive-sgra' : 'scale-dive-solar';
        caption =
          telemetry.scaleDiveTarget === 'sgr-a'
            ? {
                title: `Powers of 10 · ${telemetry.scaleDiveBandLabel} (${telemetry.scaleDiveFormattedScale})`,
                body: 'Scroll continuously or click Auto-Dive to plunge from 100 Mpc Cosmic Web through our Milky Way straight into Sagittarius A* — drag anytime to orbit 360°.',
              }
            : {
                title: `Powers of 10 · ${telemetry.scaleDiveBandLabel} (${telemetry.scaleDiveFormattedScale})`,
                body: 'Scroll continuously or click Auto-Dive to glide from 100 Mpc Cosmic Web through the Milky Way Orion Arm into our Sun, ringed Saturn & living Blue Earth.',
              };
      } else {
        const mv = telemetry.multiverseEvent;
        momentKey = `multiverse-${mv}`;
        caption =
          mv === 'between-branes'
            ? {
                title: 'Between Branes · 5D Hyperspace Corridor',
                body: 'Above stretches the cyan-violet antimatter reality; below glows our sapphire-gold galaxy ocean linked by hourglass flux bridges.',
              }
            : mv === 'colliding'
              ? {
                  title: 'Ekpyrotic Big Bang Collision',
                  body: 'Upper & central branes converge across the 5th dimension, igniting an expanding shockwave ring and newborn HDR stars.',
                }
              : mv === 'fracturing'
                ? {
                    title: 'Timeline Fracture · Everett Decoherence',
                    body: 'Brane 0 branches into 4 diverging quantum probability echoes linked by fading golden coherence filaments.',
                  }
                : mv === 'phase-split'
                  ? {
                      title: 'Phase Split · Dimensional Rift Crosscut',
                      body: 'Left side shows our physics (G 1.0×); right side shifts gravity-well depth, spin velocity & spectrum into an alternate reality.',
                    }
                  : {
                      title: '5D M-Theory Parallel Branes',
                      body: 'Three stacked universe membranes connected by Einstein–Rosen gravitational flux bridges. Try Between Branes or Collide Branes.',
                    };
      }
    } else if (mode === 'merger') {
      momentKey = 'merger';
      caption = formatMergerCaption(
        telemetry.mergerPhase,
        telemetry.coreSeparationKpc,
        mergerScenario,
        isJwst || splitEnabled
      );
    } else if (splitEnabled) {
      momentKey = 'split';
      caption = {
        title: 'Hubble Optical ↔ JWST Split',
        body: 'Drag the center handle to compare optical silicate dust absorption (left) against mid-IR PAH glow & 6-point spikes (right).',
      };
    } else if (isJwst) {
      momentKey = 'jwst';
      caption = {
        title: 'JWST Mid-IR',
        body: 'Infrared penetrates silicate dust lanes to unveil obscured stars, glowing PAH filaments, and 6-point spikes.',
      };
    }

    const showCaption = Boolean(
      caption && momentKey && !dismissedMoments[momentKey] && !labOpen
    );
    const showHint = !isInCoreView && !showCaption && showFirstVisitHint && !labOpen;

    if (!isInCoreView && !showCaption && !showHint) {
      return null;
    }

    return (
      <div className="contextual-stack">
        {isInCoreView && (
          <div className="core-action-row">
            <button
              type="button"
              className="back-galaxy-btn hud-interactive"
              onClick={onBackToGalaxy}
              title="Return to full galaxy framing (R)"
            >
              <ArrowLeft size={13} />
              <span>Back to galaxy</span>
            </button>

            <div
              className="kerr-spin-pill hud-interactive"
              role="group"
              aria-label="Kerr Spin Presets"
            >
              {KERR_SPIN_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={`kerr-spin-btn ${Math.abs(blackHoleSpin - preset.value) < 0.015 ? 'active' : ''}`}
                  onClick={() => onSelectKerrSpin(preset.value)}
                  title={preset.title}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {showCaption && caption && momentKey && (
          <div
            className="wow-caption-pill hud-interactive"
            role="status"
            aria-live="polite"
          >
            <div className="wow-caption-copy">
              <span className="wow-caption-title">{caption.title}</span>
              <span className="wow-caption-body">{caption.body}</span>
            </div>
            <button
              type="button"
              className="pill-dismiss-btn"
              onClick={() =>
                setDismissedMoments((prev) => ({ ...prev, [momentKey]: true }))
              }
              aria-label="Dismiss caption"
              title="Dismiss caption"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {showHint && (
          <div className="first-visit-hint hud-interactive" role="note">
            <span className="hint-text">
              Drag to orbit · {isCoarsePointer ? 'Pinch' : 'Scroll'} to zoom · Try{' '}
              <button type="button" className="hint-link" onClick={onTryCore}>
                Core
              </button>
              {' / '}
              <button type="button" className="hint-link" onClick={onTryJwst}>
                JWST
              </button>
              {' / '}
              <button type="button" className="hint-link" onClick={onTryMerger}>
                Merger
              </button>
              {' / '}
              <button type="button" className="hint-link" onClick={onTryCosmos}>
                Wormhole
              </button>
            </span>
            <button
              type="button"
              className="pill-dismiss-btn"
              onClick={onDismissHint}
              aria-label="Dismiss hint"
              title="Dismiss hint"
            >
              <X size={12} />
            </button>
          </div>
        )}
      </div>
    );
  }
);

export function App(): React.ReactElement {
  const initialQuery = useMemo(() => new URLSearchParams(window.location.search), []);
  const initialConfig = useMemo(
    () => decodeConfigFromQuery(window.location.search),
    []
  );
  const initialPreset = useMemo(
    () => getPresetById(initialConfig.presetId),
    [initialConfig.presetId]
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VortexiaEngine | null>(null);
  const recorderRef = useRef<ActiveRecorderHandle | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const qualityMenuRef = useRef<HTMLDivElement | null>(null);
  const spaceAudioRef = useRef<SpaceAudioEngine | null>(null);

  if (!spaceAudioRef.current) {
    spaceAudioRef.current = new SpaceAudioEngine();
  }

  const [mode, setMode] = useState<SimulationMode>(() =>
    decodeModeFromQuery(window.location.search)
  );
  const [mergerScenario, setMergerScenario] = useState<MergerScenarioId>('mw-andromeda');
  const [cosmosScenario, setCosmosScenario] = useState<CosmosScenarioId>(() =>
    decodeCosmosScenarioFromQuery(window.location.search)
  );
  const [cosmosSettings, setCosmosSettings] = useState({
    throatRadius: 3.6,
    wormholeLensing: 1.0,
    wormholeShowHalo: true,
    bhMassRatio: 0.65,
    bhSpeed: 1.0,
    bhDiskIntensity: 1.2,
    voidLambda: 0.7,
    voidDepth: 0.85,
    tdeBhMass: 1.0,
    tdeImpact: 0.62,
    tdeSpeed: 1.0,
    supernovaEnergy: 1.0,
    supernovaPulsarHz: 11.2,
    supernovaFilaments: 1.0,
  });
  const [config, setConfig] = useState<GalaxyConfig>(initialConfig);
  const spinManuallyEditedRef = useRef<boolean>(initialQuery.has('spin'));
  const [autoQuality, setAutoQuality] = useState<boolean>(() => !initialQuery.has('n'));
  const latestTelemetryRef = useRef<SimTelemetry>(INITIAL_TELEMETRY);
  const telemetryListenersRef = useRef<Set<() => void>>(new Set());
  const latestLandmarksRef = useRef<ProjectedLandmark[]>([]);
  const landmarkListenersRef = useRef<Set<() => void>>(new Set());
  const [contextLost, setContextLost] = useState(false);

  const subscribeTelemetry = useCallback((listener: () => void) => {
    telemetryListenersRef.current.add(listener);
    return () => {
      telemetryListenersRef.current.delete(listener);
    };
  }, []);

  const getTelemetrySnapshot = useCallback(() => latestTelemetryRef.current, []);

  const subscribeLandmarks = useCallback((listener: () => void) => {
    landmarkListenersRef.current.add(listener);
    return () => {
      landmarkListenersRef.current.delete(listener);
    };
  }, []);

  const getLandmarksSnapshot = useCallback(() => latestLandmarksRef.current, []);

  const [paused, setPaused] = useState(false);
  const [timeScale, setTimeScale] = useState(1.0);
  const lastNonZeroTimeScaleRef = useRef(1.0);
  const [postcardStampEnabled, setPostcardStampEnabled] = useState<boolean>(
    readInitialPostcardStampState
  );
  const [glowEnabled, setGlowEnabled] = useState(true);
  const [dustEnabled, setDustEnabled] = useState(true);
  const [nebulaEnabled, setNebulaEnabled] = useState(true);
  const [labelsEnabled, setLabelsEnabled] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitPosition, setSplitPosition] = useState(0.5);
  const [labOpen, setLabOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [aboutBackdrop, setAboutBackdrop] = useState<AboutBackdropPreset>('core');
  const [introActive, setIntroActive] = useState<boolean>(() =>
    shouldPlayOpeningIntro(window.location.search, decodeModeFromQuery(window.location.search))
  );
  const [introRunId, setIntroRunId] = useState(0);
  const [engineFirstFrameReady, setEngineFirstFrameReady] = useState(false);
  const [hudHidden, setHudHidden] = useState(initialQuery.get('hud') === '0');
  const [cinemaMode, setCinemaMode] = useState(false);
  const [hudIdle, setHudIdle] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const idleTimerRef = useRef<number | null>(null);
  const [showFirstVisitHint, setShowFirstVisitHint] = useState<boolean>(readInitialHintState);
  const [sandboxTool, setSandboxTool] = useState<SandboxToolId | null>(null);
  const rogueArmed = sandboxTool !== null;
  const [activeRail, setActiveRail] = useState<DirectorRailId | null>(null);
  const [aspectRatio, setAspectRatio] = useState<RecordAspectRatio>('native');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const isCoarsePointer = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches,
    []
  );

  const dismissFirstVisitHint = useCallback(() => {
    setShowFirstVisitHint((prev) => {
      if (prev) persistHintDismissed();
      return false;
    });
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const stopRecordingCleanly = useCallback(async () => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    const handle = recorderRef.current;
    recorderRef.current = null;
    setIsRecording(false);
    setRecordSeconds(0);
    setHudHidden(false);
    if (handle) {
      await handle.stop();
      showToast('Saved WebM recording');
    }
  }, [showToast]);

  const startRecordingCleanly = useCallback(
    (label: string) => {
      const canvas = engineRef.current?.getCanvasElement();
      if (!canvas) return;
      const filename = `vortexia-${label}-${Date.now()}.webm`;
      const handle = startCanvasRecording(canvas, filename, 60, 12_000_000);
      if (!handle) {
        showToast('WebM MediaRecorder is not supported in this browser');
        return;
      }
      recorderRef.current = handle;
      setIsRecording(true);
      setRecordSeconds(0);
      setHudHidden(true);
      setLabOpen(false);
      setMoreMenuOpen(false);
      recTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    },
    [showToast]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initialMode = decodeModeFromQuery(window.location.search);
    const playIntro = shouldPlayOpeningIntro(window.location.search, initialMode);
    const hasCustomQuery = window.location.search.length > 0;
    const [cx, cy, cz] = initialPreset.defaultCamera.position;
    const m = Math.max(0.3, Math.min(3.0, initialConfig.blackHoleMass));
    const startCamera = playIntro
      ? {
          // Frame Schwarzschild Black Hole & blazing accretion disk prominently right behind the "0" portal
          position: [5.8 * m, 1.9 * m, 8.8 * m] as [number, number, number],
          target: [0, 0, 0] as [number, number, number],
        }
      : !hasCustomQuery && initialMode === 'observatory'
        ? {
            position: [cx * 1.24 + 6, cy * 1.16 + 4, cz * 1.24 + 8] as [
              number,
              number,
              number,
            ],
            target: initialPreset.defaultCamera.target,
          }
        : initialPreset.defaultCamera;

    const engine = new VortexiaEngine(
      canvas,
      initialConfig,
      startCamera,
      {
        onFirstFrameReady: () => {
          setEngineFirstFrameReady(true);
        },
        onTelemetry: (nextTelemetry: SimTelemetry) => {
          latestTelemetryRef.current = nextTelemetry;
          setContextLost((prev) =>
            prev === nextTelemetry.contextLost ? prev : nextTelemetry.contextLost
          );
          telemetryListenersRef.current.forEach((listener) => listener());
        },
        onAudioTick: (nextTelemetry: SimTelemetry) => {
          spaceAudioRef.current?.update(nextTelemetry);
        },
        onLandmarks: (nextLandmarks: ProjectedLandmark[]) => {
          latestLandmarksRef.current = nextLandmarks;
          landmarkListenersRef.current.forEach((listener) => listener());
        },
        onMultiverseEvent: (ev: MultiverseAudioEvent) => {
          const audio = spaceAudioRef.current;
          if (!audio) return;
          if (ev.type === 'between-branes') {
            audio.playBetweenBranesSwoop(ev.entering);
          } else if (ev.type === 'collision-approach') {
            audio.playBraneCollisionApproach();
          } else if (ev.type === 'collision-impact') {
            audio.playBraneCollisionImpact();
          } else if (ev.type === 'timeline-fracture') {
            audio.playTimelineFracture();
          } else if (ev.type === 'phase-split') {
            audio.playPhaseSplitSweep();
          }
        },
        onSupernovaEvent: (ev: SupernovaAudioEvent) => {
          const audio = spaceAudioRef.current;
          if (!audio) return;
          if (ev.type === 'implosion') {
            audio.playSupernovaImplosion();
          } else if (ev.type === 'detonation') {
            audio.playSupernovaDetonation();
          }
        },
        onError: setWebglError,
        allowStartupAutoTier: !initialQuery.has('n'),
        onAutoTierChange: (tier: QualityTier, reason: string) => {
          setConfig((prev) => ({
            ...prev,
            starCount: QUALITY_PARTICLE_COUNTS[tier],
          }));
          if (reason) {
            showToast(reason);
          }
        },
        onDirectorFinished: () => {
          setActiveRail(null);
          if (recorderRef.current) {
            void stopRecordingCleanly();
          }
        },
        onRogueLaunched: () => {
          // Handled with tool-specific details in onSandboxEntitySpawned
        },
        onSandboxEntitySpawned: (tool: SandboxToolId, count: number) => {
          if (tool === 'galaxy') {
            if (count >= MAX_SANDBOX_CORES) {
              setSandboxTool(null);
            }
            showToast(`Dropped Spiral Galaxy #${count} (${count}/${MAX_SANDBOX_CORES} active)`);
          } else if (tool === 'rogue-star') {
            showToast(`Slung Hypergiant Rogue Star #${count}`);
          } else {
            showToast(`Slung Rogue Black Hole #${count}`);
          }
        },
      }
    );
    engineRef.current = engine;

    if (playIntro) {
      engine.setIntroLock(true);
    } else if (initialMode === 'merger') {
      engine.setSimulationMode('merger', 'mw-andromeda');
    } else if (initialMode === 'cosmos') {
      engine.setSimulationMode('cosmos', undefined, cosmosScenario);
    } else if (!hasCustomQuery) {
      // Gentle immediately-interruptible 1.8s quintic arrival glide on fresh load
      engine.flyTo(
        initialPreset.defaultCamera.position,
        initialPreset.defaultCamera.target,
        1800,
        true
      );
    }

    return () => {
      if (recTimerRef.current !== null) {
        window.clearInterval(recTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      spaceAudioRef.current?.dispose();
      engine.dispose();
      engineRef.current = null;
    };
    // Mount once; incremental updates flow through engineRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trigger canvas resize whenever recording aspect ratio changes
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      engineRef.current?.handleResize();
    });
    return () => cancelAnimationFrame(id);
  }, [aspectRatio]);

  const handleSwitchMode = useCallback(
    (nextMode: SimulationMode) => {
      if (nextMode !== 'observatory') {
        dismissFirstVisitHint();
      }
      if (nextMode === 'cosmos' && splitEnabled) {
        setSplitEnabled(false);
        engineRef.current?.setSpectralSplit(null);
      }
      setMode(nextMode);
      setSelectedLandmarkId(null);
      setSandboxTool(null);
      setActiveRail(null);
      engineRef.current?.stopDirectorRail();
      engineRef.current?.setSimulationMode(nextMode, mergerScenario, cosmosScenario);
      window.history.replaceState(
        null,
        '',
        encodeConfigToQuery(config, {
          omitStarCount: autoQuality,
          mode: nextMode,
          cosmosScenario,
        })
      );
    },
    [autoQuality, config, cosmosScenario, dismissFirstVisitHint, mergerScenario, splitEnabled]
  );

  const handleSelectCosmosScenario = useCallback(
    (scenario: CosmosScenarioId) => {
      dismissFirstVisitHint();
      setCosmosScenario(scenario);
      engineRef.current?.setCosmosScenario(scenario);
      window.history.replaceState(
        null,
        '',
        encodeConfigToQuery(config, {
          omitStarCount: autoQuality,
          mode: 'cosmos',
          cosmosScenario: scenario,
        })
      );
    },
    [autoQuality, config, dismissFirstVisitHint]
  );

  const handleUpdateCosmosSettings = useCallback(
    (partial: Partial<typeof cosmosSettings>) => {
      setCosmosSettings((prev) => {
        const next = { ...prev, ...partial };
        engineRef.current?.updateCosmosSettings({
          throatRadius: next.throatRadius,
          wormholeLensing: next.wormholeLensing,
          wormholeShowHalo: next.wormholeShowHalo,
          massRatio: next.bhMassRatio,
          bhSpeed: next.bhSpeed,
          bhDiskIntensity: next.bhDiskIntensity,
          voidLambda: next.voidLambda,
          voidDepth: next.voidDepth,
          tdeBhMass: next.tdeBhMass,
          tdeImpact: next.tdeImpact,
          tdeSpeed: next.tdeSpeed,
          supernovaEnergy: next.supernovaEnergy,
          supernovaPulsarHz: next.supernovaPulsarHz,
          supernovaFilaments: next.supernovaFilaments,
        });
        return next;
      });
    },
    []
  );

  const handleTraverseWormhole = useCallback(() => {
    engineRef.current?.traverseWormholePortal();
    spaceAudioRef.current?.playPortalSweep();
  }, []);

  const handleToggleSound = useCallback(async () => {
    const audio = spaceAudioRef.current;
    if (!audio) return;
    const nextEnabled = await audio.setEnabled(!soundEnabled);
    setSoundEnabled(nextEnabled);
    audio.setPaused(paused);
    if (nextEnabled) {
      audio.update(latestTelemetryRef.current);
      showToast('Audio on — LIGO chirp & cosmic synth');
    } else if (!audio.isSupported()) {
      showToast('Web Audio unavailable in this browser');
    } else {
      showToast('Audio muted');
    }
  }, [paused, showToast, soundEnabled]);

  const handleToggleWormholeSide = useCallback(() => {
    engineRef.current?.toggleWormholeUniverse();
  }, []);

  const handleRestartBhMerger = useCallback((jumpToPlunge = false) => {
    engineRef.current?.restartBinaryBhMerger(jumpToPlunge);
  }, []);

  const handleToggleVoidFlight = useCallback(() => {
    engineRef.current?.toggleCosmicVoidFlight();
  }, []);

  const handleRestartTde = useCallback((jumpToTear = false) => {
    engineRef.current?.restartTdeSimulation(jumpToTear);
  }, []);

  const handleTriggerSupernovaDetonation = useCallback(() => {
    dismissFirstVisitHint();
    engineRef.current?.triggerSupernovaDetonation();
  }, [dismissFirstVisitHint]);

  const handleJumpToSupernovaPulsar = useCallback(() => {
    dismissFirstVisitHint();
    engineRef.current?.jumpToSupernovaPulsar();
  }, [dismissFirstVisitHint]);

  const handleRestartSupernova = useCallback(() => {
    engineRef.current?.restartSupernova();
  }, []);

  const handleSelectScaleDiveTarget = useCallback(
    (target: ScaleDiveTargetId) => {
      dismissFirstVisitHint();
      engineRef.current?.setScaleDiveTarget(target);
    },
    [dismissFirstVisitHint]
  );

  const handleSetScaleDiveProgress = useCallback(
    (progress: number) => {
      dismissFirstVisitHint();
      engineRef.current?.setScaleDiveProgress(progress);
    },
    [dismissFirstVisitHint]
  );

  const handleToggleScaleDiveAutoPlay = useCallback(() => {
    dismissFirstVisitHint();
    engineRef.current?.toggleScaleDiveAutoPlay();
  }, [dismissFirstVisitHint]);

  const handleResetScaleDive = useCallback(() => {
    engineRef.current?.resetScaleDive();
  }, []);

  const handleBetweenBranes = useCallback(() => {
    dismissFirstVisitHint();
    engineRef.current?.toggleMultiverseBetweenBranes();
  }, [dismissFirstVisitHint]);

  const handleCollideMultiverse = useCallback(() => {
    dismissFirstVisitHint();
    engineRef.current?.triggerMultiverseCollision();
  }, [dismissFirstVisitHint]);

  const handleFractureMultiverse = useCallback(() => {
    dismissFirstVisitHint();
    engineRef.current?.triggerMultiverseFracture();
  }, [dismissFirstVisitHint]);

  const handleTogglePhaseSplit = useCallback(() => {
    dismissFirstVisitHint();
    engineRef.current?.toggleMultiversePhaseSplit();
  }, [dismissFirstVisitHint]);

  const handleResetMultiverse = useCallback(() => {
    engineRef.current?.resetMultiverse();
  }, []);

  const handleSetTimeScale = useCallback((nextScale: number) => {
    const clamped = Math.max(-2.0, Math.min(4.0, nextScale));
    const snapped = Math.abs(clamped) < 0.05 ? 0 : Number(clamped.toFixed(2));
    setTimeScale(snapped);
    const nextPaused = snapped === 0;
    setPaused(nextPaused);
    if (!nextPaused) {
      lastNonZeroTimeScaleRef.current = snapped;
    }
    engineRef.current?.setTimeScale(snapped);
    spaceAudioRef.current?.setPaused(nextPaused);
  }, []);

  const handleStepTimeScale = useCallback(
    (delta: -1 | 1) => {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < TIME_SCALE_STEPS.length; i++) {
        const d = Math.abs(TIME_SCALE_STEPS[i]! - timeScale);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const nextIdx = Math.max(0, Math.min(TIME_SCALE_STEPS.length - 1, bestIdx + delta));
      handleSetTimeScale(TIME_SCALE_STEPS[nextIdx]!);
    },
    [handleSetTimeScale, timeScale]
  );

  const handleScrubSandboxMyr = useCallback((targetMyr: number) => {
    engineRef.current?.scrubSandboxHistory(targetMyr);
  }, []);

  const handleSelectMergerScenario = useCallback(
    (scenario: MergerScenarioId) => {
      setMergerScenario(scenario);
      setSandboxTool(null);
      engineRef.current?.setSandboxTool(null);
      if (timeScale <= 0) {
        handleSetTimeScale(1.0);
      }
      engineRef.current?.initMergerSimulation(scenario);
    },
    [handleSetTimeScale, timeScale]
  );

  const handleSelectSandboxTool = useCallback((tool: SandboxToolId | null) => {
    setSandboxTool(tool);
    engineRef.current?.setSandboxTool(tool);
  }, []);

  const handleUpdateConfig = useCallback(
    (partial: Partial<GalaxyConfig>, rebuild: boolean) => {
      if (partial.blackHoleSpin !== undefined) {
        spinManuallyEditedRef.current = true;
      }
      setConfig((prev) => {
        const next = { ...prev, ...partial };
        engineRef.current?.updateConfig(next, rebuild);
        if (partial.blackHoleSpin !== undefined) {
          window.history.replaceState(
            null,
            '',
            encodeConfigToQuery(next, {
              omitStarCount: autoQuality,
              mode,
              cosmosScenario,
            })
          );
        }
        return next;
      });
    },
    [autoQuality, cosmosScenario, mode]
  );

  const handleSelectKerrSpin = useCallback(
    (spin: number) => {
      handleUpdateConfig({ blackHoleSpin: spin }, false);
    },
    [handleUpdateConfig]
  );

  const handleSetAutoQuality = useCallback(
    (enabled: boolean) => {
      setAutoQuality(enabled);
      setQualityMenuOpen(false);
      engineRef.current?.setAutoQualityEnabled(enabled);
      if (enabled) {
        showToast('Auto quality enabled');
      }
    },
    [showToast]
  );

  const handleSelectQualityTier = useCallback(
    (tier: QualityTier) => {
      setAutoQuality(false);
      setQualityMenuOpen(false);
      engineRef.current?.setAutoQualityEnabled(false);
      handleUpdateConfig({ starCount: QUALITY_PARTICLE_COUNTS[tier] }, true);
    },
    [handleUpdateConfig]
  );

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const preset = getPresetById(presetId);
      const keepSpectral = presetId !== config.presetId;
      const nextConfig: GalaxyConfig = {
        ...preset.config,
        starCount: config.starCount,
        infraredBlend: keepSpectral ? config.infraredBlend : 0.0,
      };
      spinManuallyEditedRef.current = false;
      setConfig(nextConfig);
      setSelectedLandmarkId(null);
      setActiveRail(null);
      engineRef.current?.stopDirectorRail();
      engineRef.current?.updateConfig(nextConfig, true);
      engineRef.current?.flyTo(
        preset.defaultCamera.position,
        preset.defaultCamera.target,
        1250
      );
      window.history.replaceState(
        null,
        '',
        encodeConfigToQuery(nextConfig, { omitStarCount: autoQuality })
      );
    },
    [autoQuality, config.infraredBlend, config.presetId, config.starCount]
  );

  const handleResetCamera = useCallback(() => {
    setActiveRail(null);
    engineRef.current?.stopDirectorRail();
    if (mode === 'merger') {
      engineRef.current?.flyTo([0, 56, 84], [0, 0, 0], 1100);
    } else if (mode === 'cosmos') {
      if (cosmosScenario === 'wormhole') {
        engineRef.current?.flyTo([0, 3.6, 15.5], [0, 0, 0], 950);
      } else if (cosmosScenario === 'bh-merger') {
        engineRef.current?.flyTo([2.6, 8.8, 21.5], [0, 0, 0], 950);
      } else if (cosmosScenario === 'cosmic-void') {
        engineRef.current?.flyTo([0, 14.0, 54.0], [0, 0, 0], 1100);
      } else if (cosmosScenario === 'supernova') {
        engineRef.current?.flyTo([2.2, 5.4, 24.5], [0, 0, 0], 950);
      } else if (cosmosScenario === 'scale-dive') {
        engineRef.current?.resetScaleDive();
      } else if (cosmosScenario === 'multiverse') {
        engineRef.current?.flyTo([4.0, 14.8, 56.5], [0, 0, 0], 1050);
      } else {
        engineRef.current?.flyTo([4.8, 11.2, 25.0], [0, 0, 0], 950);
      }
    } else {
      const preset = getPresetById(config.presetId);
      engineRef.current?.flyTo(
        preset.defaultCamera.position,
        preset.defaultCamera.target,
        1150
      );
    }
  }, [config.presetId, cosmosScenario, mode]);

  const handleSetInfraredBlend = useCallback(
    (nextBlend: number) => {
      const clamped = Math.max(0, Math.min(1, nextBlend));
      if (clamped >= 0.5) {
        dismissFirstVisitHint();
      }
      setSplitEnabled(false);
      engineRef.current?.setSpectralSplit(null);
      const nextConfig: GalaxyConfig = {
        ...config,
        infraredBlend: clamped,
      };
      setConfig(nextConfig);
      engineRef.current?.updateConfig(nextConfig, false);
      window.history.replaceState(
        null,
        '',
        encodeConfigToQuery(nextConfig, { omitStarCount: autoQuality })
      );
    },
    [autoQuality, config, dismissFirstVisitHint]
  );

  const handleToggleSplit = useCallback(() => {
    dismissFirstVisitHint();
    setSplitEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setSpectralSplit(next ? splitPosition : null);
      return next;
    });
  }, [dismissFirstVisitHint, splitPosition]);

  const handleSplitPointerMove = useCallback((clientX: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const nextPos = Math.max(0.08, Math.min(0.92, (clientX - rect.left) / rect.width));
    setSplitPosition(nextPos);
    engineRef.current?.setSpectralSplit(nextPos);
  }, []);

  const handleToggleLabels = useCallback(() => {
    setLabelsEnabled((prev) => {
      const next = !prev;
      if (!next) setSelectedLandmarkId(null);
      engineRef.current?.setLabelsEnabled(next);
      return next;
    });
  }, []);

  const handleSelectLandmark = useCallback(
    (landmark: ProjectedLandmark) => {
      dismissFirstVisitHint();
      setSelectedLandmarkId(landmark.id);
      engineRef.current?.flyToLandmark(landmark.id);
    },
    [dismissFirstVisitHint]
  );

  const handleToggleInfrared = useCallback(() => {
    handleSetInfraredBlend(config.infraredBlend >= 0.5 ? 0.0 : 1.0);
  }, [config.infraredBlend, handleSetInfraredBlend]);

  const handleTogglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      const nextScale = next ? 0 : lastNonZeroTimeScaleRef.current || 1.0;
      setTimeScale(nextScale);
      engineRef.current?.setPaused(next);
      spaceAudioRef.current?.setPaused(next);
      return next;
    });
  }, []);

  const handleToggleGlow = useCallback(() => {
    setGlowEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setLayerToggles({
        glowEnabled: next,
        dustEnabled,
        nebulaEnabled,
      });
      return next;
    });
  }, [dustEnabled, nebulaEnabled]);

  const handleToggleDust = useCallback(() => {
    setDustEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setLayerToggles({
        glowEnabled,
        dustEnabled: next,
        nebulaEnabled,
      });
      return next;
    });
  }, [glowEnabled, nebulaEnabled]);

  const handleToggleNebula = useCallback(() => {
    setNebulaEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setLayerToggles({
        glowEnabled,
        dustEnabled,
        nebulaEnabled: next,
      });
      return next;
    });
  }, [dustEnabled, glowEnabled]);

  const handleDiveToCore = useCallback(() => {
    dismissFirstVisitHint();
    setMode('observatory');
    setActiveRail(null);
    setSandboxTool(null);
    if (!spinManuallyEditedRef.current && config.blackHoleSpin < 0.92) {
      const nextConfig: GalaxyConfig = { ...config, blackHoleSpin: 0.92 };
      setConfig(nextConfig);
      engineRef.current?.updateConfig(nextConfig, false);
    }
    engineRef.current?.diveToCore();
  }, [config, dismissFirstVisitHint]);

  const handleStartRail = useCallback(
    (railId: DirectorRailId, record: boolean) => {
      dismissFirstVisitHint();
      if (railId === 'merger-timelapse') {
        setMode('merger');
      } else {
        setMode('observatory');
      }
      setSandboxTool(null);
      setActiveRail(railId);
      engineRef.current?.startDirectorRail(railId);
      if (record) {
        startRecordingCleanly(railId);
      }
    },
    [dismissFirstVisitHint, startRecordingCleanly]
  );

  const handleToggleRecording = useCallback(() => {
    if (isRecording) {
      void stopRecordingCleanly();
    } else {
      const recLabel =
        mode === 'cosmos'
          ? cosmosScenario
          : mode === 'merger'
            ? mergerScenario
            : config.presetId;
      startRecordingCleanly(recLabel);
    }
  }, [
    config.presetId,
    cosmosScenario,
    isRecording,
    mergerScenario,
    mode,
    startRecordingCleanly,
    stopRecordingCleanly,
  ]);

  const handleTogglePostcardStamp = useCallback(() => {
    setPostcardStampEnabled((prev) => {
      const next = !prev;
      persistPostcardStampState(next);
      return next;
    });
  }, []);

  const handleSnapshot = useCallback(async () => {
    const blob = await engineRef.current?.captureSnapshot({
      stampEnabled: postcardStampEnabled,
    });
    if (!blob) {
      showToast('Snapshot failed');
      return;
    }
    const snapLabel =
      mode === 'cosmos'
        ? cosmosScenario
        : mode === 'merger'
          ? mergerScenario
          : `${config.presetId}-${config.seed}`;
    downloadBlob(blob, `vortexia-${snapLabel}${paused ? '-frozen' : ''}.png`);
    showToast(
      postcardStampEnabled
        ? paused
          ? 'Saved Bullet-Time Museum Postcard PNG'
          : 'Saved Museum Postcard PNG'
        : 'Saved clean PNG frame'
    );
  }, [
    config.presetId,
    config.seed,
    cosmosScenario,
    mergerScenario,
    mode,
    paused,
    postcardStampEnabled,
    showToast,
  ]);

  const handleShare = useCallback(async () => {
    const query = encodeConfigToQuery(config, {
      omitStarCount: autoQuality,
      mode,
      cosmosScenario,
    });
    window.history.replaceState(null, '', query);
    const fullUrl = `${window.location.origin}${window.location.pathname}${query}`;
    const copied = await copyTextToClipboard(fullUrl);
    showToast(copied ? 'URL copied' : 'URL updated');
  }, [autoQuality, config, cosmosScenario, mode, showToast]);

  // Smart 4-second auto-hide for peripheral controls when Astrophysics Lab is closed
  useEffect(() => {
    const resetIdleTimer = () => {
      setHudIdle(false);
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      if (!labOpen && !shortcutsOpen && !moreMenuOpen && !qualityMenuOpen && !rogueArmed) {
        idleTimerRef.current = window.setTimeout(() => {
          setHudIdle(true);
        }, 4000);
      }
    };

    resetIdleTimer();
    window.addEventListener('pointermove', resetIdleTimer, { passive: true });
    window.addEventListener('pointerdown', resetIdleTimer, { passive: true });
    window.addEventListener('touchstart', resetIdleTimer, { passive: true });
    window.addEventListener('wheel', resetIdleTimer, { passive: true });
    window.addEventListener('keydown', resetIdleTimer);

    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      window.removeEventListener('pointermove', resetIdleTimer);
      window.removeEventListener('pointerdown', resetIdleTimer);
      window.removeEventListener('touchstart', resetIdleTimer);
      window.removeEventListener('wheel', resetIdleTimer);
      window.removeEventListener('keydown', resetIdleTimer);
    };
  }, [labOpen, moreMenuOpen, qualityMenuOpen, rogueArmed, shortcutsOpen]);

  const handleToggleAbout = useCallback(() => {
    setAboutOpen((prev) => {
      const next = !prev;
      if (next) {
        setMoreMenuOpen(false);
        setQualityMenuOpen(false);
        setLabOpen(false);
        setShortcutsOpen(false);
        setCinemaMode(false);
        if (rogueArmed) {
          setSandboxTool(null);
          engineRef.current?.setSandboxTool(null);
        }
        engineRef.current?.setAboutShowcase(true, aboutBackdrop);
      } else {
        engineRef.current?.setAboutShowcase(false);
      }
      return next;
    });
  }, [aboutBackdrop, rogueArmed]);

  const handleCloseAbout = useCallback(() => {
    setAboutOpen(false);
    engineRef.current?.setAboutShowcase(false);
  }, []);

  const handleSelectAboutBackdrop = useCallback((preset: AboutBackdropPreset) => {
    setAboutBackdrop(preset);
    engineRef.current?.setAboutShowcase(true, preset);
  }, []);

  const handleAboutParallax = useCallback((nx: number, ny: number) => {
    engineRef.current?.setAboutParallax(nx, ny);
  }, []);

  const handleIntroApertureOpen = useCallback(() => {
    engineRef.current?.setIntroCurtainCovered(false);
  }, []);

  const handleIntroPortalZoomStart = useCallback(() => {
    const preset = getPresetById(config.presetId);
    engineRef.current?.startIntroCameraReveal(
      preset.defaultCamera.position,
      preset.defaultCamera.target,
      2400
    );
    // Only triggers subtle sub-bass swell when user has already enabled audio (e.g., on Replay Intro)
    spaceAudioRef.current?.playIntroPortalSwell();
  }, [config.presetId]);

  const handleIntroSkip = useCallback(() => {
    const preset = getPresetById(config.presetId);
    engineRef.current?.startIntroCameraReveal(
      preset.defaultCamera.position,
      preset.defaultCamera.target,
      900
    );
  }, [config.presetId]);

  const handleIntroComplete = useCallback(() => {
    engineRef.current?.setIntroLock(false);
    setIntroActive(false);
  }, []);

  const handleReplayIntro = useCallback(() => {
    setAboutOpen(false);
    setMoreMenuOpen(false);
    setQualityMenuOpen(false);
    setLabOpen(false);
    setShortcutsOpen(false);
    setCinemaMode(false);
    setMode('observatory');
    setLabelsEnabled(false);
    engineRef.current?.setLabelsEnabled(false);
    engineRef.current?.prepareIntroCoreFraming();
    setEngineFirstFrameReady(true);
    setIntroRunId((n) => n + 1);
    setIntroActive(true);
  }, []);

  const handleToggleCinema = useCallback(() => {
    setMoreMenuOpen(false);
    setQualityMenuOpen(false);
    setLabOpen(false);
    setCinemaMode((prev) => !prev);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (introActive) return;

      if (e.key === 'a' || e.key === 'A') {
        handleToggleAbout();
        return;
      }
      if (e.key === 'Escape' && aboutOpen) {
        handleCloseAbout();
        return;
      }
      if (aboutOpen) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePause();
      } else if (e.key === '[') {
        handleStepTimeScale(-1);
      } else if (e.key === ']') {
        handleStepTimeScale(1);
      } else if (e.key === 'r' || e.key === 'R') {
        handleResetCamera();
      } else if (e.key === 'c' || e.key === 'C' || e.key === 'b' || e.key === 'B') {
        handleDiveToCore();
      } else if (e.key === 'g' || e.key === 'G') {
        handleToggleGlow();
      } else if (e.key === 'd' || e.key === 'D') {
        handleToggleDust();
      } else if (e.key === 'i' || e.key === 'I') {
        handleToggleInfrared();
      } else if (e.key === 'n' || e.key === 'N') {
        handleToggleLabels();
      } else if (e.key === 'h' || e.key === 'H') {
        setMoreMenuOpen(false);
        setHudHidden((prev) => !prev);
      } else if (e.key === 'f' || e.key === 'F') {
        setMoreMenuOpen(false);
        setQualityMenuOpen(false);
        setLabOpen(false);
        setCinemaMode((prev) => !prev);
      } else if (e.key === 'v' || e.key === 'V') {
        handleToggleRecording();
      } else if (e.key === 'p' || e.key === 'P') {
        void handleSnapshot();
      } else if (e.key === 'l' || e.key === 'L') {
        setCinemaMode(false);
        setLabOpen((prev) => !prev);
      } else if (e.key === '?') {
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setMoreMenuOpen(false);
        setQualityMenuOpen(false);
        setShortcutsOpen(false);
        setLabOpen(false);
        setSelectedLandmarkId(null);
        setHudHidden(false);
        setCinemaMode(false);
        if (rogueArmed) handleSelectSandboxTool(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    aboutOpen,
    handleCloseAbout,
    handleDiveToCore,
    handleResetCamera,
    handleSelectSandboxTool,
    handleSnapshot,
    handleStepTimeScale,
    handleToggleAbout,
    handleToggleDust,
    handleToggleGlow,
    handleToggleInfrared,
    handleToggleLabels,
    handleTogglePause,
    handleToggleRecording,
    introActive,
    rogueArmed,
  ]);

  useEffect(() => {
    if (!moreMenuOpen && !qualityMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        moreMenuOpen &&
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setMoreMenuOpen(false);
      }
      if (
        qualityMenuOpen &&
        qualityMenuRef.current &&
        !qualityMenuRef.current.contains(e.target as Node)
      ) {
        setQualityMenuOpen(false);
      }
    };
    const onResize = () => {
      if (moreMenuOpen && window.innerWidth > 680) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
    };
  }, [moreMenuOpen, qualityMenuOpen]);

  const secondaryToolbarActions = useMemo(
    () => [
      {
        id: 'core',
        label: 'Dive to Core',
        shortLabel: 'Core',
        title: 'Dive to Raymarched Black Hole Core (C)',
        shortcut: 'C',
        icon: <Orbit size={13} />,
        active: false,
        onClick: handleDiveToCore,
      },
      {
        id: 'labels',
        label: labelsEnabled ? 'Hide Star Labels' : 'Show Star Labels',
        shortLabel: 'Labels',
        title: 'Toggle Star & Region Labels (N)',
        shortcut: 'N',
        icon: <Tag size={13} />,
        active: labelsEnabled,
        onClick: handleToggleLabels,
      },
      {
        id: 'record',
        label: isRecording ? 'Stop Recording' : 'Record WebM',
        title: 'Record Clean WebM (V)',
        shortcut: 'V',
        icon: <Video size={13} />,
        active: isRecording,
        onClick: handleToggleRecording,
      },
      {
        id: 'snapshot',
        label: postcardStampEnabled ? 'Museum Postcard PNG' : 'PNG Snapshot',
        title: postcardStampEnabled ? 'Save Museum Postcard PNG (P)' : 'Save Clean PNG Snapshot (P)',
        shortcut: 'P',
        icon: <Camera size={13} />,
        active: false,
        onClick: () => void handleSnapshot(),
      },
      {
        id: 'reset',
        label: 'Reset View',
        title: 'Reset View (R)',
        shortcut: 'R',
        icon: <RotateCcw size={13} />,
        active: false,
        onClick: handleResetCamera,
      },
      {
        id: 'share',
        label: 'Copy Share URL',
        title: 'Copy Shareable URL',
        icon: <Share2 size={13} />,
        active: false,
        onClick: () => void handleShare(),
      },
      {
        id: 'cinema',
        label: cinemaMode ? 'Exit Cinema 2.39:1' : 'Cinema 2.39:1',
        shortLabel: 'Cinema',
        title: 'Toggle 2.39:1 Cinema Letterbox Mode (F)',
        shortcut: 'F',
        icon: <Film size={13} />,
        active: cinemaMode,
        onClick: handleToggleCinema,
      },
      {
        id: 'hide-hud',
        label: 'Hide HUD',
        title: 'Hide HUD (H)',
        shortcut: 'H',
        icon: <EyeOff size={13} />,
        active: false,
        onClick: () => setHudHidden(true),
      },
      {
        id: 'help',
        label: 'Controls & Help',
        title: 'Shortcuts (?)',
        shortcut: '?',
        icon: <HelpCircle size={13} />,
        active: false,
        onClick: () => setShortcutsOpen(true),
      },
    ],
    [
      handleDiveToCore,
      handleResetCamera,
      handleShare,
      handleSnapshot,
      handleToggleCinema,
      handleToggleLabels,
      handleToggleRecording,
      cinemaMode,
      isRecording,
      labelsEnabled,
      postcardStampEnabled,
    ]
  );

  const stageAspectClass =
    aspectRatio === '16:9'
      ? 'aspect-16-9'
      : aspectRatio === '9:16'
        ? 'aspect-9-16'
        : '';

  return (
    <div className="vortexia-shell">
      <div ref={stageRef} className={`vortexia-stage ${stageAspectClass}`}>
        <canvas ref={canvasRef} className="vortexia-canvas" />

        {splitEnabled && !hudHidden && !isRecording && (
          <div
            className="split-wipe-line"
            style={{ left: `${splitPosition * 100}%` }}
            aria-label="Optical and JWST split divider"
          >
            <span className="split-wipe-tag split-wipe-left">Optical</span>
            <span className="split-wipe-tag split-wipe-right">JWST IR</span>
            <button
              type="button"
              className="split-wipe-handle hud-interactive"
              aria-label="Drag to compare Optical and JWST view"
              title="Drag left or right to compare Optical vs JWST Mid-IR"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                handleSplitPointerMove(e.clientX);
              }}
              onPointerMove={(e) => {
                if (e.buttons === 0 && e.pointerType === 'mouse') return;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.stopPropagation();
                  handleSplitPointerMove(e.clientX);
                }
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
            >
              <Columns2 size={13} />
            </button>
          </div>
        )}
      </div>

      {(webglError || contextLost) && (
        <div className="error-banner">
          <div className="brand-wordmark">
            {contextLost ? 'WebGL Context Lost' : 'WebGL Unavailable'}
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, maxWidth: 380 }}>
            {contextLost
              ? 'GPU context was interrupted. Waiting for automatic driver recovery...'
              : webglError}
          </p>
        </div>
      )}

      {isRecording && (
        <div className="rec-indicator hud-interactive">
          <span className="rec-dot" />
          <span>REC {recordSeconds}s</span>
          <button
            type="button"
            className="hud-btn"
            onClick={() => void stopRecordingCleanly()}
          >
            <Square size={11} />
            <span>Stop (V)</span>
          </button>
        </div>
      )}

      <div
        className={`top-status-stack ${cinemaMode && !aboutOpen && !introActive ? 'cinema-active' : ''}`}
      >
        {paused && !hudHidden && !isRecording && !aboutOpen && !introActive && (
          <div
            className={`bullet-time-pill hud-interactive ${cinemaMode && hudIdle ? 'idle-dim' : ''}`}
            role="status"
            aria-live="polite"
          >
            <span className="bullet-time-dot" aria-hidden="true" />
            <span className="bullet-time-label">Bullet-Time · Orbit 360°</span>
            <span className="bullet-time-sep" aria-hidden="true" />
            <button
              type="button"
              className="bullet-time-action"
              onClick={() => void handleSnapshot()}
              title={
                postcardStampEnabled
                  ? 'Capture Frozen Museum Postcard (P)'
                  : 'Capture Frozen PNG Frame (P)'
              }
            >
              <Camera size={11} />
              <span>Postcard (P)</span>
            </button>
            <button
              type="button"
              className="bullet-time-action primary"
              onClick={handleTogglePause}
              title="Resume Simulation (Space)"
            >
              <Play size={10} />
              <span>Resume</span>
            </button>
          </div>
        )}

        {!paused && timeScale < 0 && !hudHidden && !isRecording && !aboutOpen && !introActive && (
          <div
            className={`reverse-time-pill hud-interactive ${cinemaMode && hudIdle ? 'idle-dim' : ''}`}
            role="status"
            aria-live="polite"
          >
            <span className="reverse-time-dot" aria-hidden="true" />
            <span>{`Rewinding ${timeScale.toFixed(1)}×`}</span>
            <button
              type="button"
              className="bullet-time-action"
              onClick={() => handleSetTimeScale(1.0)}
              title="Resume forward +1×"
            >
              <Play size={10} />
              <span>+1× Forward</span>
            </button>
          </div>
        )}

        {sandboxTool && (
          <div className="rogue-hint-banner hud-interactive">
            <span>
              {sandboxTool === 'galaxy'
                ? 'Drag on the galactic grid to sling a custom Spiral Galaxy (angle + velocity)'
                : sandboxTool === 'rogue-star'
                  ? 'Drag on the galactic grid to launch a Hypergiant Rogue Star'
                  : 'Drag on the galactic grid to launch a Rogue Black Hole'}
            </span>
            <button
              type="button"
              className="slingshot-done-btn"
              onClick={() => handleSelectSandboxTool(null)}
            >
              Done (Esc)
            </button>
          </div>
        )}

        {toast && !hudHidden && !isRecording && !cinemaMode && !aboutOpen && !introActive && (
          <div className="toast-banner">{toast}</div>
        )}
      </div>

      <div className={`cinema-letterbox-bar top ${cinemaMode && !aboutOpen && !introActive ? 'active' : ''}`} aria-hidden="true" />
      <div className={`cinema-letterbox-bar bottom ${cinemaMode && !aboutOpen && !introActive ? 'active' : ''}`} aria-hidden="true" />

      <div
        className={`hud-layer ${hudHidden || isRecording || aboutOpen || introActive ? 'hud-hidden' : ''} ${
          hudIdle && !labOpen && !shortcutsOpen && !moreMenuOpen && !qualityMenuOpen && !rogueArmed
            ? 'hud-auto-idle'
            : ''
        }`}
      >
        {labelsEnabled && mode === 'observatory' && !hudHidden && !isRecording && !cinemaMode && !labOpen && (
          <div className="hud-idle-fade">
            <LandmarkOverlay
              subscribe={subscribeLandmarks}
              getSnapshot={getLandmarksSnapshot}
              selectedId={selectedLandmarkId}
              onSelectLandmark={handleSelectLandmark}
              onClearSelected={() => setSelectedLandmarkId(null)}
            />
          </div>
        )}

        {mode === 'cosmos' && cosmosScenario === 'bh-merger' && !hudHidden && !isRecording && !cinemaMode && (
          <LigoStrainHud
            subscribe={subscribeTelemetry}
            getSnapshot={getTelemetrySnapshot}
            soundEnabled={soundEnabled}
          />
        )}

        {/* Minimal Corner Top Bar */}
        {!cinemaMode && (
        <div className="hud-topbar hud-idle-fade">
          <div className="minimal-bar hud-interactive">
            <span className="brand-wordmark">Vortexia</span>
            <button
              type="button"
              className={`brand-about-btn ${aboutOpen ? 'active' : ''}`}
              onClick={handleToggleAbout}
              title="About Developer (A)"
              aria-expanded={aboutOpen}
            >
              About
            </button>
            <span className="bar-divider" />
            <TelemetryReadout
              subscribe={subscribeTelemetry}
              getSnapshot={getTelemetrySnapshot}
            />
          </div>

          <div className="toolbar-bar hud-interactive">
            <div className="mode-switch" role="tablist" aria-label="Simulation Mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'observatory'}
                className={`mode-tab ${mode === 'observatory' ? 'active' : ''}`}
                onClick={() => handleSwitchMode('observatory')}
              >
                Observatory
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'merger'}
                className={`mode-tab ${mode === 'merger' ? 'active' : ''}`}
                onClick={() => handleSwitchMode('merger')}
              >
                Merger
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'cosmos'}
                className={`mode-tab ${mode === 'cosmos' ? 'active' : ''}`}
                onClick={() => handleSwitchMode('cosmos')}
              >
                Cosmos
              </button>
            </div>

            <button
              type="button"
              className={`hud-btn icon-only ${paused ? 'active' : ''}`}
              onClick={handleTogglePause}
              title={paused ? 'Resume Simulation (Space)' : 'Bullet-Time Freeze · Orbit 360° (Space)'}
              aria-label={paused ? 'Resume simulation' : 'Bullet-Time Freeze (orbit 360 degrees)'}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
            </button>

            <button
              type="button"
              className={`hud-btn toolbar-sound-btn ${soundEnabled ? 'active' : ''}`}
              onClick={() => void handleToggleSound()}
              title={soundEnabled ? 'Mute Cosmic Audio & LIGO Chirp' : 'Enable Cosmic Audio & LIGO Chirp'}
              aria-label={soundEnabled ? 'Mute audio' : 'Enable audio'}
            >
              {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
              <span className="hud-btn-label">Sound</span>
            </button>

            {secondaryToolbarActions.map((action) => (
              <button
                key={action.id}
                type="button"
                className={`hud-btn toolbar-secondary ${action.shortLabel ? '' : 'icon-only'} ${action.active ? 'active' : ''}`}
                onClick={action.onClick}
                title={action.title}
                aria-label={action.shortLabel ? undefined : action.label}
              >
                {action.icon}
                {action.shortLabel && (
                  <span className="hud-btn-label">{action.shortLabel}</span>
                )}
              </button>
            ))}

            <button
              type="button"
              className={`hud-btn toolbar-lab-btn ${labOpen ? 'active' : ''}`}
              onClick={() => {
                setMoreMenuOpen(false);
                setLabOpen((prev) => !prev);
              }}
              title="Astrophysics Lab (L)"
            >
              <SlidersHorizontal size={13} />
              <span className="hud-btn-label">Lab</span>
            </button>

            <div className="toolbar-more-wrap" ref={moreMenuRef}>
              <button
                type="button"
                className={`hud-btn icon-only ${moreMenuOpen ? 'active' : ''}`}
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                title="More Tools"
                aria-label="More tools"
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
              >
                <MoreHorizontal size={14} />
              </button>

              {moreMenuOpen && (
                <div
                  className="toolbar-menu"
                  role="menu"
                  aria-label="Secondary toolbar actions"
                >
                  {secondaryToolbarActions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      role="menuitem"
                      className={`toolbar-menu-item ${action.active ? 'active' : ''}`}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        action.onClick();
                      }}
                    >
                      <span className="toolbar-menu-item-main">
                        {action.icon}
                        <span>{action.label}</span>
                      </span>
                      {action.shortcut && (
                        <span className="kbd-key">{action.shortcut}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
        )}

        {/* Collapsible Lab Drawer (Closed by Default) */}
        {labOpen && !cinemaMode && (
          <AstrophysicsLab
            mode={mode}
            mergerScenario={mergerScenario}
            cosmosScenario={cosmosScenario}
            cosmosSettings={cosmosSettings}
            config={config}
            subscribeTelemetry={subscribeTelemetry}
            getTelemetrySnapshot={getTelemetrySnapshot}
            glowEnabled={glowEnabled}
            dustEnabled={dustEnabled}
            nebulaEnabled={nebulaEnabled}
            activeRail={activeRail}
            aspectRatio={aspectRatio}
            isRecording={isRecording}
            postcardStampEnabled={postcardStampEnabled}
            timeScale={timeScale}
            sandboxTool={sandboxTool}
            autoQuality={autoQuality}
            onUpdateConfig={handleUpdateConfig}
            onUpdateCosmosSettings={handleUpdateCosmosSettings}
            onSelectCosmosScenario={handleSelectCosmosScenario}
            onTraverseWormhole={handleTraverseWormhole}
            onToggleWormholeSide={handleToggleWormholeSide}
            onRestartBhMerger={handleRestartBhMerger}
            onToggleVoidFlight={handleToggleVoidFlight}
            onRestartTde={handleRestartTde}
            onTriggerSupernovaDetonation={handleTriggerSupernovaDetonation}
            onJumpToSupernovaPulsar={handleJumpToSupernovaPulsar}
            onRestartSupernova={handleRestartSupernova}
            onSelectScaleDiveTarget={handleSelectScaleDiveTarget}
            onSetScaleDiveProgress={handleSetScaleDiveProgress}
            onToggleScaleDiveAutoPlay={handleToggleScaleDiveAutoPlay}
            onResetScaleDive={handleResetScaleDive}
            onBetweenBranes={handleBetweenBranes}
            onCollideMultiverse={handleCollideMultiverse}
            onFractureMultiverse={handleFractureMultiverse}
            onTogglePhaseSplit={handleTogglePhaseSplit}
            onResetMultiverse={handleResetMultiverse}
            onSetAutoQuality={handleSetAutoQuality}
            onSelectQualityTier={handleSelectQualityTier}
            onToggleGlow={handleToggleGlow}
            onToggleDust={handleToggleDust}
            onToggleNebula={handleToggleNebula}
            onSelectMergerScenario={handleSelectMergerScenario}
            onSelectSandboxTool={handleSelectSandboxTool}
            onSetTimeScale={handleSetTimeScale}
            onStartRail={handleStartRail}
            onSetAspectRatio={setAspectRatio}
            onToggleRecording={handleToggleRecording}
            onTogglePostcardStamp={handleTogglePostcardStamp}
            onResetPreset={() =>
              mode === 'cosmos'
                ? handleSelectCosmosScenario(cosmosScenario)
                : mode === 'merger'
                  ? handleSelectMergerScenario(mergerScenario)
                  : handleSelectPreset(config.presetId)
            }
            onClose={() => setLabOpen(false)}
          />
        )}

        {/* Bottom HUD Stack: Context / Hint / Back-to-Galaxy + Preset Dock + Utility Pills */}
        {!hudHidden && !isRecording && !cinemaMode && (
        <div className="bottom-hud-stack hud-idle-fade">
          <ContextualBottomBar
            subscribe={subscribeTelemetry}
            getSnapshot={getTelemetrySnapshot}
            mode={mode}
            mergerScenario={mergerScenario}
            cosmosScenario={cosmosScenario}
            blackHoleSpin={config.blackHoleSpin}
            infraredBlend={config.infraredBlend}
            splitEnabled={splitEnabled}
            labOpen={labOpen}
            showFirstVisitHint={showFirstVisitHint}
            isCoarsePointer={isCoarsePointer}
            onBackToGalaxy={handleResetCamera}
            onSelectKerrSpin={handleSelectKerrSpin}
            onTryCore={handleDiveToCore}
            onTryJwst={() => handleSetInfraredBlend(1.0)}
            onTryMerger={() => handleSwitchMode('merger')}
            onTryCosmos={() => handleSwitchMode('cosmos')}
            onDismissHint={dismissFirstVisitHint}
          />

          {mode === 'merger' && (
            <TimeScrubberBar
              subscribe={subscribeTelemetry}
              getSnapshot={getTelemetrySnapshot}
              timeScale={timeScale}
              onSetTimeScale={handleSetTimeScale}
              onScrubMyr={handleScrubSandboxMyr}
            />
          )}

          {mode === 'cosmos' && cosmosScenario === 'scale-dive' && (
            <ScaleRulerHud
              subscribe={subscribeTelemetry}
              getSnapshot={getTelemetrySnapshot}
              onSetProgress={handleSetScaleDiveProgress}
              onSelectTarget={handleSelectScaleDiveTarget}
              onToggleAutoDive={handleToggleScaleDiveAutoPlay}
              onResetDive={handleResetScaleDive}
            />
          )}

          <div className="bottom-dock-wrap hud-interactive">
            {mode === 'observatory' ? (
              <nav className="bottom-dock" aria-label="Galaxy Presets">
                {GALAXY_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`dock-btn ${config.presetId === preset.id ? 'active' : ''}`}
                    onClick={() => handleSelectPreset(preset.id)}
                  >
                    {preset.name}
                  </button>
                ))}
              </nav>
            ) : mode === 'merger' ? (
              <div className="bottom-dock" role="toolbar" aria-label="Play-God Merger Sandbox Controls">
                <button
                  type="button"
                  className={`dock-btn ${mergerScenario === 'mw-andromeda' ? 'active' : ''}`}
                  onClick={() => handleSelectMergerScenario('mw-andromeda')}
                >
                  MW × M31
                </button>
                <button
                  type="button"
                  className={`dock-btn ${mergerScenario === 'm51-flyby' ? 'active' : ''}`}
                  onClick={() => handleSelectMergerScenario('m51-flyby')}
                >
                  M51 Flyby
                </button>
                <button
                  type="button"
                  className={`dock-btn ${mergerScenario === 'solo-sandbox' ? 'active' : ''}`}
                  onClick={() => handleSelectMergerScenario('solo-sandbox')}
                >
                  Solo Canvas
                </button>
                <button
                  type="button"
                  className={`dock-btn tool-bh ${sandboxTool === 'black-hole' ? 'active' : ''}`}
                  onClick={() =>
                    handleSelectSandboxTool(sandboxTool === 'black-hole' ? null : 'black-hole')
                  }
                >
                  <Crosshair size={12} />
                  <span>{sandboxTool === 'black-hole' ? 'Sling BH…' : 'Black Hole'}</span>
                </button>
                <button
                  type="button"
                  className={`dock-btn tool-star ${sandboxTool === 'rogue-star' ? 'active' : ''}`}
                  onClick={() =>
                    handleSelectSandboxTool(sandboxTool === 'rogue-star' ? null : 'rogue-star')
                  }
                >
                  <Sparkles size={12} />
                  <span>{sandboxTool === 'rogue-star' ? 'Sling Star…' : 'Rogue Star'}</span>
                </button>
                <button
                  type="button"
                  className={`dock-btn tool-galaxy ${sandboxTool === 'galaxy' ? 'active' : ''}`}
                  onClick={() =>
                    handleSelectSandboxTool(sandboxTool === 'galaxy' ? null : 'galaxy')
                  }
                >
                  <Orbit size={12} />
                  <span>{sandboxTool === 'galaxy' ? 'Drop Galaxy…' : '+Galaxy'}</span>
                </button>
                <button
                  type="button"
                  className="dock-btn"
                  onClick={() => handleSelectMergerScenario(mergerScenario)}
                >
                  Restart
                </button>
              </div>
            ) : (
              <div className="bottom-dock" role="toolbar" aria-label="Cosmos Phenomena Controls">
                <button
                  type="button"
                  className={`dock-btn ${cosmosScenario === 'wormhole' ? 'active' : ''}`}
                  onClick={() => handleSelectCosmosScenario('wormhole')}
                >
                  Wormhole
                </button>
                <button
                  type="button"
                  className={`dock-btn ${cosmosScenario === 'bh-merger' ? 'active' : ''}`}
                  onClick={() => handleSelectCosmosScenario('bh-merger')}
                >
                  Binary BH
                </button>
                <button
                  type="button"
                  className={`dock-btn ${cosmosScenario === 'cosmic-void' ? 'active' : ''}`}
                  onClick={() => handleSelectCosmosScenario('cosmic-void')}
                >
                  Cosmic Void
                </button>
                <button
                  type="button"
                  className={`dock-btn ${cosmosScenario === 'tde' ? 'active' : ''}`}
                  onClick={() => handleSelectCosmosScenario('tde')}
                >
                  Spaghettification
                </button>
                <button
                  type="button"
                  className={`dock-btn ${cosmosScenario === 'supernova' ? 'active' : ''}`}
                  onClick={() => handleSelectCosmosScenario('supernova')}
                >
                  Supernova
                </button>
                <button
                  type="button"
                  className={`dock-btn ${cosmosScenario === 'scale-dive' ? 'active' : ''}`}
                  onClick={() => handleSelectCosmosScenario('scale-dive')}
                >
                  Cosmic Dive
                </button>
                <button
                  type="button"
                  className={`dock-btn ${cosmosScenario === 'multiverse' ? 'active' : ''}`}
                  onClick={() => handleSelectCosmosScenario('multiverse')}
                >
                  Multiverse
                </button>
                {cosmosScenario === 'wormhole' ? (
                  <>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleTraverseWormhole}
                    >
                      Traverse Portal
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleToggleWormholeSide}
                    >
                      Switch Sky
                    </button>
                  </>
                ) : cosmosScenario === 'bh-merger' ? (
                  <>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={() => handleRestartBhMerger(true)}
                    >
                      Jump to Merger
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={() => handleRestartBhMerger(false)}
                    >
                      Restart Inspiral
                    </button>
                  </>
                ) : cosmosScenario === 'cosmic-void' ? (
                  <>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleToggleVoidFlight}
                    >
                      Dive / Exit Void
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleResetCamera}
                    >
                      Reset Web
                    </button>
                  </>
                ) : cosmosScenario === 'tde' ? (
                  <>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={() => handleRestartTde(true)}
                    >
                      Jump to Tear
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={() => handleRestartTde(false)}
                    >
                      Restart Plunge
                    </button>
                  </>
                ) : cosmosScenario === 'supernova' ? (
                  <>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleTriggerSupernovaDetonation}
                    >
                      Detonate Core
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleJumpToSupernovaPulsar}
                    >
                      Skip to Pulsar
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleRestartSupernova}
                    >
                      Replay Act 1
                    </button>
                  </>
                ) : cosmosScenario === 'scale-dive' ? (
                  <>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleToggleScaleDiveAutoPlay}
                    >
                      Auto-Dive
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleResetScaleDive}
                    >
                      100 Mpc
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleBetweenBranes}
                    >
                      Between Branes
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleCollideMultiverse}
                    >
                      Collide Branes
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleFractureMultiverse}
                    >
                      Timeline Fracture
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleTogglePhaseSplit}
                    >
                      Phase Split
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleResetMultiverse}
                    >
                      Reset
                    </button>
                  </>
                )}
              </div>
            )}

            {mode !== 'cosmos' && (
              <div className="bottom-utility-pills">
              <div
                className="spectral-pill"
                role="group"
                aria-label="Spectral Filter (I)"
              >
                <button
                  type="button"
                  className={`spectral-btn ${!splitEnabled && config.infraredBlend < 0.5 ? 'active' : ''}`}
                  onClick={() => handleSetInfraredBlend(0.0)}
                  title="Hubble Optical View (I)"
                >
                  Optical
                </button>
                <button
                  type="button"
                  className={`spectral-btn ${splitEnabled ? 'active' : ''}`}
                  onClick={handleToggleSplit}
                  title="Live Optical ↔ JWST Split-Screen Wipe"
                >
                  Split
                </button>
                <button
                  type="button"
                  className={`spectral-btn ${!splitEnabled && config.infraredBlend >= 0.5 ? 'active' : ''}`}
                  onClick={() => handleSetInfraredBlend(1.0)}
                  title="JWST Infrared PAH View (I)"
                >
                  JWST
                </button>
              </div>

              <div className="quality-pill-wrap" ref={qualityMenuRef}>
                <button
                  type="button"
                  className={`quality-pill-btn ${qualityMenuOpen ? 'active' : ''}`}
                  onClick={() => setQualityMenuOpen((prev) => !prev)}
                  title="Star particle quality tier"
                  aria-haspopup="menu"
                  aria-expanded={qualityMenuOpen}
                >
                  <Sparkles size={11} />
                  <span>
                    {autoQuality
                      ? `Auto · ${formatParticleCount(QUALITY_PARTICLE_COUNTS[tierFromStarCount(config.starCount)])}`
                      : formatParticleCount(
                          QUALITY_PARTICLE_COUNTS[tierFromStarCount(config.starCount)]
                        )}
                  </span>
                  <ChevronDown size={11} />
                </button>

                {qualityMenuOpen && (
                  <div
                    className="quality-popover"
                    role="menu"
                    aria-label="Particle quality selector"
                  >
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={autoQuality}
                      className={`quality-menu-item ${autoQuality ? 'active' : ''}`}
                      onClick={() => handleSetAutoQuality(true)}
                    >
                      <span>Auto</span>
                      <span className="quality-menu-meta">FPS adaptive</span>
                    </button>
                    <div className="quality-menu-sep" />
                    {QUALITY_TIERS.map((tier) => {
                      const countLabel = `${Math.round(QUALITY_PARTICLE_COUNTS[tier] / 1000)}K`;
                      const isSelected =
                        !autoQuality && tierFromStarCount(config.starCount) === tier;
                      return (
                        <button
                          key={tier}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          className={`quality-menu-item ${isSelected ? 'active' : ''}`}
                          onClick={() => handleSelectQualityTier(tier)}
                        >
                          <span>{countLabel} stars</span>
                          <span className="quality-menu-meta">
                            {QUALITY_TIER_NOTES[tier]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            )}
          </div>
        </div>
        )}
      </div>

      {cinemaMode && !hudHidden && !isRecording && (
        <button
          type="button"
          className={`hud-btn cinema-exit-btn hud-interactive ${hudIdle ? 'idle-dim' : ''}`}
          onClick={handleToggleCinema}
          title="Exit 2.39:1 Cinema Mode (F)"
        >
          <Film size={13} />
          <span>2.39:1 Cinema (F)</span>
        </button>
      )}

      {hudHidden && !isRecording && (
        <button
          type="button"
          className="hud-btn photo-restore-btn hud-interactive"
          onClick={() => setHudHidden(false)}
          title="Show HUD (H)"
        >
          <Eye size={13} />
          <span>HUD (H)</span>
        </button>
      )}

      {aboutOpen && (
        <AboutOverlay
          backdrop={aboutBackdrop}
          onSelectBackdrop={handleSelectAboutBackdrop}
          onClose={handleCloseAbout}
          onReplayIntro={handleReplayIntro}
          onParallaxMove={handleAboutParallax}
        />
      )}

      {introActive && (
        <IntroSequence
          key={introRunId}
          engineReady={engineFirstFrameReady}
          onApertureOpen={handleIntroApertureOpen}
          onPortalZoomStart={handleIntroPortalZoomStart}
          onSkip={handleIntroSkip}
          onComplete={handleIntroComplete}
        />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}

export default App;
