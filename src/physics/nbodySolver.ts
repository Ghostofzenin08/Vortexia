/**
 * Restricted N-body sandbox integrator (Toomre & Toomre style) using fixed-step
 * Kick-Drift-Kick Velocity-Verlet:
 *   - Tracer stars move in the combined analytic potentials of all active galaxies
 *     (Hernquist bulge + Miyamoto-Nagai disk + full NFW halo + central SMBH)
 *     and any rogue black holes or hypergiant rogue stars, with no star-star self-gravity.
 *   - Galactic cores attract each other pairwise as softened point-like masses using an
 *     effective enclosed core mass (bulge + disk + 0.35 * halo + SMBH) so pair
 *     orbits conserve momentum, rather than integrating the extended halo force.
 *   - Integration is symplectic only when Chandrasekhar dynamical friction is off
 *     (0) and no rogues are active; friction dissipates core orbital energy.
 *   - Rogue Plummer bodies respond to all cores and perturb stars one-way
 *     without gravitational back-reaction on the cores (momentum not conserved).
 */

import {
  clamp,
  createSeededRng,
  lerp,
  sampleExponentialRadius,
  srgbToLinearColor,
  temperatureToLinearColor,
} from './astrophysics';
import {
  addGalaxyAcceleration,
  buildPotentialParams,
  computeCircularVelocitySim,
  computeNfwDensitySim,
  erfApprox,
  G_SIM,
  rotateByTilt,
  type GalaxyPotentialParams,
} from './potentials';
import type { MergerPhaseId, RogueBodyKind } from '../types/galaxy';

export type MergerScenarioId = 'mw-andromeda' | 'm51-flyby' | 'solo-sandbox';

export const MAX_SANDBOX_CORES = 4;
export const MAX_SANDBOX_ROGUES = 10;

export interface GalaxyCoreState {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ax: number;
  ay: number;
  az: number;
  massScale: number;
  tiltX: number;
  tiltZ: number;
  /** Effective dynamical core mass used for mutual core-core orbit */
  effectiveMass: number;
  potential: GalaxyPotentialParams;
}

export interface RogueBlackHole {
  id: number;
  kind: RogueBodyKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Mass in 1e10 M_sun (Plummer potential) */
  mass: number;
  /** Softening length in world units */
  softening: number;
}

export interface NBodySandboxState {
  scenario: MergerScenarioId;
  starCount: number;
  simTime: number;
  fixedDt: number;
  darkMatterHalo: number;
  dynamicalFriction: number;
  cores: GalaxyCoreState[];
  rogues: RogueBlackHole[];
  /** Interleaved XYZ star positions [x0, y0, z0, ...] */
  positions: Float32Array;
  /** Interleaved XYZ star velocities */
  velocities: Float32Array;
  /** Interleaved XYZ star accelerations (persisted for Kick-Drift-Kick reuse) */
  accelerations: Float32Array;
  /** Interleaved RGB colors [r0, g0, b0, ...] */
  colors: Float32Array;
  sizes: Float32Array;
  brightness: Float32Array;
  /** Galaxy core index (0..3) */
  galaxyIndex: Uint8Array;
  /** 0 = star, 1 = diffuse nebular/gas cloud, 2 = H-II starburst seed */
  particleKind: Float32Array;
  /** Smoothed tidal shock-compression scalar [0..1] for gas-tagged particles */
  shock: Float32Array;
}

const CORE_PAIR_SOFTENING = 2.8; // world units (1.4 kpc)
const COULOMB_LOG = 3.2;

/**
 * Effective enclosed core mass approximation for point-like core-core attraction:
 * includes 35% of the NFW halo characteristic mass (while stars feel the full
 * extended NFW profile) to keep mutual core forces symmetric and momentum-conserving.
 */
function computeEffectiveCoreMass(p: GalaxyPotentialParams): number {
  return p.bulgeMass + p.diskMass + 0.35 * p.haloMass + p.smbhMass;
}

/**
 * Adds symmetric mutual gravitational acceleration + optional Chandrasekhar dynamical
 * friction between a pair of galactic cores (accumulating onto ax/ay/az).
 */
