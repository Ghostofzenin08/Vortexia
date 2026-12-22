import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Camera,
  Crosshair,
  Eye,
  EyeOff,
  HelpCircle,
  MoreHorizontal,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Square,
  Video,
} from 'lucide-react';
import { AstrophysicsLab } from './components/AstrophysicsLab';
import { ShortcutsModal } from './components/ShortcutsModal';
import { VortexiaEngine } from './engine/VortexiaEngine';
import type { MergerScenarioId } from './physics/nbodySolver';
import { GALAXY_PRESETS, getPresetById, QUALITY_PARTICLE_COUNTS } from './physics/presets';
import type {
  DirectorRailId,
  GalaxyConfig,
  QualityTier,
  RecordAspectRatio,
  SimTelemetry,
  SimulationMode,
} from './types/galaxy';
import { copyTextToClipboard, downloadBlob } from './utils/snapshot';
import { decodeConfigFromQuery, encodeConfigToQuery } from './utils/urlState';
import {
  startCanvasRecording,
  type ActiveRecorderHandle,
} from './utils/videoRecorder';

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
  solarCircleVelocityKms: 218,
  mode: 'observatory',
  activeTier: 'ultra',
  rogueCount: 0,
  contextLost: false,
};

function formatParticleCount(n: number): string {
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

interface TelemetryReadoutProps {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SimTelemetry;
}

const TelemetryReadout: React.FC<TelemetryReadoutProps> = React.memo(
  ({ subscribe, getSnapshot }) => {
    const telemetry = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VortexiaEngine | null>(null);
  const recorderRef = useRef<ActiveRecorderHandle | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<SimulationMode>(
    initialQuery.get('mode') === 'merger' ? 'merger' : 'observatory'
  );
  const [mergerScenario, setMergerScenario] = useState<MergerScenarioId>('mw-andromeda');
  const [config, setConfig] = useState<GalaxyConfig>(initialConfig);
  const latestTelemetryRef = useRef<SimTelemetry>(INITIAL_TELEMETRY);
  const telemetryListenersRef = useRef<Set<() => void>>(new Set());
  const [contextLost, setContextLost] = useState(false);

  const subscribeTelemetry = useCallback((listener: () => void) => {
    telemetryListenersRef.current.add(listener);
    return () => {
      telemetryListenersRef.current.delete(listener);
    };
  }, []);

  const getTelemetrySnapshot = useCallback(() => latestTelemetryRef.current, []);
  const [paused, setPaused] = useState(false);
  const [glowEnabled, setGlowEnabled] = useState(true);
  const [dustEnabled, setDustEnabled] = useState(true);
  const [nebulaEnabled, setNebulaEnabled] = useState(true);
  const [labOpen, setLabOpen] = useState(false);
  const [hudHidden, setHudHidden] = useState(initialQuery.get('hud') === '0');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [rogueArmed, setRogueArmed] = useState(false);
  const [activeRail, setActiveRail] = useState<DirectorRailId | null>(null);
  const [aspectRatio, setAspectRatio] = useState<RecordAspectRatio>('native');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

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

    const hasCustomQuery = window.location.search.length > 0;
    const [cx, cy, cz] = initialPreset.defaultCamera.position;
    const startCamera =
      !hasCustomQuery && initialQuery.get('mode') !== 'merger'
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
        onTelemetry: (nextTelemetry: SimTelemetry) => {
          latestTelemetryRef.current = nextTelemetry;
          setContextLost((prev) =>
            prev === nextTelemetry.contextLost ? prev : nextTelemetry.contextLost
          );
          telemetryListenersRef.current.forEach((listener) => listener());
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
        onRogueLaunched: (count: number) => {
          setRogueArmed(false);
          showToast(`Rogue Plummer black hole #${count} injected`);
        },
      }
    );
    engineRef.current = engine;

    if (initialQuery.get('mode') === 'merger') {
      engine.setSimulationMode('merger', 'mw-andromeda');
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
      setMode(nextMode);
      setRogueArmed(false);
      setActiveRail(null);
      engineRef.current?.stopDirectorRail();
      engineRef.current?.setSimulationMode(nextMode, mergerScenario);
    },
    [mergerScenario]
  );

  const handleSelectMergerScenario = useCallback((scenario: MergerScenarioId) => {
    setMergerScenario(scenario);
    setRogueArmed(false);
    engineRef.current?.initMergerSimulation(scenario);
  }, []);

  const handleToggleRogueArm = useCallback(() => {
    setRogueArmed((prev) => {
      const next = !prev;
      engineRef.current?.setRogueLaunchArmed(next);
      return next;
    });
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
      const keepSpectral = presetId !== config.presetId;
      const nextConfig: GalaxyConfig = {
        ...preset.config,
        starCount: config.starCount,
        infraredBlend: keepSpectral ? config.infraredBlend : 0.0,
      };
      setConfig(nextConfig);
      setActiveRail(null);
      engineRef.current?.stopDirectorRail();
      engineRef.current?.updateConfig(nextConfig, true);
      engineRef.current?.flyTo(
        preset.defaultCamera.position,
        preset.defaultCamera.target,
        1250
      );
      window.history.replaceState(null, '', encodeConfigToQuery(nextConfig));
    },
    [config.infraredBlend, config.presetId, config.starCount]
  );

  const handleResetCamera = useCallback(() => {
    setActiveRail(null);
    engineRef.current?.stopDirectorRail();
    if (mode === 'merger') {
      engineRef.current?.flyTo([0, 56, 84], [0, 0, 0], 1100);
    } else {
      const preset = getPresetById(config.presetId);
      engineRef.current?.flyTo(
        preset.defaultCamera.position,
        preset.defaultCamera.target,
        1150
      );
    }
  }, [config.presetId, mode]);

  const handleSetInfraredBlend = useCallback(
    (nextBlend: number) => {
      const nextConfig: GalaxyConfig = {
        ...config,
        infraredBlend: Math.max(0, Math.min(1, nextBlend)),
      };
      setConfig(nextConfig);
      engineRef.current?.updateConfig(nextConfig, false);
      window.history.replaceState(null, '', encodeConfigToQuery(nextConfig));
    },
    [config]
  );

  const handleToggleInfrared = useCallback(() => {
    handleSetInfraredBlend(config.infraredBlend >= 0.5 ? 0.0 : 1.0);
  }, [config.infraredBlend, handleSetInfraredBlend]);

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
    setMode('observatory');
    setActiveRail(null);
    setRogueArmed(false);
    engineRef.current?.diveToCore();
  }, []);

  const handleStartRail = useCallback(
    (railId: DirectorRailId, record: boolean) => {
      if (railId === 'merger-timelapse') {
        setMode('merger');
      } else {
        setMode('observatory');
      }
      setRogueArmed(false);
      setActiveRail(railId);
      engineRef.current?.startDirectorRail(railId);
      if (record) {
        startRecordingCleanly(railId);
      }
    },
    [startRecordingCleanly]
  );

  const handleToggleRecording = useCallback(() => {
    if (isRecording) {
      void stopRecordingCleanly();
    } else {
      startRecordingCleanly(mode === 'merger' ? mergerScenario : config.presetId);
    }
  }, [
    config.presetId,
    isRecording,
    mergerScenario,
    mode,
    startRecordingCleanly,
    stopRecordingCleanly,
  ]);

  const handleSnapshot = useCallback(async () => {
    const blob = await engineRef.current?.captureSnapshot();
    if (!blob) {
      showToast('Snapshot failed');
      return;
    }
    downloadBlob(blob, `vortexia-${config.presetId}-${config.seed}.png`);
    showToast('Captured PNG frame');
  }, [config.presetId, config.seed, showToast]);

  const handleShare = useCallback(async () => {
    const query = encodeConfigToQuery(config);
    window.history.replaceState(null, '', query);
    const fullUrl = `${window.location.origin}${window.location.pathname}${query}`;
    const copied = await copyTextToClipboard(fullUrl);
    showToast(copied ? 'URL copied' : 'URL updated');
  }, [config, showToast]);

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
      } else if (e.key === 'i' || e.key === 'I') {
        handleToggleInfrared();
      } else if (e.key === 'h' || e.key === 'H') {
        setMoreMenuOpen(false);
        setHudHidden((prev) => !prev);
      } else if (e.key === 'v' || e.key === 'V') {
        handleToggleRecording();
      } else if (e.key === 'p' || e.key === 'P') {
        void handleSnapshot();
      } else if (e.key === 'l' || e.key === 'L') {
        setLabOpen((prev) => !prev);
      } else if (e.key === '?') {
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setMoreMenuOpen(false);
        setShortcutsOpen(false);
        setLabOpen(false);
        setHudHidden(false);
        if (rogueArmed) handleToggleRogueArm();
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
    handleToggleInfrared,
    handleTogglePause,
    handleToggleRecording,
    handleToggleRogueArm,
    rogueArmed,
  ]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onResize = () => {
      if (window.innerWidth > 680) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
    };
  }, [moreMenuOpen]);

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
        label: 'PNG Snapshot',
        title: 'PNG Snapshot (P)',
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
      handleToggleRecording,
      isRecording,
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
      <div className={`vortexia-stage ${stageAspectClass}`}>
        <canvas ref={canvasRef} className="vortexia-canvas" />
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

      {rogueArmed && (
        <div className="rogue-hint-banner">
          Click and drag on the galactic plane to launch a Plummer rogue black hole (Esc to cancel)
        </div>
      )}

      {toast && <div className="toast-banner">{toast}</div>}

      <div className={`hud-layer ${hudHidden ? 'hud-hidden' : ''}`}>
        {/* Minimal Corner Top Bar */}
        <div className="hud-topbar">
          <div className="minimal-bar hud-interactive">
            <span className="brand-wordmark">Vortexia</span>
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
            </div>

            <button
              type="button"
              className={`hud-btn icon-only ${paused ? 'active' : ''}`}
              onClick={handleTogglePause}
              title="Pause / Resume (Space)"
              aria-label={paused ? 'Resume simulation' : 'Pause simulation'}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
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

        {/* Collapsible Lab Drawer (Closed by Default) */}
        {labOpen && (
          <AstrophysicsLab
            mode={mode}
            mergerScenario={mergerScenario}
            config={config}
            subscribeTelemetry={subscribeTelemetry}
            getTelemetrySnapshot={getTelemetrySnapshot}
            glowEnabled={glowEnabled}
            dustEnabled={dustEnabled}
            nebulaEnabled={nebulaEnabled}
            activeRail={activeRail}
            aspectRatio={aspectRatio}
            isRecording={isRecording}
            rogueArmed={rogueArmed}
            onUpdateConfig={handleUpdateConfig}
            onToggleGlow={handleToggleGlow}
            onToggleDust={handleToggleDust}
            onToggleNebula={handleToggleNebula}
            onSelectMergerScenario={handleSelectMergerScenario}
            onToggleRogueArm={handleToggleRogueArm}
            onStartRail={handleStartRail}
            onSetAspectRatio={setAspectRatio}
            onToggleRecording={handleToggleRecording}
            onResetPreset={() =>
              mode === 'merger'
                ? handleSelectMergerScenario(mergerScenario)
                : handleSelectPreset(config.presetId)
            }
            onClose={() => setLabOpen(false)}
          />
        )}

        {/* Slim Bottom Dock */}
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
          ) : (
            <div className="bottom-dock" role="toolbar" aria-label="Merger Sandbox Controls">
              <button
                type="button"
                className={`dock-btn ${mergerScenario === 'mw-andromeda' ? 'active' : ''}`}
                onClick={() => handleSelectMergerScenario('mw-andromeda')}
              >
                MW × Andromeda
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
                className={`dock-btn ${rogueArmed ? 'active' : ''}`}
                onClick={handleToggleRogueArm}
              >
                <Crosshair size={12} />
                <span>{rogueArmed ? 'Drag on Disk…' : 'Launch Rogue BH'}</span>
              </button>
              <button
                type="button"
                className="dock-btn"
                onClick={() => handleSelectMergerScenario(mergerScenario)}
              >
                Restart
              </button>
            </div>
          )}

          <div
            className="spectral-pill"
            role="group"
            aria-label="Spectral Filter (I)"
          >
            <button
              type="button"
              className={`spectral-btn ${config.infraredBlend < 0.5 ? 'active' : ''}`}
              onClick={() => handleSetInfraredBlend(0.0)}
              title="Hubble Optical View (I)"
            >
              Optical
            </button>
            <button
              type="button"
              className={`spectral-btn ${config.infraredBlend >= 0.5 ? 'active' : ''}`}
              onClick={() => handleSetInfraredBlend(1.0)}
              title="JWST Infrared PAH View (I)"
            >
              JWST
            </button>
          </div>
        </div>
      </div>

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

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}

export default App;
