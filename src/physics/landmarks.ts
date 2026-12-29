import { computeKerrMetrics, computeSpiralAngle } from './astrophysics';
import type { GalaxyConfig } from '../types/galaxy';

export type LandmarkCategory =
  | 'core'
  | 'star'
  | 'nebula'
  | 'arm'
  | 'companion'
  | 'ring'
  | 'jet';

export type LandmarkAnchorKind =
  | 'origin'
  | 'spiral-arm'
  | 'ngc-5195'
  | 'ring'
  | 'polar-jet'
  | 'core-feature';

export interface GalaxyLandmark {
  id: string;
  name: string;
  category: LandmarkCategory;
  spectralClass: string;
  summary: string;
  anchor: LandmarkAnchorKind;
  /** Fraction of galaxyRadius (or multiplier of R_s for 'core-feature') */
  radiusFactor: number;
  armIndex?: number;
  angleOffsetRad?: number;
  elevationWorld?: number;
  /** Recommended camera distance (world units) when user clicks to inspect */
  inspectDistance: number;
  /** If true, clicking this landmark dives into the Schwarzschild core */
  isCoreDiveTarget?: boolean;
}

const PRESET_LANDMARKS: Record<string, GalaxyLandmark[]> = {
  'vortexia-grand': [
    {
      id: 'vg-core',
      name: 'Vortexia A* Core',
      category: 'core',
      spectralClass: 'SMBH · K/M Bulge',
      summary:
        'Supermassive black hole embedded in a dense golden spheroid of ancient metal-rich K and M giant stars.',
      anchor: 'origin',
      radiusFactor: 0,
      inspectDistance: 14,
      isCoreDiveTarget: true,
    },
    {
      id: 'vg-ob-cluster',
      name: 'Vela OB Supergiant Knot',
      category: 'star',
      spectralClass: 'O5V–B2Ia · 28,000 K',
      summary:
        'Short-lived blue-white O and B supergiants ignited along the compressed Lin–Shu spiral density-wave ridge.',
      anchor: 'spiral-arm',
      radiusFactor: 0.48,
      armIndex: 0,
      angleOffsetRad: 0.04,
      elevationWorld: 0.4,
      inspectDistance: 16,
    },
    {
      id: 'vg-hii',
      name: 'Cygnus H-II Nursery',
      category: 'nebula',
      spectralClass: 'H-α / O-III · 10,000 K',
      summary:
        'Ionized hydrogen star-forming cloud glowing crimson in Optical and blazing with PAH dust in JWST Mid-IR.',
      anchor: 'spiral-arm',
      radiusFactor: 0.64,
      armIndex: 1,
      angleOffsetRad: -0.06,
      elevationWorld: 0.5,
      inspectDistance: 17,
    },
    {
      id: 'vg-dust',
      name: 'Inner Shock Dust Lane',
      category: 'arm',
      spectralClass: 'Silicate & PAH Dust · 30 K',
      summary:
        'Cold molecular gas and silicate grains piled behind the spiral shock front; opaque in Optical, glowing in JWST IR.',
      anchor: 'spiral-arm',
      radiusFactor: 0.38,
      armIndex: 1,
      angleOffsetRad: -0.19,
      elevationWorld: 0.1,
      inspectDistance: 15,
    },
  ],
  'milky-way': [
    {
      id: 'mw-sgra',
      name: 'Sagittarius A*',
      category: 'core',
      spectralClass: 'SMBH · 4.3×10⁶ M☉',
      summary:
        'The Milky Way’s central supermassive black hole anchored inside the elongated nuclear stellar bar.',
      anchor: 'origin',
      radiusFactor: 0,
      inspectDistance: 14,
      isCoreDiveTarget: true,
    },
    {
      id: 'mw-sun',
      name: 'Solar System · Orion Spur',
      category: 'star',
      spectralClass: 'G2V Main Seq · 5,778 K',
      summary:
        'The Sun orbits ~8.2 kpc from the galactic center at ~220 km/s inside the minor Orion–Cygnus spiral spur.',
      anchor: 'spiral-arm',
      radiusFactor: 0.34,
      armIndex: 0,
      angleOffsetRad: 0.32,
      elevationWorld: 0.25,
      inspectDistance: 15,
    },
    {
      id: 'mw-perseus',
      name: 'Perseus Arm OB Stars',
      category: 'star',
      spectralClass: 'O/B Supergiants · 24,000 K',
      summary:
        'One of the Milky Way’s two primary spiral arms, traced by luminous young blue supergiants and open clusters.',
      anchor: 'spiral-arm',
      radiusFactor: 0.62,
      armIndex: 1,
      angleOffsetRad: 0.02,
      elevationWorld: 0.4,
      inspectDistance: 18,
    },
    {
      id: 'mw-carina',
      name: 'Carina H-II Complex',
      category: 'nebula',
      spectralClass: 'H-II / O3V · 38,000 K',
      summary:
        'Massive star-forming complex sculpted by fierce ultraviolet winds from luminous blue variable stars.',
      anchor: 'spiral-arm',
      radiusFactor: 0.50,
      armIndex: 2,
      angleOffsetRad: -0.05,
      elevationWorld: 0.3,
      inspectDistance: 16,
    },
  ],
  'whirlpool-m51': [
    {
      id: 'm51-core',
      name: 'M51 Seyfert Nucleus',
      category: 'core',
      spectralClass: 'Active Core · K/G Bulge',
      summary:
        'Dust-ringed active galactic nucleus feeding intense spiral density waves excited by its passing companion.',
      anchor: 'origin',
      radiusFactor: 0,
      inspectDistance: 14,
      isCoreDiveTarget: true,
    },
    {
      id: 'm51-ngc5195',
      name: 'NGC 5195 Companion',
      category: 'companion',
      spectralClass: 'SB0 Dwarf · 4,200 K',
      summary:
        'Golden lenticular companion galaxy whose gravitational tide drives M51’s dramatic two-arm grand design.',
      anchor: 'ngc-5195',
      radiusFactor: 1.02,
      elevationWorld: 2.2,
      inspectDistance: 18,
    },
    {
      id: 'm51-hii',
      name: 'Starburst Shock Front',
      category: 'nebula',
      spectralClass: 'H-α Starburst · 21,000 K',
      summary:
        'Tidal compression triggers chains of crimson H-II star-forming nurseries and hot blue supergiant clusters.',
      anchor: 'spiral-arm',
      radiusFactor: 0.56,
      armIndex: 1,
      angleOffsetRad: 0.03,
      elevationWorld: 0.3,
      inspectDistance: 16,
    },
  ],
  'sombrero-m104': [
    {
      id: 'm104-bulge',
      name: 'M104 Golden Bulge',
      category: 'core',
      spectralClass: 'Pop II K/M Giants · 3,900 K',
      summary:
        'Immense luminous spheroid of ancient orange-gold stars surrounding a billion-solar-mass central black hole.',
      anchor: 'origin',
      radiusFactor: 0,
      inspectDistance: 15,
      isCoreDiveTarget: true,
    },
    {
      id: 'm104-ring',
      name: 'Equatorial Dust Ring',
      category: 'ring',
      spectralClass: 'Silicate / PAH Ring · 25 K',
      summary:
        'Symmetric cold dust lane silhouetted razor-sharply against the bulge in Optical and glowing bright in JWST Mid-IR.',
      anchor: 'ring',
      radiusFactor: 0.78,
      angleOffsetRad: 0.35,
      elevationWorld: 0.2,
      inspectDistance: 18,
    },
    {
      id: 'm104-globular',
      name: 'Halo Globular Cluster',
      category: 'star',
      spectralClass: 'Metal-Poor Pop II · 4,600 K',
      summary:
        'One of ~2,000 ancient gravitationally bound star clusters orbiting high in Sombrero’s dark-matter halo.',
      anchor: 'ring',
      radiusFactor: 0.52,
      angleOffsetRad: 2.35,
      elevationWorld: 10.5,
      inspectDistance: 18,
    },
  ],
  'hoags-ring': [
    {
      id: 'hoag-core',
      name: 'Ancient Spheroid Core',
      category: 'core',
      spectralClass: 'Red/Gold Giants · 3,750 K',
      summary:
        'Old, low-dust elliptical core detached from the outer starburst ring by a remarkably empty annular gap.',
      anchor: 'origin',
      radiusFactor: 0,
      inspectDistance: 14,
      isCoreDiveTarget: true,
    },
    {
      id: 'hoag-ring-ob',
      name: 'Detached Sapphire Ring',
      category: 'ring',
      spectralClass: 'Hot O/B Stars · 22,500 K',
      summary:
        'Young, luminous blue supergiant ring likely forged by a past galactic accretion or bar-instability event.',
      anchor: 'ring',
      radiusFactor: 0.66,
      angleOffsetRad: 0.5,
      elevationWorld: 0.3,
      inspectDistance: 17,
    },
  ],
  'quasar-agn': [
    {
      id: 'agn-core',
      name: 'Superheated Quasar Core',
      category: 'core',
      spectralClass: 'Active SMBH · 10⁸–10⁹ M☉',
      summary:
        'Actively accreting supermassive black hole outshining its surrounding host galaxy in relativistic plasma.',
      anchor: 'origin',
      radiusFactor: 0,
      inspectDistance: 15,
      isCoreDiveTarget: true,
    },
    {
      id: 'agn-jet',
      name: 'Relativistic AGN Jet',
      category: 'jet',
      spectralClass: 'Synchrotron Plasma · ~0.99c',
      summary:
        'Magnetically collimated beam of magnetized plasma launched from the black hole’s polar ergosphere.',
      anchor: 'polar-jet',
      radiusFactor: 0,
      elevationWorld: 16.0,
      inspectDistance: 22,
    },
    {
      id: 'agn-arm',
      name: 'Host Spiral OB Ridge',
      category: 'star',
      spectralClass: 'B-Type Supergiants · 19,500 K',
      summary:
        'Three-arm spiral host galaxy illuminated by hot blue stars and dust-rich star-forming knots.',
      anchor: 'spiral-arm',
      radiusFactor: 0.56,
      armIndex: 0,
      angleOffsetRad: 0.05,
      elevationWorld: 0.3,
      inspectDistance: 17,
    },
  ],
};