function accumulateCorePairForce(
  c0: GalaxyCoreState,
  c1: GalaxyCoreState,
  dynamicalFriction: number
): void {
  const dx = c1.x - c0.x;
  const dy = c1.y - c0.y;
  const dz = c1.z - c0.z;
  const r2 = dx * dx + dy * dy + dz * dz;
  const r = Math.sqrt(r2);
  const softR2 = r2 + CORE_PAIR_SOFTENING * CORE_PAIR_SOFTENING;
  const invR3 = 1.0 / (softR2 * Math.sqrt(softR2));

  // Exact symmetric softened pair force F_12 = G M0 M1 / (r^2 + eps^2)^(3/2) * r_12
  const fPair = G_SIM * invR3;
  c0.ax += fPair * c1.effectiveMass * dx;
  c0.ay += fPair * c1.effectiveMass * dy;
  c0.az += fPair * c1.effectiveMass * dz;

  c1.ax -= fPair * c0.effectiveMass * dx;
  c1.ay -= fPair * c0.effectiveMass * dy;
  c1.az -= fPair * c0.effectiveMass * dz;

  // Chandrasekhar dynamical friction from overlapping dark matter halos
  if (dynamicalFriction > 0 && r > 0.25) {
    const rvx = c1.vx - c0.vx;
    const rvy = c1.vy - c0.vy;
    const rvz = c1.vz - c0.vz;
    const vRel = Math.sqrt(rvx * rvx + rvy * rvy + rvz * rvz);

    if (vRel > 0.05) {
      const rho0At1 = computeNfwDensitySim(
        r,
        Math.max(c0.potential.haloMass, 12.0 * c0.massScale),
        c0.potential.haloScaleR
      );
      const rho1At0 = computeNfwDensitySim(
        r,
        Math.max(c1.potential.haloMass, 12.0 * c1.massScale),
        c1.potential.haloScaleR
      );
      const rhoMean = 0.5 * (rho0At1 + rho1At0);

      // Velocity dispersion sigma ~ v_c / sqrt(2)
      const sigma = 2.6;
      const X = vRel / (Math.SQRT2 * sigma);
      const chandrasekharBracket =
        erfApprox(X) - (2.0 * X * Math.exp(-X * X)) / Math.sqrt(Math.PI);

      const mReduced =
        (c0.effectiveMass * c1.effectiveMass) /
        Math.max(c0.effectiveMass + c1.effectiveMass, 1e-6);
      const dragMag =
        dynamicalFriction *
        (4.0 * Math.PI * G_SIM * G_SIM * mReduced * rhoMean * COULOMB_LOG * chandrasekharBracket) /
        (vRel * vRel * vRel + 0.15);

      const totalM = Math.max(c0.effectiveMass + c1.effectiveMass, 1e-6);
      const scale0 = (dragMag * c1.effectiveMass) / totalM;
      const scale1 = (dragMag * c0.effectiveMass) / totalM;

      c0.ax += scale0 * rvx;
      c0.ay += scale0 * rvy;
      c0.az += scale0 * rvz;

      c1.ax -= scale1 * rvx;
      c1.ay -= scale1 * rvy;
      c1.az -= scale1 * rvz;
    }
  }
}

/**
 * Evaluates mutual gravitational acceleration + optional Chandrasekhar dynamical
 * friction between two galactic cores. Conserves core-pair linear momentum
 * (dissipates orbital energy when dynamicalFriction > 0, breaking symplecticity).
 */
export function computeCorePairAccelerations(
  c0: GalaxyCoreState,
  c1: GalaxyCoreState,
  dynamicalFriction: number
): void {
  c0.ax = 0;
  c0.ay = 0;
  c0.az = 0;
  c1.ax = 0;
  c1.ay = 0;
  c1.az = 0;
  accumulateCorePairForce(c0, c1, dynamicalFriction);
}

/**
 * Evaluates all pairwise mutual gravitational accelerations + optional dynamical
 * friction across 1..4 active galactic cores.
 */
export function computeAllCoreAccelerations(
  cores: GalaxyCoreState[],
  dynamicalFriction: number
): void {
  const n = cores.length;
  for (let i = 0; i < n; i++) {
    const c = cores[i]!;
    c.ax = 0;
    c.ay = 0;
    c.az = 0;
  }
  for (let i = 0; i < n; i++) {
    const ci = cores[i]!;
    for (let j = i + 1; j < n; j++) {
      accumulateCorePairForce(ci, cores[j]!, dynamicalFriction);
    }
  }
}

/** Total mechanical energy (K + U) of the two-core pair (used in conservation tests). */
export function computeCorePairEnergy(
  c0: GalaxyCoreState,
  c1: GalaxyCoreState
): number {
  const k0 = 0.5 * c0.effectiveMass * (c0.vx * c0.vx + c0.vy * c0.vy + c0.vz * c0.vz);
  const k1 = 0.5 * c1.effectiveMass * (c1.vx * c1.vx + c1.vy * c1.vy + c1.vz * c1.vz);
  const dx = c1.x - c0.x;
  const dy = c1.y - c0.y;
  const dz = c1.z - c0.z;
  const rSoft = Math.sqrt(
    dx * dx + dy * dy + dz * dz + CORE_PAIR_SOFTENING * CORE_PAIR_SOFTENING
  );
  const u = -(G_SIM * c0.effectiveMass * c1.effectiveMass) / rSoft;
  return k0 + k1 + u;
}

/** Total linear momentum vector of the two-core pair. */
export function computeCorePairMomentum(
  c0: GalaxyCoreState,
  c1: GalaxyCoreState
): [number, number, number] {
  return [
    c0.effectiveMass * c0.vx + c1.effectiveMass * c1.vx,
    c0.effectiveMass * c0.vy + c1.effectiveMass * c1.vy,
    c0.effectiveMass * c0.vz + c1.effectiveMass * c1.vz,
  ];
}

