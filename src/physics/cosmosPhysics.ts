import { createSeededRng, temperatureToLinearColor } from './astrophysics';
import type { BhMergerPhaseId, TdePhaseId } from '../types/galaxy';

export interface BinaryBhState {
  core0Pos: [number, number, number];
  core1Pos: [number, number, number];
  rs0: number;
  rs1: number;
  separationRs: number;
  orbitalAngleRad: number;
  phase: BhMergerPhaseId;
  coalesceProgress: number;
  gwWaveAmp: number;
  gwWavePhase: number;
  gwWaveRadius: number;
  gwChirpFactor: number;
  contactFlash: number;
}

/**
 * Morris–Thorne / Ellis traversable wormhole radial metric function:
 *   r(l) = sqrt(b0^2 + l^2)
 * where l in (-inf, +inf) spans Universe A (l > 0) and Universe B (l < 0)
 * joined seamlessly at minimum throat radius b0.
 */
export function computeMorrisThorneRadius(properL: number, throatRadius: number): number {
  const b0 = Math.max(throatRadius, 0.25);
  return Math.hypot(b0, properL);
}

/**
 * Analytic Peters–Mathews quadrupole gravitational-wave inspiral, coalescence chirp,
 * and post-merger ringdown state for an unequal-mass binary black hole system.
 */
export function computeBinaryBhMergerState(
  simTimeSec: number,
  massRatio = 0.65,
  totalMassScale = 1.0
): BinaryBhState {
  const q = Math.max(0.2, Math.min(1.0, massRatio));
  const mTotal = Math.max(0.6, Math.min(1.8, totalMassScale));
  const rsTotal = 2.0 * mTotal;
  const f0 = q / (1 + q);
  const f1 = 1 / (1 + q);

  const inspiralDuration = 12.5;
  const plungeDuration = 1.6;
  const t = Math.max(0, simTimeSec);

  if (t < inspiralDuration) {
    const tauFrac = Math.max(0, Math.min(1, t / inspiralDuration));
    const rem = Math.max(0.001, 1 - tauFrac * 0.965);
    const sep = 9.0 * mTotal * Math.pow(rem, 0.25);
    const phaseAngle = 14.5 * (1 - Math.pow(rem, 0.625)) + t * 0.45;
    const chirp = 1.0 + 4.2 * Math.pow(tauFrac, 2.2);

    const r0 = sep * f0;
    const r1 = sep * f1;
    const cosA = Math.cos(phaseAngle);
    const sinA = Math.sin(phaseAngle);

    return {
      core0Pos: [r0 * cosA, 0, r0 * sinA],
      core1Pos: [-r1 * cosA, 0, -r1 * sinA],
      rs0: rsTotal * f1,
      rs1: rsTotal * f0,
      separationRs: Number((sep / rsTotal).toFixed(2)),
      orbitalAngleRad: phaseAngle,
      phase: 'inspiral',
      coalesceProgress: tauFrac * 0.78,
      gwWaveAmp: 0.14 + 0.42 * Math.pow(tauFrac, 2.0),
      gwWavePhase: phaseAngle * 2.0,
      gwWaveRadius: 6.0 + t * 3.8,
      gwChirpFactor: Number(chirp.toFixed(2)),
      contactFlash: 0,
    };
  }

  if (t < inspiralDuration + plungeDuration) {
    const p = (t - inspiralDuration) / plungeDuration;
    const smoothP = p * p * (3 - 2 * p);
    const startSep = 9.0 * mTotal * Math.pow(0.035, 0.25);
    const sep = startSep * (1 - smoothP);
    const baseAngle = 14.5 * (1 - Math.pow(0.035, 0.625)) + inspiralDuration * 0.45;
    const phaseAngle = baseAngle + p * 6.8;

    const r0 = sep * f0;
    const r1 = sep * f1;
    const cosA = Math.cos(phaseAngle);
    const sinA = Math.sin(phaseAngle);

    const mergeBlend = Math.pow(smoothP, 1.35);
    const rs0 = rsTotal * (f1 * (1 - mergeBlend) + 0.94 * mergeBlend);
    const rs1 = rsTotal * f0 * (1 - mergeBlend);
    const preContactFlash = p > 0.84 ? Math.pow((p - 0.84) / 0.16, 2.0) : 0;

    return {
      core0Pos: [r0 * cosA, 0, r0 * sinA],
      core1Pos: [-r1 * cosA, 0, -r1 * sinA],
      rs0,
      rs1,
      separationRs: Number((sep / rsTotal).toFixed(2)),
      orbitalAngleRad: phaseAngle,
      phase: 'coalescence',
      coalesceProgress: 0.78 + smoothP * 0.22,
      gwWaveAmp: 0.56 + 0.54 * Math.sin(smoothP * Math.PI * 0.5),
      gwWavePhase: phaseAngle * 2.0,
      gwWaveRadius: 8.5 + (t - inspiralDuration) * 8.5,
      gwChirpFactor: Number((5.2 + smoothP * 1.6).toFixed(2)),
      contactFlash: preContactFlash,
    };
  }

  const postT = t - (inspiralDuration + plungeDuration);
  const ringEnvelope = Math.exp(-postT * 0.16);
  const waveRadius = 9.0 + postT * 6.8;
  // Crisp ~0.45s incandescent blue-white ringdown energy flash right at horizon contact
  const contactFlash = postT < 0.75 ? Math.exp(-postT / 0.18) : 0;

  return {
    core0Pos: [0, 0, 0],
    core1Pos: [0, 0, 0],
    rs0: rsTotal * 0.94,
    rs1: 0,
    separationRs: 0,
    orbitalAngleRad: 21.3 + postT * 3.4,
    phase: 'ringdown',
    coalesceProgress: 1.0,
    gwWaveAmp: 0.22 + 0.88 * ringEnvelope,
    gwWavePhase: postT * 5.2,
    gwWaveRadius: waveRadius,
    gwChirpFactor: Number((6.8 * ringEnvelope + 1.0 * (1 - ringEnvelope)).toFixed(2)),
    contactFlash,
  };
}