export const CORE_DIVE_LANDMARKS: GalaxyLandmark[] = [
  {
    id: 'bh-photon-ring',
    name: '1.5 R_s Photon Ring',
    category: 'core',
    spectralClass: 'Null Geodesic Orbit',
    summary:
      'Unstable circular photon orbit where light loops multiple times around the shadow before escaping.',
    anchor: 'core-feature',
    radiusFactor: 2.65,
    angleOffsetRad: 0.0,
    elevationWorld: 2.1,
    inspectDistance: 10,
  },
  {
    id: 'bh-isco',
    name: '3 R_s ISCO · Hot Disk',
    category: 'star',
    spectralClass: 'Thermal Plasma · ~10,800 K',
    summary:
      'Innermost Stable Circular Orbit — the white-hot inner edge of the Shakura–Sunyaev accretion disk.',
    anchor: 'core-feature',
    radiusFactor: 4.2,
    angleOffsetRad: -0.45,
    elevationWorld: 0.0,
    inspectDistance: 10,
  },
  {
    id: 'bh-doppler',
    name: 'Doppler-Beamed Side',
    category: 'nebula',
    spectralClass: 'Relativistic g³·⁵ Boost',
    summary:
      'Plasma orbiting toward the camera is relativistically brightened and blueshifted into incandescent white-gold.',
    anchor: 'core-feature',
    radiusFactor: 6.4,
    angleOffsetRad: 2.6,
    elevationWorld: 0.0,
    inspectDistance: 11,
  },
];

