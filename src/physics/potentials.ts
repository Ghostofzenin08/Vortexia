/**
 * Physical unit system and exact three-component galactic gravitational potentials:
 *   - Length: 1 world unit = 0.5 kpc
 *   - Time:   1 simTime unit = 10 Myr
 *   - Mass:   1 mass unit = 1e10 M_sun
 *   - Velocity: 1 world/simTime = 48.8895 km/s
 *   - G_sim = G_kpc * (10 Myr / 977.79 Myr)^2 / (0.5 kpc)^3 = 35.9862
 */

export const WORLD_TO_KPC = 0.5;
export const KPC_TO_WORLD = 1 / WORLD_TO_KPC;
export const SIM_TIME_TO_MYR = 10.0;
export const G_KPC_KMS = 43007.1; // kpc * (km/s)^2 / (1e10 M_sun)
export const KPC_PER_10MYR_TO_KMS = 97.7792;
export const WORLD_VEL_TO_KMS = WORLD_TO_KPC * KPC_PER_10MYR_TO_KMS; // 48.8896 km/s
export const G_SIM =
  (G_KPC_KMS * Math.pow(10 / 977.792, 2)) / Math.pow(WORLD_TO_KPC, 3); // ~35.9862

export interface GalaxyPotentialParams {
  /** Hernquist bulge mass (1e10 M_sun) */
  bulgeMass: number;
  /** Hernquist scale radius (world units) */
  bulgeScale: number;
  /** Miyamoto-Nagai disk mass (1e10 M_sun) */
  diskMass: number;
  /** Miyamoto-Nagai radial scale length a_d (world units) */
  diskScaleA: number;
  /** Miyamoto-Nagai vertical scale height b_d (world units) */
  diskScaleB: number;
  /** NFW characteristic mass M_h = 4 pi rho_0 r_s^3 (1e10 M_sun) */
  haloMass: number;
  /** NFW scale radius r_s (world units) */
  haloScaleR: number;
  /** Central SMBH mass contribution (1e10 M_sun) */
  smbhMass: number;
  /** Disk tilt angle around X axis in radians (applied first) */
  tiltX?: number;
  /** Disk tilt angle around Z axis in radians (applied second) */
  tiltZ?: number;
}

export interface RotationCurvePoint {
  radiusKpc: number;
  baryonicKms: number;
  totalKms: number;
}

interface TiltTrigEntry {
  tiltX: number;
  tiltZ: number;
  cx: number;
  sx: number;
  cz: number;
  sz: number;
}

const tiltTrigCache: [TiltTrigEntry, TiltTrigEntry] = [
  { tiltX: 0, tiltZ: 0, cx: 1, sx: 0, cz: 1, sz: 0 },
  { tiltX: 0, tiltZ: 0, cx: 1, sx: 0, cz: 1, sz: 0 },
];

function getTiltTrig(tiltX: number, tiltZ: number): TiltTrigEntry {
  const slot0 = tiltTrigCache[0];
  if (slot0.tiltX === tiltX && slot0.tiltZ === tiltZ) return slot0;
  const slot1 = tiltTrigCache[1];
  if (slot1.tiltX === tiltX && slot1.tiltZ === tiltZ) return slot1;

  slot1.tiltX = slot0.tiltX;
  slot1.tiltZ = slot0.tiltZ;
  slot1.cx = slot0.cx;
  slot1.sx = slot0.sx;
  slot1.cz = slot0.cz;
  slot1.sz = slot0.sz;

  slot0.tiltX = tiltX;
  slot0.tiltZ = tiltZ;
  slot0.cx = Math.cos(tiltX);
  slot0.sx = Math.sin(tiltX);
  slot0.cz = Math.cos(tiltZ);
  slot0.sz = Math.sin(tiltZ);
  return slot0;
}

/** Rotates a vector from a galaxy's local XZ-disk frame to world space (X, then Z). */
export function rotateByTilt(
  x: number,
  y: number,
  z: number,
  tiltX: number,
  tiltZ: number
): [number, number, number] {
  if (tiltX === 0 && tiltZ === 0) return [x, y, z];
  const { cx, sx, cz, sz } = getTiltTrig(tiltX, tiltZ);
  const y1 = y * cx - z * sx;
  const z1 = y * sx + z * cx;
  const x2 = x * cz - y1 * sz;
  const y2 = x * sz + y1 * cz;
  return [x2, y2, z1];
}