function populateGalaxyStars(
  state: NBodySandboxState,
  coreIndex: number,
  startIdx: number,
  count: number,
  maxRadius: number,
  seed: number
): void {
  const rng = createSeededRng(seed);
  const core = state.cores[coreIndex]!;
  const { tiltX, tiltZ } = core;
  const bulgeCount = Math.floor(count * 0.16);
  const numArms = coreIndex === 2 ? 3 : 2;

  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    const o3 = idx * 3;
    const isBulge = i < bulgeCount;

    let lx: number;
    let ly: number;
    let lz: number;
    let lvx: number;
    let lvy: number;
    let lvz: number;
    let temp: number;
    let size: number;
    let bright: number;
    let kind = 0;

    if (isBulge) {
      const r = 0.75 + Math.pow(rng.next(), 1.35) * (maxRadius * 0.24);
      const theta = rng.range(0, Math.PI * 2);
      const cosPhi = rng.range(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      lx = r * sinPhi * Math.cos(theta);
      lz = r * sinPhi * Math.sin(theta);
      ly = r * cosPhi * 0.52;

      const vc = computeCircularVelocitySim(Math.max(0.6, Math.hypot(lx, lz)), core.potential);
      const speed = vc * rng.range(0.55, 0.92);
      const phi = Math.atan2(lz, lx);
      lvx = -Math.sin(phi) * speed + rng.gaussian(0, vc * 0.22);
      lvz = Math.cos(phi) * speed + rng.gaussian(0, vc * 0.22);
      lvy = rng.gaussian(0, vc * 0.24);
      const coreFrac = 1.0 - clamp(r / (maxRadius * 0.25), 0, 1);
      temp = rng.range(3500, 4900) + coreFrac * 1100;
      size = rng.range(0.65, 1.35);
      bright = lerp(0.16, 0.42, Math.pow(rng.next(), 1.6));
    } else {
      const r = clamp(
        sampleExponentialRadius(rng, maxRadius * 0.38, maxRadius),
        1.1,
        maxRadius
      );
      const armOffset = (i % numArms) * ((Math.PI * 2) / numArms);
      const inArm = rng.next() < 0.78;
      const spiralPerturb = inArm
        ? armOffset + 2.65 * Math.log(1 + r / 3.0) + rng.gaussian(0, 0.26)
        : rng.range(0, Math.PI * 2);
      const angle = spiralPerturb;

      lx = Math.cos(angle) * r;
      lz = Math.sin(angle) * r;
      ly = rng.gaussian(0, 0.38 * (1 - 0.5 * (r / maxRadius)));

      // Exact circular speed from Hernquist + Miyamoto-Nagai + NFW potential
      const vc = computeCircularVelocitySim(r, core.potential);
      const vTangential = vc * (1 + rng.gaussian(0, 0.045));
      const vRadial = rng.gaussian(0, vc * 0.045);

      lvx = -Math.sin(angle) * vTangential + Math.cos(angle) * vRadial;
      lvz = Math.cos(angle) * vTangential + Math.sin(angle) * vRadial;
      lvy = rng.gaussian(0, vc * 0.032);

      const rNorm = r / maxRadius;
      const lumTail = Math.pow(rng.next(), 1.9);
      const gasRoll = inArm ? rng.next() : 1.0;

      // ~9.2% of total sandbox particles are gas-tagged (4.5% H-II starburst knots + 4.7% diffuse spiral gas)
      if (gasRoll < 0.068) {
        // Dense molecular/H-II starburst knot (ignites vividly when aShock > 0.15)
        kind = 2;
        temp = 17500;
        size = rng.range(1.9, 3.3);
        bright = rng.range(0.28, 0.58);
      } else if (gasRoll < 0.140) {
        // Diffuse spiral gas / reflection nebula cloud
        kind = 1;
        temp = coreIndex === 0 ? rng.range(11500, 19500) : rng.range(9200, 16500);
        size = rng.range(2.2, 3.8);
        bright = rng.range(0.10, 0.22);
      } else {
        temp =
          coreIndex === 0
            ? lerp(rng.range(4800, 7400), rng.range(13000, 27000), Math.pow(rNorm, 0.58))
            : coreIndex === 1
              ? lerp(rng.range(3300, 4800), rng.range(7200, 12500), Math.pow(rNorm, 0.82))
              : lerp(rng.range(9500, 15000), rng.range(20000, 30000), Math.pow(rNorm, 0.65));
        size = rng.range(0.55, 1.35) + lumTail * 0.55;
        bright = lerp(0.18, 0.78, lumTail) * (inArm ? 1.02 : 0.56);
      }
    }

    const [wx, wy, wz] = rotateByTilt(lx, ly, lz, tiltX, tiltZ);
    const [wvx, wvy, wvz] = rotateByTilt(lvx, lvy, lvz, tiltX, tiltZ);

    state.positions[o3] = core.x + wx;
    state.positions[o3 + 1] = core.y + wy;
    state.positions[o3 + 2] = core.z + wz;

    state.velocities[o3] = core.vx + wvx;
    state.velocities[o3 + 1] = core.vy + wvy;
    state.velocities[o3 + 2] = core.vz + wvz;

    let cr: number;
    let cg: number;
    let cb: number;
    if (kind === 2) {
      // Soft cool-lavender pre-shock molecular knot; ignites into Hubble H-alpha crimson on tidal compression
      [cr, cg, cb] = srgbToLinearColor([
        rng.range(0.68, 0.86),
        rng.range(0.42, 0.58),
        rng.range(0.76, 0.94),
      ]);
    } else if (coreIndex === 2 && !isBulge) {
      // Dropped Galaxy #3: vivid electric amethyst & ice-cyan spiral palette
      const tCol = clamp(Math.hypot(lx, lz) / maxRadius, 0, 1);
      [cr, cg, cb] = srgbToLinearColor([
        lerp(0.86, 0.44, tCol),
        lerp(0.62, 0.84, tCol),
        1.0,
      ]);
    } else if (coreIndex >= 3 && !isBulge) {
      // Dropped Galaxy #4: luminous emerald-aqua & sunlit gold starburst spiral
      const tCol = clamp(Math.hypot(lx, lz) / maxRadius, 0, 1);
      [cr, cg, cb] = srgbToLinearColor([
        lerp(1.0, 0.32, tCol),
        lerp(0.84, 0.96, tCol),
        lerp(0.48, 0.84, tCol),
      ]);
    } else {
      [cr, cg, cb] = temperatureToLinearColor(temp, 1.40);
    }

    state.colors[o3] = cr;
    state.colors[o3 + 1] = cg;
    state.colors[o3 + 2] = cb;

    state.sizes[idx] = size;
    state.brightness[idx] = bright;
    state.galaxyIndex[idx] = coreIndex;
    state.particleKind[idx] = kind;
    state.shock[idx] = 0;
  }
}