// --- Boötes Cosmic Void & Cosmic Web Generator (Scale: 1 world unit = 3 Mpc, void radius 18 = 54 Mpc ≈ 176 Mly radius / 352 Mly diameter) ---

export const COSMIC_VOID_RADIUS = 18.0;
export const COSMIC_UNIT_TO_MPC = 3.0;

export interface CosmicVoidFieldData {
  count: number;
  voidGalaxyCount: number;
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  brightness: Float32Array;
  isVoidGalaxy: Float32Array;
  filamentPositions: Float32Array;
  filamentColors: Float32Array;
  filamentVertexCount: number;
  filamentRibbonPositions: Float32Array;
  filamentRibbonColors: Float32Array;
  filamentRibbonAcross: Float32Array;
  filamentRibbonVertexCount: number;
}

export function generateCosmicVoidField(
  totalCount = 26_000,
  seed = 774123
): CosmicVoidFieldData {
  const rng = createSeededRng(seed);
  const positions = new Float32Array(totalCount * 3);
  const colors = new Float32Array(totalCount * 3);
  const sizes = new Float32Array(totalCount);
  const brightness = new Float32Array(totalCount);
  const isVoidGalaxy = new Float32Array(totalCount);

  // Supercluster nodes enclosing the Boötes Void (Fibonacci shell + aperture-clear front window)
  const clusterCount = 28;
  const clusterCenters: Array<[number, number, number]> = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < clusterCount; i++) {
    const y = 1 - (i / Math.max(clusterCount - 1, 1)) * 2;
    const radAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i + rng.range(-0.18, 0.18);
    const shellR = rng.range(COSMIC_VOID_RADIUS * 1.12, COSMIC_VOID_RADIUS * 1.72);
    let cx = Math.cos(theta) * radAtY * shellR;
    let cy = y * shellR;
    let cz = Math.sin(theta) * radAtY * shellR;
    // Keep the initial +Z viewing corridor unobstructed so the hollow cavity reads immediately
    if (cz > COSMIC_VOID_RADIUS * 0.45 && Math.hypot(cx, cy - 3.5) < 13.5) {
      const k = 14.5 / Math.max(Math.hypot(cx, cy - 3.5), 1.0);
      cx *= k;
      cy = (cy - 3.5) * k + 3.5;
    }
    clusterCenters.push([cx, cy, cz]);
  }

  // Interconnect nearest cluster neighbors outside the void cavity into arching web filaments
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < clusterCount; i++) {
    const ci = clusterCenters[i]!;
    const dists: Array<{ j: number; d2: number }> = [];
    for (let j = 0; j < clusterCount; j++) {
      if (i === j) continue;
      const cj = clusterCenters[j]!;
      const dx = cj[0] - ci[0];
      const dy = cj[1] - ci[1];
      const dz = cj[2] - ci[2];
      dists.push({ j, d2: dx * dx + dy * dy + dz * dz });
    }
    dists.sort((a, b) => a.d2 - b.d2);
    for (let k = 0; k < 3; k++) {
      const target = dists[k]?.j;
      if (target !== undefined && i < target) {
        // Skip chord filaments that cut deep through the middle of the Boötes Void
        const cj = clusterCenters[target]!;
        const mx = 0.5 * (ci[0] + cj[0]);
        const my = 0.5 * (ci[1] + cj[1]);
        const mz = 0.5 * (ci[2] + cj[2]);
        if (Math.hypot(mx, my, mz) >= COSMIC_VOID_RADIUS * 0.92) {
          edges.push([i, target]);
        }
      }
    }
  }

  // Reserve ~0.55% (~140 galaxies) for sparse lonely dwarf galaxies inside the 350 Mly void
  const voidQuota = Math.max(40, Math.floor(totalCount * 0.0055));
  const clusterQuota = Math.floor((totalCount - voidQuota) * 0.34);
  const filamentQuota = Math.floor((totalCount - voidQuota) * 0.44);

  for (let i = 0; i < totalCount; i++) {
    const o3 = i * 3;
    let x = 0;
    let y = 0;
    let z = 0;
    let temp = 5600;
    let size = 1.6;
    let bright = 0.7;
    let inVoid = 0;

    if (i < voidQuota) {
      // Lonely faint dwarf galaxies drifting inside the underdense void cavity
      const u = rng.next();
      const r = COSMIC_VOID_RADIUS * 0.88 * Math.cbrt(u);
      const cosT = rng.range(-1, 1);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rng.range(0, Math.PI * 2);
      x = r * sinT * Math.cos(phi);
      y = r * cosT;
      z = r * sinT * Math.sin(phi);
      temp = rng.range(9200, 14500); // faint blue star-forming void dwarfs
      size = rng.range(1.4, 2.5);
      bright = rng.range(0.32, 0.58);
      inVoid = 1;
    } else if (i < voidQuota + clusterQuota) {
      // Supercluster halos around Voronoi nodes (warm golden giant ellipticals + cluster glow)
      const c = clusterCenters[Math.floor(rng.range(0, clusterCount))]!;
      const spread = rng.range(0.5, 4.4);
      const theta = rng.range(0, Math.PI * 2);
      const cosT = rng.range(-1, 1);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const rad = Math.abs(rng.gaussian(0, spread));
      x = c[0] + rad * sinT * Math.cos(theta);
      y = c[1] + rad * cosT;
      z = c[2] + rad * sinT * Math.sin(theta);
      temp = rng.range(3400, 5200);
      size = rng.next() < 0.08 ? rng.range(3.8, 7.2) : rng.range(1.5, 3.2);
      bright = rng.range(0.65, 1.35);
    } else if (i < voidQuota + clusterQuota + filamentQuota && edges.length > 0) {
      // Filament bridges tracing cosmic-web walls around the void shell
      const edge = edges[Math.floor(rng.range(0, edges.length))]!;
      const a = clusterCenters[edge[0]!]!;
      const b = clusterCenters[edge[1]!]!;
      const t = rng.next();
      const perp = 1.65 + 2.1 * Math.sin(Math.PI * t);
      x = a[0] + (b[0] - a[0]) * t + rng.gaussian(0, perp);
      y = a[1] + (b[1] - a[1]) * t + rng.gaussian(0, perp);
      z = a[2] + (b[2] - a[2]) * t + rng.gaussian(0, perp);
      // Gently push stray filament outliers outward so the central void remains sharply carved
      const rNow = Math.hypot(x, y, z);
      if (rNow < COSMIC_VOID_RADIUS * 0.96) {
        const push = (COSMIC_VOID_RADIUS * 1.02) / Math.max(rNow, 0.1);
        x *= push;
        y *= push;
        z *= push;
      }
      temp = rng.next() < 0.55 ? rng.range(6800, 15000) : rng.range(3900, 5800);
      size = rng.next() < 0.06 ? rng.range(5.5, 9.2) : rng.range(1.2, 2.7);
      bright = size > 4.5 ? rng.range(0.06, 0.11) : rng.range(0.45, 0.95);
    } else {
      // Outer cosmic web sheet shell (> COSMIC_VOID_RADIUS, keeping +Z portal cone clear)
      const r = rng.range(COSMIC_VOID_RADIUS * 1.06, COSMIC_VOID_RADIUS * 1.98);
      const cosT = rng.range(-1, 1);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rng.range(0, Math.PI * 2);
      x = r * sinT * Math.cos(phi);
      y = r * cosT;
      z = r * sinT * Math.sin(phi);
      if (z > COSMIC_VOID_RADIUS * 0.4 && Math.hypot(x, y - 3.5) < 13.0) {
        z = -Math.abs(z);
      }
      temp = rng.range(3800, 13000);
      size = rng.range(1.0, 2.0);
      bright = rng.range(0.28, 0.68);
    }

    positions[o3] = x;
    positions[o3 + 1] = y;
    positions[o3 + 2] = z;

    const [cr, cg, cb] = temperatureToLinearColor(temp, 1.25);
    colors[o3] = cr;
    colors[o3 + 1] = cg;
    colors[o3 + 2] = cb;
    sizes[i] = size;
    brightness[i] = bright;
    isVoidGalaxy[i] = inVoid;
  }

  // Build luminous IllustrisTNG-style translucent 3D crossed ribbon tendrils connecting supercluster hubs
  const subSegments = 5;
  const filamentPositions = new Float32Array(edges.length * subSegments * 6);
  const filamentColors = new Float32Array(edges.length * subSegments * 6);
  // 2 crossed quads per subsegment = 4 triangles = 12 vertices per subsegment
  const ribbonVertsPerSeg = 12;
  const totalRibbonVerts = edges.length * subSegments * ribbonVertsPerSeg;
  const filamentRibbonPositions = new Float32Array(totalRibbonVerts * 3);
  const filamentRibbonColors = new Float32Array(totalRibbonVerts * 3);
  const filamentRibbonAcross = new Float32Array(totalRibbonVerts);
  let fCursor = 0;
  let rPosCursor = 0;
  let rColCursor = 0;
  let rAcrossCursor = 0;

  const pushRibbonTri = (
    ax: number, ay: number, az: number, ca: [number, number, number], aa: number,
    bx: number, by: number, bz: number, cb: [number, number, number], ab: number,
    cx: number, cy: number, cz: number, cc: [number, number, number], ac: number
  ) => {
    filamentRibbonPositions[rPosCursor++] = ax;
    filamentRibbonPositions[rPosCursor++] = ay;
    filamentRibbonPositions[rPosCursor++] = az;
    filamentRibbonPositions[rPosCursor++] = bx;
    filamentRibbonPositions[rPosCursor++] = by;
    filamentRibbonPositions[rPosCursor++] = bz;
    filamentRibbonPositions[rPosCursor++] = cx;
    filamentRibbonPositions[rPosCursor++] = cy;
    filamentRibbonPositions[rPosCursor++] = cz;

    filamentRibbonColors[rColCursor++] = ca[0];
    filamentRibbonColors[rColCursor++] = ca[1];
    filamentRibbonColors[rColCursor++] = ca[2];
    filamentRibbonColors[rColCursor++] = cb[0];
    filamentRibbonColors[rColCursor++] = cb[1];
    filamentRibbonColors[rColCursor++] = cb[2];
    filamentRibbonColors[rColCursor++] = cc[0];
    filamentRibbonColors[rColCursor++] = cc[1];
    filamentRibbonColors[rColCursor++] = cc[2];

    filamentRibbonAcross[rAcrossCursor++] = aa;
    filamentRibbonAcross[rAcrossCursor++] = ab;
    filamentRibbonAcross[rAcrossCursor++] = ac;
  };

  for (let e = 0; e < edges.length; e++) {
    const edge = edges[e]!;
    const a = clusterCenters[edge[0]!]!;
    const b = clusterCenters[edge[1]!]!;
    const midX = 0.5 * (a[0] + b[0]);
    const midY = 0.5 * (a[1] + b[1]);
    const midZ = 0.5 * (a[2] + b[2]);
    const midR = Math.max(Math.hypot(midX, midY, midZ), 0.1);
    const archScale = Math.max(1.06, (COSMIC_VOID_RADIUS * 1.18) / midR);
    const ctrlX = midX * archScale;
    const ctrlY = midY * archScale;
    const ctrlZ = midZ * archScale;

    for (let s = 0; s < subSegments; s++) {
      const t0 = s / subSegments;
      const t1 = (s + 1) / subSegments;
      const omt0 = 1 - t0;
      const omt1 = 1 - t1;

      const x0 = omt0 * omt0 * a[0] + 2 * omt0 * t0 * ctrlX + t0 * t0 * b[0];
      const y0 = omt0 * omt0 * a[1] + 2 * omt0 * t0 * ctrlY + t0 * t0 * b[1];
      const z0 = omt0 * omt0 * a[2] + 2 * omt0 * t0 * ctrlZ + t0 * t0 * b[2];

      const x1 = omt1 * omt1 * a[0] + 2 * omt1 * t1 * ctrlX + t1 * t1 * b[0];
      const y1 = omt1 * omt1 * a[1] + 2 * omt1 * t1 * ctrlY + t1 * t1 * b[1];
      const z1 = omt1 * omt1 * a[2] + 2 * omt1 * t1 * ctrlZ + t1 * t1 * b[2];

      // Warm amber-gold supercluster hubs -> electric indigo-violet cosmic-web bridges
      const node0 = Math.pow(Math.abs(2 * t0 - 1), 1.45);
      const node1 = Math.pow(Math.abs(2 * t1 - 1), 1.45);
      const col0: [number, number, number] = [
        0.44 + 0.56 * node0,
        0.28 + 0.42 * node0,
        1.0 - 0.72 * node0,
      ];
      const col1: [number, number, number] = [
        0.44 + 0.56 * node1,
        0.28 + 0.42 * node1,
        1.0 - 0.72 * node1,
      ];

      filamentPositions[fCursor] = x0;
      filamentPositions[fCursor + 1] = y0;
      filamentPositions[fCursor + 2] = z0;
      filamentPositions[fCursor + 3] = x1;
      filamentPositions[fCursor + 4] = y1;
      filamentPositions[fCursor + 5] = z1;

      filamentColors[fCursor] = col0[0];
      filamentColors[fCursor + 1] = col0[1];
      filamentColors[fCursor + 2] = col0[2];
      filamentColors[fCursor + 3] = col1[0];
      filamentColors[fCursor + 4] = col1[1];
      filamentColors[fCursor + 5] = col1[2];
      fCursor += 6;

      // Orthogonal basis for 2 crossed translucent volumetric ribbons
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dz = z1 - z0;
      const segLen = Math.max(Math.hypot(dx, dy, dz), 1e-4);
      const tx = dx / segLen;
      const ty = dy / segLen;
      const tz = dz / segLen;
      const ux = Math.abs(ty) < 0.88 ? 0 : 1;
      const uy = Math.abs(ty) < 0.88 ? 1 : 0;
      const uz = 0;
      // sideA = normalize(t x u)
      let sAx = ty * uz - tz * uy;
      let sAy = tz * ux - tx * uz;
      let sAz = tx * uy - ty * ux;
      const sALen = Math.max(Math.hypot(sAx, sAy, sAz), 1e-4);
      sAx /= sALen;
      sAy /= sALen;
      sAz /= sALen;
      // sideB = t x sideA
      const sBx = ty * sAz - tz * sAy;
      const sBy = tz * sAx - tx * sAz;
      const sBz = tx * sAy - ty * sAx;

      const w0 = 0.82 + 0.78 * node0;
      const w1 = 0.82 + 0.78 * node1;

      // Ribbon plane A
      pushRibbonTri(
        x0 - sAx * w0, y0 - sAy * w0, z0 - sAz * w0, col0, -1,
        x0 + sAx * w0, y0 + sAy * w0, z0 + sAz * w0, col0, 1,
        x1 + sAx * w1, y1 + sAy * w1, z1 + sAz * w1, col1, 1
      );
      pushRibbonTri(
        x0 - sAx * w0, y0 - sAy * w0, z0 - sAz * w0, col0, -1,
        x1 + sAx * w1, y1 + sAy * w1, z1 + sAz * w1, col1, 1,
        x1 - sAx * w1, y1 - sAy * w1, z1 - sAz * w1, col1, -1
      );
      // Ribbon plane B (perpendicular so volume reads from any orbit angle)
      pushRibbonTri(
        x0 - sBx * w0, y0 - sBy * w0, z0 - sBz * w0, col0, -1,
        x0 + sBx * w0, y0 + sBy * w0, z0 + sBz * w0, col0, 1,
        x1 + sBx * w1, y1 + sBy * w1, z1 + sBz * w1, col1, 1
      );
      pushRibbonTri(
        x0 - sBx * w0, y0 - sBy * w0, z0 - sBz * w0, col0, -1,
        x1 + sBx * w1, y1 + sBy * w1, z1 + sBz * w1, col1, 1,
        x1 - sBx * w1, y1 - sBy * w1, z1 - sBz * w1, col1, -1
      );
    }
  }

  return {
    count: totalCount,
    voidGalaxyCount: voidQuota,
    positions,
    colors,
    sizes,
    brightness,
    isVoidGalaxy,
    filamentPositions,
    filamentColors,
    filamentVertexCount: edges.length * subSegments * 2,
    filamentRibbonPositions,
    filamentRibbonColors,
    filamentRibbonAcross,
    filamentRibbonVertexCount: totalRibbonVerts,
  };
}