export function buildPotentialParams(
  darkMatterHalo: number,
  blackHoleMassScale: number,
  massScale = 1.0,
  tiltX = 0,
  tiltZ = 0
): GalaxyPotentialParams {
  return {
    bulgeMass: 1.6 * massScale,
    bulgeScale: 1.6 * Math.cbrt(massScale),
    diskMass: 6.2 * massScale,
    diskScaleA: 7.0 * Math.cbrt(massScale),
    diskScaleB: 0.72 * Math.cbrt(massScale),
    haloMass: 34.0 * Math.max(0, darkMatterHalo) * massScale,
    haloScaleR: 28.0 * Math.cbrt(massScale),
    smbhMass: 0.0043 * Math.max(0.1, blackHoleMassScale),
    tiltX,
    tiltZ,
  };
}

/**
 * Exact 3D gravitational acceleration (world / simTime^2) produced by a
 * Hernquist bulge + Miyamoto-Nagai disk + NFW halo + central softened SMBH
 * centered at (cx, cy, cz) in Three.js Y-up coordinates, rotated by the
 * galaxy's tilt (tiltX around X, then tiltZ around Z).
 */
export function addGalaxyAcceleration(
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  cz: number,
  p: GalaxyPotentialParams,
  out: Float64Array | Float32Array,
  outOffset: number
): void {
  const wx = x - cx;
  const wy = y - cy;
  const wz = z - cz;

  const tiltX = p.tiltX ?? 0;
  const tiltZ = p.tiltZ ?? 0;
  const hasTilt = tiltX !== 0 || tiltZ !== 0;

  let dx = wx;
  let dy = wy;
  let dz = wz;
  let cosX = 1;
  let sinX = 0;
  let cosZ = 1;
  let sinZ = 0;

  if (hasTilt) {
    const trig = getTiltTrig(tiltX, tiltZ);
    cosX = trig.cx;
    sinX = trig.sx;
    cosZ = trig.cz;
    sinZ = trig.sz;

    // World -> galaxy frame: undo Z rotation, then undo X rotation
    dx = wx * cosZ + wy * sinZ;
    const y1 = -wx * sinZ + wy * cosZ;
    dy = y1 * cosX + wz * sinX;
    dz = -y1 * sinX + wz * cosX;
  }

  const R2 = dx * dx + dz * dz;
  const r2 = R2 + dy * dy;
  const r = Math.sqrt(r2 + 0.04); // 0.1 kpc softening prevents 1/r singularity

  // 1. Hernquist bulge: a = -G M_b / (r (r + a_b)^2) * r_vec
  const rPlusA = r + p.bulgeScale;
  const bulgeFactor = -(G_SIM * p.bulgeMass) / (r * rPlusA * rPlusA);

  // 2. Central SMBH Plummer potential
  const smbhFactor = -(G_SIM * p.smbhMass) / Math.pow(r2 + 0.09, 1.5);

  // 3. NFW Dark Matter Halo: M(<r) = M_h [ln(1 + u) - u / (1 + u)], u = r / r_s
  let haloFactor = 0;
  if (p.haloMass > 1e-6) {
    const u = r / p.haloScaleR;
    const enclosed = Math.log(1 + u) - u / (1 + u);
    haloFactor = -(G_SIM * p.haloMass * enclosed) / (r * r * r);
  }

  // 4. Miyamoto-Nagai disk: Phi = -G M_d / sqrt(R^2 + (a_d + sqrt(y^2 + b_d^2))^2)
  const zeta = Math.sqrt(dy * dy + p.diskScaleB * p.diskScaleB);
  const aPlusZeta = p.diskScaleA + zeta;
  const mnDenom = Math.pow(R2 + aPlusZeta * aPlusZeta, 1.5);
  const mnRadial = -(G_SIM * p.diskMass) / mnDenom;
  const mnVertical = mnRadial * (aPlusZeta / zeta);

  const radialCommon = bulgeFactor + smbhFactor + haloFactor;
  let ax = dx * (radialCommon + mnRadial);
  let ay = dy * (radialCommon + mnVertical);
  let az = dz * (radialCommon + mnRadial);

  if (hasTilt) {
    // Galaxy frame -> world frame: rotate around X, then Z
    const ay1 = ay * cosX - az * sinX;
    az = ay * sinX + az * cosX;
    const ax2 = ax * cosZ - ay1 * sinZ;
    ay = ax * sinZ + ay1 * cosZ;
    ax = ax2;
  }

  out[outOffset] = (out[outOffset] ?? 0) + ax;
  out[outOffset + 1] = (out[outOffset + 1] ?? 0) + ay;
  out[outOffset + 2] = (out[outOffset + 2] ?? 0) + az;
}