export function createMergerSandbox(options: {
  scenario: MergerScenarioId;
  starCount: number;
  darkMatterHalo: number;
  blackHoleMass: number;
  seed?: number;
  dynamicalFriction?: number;
}): NBodySandboxState {
  const starCount = clamp(Math.floor(options.starCount), 4_000, 65_536);
  const seed = options.seed ?? 202612;
  const dm = clamp(options.darkMatterHalo, 0, 1.6);

  const primaryScale = 1.0;
  const primaryTiltX = 0.08;
  const primaryTiltZ = -0.05;
  const p0 = buildPotentialParams(
    dm,
    options.blackHoleMass,
    primaryScale,
    primaryTiltX,
    primaryTiltZ
  );
  const m0 = computeEffectiveCoreMass(p0);

  if (options.scenario === 'solo-sandbox') {
    const soloCore: GalaxyCoreState = {
      id: 0,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      ax: 0,
      ay: 0,
      az: 0,
      massScale: primaryScale,
      tiltX: primaryTiltX,
      tiltZ: primaryTiltZ,
      effectiveMass: m0,
      potential: p0,
    };

    const state: NBodySandboxState = {
      scenario: options.scenario,
      starCount,
      simTime: 0,
      fixedDt: 0.032,
      darkMatterHalo: dm,
      dynamicalFriction: options.dynamicalFriction ?? 0.55,
      cores: [soloCore],
      rogues: [],
      positions: new Float32Array(starCount * 3),
      velocities: new Float32Array(starCount * 3),
      accelerations: new Float32Array(starCount * 3),
      colors: new Float32Array(starCount * 3),
      sizes: new Float32Array(starCount),
      brightness: new Float32Array(starCount),
      galaxyIndex: new Uint8Array(starCount),
      particleKind: new Float32Array(starCount),
      shock: new Float32Array(starCount),
    };

    populateGalaxyStars(state, 0, 0, starCount, 26.0, seed);
    computeAllCoreAccelerations(state.cores, state.dynamicalFriction);
    computeAllStarAccelerations(state);
    return state;
  }

  const companionScale = options.scenario === 'm51-flyby' ? 0.42 : 0.65;
  const companionTiltX = 0.48;
  const companionTiltZ = 0.26;
  const p1 = buildPotentialParams(
    dm,
    options.blackHoleMass * 0.7,
    companionScale,
    companionTiltX,
    companionTiltZ
  );

  const m1 = computeEffectiveCoreMass(p1);
  const totalM = m0 + m1;

  // Center-of-mass frame initial orbital separation and grazing prograde velocity
  const sepX = options.scenario === 'm51-flyby' ? 38.0 : 44.0;
  const sepY = options.scenario === 'm51-flyby' ? 5.5 : 8.0;
  const sepZ = options.scenario === 'm51-flyby' ? -18.0 : -14.0;
  const rSep = Math.hypot(sepX, sepY, sepZ);

  const vCircPair = Math.sqrt((G_SIM * totalM) / rSep);
  const tangSpeed =
    options.scenario === 'm51-flyby' ? vCircPair * 0.72 : vCircPair * 0.56;
  const inwardSpeed =
    options.scenario === 'm51-flyby' ? vCircPair * 0.34 : vCircPair * 0.42;

  const ux = sepX / rSep;
  const uy = sepY / rSep;
  const uz = sepZ / rSep;
  const tx = -uz / Math.max(Math.hypot(ux, uz), 1e-4);
  const tz = ux / Math.max(Math.hypot(ux, uz), 1e-4);

  const relVx = -ux * inwardSpeed + tx * tangSpeed;
  const relVy = -uy * inwardSpeed * 0.6;
  const relVz = -uz * inwardSpeed + tz * tangSpeed;

  const f0 = m1 / totalM;
  const f1 = m0 / totalM;

  const core0: GalaxyCoreState = {
    id: 0,
    x: -sepX * f0,
    y: -sepY * f0,
    z: -sepZ * f0,
    vx: -relVx * f0,
    vy: -relVy * f0,
    vz: -relVz * f0,
    ax: 0,
    ay: 0,
    az: 0,
    massScale: primaryScale,
    tiltX: primaryTiltX,
    tiltZ: primaryTiltZ,
    effectiveMass: m0,
    potential: p0,
  };

  const core1: GalaxyCoreState = {
    id: 1,
    x: sepX * f1,
    y: sepY * f1,
    z: sepZ * f1,
    vx: relVx * f1,
    vy: relVy * f1,
    vz: relVz * f1,
    ax: 0,
    ay: 0,
    az: 0,
    massScale: companionScale,
    tiltX: companionTiltX,
    tiltZ: companionTiltZ,
    effectiveMass: m1,
    potential: p1,
  };

  const state: NBodySandboxState = {
    scenario: options.scenario,
    starCount,
    simTime: 0,
    fixedDt: 0.032, // 0.32 Myr per Leapfrog step
    darkMatterHalo: dm,
    dynamicalFriction: options.dynamicalFriction ?? 0.55,
    cores: [core0, core1],
    rogues: [],
    positions: new Float32Array(starCount * 3),
    velocities: new Float32Array(starCount * 3),
    accelerations: new Float32Array(starCount * 3),
    colors: new Float32Array(starCount * 3),
    sizes: new Float32Array(starCount),
    brightness: new Float32Array(starCount),
    galaxyIndex: new Uint8Array(starCount),
    particleKind: new Float32Array(starCount),
    shock: new Float32Array(starCount),
  };

  const primaryStars = Math.floor(starCount * (options.scenario === 'm51-flyby' ? 0.68 : 0.58));
  const companionStars = starCount - primaryStars;

  populateGalaxyStars(state, 0, 0, primaryStars, 26.0, seed);
  populateGalaxyStars(
    state,
    1,
    primaryStars,
    companionStars,
    options.scenario === 'm51-flyby' ? 16.5 : 21.0,
    seed + 7919
  );

  // Initialize a(t=0) for Kick-Drift-Kick Velocity Verlet
  computeAllCoreAccelerations(state.cores, state.dynamicalFriction);
  computeAllStarAccelerations(state);

  return state;
}