// --- Tidal Disruption Event (Spaghettification around Paczyński–Wiita SMBH) ---

export interface TdeSimulationState {
  count: number;
  simTime: number;
  bhMass: number;
  schwarzschildR: number;
  tidalRadius: number;
  starCom: [number, number, number];
  starVel: [number, number, number];
  positions: Float32Array;
  velocities: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  heatValues: Float32Array;
  /** 1 = bound infalling accretion river (~55%), 0 = unbound escaping tail (~45%) */
  isBound: Uint8Array;
  phase: TdePhaseId;
  stretchRatio: number;
  disrupted: boolean;
}

export function createTdeSimulation(options?: {
  particleCount?: number;
  bhMass?: number;
  impactFactor?: number;
  seed?: number;
}): TdeSimulationState {
  const count = options?.particleCount ?? 11_000;
  const bhMass = Math.max(0.5, Math.min(2.2, options?.bhMass ?? 1.0));
  const schwarzschildR = 1.05 * bhMass;
  // Hills tidal disruption radius R_t scales cleanly with (M_BH)^(1/3)
  const tidalRadius = 7.8 * Math.cbrt(bhMass);
  const impact = Math.max(0.35, Math.min(1.15, options?.impactFactor ?? 0.62));
  const rng = createSeededRng(options?.seed ?? 99137);

  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const heatValues = new Float32Array(count);
  const isBound = new Uint8Array(count);

  // Start grazing-plunge star on an infalling trajectory with L > L_mb (~45.4) so it rips apart around r_p ~ 3.6 R_s
  const startPos: [number, number, number] = [14.2, 0.7, 7.0 * impact];
  const zTangent = 2.4 * (0.76 + 0.34 * impact);
  const startVel: [number, number, number] = [-3.65, -0.14, zTangent];
  const starRadius = 1.42;

  // Radial unit vector pointing inward from star COM toward SMBH (splits bound vs unbound hemispheres)
  const startDist = Math.hypot(startPos[0], startPos[1], startPos[2]);
  const inX = -startPos[0] / startDist;
  const inY = -startPos[1] / startDist;
  const inZ = -startPos[2] / startDist;
  const boundCount = Math.floor(count * 0.55);

  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    const bound = i < boundCount;
    isBound[i] = bound ? 1 : 0;

    // Coherent stream tube inside stellar sphere (tight dispersion prevents confetti spray)
    const fracR = Math.pow(rng.next(), 0.65);
    const localR = fracR * starRadius * 0.92;
    const cosT = rng.range(-1, 1);
    const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
    const phi = rng.range(0, Math.PI * 2);

    let lx = localR * sinT * Math.cos(phi);
    let ly = localR * cosT * 0.62; // slight vertical flattening for coherent ribbon plane
    let lz = localR * sinT * Math.sin(phi);

    // Bias ~55% into the BH-facing bound hemisphere and ~45% into the outer escaping tail
    const dotIn = lx * inX + ly * inY + lz * inZ;
    if ((bound && dotIn < 0) || (!bound && dotIn > 0)) {
      lx -= 2 * dotIn * inX;
      ly -= 2 * dotIn * inY;
      lz -= 2 * dotIn * inZ;
    }

    positions[o3] = startPos[0] + lx;
    positions[o3 + 1] = startPos[1] + ly;
    positions[o3 + 2] = startPos[2] + lz;

    // Tight coherent orbital velocity gradient (bound river plunges tighter; unbound tail arcs cleanly outward)
    const energyBias = bound ? -0.42 * (0.3 + 0.7 * fracR) : 0.48 * (0.3 + 0.7 * fracR);
    velocities[o3] = startVel[0] - inX * energyBias + rng.gaussian(0, 0.036);
    velocities[o3 + 1] = startVel[1] - inY * energyBias + rng.gaussian(0, 0.028);
    velocities[o3 + 2] = startVel[2] - inZ * energyBias + rng.gaussian(0, 0.036);

    // Molten solar gold -> fiery orange-red envelope
    const temp = bound ? 4200 + (1 - fracR) * 6800 : 3200 + (1 - fracR) * 4200;
    const [cr, cg, cb] = temperatureToLinearColor(temp, 1.32);
    colors[o3] = cr;
    colors[o3 + 1] = cg;
    colors[o3 + 2] = cb;

    sizes[i] = bound ? rng.range(1.9, 3.2) : rng.range(1.6, 2.8);
    heatValues[i] = (1 - fracR) * 0.45 + (bound ? 0.16 : 0.04);
  }

  return {
    count,
    simTime: 0,
    bhMass,
    schwarzschildR,
    tidalRadius,
    starCom: startPos,
    starVel: startVel,
    positions,
    velocities,
    colors,
    sizes,
    heatValues,
    isBound,
    phase: 'approach',
    stretchRatio: 1.0,
    disrupted: false,
  };
}

