export type GalaxyMorphology =
  | 'grand-spiral'
  | 'barred-spiral'
  | 'whirlpool'
  | 'sombrero'
  | 'ring'
  | 'quasar';

export type QualityTier = 'eco' | 'balanced' | 'performance' | 'ultra' | 'extreme';

export type MergerPhaseId = 'approach' | 'pericenter' | 'tidal-tails' | 'coalescence';

export type RogueBodyKind = 'black-hole' | 'rogue-star';

export type SandboxToolId = 'black-hole' | 'rogue-star' | 'galaxy';

export interface GalaxyConfig {
  presetId: string;
  morphology: GalaxyMorphology;
  seed: number;
  starCount: number;
  numArms: number;
  pitchAngleDeg: number;
  armSpread: number;
  galaxyRadius: number;
  bulgeRadius: number;
  bulgeRatio: number;
  diskRatio: number;
  ringRatio: number;
  barStrength: number;
  diskThickness: number;
  rotationSpeed: number;
  densityWaveStrength: number;
  patternSpeed: number;
  darkMatterHalo: number;
  blackHoleMass: number;
  blackHoleSpin: number;
  alwaysShowCore: boolean;
  agnJets: boolean;
  jetIntensity: number;
  bloomStrength: number;
  dustOpacity: number;
  nebulaIntensity: number;
  twinkleEnabled: boolean;
  diffractionSpikes: boolean;
  coreTemperatureK: number;
  armTemperatureK: number;
  infraredBlend: number;
}

export interface GalaxyPreset {
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  defaultCamera: {
    position: [number, number, number];
    target: [number, number, number];
  };
  config: GalaxyConfig;
}

export type SimulationMode = 'observatory' | 'merger' | 'cosmos';

export type CosmosScenarioId =
  | 'wormhole'
  | 'bh-merger'
  | 'cosmic-void'
  | 'tde'
  | 'supernova'
  | 'scale-dive'
  | 'multiverse';

export type ScaleDiveTargetId = 'solar-system' | 'sgr-a';

export type ScaleDiveBandId =
  | 'cosmic-web'
  | 'supercluster'
  | 'milky-way'
  | 'interstellar'
  | 'solar-system'
  | 'earth-horizon'
  | 'nuclear-cluster'
  | 'event-horizon';

export type SupernovaPhaseId =
  | 'red-supergiant'
  | 'core-collapse'
  | 'nebula-expansion'
  | 'pulsar-remnant';

export type SupernovaAudioEvent =
  | { type: 'implosion' }
  | { type: 'detonation' };

export type MultiverseEventMode =
  | 'idle'
  | 'between-branes'
  | 'colliding'
  | 'fracturing'
  | 'phase-split';

export type MultiverseAudioEvent =
  | { type: 'between-branes'; entering: boolean }
  | { type: 'collision-approach' }
  | { type: 'collision-impact' }
  | { type: 'timeline-fracture' }
  | { type: 'phase-split' };

export type BhMergerPhaseId = 'inspiral' | 'coalescence' | 'ringdown';

export type TdePhaseId = 'approach' | 'spaghettification' | 'accretion-flare';

export type DirectorRailId = 'grand-flythrough' | 'core-dive' | 'merger-timelapse';

export type RecordAspectRatio = 'native' | '16:9' | '9:16';

export interface SimTelemetry {
  fps: number;
  simTimeMyr: number;
  totalParticles: number;
  starParticles: number;
  nebulaParticles: number;
  dustParticles: number;
  backgroundParticles: number;
  cameraDistanceKpc: number;
  coreRadiusKpc: number;
  blackHoleSpin: number;
  eventHorizonRs: number;
  iscoRs: number;
  solarCircleVelocityKms: number;
  mode: SimulationMode;
  activeTier: QualityTier;
  autoQuality: boolean;
  coreSeparationKpc: number;
  mergerPhase: MergerPhaseId;
  cosmosScenario: CosmosScenarioId;
  wormholeSide: 1 | -1;
  bhMergerPhase: BhMergerPhaseId;
  bhSeparationRs: number;
  gwChirpFactor: number;
  voidInside: boolean;
  voidDistanceMpc: number;
  voidGalaxyCount: number;
  tdePhase: TdePhaseId;
  tdeStretchRatio: number;
  supernovaPhase: SupernovaPhaseId;
  supernovaShockRadiusPc: number;
  supernovaExpansionKms: number;
  supernovaPulsarHz: number;
  supernovaPulsarPower: number;
  scaleDiveTarget: ScaleDiveTargetId;
  scaleDiveLogMeters: number;
  scaleDiveProgress: number;
  scaleDiveBand: ScaleDiveBandId;
  scaleDiveBandLabel: string;
  scaleDiveFormattedScale: string;
  scaleDiveAutoPlaying: boolean;
  multiverseBubbleCount: number;
  multiverseInsideId: string | null;
  multiverseInsideName: string | null;
  multiverseConstantsLabel: string;
  multiverseEvent: MultiverseEventMode;
  rogueCount: number;
  timeScale: number;
  sandboxGalaxyCount: number;
  sandboxHistoryMinMyr: number;
  sandboxHistoryMaxMyr: number;
  sandboxCanRewind: boolean;
  contextLost: boolean;
}

export type CameraMode = 'orbit' | 'director' | 'core' | 'edge';

export interface ProjectedLandmark {
  id: string;
  name: string;
  category: string;
  spectralClass: string;
  summary: string;
  radiusKpc: number;
  orbitalVelocityKms: number;
  /** Screen position in percentage [0..100] */
  xPct: number;
  yPct: number;
  visible: boolean;
}
