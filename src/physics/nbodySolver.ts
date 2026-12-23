/**
 * Restricted N-body sandbox integrator (Toomre & Toomre style) using fixed-step
 * Kick-Drift-Kick Velocity-Verlet:
 *   - Tracer stars move in the combined analytic potentials of both galaxies
 *     (Hernquist bulge + Miyamoto-Nagai disk + full NFW halo + central SMBH)
 *     and any rogue black holes, with no star-star self-gravity.
 *   - Galactic cores attract each other as softened point-like masses using an
 *     effective enclosed core mass (bulge + disk + 0.35 * halo + SMBH) so pair
 *     orbits conserve momentum, rather than integrating the extended halo force.
 *   - Integration is symplectic only when Chandrasekhar dynamical friction is off
 *     (0) and no rogues are active; friction dissipates core orbital energy.
 *   - Rogue Plummer black holes respond to both cores and perturb stars one-way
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
import type { MergerPhaseId } from '../types/galaxy';

export type MergerScenarioId = 'mw-andromeda' | 'm51-flyby';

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
  cores: [GalaxyCoreState, GalaxyCoreState];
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
  /** 0 = primary galaxy, 1 = companion galaxy */
  galaxyIndex: Uint8Array;
  /** 0 = star, 1 = diffuse nebular/gas cloud, 2 = H-II starburst seed */
  particleKind: Float32Array;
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
 * Evaluates mutual gravitational acceleration + optional Chandrasekhar dynamical
 * friction between the two galactic cores. Conserves core-pair linear momentum
 * (dissipates orbital energy when dynamicalFriction > 0, breaking symplecticity).
 */