export function updateSandboxDarkMatter(
  state: NBodySandboxState,
  darkMatterHalo: number,
  blackHoleMass: number
): void {
  state.darkMatterHalo = clamp(darkMatterHalo, 0, 1.6);
  for (const core of state.cores) {
    core.potential = buildPotentialParams(
      state.darkMatterHalo,
      core.id === 0 ? blackHoleMass : blackHoleMass * Math.max(0.55, core.massScale),
      core.massScale,
      core.tiltX,
      core.tiltZ
    );
    core.effectiveMass = computeEffectiveCoreMass(core.potential);
  }
}

// Reusable per-step active overlap-pair cache (max 6 pairs for 4 cores; zero heap allocs)
const SHOCK_MAX_SEP_WORLD = 36.0; // 18 kpc (1 world unit = 0.5 kpc)
const SHOCK_DECAY_TAU = 4.5; // 45 Myr (1 simTime unit = 10 Myr)
const MAX_OVERLAP_PAIRS = 6;
const PAIR_MX = new Float64Array(MAX_OVERLAP_PAIRS);
const PAIR_MY = new Float64Array(MAX_OVERLAP_PAIRS);
const PAIR_MZ = new Float64Array(MAX_OVERLAP_PAIRS);
const PAIR_UX = new Float64Array(MAX_OVERLAP_PAIRS);
const PAIR_UY = new Float64Array(MAX_OVERLAP_PAIRS);
const PAIR_UZ = new Float64Array(MAX_OVERLAP_PAIRS);
const PAIR_PROX = new Float64Array(MAX_OVERLAP_PAIRS);
const PAIR_INV_2LONG2 = new Float64Array(MAX_OVERLAP_PAIRS);
const PAIR_INV_2PERP2 = new Float64Array(MAX_OVERLAP_PAIRS);