/**
 * Exact circular velocity v_c(R) in simulation units (world / simTime) in the
 * equatorial plane (y = 0) from dPhi/dR of Hernquist + Miyamoto-Nagai + NFW + SMBH.
 */
export function computeCircularVelocitySim(
  radiusWorld: number,
  p: GalaxyPotentialParams
): number {
  const r = Math.max(radiusWorld, 0.25);
  const rPlusA = r + p.bulgeScale;
  const vBulge2 = (G_SIM * p.bulgeMass * r) / (rPlusA * rPlusA);
  const vSmbh2 = (G_SIM * p.smbhMass * r * r) / Math.pow(r * r + 0.09, 1.5);

  const ab = p.diskScaleA + p.diskScaleB;
  const vDisk2 = (G_SIM * p.diskMass * r * r) / Math.pow(r * r + ab * ab, 1.5);

  let vHalo2 = 0;
  if (p.haloMass > 1e-6) {
    const u = r / p.haloScaleR;
    const enclosed = Math.log(1 + u) - u / (1 + u);
    vHalo2 = (G_SIM * p.haloMass * enclosed) / r;
  }

  return Math.sqrt(Math.max(0, vBulge2 + vSmbh2 + vDisk2 + vHalo2));
}

/**
 * Exact circular velocity v_c(r_kpc) in km/s.
 */
export function computeCircularVelocityKms(
  radiusKpc: number,
  p: GalaxyPotentialParams
): number {
  return computeCircularVelocitySim(radiusKpc * KPC_TO_WORLD, p) * WORLD_VEL_TO_KMS;
}

/**
 * Computes exact baryonic-only vs total (baryonic + NFW) rotation curve samples.
 */
export function sampleRotationCurve(
  darkMatterHalo: number,
  blackHoleMassScale: number,
  maxRadiusKpc = 26,
  samples = 52
): RotationCurvePoint[] {
  const totalParams = buildPotentialParams(darkMatterHalo, blackHoleMassScale, 1.0);
  const baryonicParams = buildPotentialParams(0, blackHoleMassScale, 1.0);
  const result: RotationCurvePoint[] = [];

  for (let i = 1; i <= samples; i++) {
    const radiusKpc = (i / samples) * maxRadiusKpc;
    result.push({
      radiusKpc,
      baryonicKms: computeCircularVelocityKms(radiusKpc, baryonicParams),
      totalKms: computeCircularVelocityKms(radiusKpc, totalParams),
    });
  }
  return result;
}

/**
 * NFW halo local mass density rho(r) in (1e10 M_sun / world^3) for Chandrasekhar
 * dynamical friction between overlapping galactic cores.
 */
export function computeNfwDensitySim(
  radiusWorld: number,
  haloMass: number,
  haloScaleR: number
): number {
  if (haloMass <= 1e-6) return 0;
  const r = Math.max(radiusWorld, 0.5);
  const u = r / haloScaleR;
  const rho0 = haloMass / (4 * Math.PI * haloScaleR * haloScaleR * haloScaleR);
  return rho0 / (u * (1 + u) * (1 + u));
}

/** Abramowitz & Stegun 7.1.26 erf(x) approximation (max error < 1.5e-7). */
export function erfApprox(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1.0 / (1.0 + 0.3275911 * ax);
  const poly =
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t);
  return sign * (1.0 - poly * Math.exp(-ax * ax));
}