export function computeCorePairAccelerations(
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
  c0.ax = fPair * c1.effectiveMass * dx;
  c0.ay = fPair * c1.effectiveMass * dy;
  c0.az = fPair * c1.effectiveMass * dz;

  c1.ax = -fPair * c0.effectiveMass * dx;
  c1.ay = -fPair * c0.effectiveMass * dy;
  c1.az = -fPair * c0.effectiveMass * dz;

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
        (c0.effectiveMass * c1.effectiveMass) / (c0.effectiveMass + c1.effectiveMass);
      const dragMag =
        dynamicalFriction *
        (4.0 * Math.PI * G_SIM * G_SIM * mReduced * rhoMean * COULOMB_LOG * chandrasekharBracket) /
        (vRel * vRel * vRel + 0.15);

      const totalM = c0.effectiveMass + c1.effectiveMass;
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
  coreIndex: 0 | 1,
  startIdx: number,
  count: number,
  maxRadius: number,
  seed: number
): void {
  const rng = createSeededRng(seed);
  const core = state.cores[coreIndex];
  const { tiltX, tiltZ } = core;
  const bulgeCount = Math.floor(count * 0.16);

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
      // Restrained bulge particle brightness so the volumetric golden core halo shines cleanly without blowing out
      bright = lerp(0.16, 0.42, Math.pow(rng.next(), 1.6));
    } else {
      const r = clamp(
        sampleExponentialRadius(rng, maxRadius * 0.38, maxRadius),
        1.1,
        maxRadius
      );
      const armOffset = (i % 2) * Math.PI;
      const inArm = rng.next() < 0.78;
      const spiralPerturb = inArm
        ? armOffset + 2.65 * Math.log(1 + r / 3.0) + rng.gaussian(0, 0.26)
        : rng.range(0, Math.PI * 2);
      const angle = spiralPerturb;

      lx = Math.cos(angle) * r;
      lz = Math.sin(angle) * r;
      ly = rng.gaussian(0, 0.38 * (1 - 0.5 * (r / maxRadius)));

      // Exact circular speed from Hernquist + Miyamoto-Nagai + NFW potential!
      const vc = computeCircularVelocitySim(r, core.potential);
      const vTangential = vc * (1 + rng.gaussian(0, 0.045));
      const vRadial = rng.gaussian(0, vc * 0.045);

      lvx = -Math.sin(angle) * vTangential + Math.cos(angle) * vRadial;
      lvz = Math.cos(angle) * vTangential + Math.sin(angle) * vRadial;
      lvy = rng.gaussian(0, vc * 0.032);

      const rNorm = r / maxRadius;
      const lumTail = Math.pow(rng.next(), 1.9);
      const gasRoll = inArm ? rng.next() : 1.0;

      if (gasRoll < 0.032) {
        // Starburst H-II seed (ignites vividly during pericenter tidal compression)
        kind = 2;
        temp = 19000;
        size = rng.range(2.2, 4.0);
        bright = rng.range(0.35, 0.72);
      } else if (gasRoll < 0.078) {
        // Diffuse spiral gas / reflection nebula cloud
        kind = 1;
        temp = coreIndex === 0 ? rng.range(12000, 21000) : rng.range(9500, 17500);
        size = rng.range(2.8, 5.2);
        bright = rng.range(0.08, 0.18);
      } else {
        // Primary: vivid sapphire-blue arms; Companion: golden-amber disk rimmed with crisp ice-blue spurs
        temp =
          coreIndex === 0
            ? lerp(rng.range(4800, 7400), rng.range(13000, 27000), Math.pow(rNorm, 0.58))
            : lerp(rng.range(3300, 4800), rng.range(7200, 12500), Math.pow(rNorm, 0.82));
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

    const [cr, cg, cb] =
      kind === 2
        ? srgbToLinearColor([1.0, rng.range(0.14, 0.30), rng.range(0.44, 0.68)])
        : temperatureToLinearColor(temp, 1.40);
    state.colors[o3] = cr;
    state.colors[o3 + 1] = cg;
    state.colors[o3 + 2] = cb;

    state.sizes[idx] = size;
    state.brightness[idx] = bright;
    state.galaxyIndex[idx] = coreIndex;
    state.particleKind[idx] = kind;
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
  const companionScale = options.scenario === 'm51-flyby' ? 0.42 : 0.65;
  const primaryTiltX = 0.08;
  const primaryTiltZ = -0.05;
  const companionTiltX = 0.48;
  const companionTiltZ = 0.26;

  const p0 = buildPotentialParams(
    dm,
    options.blackHoleMass,
    primaryScale,
    primaryTiltX,
    primaryTiltZ
  );
  const p1 = buildPotentialParams(
    dm,
    options.blackHoleMass * 0.7,
    companionScale,
    companionTiltX,
    companionTiltZ
  );

  const m0 = computeEffectiveCoreMass(p0);
  const m1 = computeEffectiveCoreMass(p1);
  const totalM = m0 + m1;

  // Center-of-mass frame initial orbital separation and grazing prograde velocity
  // Chosen so pericenter passage occurs in ~6-10s and strips dramatic tidal tails
  const sepX = options.scenario === 'm51-flyby' ? 38.0 : 44.0;
  const sepY = options.scenario === 'm51-flyby' ? 5.5 : 8.0;
  const sepZ = options.scenario === 'm51-flyby' ? -18.0 : -14.0;
  const rSep = Math.hypot(sepX, sepY, sepZ);

  const vCircPair = Math.sqrt((G_SIM * totalM) / rSep);
  const tangSpeed =
    options.scenario === 'm51-flyby' ? vCircPair * 0.72 : vCircPair * 0.56;
  const inwardSpeed =
    options.scenario === 'm51-flyby' ? vCircPair * 0.34 : vCircPair * 0.42;

  // Unit separation vector & orthogonal prograde tangent in XZ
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
  computeCorePairAccelerations(core0, core1, state.dynamicalFriction);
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
      core.id === 0 ? blackHoleMass : blackHoleMass * 0.7,
      core.massScale,
      core.tiltX,
      core.tiltZ
    );
    core.effectiveMass = computeEffectiveCoreMass(core.potential);
  }
}

export function computeAllStarAccelerations(state: NBodySandboxState): void {
  const { positions, accelerations, starCount, cores, rogues } = state;
  const c0 = cores[0];
  const c1 = cores[1];
  const p0 = c0.potential;
  const p1 = c1.potential;
  const rogueCount = rogues.length;

  for (let i = 0; i < starCount; i++) {
    const o3 = i * 3;
    const x = positions[o3]!;
    const y = positions[o3 + 1]!;
    const z = positions[o3 + 2]!;

    accelerations[o3] = 0;
    accelerations[o3 + 1] = 0;
    accelerations[o3 + 2] = 0;

    addGalaxyAcceleration(x, y, z, c0.x, c0.y, c0.z, p0, accelerations, o3);
    addGalaxyAcceleration(x, y, z, c1.x, c1.y, c1.z, p1, accelerations, o3);

    for (let rIdx = 0; rIdx < rogueCount; rIdx++) {
      const rogue = rogues[rIdx]!;
      const dx = x - rogue.x;
      const dy = y - rogue.y;
      const dz = z - rogue.z;
      const dist2 = dx * dx + dy * dy + dz * dz + rogue.softening * rogue.softening;
      const invD3 = -(G_SIM * rogue.mass) / (dist2 * Math.sqrt(dist2));
      accelerations[o3] = accelerations[o3]! + dx * invD3;
      accelerations[o3 + 1] = accelerations[o3 + 1]! + dy * invD3;
      accelerations[o3 + 2] = accelerations[o3 + 2]! + dz * invD3;
    }
  }
}