export function computeAllStarAccelerations(
  state: NBodySandboxState,
  shockDt = 0
): void {
  const { positions, accelerations, starCount, cores, rogues, particleKind, shock } = state;
  const coreCount = cores.length;
  const rogueCount = rogues.length;

  // Precompute active overlapping galactic core pairs (< 18 kpc) once per Leapfrog step
  let overlapCount = 0;
  const updateShock = shockDt > 0;
  const shockDecay = updateShock ? Math.exp(-shockDt / SHOCK_DECAY_TAU) : 1.0;
  const shockRise = updateShock ? 1.0 - Math.exp(-shockDt * 2.8) : 0.0;

  if (updateShock && coreCount >= 2) {
    for (let a = 0; a < coreCount; a++) {
      const ca = cores[a]!;
      for (let b = a + 1; b < coreCount; b++) {
        const cb = cores[b]!;
        const dx = cb.x - ca.x;
        const dy = cb.y - ca.y;
        const dz = cb.z - ca.z;
        const sep = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (sep < SHOCK_MAX_SEP_WORLD && overlapCount < MAX_OVERLAP_PAIRS) {
          const invSep = sep > 1e-3 ? 1.0 / sep : 0.0;
          const proxRaw = clamp((SHOCK_MAX_SEP_WORLD - sep) / 26.0, 0, 1);
          // Smooth S-curve ramp as cores enter the < 18 kpc tidal compression zone
          const prox = proxRaw * proxRaw * (3.0 - 2.0 * proxRaw);
          const halfLong = Math.max(8.5, sep * 0.54 + 4.0);
          const perpSigma = Math.max(7.2, 11.5 - 3.0 * prox);

          PAIR_MX[overlapCount] = 0.5 * (ca.x + cb.x);
          PAIR_MY[overlapCount] = 0.5 * (ca.y + cb.y);
          PAIR_MZ[overlapCount] = 0.5 * (ca.z + cb.z);
          PAIR_UX[overlapCount] = dx * invSep;
          PAIR_UY[overlapCount] = dy * invSep;
          PAIR_UZ[overlapCount] = dz * invSep;
          PAIR_PROX[overlapCount] = prox;
          PAIR_INV_2LONG2[overlapCount] = 0.5 / (halfLong * halfLong);
          PAIR_INV_2PERP2[overlapCount] = 0.5 / (perpSigma * perpSigma);
          overlapCount++;
        }
      }
    }
  }

  for (let i = 0; i < starCount; i++) {
    const o3 = i * 3;
    const x = positions[o3]!;
    const y = positions[o3 + 1]!;
    const z = positions[o3 + 2]!;

    accelerations[o3] = 0;
    accelerations[o3 + 1] = 0;
    accelerations[o3 + 2] = 0;

    for (let cIdx = 0; cIdx < coreCount; cIdx++) {
      const c = cores[cIdx]!;
      addGalaxyAcceleration(x, y, z, c.x, c.y, c.z, c.potential, accelerations, o3);
    }

    let rogueExcite = 0;
    for (let rIdx = 0; rIdx < rogueCount; rIdx++) {
      const rogue = rogues[rIdx]!;
      const dx = x - rogue.x;
      const dy = y - rogue.y;
      const dz = z - rogue.z;
      const r2 = dx * dx + dy * dy + dz * dz;
      const dist2 = r2 + rogue.softening * rogue.softening;
      const invD3 = -(G_SIM * rogue.mass) / (dist2 * Math.sqrt(dist2));
      accelerations[o3] = accelerations[o3]! + dx * invD3;
      accelerations[o3 + 1] = accelerations[o3 + 1]! + dy * invD3;
      accelerations[o3 + 2] = accelerations[o3 + 2]! + dz * invD3;
      if (updateShock && r2 < 72.0) {
        const re = (1.0 - r2 / 72.0) * 0.85;
        if (re > rogueExcite) rogueExcite = re;
      }
    }

    // Zero-extra-pass shock-heating scalar for gas-tagged particles (~9% of sandbox)
    if (updateShock) {
      const kind = particleKind[i]!;
      if (kind >= 0.5) {
        let s = shock[i]! * shockDecay;
        let targetExcite = rogueExcite;
        for (let pIdx = 0; pIdx < overlapCount; pIdx++) {
          const rx = x - PAIR_MX[pIdx]!;
          const ry = y - PAIR_MY[pIdx]!;
          const rz = z - PAIR_MZ[pIdx]!;
          const r2Mid = rx * rx + ry * ry + rz * rz;
          if (r2Mid > 625.0) continue; // > 12.5 kpc from overlap midpoint
          const along = rx * PAIR_UX[pIdx]! + ry * PAIR_UY[pIdx]! + rz * PAIR_UZ[pIdx]!;
          const perp2 = r2Mid - along * along;
          const expo =
            along * along * PAIR_INV_2LONG2[pIdx]! +
            (perp2 > 0 ? perp2 : 0) * PAIR_INV_2PERP2[pIdx]!;
          if (expo < 4.5) {
            const corridor = Math.exp(-expo);
            const ex = PAIR_PROX[pIdx]! * corridor * (kind > 1.5 ? 1.32 : 0.92);
            if (ex > targetExcite) targetExcite = ex;
          }
        }
        if (targetExcite > s) {
          s += (targetExcite - s) * shockRise;
        }
        shock[i] = s > 1.0 ? 1.0 : s < 0.0005 ? 0.0 : s;
      }
    }
  }
}

/**
 * Advances the multi-galaxy + rogue-body system by one Kick-Drift-Kick
 * Velocity-Verlet step of fixed duration dt (symplectic only with friction = 0
 * and no active one-way rogue perturbers).
 */
const TMP_ROGUE_ACC = new Float64Array(3);

