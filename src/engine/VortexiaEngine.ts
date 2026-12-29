import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  clamp,
  clampKerrSpin,
  computeKerrMetrics,
  computePitchK,
  temperatureToLinearColor,
} from '../physics/astrophysics';
import {
  COSMIC_UNIT_TO_MPC,
  COSMIC_VOID_RADIUS,
  computeBinaryBhMergerState,
  createTdeSimulation,
  generateCosmicVoidField,
  stepTdeSimulation,
  type BinaryBhState,
  type CosmicVoidFieldData,
  type TdeSimulationState,
} from '../physics/cosmosPhysics';
import {
  generateGalaxyData,
  type GeneratedGalaxyData,
  type ParticleAttributeBuffers,
} from '../physics/galaxyGenerator';
import {
  advanceMergerPhaseTracker,
  computeClosestCoreSeparation,
  createMergerPhaseTracker,
  createMergerSandbox,
  getBarycenter,
  MAX_SANDBOX_CORES,
  MAX_SANDBOX_ROGUES,
  spawnCustomGalaxy,
  spawnRogueBody,
  stepVelocityVerlet,
  updateSandboxDarkMatter,
  type MergerPhaseTracker,
  type MergerScenarioId,
  type NBodySandboxState,
} from '../physics/nbodySolver';
import { SandboxHistoryBuffer } from '../physics/sandboxHistory';
import {
  evaluateLandmarkWorldPosition,
  getLandmarksForPreset,
} from '../physics/landmarks';
import {
  buildPotentialParams,
  computeCircularVelocityKms,
  SIM_TIME_TO_MYR,
  WORLD_TO_KPC,
} from '../physics/potentials';
import { GALAXY_PRESETS, QUALITY_PARTICLE_COUNTS, tierFromStarCount } from '../physics/presets';
import {
  AGN_JET_FRAGMENT_SHADER,
  AGN_JET_VERTEX_SHADER,
  BLACK_HOLE_RAYMARCH_FRAGMENT_SHADER,
  BLACK_HOLE_RAYMARCH_VERTEX_SHADER,
} from '../shaders/blackHoleShaders';
import {
  BINARY_BH_FRAGMENT_SHADER,
  COSMIC_VOID_FRAGMENT_SHADER,
  COSMIC_VOID_VERTEX_SHADER,
  COSMIC_WEB_FILAMENT_FRAGMENT_SHADER,
  COSMIC_WEB_FILAMENT_VERTEX_SHADER,
  COSMOS_RAYMARCH_VERTEX_SHADER,
  TDE_BH_FRAGMENT_SHADER,
  TDE_PLUNGE_STAR_FRAGMENT_SHADER,
  TDE_PLUNGE_STAR_VERTEX_SHADER,
  TDE_STAR_FRAGMENT_SHADER,
  TDE_STAR_VERTEX_SHADER,
  WORMHOLE_RAYMARCH_FRAGMENT_SHADER,
  WORMHOLE_UNIVERSE_B_FRAGMENT_SHADER,
} from '../shaders/cosmosShaders';
import {
  DEEP_SPACE_DOME_FRAGMENT_SHADER,
  DEEP_SPACE_DOME_SAMPLE_FRAGMENT_SHADER,
  DEEP_SPACE_DOME_VERTEX_SHADER,
  DISTANT_GALAXY_FRAGMENT_SHADER,
  DISTANT_GALAXY_VERTEX_SHADER,
} from '../shaders/deepSpaceShaders';
import {
  BACKGROUND_FRAGMENT_SHADER,
  BACKGROUND_VERTEX_SHADER,
  DUST_FRAGMENT_SHADER,
  DUST_VERTEX_SHADER,
  NEBULA_FRAGMENT_SHADER,
  NEBULA_VERTEX_SHADER,
  SANDBOX_CORE_FRAGMENT_SHADER,
  SANDBOX_CORE_VERTEX_SHADER,
  SANDBOX_STAR_FRAGMENT_SHADER,
  SANDBOX_STAR_VERTEX_SHADER,
  STAR_FRAGMENT_SHADER,
  STAR_VERTEX_SHADER,
} from '../shaders/galaxyShaders';
import {
  DISK_MAP_FRAGMENT_SHADER,
  DISK_MAP_VERTEX_SHADER,
  GALAXY_VOLUME_FRAGMENT_SHADER,
  GALAXY_VOLUME_VERTEX_SHADER,
} from '../shaders/galaxyVolumeShaders';
import { MultiverseScene } from '../scene/MultiverseScene';
import { ScaleDiveScene } from '../scene/ScaleDiveScene';
import { SupernovaScene } from '../scene/SupernovaScene';
import type {
  CameraMode,
  CosmosScenarioId,
  DirectorRailId,
  GalaxyConfig,
  GalaxyMorphology,
  MultiverseAudioEvent,
  ProjectedLandmark,
  QualityTier,
  RogueBodyKind,
  SandboxToolId,
  ScaleDiveTargetId,
  SimTelemetry,
  SimulationMode,
  SupernovaAudioEvent,
} from '../types/galaxy';
import {
  buildPostcardStampData,
  composePostcardSnapshot,
} from '../utils/postcardStamp';
import {
  probeGraphicsCapabilities,
  type GraphicsCapabilities,
} from '../utils/capabilities';
import type {
  GalaxyWorkerRequest,
  GalaxyWorkerResponse,
} from '../workers/galaxyWorker';
import type {
  SandboxCoreRenderSnapshot,
  SandboxRogueRenderSnapshot,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from '../workers/nbodyWorker';
import {
  createDirectorTrack,
  easeRailProgress,
  type ActiveDirectorTrack,
} from './directorSplines';

export type AboutBackdropPreset = 'core' | 'galaxy' | 'branes';

interface CameraFlight {
  startTimeMs: number;
  durationMs: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  easeOutOnly?: boolean;
}

export interface EngineCallbacks {
  onTelemetry: (telemetry: SimTelemetry) => void;
  onAudioTick?: (telemetry: SimTelemetry) => void;
  onLandmarks?: (landmarks: ProjectedLandmark[]) => void;
  onMultiverseEvent?: (event: MultiverseAudioEvent) => void;
  onSupernovaEvent?: (event: SupernovaAudioEvent) => void;
  onFirstFrameReady?: () => void;
  onError: (message: string) => void;
  onAutoTierChange: (tier: QualityTier, reason: string) => void;
  onDirectorFinished: () => void;
  onRogueLaunched: (count: number) => void;
  onSandboxEntitySpawned?: (tool: SandboxToolId, count: number) => void;
  allowStartupAutoTier?: boolean;
}

function buildParticleGeometry(buffers: ParticleAttributeBuffers): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const dummyPos = new Float32Array(buffers.count * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
  geo.setAttribute('aOrbitRadius', new THREE.BufferAttribute(buffers.orbitRadius, 1));
  geo.setAttribute('aBaseAngle', new THREE.BufferAttribute(buffers.baseAngle, 1));
  geo.setAttribute('aElevation', new THREE.BufferAttribute(buffers.elevation, 1));
  geo.setAttribute('aOrbitSpeed', new THREE.BufferAttribute(buffers.orbitSpeed, 1));
  geo.setAttribute('aArmPhase', new THREE.BufferAttribute(buffers.armPhase, 1));
  geo.setAttribute('aDensityWaveAmp', new THREE.BufferAttribute(buffers.densityWaveAmp, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(buffers.color, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(buffers.size, 1));
  geo.setAttribute('aBrightness', new THREE.BufferAttribute(buffers.brightness, 1));
  geo.setAttribute('aTwinkle', new THREE.BufferAttribute(buffers.twinkle, 1));
  geo.setAttribute('aSpike', new THREE.BufferAttribute(buffers.spike, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 140);
  return geo;
}

function setUniform(
  mat: THREE.ShaderMaterial | null,
  key: string,
  value: number | THREE.Texture | THREE.Vector3 | THREE.Matrix3 | null
): void {
  if (!mat) return;
  const uniform = mat.uniforms[key];
  if (uniform) {
    uniform.value = value;
  }
}

function buildTiltInvMatrix3(tiltX: number, tiltZ: number): THREE.Matrix3 {
  const cx = Math.cos(tiltX);
  const sx = Math.sin(tiltX);
  const cz = Math.cos(tiltZ);
  const sz = Math.sin(tiltZ);
  return new THREE.Matrix3().set(
    cz,
    sz,
    0,
    -sz * cx,
    cz * cx,
    sx,
    sz * sx,
    -cz * sx,
    cx
  );
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function morphologyToMode(morphology: GalaxyMorphology): number {
  if (morphology === 'sombrero') return 1.0;
  if (morphology === 'ring') return 2.0;
  if (morphology === 'barred-spiral') return 3.0;
  return 0.0;
}

export class VortexiaEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: EngineCallbacks;

  private renderer!: THREE.WebGLRenderer;
  private capabilities!: GraphicsCapabilities;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private composer!: EffectComposer;
  private bloomPass!: UnrealBloomPass;
  private outputPass!: OutputPass;
  private readonly chromaticPulseUniform: THREE.IUniform<number> = { value: 0.0 };

  // Deep-Space Backdrop & Observatory Mode GPU groups
  private skyCubeRT: THREE.WebGLCubeRenderTarget | null = null;
  private deepSpaceDome: THREE.Mesh | null = null;
  private deepSpaceMat: THREE.ShaderMaterial | null = null;
  private diskMapRT: THREE.WebGLRenderTarget | null = null;
  private diskMapScene: THREE.Scene | null = null;
  private diskMapCamera: THREE.OrthographicCamera | null = null;
  private diskMapQuad: THREE.Mesh | null = null;
  private diskMapMat: THREE.ShaderMaterial | null = null;
  private lastDiskMapKey = '';
  private distantGalaxyPoints: THREE.Points | null = null;
  private distantGalaxyMat: THREE.ShaderMaterial | null = null;
  private observatoryGroup!: THREE.Group;
  private galaxyVolumeMesh: THREE.Mesh | null = null;
  private galaxyVolumeMat: THREE.ShaderMaterial | null = null;
  private starPoints: THREE.Points | null = null;
  private nebulaPoints: THREE.Points | null = null;
  private dustPoints: THREE.Points | null = null;
  private bgPoints: THREE.Points | null = null;
  private starMaterial: THREE.ShaderMaterial | null = null;
  private nebulaMaterial: THREE.ShaderMaterial | null = null;
  private dustMaterial: THREE.ShaderMaterial | null = null;
  private bgMaterial: THREE.ShaderMaterial | null = null;
  private galaxyWorker: Worker | null = null;
  private galaxyBuildRequestId = 0;

  // Relativistic Raymarched Core (Milestone 2)
  private blackHoleGroup: THREE.Group | null = null;
  private blackHoleSphere: THREE.Mesh | null = null;
  private blackHoleMat: THREE.ShaderMaterial | null = null;
  private jetGroup: THREE.Group | null = null;
  private jetMat: THREE.ShaderMaterial | null = null;
  private cubeRenderTarget: THREE.WebGLCubeRenderTarget | null = null;
  private cubeCamera: THREE.CubeCamera | null = null;
  private envCubeDirty = true;
  private envCubeFrameCounter = 0;

  // Merger Sandbox Mode (Milestone 1)
  private sandboxGroup!: THREE.Group;
  private sandboxPoints: THREE.Points | null = null;

  // Cosmos Phenomena Mode (Traversable Wormhole + Binary Black Hole Merger)
  private cosmosGroup!: THREE.Group;
  private cosmosScenario: CosmosScenarioId = 'wormhole';
  private wormholeSkyCubeRT: THREE.WebGLCubeRenderTarget | null = null;
  private wormholeSphere: THREE.Mesh | null = null;
  private wormholeMat: THREE.ShaderMaterial | null = null;
  private wormholeThroatRadius = 3.6;
  private wormholeLensing = 1.0;
  private wormholeSide: 1 | -1 = 1;
  private wormholeShowHalo = true;
  private wormholePortalAnim: {
    elapsedSec: number;
    durationSec: number;
    switched: boolean;
    cameraReleased: boolean;
    dirSign: 1 | -1;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
  } | null = null;
  private binaryBhSphere: THREE.Mesh | null = null;
  private binaryBhMat: THREE.ShaderMaterial | null = null;
  private binaryBhSimTime = 0;
  private binaryBhMassRatio = 0.65;
  private binaryBhSpeed = 1.0;
  private binaryBhDiskIntensity = 1.2;
  private binaryBhState: BinaryBhState = computeBinaryBhMergerState(0, 0.65, 1.0);
  private cosmicVoidData: CosmicVoidFieldData | null = null;
  private cosmicVoidPoints: THREE.Points | null = null;
  private cosmicVoidMat: THREE.ShaderMaterial | null = null;
  private cosmicVoidFilaments: THREE.Mesh | null = null;
  private cosmicVoidFilamentMat: THREE.ShaderMaterial | null = null;
  private voidLambda = 0.7;
  private voidDepth = 0.85;
  private tdeState: TdeSimulationState | null = null;
  private tdePoints: THREE.Points | null = null;
  private tdeMat: THREE.ShaderMaterial | null = null;
  private tdeBhSphere: THREE.Mesh | null = null;
  private tdeBhMat: THREE.ShaderMaterial | null = null;
  private tdePlungeStarMesh: THREE.Mesh | null = null;
  private tdePlungeStarMat: THREE.ShaderMaterial | null = null;
  private tdeStarDissolved = false;
  private readonly tdeQuat = new THREE.Quaternion();
  private readonly tdeUpVec = new THREE.Vector3(0, 1, 0);
  private readonly tdeRadialVec = new THREE.Vector3();
  private tdeBhMass = 1.0;
  private tdeImpact = 0.62;
  private tdeSpeed = 1.0;
  private multiverseScene: MultiverseScene | null = null;
  private multiverseChromaticPulse = 0;
  private multiverseFovPulse = 0;
  private supernovaScene: SupernovaScene | null = null;
  private supernovaChromaticPulse = 0;
  private supernovaFovPulse = 0;
  private supernovaBlastEnergy = 1.0;
  private supernovaPulsarHz = 11.2;
  private supernovaFilamentGain = 1.0;
  private scaleDiveScene: ScaleDiveScene | null = null;
  private aboutActive = false;
  private aboutBackdrop: AboutBackdropPreset = 'core';
  private aboutParallaxX = 0;
  private aboutParallaxY = 0;
  private aboutTargetParallaxX = 0;
  private aboutTargetParallaxY = 0;
  private aboutOrbitAngle = 0;
  private readonly aboutRollQuat = new THREE.Quaternion();
  private readonly aboutZAxis = new THREE.Vector3(0, 0, 1);
  private aboutSavedState: {
    mode: SimulationMode;
    cosmosScenario: CosmosScenarioId;
    camPos: THREE.Vector3;
    target: THREE.Vector3;
    paused: boolean;
    controlsEnabled: boolean;
    starsVisible: boolean;
    nebulaVisible: boolean;
    dustVisible: boolean;
    volumeVisible: boolean;
  } | null = null;
  private sandboxMaterial: THREE.ShaderMaterial | null = null;
  private coreHaloGeo: THREE.SphereGeometry | null = null;
  private coreMarkers: THREE.Mesh[] = [];
  private coreHaloMats: THREE.ShaderMaterial[] = [];
  private sandboxCore0Pos = new THREE.Vector3();
  private sandboxCore1Pos = new THREE.Vector3();
  private sandboxCoreSep = 46.0;
  private sandboxGalaxyCount = 2;
  private rogueMarkerGroup: THREE.Group | null = null;
  private rogueLaunchLine: THREE.Line | null = null;
  private sandboxGridHelper: THREE.PolarGridHelper | null = null;
  private sandboxAnchorRing: THREE.Mesh | null = null;
  private nbodyWorker: Worker | null = null;
  private workerBusy = false;
  private sandboxSparePosShockBuffer: Float32Array | null = null;
  private sandboxPosShockInterleaved: THREE.InterleavedBuffer | null = null;
  private fallbackSandbox: NBodySandboxState | null = null;
  private fallbackHistory: SandboxHistoryBuffer | null = null;
  private fallbackStepsSinceRecord = 0;
  private sandboxStarCount = 48_000;
  private sandboxScenario: MergerScenarioId = 'mw-andromeda';
  private sandboxSimTime = 0;
  private sandboxHistoryMinTime = 0;
  private sandboxHistoryMaxTime = 0;
  private sandboxBarycenter = new THREE.Vector3(0, 0, 0);
  private sandboxRogueCount = 0;
  private sandboxAccumulator = 0;
  private mergerPhaseTracker: MergerPhaseTracker = createMergerPhaseTracker(46);

  // Interactive Play-God Slingshot launch state
  private sandboxTool: SandboxToolId | null = null;
  private rogueLaunchArmed = false;
  private rogueDragStart: THREE.Vector3 | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly galacticPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // Runtime state
  private config: GalaxyConfig;
  private generatedData: GeneratedGalaxyData | null = null;
  private mode: SimulationMode = 'observatory';
  private paused = false;
  private timeScale = 1.0;
  private lastNonZeroTimeScale = 1.0;
  private glowEnabled = true;
  private dustEnabled = true;
  private nebulaEnabled = true;
  private labelsEnabled = false;
  private splitX = -1.0;
  private cameraMode: CameraMode = 'orbit';
  private directorTrack: ActiveDirectorTrack | null = null;

  private simTime = 0;
  private visualTime = 0;
  private lastFrameTimeMs = 0;
  private fpsSamples = 0;
  private fpsAccumulator = 0;
  private currentFps = 60;
  private lowFpsSeconds = 0;
  private warmupSeconds = 0;
  private autoQuality = true;
  private adaptiveResolutionScale = 1.0;
  private raymarchDprScale = 1.0;
  private raymarchLowFpsSeconds = 0;
  private wasHeavyRaymarchActive = false;
  private lastCoreReveal = 0;
  private prevBhPhase: string = 'inspiral';
  private bhShockElapsedSec: number | null = null;
  private readonly activeShakeOffset = new THREE.Vector3();
  private lastTelemetryTimeMs = 0;
  private lastAudioTimeMs = 0;
  private lastLandmarksTimeMs = 0;
  private rafId: number | null = null;
  private firstFrameSignaled = false;
  private renderedIntroWarmupFrames = 0;
  private introLocked = false;
  private introCurtainCovered = false;
  private introPullbackUntilMs = 0;
  private disposed = false;
  private contextLost = false;
  private isDragging = false;
  private flight: CameraFlight | null = null;
  private readonly tmpOffset = new THREE.Vector3();
  private readonly tmpLandmarkVec = new THREE.Vector3();
  private readonly yAxis = new THREE.Vector3(0, 1, 0);

  private readonly resizeObserver: ResizeObserver;

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: GalaxyConfig,
    initialCamera: { position: [number, number, number]; target: [number, number, number] },
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    this.config = { ...initialConfig };
    this.callbacks = callbacks;

    this.initRendererAndScene(initialCamera);
    if (!this.renderer) {
      this.resizeObserver = new ResizeObserver(() => undefined);
      return;
    }

    // Apply capability-driven mobile/integrated GPU tier on startup (unless ?n= explicitly overrides)
    this.autoQuality = this.callbacks.allowStartupAutoTier !== false;
    this.syncSandboxStarBudgetForTier(tierFromStarCount(this.config.starCount));
    if (this.capabilities.isMobileOrLowEnd) {
      const recTier = this.capabilities.recommendedTier;
      this.syncSandboxStarBudgetForTier(recTier);
      if (
        this.autoQuality &&
        this.config.starCount > QUALITY_PARTICLE_COUNTS[recTier]
      ) {
        this.config.starCount = QUALITY_PARTICLE_COUNTS[recTier];
        this.callbacks.onAutoTierChange(recTier, '');
      }
    }

    this.buildDeepSpaceDome();
    this.initDiskMapPipeline();
    this.updateDiskMap(true);
    this.buildVolumetricGalaxyLayer();
    this.buildRaymarchedBlackHoleCore();
    this.buildSandboxSceneObjects();
    this.buildCosmosSceneObjects();
    this.rebuildGalaxyGeometry();
    this.syncUniforms();
    this.bindCanvasEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    if (canvas.parentElement) {
      this.resizeObserver.observe(canvas.parentElement);
    }
    this.handleResize();

    this.lastFrameTimeMs = performance.now();
    this.animate(this.lastFrameTimeMs);
  }

  private initRendererAndScene(initialCamera: {
    position: [number, number, number];
    target: [number, number, number];
  }): void {
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
    } catch {
      this.callbacks.onError(
        'WebGL context could not be initialized on this device. Enable hardware acceleration and reload.'
      );
      return;
    }

    const gl = this.renderer.getContext();
    this.capabilities = probeGraphicsCapabilities(gl);

    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const pixelRatio = this.capabilities.cappedPixelRatio;

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#000000');

    this.observatoryGroup = new THREE.Group();
    this.sandboxGroup = new THREE.Group();
    this.sandboxGroup.visible = false;
    this.cosmosGroup = new THREE.Group();
    this.cosmosGroup.visible = false;
    this.scene.add(this.observatoryGroup, this.sandboxGroup, this.cosmosGroup);

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.15, 1400);
    this.camera.position.set(...initialCamera.position);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(...initialCamera.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.045;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 240;
    this.controls.zoomSpeed = 0.90;
    this.controls.rotateSpeed = 0.68;
    this.controls.panSpeed = 0.62;

    this.controls.addEventListener('start', () => {
      this.isDragging = true;
      this.flight = null;
      if (this.wormholePortalAnim) {
        if (this.paused) {
          // Keep frozen portal warp FOV & chromatic aberration intact while orbiting in Bullet-Time
          this.wormholePortalAnim.cameraReleased = true;
        } else {
          this.wormholePortalAnim = null;
        }
      }
      if (this.directorTrack) {
        this.directorTrack = null;
        this.cameraMode = 'orbit';
        this.callbacks.onDirectorFinished();
      }
    });
    this.controls.addEventListener('end', () => {
      this.isDragging = false;
    });

    const rtType = this.capabilities.supportsHalfFloatRenderTarget
      ? THREE.HalfFloatType
      : THREE.UnsignedByteType;

    const renderTarget = new THREE.WebGLRenderTarget(
      Math.floor(width * pixelRatio),
      Math.floor(height * pixelRatio),
      { type: rtType, samples: 0 }
    );

    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.config.bloomStrength,
      0.52,
      1.04
    );
    // Replace Three.js's 1-sigma truncated Gaussian with smooth 2.4-sigma falloff and subtle 1.65x anamorphic horizontal stretch
    for (const mat of this.bloomPass.separableBlurMaterials) {
      const coeffs = mat.uniforms.gaussianCoefficients?.value as number[] | undefined;
      if (coeffs && coeffs.length > 1) {
        const k = coeffs.length;
        const sigma = Math.max(0.85, k / 2.4);
        for (let i = 0; i < k; i++) {
          coeffs[i] = Math.exp((-0.5 * i * i) / (sigma * sigma));
        }
      }
      if (mat.fragmentShader.includes('vec2 uvOffset = direction * invSize * x;')) {
        mat.fragmentShader = mat.fragmentShader.replace(
          'vec2 uvOffset = direction * invSize * x;',
          'vec2 uvOffset = vec2(direction.x * 1.65, direction.y * 0.78) * invSize * x;'
        );
        mat.needsUpdate = true;
      }
    }
    this.outputPass = new OutputPass();
    // Inject zero-extra-target filmic output: subtle vignette, edge chromatic dispersion & 1/255 IGN dithering
    (this.outputPass.uniforms as Record<string, THREE.IUniform>).uChromaticPulse =
      this.chromaticPulseUniform;
    this.outputPass.material.uniforms.uChromaticPulse = this.chromaticPulseUniform;
    this.outputPass.material.fragmentShader = /* glsl */ `
      precision highp float;

      uniform sampler2D tDiffuse;
      uniform float uChromaticPulse;

      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>

      varying vec2 vUv;

      float ignDither(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      void main() {
        vec2 centered = vUv - 0.5;
        float r2 = dot(centered, centered);
        vec4 baseSample = texture2D(tDiffuse, vUv);
        vec3 col = baseSample.rgb;
        float caStrength = 0.0012 + uChromaticPulse * 0.0095;
        if (caStrength * r2 > 0.00018) {
          vec2 offset = centered * (caStrength * r2);
          float rChan = texture2D(tDiffuse, clamp(vUv + offset, 0.001, 0.999)).r;
          float bChan = texture2D(tDiffuse, clamp(vUv - offset, 0.001, 0.999)).b;
          col = vec3(rChan, baseSample.g, bChan);
        }

        // Subtle ~11% cinematic radial vignette
        col *= 1.0 - smoothstep(0.28, 0.88, r2) * 0.11;

        gl_FragColor = vec4(col, baseSample.a);

        #ifdef LINEAR_TONE_MAPPING
          gl_FragColor.rgb = LinearToneMapping(gl_FragColor.rgb);
        #elif defined(REINHARD_TONE_MAPPING)
          gl_FragColor.rgb = ReinhardToneMapping(gl_FragColor.rgb);
        #elif defined(CINEON_TONE_MAPPING)
          gl_FragColor.rgb = CineonToneMapping(gl_FragColor.rgb);
        #elif defined(AGX_TONE_MAPPING)
          gl_FragColor.rgb = AgXToneMapping(gl_FragColor.rgb);
        #elif defined(NEUTRAL_TONE_MAPPING)
          gl_FragColor.rgb = NeutralToneMapping(gl_FragColor.rgb);
        #endif

        #ifdef SRGB_TRANSFER
          gl_FragColor = sRGBTransferOETF(gl_FragColor);
        #endif

        // 1/255 triangular IGN dithering eliminates 8-bit dark-space banding
        float tpdf = ignDither(gl_FragCoord.xy) + ignDither(gl_FragCoord.xy + vec2(17.0, 31.0)) - 1.0;
        gl_FragColor.rgb = clamp(gl_FragColor.rgb + tpdf / 255.0, 0.0, 1.0);
      }
    `;
    this.outputPass.material.needsUpdate = true;

    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    // Offscreen cubemap for real background gravitational lensing around Vortexia A*
    this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(
      this.capabilities.recommendedCubeSize,
      {
        type: rtType,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      }
    );
    this.cubeCamera = new THREE.CubeCamera(0.25, 1100, this.cubeRenderTarget);
    this.cubeCamera.position.set(0, 0, 0);
  }

  private bakeDeepSpaceSkyCube(): void {
    if (!this.renderer) return;
    const skyRes = this.capabilities.isMobileDevice ? 512 : 768;
    const rtType = this.capabilities.supportsHalfFloatRenderTarget
      ? THREE.HalfFloatType
      : THREE.UnsignedByteType;

    if (!this.skyCubeRT) {
      this.skyCubeRT = new THREE.WebGLCubeRenderTarget(skyRes, {
        type: rtType,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
    }

    const bakeScene = new THREE.Scene();
    const bakeGeo = new THREE.SphereGeometry(10, 24, 16);
    const bakeMat = new THREE.ShaderMaterial({
      vertexShader: DEEP_SPACE_DOME_VERTEX_SHADER,
      fragmentShader: DEEP_SPACE_DOME_FRAGMENT_SHADER,
      uniforms: {
        uMobileProfile: { value: this.capabilities.isMobileOrLowEnd ? 1.0 : 0.0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    bakeScene.add(new THREE.Mesh(bakeGeo, bakeMat));

    const bakeCam = new THREE.CubeCamera(0.1, 100, this.skyCubeRT);
    const prevTarget = this.renderer.getRenderTarget();
    bakeCam.update(this.renderer, bakeScene);
    this.renderer.setRenderTarget(prevTarget);

    bakeGeo.dispose();
    bakeMat.dispose();
  }

  private buildDeepSpaceDome(): void {
    if (!this.scene) return;
    this.bakeDeepSpaceSkyCube();
    const domeGeo = new THREE.SphereGeometry(1, 24, 16);
    this.deepSpaceMat = new THREE.ShaderMaterial({
      vertexShader: DEEP_SPACE_DOME_VERTEX_SHADER,
      fragmentShader: this.skyCubeRT
        ? DEEP_SPACE_DOME_SAMPLE_FRAGMENT_SHADER
        : DEEP_SPACE_DOME_FRAGMENT_SHADER,
      uniforms: {
        uSkyCube: { value: this.skyCubeRT?.texture ?? null },
        uMobileProfile: { value: this.capabilities.isMobileOrLowEnd ? 1.0 : 0.0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    this.deepSpaceDome = new THREE.Mesh(domeGeo, this.deepSpaceMat);
    this.deepSpaceDome.renderOrder = -10;
    this.deepSpaceDome.frustumCulled = false;
    this.scene.add(this.deepSpaceDome);
  }

  private initDiskMapPipeline(): void {
    const mapSize = this.capabilities.isMobileOrLowEnd ? 512 : 768;
    this.diskMapRT = new THREE.WebGLRenderTarget(mapSize, mapSize, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      generateMipmaps: false,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.diskMapScene = new THREE.Scene();
    this.diskMapCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.diskMapMat = new THREE.ShaderMaterial({
      vertexShader: DISK_MAP_VERTEX_SHADER,
      fragmentShader: DISK_MAP_FRAGMENT_SHADER,
      uniforms: {
        uGalaxyRadius: { value: this.config.galaxyRadius },
        uBulgeRadius: { value: this.config.bulgeRadius },
        uNumArms: { value: this.config.numArms },
        uPitchK: { value: computePitchK(this.config.pitchAngleDeg) },
        uMorphologyMode: { value: morphologyToMode(this.config.morphology) },
        uMapDiameter: { value: Math.max(this.config.galaxyRadius, 1) * 2.16 },
      },
      transparent: false,
      blending: THREE.NoBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.diskMapQuad = new THREE.Mesh(quadGeo, this.diskMapMat);
    this.diskMapScene.add(this.diskMapQuad);
  }

  private updateDiskMap(force = false): void {
    if (
      !this.renderer ||
      !this.diskMapRT ||
      !this.diskMapScene ||
      !this.diskMapCamera ||
      !this.diskMapMat ||
      this.contextLost
    ) {
      return;
    }
    const key = `${this.config.morphology}:${this.config.galaxyRadius}:${this.config.bulgeRadius}:${this.config.numArms}:${this.config.pitchAngleDeg}`;
    if (!force && key === this.lastDiskMapKey) return;
    this.lastDiskMapKey = key;

    const mapDiameter = Math.max(this.config.galaxyRadius, 1) * 2.16;
    const invDiameter = 1.0 / mapDiameter;
    setUniform(this.diskMapMat, 'uGalaxyRadius', this.config.galaxyRadius);
    setUniform(this.diskMapMat, 'uBulgeRadius', this.config.bulgeRadius);
    setUniform(this.diskMapMat, 'uNumArms', this.config.numArms);
    setUniform(this.diskMapMat, 'uPitchK', computePitchK(this.config.pitchAngleDeg));
    setUniform(this.diskMapMat, 'uMorphologyMode', morphologyToMode(this.config.morphology));
    setUniform(this.diskMapMat, 'uMapDiameter', mapDiameter);

    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.diskMapRT);
    this.renderer.render(this.diskMapScene, this.diskMapCamera);
    this.renderer.setRenderTarget(prevTarget);

    setUniform(this.galaxyVolumeMat, 'uDiskMap', this.diskMapRT.texture);
    setUniform(this.galaxyVolumeMat, 'uHasDiskMap', 1.0);
    setUniform(this.galaxyVolumeMat, 'uInvMapDiameter', invDiameter);
    for (const mat of [this.starMaterial, this.nebulaMaterial, this.dustMaterial]) {
      setUniform(mat, 'uDiskMap', this.diskMapRT.texture);
      setUniform(
        mat,
        'uHasVertexDiskMap',
        this.capabilities.supportsVertexTextures ? 1.0 : 0.0
      );
      setUniform(mat, 'uInvMapDiameter', invDiameter);
    }
  }

  private buildVolumetricGalaxyLayer(): void {
    if (!this.observatoryGroup) return;
    // 12-sided prism matches the circular disk extent while skipping ~21% corner sky fragments
    const volumeGeo = new THREE.CylinderGeometry(0.54, 0.54, 1, 12, 1, false);
    const [cr, cg, cb] = temperatureToLinearColor(this.config.coreTemperatureK, 1.15);
    const [ar, ag, ab] = temperatureToLinearColor(this.config.armTemperatureK, 1.25);
    const invMapDiameter = 1.0 / (Math.max(this.config.galaxyRadius, 1) * 2.16);

    this.galaxyVolumeMat = new THREE.ShaderMaterial({
      vertexShader: GALAXY_VOLUME_VERTEX_SHADER,
      fragmentShader: GALAXY_VOLUME_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: this.simTime },
        uBoxHalfExtents: { value: new THREE.Vector3(56, 16, 56) },
        uGalaxyRadius: { value: this.config.galaxyRadius },
        uBulgeRadius: { value: this.config.bulgeRadius },
        uBulgeRatio: { value: this.config.bulgeRatio },
        uBarStrength: { value: this.config.barStrength },
        uDiskThickness: { value: this.config.diskThickness },
        uNumArms: { value: this.config.numArms },
        uPitchK: { value: computePitchK(this.config.pitchAngleDeg) },
        uPatternSpeed: { value: this.config.patternSpeed },
        uMorphologyMode: { value: morphologyToMode(this.config.morphology) },
        uDustOpacity: { value: this.config.dustOpacity },
        uNebulaIntensity: { value: this.config.nebulaIntensity },
        uCoreColor: { value: new THREE.Vector3(cr, cg, cb) },
        uArmColor: { value: new THREE.Vector3(ar, ag, ab) },
        uRaySteps: { value: this.capabilities.isMobileOrLowEnd ? 10.0 : 14.0 },
        uCoreReveal: { value: 0.0 },
        uSchwarzschildR: { value: 0.65 },
        uBlackHoleBoundR: { value: 9.2 },
        uInfraredBlend: { value: this.config.infraredBlend },
        uSplitX: { value: this.splitX },
        uViewportWidth: { value: this.renderer ? this.renderer.domElement.width : 1280 },
        uDiskMap: { value: this.diskMapRT?.texture ?? null },
        uHasDiskMap: { value: this.diskMapRT ? 1.0 : 0.0 },
        uInvMapDiameter: { value: invMapDiameter },
        uScaleOpacity: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.BackSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
    });

    this.galaxyVolumeMesh = new THREE.Mesh(volumeGeo, this.galaxyVolumeMat);
    this.galaxyVolumeMesh.renderOrder = 1;
    this.galaxyVolumeMesh.frustumCulled = false;
    this.observatoryGroup.add(this.galaxyVolumeMesh);
    this.updateVolumetricBounds();
  }

  private updateVolumetricBounds(): void {
    if (!this.galaxyVolumeMesh || !this.galaxyVolumeMat) return;
    const halfR = this.config.galaxyRadius * 1.15;
    const halfH =
      this.config.morphology === 'sombrero'
        ? Math.max(24.0, this.config.bulgeRadius * 1.72)
        : Math.max(13.0, this.config.bulgeRadius * 1.55);
    this.galaxyVolumeMesh.scale.set(halfR * 2, halfH * 2, halfR * 2);
    setUniform(
      this.galaxyVolumeMat,
      'uBoxHalfExtents',
      new THREE.Vector3(halfR, halfH, halfR)
    );
  }

  private buildRaymarchedBlackHoleCore(): void {
    if (!this.observatoryGroup) return;
    this.blackHoleGroup = new THREE.Group();

    // Bounding-sphere spinning Kerr null-geodesic raymarcher
    const sphereGeo = new THREE.SphereGeometry(1, 48, 32);
    const initialSpin = clampKerrSpin(this.config.blackHoleSpin);
    this.blackHoleMat = new THREE.ShaderMaterial({
      vertexShader: BLACK_HOLE_RAYMARCH_VERTEX_SHADER,
      fragmentShader: BLACK_HOLE_RAYMARCH_FRAGMENT_SHADER,
      uniforms: {
        uGalaxyEnvCube: { value: this.cubeRenderTarget?.texture ?? null },
        uHasEnvCube: { value: 0.0 },
        uTime: { value: 0 },
        uSchwarzschildR: { value: 0.65 },
        uBoundRadius: { value: 9.2 },
        uSpin: { value: initialSpin },
        uDiskIntensity: { value: 1.15 },
        uLensingOpacity: { value: 1.0 },
        uCoreReveal: { value: 0.0 },
        uMaxSteps: { value: this.getBlackHoleMaxSteps() },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
    });

    this.blackHoleSphere = new THREE.Mesh(sphereGeo, this.blackHoleMat);
    this.blackHoleSphere.renderOrder = 10;
    this.blackHoleSphere.frustumCulled = false;
    this.blackHoleGroup.add(this.blackHoleSphere);

    // Bipolar relativistic AGN jets (Doppler-beamed D^2.7 + Blandford-Znajek spin coupling)
    this.jetGroup = new THREE.Group();
    const jetHeight = 28;
    const topGeo = new THREE.CylinderGeometry(2.4, 0.2, jetHeight, 36, 1, true);
    topGeo.translate(0, jetHeight / 2 + 0.7, 0);
    const botGeo = new THREE.CylinderGeometry(0.2, 2.4, jetHeight, 36, 1, true);
    botGeo.translate(0, -jetHeight / 2 - 0.7, 0);

    this.jetMat = new THREE.ShaderMaterial({
      vertexShader: AGN_JET_VERTEX_SHADER,
      fragmentShader: AGN_JET_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uJetIntensity: { value: 1.0 },
        uSchwarzschildR: { value: 0.65 },
        uSpin: { value: initialSpin },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });

    const topJet = new THREE.Mesh(topGeo, this.jetMat);
    const botJet = new THREE.Mesh(botGeo, this.jetMat);
    topJet.renderOrder = 11;
    botJet.renderOrder = 11;
    this.jetGroup.add(topJet, botJet);
    this.blackHoleGroup.add(this.jetGroup);

    this.observatoryGroup.add(this.blackHoleGroup);
    this.updateBlackHoleScale();
  }

  private createSandboxCoreHalo(
    boundRadius: number,
    bulgeScale: number,
    tiltX: number,
    tiltZ: number,
    brightness: number
  ): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
    if (!this.coreHaloGeo) {
      this.coreHaloGeo = new THREE.SphereGeometry(1, 32, 20);
    }
    const mat = new THREE.ShaderMaterial({
      vertexShader: SANDBOX_CORE_VERTEX_SHADER,
      fragmentShader: SANDBOX_CORE_FRAGMENT_SHADER,
      uniforms: {
        uCoreCenter: { value: new THREE.Vector3() },
        uBoundRadius: { value: boundRadius },
        uBulgeScale: { value: bulgeScale },
        uInvRotMat: { value: buildTiltInvMatrix3(tiltX, tiltZ) },
        uCoreBrightness: { value: brightness },
        uInfraredBlend: { value: this.config.infraredBlend },
        uSplitX: { value: this.splitX },
        uViewportWidth: { value: this.renderer ? this.renderer.domElement.width : 1280 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.coreHaloGeo, mat);
    mesh.scale.setScalar(boundRadius);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    return { mesh, mat };
  }

  private buildSandboxSceneObjects(): void {
    this.coreHaloGeo = new THREE.SphereGeometry(1, 32, 20);
    const c0 = this.createSandboxCoreHalo(15.0, 4.0, 0.08, -0.05, 0.105);
    const c1 = this.createSandboxCoreHalo(11.5, 3.1, 0.48, 0.26, 0.095);
    this.coreMarkers = [c0.mesh, c1.mesh];
    this.coreHaloMats = [c0.mat, c1.mat];
    this.sandboxGroup.add(c0.mesh, c1.mesh);

    this.rogueMarkerGroup = new THREE.Group();
    this.sandboxGroup.add(this.rogueMarkerGroup);

    // Subtle translucent galactic-plane aiming reticle visible while a Play-God slingshot tool is armed
    const polarGrid = new THREE.PolarGridHelper(70, 12, 6, 64, 0x38bdf8, 0x1e293b);
    const gridMat = polarGrid.material as THREE.LineBasicMaterial;
    gridMat.transparent = true;
    gridMat.opacity = 0.24;
    gridMat.depthWrite = false;
    polarGrid.visible = false;
    polarGrid.renderOrder = 1;
    this.sandboxGridHelper = polarGrid;
    this.sandboxGroup.add(polarGrid);

    const anchorGeo = new THREE.RingGeometry(1.1, 1.55, 36);
    anchorGeo.rotateX(-Math.PI / 2);
    const anchorMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.sandboxAnchorRing = new THREE.Mesh(anchorGeo, anchorMat);
    this.sandboxAnchorRing.visible = false;
    this.sandboxAnchorRing.renderOrder = 12;
    this.sandboxGroup.add(this.sandboxAnchorRing);

    // Launch vector preview line when user clicks & drags to sling an object
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: '#f8fafc',
      transparent: true,
      opacity: 0.9,
    });
    this.rogueLaunchLine = new THREE.Line(lineGeo, lineMat);
    this.rogueLaunchLine.visible = false;
    this.rogueLaunchLine.renderOrder = 12;
    this.sandboxGroup.add(this.rogueLaunchLine);
  }

  private updateBlackHoleScale(): void {
    if (!this.blackHoleSphere || !this.blackHoleMat || !this.jetGroup) return;
    const mass = clamp(this.config.blackHoleMass, 0.3, 3.0);
    // Intentionally enlarged ~10^8-10^9x physical SMBH scale (0.31-0.93 kpc) for visibility inside the disk
    const rs = 0.62 * mass;
    const boundR = rs * 15.8;

    this.blackHoleSphere.scale.setScalar(boundR);
    setUniform(this.blackHoleMat, 'uSchwarzschildR', rs);
    setUniform(this.blackHoleMat, 'uBoundRadius', boundR);
    setUniform(this.galaxyVolumeMat, 'uSchwarzschildR', rs);
    setUniform(this.galaxyVolumeMat, 'uBlackHoleBoundR', boundR);
    setUniform(this.jetMat, 'uSchwarzschildR', rs);

    if (this.controls && this.mode === 'observatory') {
      this.controls.minDistance = Math.max(2.6, 5.2 * mass);
    }

    this.jetGroup.visible = this.config.agnJets && this.config.jetIntensity > 0.02;
    this.jetGroup.scale.set(0.6 + mass * 0.35, 0.8 + mass * 0.3, 0.6 + mass * 0.35);
  }

  private createOrbitalUniforms(pointScale: number, brightnessScale: number) {
    const pixelRatio = this.renderer ? this.renderer.getPixelRatio() : 1;
    return {
      uTime: { value: this.simTime },
      uPixelRatio: { value: pixelRatio },
      uNumArms: { value: this.config.numArms },
      uPitchK: { value: computePitchK(this.config.pitchAngleDeg) },
      uBarRadius: { value: this.config.bulgeRadius },
      uPatternSpeed: { value: this.config.patternSpeed },
      uDensityWaveStrength: { value: this.config.densityWaveStrength },
      uTwinkleEnabled: { value: this.config.twinkleEnabled ? 1.0 : 0.0 },
      uSpikesEnabled: { value: this.config.diffractionSpikes ? 1.0 : 0.0 },
      uPointScale: { value: pointScale },
      uBrightnessScale: { value: brightnessScale },
      uCoreExposure: { value: 1.0 },
      uCoreReveal: { value: 0.0 },
      uGalaxyRadius: { value: this.config.galaxyRadius },
      uDiskThickness: { value: this.config.diskThickness },
      uMorphologyMode: { value: morphologyToMode(this.config.morphology) },
      uDustOpacity: { value: this.dustEnabled ? this.config.dustOpacity : 0.0 },
      uInfraredBlend: { value: this.config.infraredBlend },
      uSplitX: { value: this.splitX },
      uViewportWidth: { value: this.renderer ? this.renderer.domElement.width : 1280 },
      uDiskMap: { value: this.diskMapRT?.texture ?? null },
      uHasVertexDiskMap: {
        value: this.diskMapRT && this.capabilities.supportsVertexTextures ? 1.0 : 0.0,
      },
      uInvMapDiameter: { value: 1.0 / (Math.max(this.config.galaxyRadius, 1) * 2.16) },
    };
  }

  public rebuildGalaxyGeometry(): void {
    if (!this.observatoryGroup || !this.scene) return;
    this.updateDiskMap(false);

    const requestId = ++this.galaxyBuildRequestId;
    if (typeof Worker !== 'undefined') {
      try {
        if (!this.galaxyWorker) {
          this.galaxyWorker = new Worker(
            new URL('../workers/galaxyWorker.ts', import.meta.url),
            { type: 'module' }
          );
          this.galaxyWorker.onmessage = (event: MessageEvent<GalaxyWorkerResponse>) => {
            const msg = event.data;
            if (msg.type === 'generated' && msg.requestId === this.galaxyBuildRequestId) {
              this.applyGeneratedGalaxyData(msg.data);
            }
          };
          this.galaxyWorker.onerror = () => {
            this.galaxyWorker?.terminate();
            this.galaxyWorker = null;
            this.applyGeneratedGalaxyData(generateGalaxyData(this.config));
          };
        }
        // Hide prior galaxy particles cleanly when morphology swaps while off-thread build runs (~40ms)
        for (const obj of [this.starPoints, this.nebulaPoints, this.dustPoints]) {
          if (obj) obj.visible = false;
        }
        const req: GalaxyWorkerRequest = {
          type: 'generate',
          requestId,
          config: { ...this.config },
        };
        this.galaxyWorker.postMessage(req);
        return;
      } catch {
        this.galaxyWorker = null;
      }
    }

    this.applyGeneratedGalaxyData(generateGalaxyData(this.config));
  }

  private applyGeneratedGalaxyData(data: GeneratedGalaxyData): void {
    if (!this.observatoryGroup || !this.scene || this.disposed) return;

    this.generatedData = data;

    for (const obj of [
      this.starPoints,
      this.nebulaPoints,
      this.dustPoints,
      this.bgPoints,
      this.distantGalaxyPoints,
    ]) {
      if (obj) {
        obj.parent?.remove(obj);
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    }

    // 0. Hubble Deep Field Distant Background Galaxies (shared by Observatory & Merger modes)
    const dgGeo = new THREE.BufferGeometry();
    dgGeo.setAttribute('position', new THREE.BufferAttribute(data.distantGalaxies.position, 3));
    dgGeo.setAttribute('aColor', new THREE.BufferAttribute(data.distantGalaxies.color, 3));
    dgGeo.setAttribute('aSize', new THREE.BufferAttribute(data.distantGalaxies.size, 1));
    dgGeo.setAttribute('aTilt', new THREE.BufferAttribute(data.distantGalaxies.tilt, 1));
    dgGeo.setAttribute('aAxisRatio', new THREE.BufferAttribute(data.distantGalaxies.axisRatio, 1));
    dgGeo.setAttribute('aKind', new THREE.BufferAttribute(data.distantGalaxies.kind, 1));
    this.distantGalaxyMat = new THREE.ShaderMaterial({
      vertexShader: DISTANT_GALAXY_VERTEX_SHADER,
      fragmentShader: DISTANT_GALAXY_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: this.renderer.getPixelRatio() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.distantGalaxyPoints = new THREE.Points(dgGeo, this.distantGalaxyMat);
    this.distantGalaxyPoints.renderOrder = -5;
    this.distantGalaxyPoints.frustumCulled = false;
    this.scene.add(this.distantGalaxyPoints);

    // 1. Deep-Field Background Stars (shared by Observatory & Merger modes)
    const bgGeo = new THREE.BufferGeometry();
    bgGeo.setAttribute('position', new THREE.BufferAttribute(data.background.position, 3));
    bgGeo.setAttribute('aColor', new THREE.BufferAttribute(data.background.color, 3));
    bgGeo.setAttribute('aSize', new THREE.BufferAttribute(data.background.size, 1));
    bgGeo.setAttribute('aTwinkle', new THREE.BufferAttribute(data.background.twinkle, 1));
    bgGeo.setAttribute('aSpike', new THREE.BufferAttribute(data.background.spike, 1));
    this.bgMaterial = new THREE.ShaderMaterial({
      vertexShader: BACKGROUND_VERTEX_SHADER,
      fragmentShader: BACKGROUND_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: this.visualTime },
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uInfraredBlend: { value: this.config.infraredBlend },
        uSplitX: { value: this.splitX },
        uViewportWidth: { value: this.renderer.domElement.width },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.bgPoints = new THREE.Points(bgGeo, this.bgMaterial);
    this.bgPoints.renderOrder = 0;
    this.bgPoints.frustumCulled = false;
    this.scene.add(this.bgPoints);

    const scaleProfile = this.getObservatoryScaleProfile();

    // 2. Volumetric Nebulae & H-II / O-III Nurseries
    const nebulaGeo = buildParticleGeometry(data.nebulae);
    this.nebulaMaterial = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERTEX_SHADER,
      fragmentShader: NEBULA_FRAGMENT_SHADER,
      uniforms: this.createOrbitalUniforms(
        scaleProfile.nebulaPointScale,
        this.config.nebulaIntensity * scaleProfile.nebulaBrightnessMult
      ),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.nebulaPoints = new THREE.Points(nebulaGeo, this.nebulaMaterial);
    this.nebulaPoints.renderOrder = 2;
    this.nebulaPoints.frustumCulled = false;
    this.nebulaPoints.visible = this.nebulaEnabled;
    this.observatoryGroup.add(this.nebulaPoints);

    // 3. Stars (with exact ray-midplane Beer-Lambert dust extinction)
    const starGeo = buildParticleGeometry(data.stars);
    this.starMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: this.createOrbitalUniforms(
        scaleProfile.starPointScale,
        scaleProfile.starBrightnessScale
      ),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMaterial);
    this.starPoints.renderOrder = 3;
    this.starPoints.frustumCulled = false;
    this.observatoryGroup.add(this.starPoints);

    // 4. Optional fine dust sprite buffer (empty when volumetric Beer-Lambert dust is active)
    if (data.dust.count > 0) {
      const dustGeo = buildParticleGeometry(data.dust);
      this.dustMaterial = new THREE.ShaderMaterial({
        vertexShader: DUST_VERTEX_SHADER,
        fragmentShader: DUST_FRAGMENT_SHADER,
        uniforms: this.createOrbitalUniforms(1.0, this.config.dustOpacity),
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.NormalBlending,
      });
      this.dustPoints = new THREE.Points(dustGeo, this.dustMaterial);
      this.dustPoints.renderOrder = 4;
      this.dustPoints.frustumCulled = false;
      this.dustPoints.visible = this.dustEnabled;
      this.observatoryGroup.add(this.dustPoints);
    } else {
      this.dustPoints = null;
      this.dustMaterial = null;
    }

    this.updateVolumetricBounds();
    this.updateBlackHoleScale();
    this.envCubeDirty = true;
    this.syncUniforms();
    this.emitTelemetryNow();
  }

  private updateEnvCubemap(): void {
    if (
      !this.renderer ||
      !this.cubeCamera ||
      !this.cubeRenderTarget ||
      !this.blackHoleGroup ||
      this.mode !== 'observatory' ||
      this.contextLost
    ) {
      return;
    }

    const prevBhVisible = this.blackHoleGroup.visible;
    const prevNebulaVisible = this.nebulaPoints?.visible ?? true;
    const prevDustVisible = this.dustPoints?.visible ?? false;
    const prevVolVisible = this.galaxyVolumeMesh?.visible ?? true;
    const prevPr = this.renderer.getPixelRatio();
    const prevCoreExp = Number(this.starMaterial?.uniforms.uCoreExposure?.value ?? 1.0);
    const prevStarScale = Number(this.starMaterial?.uniforms.uPointScale?.value ?? 1.0);
    const prevStarBright = Number(this.starMaterial?.uniforms.uBrightnessScale?.value ?? 0.72);

    // Capture crisp pinpoint starfield + deep-space dome + distant galaxies ONLY (no dust/haze blobs)
    this.blackHoleGroup.visible = false;
    if (this.nebulaPoints) this.nebulaPoints.visible = false;
    if (this.dustPoints) this.dustPoints.visible = false;
    if (this.galaxyVolumeMesh) this.galaxyVolumeMesh.visible = false;
    setUniform(this.starMaterial, 'uCoreExposure', 0.45);
    setUniform(this.starMaterial, 'uPointScale', 0.42);
    setUniform(this.starMaterial, 'uBrightnessScale', 0.48);
    setUniform(this.starMaterial, 'uPixelRatio', 1.0);
    setUniform(this.bgMaterial, 'uPixelRatio', 1.0);
    setUniform(this.distantGalaxyMat, 'uPixelRatio', 1.0);

    this.cubeCamera.update(this.renderer, this.scene);

    // Restore live view uniforms & visibility
    setUniform(this.starMaterial, 'uCoreExposure', prevCoreExp);
    setUniform(this.starMaterial, 'uPointScale', prevStarScale);
    setUniform(this.starMaterial, 'uBrightnessScale', prevStarBright);
    for (const mat of [
      this.starMaterial,
      this.nebulaMaterial,
      this.dustMaterial,
      this.bgMaterial,
      this.distantGalaxyMat,
    ]) {
      setUniform(mat, 'uPixelRatio', prevPr);
    }
    if (this.nebulaPoints) this.nebulaPoints.visible = prevNebulaVisible;
    if (this.dustPoints) this.dustPoints.visible = prevDustVisible;
    if (this.galaxyVolumeMesh) this.galaxyVolumeMesh.visible = prevVolVisible;
    this.blackHoleGroup.visible = prevBhVisible;

    setUniform(this.blackHoleMat, 'uGalaxyEnvCube', this.cubeRenderTarget.texture);
    setUniform(this.blackHoleMat, 'uHasEnvCube', 1.0);
    this.envCubeDirty = false;
  }

  // --- Cosmos Phenomena Mode (Traversable Wormhole + Binary Black Hole Merger) ---

  private ensureWormholeSkyCube(force = false): void {
    if (!this.renderer || this.contextLost) return;
    if (this.wormholeSkyCubeRT && !force) return;

    const skyRes = this.capabilities.isMobileDevice ? 512 : 768;
    const rtType = this.capabilities.supportsHalfFloatRenderTarget
      ? THREE.HalfFloatType
      : THREE.UnsignedByteType;

    if (!this.wormholeSkyCubeRT) {
      this.wormholeSkyCubeRT = new THREE.WebGLCubeRenderTarget(skyRes, {
        type: rtType,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
    }

    const bakeScene = new THREE.Scene();
    const bakeGeo = new THREE.SphereGeometry(10, 24, 16);
    const bakeMat = new THREE.ShaderMaterial({
      vertexShader: DEEP_SPACE_DOME_VERTEX_SHADER,
      fragmentShader: WORMHOLE_UNIVERSE_B_FRAGMENT_SHADER,
      uniforms: {
        uMobileProfile: { value: this.capabilities.isMobileOrLowEnd ? 1.0 : 0.0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    bakeScene.add(new THREE.Mesh(bakeGeo, bakeMat));

    const bakeCam = new THREE.CubeCamera(0.1, 100, this.wormholeSkyCubeRT);
    const prevTarget = this.renderer.getRenderTarget();
    bakeCam.update(this.renderer, bakeScene);
    this.renderer.setRenderTarget(prevTarget);

    bakeGeo.dispose();
    bakeMat.dispose();

    setUniform(this.wormholeMat, 'uUniverseBCube', this.wormholeSkyCubeRT.texture);
  }

  private syncCosmosSkyDome(): void {
    if (!this.deepSpaceMat) return;
    const isMultiverse =
      this.mode === 'cosmos' && this.cosmosScenario === 'multiverse';
    const showUniverseB =
      this.mode === 'cosmos' &&
      this.cosmosScenario === 'wormhole' &&
      this.wormholeSide === -1 &&
      Boolean(this.wormholeSkyCubeRT);
    const hideObsBg =
      isMultiverse ||
      showUniverseB ||
      (this.mode === 'cosmos' && this.cosmosScenario === 'cosmic-void');

    const targetCube = showUniverseB
      ? this.wormholeSkyCubeRT?.texture ?? null
      : this.skyCubeRT?.texture ?? null;
    setUniform(this.deepSpaceMat, 'uSkyCube', targetCube);

    if (this.deepSpaceDome) this.deepSpaceDome.visible = !isMultiverse;
    if (this.bgPoints) this.bgPoints.visible = !hideObsBg;
    if (this.distantGalaxyPoints) this.distantGalaxyPoints.visible = !hideObsBg;
  }

  private ensureMultiverseScene(): void {
    if (this.multiverseScene || !this.cosmosGroup) return;
    this.multiverseScene = new MultiverseScene(
      this.capabilities.isMobileOrLowEnd,
      this.renderer.getPixelRatio(),
      (event) => {
        this.callbacks.onMultiverseEvent?.(event);
      }
    );
    this.cosmosGroup.add(this.multiverseScene.group);
  }

  private ensureSupernovaScene(): void {
    if (this.supernovaScene || !this.cosmosGroup) return;
    this.supernovaScene = new SupernovaScene({
      isMobile: this.capabilities.isMobileOrLowEnd,
      pixelRatio: this.renderer.getPixelRatio(),
      onAudioEvent: (event) => {
        this.callbacks.onSupernovaEvent?.(event);
      },
    });
    this.supernovaScene.setSettings({
      blastEnergy: this.supernovaBlastEnergy,
      pulsarHz: this.supernovaPulsarHz,
      filamentGain: this.supernovaFilamentGain,
    });
    this.cosmosGroup.add(this.supernovaScene.group);
  }

  private ensureScaleDiveScene(): void {
    if (this.scaleDiveScene || !this.cosmosGroup) return;
    this.scaleDiveScene = new ScaleDiveScene({
      isMobile: this.capabilities.isMobileOrLowEnd,
      pixelRatio: this.renderer.getPixelRatio(),
    });
    this.cosmosGroup.add(this.scaleDiveScene.group);
  }

  private ensureCosmicVoidScene(): void {
    if (this.cosmicVoidPoints || !this.cosmosGroup) return;
    const totalCount = this.capabilities.isMobileOrLowEnd ? 16_000 : 26_000;
    const data = generateCosmicVoidField(totalCount);
    this.cosmicVoidData = data;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(data.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(data.sizes, 1));
    geo.setAttribute('aBrightness', new THREE.BufferAttribute(data.brightness, 1));
    geo.setAttribute('aIsVoid', new THREE.BufferAttribute(data.isVoidGalaxy, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 120);

    this.cosmicVoidMat = new THREE.ShaderMaterial({
      vertexShader: COSMIC_VOID_VERTEX_SHADER,
      fragmentShader: COSMIC_VOID_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uLambda: { value: this.voidLambda },
        uTime: { value: this.visualTime },
        uVoidDepth: { value: this.voidDepth },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.cosmicVoidPoints = new THREE.Points(geo, this.cosmicVoidMat);
    this.cosmicVoidPoints.renderOrder = 3;
    this.cosmicVoidPoints.frustumCulled = false;
    this.cosmicVoidPoints.visible = false;
    this.cosmosGroup.add(this.cosmicVoidPoints);

    // Glowing translucent IllustrisTNG-style crossed 3D dark-matter filament ribbons
    const filGeo = new THREE.BufferGeometry();
    filGeo.setAttribute('position', new THREE.BufferAttribute(data.filamentRibbonPositions, 3));
    filGeo.setAttribute('aColor', new THREE.BufferAttribute(data.filamentRibbonColors, 3));
    filGeo.setAttribute('aAcross', new THREE.BufferAttribute(data.filamentRibbonAcross, 1));
    filGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 120);

    this.cosmicVoidFilamentMat = new THREE.ShaderMaterial({
      vertexShader: COSMIC_WEB_FILAMENT_VERTEX_SHADER,
      fragmentShader: COSMIC_WEB_FILAMENT_FRAGMENT_SHADER,
      uniforms: {
        uLambda: { value: this.voidLambda },
        uTime: { value: this.visualTime },
        uVoidDepth: { value: this.voidDepth },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.cosmicVoidFilaments = new THREE.Mesh(filGeo, this.cosmicVoidFilamentMat);
    this.cosmicVoidFilaments.renderOrder = 2;
    this.cosmicVoidFilaments.frustumCulled = false;
    this.cosmicVoidFilaments.visible = false;
    this.cosmosGroup.add(this.cosmicVoidFilaments);
  }

  private ensureTdeScene(): void {
    if (!this.cosmosGroup) return;
    if (!this.tdeBhSphere) {
      const sphereGeo = new THREE.SphereGeometry(1, 36, 24);
      this.tdeBhMat = new THREE.ShaderMaterial({
        vertexShader: COSMOS_RAYMARCH_VERTEX_SHADER,
        fragmentShader: TDE_BH_FRAGMENT_SHADER,
        uniforms: {
          uSkyCube: { value: this.skyCubeRT?.texture ?? null },
          uSchwarzschildR: { value: 1.05 * this.tdeBhMass },
          uBoundRadius: { value: 9.0 },
          uMaxSteps: { value: this.capabilities.isMobileOrLowEnd ? 36.0 : 48.0 },
          uTime: { value: this.visualTime },
          uFlareProgress: { value: 0.0 },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.BackSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendEquation: THREE.AddEquation,
      });
      this.tdeBhSphere = new THREE.Mesh(sphereGeo, this.tdeBhMat);
      this.tdeBhSphere.scale.setScalar(9.0);
      this.tdeBhSphere.renderOrder = 9;
      this.tdeBhSphere.frustumCulled = false;
      this.tdeBhSphere.visible = false;
      this.cosmosGroup.add(this.tdeBhSphere);
    }

    if (!this.tdePlungeStarMesh) {
      const starGeo = new THREE.SphereGeometry(1.42, 28, 20);
      this.tdePlungeStarMat = new THREE.ShaderMaterial({
        vertexShader: TDE_PLUNGE_STAR_VERTEX_SHADER,
        fragmentShader: TDE_PLUNGE_STAR_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: this.visualTime },
          uOpacity: { value: 1.0 },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.NormalBlending,
      });
      this.tdePlungeStarMesh = new THREE.Mesh(starGeo, this.tdePlungeStarMat);
      this.tdePlungeStarMesh.renderOrder = 11;
      this.tdePlungeStarMesh.frustumCulled = false;
      this.tdePlungeStarMesh.visible = false;
      this.cosmosGroup.add(this.tdePlungeStarMesh);
    }

    if (!this.tdePoints) {
      const count = this.capabilities.isMobileOrLowEnd ? 7_500 : 11_000;
      const tde = createTdeSimulation({
        particleCount: count,
        bhMass: this.tdeBhMass,
        impactFactor: this.tdeImpact,
      });
      this.tdeState = tde;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(tde.positions, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(tde.colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(tde.sizes, 1));
      geo.setAttribute('aHeat', new THREE.BufferAttribute(tde.heatValues, 1));
      geo.setAttribute('aVel', new THREE.BufferAttribute(tde.velocities, 3));
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 80);

      this.tdeMat = new THREE.ShaderMaterial({
        vertexShader: TDE_STAR_VERTEX_SHADER,
        fragmentShader: TDE_STAR_FRAGMENT_SHADER,
        uniforms: {
          uPixelRatio: { value: this.renderer.getPixelRatio() },
          uSchwarzschildR: { value: tde.schwarzschildR },
        },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
      });
      this.tdePoints = new THREE.Points(geo, this.tdeMat);
      this.tdePoints.renderOrder = 10;
      this.tdePoints.frustumCulled = false;
      this.tdePoints.visible = false;
      this.cosmosGroup.add(this.tdePoints);
    }
  }

  private buildCosmosSceneObjects(): void {
    if (!this.cosmosGroup) return;
    const sphereGeo = new THREE.SphereGeometry(1, 48, 32);

    this.wormholeMat = new THREE.ShaderMaterial({
      vertexShader: COSMOS_RAYMARCH_VERTEX_SHADER,
      fragmentShader: WORMHOLE_RAYMARCH_FRAGMENT_SHADER,
      uniforms: {
        uUniverseACube: { value: this.skyCubeRT?.texture ?? null },
        uUniverseBCube: { value: null },
        uTime: { value: 0 },
        uThroatRadius: { value: this.wormholeThroatRadius },
        uBoundRadius: { value: 18.0 },
        uLensingStrength: { value: this.wormholeLensing },
        uCameraSide: { value: this.wormholeSide },
        uShowExoticHalo: { value: this.wormholeShowHalo ? 1.0 : 0.0 },
        uMaxSteps: { value: this.capabilities.isMobileOrLowEnd ? 36.0 : 52.0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
    });
    this.wormholeSphere = new THREE.Mesh(sphereGeo, this.wormholeMat);
    this.wormholeSphere.scale.setScalar(18.0);
    this.wormholeSphere.renderOrder = 10;
    this.wormholeSphere.frustumCulled = false;

    this.binaryBhMat = new THREE.ShaderMaterial({
      vertexShader: COSMOS_RAYMARCH_VERTEX_SHADER,
      fragmentShader: BINARY_BH_FRAGMENT_SHADER,
      uniforms: {
        uSkyCube: { value: this.skyCubeRT?.texture ?? null },
        uTime: { value: 0 },
        uCore0Pos: { value: new THREE.Vector3(3.0, 0, 0) },
        uCore1Pos: { value: new THREE.Vector3(-4.5, 0, 0) },
        uRs0: { value: 0.94 },
        uRs1: { value: 0.61 },
        uSeparation: { value: 7.5 },
        uOrbitalAngle: { value: 0.0 },
        uCoalesceProgress: { value: 0.0 },
        uGwWaveAmp: { value: 0.14 },
        uGwWavePhase: { value: 0.0 },
        uGwWaveRadius: { value: 6.0 },
        uContactFlash: { value: 0.0 },
        uDiskIntensity: { value: this.binaryBhDiskIntensity },
        uBoundRadius: { value: 26.0 },
        uMaxSteps: { value: this.capabilities.isMobileOrLowEnd ? 52.0 : 66.0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
    });
    this.binaryBhSphere = new THREE.Mesh(sphereGeo, this.binaryBhMat);
    this.binaryBhSphere.scale.setScalar(26.0);
    this.binaryBhSphere.renderOrder = 10;
    this.binaryBhSphere.frustumCulled = false;
    this.binaryBhSphere.visible = false;

    this.cosmosGroup.add(this.wormholeSphere, this.binaryBhSphere);
  }

  private restoreObservatoryLayerVisibility(): void {
    const showObs = this.mode === 'observatory';
    this.observatoryGroup.visible = showObs;
    if (this.starPoints) this.starPoints.visible = true;
    if (this.nebulaPoints) this.nebulaPoints.visible = this.nebulaEnabled;
    if (this.dustPoints) this.dustPoints.visible = this.dustEnabled;
    if (this.galaxyVolumeMesh) this.galaxyVolumeMesh.visible = true;
    if (this.blackHoleGroup) this.blackHoleGroup.visible = true;
    setUniform(this.galaxyVolumeMat, 'uScaleOpacity', 1.0);
  }

  public setCosmosScenario(scenario: CosmosScenarioId): void {
    this.cosmosScenario = scenario;
    this.wormholePortalAnim = null;
    this.bhShockElapsedSec = null;
    this.flight = null;

    if (this.wormholeSphere) this.wormholeSphere.visible = scenario === 'wormhole';
    if (this.binaryBhSphere) this.binaryBhSphere.visible = scenario === 'bh-merger';
    if (this.cosmicVoidPoints) this.cosmicVoidPoints.visible = scenario === 'cosmic-void';
    if (this.cosmicVoidFilaments) this.cosmicVoidFilaments.visible = scenario === 'cosmic-void';
    if (this.tdePoints) this.tdePoints.visible = scenario === 'tde';
    if (this.tdeBhSphere) this.tdeBhSphere.visible = scenario === 'tde';
    if (this.tdePlungeStarMesh) this.tdePlungeStarMesh.visible = scenario === 'tde';
    if (this.supernovaScene) this.supernovaScene.group.visible = scenario === 'supernova';
    if (this.scaleDiveScene) this.scaleDiveScene.group.visible = scenario === 'scale-dive';
    if (this.multiverseScene) this.multiverseScene.group.visible = scenario === 'multiverse';

    if (scenario !== 'scale-dive') {
      this.restoreObservatoryLayerVisibility();
    }

    if (scenario === 'wormhole') {
      this.ensureWormholeSkyCube();
      this.flyTo([0, 3.6, 15.5], [0, 0, 0], 950);
    } else if (scenario === 'bh-merger') {
      this.restartBinaryBhMerger(false);
      this.flyTo([2.6, 8.8, 21.5], [0, 0, 0], 950);
    } else if (scenario === 'cosmic-void') {
      this.ensureCosmicVoidScene();
      if (this.cosmicVoidPoints) this.cosmicVoidPoints.visible = true;
      if (this.cosmicVoidFilaments) this.cosmicVoidFilaments.visible = true;
      this.flyTo([0, 14.0, 54.0], [0, 0, 0], 1100);
    } else if (scenario === 'tde') {
      this.ensureTdeScene();
      if (this.tdePoints) this.tdePoints.visible = true;
      if (this.tdeBhSphere) this.tdeBhSphere.visible = true;
      if (this.tdePlungeStarMesh) this.tdePlungeStarMesh.visible = true;
      this.restartTdeSimulation(false);
      this.flyTo([4.8, 11.2, 25.0], [0, 0, 0], 950);
    } else if (scenario === 'supernova') {
      this.ensureSupernovaScene();
      if (this.supernovaScene) {
        this.supernovaScene.restart();
        this.supernovaScene.group.visible = true;
      }
      this.flyTo([2.2, 5.4, 24.5], [0, 0, 0], 1000);
    } else if (scenario === 'scale-dive') {
      this.ensureScaleDiveScene();
      if (this.scaleDiveScene) {
        this.scaleDiveScene.reset();
        this.scaleDiveScene.group.visible = true;
      }
      this.controls.target.set(0, 0, 0);
      this.camera.position.set(28, 62, 161);
    } else if (scenario === 'multiverse') {
      this.ensureMultiverseScene();
      if (this.multiverseScene) {
        this.multiverseScene.group.visible = true;
      }
      this.flyTo([4.0, 14.8, 56.5], [0, 0, 0], 1100);
    }

    if (this.controls) {
      this.controls.enableZoom = scenario !== 'scale-dive';
      this.controls.minDistance =
        scenario === 'wormhole'
          ? this.wormholeThroatRadius * 1.72
          : scenario === 'cosmic-void'
            ? 2.2
            : scenario === 'tde'
              ? 8.5
              : scenario === 'supernova'
                ? 3.8
                : scenario === 'scale-dive'
                  ? 3.0
                  : scenario === 'multiverse'
                    ? 3.2
                    : 5.6;
    }
    this.syncCosmosSkyDome();
    this.handleResize();
    this.emitTelemetryNow();
  }

  public toggleMultiverseBetweenBranes(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'multiverse') return;
    this.ensureMultiverseScene();
    if (!this.multiverseScene) return;
    const entering = this.multiverseScene.toggleBetweenBranes();
    if (entering) {
      // Signature wide low-angle 5D corridor shot directly between Brane 0 and Brane +1
      this.flyTo([-14.5, 5.2, 26.5], [5.5, 5.2, -7.5], 1550);
    } else {
      this.flyTo([4.0, 14.8, 56.5], [0, 0, 0], 1250);
    }
    this.emitTelemetryNow();
  }

  public triggerMultiverseCollision(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'multiverse') return;
    this.ensureMultiverseScene();
    if (!this.multiverseScene) return;
    this.multiverseScene.triggerCollision();
    if (this.multiverseScene.isBetweenBranes()) {
      this.flyTo([-10.5, 3.8, 34.0], [2.0, 2.2, -2.0], 1100);
    } else {
      this.flyTo([5.5, 11.2, 54.0], [0, 1.0, 0], 1050);
    }
    this.emitTelemetryNow();
  }

  public triggerMultiverseFracture(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'multiverse') return;
    this.ensureMultiverseScene();
    if (!this.multiverseScene) return;
    this.multiverseScene.triggerTimelineFracture();
    this.flyTo([3.2, 7.2, 46.5], [0, 0, 0], 1050);
    this.emitTelemetryNow();
  }

  public toggleMultiversePhaseSplit(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'multiverse') return;
    this.ensureMultiverseScene();
    if (!this.multiverseScene) return;
    this.multiverseScene.togglePhaseSplit();
    this.flyTo([0.0, 16.5, 52.0], [0, 0, 0], 950);
    this.emitTelemetryNow();
  }

  public resetMultiverse(): void {
    if (!this.multiverseScene) return;
    this.directorTrack = null;
    this.flight = null;
    this.multiverseScene.reset();
    this.flyTo([4.0, 14.8, 56.5], [0, 0, 0], 1000);
    this.emitTelemetryNow();
  }

  public toggleCosmicVoidFlight(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'cosmic-void' || !this.camera) return;
    const inside = this.camera.position.length() < COSMIC_VOID_RADIUS;
    if (inside) {
      this.flyTo([0, 14.0, 54.0], [0, 0, 0], 1650);
    } else {
      this.flyTo([0.6, 1.2, 4.2], [0, 0, 0], 1850);
    }
  }

  public restartTdeSimulation(jumpToTear = false): void {
    const count = this.capabilities.isMobileOrLowEnd ? 7_500 : 11_000;
    const tde = createTdeSimulation({
      particleCount: count,
      bhMass: this.tdeBhMass,
      impactFactor: this.tdeImpact,
    });
    if (jumpToTear) {
      for (let i = 0; i < 125; i++) {
        stepTdeSimulation(tde, 0.02);
      }
    }
    this.tdeState = tde;

    if (this.tdePoints) {
      const geo = this.tdePoints.geometry;
      geo.setAttribute('position', new THREE.BufferAttribute(tde.positions, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(tde.colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(tde.sizes, 1));
      geo.setAttribute('aHeat', new THREE.BufferAttribute(tde.heatValues, 1));
      geo.setAttribute('aVel', new THREE.BufferAttribute(tde.velocities, 3));
    }
    if (this.tdePlungeStarMesh) {
      this.tdeStarDissolved = tde.disrupted || tde.stretchRatio >= 2.5;
      this.tdePlungeStarMesh.position.set(...tde.starCom);
      this.tdePlungeStarMesh.scale.set(1, 1, 1);
      this.tdePlungeStarMesh.quaternion.identity();
      this.tdePlungeStarMesh.visible = !this.tdeStarDissolved;
      setUniform(this.tdePlungeStarMat, 'uOpacity', this.tdeStarDissolved ? 0.0 : 1.0);
    }
    setUniform(this.tdeMat, 'uSchwarzschildR', tde.schwarzschildR);
    setUniform(this.tdeBhMat, 'uSchwarzschildR', tde.schwarzschildR);
    setUniform(this.tdeBhMat, 'uFlareProgress', tde.phase === 'accretion-flare' ? 1.0 : 0.0);
    this.emitTelemetryNow();
  }

  public traverseWormholePortal(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'wormhole' || !this.camera) return;
    this.ensureWormholeSkyCube();
    this.directorTrack = null;
    this.flight = null;

    const camPos = this.camera.position;
    const len = Math.max(camPos.length(), 1e-3);
    const dirSign: 1 | -1 = camPos.z >= 0 ? 1 : -1;
    const startPos = camPos.clone();
    const endPos = new THREE.Vector3(
      -(camPos.x / len) * 6.5,
      clamp(camPos.y * 0.45, -3.5, 4.5),
      -dirSign * 14.2
    );

    this.wormholePortalAnim = {
      elapsedSec: 0,
      durationSec: 3.5,
      switched: false,
      cameraReleased: false,
      dirSign,
      startPos,
      endPos,
    };
  }

  public toggleWormholeUniverse(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'wormhole') return;
    this.ensureWormholeSkyCube();
    this.wormholeSide = this.wormholeSide === 1 ? -1 : 1;
    setUniform(this.wormholeMat, 'uCameraSide', this.wormholeSide);
    this.syncCosmosSkyDome();
    this.handleResize();
    this.emitTelemetryNow();
  }

  public restartBinaryBhMerger(jumpToPlunge = false): void {
    this.binaryBhSimTime = jumpToPlunge ? 11.4 : 0;
    this.binaryBhState = computeBinaryBhMergerState(
      this.binaryBhSimTime,
      this.binaryBhMassRatio,
      1.0
    );
    this.prevBhPhase = this.binaryBhState.phase;
    this.bhShockElapsedSec = null;
    this.syncBinaryBhUniforms();
    this.emitTelemetryNow();
  }

  public triggerSupernovaDetonation(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'supernova') return;
    this.ensureSupernovaScene();
    this.bhShockElapsedSec = null;
    this.supernovaScene?.detonateNow();
    this.emitTelemetryNow();
  }

  public jumpToSupernovaPulsar(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'supernova') return;
    this.ensureSupernovaScene();
    this.bhShockElapsedSec = null;
    this.supernovaScene?.jumpToPulsar();
    this.flyTo([2.4, 5.8, 22.0], [0, 0, 0], 950);
    this.emitTelemetryNow();
  }

  public restartSupernova(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'supernova') return;
    this.ensureSupernovaScene();
    this.bhShockElapsedSec = null;
    this.supernovaScene?.restart();
    this.flyTo([2.2, 5.4, 24.5], [0, 0, 0], 900);
    this.emitTelemetryNow();
  }

  public setScaleDiveTarget(target: ScaleDiveTargetId): void {
    this.ensureScaleDiveScene();
    this.scaleDiveScene?.setTarget(target);
    this.emitTelemetryNow();
  }

  public setScaleDiveProgress(progress: number): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'scale-dive') return;
    this.ensureScaleDiveScene();
    this.scaleDiveScene?.setProgress(progress);
    this.emitTelemetryNow();
  }

  public toggleScaleDiveAutoPlay(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'scale-dive') return;
    this.ensureScaleDiveScene();
    if (!this.scaleDiveScene) return;
    this.scaleDiveScene.setAutoPlay(!this.scaleDiveScene.isAutoPlaying());
    this.emitTelemetryNow();
  }

  public resetScaleDive(): void {
    if (this.mode !== 'cosmos' || this.cosmosScenario !== 'scale-dive') return;
    this.ensureScaleDiveScene();
    this.scaleDiveScene?.reset();
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(28, 62, 161);
    this.emitTelemetryNow();
  }

  public updateCosmosSettings(options: {
    throatRadius?: number;
    wormholeLensing?: number;
    wormholeShowHalo?: boolean;
    massRatio?: number;
    bhSpeed?: number;
    bhDiskIntensity?: number;
    voidLambda?: number;
    voidDepth?: number;
    tdeBhMass?: number;
    tdeImpact?: number;
    tdeSpeed?: number;
    supernovaEnergy?: number;
    supernovaPulsarHz?: number;
    supernovaFilaments?: number;
  }): void {
    if (options.throatRadius !== undefined) {
      this.wormholeThroatRadius = clamp(options.throatRadius, 1.8, 5.2);
      setUniform(this.wormholeMat, 'uThroatRadius', this.wormholeThroatRadius);
      if (this.controls && this.mode === 'cosmos' && this.cosmosScenario === 'wormhole') {
        this.controls.minDistance = this.wormholeThroatRadius * 1.72;
      }
    }
    if (options.wormholeLensing !== undefined) {
      this.wormholeLensing = clamp(options.wormholeLensing, 0.35, 1.65);
      setUniform(this.wormholeMat, 'uLensingStrength', this.wormholeLensing);
    }
    if (options.wormholeShowHalo !== undefined) {
      this.wormholeShowHalo = options.wormholeShowHalo;
      setUniform(this.wormholeMat, 'uShowExoticHalo', this.wormholeShowHalo ? 1.0 : 0.0);
    }
    if (options.massRatio !== undefined) {
      this.binaryBhMassRatio = clamp(options.massRatio, 0.25, 1.0);
    }
    if (options.bhSpeed !== undefined) {
      this.binaryBhSpeed = clamp(options.bhSpeed, 0.3, 2.5);
    }
    if (options.bhDiskIntensity !== undefined) {
      this.binaryBhDiskIntensity = clamp(options.bhDiskIntensity, 0.3, 2.0);
      setUniform(this.binaryBhMat, 'uDiskIntensity', this.binaryBhDiskIntensity);
    }
    if (options.voidLambda !== undefined) {
      this.voidLambda = clamp(options.voidLambda, 0.0, 1.5);
      setUniform(this.cosmicVoidMat, 'uLambda', this.voidLambda);
      setUniform(this.cosmicVoidFilamentMat, 'uLambda', this.voidLambda);
    }
    if (options.voidDepth !== undefined) {
      this.voidDepth = clamp(options.voidDepth, 0.0, 1.0);
      setUniform(this.cosmicVoidMat, 'uVoidDepth', this.voidDepth);
      setUniform(this.cosmicVoidFilamentMat, 'uVoidDepth', this.voidDepth);
    }
    let rebuildTde = false;
    if (options.tdeBhMass !== undefined) {
      this.tdeBhMass = clamp(options.tdeBhMass, 0.6, 1.8);
      rebuildTde = true;
    }
    if (options.tdeImpact !== undefined) {
      this.tdeImpact = clamp(options.tdeImpact, 0.35, 1.1);
      rebuildTde = true;
    }
    if (options.tdeSpeed !== undefined) {
      this.tdeSpeed = clamp(options.tdeSpeed, 0.3, 2.4);
    }
    if (rebuildTde && this.mode === 'cosmos' && this.cosmosScenario === 'tde') {
      this.restartTdeSimulation(false);
    }
    if (options.supernovaEnergy !== undefined) {
      this.supernovaBlastEnergy = clamp(options.supernovaEnergy, 0.6, 1.8);
    }
    if (options.supernovaPulsarHz !== undefined) {
      this.supernovaPulsarHz = clamp(options.supernovaPulsarHz, 0.5, 120.0);
    }
    if (options.supernovaFilaments !== undefined) {
      this.supernovaFilamentGain = clamp(options.supernovaFilaments, 0.4, 1.6);
    }
    if (
      options.supernovaEnergy !== undefined ||
      options.supernovaPulsarHz !== undefined ||
      options.supernovaFilaments !== undefined
    ) {
      this.supernovaScene?.setSettings({
        blastEnergy: this.supernovaBlastEnergy,
        pulsarHz: this.supernovaPulsarHz,
        filamentGain: this.supernovaFilamentGain,
      });
    }
  }

  private syncBinaryBhUniforms(): void {
    if (!this.binaryBhMat) return;
    const s = this.binaryBhState;
    (this.binaryBhMat.uniforms.uCore0Pos?.value as THREE.Vector3 | undefined)?.set(...s.core0Pos);
    (this.binaryBhMat.uniforms.uCore1Pos?.value as THREE.Vector3 | undefined)?.set(...s.core1Pos);
    setUniform(this.binaryBhMat, 'uRs0', s.rs0);
    setUniform(this.binaryBhMat, 'uRs1', s.rs1);
    setUniform(this.binaryBhMat, 'uSeparation', Math.hypot(s.core0Pos[0] - s.core1Pos[0], s.core0Pos[2] - s.core1Pos[2]));
    setUniform(this.binaryBhMat, 'uOrbitalAngle', s.orbitalAngleRad);
    setUniform(this.binaryBhMat, 'uCoalesceProgress', s.coalesceProgress);
    setUniform(this.binaryBhMat, 'uGwWaveAmp', s.gwWaveAmp);
    setUniform(this.binaryBhMat, 'uGwWavePhase', s.gwWavePhase);
    setUniform(this.binaryBhMat, 'uGwWaveRadius', s.gwWaveRadius);
    setUniform(this.binaryBhMat, 'uContactFlash', s.contactFlash);
  }

  // --- Milestone 1: Merger Sandbox Mode Management ---

  public setSimulationMode(
    mode: SimulationMode,
    scenario?: MergerScenarioId,
    cosmosScenario?: CosmosScenarioId
  ): void {
    this.mode = mode;
    if (scenario) {
      this.sandboxScenario = scenario;
    }
    if (cosmosScenario) {
      this.cosmosScenario = cosmosScenario;
    }

    this.observatoryGroup.visible = mode === 'observatory';
    this.sandboxGroup.visible = mode === 'merger';
    this.cosmosGroup.visible = mode === 'cosmos';
    if (mode !== 'cosmos') {
      this.restoreObservatoryLayerVisibility();
      if (this.controls) this.controls.enableZoom = true;
    }
    this.setRogueLaunchArmed(false);
    this.wormholePortalAnim = null;
    this.bhShockElapsedSec = null;

    if (mode === 'merger') {
      if (this.controls) this.controls.minDistance = 1.8;
      this.syncCosmosSkyDome();
      this.initMergerSimulation(this.sandboxScenario);
      this.flyTo([0, 56, 84], [0, 0, 0], 1100);
    } else if (mode === 'cosmos') {
      this.setCosmosScenario(this.cosmosScenario);
    } else {
      if (this.controls) {
        this.controls.minDistance = Math.max(2.6, 5.2 * clamp(this.config.blackHoleMass, 0.3, 3.0));
      }
      this.syncCosmosSkyDome();
      this.envCubeDirty = true;
      this.handleResize();
    }
    this.emitLandmarksNow();
    this.emitTelemetryNow();
  }

  public initMergerSimulation(scenario: MergerScenarioId): void {
    this.sandboxScenario = scenario;
    this.sandboxSimTime = 0;
    this.sandboxHistoryMinTime = 0;
    this.sandboxHistoryMaxTime = 0;
    this.sandboxRogueCount = 0;
    this.sandboxGalaxyCount = scenario === 'solo-sandbox' ? 1 : 2;
    this.sandboxAccumulator = 0;
    this.fallbackStepsSinceRecord = 0;
    this.mergerPhaseTracker = createMergerPhaseTracker(
      scenario === 'm51-flyby' ? 42.4 : scenario === 'solo-sandbox' ? 0 : 46.8
    );
    this.updateRogueMarkers([]);

    if (this.nbodyWorker) {
      this.nbodyWorker.terminate();
      this.nbodyWorker = null;
      this.workerBusy = false;
    }
    this.sandboxSparePosShockBuffer = null;
    this.sandboxPosShockInterleaved = null;
    this.fallbackSandbox = null;
    this.fallbackHistory = null;

    const maxHistoryFrames = this.capabilities.isMobileOrLowEnd ? 90 : 140;

    if (typeof Worker !== 'undefined') {
      try {
        this.nbodyWorker = new Worker(
          new URL('../workers/nbodyWorker.ts', import.meta.url),
          { type: 'module' }
        );
        this.nbodyWorker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
          this.handleWorkerMessage(event.data);
        };
        this.nbodyWorker.onerror = () => {
          // Graceful main-thread fallback if Worker fails
          this.nbodyWorker?.terminate();
          this.nbodyWorker = null;
          this.initMainThreadFallbackSandbox(scenario);
        };
        const msg: WorkerInboundMessage = {
          type: 'init',
          scenario,
          starCount: this.sandboxStarCount,
          darkMatterHalo: this.config.darkMatterHalo,
          blackHoleMass: this.config.blackHoleMass,
          seed: this.config.seed,
          maxHistoryFrames,
        };
        this.nbodyWorker.postMessage(msg);
        return;
      } catch {
        this.nbodyWorker = null;
      }
    }

    this.initMainThreadFallbackSandbox(scenario);
  }

  private packSandboxPosShock(
    state: NBodySandboxState,
    dst?: Float32Array
  ): Float32Array {
    const out =
      dst && dst.length === state.starCount * 4
        ? dst
        : new Float32Array(state.starCount * 4);
    const pos = state.positions;
    const shock = state.shock;
    for (let i = 0; i < state.starCount; i++) {
      const o3 = i * 3;
      const o4 = i * 4;
      out[o4] = pos[o3]!;
      out[o4 + 1] = pos[o3 + 1]!;
      out[o4 + 2] = pos[o3 + 2]!;
      out[o4 + 3] = shock[i]!;
    }
    return out;
  }

  private initMainThreadFallbackSandbox(scenario: MergerScenarioId): void {
    this.fallbackSandbox = createMergerSandbox({
      scenario,
      starCount: Math.min(this.sandboxStarCount, 28_000),
      darkMatterHalo: this.config.darkMatterHalo,
      blackHoleMass: this.config.blackHoleMass,
      seed: this.config.seed,
    });
    this.fallbackHistory = new SandboxHistoryBuffer(
      this.capabilities.isMobileOrLowEnd ? 80 : 120
    );
    this.fallbackHistory.reset(this.fallbackSandbox);
    this.fallbackStepsSinceRecord = 0;

    this.mountSandboxPoints(
      this.packSandboxPosShock(this.fallbackSandbox),
      new Float32Array(this.fallbackSandbox.colors),
      new Float32Array(this.fallbackSandbox.sizes),
      new Float32Array(this.fallbackSandbox.brightness),
      new Float32Array(this.fallbackSandbox.particleKind)
    );
    const coreSnaps: SandboxCoreRenderSnapshot[] = this.fallbackSandbox.cores.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      z: c.z,
      massScale: c.massScale,
      tiltX: c.tiltX,
      tiltZ: c.tiltZ,
    }));
    const initSep = computeClosestCoreSeparation(this.fallbackSandbox.cores);
    this.mergerPhaseTracker = createMergerPhaseTracker(initSep);
    this.updateCoreMarkers(coreSnaps);
    this.updateRogueMarkers([]);
    this.emitTelemetryNow();
  }

  private handleWorkerMessage(msg: WorkerOutboundMessage): void {
    if (msg.type === 'initialized' || msg.type === 'rebuild') {
      this.sandboxSparePosShockBuffer = new Float32Array(msg.posShock.length);
      this.mountSandboxPoints(
        msg.posShock,
        msg.colors,
        msg.sizes,
        msg.brightness,
        msg.particleKind
      );
      this.sandboxSimTime = msg.simTime;
      this.sandboxHistoryMinTime = msg.historyMinTime;
      this.sandboxHistoryMaxTime = msg.historyMaxTime;
      if (msg.type === 'initialized') {
        const initSep =
          msg.cores.length >= 2
            ? Math.hypot(
                msg.cores[1]!.x - msg.cores[0]!.x,
                msg.cores[1]!.y - msg.cores[0]!.y,
                msg.cores[1]!.z - msg.cores[0]!.z
              )
            : 0;
        this.mergerPhaseTracker = createMergerPhaseTracker(initSep);
      }
      this.updateCoreMarkers(msg.cores);
      this.updateRogueMarkers(msg.rogues);
      this.sandboxBarycenter.set(...msg.barycenter);
      this.workerBusy = false;
      if (msg.type === 'rebuild' && msg.galaxySpawned) {
        this.callbacks.onSandboxEntitySpawned?.('galaxy', msg.cores.length);
        if (msg.cores.length >= MAX_SANDBOX_CORES && this.sandboxTool === 'galaxy') {
          this.setSandboxTool(null);
        }
      }
      this.emitTelemetryNow();
      return;
    }

    if (msg.type === 'frame') {
      this.workerBusy = false;
      this.sandboxSimTime = msg.simTime;
      this.sandboxHistoryMinTime = msg.historyMinTime;
      this.sandboxHistoryMaxTime = msg.historyMaxTime;
      this.sandboxBarycenter.set(...msg.barycenter);
      this.updateCoreMarkers(msg.cores);
      this.updateRogueMarkers(msg.rogues);

      if (this.sandboxPosShockInterleaved) {
        const oldArray = this.sandboxPosShockInterleaved.array as Float32Array;
        if (oldArray.length === msg.posShock.length) {
          this.sandboxSparePosShockBuffer = oldArray;
        }
        this.sandboxPosShockInterleaved.array = msg.posShock;
        this.sandboxPosShockInterleaved.needsUpdate = true;
      }
    }
  }

  private mountSandboxPoints(
    posShock: Float32Array,
    colors: Float32Array,
    sizes: Float32Array,
    brightness: Float32Array,
    particleKind: Float32Array
  ): void {
    if (this.sandboxPoints) {
      this.sandboxGroup.remove(this.sandboxPoints);
      this.sandboxPoints.geometry.dispose();
      if (Array.isArray(this.sandboxPoints.material)) {
        this.sandboxPoints.material.forEach((m) => m.dispose());
      } else {
        this.sandboxPoints.material.dispose();
      }
    }

    const interleaved = new THREE.InterleavedBuffer(posShock, 4);
    this.sandboxPosShockInterleaved = interleaved;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(interleaved, 3, 0, false));
    geo.setAttribute('aShock', new THREE.InterleavedBufferAttribute(interleaved, 1, 3, false));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
    geo.setAttribute('aKind', new THREE.BufferAttribute(particleKind, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 300);

    this.sandboxMaterial = new THREE.ShaderMaterial({
      vertexShader: SANDBOX_STAR_VERTEX_SHADER,
      fragmentShader: SANDBOX_STAR_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uCore0Pos: { value: this.sandboxCore0Pos.clone() },
        uCore1Pos: { value: this.sandboxCore1Pos.clone() },
        uCoreSep: { value: this.sandboxCoreSep },
        uSimTime: { value: this.sandboxSimTime },
        uInfraredBlend: { value: this.config.infraredBlend },
        uSplitX: { value: this.splitX },
        uViewportWidth: { value: this.renderer.domElement.width },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.sandboxPoints = new THREE.Points(geo, this.sandboxMaterial);
    this.sandboxPoints.renderOrder = 3;
    this.sandboxPoints.frustumCulled = false;
    this.sandboxGroup.add(this.sandboxPoints);
  }

  private updateCoreMarkers(cores: SandboxCoreRenderSnapshot[]): void {
    this.sandboxGalaxyCount = cores.length;
    const c0 = cores[0];
    const c1 = cores[1];
    if (c0) {
      this.sandboxCore0Pos.set(c0.x, c0.y, c0.z);
    } else {
      this.sandboxCore0Pos.set(0, 0, 0);
    }
    if (c1) {
      this.sandboxCore1Pos.set(c1.x, c1.y, c1.z);
    } else {
      this.sandboxCore1Pos.copy(this.sandboxCore0Pos);
    }

    if (cores.length >= 2) {
      let minSep = Infinity;
      for (let i = 0; i < cores.length; i++) {
        const a = cores[i]!;
        for (let j = i + 1; j < cores.length; j++) {
          const b = cores[j]!;
          const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
          if (d < minSep) minSep = d;
        }
      }
      this.sandboxCoreSep = Number.isFinite(minSep) ? minSep : 0;
    } else {
      this.sandboxCoreSep = 0;
    }

    advanceMergerPhaseTracker(
      this.mergerPhaseTracker,
      this.sandboxCoreSep,
      this.sandboxSimTime
    );

    // Grow or shrink volumetric core halo pool cleanly to match 1..4 live galaxies
    while (this.coreMarkers.length < cores.length) {
      const idx = this.coreMarkers.length;
      const spec = cores[idx]!;
      const boundR = 7.2 + spec.massScale * 7.8;
      const bulgeS = 1.9 + spec.massScale * 2.1;
      const created = this.createSandboxCoreHalo(
        boundR,
        bulgeS,
        spec.tiltX,
        spec.tiltZ,
        idx === 0 ? 0.105 : 0.092
      );
      this.coreMarkers.push(created.mesh);
      this.coreHaloMats.push(created.mat);
      this.sandboxGroup.add(created.mesh);
    }

    for (let i = 0; i < this.coreMarkers.length; i++) {
      const mesh = this.coreMarkers[i]!;
      const mat = this.coreHaloMats[i]!;
      const spec = cores[i];
      if (!spec) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const boundR = 7.2 + spec.massScale * 7.8;
      const bulgeS = 1.9 + spec.massScale * 2.1;
      mesh.position.set(spec.x, spec.y, spec.z);
      mesh.scale.setScalar(boundR);
      (mat.uniforms.uCoreCenter?.value as THREE.Vector3 | undefined)?.set(
        spec.x,
        spec.y,
        spec.z
      );
      setUniform(mat, 'uBoundRadius', boundR);
      setUniform(mat, 'uBulgeScale', bulgeS);
      setUniform(mat, 'uInvRotMat', buildTiltInvMatrix3(spec.tiltX, spec.tiltZ));
    }

    if (this.sandboxMaterial) {
      (this.sandboxMaterial.uniforms.uCore0Pos?.value as THREE.Vector3 | undefined)?.copy(
        this.sandboxCore0Pos
      );
      (this.sandboxMaterial.uniforms.uCore1Pos?.value as THREE.Vector3 | undefined)?.copy(
        this.sandboxCore1Pos
      );
      setUniform(this.sandboxMaterial, 'uCoreSep', this.sandboxCoreSep);
      setUniform(this.sandboxMaterial, 'uSimTime', this.sandboxSimTime);
    }
  }

  private createRogueMarkerMesh(kind: RogueBodyKind): THREE.Group {
    const g = new THREE.Group();
    g.userData.kind = kind;
    if (kind === 'rogue-star') {
      const starCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 20, 16),
        new THREE.MeshBasicMaterial({ color: '#e0f2fe' })
      );
      const corona = new THREE.Mesh(
        new THREE.RingGeometry(0.74, 1.28, 32),
        new THREE.MeshBasicMaterial({
          color: '#38bdf8',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        })
      );
      corona.rotation.x = -Math.PI / 2;
      g.add(starCore, corona);
    } else {
      const hole = new THREE.Mesh(
        new THREE.SphereGeometry(0.6, 20, 16),
        new THREE.MeshBasicMaterial({ color: '#000000' })
      );
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 1.08, 32),
        new THREE.MeshBasicMaterial({
          color: '#f59e0b',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      g.add(hole, ring);
    }
    return g;
  }

  private disposeRogueMarkerGroup(child: THREE.Object3D): void {
    child.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }

  private updateRogueMarkers(rogues: SandboxRogueRenderSnapshot[]): void {
    if (!this.rogueMarkerGroup) return;
    this.sandboxRogueCount = rogues.length;

    while (this.rogueMarkerGroup.children.length > rogues.length) {
      const child = this.rogueMarkerGroup.children.pop();
      if (child) this.disposeRogueMarkerGroup(child);
    }

    for (let i = 0; i < rogues.length; i++) {
      const r = rogues[i]!;
      const existing = this.rogueMarkerGroup.children[i];
      if (!existing) {
        this.rogueMarkerGroup.add(this.createRogueMarkerMesh(r.kind));
      } else if (existing.userData.kind !== r.kind) {
        this.rogueMarkerGroup.remove(existing);
        this.disposeRogueMarkerGroup(existing);
        const replacement = this.createRogueMarkerMesh(r.kind);
        this.rogueMarkerGroup.children.splice(i, 0, replacement);
        replacement.parent = this.rogueMarkerGroup;
      }

      const marker = this.rogueMarkerGroup.children[i]!;
      marker.position.set(r.x, r.y, r.z);
      const s =
        r.kind === 'rogue-star'
          ? 0.7 + Math.cbrt(r.mass) * 0.34
          : 0.75 + Math.cbrt(r.mass) * 0.35;
      marker.scale.setScalar(s);
    }
  }

  public setSandboxTool(tool: SandboxToolId | null): void {
    const activeTool = this.mode === 'merger' ? tool : null;
    this.sandboxTool = activeTool;
    this.rogueLaunchArmed = activeTool !== null;
    if (this.controls) {
      this.controls.enabled = !this.rogueLaunchArmed;
    }
    this.canvas.style.cursor = this.rogueLaunchArmed ? 'crosshair' : 'grab';
    if (this.sandboxGridHelper) {
      this.sandboxGridHelper.visible = this.rogueLaunchArmed;
    }
    if (this.rogueLaunchLine) {
      const lineMat = this.rogueLaunchLine.material as THREE.LineBasicMaterial;
      lineMat.color.set(
        activeTool === 'rogue-star'
          ? '#38bdf8'
          : activeTool === 'galaxy'
            ? '#c084fc'
            : '#f59e0b'
      );
    }
    if (this.sandboxAnchorRing) {
      const ringMat = this.sandboxAnchorRing.material as THREE.MeshBasicMaterial;
      ringMat.color.set(
        activeTool === 'rogue-star'
          ? '#38bdf8'
          : activeTool === 'galaxy'
            ? '#c084fc'
            : '#f59e0b'
      );
    }
    if (!this.rogueLaunchArmed) {
      this.rogueDragStart = null;
      if (this.rogueLaunchLine) this.rogueLaunchLine.visible = false;
      if (this.sandboxAnchorRing) this.sandboxAnchorRing.visible = false;
    }
  }

  public setRogueLaunchArmed(armed: boolean): void {
    this.setSandboxTool(armed ? 'black-hole' : null);
  }

  public scrubSandboxHistory(targetMyr: number): void {
    if (this.mode !== 'merger') return;
    const targetTime = clamp(
      targetMyr / SIM_TIME_TO_MYR,
      this.sandboxHistoryMinTime,
      Math.max(this.sandboxHistoryMaxTime, this.sandboxHistoryMinTime)
    );
    this.requestSandboxRewind(targetTime);
  }

  private requestSandboxRewind(targetTime: number): void {
    if (this.nbodyWorker) {
      if (this.workerBusy) return;
      this.workerBusy = true;
      const spare = this.sandboxSparePosShockBuffer;
      this.sandboxSparePosShockBuffer = null;
      if (spare) {
        const msg: WorkerInboundMessage = {
          type: 'rewind',
          targetTime,
          buffer: spare,
        };
        this.nbodyWorker.postMessage(msg, [spare.buffer]);
      } else {
        const msg: WorkerInboundMessage = {
          type: 'rewind',
          targetTime,
        };
        this.nbodyWorker.postMessage(msg);
      }
      return;
    }

    if (this.fallbackSandbox && this.fallbackHistory) {
      const res = this.fallbackHistory.restoreAtTime(targetTime, this.fallbackSandbox);
      const range = this.fallbackHistory.getTimeRange();
      this.sandboxSimTime = this.fallbackSandbox.simTime;
      this.sandboxHistoryMinTime = range.minTime;
      this.sandboxHistoryMaxTime = range.maxTime;
      this.sandboxBarycenter.set(...getBarycenter(this.fallbackSandbox));
      this.updateCoreMarkers(
        this.fallbackSandbox.cores.map((c) => ({
          id: c.id,
          x: c.x,
          y: c.y,
          z: c.z,
          massScale: c.massScale,
          tiltX: c.tiltX,
          tiltZ: c.tiltZ,
        }))
      );
      this.updateRogueMarkers(
        this.fallbackSandbox.rogues.map((r) => ({
          x: r.x,
          y: r.y,
          z: r.z,
          mass: r.mass,
          kind: r.kind,
        }))
      );
      if (res.topologyChanged) {
        this.mountSandboxPoints(
          this.packSandboxPosShock(this.fallbackSandbox),
          new Float32Array(this.fallbackSandbox.colors),
          new Float32Array(this.fallbackSandbox.sizes),
          new Float32Array(this.fallbackSandbox.brightness),
          new Float32Array(this.fallbackSandbox.particleKind)
        );
      } else if (this.sandboxPosShockInterleaved) {
        this.packSandboxPosShock(
          this.fallbackSandbox,
          this.sandboxPosShockInterleaved.array as Float32Array
        );
        this.sandboxPosShockInterleaved.needsUpdate = true;
      }
      this.emitTelemetryNow();
    }
  }

  private getGalacticPlaneHit(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.galacticPlane, out) ? out : null;
  }

  private spawnSandboxVector(start: THREE.Vector3, end: THREE.Vector3): void {
    const tool: SandboxToolId = this.sandboxTool ?? 'black-hole';
    const delta = end.clone().sub(start);
    const dragLen = delta.length();
    const vel =
      dragLen > 1.5
        ? delta
            .multiplyScalar(tool === 'galaxy' ? 0.24 : 0.32)
            .clampLength(1.6, tool === 'galaxy' ? 9.5 : 13.5)
        : start.clone().negate().normalize().multiplyScalar(tool === 'galaxy' ? 4.4 : 6.5);

    if (tool === 'galaxy') {
      const seed = Math.floor(100_000 + Math.random() * 899_999);
      if (this.nbodyWorker) {
        const msg: WorkerInboundMessage = {
          type: 'spawnGalaxy',
          x: start.x,
          y: start.y,
          z: start.z,
          vx: vel.x,
          vy: vel.y,
          vz: vel.z,
          blackHoleMass: this.config.blackHoleMass,
          seed,
        };
        this.nbodyWorker.postMessage(msg);
      } else if (this.fallbackSandbox) {
        this.fallbackHistory?.prepareForwardResume(this.fallbackSandbox);
        const added = spawnCustomGalaxy(this.fallbackSandbox, {
          x: start.x,
          y: start.y,
          z: start.z,
          vx: vel.x,
          vy: vel.y,
          vz: vel.z,
          blackHoleMass: this.config.blackHoleMass,
          seed,
        });
        if (added) {
          this.fallbackHistory?.markTopologyChanged(this.fallbackSandbox);
          const range = this.fallbackHistory?.getTimeRange();
          if (range) {
            this.sandboxHistoryMinTime = range.minTime;
            this.sandboxHistoryMaxTime = range.maxTime;
          }
          this.mountSandboxPoints(
            this.packSandboxPosShock(this.fallbackSandbox),
            new Float32Array(this.fallbackSandbox.colors),
            new Float32Array(this.fallbackSandbox.sizes),
            new Float32Array(this.fallbackSandbox.brightness),
            new Float32Array(this.fallbackSandbox.particleKind)
          );
          this.updateCoreMarkers(
            this.fallbackSandbox.cores.map((c) => ({
              id: c.id,
              x: c.x,
              y: c.y,
              z: c.z,
              massScale: c.massScale,
              tiltX: c.tiltX,
              tiltZ: c.tiltZ,
            }))
          );
          this.callbacks.onSandboxEntitySpawned?.('galaxy', this.fallbackSandbox.cores.length);
          if (this.fallbackSandbox.cores.length >= MAX_SANDBOX_CORES) {
            this.setSandboxTool(null);
          }
          this.emitTelemetryNow();
        }
      }
      return;
    }

    const kind: RogueBodyKind = tool === 'rogue-star' ? 'rogue-star' : 'black-hole';
    const mass = kind === 'rogue-star' ? 1.85 : 4.8;
    if (this.nbodyWorker) {
      const msg: WorkerInboundMessage = {
        type: 'spawnRogue',
        x: start.x,
        y: start.y,
        z: start.z,
        vx: vel.x,
        vy: vel.y,
        vz: vel.z,
        mass,
        kind,
      };
      this.nbodyWorker.postMessage(msg);
      this.sandboxRogueCount = Math.min(MAX_SANDBOX_ROGUES, this.sandboxRogueCount + 1);
      this.callbacks.onRogueLaunched(this.sandboxRogueCount);
      this.callbacks.onSandboxEntitySpawned?.(tool, this.sandboxRogueCount);
    } else if (this.fallbackSandbox) {
      this.fallbackHistory?.prepareForwardResume(this.fallbackSandbox);
      spawnRogueBody(this.fallbackSandbox, {
        x: start.x,
        y: start.y,
        z: start.z,
        vx: vel.x,
        vy: vel.y,
        vz: vel.z,
        mass,
        kind,
      });
      this.fallbackHistory?.record(this.fallbackSandbox, true);
      this.sandboxRogueCount = this.fallbackSandbox.rogues.length;
      this.updateRogueMarkers(
        this.fallbackSandbox.rogues.map((r) => ({
          x: r.x,
          y: r.y,
          z: r.z,
          mass: r.mass,
          kind: r.kind,
        }))
      );
      this.callbacks.onRogueLaunched(this.sandboxRogueCount);
      this.callbacks.onSandboxEntitySpawned?.(tool, this.sandboxRogueCount);
      this.emitTelemetryNow();
    }
  }

  // --- Event Binding & Context Loss Resilience (Milestone 4) ---

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.rogueLaunchArmed || e.button !== 0) return;
    const hit = this.getGalacticPlaneHit(e.clientX, e.clientY);
    if (!hit) return;
    this.rogueDragStart = hit;
    if (this.rogueLaunchLine) {
      this.rogueLaunchLine.geometry.setFromPoints([hit, hit]);
      this.rogueLaunchLine.visible = true;
    }
    if (this.sandboxAnchorRing) {
      this.sandboxAnchorRing.position.set(hit.x, hit.y + 0.05, hit.z);
      this.sandboxAnchorRing.visible = true;
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.rogueLaunchArmed || !this.rogueDragStart || !this.rogueLaunchLine) return;
    const hit = this.getGalacticPlaneHit(e.clientX, e.clientY);
    if (!hit) return;
    this.rogueLaunchLine.geometry.setFromPoints([this.rogueDragStart, hit]);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.rogueLaunchArmed || !this.rogueDragStart) return;
    const hit = this.getGalacticPlaneHit(e.clientX, e.clientY) ?? this.rogueDragStart.clone();
    this.spawnSandboxVector(this.rogueDragStart, hit);
    this.rogueDragStart = null;
    if (this.rogueLaunchLine) this.rogueLaunchLine.visible = false;
    if (this.sandboxAnchorRing) this.sandboxAnchorRing.visible = false;
  };

  private readonly onWebGLContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.emitTelemetryNow();
  };

  private readonly onWebGLContextRestored = (): void => {
    this.contextLost = false;
    this.bakeDeepSpaceSkyCube();
    if (this.wormholeSkyCubeRT) {
      this.ensureWormholeSkyCube(true);
    }
    this.syncCosmosSkyDome();
    this.updateDiskMap(true);
    this.rebuildGalaxyGeometry();
    this.syncUniforms();
    this.envCubeDirty = true;
    this.handleResize();
    this.emitTelemetryNow();
  };

  private readonly onCanvasWheel = (e: WheelEvent): void => {
    if (
      this.mode !== 'cosmos' ||
      this.cosmosScenario !== 'scale-dive' ||
      this.aboutActive ||
      this.introLocked ||
      !this.scaleDiveScene
    ) {
      return;
    }
    e.preventDefault();
    const clampedDy = clamp(e.deltaY, -160, 160);
    // Scroll down/in zooms deeper toward smaller powers of 10; scroll up/out pulls back toward 100 Mpc
    this.scaleDiveScene.nudgeLogMeters(-clampedDy * 0.0048);
  };

  private bindCanvasEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('wheel', this.onCanvasWheel, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('webglcontextlost', this.onWebGLContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onWebGLContextRestored);
  }

  // --- Configuration, Camera & Director Controls ---

  private syncSandboxStarBudgetForTier(tier: QualityTier): void {
    if (tier === 'eco') {
      this.sandboxStarCount = 18_000;
    } else if (tier === 'balanced' || this.capabilities.isMobileDevice) {
      this.sandboxStarCount = 26_000;
    } else if (tier === 'performance' || this.capabilities.isMobileOrLowEnd) {
      this.sandboxStarCount = 34_000;
    } else {
      this.sandboxStarCount = 48_000;
    }
  }

  private getObservatoryScaleProfile(): {
    starPointScale: number;
    starBrightnessScale: number;
    nebulaPointScale: number;
    nebulaBrightnessMult: number;
  } {
    const tier = tierFromStarCount(this.config.starCount);
    if (tier === 'eco') {
      return {
        starPointScale: 1.24,
        starBrightnessScale: 1.38,
        nebulaPointScale: 0.72,
        nebulaBrightnessMult: 0.62,
      };
    }
    if (tier === 'balanced') {
      return {
        starPointScale: 1.14,
        starBrightnessScale: 1.16,
        nebulaPointScale: 0.80,
        nebulaBrightnessMult: 0.72,
      };
    }
    if (tier === 'performance') {
      return {
        starPointScale: 1.06,
        starBrightnessScale: 1.02,
        nebulaPointScale: 0.86,
        nebulaBrightnessMult: 0.78,
      };
    }
    return {
      starPointScale: 1.0,
      starBrightnessScale: 0.86,
      nebulaPointScale: 0.90,
      nebulaBrightnessMult: 0.82,
    };
  }

  private getVolumetricRaySteps(isInteractiveDragging = false): number {
    const tier = tierFromStarCount(this.config.starCount);
    if (tier === 'eco' || tier === 'balanced') {
      return isInteractiveDragging ? 10.0 : 12.0;
    }
    if (
      isInteractiveDragging ||
      this.capabilities.isMobileOrLowEnd ||
      tier === 'performance'
    ) {
      return 12.0;
    }
    const camDist = this.camera ? this.camera.position.length() : 80;
    return camDist < 28.0 ? 16.0 : 14.0;
  }

  private isHeavyRaymarchActive(coreReveal = this.lastCoreReveal): boolean {
    if (this.mode === 'cosmos') {
      if (this.cosmosScenario === 'scale-dive') {
        return coreReveal > 0.35;
      }
      return (
        this.cosmosScenario !== 'cosmic-void' &&
        this.cosmosScenario !== 'multiverse' &&
        this.cosmosScenario !== 'supernova'
      );
    }
    return (
      this.mode === 'observatory' &&
      (coreReveal > 0.35 || this.config.alwaysShowCore)
    );
  }

  private getBlackHoleMaxSteps(): number {
    const tier = tierFromStarCount(this.config.starCount);
    if (tier === 'eco') return 64.0;
    if (this.capabilities.isMobileOrLowEnd || tier === 'balanced') return 78.0;
    return 94.0;
  }

  public setAutoQualityEnabled(enabled: boolean): void {
    this.autoQuality = enabled;
    this.lowFpsSeconds = 0;
    if (enabled) {
      this.adaptiveResolutionScale = 1.0;
      const targetTier = this.capabilities.recommendedTier;
      const targetCount = QUALITY_PARTICLE_COUNTS[targetTier];
      this.syncSandboxStarBudgetForTier(targetTier);
      if (this.config.starCount !== targetCount) {
        this.config.starCount = targetCount;
        if (this.mode === 'observatory') {
          this.rebuildGalaxyGeometry();
        } else {
          this.initMergerSimulation(this.sandboxScenario);
        }
        this.callbacks.onAutoTierChange(targetTier, '');
      }
      this.handleResize();
    }
    this.syncUniforms();
    this.emitTelemetryNow();
  }

  public updateConfig(nextConfig: GalaxyConfig, requiresRebuild: boolean): void {
    const starCountChanged = nextConfig.starCount !== this.config.starCount;
    this.config = { ...nextConfig };
    if (starCountChanged) {
      this.syncSandboxStarBudgetForTier(tierFromStarCount(this.config.starCount));
      this.adaptiveResolutionScale = 1.0;
      this.handleResize();
      if (this.mode === 'merger') {
        this.initMergerSimulation(this.sandboxScenario);
      }
    }
    if (requiresRebuild) {
      this.rebuildGalaxyGeometry();
    }
    this.updateBlackHoleScale();
    this.syncUniforms();
    this.emitTelemetryNow();

    // Propagate dark matter halo changes live into Merger Sandbox
    if (this.mode === 'merger') {
      if (this.nbodyWorker) {
        const msg: WorkerInboundMessage = {
          type: 'setParams',
          darkMatterHalo: this.config.darkMatterHalo,
          blackHoleMass: this.config.blackHoleMass,
        };
        this.nbodyWorker.postMessage(msg);
      } else if (this.fallbackSandbox) {
        updateSandboxDarkMatter(
          this.fallbackSandbox,
          this.config.darkMatterHalo,
          this.config.blackHoleMass
        );
      }
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.timeScale = paused ? 0 : this.lastNonZeroTimeScale || 1.0;
    this.emitTelemetryNow();
  }

  public setTimeScale(scale: number): void {
    const clamped = clamp(scale, -2.0, 4.0);
    const snapped = Math.abs(clamped) < 0.05 ? 0 : Number(clamped.toFixed(2));
    this.timeScale = snapped;
    this.paused = snapped === 0;
    if (snapped !== 0) {
      this.lastNonZeroTimeScale = snapped;
    }
    this.emitTelemetryNow();
  }

  public setLabelsEnabled(enabled: boolean): void {
    this.labelsEnabled = enabled;
    if (!enabled) {
      this.callbacks.onLandmarks?.([]);
    } else {
      this.emitLandmarksNow();
    }
  }

  public setSpectralSplit(splitX: number | null): void {
    this.splitX = splitX === null ? -1.0 : clamp(splitX, 0.05, 0.95);
    this.syncUniforms();
  }

  public flyToLandmark(landmarkId: string): void {
    if (this.mode !== 'observatory' || !this.camera) return;
    const camDistKpc = this.camera.position.length() * WORLD_TO_KPC;
    const list = getLandmarksForPreset(this.config.presetId, camDistKpc <= 15.5);
    const lm = list.find((item) => item.id === landmarkId);
    if (!lm) return;

    if (lm.isCoreDiveTarget) {
      this.diveToCore();
      return;
    }

    const [wx, wy, wz] = evaluateLandmarkWorldPosition(lm, this.config, this.simTime);
    const rHoriz = Math.hypot(wx, wz);
    const dirX = rHoriz > 0.5 ? wx / rHoriz : 0.55;
    const dirZ = rHoriz > 0.5 ? wz / rHoriz : 0.83;
    const dist = lm.inspectDistance;
    const camPos: [number, number, number] = [
      wx + dirX * dist * 0.72 + -dirZ * dist * 0.35,
      wy + Math.max(4.8, dist * 0.48),
      wz + dirZ * dist * 0.72 + dirX * dist * 0.35,
    ];
    this.flyTo(camPos, [wx, wy, wz], 1200);
  }

  private emitLandmarksNow(): void {
    if (!this.callbacks.onLandmarks) return;
    if (!this.labelsEnabled || this.mode !== 'observatory' || !this.camera) {
      this.callbacks.onLandmarks([]);
      return;
    }

    const camDistKpc = this.camera.position.length() * WORLD_TO_KPC;
    const inCore = camDistKpc <= 15.5;
    const list = getLandmarksForPreset(this.config.presetId, inCore);
    const params = buildPotentialParams(
      this.config.darkMatterHalo,
      this.config.blackHoleMass,
      1.0
    );

    const projected: ProjectedLandmark[] = [];
    for (let i = 0; i < list.length; i++) {
      const lm = list[i]!;
      const [wx, wy, wz] = evaluateLandmarkWorldPosition(lm, this.config, this.simTime);
      this.tmpLandmarkVec.set(wx, wy, wz).project(this.camera);

      const inBounds =
        this.tmpLandmarkVec.z >= -1 &&
        this.tmpLandmarkVec.z <= 1 &&
        this.tmpLandmarkVec.x >= -0.92 &&
        this.tmpLandmarkVec.x <= 0.92 &&
        this.tmpLandmarkVec.y >= -0.78 &&
        this.tmpLandmarkVec.y <= 0.82;

      const radiusKpc = Number((Math.hypot(wx, wz) * WORLD_TO_KPC).toFixed(1));
      const orbitalVelocityKms =
        radiusKpc > 0.3 ? Math.round(computeCircularVelocityKms(radiusKpc, params)) : 0;

      projected.push({
        id: lm.id,
        name: lm.name,
        category: lm.category,
        spectralClass: lm.spectralClass,
        summary: lm.summary,
        radiusKpc,
        orbitalVelocityKms,
        xPct: Number(((this.tmpLandmarkVec.x * 0.5 + 0.5) * 100).toFixed(2)),
        yPct: Number(((-this.tmpLandmarkVec.y * 0.5 + 0.5) * 100).toFixed(2)),
        visible: inBounds,
      });
    }

    this.callbacks.onLandmarks(projected);
  }

  public setLayerToggles(options: {
    glowEnabled: boolean;
    dustEnabled: boolean;
    nebulaEnabled: boolean;
  }): void {
    this.glowEnabled = options.glowEnabled;
    this.dustEnabled = options.dustEnabled;
    this.nebulaEnabled = options.nebulaEnabled;

    if (this.dustPoints) this.dustPoints.visible = this.dustEnabled;
    if (this.nebulaPoints) this.nebulaPoints.visible = this.nebulaEnabled;
    if (this.bloomPass) {
      this.bloomPass.strength = this.glowEnabled ? this.config.bloomStrength : 0.0;
    }
    this.syncUniforms();
    this.envCubeDirty = true;
  }

  public flyTo(
    position: [number, number, number],
    target: [number, number, number] = [0, 0, 0],
    durationMs = 1250,
    easeOutOnly = false
  ): void {
    if (!this.camera || !this.controls) return;
    this.directorTrack = null;
    this.cameraMode = 'orbit';
    this.flight = {
      startTimeMs: performance.now(),
      durationMs,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(...position),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...target),
      easeOutOnly,
    };
  }

  public diveToCore(): void {
    if (this.mode !== 'observatory') {
      this.setSimulationMode('observatory');
    }
    this.envCubeDirty = true;
    const m = clamp(this.config.blackHoleMass, 0.3, 3.0);
    // Frame cleanly outside the 10.8 R_s accretion disk so shadow, Einstein ring, and beaming read crisply
    this.flyTo([5.6 * m, 2.1 * m, 8.6 * m], [0, 0, 0], 1450);
    this.cameraMode = 'core';
  }

  public startDirectorRail(railId: DirectorRailId): void {
    if (railId === 'merger-timelapse' && this.mode !== 'merger') {
      this.setSimulationMode('merger', 'mw-andromeda');
    } else if (railId !== 'merger-timelapse' && this.mode !== 'observatory') {
      this.setSimulationMode('observatory');
    }

    if (railId === 'core-dive') {
      this.envCubeDirty = true;
    }

    this.flight = null;
    this.cameraMode = 'director';
    this.directorTrack = createDirectorTrack(railId, this.config.blackHoleMass);
  }

  public stopDirectorRail(): void {
    this.directorTrack = null;
    if (this.cameraMode === 'director') {
      this.cameraMode = 'orbit';
    }
  }

  public getCanvasElement(): HTMLCanvasElement {
    return this.canvas;
  }

  private syncUniforms(): void {
    const pitchK = computePitchK(this.config.pitchAngleDeg);
    const morphMode = morphologyToMode(this.config.morphology);
    const activeDust = this.dustEnabled ? this.config.dustOpacity : 0.0;
    const activeNebula = this.nebulaEnabled ? this.config.nebulaIntensity : 0.0;
    const orbitalMaterials = [this.starMaterial, this.nebulaMaterial, this.dustMaterial];

    const vpWidth = this.renderer ? this.renderer.domElement.width : 1280;
    for (const mat of orbitalMaterials) {
      if (!mat) continue;
      setUniform(mat, 'uTime', this.simTime);
      setUniform(mat, 'uNumArms', this.config.numArms);
      setUniform(mat, 'uPitchK', pitchK);
      setUniform(mat, 'uBarRadius', this.config.bulgeRadius);
      setUniform(mat, 'uPatternSpeed', this.config.patternSpeed);
      setUniform(mat, 'uDensityWaveStrength', this.config.densityWaveStrength);
      setUniform(mat, 'uTwinkleEnabled', this.config.twinkleEnabled ? 1.0 : 0.0);
      setUniform(mat, 'uSpikesEnabled', this.config.diffractionSpikes ? 1.0 : 0.0);
      setUniform(mat, 'uGalaxyRadius', this.config.galaxyRadius);
      setUniform(mat, 'uDiskThickness', this.config.diskThickness);
      setUniform(mat, 'uMorphologyMode', morphMode);
      setUniform(mat, 'uDustOpacity', activeDust);
      setUniform(mat, 'uInfraredBlend', this.config.infraredBlend);
      setUniform(mat, 'uSplitX', this.splitX);
      setUniform(mat, 'uViewportWidth', vpWidth);
    }

    if (this.galaxyVolumeMat) {
      this.updateDiskMap(false);
      const [cr, cg, cb] = temperatureToLinearColor(this.config.coreTemperatureK, 1.15);
      const [ar, ag, ab] = temperatureToLinearColor(this.config.armTemperatureK, 1.25);

      setUniform(this.galaxyVolumeMat, 'uTime', this.simTime);
      setUniform(this.galaxyVolumeMat, 'uGalaxyRadius', this.config.galaxyRadius);
      setUniform(this.galaxyVolumeMat, 'uBulgeRadius', this.config.bulgeRadius);
      setUniform(this.galaxyVolumeMat, 'uBulgeRatio', this.config.bulgeRatio);
      setUniform(this.galaxyVolumeMat, 'uBarStrength', this.config.barStrength);
      setUniform(this.galaxyVolumeMat, 'uDiskThickness', this.config.diskThickness);
      setUniform(this.galaxyVolumeMat, 'uNumArms', this.config.numArms);
      setUniform(this.galaxyVolumeMat, 'uPitchK', pitchK);
      setUniform(this.galaxyVolumeMat, 'uPatternSpeed', this.config.patternSpeed);
      setUniform(this.galaxyVolumeMat, 'uMorphologyMode', morphMode);
      setUniform(this.galaxyVolumeMat, 'uDustOpacity', activeDust);
      setUniform(this.galaxyVolumeMat, 'uNebulaIntensity', activeNebula);
      (this.galaxyVolumeMat.uniforms.uCoreColor?.value as THREE.Vector3 | undefined)?.set(
        cr,
        cg,
        cb
      );
      (this.galaxyVolumeMat.uniforms.uArmColor?.value as THREE.Vector3 | undefined)?.set(
        ar,
        ag,
        ab
      );
      setUniform(this.galaxyVolumeMat, 'uRaySteps', this.getVolumetricRaySteps(this.isDragging));
      setUniform(this.galaxyVolumeMat, 'uInfraredBlend', this.config.infraredBlend);
      setUniform(this.galaxyVolumeMat, 'uSplitX', this.splitX);
      setUniform(this.galaxyVolumeMat, 'uViewportWidth', vpWidth);
      setUniform(
        this.galaxyVolumeMat,
        'uInvMapDiameter',
        1.0 / (Math.max(this.config.galaxyRadius, 1) * 2.16)
      );
      this.updateVolumetricBounds();
    }

    setUniform(this.bgMaterial, 'uInfraredBlend', this.config.infraredBlend);
    setUniform(this.bgMaterial, 'uSplitX', this.splitX);
    setUniform(this.bgMaterial, 'uViewportWidth', vpWidth);
    setUniform(this.sandboxMaterial, 'uInfraredBlend', this.config.infraredBlend);
    setUniform(this.sandboxMaterial, 'uSplitX', this.splitX);
    setUniform(this.sandboxMaterial, 'uViewportWidth', vpWidth);
    for (const mat of this.coreHaloMats) {
      setUniform(mat, 'uInfraredBlend', this.config.infraredBlend);
      setUniform(mat, 'uSplitX', this.splitX);
      setUniform(mat, 'uViewportWidth', vpWidth);
    }

    const scaleProfile = this.getObservatoryScaleProfile();
    setUniform(this.starMaterial, 'uPointScale', scaleProfile.starPointScale);
    setUniform(this.starMaterial, 'uBrightnessScale', scaleProfile.starBrightnessScale);
    setUniform(this.nebulaMaterial, 'uPointScale', scaleProfile.nebulaPointScale);
    setUniform(
      this.nebulaMaterial,
      'uBrightnessScale',
      activeNebula * scaleProfile.nebulaBrightnessMult
    );
    setUniform(this.dustMaterial, 'uBrightnessScale', activeDust);
    if (this.bloomPass) {
      this.bloomPass.strength = this.glowEnabled ? this.config.bloomStrength : 0.0;
    }
    const kerrSpin = clampKerrSpin(this.config.blackHoleSpin);
    setUniform(this.jetMat, 'uJetIntensity', this.config.jetIntensity);
    setUniform(this.jetMat, 'uSpin', kerrSpin);
    setUniform(this.blackHoleMat, 'uSpin', kerrSpin);
    setUniform(this.blackHoleMat, 'uMaxSteps', this.getBlackHoleMaxSteps());
    setUniform(
      this.blackHoleMat,
      'uDiskIntensity',
      1.2 + (this.config.agnJets ? 0.35 * this.config.jetIntensity : 0)
    );
  }

  public async captureSnapshot(options?: {
    stampEnabled?: boolean;
  }): Promise<Blob | null> {
    if (!this.composer || !this.renderer || this.contextLost) return null;
    if (this.activeShakeOffset.lengthSq() > 0) {
      this.camera.position.add(this.activeShakeOffset);
      this.composer.render();
      this.camera.position.sub(this.activeShakeOffset);
    } else {
      this.composer.render();
    }

    if (options?.stampEnabled) {
      const presetName =
        GALAXY_PRESETS.find((preset) => preset.id === this.config.presetId)?.name ??
        'Vortexia';
      const stamp = buildPostcardStampData({
        telemetry: this.buildTelemetrySnapshot(),
        presetName,
        mergerScenario: this.sandboxScenario,
        infraredBlend: this.config.infraredBlend,
        splitEnabled: this.splitX >= 0,
        alwaysShowCore: this.config.alwaysShowCore,
        paused: this.paused,
        wormholeThroatRadius: this.wormholeThroatRadius,
        voidLambda: this.voidLambda,
      });
      const stamped = await composePostcardSnapshot(this.canvas, stamp);
      if (stamped) return stamped;
    }

    return new Promise((resolve) => {
      this.canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);
    });
  }

  public setIntroLock(locked: boolean): void {
    this.introLocked = locked;
    if (locked) {
      // Prevent mid-intro handleResize() FBO reallocation stutters
      this.introPullbackUntilMs = performance.now() + 3800;
      this.introCurtainCovered = true;
    } else {
      this.introCurtainCovered = false;
    }
    if (this.controls && !this.aboutActive && !this.rogueLaunchArmed) {
      this.controls.enabled = !locked;
    }
  }

  public setIntroCurtainCovered(covered: boolean): void {
    this.introCurtainCovered = covered;
  }

  public prepareIntroCoreFraming(): void {
    if (!this.camera || !this.controls) return;
    if (this.aboutActive) {
      this.setAboutShowcase(false);
    }
    this.directorTrack = null;
    this.flight = null;
    this.wormholePortalAnim = null;
    this.mode = 'observatory';
    this.observatoryGroup.visible = true;
    this.sandboxGroup.visible = false;
    this.cosmosGroup.visible = false;
    this.setRogueLaunchArmed(false);
    this.setIntroLock(true);

    // Frame Schwarzschild Black Hole & blazing accretion disk prominently right behind the "0" portal
    const m = clamp(this.config.blackHoleMass, 0.3, 3.0);
    this.camera.clearViewOffset();
    this.camera.position.set(5.8 * m, 1.9 * m, 8.8 * m);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.envCubeDirty = true;
    this.syncCosmosSkyDome();
    this.handleResize();
    this.emitTelemetryNow();
  }

  public startIntroCameraReveal(
    targetPosition: [number, number, number],
    targetLookAt: [number, number, number] = [0, 0, 0],
    durationMs = 2400
  ): void {
    this.introPullbackUntilMs = performance.now() + durationMs + 300;
    this.setIntroLock(false);
    // Ease-in-out quintic so the camera lingers smoothly on the blazing black hole as the "0" opens,
    // then sweeps dramatically backward to unveil the full spiral galaxy
    this.flyTo(targetPosition, targetLookAt, durationMs, false);
  }

  public setAboutParallax(nx: number, ny: number): void {
    this.aboutTargetParallaxX = clamp(nx, -1, 1);
    this.aboutTargetParallaxY = clamp(ny, -1, 1);
  }

  private applyAboutViewOffset(width: number, height: number): void {
    if (!this.camera) return;
    if (!this.aboutActive) {
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
      return;
    }
    if (width <= 768) {
      // Mobile: gently shift celestial centerpiece upward behind the top atmospheric band
      this.camera.setViewOffset(width, height, 0, Math.round(height * 0.16), width, height);
    } else {
      // Desktop: shift celestial centerpiece cleanly right opposite OLDEST DREAM
      this.camera.setViewOffset(width, height, Math.round(-width * 0.22), 0, width, height);
    }
    this.camera.updateProjectionMatrix();
  }

  private applyAboutBackdrop(preset: AboutBackdropPreset): void {
    this.aboutBackdrop = preset;
    this.aboutOrbitAngle = 0;
    this.directorTrack = null;
    this.flight = null;
    this.wormholePortalAnim = null;

    if (preset === 'branes') {
      this.mode = 'cosmos';
      this.cosmosScenario = 'multiverse';
      this.observatoryGroup.visible = false;
      this.sandboxGroup.visible = false;
      this.cosmosGroup.visible = true;
      this.ensureMultiverseScene();
      if (this.wormholeSphere) this.wormholeSphere.visible = false;
      if (this.binaryBhSphere) this.binaryBhSphere.visible = false;
      if (this.cosmicVoidPoints) this.cosmicVoidPoints.visible = false;
      if (this.cosmicVoidFilaments) this.cosmicVoidFilaments.visible = false;
      if (this.tdePoints) this.tdePoints.visible = false;
      if (this.tdeBhSphere) this.tdeBhSphere.visible = false;
      if (this.tdePlungeStarMesh) this.tdePlungeStarMesh.visible = false;
      if (this.supernovaScene) this.supernovaScene.group.visible = false;
      if (this.scaleDiveScene) this.scaleDiveScene.group.visible = false;
      if (this.multiverseScene) {
        this.multiverseScene.reset();
        this.multiverseScene.group.visible = true;
      }
      this.controls.target.set(0, 0, 0);
      this.camera.position.set(4.5, 13.5, 52.0);
    } else {
      this.mode = 'observatory';
      this.observatoryGroup.visible = true;
      this.sandboxGroup.visible = false;
      this.cosmosGroup.visible = false;
      this.envCubeDirty = true;
      const m = clamp(this.config.blackHoleMass, 0.3, 3.0);
      if (this.starPoints) this.starPoints.visible = preset !== 'core';
      if (this.nebulaPoints) this.nebulaPoints.visible = preset !== 'core' && this.nebulaEnabled;
      if (this.dustPoints) this.dustPoints.visible = preset !== 'core' && this.dustEnabled;
      if (this.galaxyVolumeMesh) this.galaxyVolumeMesh.visible = preset !== 'core';
      this.controls.target.set(0, 0, 0);
      if (preset === 'core') {
        // Pulled back ~1.55x at ~10 deg grazing elevation so the full sweeping disk fits cleanly on the right
        const coreR = 15.6 * m;
        const elevRad = (10.0 * Math.PI) / 180;
        const az = 0.42;
        this.camera.position.set(
          Math.sin(az) * Math.cos(elevRad) * coreR,
          Math.sin(elevRad) * coreR,
          Math.cos(az) * Math.cos(elevRad) * coreR
        );
      } else {
        this.camera.position.set(22.0, 21.5, 56.0);
      }
    }

    this.syncCosmosSkyDome();
    this.handleResize();
    this.emitTelemetryNow();
  }

  public setAboutShowcase(
    active: boolean,
    backdropPreset: AboutBackdropPreset = 'core'
  ): void {
    if (!this.camera || !this.controls) return;

    if (active) {
      if (!this.aboutActive) {
        this.aboutSavedState = {
          mode: this.mode,
          cosmosScenario: this.cosmosScenario,
          camPos: this.camera.position.clone(),
          target: this.controls.target.clone(),
          paused: this.paused,
          controlsEnabled: this.controls.enabled,
          starsVisible: this.starPoints?.visible ?? true,
          nebulaVisible: this.nebulaPoints?.visible ?? this.nebulaEnabled,
          dustVisible: this.dustPoints?.visible ?? this.dustEnabled,
          volumeVisible: this.galaxyVolumeMesh?.visible ?? true,
        };
      }
      this.aboutActive = true;
      this.aboutParallaxX = 0;
      this.aboutParallaxY = 0;
      this.aboutTargetParallaxX = 0;
      this.aboutTargetParallaxY = 0;
      this.controls.enabled = false;
      this.setRogueLaunchArmed(false);
      this.applyAboutBackdrop(backdropPreset);
      return;
    }

    if (!this.aboutActive) return;
    this.aboutActive = false;
    this.aboutParallaxX = 0;
    this.aboutParallaxY = 0;
    this.aboutTargetParallaxX = 0;
    this.aboutTargetParallaxY = 0;

    const saved = this.aboutSavedState;
    this.aboutSavedState = null;

    this.camera.clearViewOffset();
    if (saved) {
      this.mode = saved.mode;
      this.cosmosScenario = saved.cosmosScenario;
      this.paused = saved.paused;
      this.controls.enabled = saved.controlsEnabled;
      this.observatoryGroup.visible = saved.mode === 'observatory';
      this.sandboxGroup.visible = saved.mode === 'merger';
      this.cosmosGroup.visible = saved.mode === 'cosmos';
      if (this.wormholeSphere) this.wormholeSphere.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'wormhole';
      if (this.binaryBhSphere) this.binaryBhSphere.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'bh-merger';
      if (this.cosmicVoidPoints) this.cosmicVoidPoints.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'cosmic-void';
      if (this.cosmicVoidFilaments) this.cosmicVoidFilaments.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'cosmic-void';
      if (this.tdePoints) this.tdePoints.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'tde';
      if (this.tdeBhSphere) this.tdeBhSphere.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'tde';
      if (this.tdePlungeStarMesh) this.tdePlungeStarMesh.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'tde';
      if (this.supernovaScene) {
        this.supernovaScene.group.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'supernova';
      }
      if (this.scaleDiveScene) {
        this.scaleDiveScene.group.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'scale-dive';
      }
      if (this.controls) {
        this.controls.enableZoom = !(saved.mode === 'cosmos' && saved.cosmosScenario === 'scale-dive');
      }
      if (this.multiverseScene) {
        this.multiverseScene.group.visible = saved.mode === 'cosmos' && saved.cosmosScenario === 'multiverse';
      }
      if (this.starPoints) this.starPoints.visible = saved.starsVisible;
      if (this.nebulaPoints) this.nebulaPoints.visible = saved.nebulaVisible;
      if (this.dustPoints) this.dustPoints.visible = saved.dustVisible;
      if (this.galaxyVolumeMesh) this.galaxyVolumeMesh.visible = saved.volumeVisible;
      this.camera.position.copy(saved.camPos);
      this.controls.target.copy(saved.target);
    } else {
      this.controls.enabled = true;
    }

    this.syncCosmosSkyDome();
    this.handleResize();
    this.emitTelemetryNow();
  }

  public handleResize(): void {
    if (!this.renderer || !this.camera || !this.composer || this.contextLost) return;
    const parent = this.canvas.parentElement;
    const width = Math.max(1, parent ? parent.clientWidth : window.innerWidth);
    const height = Math.max(1, parent ? parent.clientHeight : window.innerHeight);
    const heavyRaymarch = this.isHeavyRaymarchActive();
    // On the About page black-hole showcase, galaxy stars/volume are hidden so we can render at crisp 1.5x DPR
    const isAboutCoreShowcase = this.aboutActive && this.aboutBackdrop === 'core';
    const rayCap = isAboutCoreShowcase ? 1.5 : 1.15;
    const baseDpr = heavyRaymarch
      ? Math.min(this.capabilities.cappedPixelRatio, rayCap) * this.raymarchDprScale
      : this.capabilities.cappedPixelRatio;
    const pixelRatio = Math.max(
      heavyRaymarch ? 0.68 : 0.60,
      baseDpr * this.adaptiveResolutionScale
    );

    this.camera.aspect = width / height;
    this.applyAboutViewOffset(width, height);

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);

    const vpWidth = this.renderer.domElement.width;
    for (const mat of [
      this.starMaterial,
      this.nebulaMaterial,
      this.dustMaterial,
      this.bgMaterial,
      this.distantGalaxyMat,
      this.sandboxMaterial,
      this.galaxyVolumeMat,
      this.cosmicVoidMat,
      this.tdeMat,
      ...(this.coreHaloMats ?? []),
    ]) {
      setUniform(mat, 'uPixelRatio', pixelRatio);
      setUniform(mat, 'uViewportWidth', vpWidth);
    }
    this.multiverseScene?.setPixelRatio(pixelRatio);
    this.supernovaScene?.setPixelRatio(pixelRatio);
    this.scaleDiveScene?.setPixelRatio(pixelRatio);
    if (this.activeShakeOffset.lengthSq() > 0) {
      this.camera.position.add(this.activeShakeOffset);
      this.composer.render();
      this.camera.position.sub(this.activeShakeOffset);
    } else {
      this.composer.render();
    }
  }

  private buildTelemetrySnapshot(): SimTelemetry {
    const camDist = this.camera ? this.camera.position.length() : 80;
    const params = buildPotentialParams(
      this.config.darkMatterHalo,
      this.config.blackHoleMass,
      1.0
    );
    const v8 = Math.round(computeCircularVelocityKms(8.2, params));

    const isMerger = this.mode === 'merger';
    const isCosmos = this.mode === 'cosmos';
    const starParticles = isMerger
      ? this.sandboxPoints?.geometry.getAttribute('position')?.count ?? this.sandboxStarCount
      : isCosmos
        ? this.cosmosScenario === 'cosmic-void'
          ? this.cosmicVoidData?.count ?? 0
          : this.cosmosScenario === 'tde'
            ? this.tdeState?.count ?? 0
            : this.cosmosScenario === 'supernova'
              ? this.supernovaScene?.getStarCount() ?? 0
              : this.cosmosScenario === 'scale-dive'
                ? (this.scaleDiveScene?.getParticleCount() ?? 0) +
                  (this.generatedData?.stars.count ?? 0)
                : this.cosmosScenario === 'multiverse'
                  ? this.multiverseScene?.getStarCount() ?? 0
                  : 0
        : this.generatedData?.stars.count ?? 0;
    const nebulaParticles = isMerger || isCosmos ? 0 : this.generatedData?.nebulae.count ?? 0;
    const dustParticles = isMerger || isCosmos ? 0 : this.generatedData?.dust.count ?? 0;
    const backgroundParticles =
      isCosmos &&
      (this.cosmosScenario === 'cosmic-void' || this.cosmosScenario === 'multiverse')
        ? 0
        : (this.generatedData?.background.count ?? 0) +
          (this.generatedData?.distantGalaxies.count ?? 0);
    const totalParticles =
      starParticles + nebulaParticles + dustParticles + backgroundParticles;
    const mvSlice = this.multiverseScene?.getTelemetrySlice() ?? {
      braneCount: 3,
      starCount: 0,
      label: '5D Bulk',
      eventMode: 'idle' as const,
    };
    const snSlice = this.supernovaScene?.getTelemetrySlice() ?? {
      phase: 'red-supergiant' as const,
      shockRadiusPc: 0,
      expansionSpeedKms: 0,
      pulsarHz: this.supernovaPulsarHz,
      pulsarPower: 0,
      simTimeSec: 0,
      particleCount: 0,
    };

    const sdRig = this.scaleDiveScene?.getRigState();

    const currentTimeMyr = isCosmos
      ? this.cosmosScenario === 'bh-merger'
        ? this.binaryBhSimTime
        : this.cosmosScenario === 'tde'
          ? this.tdeState?.simTime ?? 0
          : this.cosmosScenario === 'supernova'
            ? snSlice.simTimeSec
            : this.visualTime
      : (isMerger ? this.sandboxSimTime : this.simTime) * SIM_TIME_TO_MYR;

    const kerr = computeKerrMetrics(this.config.blackHoleSpin);

    return {
      fps: this.currentFps,
      simTimeMyr: Number(currentTimeMyr.toFixed(1)),
      totalParticles,
      starParticles,
      nebulaParticles,
      dustParticles,
      backgroundParticles,
      cameraDistanceKpc: Number((camDist * WORLD_TO_KPC).toFixed(1)),
      coreRadiusKpc: Number((0.62 * this.config.blackHoleMass * WORLD_TO_KPC).toFixed(2)),
      blackHoleSpin: kerr.a,
      eventHorizonRs: Number(kerr.rPlusRs.toFixed(2)),
      iscoRs: Number(kerr.rIscoRs.toFixed(2)),
      solarCircleVelocityKms: v8,
      mode: this.mode,
      activeTier: tierFromStarCount(this.config.starCount),
      autoQuality: this.autoQuality,
      coreSeparationKpc: Number((this.sandboxCoreSep * WORLD_TO_KPC).toFixed(1)),
      mergerPhase: this.mergerPhaseTracker.phase,
      cosmosScenario: this.cosmosScenario,
      wormholeSide: this.wormholeSide,
      bhMergerPhase: this.binaryBhState.phase,
      bhSeparationRs: this.binaryBhState.separationRs,
      gwChirpFactor: this.binaryBhState.gwChirpFactor,
      voidInside: camDist < COSMIC_VOID_RADIUS,
      voidDistanceMpc: Number((camDist * COSMIC_UNIT_TO_MPC).toFixed(0)),
      voidGalaxyCount: this.cosmicVoidData?.voidGalaxyCount ?? 140,
      tdePhase: this.tdeState?.phase ?? 'approach',
      tdeStretchRatio: this.tdeState?.stretchRatio ?? 1.0,
      supernovaPhase: snSlice.phase,
      supernovaShockRadiusPc: snSlice.shockRadiusPc,
      supernovaExpansionKms: snSlice.expansionSpeedKms,
      supernovaPulsarHz: snSlice.pulsarHz,
      supernovaPulsarPower: snSlice.pulsarPower,
      scaleDiveTarget: sdRig?.target ?? 'solar-system',
      scaleDiveLogMeters: sdRig ? Number(sdRig.logMeters.toFixed(2)) : 24.49,
      scaleDiveProgress: sdRig ? Number(sdRig.progress.toFixed(4)) : 0,
      scaleDiveBand: sdRig?.band ?? 'cosmic-web',
      scaleDiveBandLabel: sdRig?.bandLabel ?? 'Cosmic Web Filaments',
      scaleDiveFormattedScale: sdRig?.formattedScale ?? '100 Mpc',
      scaleDiveAutoPlaying: this.scaleDiveScene?.isAutoPlaying() ?? false,
      multiverseBubbleCount: mvSlice.braneCount,
      multiverseInsideId: null,
      multiverseInsideName: null,
      multiverseConstantsLabel: mvSlice.label,
      multiverseEvent: mvSlice.eventMode,
      rogueCount: this.sandboxRogueCount,
      timeScale: this.paused ? 0 : this.timeScale,
      sandboxGalaxyCount: this.sandboxGalaxyCount,
      sandboxHistoryMinMyr: Number((this.sandboxHistoryMinTime * SIM_TIME_TO_MYR).toFixed(1)),
      sandboxHistoryMaxMyr: Number((this.sandboxHistoryMaxTime * SIM_TIME_TO_MYR).toFixed(1)),
      sandboxCanRewind: this.sandboxHistoryMaxTime > this.sandboxHistoryMinTime + 0.05,
      contextLost: this.contextLost,
    };
  }

  private emitTelemetryNow(): void {
    const snap = this.buildTelemetrySnapshot();
    this.callbacks.onTelemetry(snap);
    this.callbacks.onAudioTick?.(snap);
  }

  private animate = (nowMs: number): void => {
    if (this.disposed || !this.composer) return;
    this.rafId = requestAnimationFrame(this.animate);

    if (this.contextLost) return;

    const rawDt = Math.max(0, Math.min((nowMs - this.lastFrameTimeMs) / 1000, 0.1));
    this.lastFrameTimeMs = nowMs;
    this.warmupSeconds += rawDt;

    // Rolling FPS + Silent Watchdog (smooth pixel-ratio step-down before geometry rebuild)
    this.fpsSamples++;
    this.fpsAccumulator += rawDt;
    if (this.fpsAccumulator >= 1.0) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccumulator);
      this.fpsSamples = 0;
      this.fpsAccumulator = 0;

      const inIntroNow = this.introLocked || nowMs < this.introPullbackUntilMs;

      if (
        !inIntroNow &&
        this.warmupSeconds >= 1.4 &&
        !this.paused &&
        !document.hidden &&
        this.currentFps > 0 &&
        this.currentFps < 28
      ) {
        this.lowFpsSeconds++;
        const currentTier = tierFromStarCount(this.config.starCount);
        const severeLag = this.currentFps < 18;

        if (
          this.autoQuality &&
          this.mode === 'observatory' &&
          this.lowFpsSeconds >= 2 &&
          currentTier !== 'eco'
        ) {
          this.lowFpsSeconds = 0;
          let nextTier: QualityTier = currentTier;
          if (currentTier === 'extreme') {
            nextTier = severeLag ? 'performance' : 'ultra';
          } else if (currentTier === 'ultra') {
            nextTier = severeLag ? 'balanced' : 'performance';
          } else if (currentTier === 'performance') {
            nextTier = severeLag ? 'eco' : 'balanced';
          } else if (currentTier === 'balanced') {
            nextTier = 'eco';
          }

          if (nextTier !== currentTier) {
            this.config.starCount = QUALITY_PARTICLE_COUNTS[nextTier];
            this.syncSandboxStarBudgetForTier(nextTier);
            if (severeLag && this.adaptiveResolutionScale > 0.72) {
              this.adaptiveResolutionScale = 0.72;
              this.handleResize();
            }
            this.rebuildGalaxyGeometry();
            this.syncUniforms();
            const kLabel = `${Math.round(QUALITY_PARTICLE_COUNTS[nextTier] / 1000)}K`;
            this.callbacks.onAutoTierChange(
              nextTier,
              `Auto quality stepped down to ${kLabel} stars`
            );
          }
        } else if (this.lowFpsSeconds >= 2 && this.adaptiveResolutionScale > 0.55) {
          this.lowFpsSeconds = 0;
          const stepDown = severeLag ? 0.20 : 0.14;
          this.adaptiveResolutionScale = Math.max(
            0.55,
            Number((this.adaptiveResolutionScale - stepDown).toFixed(2))
          );
          this.handleResize();
        }
      } else {
        this.lowFpsSeconds = 0;
      }

      // Dedicated raymarch DPR budget: stay <= 1.15 and step cleanly to 0.85 if FPS < 50
      if (
        !inIntroNow &&
        this.isHeavyRaymarchActive() &&
        this.warmupSeconds >= 1.4 &&
        !this.paused &&
        !this.isDragging &&
        !document.hidden &&
        this.currentFps > 0 &&
        this.currentFps < 50
      ) {
        this.raymarchLowFpsSeconds++;
        const rayCap = Math.min(this.capabilities.cappedPixelRatio, 1.15);
        const minRayScale = Math.min(1.0, 0.85 / Math.max(rayCap, 0.85));
        if (this.raymarchLowFpsSeconds >= 2 && this.raymarchDprScale > minRayScale + 0.01) {
          this.raymarchLowFpsSeconds = 0;
          this.raymarchDprScale = minRayScale;
          this.handleResize();
        }
      } else {
        this.raymarchLowFpsSeconds = 0;
      }
    }

    if (!this.paused || this.aboutActive) {
      // Dignified slowed pacing (0.55x) inside the About luxury editorial showcase
      const signedScale = this.aboutActive ? 0.55 : this.timeScale;
      const pacedDt = rawDt * signedScale;
      // 1 real second at rotationSpeed=1 advances 0.8 simTime = 8 Myr
      this.simTime += pacedDt * 0.8 * this.config.rotationSpeed;
      this.visualTime += pacedDt;

      if (this.mode === 'cosmos' && this.cosmosScenario === 'bh-merger') {
        this.binaryBhSimTime = Math.max(
          0,
          this.binaryBhSimTime + rawDt * this.binaryBhSpeed * signedScale
        );
        this.binaryBhState = computeBinaryBhMergerState(
          this.binaryBhSimTime,
          this.binaryBhMassRatio,
          1.0
        );
        if (
          signedScale > 0 &&
          this.prevBhPhase !== 'ringdown' &&
          this.binaryBhState.phase === 'ringdown'
        ) {
          this.bhShockElapsedSec = 0;
        }
        this.prevBhPhase = this.binaryBhState.phase;
        this.syncBinaryBhUniforms();
      } else if (this.mode === 'cosmos' && this.cosmosScenario === 'tde' && this.tdeState) {
        if (signedScale > 0) {
          const subDt = (rawDt * this.tdeSpeed * signedScale) / 2;
          stepTdeSimulation(this.tdeState, subDt);
          stepTdeSimulation(this.tdeState, subDt);
        }
        if (this.tdePoints) {
          (this.tdePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate =
            true;
          (this.tdePoints.geometry.getAttribute('aHeat') as THREE.BufferAttribute).needsUpdate =
            true;
          (this.tdePoints.geometry.getAttribute('aVel') as THREE.BufferAttribute).needsUpdate =
            true;
        }
        if (this.tdePlungeStarMesh && this.tdeState) {
          if (
            this.tdeStarDissolved ||
            this.tdeState.disrupted ||
            this.tdeState.stretchRatio >= 2.5
          ) {
            // Permanently dissolve sphere once tidal disruption starts (never survives past pericenter)
            this.tdeStarDissolved = true;
            this.tdePlungeStarMesh.visible = false;
            setUniform(this.tdePlungeStarMat, 'uOpacity', 0.0);
          } else {
            const [sx, sy, sz] = this.tdeState.starCom;
            const comR = Math.hypot(sx, sy, sz);
            this.tdePlungeStarMesh.position.set(sx, sy, sz);

            // Physically stretch star along radial tidal axis into ~5 : 0.45 : 0.45 spindle approaching R_t
            const approachT = clamp(
              (this.tdeState.tidalRadius * 1.95 - comR) / Math.max(this.tdeState.tidalRadius * 0.95, 0.5),
              0,
              1
            );
            const lengthScale = 1.0 + 4.0 * Math.pow(approachT, 1.5);
            const perpScale = 1.0 - 0.55 * approachT;
            this.tdeRadialVec.set(-sx, -sy, -sz).normalize();
            this.tdeQuat.setFromUnitVectors(this.tdeUpVec, this.tdeRadialVec);
            this.tdePlungeStarMesh.quaternion.copy(this.tdeQuat);
            this.tdePlungeStarMesh.scale.set(perpScale, lengthScale, perpScale);

            const fadeOut = 1.0 - smoothstep(0.72, 1.0, approachT);
            this.tdePlungeStarMesh.visible = fadeOut > 0.02;
            setUniform(this.tdePlungeStarMat, 'uOpacity', fadeOut);
          }
        }
      }
    }

    // Step N-body Merger Sandbox forward (Velocity-Verlet) or smoothly reverse through checkpoint history
    if (this.mode === 'merger' && !this.paused) {
      const fixedDt = 0.032;
      const rateMult = Math.max(0.25, this.config.rotationSpeed);
      if (this.timeScale < 0) {
        if (this.sandboxSimTime > this.sandboxHistoryMinTime + 1e-4) {
          const nextTime = Math.max(
            this.sandboxHistoryMinTime,
            this.sandboxSimTime + rawDt * 1.45 * this.timeScale * rateMult
          );
          this.requestSandboxRewind(nextTime);
        }
      } else {
        this.sandboxAccumulator += rawDt * 1.45 * rateMult * this.timeScale;
        const maxSteps = this.timeScale > 1.8 ? 8 : 4;
        const stepsToRun = Math.min(maxSteps, Math.floor(this.sandboxAccumulator / fixedDt));
        if (stepsToRun > 0) {
          this.sandboxAccumulator -= stepsToRun * fixedDt;
          if (this.nbodyWorker && !this.workerBusy) {
            this.workerBusy = true;
            const spare = this.sandboxSparePosShockBuffer;
            this.sandboxSparePosShockBuffer = null;
            if (spare) {
              const msg: WorkerInboundMessage = {
                type: 'step',
                steps: stepsToRun,
                dt: fixedDt,
                buffer: spare,
              };
              this.nbodyWorker.postMessage(msg, [spare.buffer]);
            } else {
              const msg: WorkerInboundMessage = {
                type: 'step',
                steps: stepsToRun,
                dt: fixedDt,
              };
              this.nbodyWorker.postMessage(msg);
            }
          } else if (this.fallbackSandbox) {
            this.fallbackHistory?.prepareForwardResume(this.fallbackSandbox);
            for (let s = 0; s < stepsToRun; s++) {
              stepVelocityVerlet(this.fallbackSandbox, fixedDt);
              this.fallbackStepsSinceRecord++;
              if (this.fallbackStepsSinceRecord >= 4) {
                this.fallbackStepsSinceRecord = 0;
                this.fallbackHistory?.record(this.fallbackSandbox);
              }
            }
            const range = this.fallbackHistory?.getTimeRange();
            if (range) {
              this.sandboxHistoryMinTime = range.minTime;
              this.sandboxHistoryMaxTime = range.maxTime;
            }
            this.sandboxSimTime = this.fallbackSandbox.simTime;
            const bary = getBarycenter(this.fallbackSandbox);
            this.sandboxBarycenter.set(...bary);
            this.updateCoreMarkers(
              this.fallbackSandbox.cores.map((c) => ({
                id: c.id,
                x: c.x,
                y: c.y,
                z: c.z,
                massScale: c.massScale,
                tiltX: c.tiltX,
                tiltZ: c.tiltZ,
              }))
            );
            this.updateRogueMarkers(
              this.fallbackSandbox.rogues.map((r) => ({
                x: r.x,
                y: r.y,
                z: r.z,
                mass: r.mass,
                kind: r.kind,
              }))
            );
            if (this.sandboxPosShockInterleaved) {
              this.packSandboxPosShock(
                this.fallbackSandbox,
                this.sandboxPosShockInterleaved.array as Float32Array
              );
              this.sandboxPosShockInterleaved.needsUpdate = true;
            }
          }
        }
      }
    }

    // Step Multiverse scene (5D M-Theory parallel branes)
    let multiverseOverridingCam = false;
    if (this.mode === 'cosmos' && this.cosmosScenario === 'multiverse' && this.multiverseScene) {
      const mvDt = this.aboutActive ? rawDt * 0.55 : this.paused ? 0 : rawDt;
      const fb = this.multiverseScene.update(mvDt, this.visualTime);
      this.multiverseChromaticPulse = fb.chromaticPulse;
      this.multiverseFovPulse = fb.fovPulse;
      if (fb.triggerCameraShock) {
        this.bhShockElapsedSec = 0;
      }
      if (fb.cameraOverridePos && fb.cameraOverrideTarget) {
        this.camera.position.copy(fb.cameraOverridePos);
        this.controls.target.copy(fb.cameraOverrideTarget);
        multiverseOverridingCam = true;
      }
      if (fb.stateChanged) {
        this.emitTelemetryNow();
      }
    } else {
      this.multiverseChromaticPulse = 0;
      this.multiverseFovPulse = 0;
    }

    // Step Core-Collapse Supernova -> Spinning Pulsar Birth scene
    if (this.mode === 'cosmos' && this.cosmosScenario === 'supernova' && this.supernovaScene) {
      const snDt = this.aboutActive ? rawDt * 0.55 : this.paused ? 0 : rawDt * this.timeScale;
      const snFb = this.supernovaScene.update(snDt, this.visualTime);
      this.supernovaChromaticPulse = snFb.chromaticPulse;
      this.supernovaFovPulse = snFb.fovPulse;
      if (snFb.triggerCameraShock) {
        this.bhShockElapsedSec = 0;
      }
      if (snFb.stateChanged) {
        this.emitTelemetryNow();
      }
    } else {
      this.supernovaChromaticPulse = 0;
      this.supernovaFovPulse = 0;
    }

    // Step Seamless Powers of 10 Cosmic Scale Dive nested floating-origin rig
    const isScaleDiveActive =
      !this.aboutActive &&
      this.mode === 'cosmos' &&
      this.cosmosScenario === 'scale-dive' &&
      Boolean(this.scaleDiveScene);
    let scaleDiveRig: ReturnType<ScaleDiveScene['update']> | null = null;
    if (isScaleDiveActive && this.scaleDiveScene) {
      const sdDt = this.paused ? 0 : rawDt * this.timeScale;
      scaleDiveRig = this.scaleDiveScene.update(sdDt, this.visualTime);
      // Smoothly move orbit target along Orion Arm pivot while preserving user's 360° orbit angle
      this.tmpOffset.copy(this.camera.position).sub(this.controls.target);
      if (this.tmpOffset.lengthSq() < 1e-4) {
        this.tmpOffset.set(0.2, 0.35, 0.9);
      }
      this.tmpOffset.normalize().multiplyScalar(scaleDiveRig.cameraDistance);
      this.controls.target.set(scaleDiveRig.pivotX, 0, 0);
      this.camera.position.copy(this.controls.target).add(this.tmpOffset);
    }

    // Camera Flight / Catmull-Rom Director Spline / Gentle Orbit
    if (this.aboutActive) {
      // Silky damped mouse parallax + slow dignified orbital showcase drift
      const damp = Math.min(1, rawDt * 3.5);
      this.aboutParallaxX += (this.aboutTargetParallaxX - this.aboutParallaxX) * damp;
      this.aboutParallaxY += (this.aboutTargetParallaxY - this.aboutParallaxY) * damp;
      this.aboutOrbitAngle += rawDt * (this.aboutBackdrop === 'core' ? 0.055 : 0.048);

      const m = clamp(this.config.blackHoleMass, 0.3, 3.0);
      if (this.aboutBackdrop === 'core') {
        // Iconic diagonal Interstellar framing: ~1.56x pulled back, ~10 deg grazing elevation, ~14 deg camera roll
        const coreR = 15.6 * m;
        const elevRad = clamp(
          (10.0 * Math.PI) / 180 - this.aboutParallaxY * 0.095,
          (4.0 * Math.PI) / 180,
          (24.0 * Math.PI) / 180
        );
        const az = 0.42 + this.aboutOrbitAngle + this.aboutParallaxX * 0.22;
        this.controls.target.set(0, 0, 0);
        this.camera.position.set(
          Math.sin(az) * Math.cos(elevRad) * coreR,
          Math.sin(elevRad) * coreR,
          Math.cos(az) * Math.cos(elevRad) * coreR
        );
        this.camera.lookAt(0, 0, 0);
        const rollRad = (14.0 * Math.PI) / 180 + this.aboutParallaxX * 0.025;
        this.aboutRollQuat.setFromAxisAngle(this.aboutZAxis, rollRad);
        this.camera.quaternion.multiply(this.aboutRollQuat);
      } else {
        const baseRadius = this.aboutBackdrop === 'galaxy' ? 60.0 : 54.5;
        const baseElev = this.aboutBackdrop === 'galaxy' ? 22.0 : 13.8;
        const az = 0.14 + this.aboutOrbitAngle + this.aboutParallaxX * 0.24;
        const elev = baseElev - this.aboutParallaxY * 6.5;
        this.controls.target.set(0, 0, 0);
        this.camera.position.set(
          Math.sin(az) * baseRadius,
          elev,
          Math.cos(az) * baseRadius
        );
        this.camera.lookAt(0, 0, 0);
      }
    } else if (multiverseOverridingCam) {
      // Camera driven by Multiverse membrane breach transition
    } else if (this.directorTrack) {
      if (!this.paused) {
        this.directorTrack.elapsedSec += rawDt;
        const tRaw = this.directorTrack.elapsedSec / this.directorTrack.durationSec;
        const t = easeRailProgress(tRaw);

        const pos = this.directorTrack.positionCurve.getPoint(t);
        const tgt = this.directorTrack.targetCurve.getPoint(t);

        if (this.directorTrack.trackBarycenter) {
          pos.add(this.sandboxBarycenter);
          tgt.add(this.sandboxBarycenter);
        }

        this.camera.position.copy(pos);
        this.controls.target.copy(tgt);

        if (tRaw >= 1.0) {
          this.directorTrack = null;
          this.cameraMode = 'orbit';
          this.callbacks.onDirectorFinished();
        }
      }
    } else if (this.wormholePortalAnim) {
      const anim = this.wormholePortalAnim;
      if (!this.paused) {
        anim.elapsedSec += rawDt;
        const t = clamp(anim.elapsedSec / anim.durationSec, 0, 1);

        if (anim.cameraReleased) {
          if (t >= 1) {
            this.wormholePortalAnim = null;
          }
        } else {
          const throatDiveDist = this.wormholeThroatRadius * 1.05;
          const pLen = Math.max(anim.startPos.length(), throatDiveDist);
          const entryDirX = anim.startPos.x / pLen;
          const entryDirY = anim.startPos.y / pLen;
          const entryDirZ = anim.startPos.z / pLen;

          if (t < 0.48) {
            const u = t / 0.48;
            const ease = u * u * u;
            const dist = pLen + (throatDiveDist - pLen) * ease;
            this.camera.position.set(entryDirX * dist, entryDirY * dist, entryDirZ * dist);
            this.controls.target.set(0, 0, 0);
          } else {
            if (!anim.switched) {
              anim.switched = true;
              this.wormholeSide = this.wormholeSide === 1 ? -1 : 1;
              setUniform(this.wormholeMat, 'uCameraSide', this.wormholeSide);
              this.syncCosmosSkyDome();
              this.emitTelemetryNow();
            }
            const u = (t - 0.48) / 0.52;
            const ease = 1 - Math.pow(1 - u, 4);
            const emergeStartX = -entryDirX * throatDiveDist;
            const emergeStartY = -entryDirY * throatDiveDist;
            const emergeStartZ = -entryDirZ * throatDiveDist;
            this.camera.position.set(
              emergeStartX + (anim.endPos.x - emergeStartX) * ease,
              emergeStartY + (anim.endPos.y - emergeStartY) * ease,
              emergeStartZ + (anim.endPos.z - emergeStartZ) * ease
            );
            this.controls.target.set(0, 0, 0);
            if (t >= 1) {
              this.wormholePortalAnim = null;
            }
          }
        }
      }
    } else if (this.flight) {
      const tRaw = (nowMs - this.flight.startTimeMs) / this.flight.durationMs;
      const t = clamp(tRaw, 0, 1);
      const ease = this.flight.easeOutOnly
        ? 1 - Math.pow(1 - t, 5)
        : t < 0.5
          ? 16 * t * t * t * t * t
          : 1 - Math.pow(-2 * t + 2, 5) / 2;
      this.camera.position.lerpVectors(this.flight.fromPos, this.flight.toPos, ease);
      this.controls.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, ease);
      if (t >= 1) {
        this.flight = null;
      }
    } else if (this.introLocked) {
      // Subtle serene orbital drift while the glowing black hole shines inside the "0" portal
      this.tmpOffset.copy(this.camera.position).sub(this.controls.target);
      this.tmpOffset.applyAxisAngle(this.yAxis, 0.045 * rawDt);
      this.camera.position.copy(this.controls.target).add(this.tmpOffset);
    } else if (!this.isDragging && !this.paused && !this.rogueLaunchArmed) {
      this.tmpOffset.copy(this.camera.position).sub(this.controls.target);
      this.tmpOffset.applyAxisAngle(this.yAxis, 0.022 * rawDt);
      this.tmpOffset.y += Math.sin(this.visualTime * 0.32) * 0.015 * rawDt * Math.max(this.tmpOffset.length() * 0.04, 0.4);
      this.camera.position.copy(this.controls.target).add(this.tmpOffset);
    }

    if (!this.aboutActive) {
      this.controls.update();
    }

    // Tight optical crossfade from natural golden nucleus (> 16.5 kpc) to opaque raymarched black hole (<= 10.8 kpc)
    const camDist = this.camera.position.length();
    const camDistKpc = camDist * WORLD_TO_KPC;
    const zoomReveal =
      this.mode === 'observatory'
        ? 1.0 - smoothstep(10.8, 16.5, camDistKpc)
        : scaleDiveRig
          ? scaleDiveRig.sgrACoreReveal
          : 0.0;
    const coreReveal =
      this.mode === 'observatory'
        ? this.aboutActive && this.aboutBackdrop === 'core'
          ? 1.0
          : this.config.alwaysShowCore
            ? 1.0
            : zoomReveal
        : scaleDiveRig
          ? scaleDiveRig.sgrACoreReveal
          : 0.0;
    this.lastCoreReveal = coreReveal;

    if (scaleDiveRig) {
      const showObs =
        scaleDiveRig.galaxyOpacity > 0.004 || scaleDiveRig.sgrACoreReveal > 0.004;
      this.observatoryGroup.visible = showObs;
      if (this.starPoints) this.starPoints.visible = scaleDiveRig.galaxyOpacity > 0.004;
      if (this.nebulaPoints) {
        this.nebulaPoints.visible = this.nebulaEnabled && scaleDiveRig.galaxyOpacity > 0.004;
      }
      if (this.dustPoints) {
        this.dustPoints.visible = this.dustEnabled && scaleDiveRig.galaxyOpacity > 0.004;
      }
      if (this.galaxyVolumeMesh) {
        this.galaxyVolumeMesh.visible = scaleDiveRig.galaxyOpacity > 0.004;
      }
      if (this.blackHoleGroup) {
        this.blackHoleGroup.visible = scaleDiveRig.sgrACoreReveal > 0.004;
      }
      setUniform(this.galaxyVolumeMat, 'uScaleOpacity', scaleDiveRig.galaxyOpacity);
    } else if (this.galaxyVolumeMat) {
      setUniform(this.galaxyVolumeMat, 'uScaleOpacity', 1.0);
    }

    const inIntroReveal = this.introLocked || nowMs < this.introPullbackUntilMs;
    const heavyNow = this.isHeavyRaymarchActive(coreReveal);
    if (!inIntroReveal && heavyNow !== this.wasHeavyRaymarchActive) {
      this.wasHeavyRaymarchActive = heavyNow;
      if (!heavyNow) {
        this.raymarchDprScale = 1.0;
        this.raymarchLowFpsSeconds = 0;
      }
      this.handleResize();
    }

    // Damped elastic FOV pulse + tremor on Binary BH Horizon Contact & Multiverse Phase Events
    // Driven by paused-aware elapsed time so Bullet-Time Freeze holds the exact impact frame cleanly
    let shockFovPulse = 0.0;
    this.activeShakeOffset.set(0, 0, 0);
    if (
      this.bhShockElapsedSec !== null &&
      this.mode === 'cosmos' &&
      (this.cosmosScenario === 'bh-merger' ||
        this.cosmosScenario === 'multiverse' ||
        this.cosmosScenario === 'supernova')
    ) {
      if (!this.paused || this.aboutActive) {
        this.bhShockElapsedSec += rawDt;
      }
      const shockT = this.bhShockElapsedSec;
      if (shockT < 0.95) {
        const env = Math.exp(-shockT * 4.5);
        shockFovPulse = env * Math.sin(shockT * 24.0) * 4.2;
        const amp = 0.34 * Math.exp(-shockT * 5.2);
        this.activeShakeOffset.set(
          Math.sin(shockT * 47.0) * amp,
          Math.cos(shockT * 58.0) * amp * 0.72,
          Math.sin(shockT * 39.0 + 1.1) * amp * 0.55
        );
      } else {
        this.bhShockElapsedSec = null;
      }
    }

    const warpPulse = this.wormholePortalAnim
      ? Math.pow(
          Math.sin(
            clamp(
              this.wormholePortalAnim.elapsedSec / this.wormholePortalAnim.durationSec,
              0,
              1
            ) * Math.PI
          ),
          1.6
        ) * 26.0
      : 0.0;
    const baseFov =
      this.camera.aspect < 0.85
        ? clamp(48 / Math.pow(Math.max(this.camera.aspect, 0.35), 0.25), 48, 58)
        : 48;
    const targetFov =
      baseFov -
      10 * zoomReveal +
      warpPulse +
      shockFovPulse +
      this.multiverseFovPulse +
      this.supernovaFovPulse;
    const targetNear = 0.2 - 0.16 * zoomReveal;
    if (
      Math.abs(this.camera.fov - targetFov) > 0.05 ||
      Math.abs(this.camera.near - targetNear) > 0.005
    ) {
      this.camera.fov = targetFov;
      this.camera.near = targetNear;
      this.camera.updateProjectionMatrix();
    }

    this.renderer.toneMappingExposure = 1.08 - 0.16 * coreReveal;
    if (this.bloomPass) {
      this.bloomPass.threshold = heavyNow
        ? 1.04
        : this.mode === 'cosmos' &&
            (this.cosmosScenario === 'multiverse' || this.cosmosScenario === 'supernova')
          ? 0.94
          : 0.86;
      const baseBloom = this.glowEnabled
        ? this.mode === 'cosmos'
          ? this.cosmosScenario === 'bh-merger'
            ? Math.min(this.config.bloomStrength, 0.52)
            : this.cosmosScenario === 'tde'
              ? Math.min(this.config.bloomStrength, 0.48)
              : this.cosmosScenario === 'supernova'
                ? Math.min(this.config.bloomStrength, 0.58)
                : this.cosmosScenario === 'multiverse'
                  ? Math.min(this.config.bloomStrength, 0.56)
                  : Math.min(this.config.bloomStrength, 0.58)
          : this.config.bloomStrength
        : 0.0;
      this.bloomPass.strength = baseBloom * (1.0 - 0.44 * coreReveal);
    }
    const coreExposure =
      (scaleDiveRig ? scaleDiveRig.galaxyOpacity : 1.0) * (1.0 - 0.92 * coreReveal);

    // Drive filmic chromatic shock pulse during Binary BH Horizon Contact, Wormhole & Multiverse Breach
    const contactChromatic =
      this.mode === 'cosmos' && this.cosmosScenario === 'bh-merger'
        ? this.binaryBhState.contactFlash
        : 0.0;
    const wormholeChromatic = this.wormholePortalAnim ? (warpPulse / 26.0) * 0.85 : 0.0;
    this.chromaticPulseUniform.value = Math.max(
      contactChromatic,
      wormholeChromatic,
      this.multiverseChromaticPulse,
      this.supernovaChromaticPulse
    );

    if (this.blackHoleSphere) {
      this.blackHoleSphere.visible = coreReveal > 0.005;
    }

    if (this.mode === 'cosmos') {
      const cosmosSteps = this.isDragging || this.capabilities.isMobileOrLowEnd ? 50.0 : 66.0;
      setUniform(this.wormholeMat, 'uTime', this.visualTime);
      setUniform(this.wormholeMat, 'uMaxSteps', this.isDragging ? 34.0 : 48.0);
      setUniform(this.binaryBhMat, 'uTime', this.visualTime);
      setUniform(this.binaryBhMat, 'uMaxSteps', cosmosSteps);
      setUniform(this.cosmicVoidMat, 'uTime', this.visualTime);
      setUniform(this.cosmicVoidFilamentMat, 'uTime', this.visualTime);
      setUniform(this.tdeBhMat, 'uMaxSteps', this.isDragging ? 36.0 : 48.0);
      setUniform(this.tdeBhMat, 'uTime', this.visualTime);
      setUniform(this.tdePlungeStarMat, 'uTime', this.visualTime);
      if (this.tdeState) {
        const flareTarget =
          this.tdeState.phase === 'accretion-flare'
            ? 1.0
            : this.tdeState.phase === 'spaghettification'
              ? clamp((this.tdeState.simTime - 1.2) / 1.8, 0, 0.85)
              : 0.0;
        setUniform(this.tdeBhMat, 'uFlareProgress', flareTarget);
      }
    }

    for (const mat of [this.starMaterial, this.nebulaMaterial, this.dustMaterial]) {
      setUniform(mat, 'uTime', this.simTime);
      setUniform(mat, 'uCoreExposure', coreExposure);
      setUniform(mat, 'uCoreReveal', coreReveal);
    }
    setUniform(this.galaxyVolumeMat, 'uTime', this.simTime);
    setUniform(this.galaxyVolumeMat, 'uCoreReveal', coreReveal);
    setUniform(this.galaxyVolumeMat, 'uRaySteps', this.getVolumetricRaySteps(this.isDragging));
    setUniform(this.bgMaterial, 'uTime', this.visualTime);
    setUniform(this.blackHoleMat, 'uTime', this.visualTime);
    setUniform(this.blackHoleMat, 'uCoreReveal', coreReveal);
    setUniform(this.blackHoleMat, 'uLensingOpacity', 0.65 + 0.35 * coreReveal);
    setUniform(
      this.blackHoleMat,
      'uMaxSteps',
      inIntroReveal ? (this.capabilities.isMobileOrLowEnd ? 50.0 : 58.0) : this.getBlackHoleMaxSteps()
    );
    setUniform(this.jetMat, 'uTime', this.visualTime);

    // Lazily capture live galaxy cubemap on dirty transitions (avoid periodic spikes during intro reveal)
    if (
      (this.mode === 'observatory' || isScaleDiveActive) &&
      (coreReveal > 0.005 || (this.mode === 'observatory' && camDistKpc < 24.0))
    ) {
      this.envCubeFrameCounter++;
      if (
        this.envCubeDirty ||
        (!inIntroReveal && coreReveal > 0.08 && this.envCubeFrameCounter % 180 === 0)
      ) {
        this.updateEnvCubemap();
      }
    }

    // While Beat 1 opaque studio curtain fully covers the viewport — ONLY AFTER galaxy worker
    // VBOs are uploaded, cubemap is baked, and 2 full WebGL2 frames have compiled every shader —
    // skip redundant composer passes so Beat 1 runs at effortless locked 60-120 FPS.
    const sceneWarmed =
      this.generatedData !== null && !this.envCubeDirty && this.renderedIntroWarmupFrames >= 2;
    if (this.introCurtainCovered && sceneWarmed) {
      return;
    }

    if (this.activeShakeOffset.lengthSq() > 0) {
      this.camera.position.add(this.activeShakeOffset);
      this.composer.render();
      this.camera.position.sub(this.activeShakeOffset);
    } else {
      this.composer.render();
    }

    if (this.generatedData !== null && !this.envCubeDirty) {
      if (this.renderedIntroWarmupFrames < 4) {
        this.renderedIntroWarmupFrames++;
      }
      if (!this.firstFrameSignaled && this.renderedIntroWarmupFrames >= 2) {
        this.firstFrameSignaled = true;
        this.callbacks.onFirstFrameReady?.();
      }
    }

    if (nowMs - this.lastLandmarksTimeMs >= 33) {
      this.lastLandmarksTimeMs = nowMs;
      this.emitLandmarksNow();
    }

    if (nowMs - this.lastTelemetryTimeMs >= 110) {
      this.lastTelemetryTimeMs = nowMs;
      const snap = this.buildTelemetrySnapshot();
      this.callbacks.onTelemetry(snap);
      this.callbacks.onAudioTick?.(snap);
      this.lastAudioTimeMs = nowMs;
    } else if (nowMs - this.lastAudioTimeMs >= 45) {
      this.lastAudioTimeMs = nowMs;
      this.callbacks.onAudioTick?.(this.buildTelemetrySnapshot());
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('wheel', this.onCanvasWheel);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('webglcontextlost', this.onWebGLContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onWebGLContextRestored);

    this.galaxyWorker?.terminate();
    this.galaxyWorker = null;
    this.nbodyWorker?.terminate();
    this.nbodyWorker = null;
    this.controls?.dispose();
    this.cubeRenderTarget?.dispose();
    this.skyCubeRT?.dispose();
    this.wormholeSkyCubeRT?.dispose();
    this.diskMapRT?.dispose();
    if (this.diskMapQuad) {
      this.diskMapQuad.geometry.dispose();
    }
    this.diskMapMat?.dispose();

    const disposables = [
      this.deepSpaceDome,
      this.distantGalaxyPoints,
      this.galaxyVolumeMesh,
      this.starPoints,
      this.nebulaPoints,
      this.dustPoints,
      this.bgPoints,
      this.sandboxPoints,
      ...(this.coreMarkers ?? []),
      this.blackHoleSphere,
      this.wormholeSphere,
      this.binaryBhSphere,
      this.cosmicVoidPoints,
      this.cosmicVoidFilaments,
      this.tdePoints,
      this.tdeBhSphere,
      this.tdePlungeStarMesh,
      this.rogueLaunchLine,
      this.sandboxAnchorRing,
      this.sandboxGridHelper,
    ];
    for (const obj of disposables) {
      if (obj) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    }

    for (const group of [this.jetGroup, this.rogueMarkerGroup]) {
      if (group) {
        group.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry.dispose();
            if (Array.isArray(child.material)) {
              child.material.forEach((m) => m.dispose());
            } else {
              child.material.dispose();
            }
          }
        });
      }
    }

    this.multiverseScene?.dispose();
    this.multiverseScene = null;
    this.supernovaScene?.dispose();
    this.supernovaScene = null;
    this.scaleDiveScene?.dispose();
    this.scaleDiveScene = null;
    this.composer?.dispose();
    this.renderer?.dispose();
  }
}