export function stepTdeSimulation(state: TdeSimulationState, dtSec: number): void {
  const dt = Math.min(Math.max(dtSec, 0.001), 0.032);
  const {
    count,
    positions,
    velocities,
    heatValues,
    isBound,
    schwarzschildR,
    tidalRadius,
    bhMass,
  } = state;
  const gBh = 245.0 * bhMass;
  const rCut = schwarzschildR * 1.15;

  // Advance COM position under Paczyński–Wiita potential to gauge tidal passage
  const cx = state.starCom[0];
  const cy = state.starCom[1];
  const cz = state.starCom[2];
  const cr = Math.hypot(cx, cy, cz);
  const denomCom = Math.max(cr - schwarzschildR, 0.35);
  const accComMag = -gBh / (cr * denomCom * denomCom + 1e-4);
  state.starVel[0] += cx * accComMag * dt;
  state.starVel[1] += cy * accComMag * dt;
  state.starVel[2] += cz * accComMag * dt;
  state.starCom[0] += state.starVel[0] * dt;
  state.starCom[1] += state.starVel[1] * dt;
  state.starCom[2] += state.starVel[2] * dt;

  const comRadius = Math.hypot(state.starCom[0], state.starCom[1], state.starCom[2]);
  if (comRadius <= tidalRadius) {
    state.disrupted = true;
  }

  // Self-gravity cohesion dissolves cleanly once star crosses Hills radius R_t
  const cohesion = state.disrupted ? 0.0 : Math.max(0, 1 - Math.exp(-(comRadius - tidalRadius) * 0.85)) * 5.6;

  let minR = 999;
  let maxR = 0;
  let minX = 999;
  let maxX = -999;
  let minZ = 999;
  let maxZ = -999;

  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    const bound = isBound[i] === 1;
    let x = positions[o3]!;
    let y = positions[o3 + 1]!;
    let z = positions[o3 + 2]!;
    let vx = velocities[o3]!;
    let vy = velocities[o3 + 1]!;
    let vz = velocities[o3 + 2]!;

    const r = Math.hypot(x, y, z);
    if (r < rCut) {
      // Smoothly fold plunging gas into circularizing inner molten accretion ring
      const angle = Math.atan2(z, x) + 0.32;
      const ringR = schwarzschildR * 2.55 + ((i % 97) / 97) * 2.1;
      x = Math.cos(angle) * ringR;
      z = Math.sin(angle) * ringR;
      y *= 0.18;
      const vCirc = Math.sqrt(gBh / (ringR * Math.pow(Math.max(ringR - schwarzschildR, 0.35), 2))) * ringR;
      vx = -Math.sin(angle) * vCirc * 0.84;
      vy = -y * 0.8;
      vz = Math.cos(angle) * vCirc * 0.84;
      heatValues[i] = 0.96;
    } else {
      // Paczyński–Wiita potential acceleration reproduces relativistic apsidal precession & 3 R_s ISCO
      const denom = Math.max(r - schwarzschildR, 0.35);
      const factor = -gBh / (r * denom * denom + 1e-4);
      let ax = x * factor;
      let ay = y * factor;
      let az = z * factor;

      if (cohesion > 0.01) {
        ax += (state.starCom[0] - x) * cohesion;
        ay += (state.starCom[1] - y) * cohesion;
        az += (state.starCom[2] - z) * cohesion;
      }

      if (state.disrupted) {
        if (bound && r < tidalRadius * 1.35) {
          // Bound infalling river circularizes via shock dissipation into a swirling accretion disk
          const rHoriz = Math.max(Math.hypot(x, z), 0.1);
          const vRad = (x * vx + z * vz) / rHoriz;
          const dampRad = r < tidalRadius * 0.88 ? 0.58 : 0.22;
          ax -= (x / rHoriz) * vRad * dampRad;
          az -= (z / rHoriz) * vRad * dampRad;
          ay -= y * 1.45 + vy * 0.65;

          // Blazing Eddington shock flash where precessing stream self-intersects behind the black hole
          const inShockZone = r < tidalRadius * 0.78 && x < 2.2;
          const heatRate = inShockZone ? 1.45 : 0.52;
          heatValues[i] = Math.min(1.0, (heatValues[i] ?? 0.35) + dt * heatRate);
        } else {
          // Unbound escaping tail cools gently from molten gold to deep fiery red along its outer arc
          heatValues[i] = Math.max(0.08, (heatValues[i] ?? 0.28) - dt * 0.18);
        }
      }

      vx += ax * dt;
      vy += ay * dt;
      vz += az * dt;
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
    }

    positions[o3] = x;
    positions[o3 + 1] = y;
    positions[o3 + 2] = z;
    velocities[o3] = vx;
    velocities[o3 + 1] = vy;
    velocities[o3 + 2] = vz;

    const postR = Math.hypot(x, y, z);
    if (postR < 75.0) {
      if (postR < minR) minR = postR;
      if (postR > maxR) maxR = postR;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }

  state.simTime += dt;
  const span = maxX > minX
    ? Math.max(2.96, maxR - minR, Math.hypot(maxX - minX, maxZ - minZ))
    : 2.96;
  state.stretchRatio = Number(Math.min(68.0, Math.max(1.0, span / 2.96)).toFixed(1));

  if (!state.disrupted) {
    state.phase = 'approach';
  } else if (state.simTime < 3.0) {
    state.phase = 'spaghettification';
  } else {
    state.phase = 'accretion-flare';
  }
}
