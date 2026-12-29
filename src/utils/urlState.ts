import { clamp } from '../physics/astrophysics';
import { getPresetById } from '../physics/presets';
import type {
  CosmosScenarioId,
  GalaxyConfig,
  SimulationMode,
} from '../types/galaxy';

const NUMERIC_BOUNDS: Partial<Record<keyof GalaxyConfig, [number, number]>> = {
  seed: [1, 999_999_999],
  starCount: [10_000, 400_000],
  numArms: [1, 8],
  pitchAngleDeg: [6, 42],
  armSpread: [0.08, 1.0],
  bulgeRadius: [2.5, 22],
  bulgeRatio: [0.04, 0.55],
  diskThickness: [0.5, 6.0],
  rotationSpeed: [0, 4.0],
  densityWaveStrength: [0, 1.5],
  patternSpeed: [0, 0.8],
  darkMatterHalo: [0, 1.6],
  blackHoleMass: [0.3, 3.0],
  blackHoleSpin: [0.0, 0.998],
  jetIntensity: [0, 2.2],
  bloomStrength: [0, 2.2],
  dustOpacity: [0, 1.8],
  nebulaIntensity: [0, 2.0],
  coreTemperatureK: [2800, 14000],
  armTemperatureK: [6000, 32000],
  infraredBlend: [0, 1],
};

const SHORT_KEYS: Record<string, keyof GalaxyConfig> = {
  p: 'presetId',
  s: 'seed',
  n: 'starCount',
  a: 'numArms',
  pa: 'pitchAngleDeg',
  as: 'armSpread',
  br: 'bulgeRadius',
  bu: 'bulgeRatio',
  dt: 'diskThickness',
  rs: 'rotationSpeed',
  dw: 'densityWaveStrength',
  ps: 'patternSpeed',
  dm: 'darkMatterHalo',
  bh: 'blackHoleMass',
  spin: 'blackHoleSpin',
  ac: 'alwaysShowCore',
  aj: 'agnJets',
  ji: 'jetIntensity',
  bl: 'bloomStrength',
  du: 'dustOpacity',
  nb: 'nebulaIntensity',
  tw: 'twinkleEnabled',
  sp: 'diffractionSpikes',
  ct: 'coreTemperatureK',
  at: 'armTemperatureK',
  ir: 'infraredBlend',
};

export function encodeConfigToQuery(
  config: GalaxyConfig,
  options?: {
    omitStarCount?: boolean;
    mode?: SimulationMode;
    cosmosScenario?: CosmosScenarioId;
  }
): string {
  if (options?.mode === 'cosmos') {
    const params = new URLSearchParams();
    params.set('mode', 'cosmos');
    params.set('ph', options.cosmosScenario ?? 'wormhole');
    return `?${params.toString()}`;
  }

  const basePreset = getPresetById(config.presetId);
  const params = new URLSearchParams();
  if (options?.mode === 'merger') {
    params.set('mode', 'merger');
  }
  params.set('p', config.presetId);

  for (const [shortKey, prop] of Object.entries(SHORT_KEYS)) {
    if (prop === 'presetId') continue;
    if (options?.omitStarCount && prop === 'starCount') continue;
    const current = config[prop];
    const baseline = basePreset.config[prop];
    if (current === baseline) continue;

    if (typeof current === 'boolean') {
      params.set(shortKey, current ? '1' : '0');
    } else if (typeof current === 'number') {
      const decimals = prop === 'blackHoleSpin' ? 3 : 2;
      const formatted = Number.isInteger(current)
        ? String(current)
        : current.toFixed(decimals).replace(/\.?0+$/, '');
      params.set(shortKey, formatted);
    }
  }

  return `?${params.toString()}`;
}

export function decodeConfigFromQuery(search: string): GalaxyConfig {
  const params = new URLSearchParams(search);
  const presetId = params.get('p') ?? 'vortexia-grand';
  const preset = getPresetById(presetId);
  const next: GalaxyConfig = { ...preset.config };

  for (const [shortKey, prop] of Object.entries(SHORT_KEYS)) {
    if (prop === 'presetId') continue;
    const raw = params.get(shortKey);
    if (raw === null) continue;

    if (typeof next[prop] === 'boolean') {
      (next[prop] as boolean) = raw === '1' || raw === 'true';
    } else if (typeof next[prop] === 'number') {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        const bounds = NUMERIC_BOUNDS[prop];
        (next[prop] as number) = bounds
          ? clamp(parsed, bounds[0], bounds[1])
          : parsed;
      }
    }
  }

  return next;
}

export function decodeModeFromQuery(search: string): SimulationMode {
  const mode = new URLSearchParams(search).get('mode');
  if (mode === 'merger' || mode === 'cosmos') return mode;
  return 'observatory';
}

export function decodeCosmosScenarioFromQuery(search: string): CosmosScenarioId {
  const ph = new URLSearchParams(search).get('ph');
  if (
    ph === 'bh-merger' ||
    ph === 'cosmic-void' ||
    ph === 'tde' ||
    ph === 'supernova' ||
    ph === 'scale-dive' ||
    ph === 'multiverse'
  ) {
    return ph;
  }
  return 'wormhole';
}
