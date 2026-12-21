import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Compass,
  Eye,
  EyeOff,
  HelpCircle,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { AstrophysicsLab } from './components/AstrophysicsLab';
import { LandmarkDock } from './components/LandmarkDock';
import { ShortcutsModal } from './components/ShortcutsModal';
import { VortexiaEngine } from './engine/VortexiaEngine';
import { GALAXY_PRESETS, getPresetById } from './physics/presets';
import type {
  CameraMode,
  GalaxyConfig,
  SimTelemetry,
  StarLandmark,
} from './types/galaxy';
import { copyTextToClipboard, downloadBlob } from './utils/snapshot';
import { decodeConfigFromQuery, encodeConfigToQuery } from './utils/urlState';

const PRESET_SWATCHES: Record<string, string> = {
  'vortexia-grand': '#63d2ff',
  'milky-way': '#ffba6b',
  'whirlpool-m51': '#ff5ca8',
  'sombrero-m104': '#ffd384',
  'hoags-ring': '#7c9eff',
  'quasar-agn': '#c27dff',
};

const INITIAL_TELEMETRY: SimTelemetry = {
  fps: 60,
  simTimeMyr: 0,
  totalParticles: 0,
  cameraDistanceKly: 83.2,
  isCoreCloseUp: false,
  coreRadiusWorld: 0.64,
};