/**
 * Advances the two-galaxy + rogue-black-hole system by one Kick-Drift-Kick
 * Velocity-Verlet step of fixed duration dt (symplectic only with friction = 0
 * and no active one-way rogue perturbers).
 */
const TMP_ROGUE_ACC = new Float64Array(3);

export function stepVelocityVerlet(state: NBodySandboxState, dt = state.fixedDt): void {
  const halfDt = 0.5 * dt;
  const c0 = state.cores[0];
  const c1 = state.cores[1];
  const { positions, velocities, accelerations, starCount, rogues } = state;

  // 1. Half-kick cores + drift cores
  c0.vx += c0.ax * halfDt;
  c0.vy += c0.ay * halfDt;
  c0.vz += c0.az * halfDt;
  c0.x += c0.vx * dt;
  c0.y += c0.vy * dt;
  c0.z += c0.vz * dt;

  c1.vx += c1.ax * halfDt;
  c1.vy += c1.ay * halfDt;
  c1.vz += c1.az * halfDt;
  c1.x += c1.vx * dt;
  c1.y += c1.vy * dt;
  c1.z += c1.vz * dt;

  // Advance rogue black holes (KDK under both galactic potentials)
  for (let i = 0; i < rogues.length; i++) {
    const rogue = rogues[i]!;
    TMP_ROGUE_ACC[0] = 0;
    TMP_ROGUE_ACC[1] = 0;
    TMP_ROGUE_ACC[2] = 0;
    addGalaxyAcceleration(
      rogue.x,
      rogue.y,
      rogue.z,
      c0.x,
      c0.y,
      c0.z,
      c0.potential,
      TMP_ROGUE_ACC,
      0
    );
    addGalaxyAcceleration(
      rogue.x,
      rogue.y,
      rogue.z,
      c1.x,
      c1.y,
      c1.z,
      c1.potential,
      TMP_ROGUE_ACC,
      0
    );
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

  // 3. Recompute a(t + dt) for cores, rogues, and stars
  computeCorePairAccelerations(c0, c1, state.dynamicalFriction);
  computeAllStarAccelerations(state);

  // 4. Second half-kick cores, rogues, and stars using a(t + dt)
  c0.vx += c0.ax * halfDt;
  c0.vy += c0.ay * halfDt;
  c0.vz += c0.az * halfDt;

  c1.vx += c1.ax * halfDt;
  c1.vy += c1.ay * halfDt;
  c1.vz += c1.az * halfDt;

  for (let i = 0; i < rogues.length; i++) {
    const rogue = rogues[i]!;
    TMP_ROGUE_ACC[0] = 0;
    TMP_ROGUE_ACC[1] = 0;
    TMP_ROGUE_ACC[2] = 0;
    addGalaxyAcceleration(
      rogue.x,
      rogue.y,
      rogue.z,
      c0.x,
      c0.y,
      c0.z,
      c0.potential,
      TMP_ROGUE_ACC,
      0
    );
    addGalaxyAcceleration(
      rogue.x,
      rogue.y,
      rogue.z,
      c1.x,
      c1.y,
      c1.z,
      c1.potential,
      TMP_ROGUE_ACC,
      0
    );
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
 * Spawns a moving Plummer-potential rogue black hole. It orbits under both galactic
 * potentials and perturbs stars one-way without pulling back on the galaxy cores
 * (total momentum is not conserved while rogues are active).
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
  const rogue: RogueBlackHole = {
    id: state.rogues.length + 1,
    x,
    y,
    z,
    vx,
    vy,
    vz,
    mass: clamp(mass, 0.5, 18.0),
    softening: 1.4,
  };
  state.rogues.push(rogue);
  // Keep rogue list bounded
  if (state.rogues.length > 6) {
    state.rogues.shift();
  }
  return rogue;
}

export function getBarycenter(state: NBodySandboxState): [number, number, number] {
  const c0 = state.cores[0];
  const c1 = state.cores[1];
  const mTot = c0.effectiveMass + c1.effectiveMass;
  return [
    (c0.x * c0.effectiveMass + c1.x * c1.effectiveMass) / mTot,
    (c0.y * c0.effectiveMass + c1.y * c1.effectiveMass) / mTot,
    (c0.z * c0.effectiveMass + c1.z * c1.effectiveMass) / mTot,
  ];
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
 * Classifies the live two-galaxy encounter phase using hysteresis around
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