export function stepVelocityVerlet(state: NBodySandboxState, dt = state.fixedDt): void {
  const halfDt = 0.5 * dt;
  const { cores, positions, velocities, accelerations, starCount, rogues } = state;
  const coreCount = cores.length;

  // 1. Half-kick cores + drift cores
  for (let cIdx = 0; cIdx < coreCount; cIdx++) {
    const c = cores[cIdx]!;
    c.vx += c.ax * halfDt;
    c.vy += c.ay * halfDt;
    c.vz += c.az * halfDt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.z += c.vz * dt;
  }

  // Advance rogue bodies (KDK under all galactic potentials)
  for (let i = 0; i < rogues.length; i++) {
    const rogue = rogues[i]!;
    TMP_ROGUE_ACC[0] = 0;
    TMP_ROGUE_ACC[1] = 0;
    TMP_ROGUE_ACC[2] = 0;
    for (let cIdx = 0; cIdx < coreCount; cIdx++) {
      const c = cores[cIdx]!;
      addGalaxyAcceleration(
        rogue.x,
        rogue.y,
        rogue.z,
        c.x,
        c.y,
        c.z,
        c.potential,
        TMP_ROGUE_ACC,
        0
      );
    }
    rogue.vx += TMP_ROGUE_ACC[0]! * halfDt;
    rogue.vy += TMP_ROGUE_ACC[1]! * halfDt;
    rogue.vz += TMP_ROGUE_ACC[2]! * halfDt;
    rogue.x += rogue.vx * dt;
    rogue.y += rogue.vy * dt;
    rogue.z += rogue.vz * dt;
  }

  // 2. Half-kick & drift all stars using a(t)
  for (let i = 0; i < starCount * 3; i++) {
    const vHalf = velocities[i]! + accelerations[i]! * halfDt;
    velocities[i] = vHalf;
    positions[i] = positions[i]! + vHalf * dt;
  }

  // 3. Recompute a(t + dt) for cores, rogues, and stars (+ single-pass gas shock heating)
  computeAllCoreAccelerations(cores, state.dynamicalFriction);
  computeAllStarAccelerations(state, dt);

  // 4. Second half-kick cores, rogues, and stars using a(t + dt)
  for (let cIdx = 0; cIdx < coreCount; cIdx++) {
    const c = cores[cIdx]!;
    c.vx += c.ax * halfDt;
    c.vy += c.ay * halfDt;
    c.vz += c.az * halfDt;
  }

  for (let i = 0; i < rogues.length; i++) {
    const rogue = rogues[i]!;
    TMP_ROGUE_ACC[0] = 0;
    TMP_ROGUE_ACC[1] = 0;
    TMP_ROGUE_ACC[2] = 0;
    for (let cIdx = 0; cIdx < coreCount; cIdx++) {
      const c = cores[cIdx]!;
      addGalaxyAcceleration(
        rogue.x,
        rogue.y,
        rogue.z,
        c.x,
        c.y,
        c.z,
        c.potential,
        TMP_ROGUE_ACC,
        0
      );
    }
    rogue.vx += TMP_ROGUE_ACC[0]! * halfDt;
    rogue.vy += TMP_ROGUE_ACC[1]! * halfDt;
    rogue.vz += TMP_ROGUE_ACC[2]! * halfDt;
  }

  for (let i = 0; i < starCount * 3; i++) {
    velocities[i] = velocities[i]! + accelerations[i]! * halfDt;
  }

  state.simTime += dt;
}

/**
 * Spawns a moving Plummer-potential rogue black hole or luminous hypergiant rogue star.
 */
export function spawnRogueBody(
  state: NBodySandboxState,
  options: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    mass?: number;
    kind?: RogueBodyKind;
  }
): RogueBlackHole {
  const kind: RogueBodyKind = options.kind ?? 'black-hole';
  const defaultMass = kind === 'rogue-star' ? 1.7 : 4.6;
  const softening = kind === 'rogue-star' ? 0.95 : 1.4;
  const nextId =
    state.rogues.length > 0
      ? Math.max(...state.rogues.map((r) => r.id)) + 1
      : 1;

  const rogue: RogueBlackHole = {
    id: nextId,
    kind,
    x: options.x,
    y: options.y,
    z: options.z,
    vx: options.vx,
    vy: options.vy,
    vz: options.vz,
    mass: clamp(options.mass ?? defaultMass, 0.5, 18.0),
    softening,
  };
  state.rogues.push(rogue);
  if (state.rogues.length > MAX_SANDBOX_ROGUES) {
    state.rogues.shift();
  }
  return rogue;
}

/**
 * Backward-compatible helper to spawn a Plummer rogue black hole.
 */
export function spawnRogueBlackHole(
  state: NBodySandboxState,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  mass = 4.2
): RogueBlackHole {
  return spawnRogueBody(state, {
    x,
    y,
    z,
    vx,
    vy,
    vz,
    mass,
    kind: 'black-hole',
  });
}

/**
 * Drops a brand-new rotating custom spiral galaxy (up to MAX_SANDBOX_CORES = 4)
 * into the live sandbox at any position and launch velocity, expanding the tracer
 * star buffers seamlessly.
 */