export function getLandmarksForPreset(
  presetId: string,
  inCoreView: boolean
): GalaxyLandmark[] {
  if (inCoreView) return CORE_DIVE_LANDMARKS;
  return PRESET_LANDMARKS[presetId] ?? PRESET_LANDMARKS['vortexia-grand']!;
}

/**
 * Computes the live 3D world-space position of a landmark co-rotating with the
 * galaxy's spiral pattern speed (or anchored to the enlarged Schwarzschild core).
 */
export function evaluateLandmarkWorldPosition(
  landmark: GalaxyLandmark,
  config: GalaxyConfig,
  simTime: number
): [number, number, number] {
  const R = config.galaxyRadius;
  const patternAngle = config.patternSpeed * simTime;

  if (landmark.anchor === 'origin') {
    return [0, landmark.elevationWorld ?? 0, 0];
  }

  if (landmark.anchor === 'polar-jet') {
    const massScale = Math.max(0.4, Math.min(3.0, config.blackHoleMass));
    const y = (landmark.elevationWorld ?? 15) * (0.8 + massScale * 0.25);
    return [0, y, 0];
  }

  if (landmark.anchor === 'core-feature') {
    const rs = 0.62 * Math.max(0.3, Math.min(3.0, config.blackHoleMass));
    const kerr = computeKerrMetrics(config.blackHoleSpin);
    const radiusMult =
      landmark.id === 'bh-isco'
        ? Math.max(1.25, kerr.rIscoRs + 0.85)
        : landmark.radiusFactor;
    const r = radiusMult * rs;
    const angle = landmark.angleOffsetRad ?? 0;
    const y = (landmark.elevationWorld ?? 0) * rs;
    return [Math.cos(angle) * r, y, Math.sin(angle) * r];
  }

  if (landmark.anchor === 'ngc-5195') {
    const tipR = R * 0.86;
    const tipAngle = computeSpiralAngle(
      tipR,
      0,
      config.numArms,
      config.pitchAngleDeg,
      config.barStrength,
      config.bulgeRadius
    );
    const compR = R * landmark.radiusFactor;
    const angle = tipAngle + 0.16 + patternAngle;
    return [Math.cos(angle) * compR, landmark.elevationWorld ?? 2.2, Math.sin(angle) * compR];
  }

  if (landmark.anchor === 'ring') {
    const r = R * landmark.radiusFactor;
    const angle = (landmark.angleOffsetRad ?? 0) + patternAngle * 0.65;
    return [Math.cos(angle) * r, landmark.elevationWorld ?? 0, Math.sin(angle) * r];
  }

  // Spiral arm anchor (co-rotates cleanly with density wave pattern)
  const r = R * landmark.radiusFactor;
  const baseAngle = computeSpiralAngle(
    r,
    landmark.armIndex ?? 0,
    config.numArms,
    config.pitchAngleDeg,
    config.barStrength,
    config.bulgeRadius
  );
  const angle = baseAngle + (landmark.angleOffsetRad ?? 0) + patternAngle;
  return [Math.cos(angle) * r, landmark.elevationWorld ?? 0, Math.sin(angle) * r];
}
