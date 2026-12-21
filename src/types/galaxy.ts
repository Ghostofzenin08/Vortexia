export type GalaxyMorphology =
  | 'grand-spiral'
  | 'barred-spiral'
  | 'whirlpool'
  | 'sombrero'
  | 'ring'
  | 'quasar';

export type QualityTier = 'performance' | 'ultra' | 'extreme';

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
  agnJets: boolean;
  jetIntensity: number;
  bloomStrength: number;
  dustOpacity: number;
  nebulaIntensity: number;
  twinkleEnabled: boolean;
  diffractionSpikes: boolean;
  coreTemperatureK: number;
  armTemperatureK: number;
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

export interface StarLandmark {
  id: string;
  name: string;
  category:
    | 'SMBH'
    | 'OB Supergiant'
    | 'H-II Nursery'
    | 'Globular Cluster'
    | 'Exoplanet Host';
  spectralClass: string;
  temperatureK: number;
  massSolar: string;
  distanceKly: number;
  orbitalVelocityKms: number;
  orbitRadius: number;
  orbitAngle: number;
  elevation: number;
  colorHex: string;
  description: string;
}

export interface SimTelemetry {
  fps: number;
  simTimeMyr: number;
  totalParticles: number;
  cameraDistanceKly: number;
  isCoreCloseUp: boolean;
  coreRadiusWorld: number;
}

export type CameraMode = 'orbit' | 'tour' | 'core' | 'edge';