export function spawnCustomGalaxy(
  state: NBodySandboxState,
  options: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    blackHoleMass: number;
    massScale?: number;
    addStarCount?: number;
    tiltX?: number;
    tiltZ?: number;
    seed?: number;
  }
): GalaxyCoreState | null {
  if (state.cores.length >= MAX_SANDBOX_CORES) {
    return null;
  }

  const coreIndex = state.cores.length;
  const massScale = clamp(options.massScale ?? (coreIndex === 1 ? 0.62 : 0.48), 0.3, 1.0);
  const tiltPresets: Array<[number, number]> = [
    [0.08, -0.05],
    [0.44, 0.26],
    [-0.52, 0.34],
    [0.36, -0.48],
  ];
  const [defaultTiltX, defaultTiltZ] = tiltPresets[coreIndex % tiltPresets.length]!;
  const tiltX = options.tiltX ?? defaultTiltX;
  const tiltZ = options.tiltZ ?? defaultTiltZ;

  const potential = buildPotentialParams(
    state.darkMatterHalo,
    options.blackHoleMass * Math.max(0.55, massScale),
    massScale,
    tiltX,
    tiltZ
  );

  const newCore: GalaxyCoreState = {
    id: coreIndex,
    x: options.x,
    y: options.y,
    z: options.z,
    vx: options.vx,
    vy: options.vy,
    vz: options.vz,
    ax: 0,
    ay: 0,
    az: 0,
    massScale,
    tiltX,
    tiltZ,
    effectiveMass: computeEffectiveCoreMass(potential),
    potential,
  };
  state.cores.push(newCore);

  const prevCount = state.starCount;
  const maxTotal = 72_000;
  const desiredAdd = clamp(
    Math.floor(options.addStarCount ?? Math.min(9_500, Math.max(5_000, prevCount * 0.26))),
    2_000,
    Math.max(2_000, maxTotal - prevCount)
  );
  const nextCount = prevCount + desiredAdd;

  const nextPositions = new Float32Array(nextCount * 3);
  nextPositions.set(state.positions);
  const nextVelocities = new Float32Array(nextCount * 3);
  nextVelocities.set(state.velocities);
  const nextAccelerations = new Float32Array(nextCount * 3);
  nextAccelerations.set(state.accelerations);
  const nextColors = new Float32Array(nextCount * 3);
  nextColors.set(state.colors);
  const nextSizes = new Float32Array(nextCount);
  nextSizes.set(state.sizes);
  const nextBrightness = new Float32Array(nextCount);
  nextBrightness.set(state.brightness);
  const nextGalaxyIndex = new Uint8Array(nextCount);
  nextGalaxyIndex.set(state.galaxyIndex);
  const nextParticleKind = new Float32Array(nextCount);
  nextParticleKind.set(state.particleKind);
  const nextShock = new Float32Array(nextCount);
  nextShock.set(state.shock);

  state.positions = nextPositions;
  state.velocities = nextVelocities;
  state.accelerations = nextAccelerations;
  state.colors = nextColors;
  state.sizes = nextSizes;
  state.brightness = nextBrightness;
  state.galaxyIndex = nextGalaxyIndex;
  state.particleKind = nextParticleKind;
  state.shock = nextShock;
  state.starCount = nextCount;

  const diskRadius = 14.5 + massScale * 10.5;
  const seed = options.seed ?? (31337 + coreIndex * 9973 + Math.round(state.simTime * 100));
  populateGalaxyStars(state, coreIndex, prevCount, desiredAdd, diskRadius, seed);

  computeAllCoreAccelerations(state.cores, state.dynamicalFriction);
  computeAllStarAccelerations(state);
  return newCore;
}

export function getBarycenter(state: NBodySandboxState): [number, number, number] {
  let mTot = 0;
  let bx = 0;
  let by = 0;
  let bz = 0;
  for (let i = 0; i < state.cores.length; i++) {
    const c = state.cores[i]!;
    mTot += c.effectiveMass;
    bx += c.x * c.effectiveMass;
    by += c.y * c.effectiveMass;
    bz += c.z * c.effectiveMass;
  }
  if (mTot <= 1e-6) return [0, 0, 0];
  return [bx / mTot, by / mTot, bz / mTot];
}

export function computeClosestCoreSeparation(cores: GalaxyCoreState[]): number {
  if (cores.length < 2) return 0;
  let minSep = Infinity;
  for (let i = 0; i < cores.length; i++) {
    const a = cores[i]!;
    for (let j = i + 1; j < cores.length; j++) {
      const b = cores[j]!;
      const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (d < minSep) minSep = d;
    }
  }
  return Number.isFinite(minSep) ? minSep : 0;
}

export interface MergerPhaseTracker {
  phase: MergerPhaseId;
  pericenterCount: number;
  approaching: boolean;
  localMinSep: number;
  localMaxSep: number;
}

export function createMergerPhaseTracker(initialSepWorld = 46): MergerPhaseTracker {
  return {
    phase: 'approach',
    pericenterCount: 0,
    approaching: true,
    localMinSep: initialSepWorld,
    localMaxSep: initialSepWorld,
  };
}

/**
 * Classifies the live galactic encounter phase using hysteresis around
 * core separation minima (pericenter) and maxima (apocenter turnaround).
 */
export function advanceMergerPhaseTracker(
  tracker: MergerPhaseTracker,
  sepWorld: number,
  simTime: number
): MergerPhaseId {
  if (simTime <= 0.05) {
    tracker.phase = 'approach';
    tracker.pericenterCount = 0;
    tracker.approaching = true;
    tracker.localMinSep = sepWorld;
    tracker.localMaxSep = sepWorld;
    return tracker.phase;
  }

  if (tracker.approaching) {
    if (sepWorld < tracker.localMinSep) {
      tracker.localMinSep = sepWorld;
    } else if (sepWorld > tracker.localMinSep + 1.5 && tracker.localMinSep < 28) {
      tracker.pericenterCount += 1;
      tracker.approaching = false;
      tracker.localMaxSep = sepWorld;
    }
  } else {
    if (sepWorld > tracker.localMaxSep) {
      tracker.localMaxSep = sepWorld;
    } else if (sepWorld < tracker.localMaxSep - 1.5) {
      tracker.approaching = true;
      tracker.localMinSep = sepWorld;
    }
  }

  if (
    tracker.pericenterCount >= 2 ||
    (tracker.pericenterCount >= 1 && tracker.approaching && sepWorld <= 18) ||
    (simTime > 18 && sepWorld <= 9.0)
  ) {
    tracker.phase = 'coalescence';
  } else if (tracker.pericenterCount >= 1) {
    tracker.phase = 'tidal-tails';
  } else if (sepWorld <= 22) {
    tracker.phase = 'pericenter';
  } else {
    tracker.phase = 'approach';
  }

  return tracker.phase;
}