export function App(): React.ReactElement {
  const initialConfig = useMemo(
    () => decodeConfigFromQuery(window.location.search),
    []
  );
  const initialPreset = useMemo(
    () => getPresetById(initialConfig.presetId),
    [initialConfig.presetId]
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VortexiaEngine | null>(null);

  const [config, setConfig] = useState<GalaxyConfig>(initialConfig);
  const [telemetry, setTelemetry] = useState<SimTelemetry>(INITIAL_TELEMETRY);
  const [landmarks, setLandmarks] = useState<StarLandmark[]>([]);
  const [selectedLandmark, setSelectedLandmark] = useState<StarLandmark | null>(null);
  const [paused, setPaused] = useState(false);
  const [glowEnabled, setGlowEnabled] = useState(true);
  const [dustEnabled, setDustEnabled] = useState(true);
  const [nebulaEnabled, setNebulaEnabled] = useState(true);
  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
  const [labOpen, setLabOpen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new VortexiaEngine(
      canvas,
      initialConfig,
      initialPreset.defaultCamera,
      {
        onTelemetry: setTelemetry,
        onLandmarksReady: setLandmarks,
        onError: setWebglError,
      }
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Run once on mount; incremental updates go through engineRef methods.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpdateConfig = useCallback(
    (partial: Partial<GalaxyConfig>, rebuild: boolean) => {
      setConfig((prev) => {
        const next = { ...prev, ...partial };
        engineRef.current?.updateConfig(next, rebuild);
        return next;
      });
    },
    []
  );

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const preset = getPresetById(presetId);
      const nextConfig: GalaxyConfig = {
        ...preset.config,
        starCount: config.starCount,
      };
      setConfig(nextConfig);
      setSelectedLandmark(null);
      setCameraMode('orbit');
      engineRef.current?.updateConfig(nextConfig, true);
      engineRef.current?.setCameraMode('orbit');
      engineRef.current?.flyTo(
        preset.defaultCamera.position,
        preset.defaultCamera.target,
        1300
      );
      window.history.replaceState(null, '', encodeConfigToQuery(nextConfig));
    },
    [config.starCount]
  );

  const handleResetCamera = useCallback(() => {
    const preset = getPresetById(config.presetId);
    setSelectedLandmark(null);
    setCameraMode('orbit');
    engineRef.current?.selectLandmark(null);
    engineRef.current?.setCameraMode('orbit');
    engineRef.current?.flyTo(
      preset.defaultCamera.position,
      preset.defaultCamera.target,
      1150
    );
  }, [config.presetId]);

  const handleTogglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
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
    setCameraMode('core');
    const smbh = landmarks.find((l) => l.id === 'smbh-core') ?? null;
    setSelectedLandmark(smbh);
    engineRef.current?.setCameraMode('core');
  }, [landmarks]);

  const handleToggleTour = useCallback(() => {
    setCameraMode((prev) => {
      const next: CameraMode = prev === 'tour' ? 'orbit' : 'tour';
      engineRef.current?.setCameraMode(next);
      return next;
    });
  }, []);

  const handleSelectLandmark = useCallback((landmark: StarLandmark | null) => {
    setSelectedLandmark(landmark);
    if (landmark?.id === 'smbh-core') {
      setCameraMode('core');
    } else {
      setCameraMode('orbit');
    }
    engineRef.current?.selectLandmark(landmark);
  }, []);

  const handleSnapshot = useCallback(async () => {
    const blob = await engineRef.current?.captureSnapshot();
    if (!blob) {
      showToast('Snapshot failed — WebGL frame unavailable');
      return;
    }
    downloadBlob(blob, `vortexia-${config.presetId}-${config.seed}.png`);
    showToast('Captured full-resolution PNG snapshot');
  }, [config.presetId, config.seed, showToast]);

  const handleShare = useCallback(async () => {
    const query = encodeConfigToQuery(config);
    window.history.replaceState(null, '', query);
    const fullUrl = `${window.location.origin}${window.location.pathname}${query}`;
    const copied = await copyTextToClipboard(fullUrl);
    showToast(
      copied
        ? 'Shareable galaxy URL copied to clipboard'
        : 'Updated URL bar with shareable cosmic seed'
    );
  }, [config, showToast]);

  // Global keyboard shortcuts (preserving SPACE, R, G, D from legacy/spiral_3d.py)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePause();
      } else if (e.key === 'r' || e.key === 'R') {
        handleResetCamera();
      } else if (e.key === 'c' || e.key === 'C') {
        handleDiveToCore();
      } else if (e.key === 'g' || e.key === 'G') {
        handleToggleGlow();
      } else if (e.key === 'd' || e.key === 'D') {
        handleToggleDust();
      } else if (e.key === 'h' || e.key === 'H') {
        setHudHidden((prev) => !prev);
      } else if (e.key === 'p' || e.key === 'P') {
        void handleSnapshot();
      } else if (e.key === 'l' || e.key === 'L') {
        setLabOpen((prev) => !prev);
      } else if (e.key === '?') {
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShortcutsOpen(false);
        setLabOpen(false);
        setHudHidden(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleDiveToCore,
    handleResetCamera,
    handleSnapshot,
    handleToggleDust,
    handleToggleGlow,
    handleTogglePause,
  ]);

  const activePreset = getPresetById(config.presetId);

  return (
    <div className="vortexia-shell">
      <canvas ref={canvasRef} className="vortexia-canvas" />

      {webglError && (
        <div className="error-banner">
          <div className="brand-title">WebGL Initialization Error</div>
          <p style={{ color: 'var(--text-secondary)', maxWidth: 420 }}>{webglError}</p>
        </div>
      )}

      {toast && <div className="toast-banner">{toast}</div>}

      <div className={`hud-layer ${hudHidden ? 'hud-hidden' : ''}`}>
        {/* Top Bar */}
        <div className="hud-topbar">
          <div className="brand-card glass-panel hud-interactive">
            <div className="brand-header">
              <img src="./favicon.svg" alt="" className="brand-emblem" />
              <span className="brand-title">Vortexia</span>
              <span className="brand-badge">{activePreset.badge}</span>
            </div>
            <div className="telemetry-strip">
              <span className="telemetry-item">
                <span className={`telemetry-dot ${paused ? 'paused' : ''}`} />
                <span className="telemetry-value">{telemetry.fps}</span> FPS
              </span>
              <span className="telemetry-item">
                <span className="telemetry-value">
                  {telemetry.totalParticles.toLocaleString()}
                </span>{' '}
                particles
              </span>
              <span className="telemetry-item">
                <span className="telemetry-value">+{telemetry.simTimeMyr}</span> Myr
              </span>
              <span className="telemetry-item">
                <span className="telemetry-value">{telemetry.cameraDistanceKly}</span> kly
              </span>
            </div>
            {telemetry.isCoreCloseUp && (
              <div className="core-alert-pill">
                <Sparkles size={11} />
                <span>SMBH Horizon Proximity · Doppler Beaming Active</span>
              </div>
            )}
          </div>

          <div className="toolbar-group glass-panel hud-interactive">
            <button
              type="button"
              className={`hud-btn ${paused ? 'active' : ''}`}
              onClick={handleTogglePause}
              title="Play / Pause (Space)"
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
              <span className="hud-btn-label">{paused ? 'Resume' : 'Pause'}</span>
            </button>

            <button
              type="button"
              className={`hud-btn core-btn ${cameraMode === 'core' ? 'active' : ''}`}
              onClick={handleDiveToCore}
              title="Dive to Supermassive Black Hole Core (C)"
            >
              <Orbit size={15} />
              <span className="hud-btn-label">Dive to Core</span>
            </button>

            <button
              type="button"
              className={`hud-btn ${cameraMode === 'tour' ? 'active' : ''}`}
              onClick={handleToggleTour}
              title="Cinematic Autopilot Tour"
            >
              <Compass size={15} />
              <span className="hud-btn-label">Tour</span>
            </button>

            <button
              type="button"
              className="hud-btn icon-only"
              onClick={handleResetCamera}
              title="Reset Framing (R)"
            >
              <RotateCcw size={15} />
            </button>

            <button
              type="button"
              className="hud-btn icon-only"
              onClick={() => void handleSnapshot()}
              title="Capture PNG Snapshot (P)"
            >
              <Camera size={15} />
            </button>

            <button
              type="button"
              className="hud-btn icon-only"
              onClick={() => void handleShare()}
              title="Copy Shareable Galaxy Link"
            >
              <Share2 size={15} />
            </button>

            <button
              type="button"
              className="hud-btn icon-only"
              onClick={() => setHudHidden(true)}
              title="Clean Photo Mode — Hide HUD (H)"
            >
              <EyeOff size={15} />
            </button>

            <button
              type="button"
              className="hud-btn icon-only"
              onClick={() => setShortcutsOpen(true)}
              title="Keyboard Shortcuts (?)"
            >
              <HelpCircle size={15} />
            </button>

            <button
              type="button"
              className={`hud-btn ${labOpen ? 'active' : ''}`}
              onClick={() => setLabOpen((prev) => !prev)}
              title="Open Astrophysics Lab (L)"
            >
              <SlidersHorizontal size={15} />
              <span className="hud-btn-label">Lab</span>
            </button>
          </div>
        </div>

        {/* Notable Landmarks & Spectral Telemetry */}
        <LandmarkDock
          landmarks={landmarks}
          selectedLandmark={selectedLandmark}
          onSelectLandmark={handleSelectLandmark}
        />

        {/* Astrophysics Lab Drawer */}
        {labOpen && (
          <AstrophysicsLab
            config={config}
            glowEnabled={glowEnabled}
            dustEnabled={dustEnabled}
            nebulaEnabled={nebulaEnabled}
            onUpdateConfig={handleUpdateConfig}
            onToggleGlow={handleToggleGlow}
            onToggleDust={handleToggleDust}
            onToggleNebula={handleToggleNebula}
            onResetPreset={() => handleSelectPreset(config.presetId)}
            onClose={() => setLabOpen(false)}
          />
        )}

        {/* Bottom Preset Selector */}
        <div className="preset-dock-wrap hud-interactive">
          <nav className="preset-dock glass-panel" aria-label="Galaxy Morphology Presets">
            {GALAXY_PRESETS.map((preset) => {
              const isActive = config.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-pill ${isActive ? 'active' : ''}`}
                  onClick={() => handleSelectPreset(preset.id)}
                  title={preset.subtitle}
                >
                  <span
                    className="preset-swatch"
                    style={{
                      background: PRESET_SWATCHES[preset.id] ?? '#63d2ff',
                      boxShadow: isActive
                        ? `0 0 10px ${PRESET_SWATCHES[preset.id] ?? '#63d2ff'}`
                        : 'none',
                    }}
                  />
                  <span>{preset.name}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {hudHidden && (
        <button
          type="button"
          className="hud-btn glass-panel photo-restore-btn hud-interactive"
          onClick={() => setHudHidden(false)}
          title="Restore HUD (H)"
        >
          <Eye size={15} />
          <span>Show HUD (H)</span>
        </button>
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}

export default App;
