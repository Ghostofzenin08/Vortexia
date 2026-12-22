import {
  clamp,
  computeOrbitalAngularSpeed,
  computePitchK,
  computeSpiralAngle,
  createSeededRng,
  lerp,
  sampleExponentialRadius,
  srgbToLinearColor,
  temperatureToLinearColor,
} from './astrophysics';
import type { GalaxyConfig } from '../types/galaxy';

export interface ParticleAttributeBuffers {
  count: number;
  orbitRadius: Float32Array;
  baseAngle: Float32Array;
  elevation: Float32Array;
  orbitSpeed: Float32Array;
  armPhase: Float32Array;
  densityWaveAmp: Float32Array;
  color: Float32Array;
  size: Float32Array;
  brightness: Float32Array;
  twinkle: Float32Array;
  spike: Float32Array;
}

export interface BackgroundStarBuffers {
  count: number;
  position: Float32Array;
  color: Float32Array;
  size: Float32Array;
  twinkle: Float32Array;
  spike: Float32Array;
}

export interface DistantGalaxyBuffers {
  count: number;
  position: Float32Array;
  color: Float32Array;
  size: Float32Array;
  tilt: Float32Array;
  axisRatio: Float32Array;
  kind: Float32Array;
}

export interface GeneratedGalaxyData {
  stars: ParticleAttributeBuffers;
  nebulae: ParticleAttributeBuffers;
  dust: ParticleAttributeBuffers;
  background: BackgroundStarBuffers;
  distantGalaxies: DistantGalaxyBuffers;
  totalParticles: number;
}

interface StarNurseryAnchor {
  r: number;
  angle: number;
  armOffset: number;
  y: number;
  radiusSpread: number;
  isHiiDominant: boolean;
}

interface SpiralSpurSpec {
  armIndex: number;
  rStart: number;
  rSpan: number;
  baseAngle: number;
  pitchBoost: number;
}

function allocateBuffers(count: number): ParticleAttributeBuffers {
  return {
    count,
    orbitRadius: new Float32Array(count),
    baseAngle: new Float32Array(count),
    elevation: new Float32Array(count),
    orbitSpeed: new Float32Array(count),
    armPhase: new Float32Array(count),
    densityWaveAmp: new Float32Array(count),
    color: new Float32Array(count * 3),
    size: new Float32Array(count),
    brightness: new Float32Array(count),
    twinkle: new Float32Array(count),
    spike: new Float32Array(count),
  };
}

function setRgb(
  target: Float32Array,
  index: number,
  r: number,
  g: number,
  b: number
): void {
  const o = index * 3;
  target[o] = r;
  target[o + 1] = g;
  target[o + 2] = b;
}

export function generateGalaxyData(config: GalaxyConfig): GeneratedGalaxyData {
  const rng = createSeededRng(config.seed);
  const starCount = Math.max(10_000, Math.floor(config.starCount));
  const nebulaCount = clamp(Math.round(starCount * 0.026), 2_200, 6_000);
  // Filamentary Beer-Lambert dust is rendered volumetrically + analytically in shaders (zero circular dust sprites)
  const dustCount = 0;
  const backgroundCount = 3_400;
  const distantGalaxyCount = 64;

  const stars = allocateBuffers(starCount);
  const nebulae = allocateBuffers(nebulaCount);
  const dust = allocateBuffers(dustCount);

  const pitchK = computePitchK(config.pitchAngleDeg);
  const armSpacing = (Math.PI * 2) / Math.max(1, config.numArms);
  const R = config.galaxyRadius;
  const bulgeR = config.bulgeRadius;
  const isWhirlpool = config.morphology === 'whirlpool';
  const isSombrero = config.morphology === 'sombrero';
  const isRing = config.morphology === 'ring';

  // Partition stars across bulge, disk, ring, companion/globulars, halo, and spiral arms + nurseries
  const bulgeCount = Math.floor(starCount * clamp(config.bulgeRatio, 0.05, 0.55));
  const ringCount = Math.floor(starCount * clamp(config.ringRatio, 0, 0.72));
  const diskCount = Math.floor(starCount * clamp(config.diskRatio, 0.05, 0.45));
  const companionCount = isWhirlpool ? Math.floor(starCount * 0.062) : 0;
  const globularCount = isSombrero ? 280 : 0;
  const haloCount = Math.floor(starCount * 0.032);
  const armTotal = Math.max(
    0,
    starCount - bulgeCount - ringCount - diskCount - companionCount - globularCount - haloCount
  );

  // Build seeded spiral spurs & discrete OB/H-II star-forming nursery complexes
  const spurs: SpiralSpurSpec[] = [];
  if (!isSombrero && !isRing && armTotal > 0) {
    const spurCount = isWhirlpool ? 24 : 18;
    for (let s = 0; s < spurCount; s++) {
      const armIndex = s % Math.max(1, config.numArms);
      const rStart = rng.range(bulgeR * 1.15, R * 0.78);
      const rSpan = rng.range(R * 0.14, R * 0.34);
      const baseAngle = computeSpiralAngle(
        rStart,
        armIndex,
        config.numArms,
        config.pitchAngleDeg,
        config.barStrength,
        bulgeR
      );
      spurs.push({
        armIndex,
        rStart,
        rSpan,
        baseAngle,
        pitchBoost: rng.range(0.35, 0.62),
      });
    }
  }

  const ringCenterR = isSombrero ? R * 0.73 : R * 0.66;
  const ringWidth = isSombrero ? R * 0.17 : R * 0.11;

  const nurseries: StarNurseryAnchor[] = [];
  if (!isSombrero) {
    const nurseryCount = isWhirlpool ? 150 : isRing ? 76 : 115;
    for (let k = 0; k < nurseryCount; k++) {
      if (isRing) {
        const r = clamp(rng.gaussian(ringCenterR, ringWidth * 0.36), bulgeR * 1.5, R * 0.96);
        const angle = rng.range(0, Math.PI * 2);
        const armOffset = angle - pitchK * Math.log(1.0 + r / Math.max(bulgeR * 0.65, 2.2));
        nurseries.push({
          r,
          angle,
          armOffset,
          y: rng.gaussian(0, config.diskThickness * 0.14),
          radiusSpread: rng.range(0.55, 1.35),
          isHiiDominant: rng.next() < 0.55,
        });
      } else {
        const onSpur = spurs.length > 0 && rng.next() < 0.24;
        let r: number;
        let angle: number;
        let armOffset: number;
        if (onSpur) {
          const spur = spurs[rng.int(0, spurs.length)]!;
          const frac = rng.range(0.15, 0.92);
          r = Math.min(R * 0.96, spur.rStart + frac * spur.rSpan);
          angle = spur.baseAngle + pitchK * spur.pitchBoost * Math.log(1.0 + (r - spur.rStart) / 3.2);
          armOffset = spur.armIndex * armSpacing;
        } else {
          const armIndex = rng.int(0, Math.max(1, config.numArms));
          armOffset = armIndex * armSpacing;
          r = clamp(sampleExponentialRadius(rng, R * 0.50, R * 0.92), bulgeR * 0.75, R * 0.95);
          angle =
            computeSpiralAngle(
              r,
              armIndex,
              config.numArms,
              config.pitchAngleDeg,
              config.barStrength,
              bulgeR
            ) + rng.gaussian(0, config.armSpread * 0.18);
        }
        nurseries.push({
          r,
          angle,
          armOffset,
          y: rng.gaussian(0, Math.max(0.14, config.diskThickness * 0.15)),
          radiusSpread: rng.range(0.55, 1.45),
          isHiiDominant: rng.next() < (isWhirlpool ? 0.68 : 0.56),
        });
      }
    }
  }

  let idx = 0;

  // 1. Spheroidal Bulge & Luminous Galactic Nucleus (natural dense core — no giant dark cutout)
  const innerCoreR = 0.52;
  for (let i = 0; i < bulgeCount; i++, idx++) {
    const u = Math.pow(rng.next(), 1.55);
    const r = innerCoreR + u * Math.max(bulgeR * 1.58 - innerCoreR, 3.0);
    const theta = rng.range(0, Math.PI * 2);
    const cosPhi = rng.range(-1, 1);
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));

    const barStretch = 1.0 + config.barStrength * 0.95;
    const barSquash = 1.0 - config.barStrength * 0.42;

    const x = r * sinPhi * Math.cos(theta) * barStretch;
    const z = r * sinPhi * Math.sin(theta) * barSquash;
    const flattening = isSombrero ? 0.62 : 0.46;
    const y = r * cosPhi * flattening;

    const orbitR = Math.max(0.35, Math.hypot(x, z));
    const angle = Math.atan2(z, x);
    const coreFraction = 1.0 - clamp((r - innerCoreR) / (bulgeR * 1.42), 0, 1);

    const temp =
      config.coreTemperatureK +
      rng.range(-650, 950) +
      Math.pow(coreFraction, 2.2) * 2100;
    const [cr, cg, cb] = temperatureToLinearColor(temp, 1.18);

    const lumTail = Math.pow(rng.next(), 2.0);
    stars.orbitRadius[idx] = orbitR;
    stars.baseAngle[idx] = angle;
    stars.elevation[idx] = y;
    stars.orbitSpeed[idx] = computeOrbitalAngularSpeed(
      orbitR,
      R,
      config.darkMatterHalo,
      config.blackHoleMass
    );
    stars.armPhase[idx] = angle;
    stars.densityWaveAmp[idx] = config.barStrength * 0.24;
    setRgb(stars.color, idx, cr, cg, cb);
    stars.size[idx] = rng.range(0.65, 1.45) + coreFraction * 0.55 + lumTail * 0.55;
    stars.brightness[idx] =
      lerp(0.18, 0.85, Math.pow(coreFraction, 0.85)) * (0.45 + 0.95 * lumTail);
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = coreFraction > 0.86 && rng.next() < 0.015 ? rng.range(0.35, 0.7) : 0;
  }

  // 2. Exponential Freeman Disk (Population I/II stars filling inter-arm regions smoothly)
  const diskScale = R * 0.36;
  for (let i = 0; i < diskCount; i++, idx++) {
    const r = Math.max(0.85, sampleExponentialRadius(rng, diskScale, R * 1.06));
    const angle = rng.range(0, Math.PI * 2);
    const localThickness =
      config.diskThickness * (1.05 - r / (R * 1.38)) + 0.32;
    const y = rng.gaussian(0, Math.max(0.24, localThickness * 0.36));

    // Radial metallicity/age gradient: warmer inner disk, slightly cooler-white/blue outer disk
    const rNorm = r / R;
    const temp = lerp(rng.range(3300, 5600), rng.range(4800, 9200), rNorm * 0.65);
    const [cr, cg, cb] = temperatureToLinearColor(temp, 1.18);
    const lumTail = Math.pow(rng.next(), 2.15);

    stars.orbitRadius[idx] = r;
    stars.baseAngle[idx] = angle;
    stars.elevation[idx] = y;
    stars.orbitSpeed[idx] = computeOrbitalAngularSpeed(
      r,
      R,
      config.darkMatterHalo,
      config.blackHoleMass
    );
    stars.armPhase[idx] = angle - pitchK * Math.log(1.0 + r / Math.max(bulgeR * 0.65, 2.2));
    stars.densityWaveAmp[idx] = 0.25;
    setRgb(stars.color, idx, cr, cg, cb);
    stars.size[idx] = rng.range(0.5, 1.2) + lumTail * 0.65;
    stars.brightness[idx] = lerp(0.14, 0.72, lumTail) * (1.05 - 0.35 * rNorm);
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = 0;
  }

  // 3. Detached Ring / Outer Equatorial Disk (Hoag's Ring or Sombrero Rim)
  for (let i = 0; i < ringCount; i++, idx++) {
    const inNursery = isRing && nurseries.length > 0 && rng.next() < 0.22;
    let r: number;
    let angle: number;
    let y: number;
    let proximity: number;

    if (inNursery) {
      const n = nurseries[rng.int(0, nurseries.length)]!;
      r = clamp(n.r + rng.gaussian(0, n.radiusSpread * 0.55), bulgeR * 1.5, R * 1.04);
      angle = n.angle + rng.gaussian(0, n.radiusSpread / Math.max(n.r, 4.0));
      y = n.y + rng.gaussian(0, 0.22);
      proximity = 0.92;
    } else {
      r = clamp(rng.gaussian(ringCenterR, ringWidth * 0.46), bulgeR * 1.5, R * 1.06);
      angle = rng.range(0, Math.PI * 2);
      const radialDist = Math.abs(r - ringCenterR) / Math.max(ringWidth, 0.1);
      proximity = clamp(1.0 - radialDist, 0, 1);
      y = rng.gaussian(0, config.diskThickness * 0.26);
    }

    const isHii = proximity > 0.72 && rng.next() < 0.08;
    let cr: number;
    let cg: number;
    let cb: number;
    if (isHii) {
      [cr, cg, cb] = srgbToLinearColor([1.0, rng.range(0.20, 0.42), rng.range(0.52, 0.76)]);
    } else {
      const temp = lerp(4600, config.armTemperatureK + 3500, Math.pow(proximity, 1.25));
      [cr, cg, cb] = temperatureToLinearColor(temp, 1.28);
    }

    const lumTail = Math.pow(rng.next(), 1.9);
    stars.orbitRadius[idx] = r;
    stars.baseAngle[idx] = angle;
    stars.elevation[idx] = y;
    stars.orbitSpeed[idx] = computeOrbitalAngularSpeed(
      r,
      R,
      config.darkMatterHalo,
      config.blackHoleMass
    );
    stars.armPhase[idx] = angle - pitchK * Math.log(1.0 + r / Math.max(bulgeR * 0.65, 2.2));
    stars.densityWaveAmp[idx] = 0.20;
    setRgb(stars.color, idx, cr, cg, cb);
    stars.size[idx] = lerp(0.65, 1.95, proximity) + lumTail * 0.85 + (isHii ? 0.65 : 0);
    stars.brightness[idx] = lerp(0.24, 1.25, proximity * (0.45 + 0.75 * lumTail));
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = proximity > 0.82 && lumTail > 0.72 ? rng.range(0.55, 0.95) : 0;
  }

  // 4. Spiral Arm Stars, Feathery Spurs & Clustered OB / H-II Star-Forming Nurseries
  const nurseryStarBudget =
    nurseries.length > 0 && !isRing ? Math.floor(armTotal * 0.14) : 0;
  const spurStarBudget = spurs.length > 0 ? Math.floor(armTotal * 0.18) : 0;
  const mainArmBudget = Math.max(0, armTotal - nurseryStarBudget - spurStarBudget);

  // 4A. Clustered OB Supergiant & H-II Nursery Knots
  for (let i = 0; i < nurseryStarBudget; i++, idx++) {
    const anchor = nurseries[i % nurseries.length]!;
    const dr = rng.gaussian(0, anchor.radiusSpread * 0.55);
    const r = clamp(anchor.r + dr, bulgeR * 0.55, R * 0.98);
    const dTheta = rng.gaussian(0, (anchor.radiusSpread * 0.65) / Math.max(anchor.r, 4.0));
    const angle = anchor.angle + dTheta;
    const y = anchor.y + rng.gaussian(0, 0.18);

    const isHiiStar = anchor.isHiiDominant && rng.next() < 0.28;
    const isSupergiant = !isHiiStar && rng.next() < 0.16;
    let cr: number;
    let cg: number;
    let cb: number;
    if (isHiiStar) {
      [cr, cg, cb] = srgbToLinearColor([1.0, rng.range(0.18, 0.36), rng.range(0.48, 0.74)]);
    } else {
      const temp = rng.range(13500, Math.min(34000, config.armTemperatureK + 11000));
      [cr, cg, cb] = temperatureToLinearColor(temp, 1.32);
    }

    const lumTail = Math.pow(rng.next(), 1.55);
    stars.orbitRadius[idx] = r;
    stars.baseAngle[idx] = angle;
    stars.elevation[idx] = y;
    stars.orbitSpeed[idx] = computeOrbitalAngularSpeed(
      r,
      R,
      config.darkMatterHalo,
      config.blackHoleMass
    );
    stars.armPhase[idx] = anchor.armOffset;
    stars.densityWaveAmp[idx] = 0.92;
    setRgb(stars.color, idx, cr, cg, cb);
    stars.size[idx] =
      (isSupergiant ? rng.range(1.65, 3.0) : rng.range(0.85, 1.85)) + (isHiiStar ? 0.5 : 0);
    stars.brightness[idx] =
      (isSupergiant ? rng.range(1.05, 1.85) : lerp(0.45, 1.25, lumTail));
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = isSupergiant && rng.next() < 0.42 ? rng.range(0.55, 1.0) : 0;
  }

  // 4B. Branching Spiral Spurs & Trailing Feathers
  for (let i = 0; i < spurStarBudget; i++, idx++) {
    const spur = spurs[i % spurs.length]!;
    const frac = Math.pow(rng.next(), 0.85);
    const r = Math.min(R * 1.02, spur.rStart + frac * spur.rSpan);
    const spurAngle =
      spur.baseAngle +
      pitchK * spur.pitchBoost * Math.log(1.0 + (r - spur.rStart) / 3.0);
    const angularDelta = rng.gaussian(0, config.armSpread * (0.18 + 0.35 * frac));
    const angle = spurAngle + angularDelta;
    const proximity = clamp(1.0 - Math.abs(angularDelta) / (config.armSpread * 0.95), 0, 1);

    const y = rng.gaussian(0, Math.max(0.20, config.diskThickness * 0.28));
    const temp = lerp(rng.range(4200, 6800), rng.range(10500, config.armTemperatureK + 4000), proximity);
    const [cr, cg, cb] = temperatureToLinearColor(temp, 1.24);
    const lumTail = Math.pow(rng.next(), 2.0);

    stars.orbitRadius[idx] = r;
    stars.baseAngle[idx] = angle;
    stars.elevation[idx] = y;
    stars.orbitSpeed[idx] = computeOrbitalAngularSpeed(
      r,
      R,
      config.darkMatterHalo,
      config.blackHoleMass
    );
    stars.armPhase[idx] = spur.armIndex * armSpacing;
    stars.densityWaveAmp[idx] = lerp(0.35, 0.72, 1.0 - frac * 0.5);
    setRgb(stars.color, idx, cr, cg, cb);
    stars.size[idx] = rng.range(0.55, 1.45) + lumTail * 0.65;
    stars.brightness[idx] = lerp(0.18, 0.95, lumTail) * (0.5 + 0.5 * proximity);
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = 0;
  }

  // 4C. Primary Logarithmic Spiral Arm Stars
  for (let i = 0; i < mainArmBudget; i++, idx++) {
    const armIndex = rng.int(0, Math.max(1, config.numArms));
    const armOffset = armIndex * armSpacing;
    const minArmR = bulgeR * 0.34;
    const r = Math.max(minArmR, sampleExponentialRadius(rng, R * 0.54, R));

    const spiralAngle = computeSpiralAngle(
      r,
      armIndex,
      config.numArms,
      config.pitchAngleDeg,
      config.barStrength,
      bulgeR
    );

    const scatterSigma =
      config.armSpread *
      (0.28 + 0.72 * Math.pow(r / R, 0.55)) *
      (6.5 / Math.max(r, 4.5) + 0.58);
    const angularDelta = rng.gaussian(0, scatterSigma);
    const angle = spiralAngle + angularDelta;
    const proximity = clamp(1.0 - Math.abs(angularDelta) / (scatterSigma * 2.1), 0, 1);

    const localThickness = config.diskThickness * (1.0 - r / (R * 1.32)) + 0.24;
    const y = rng.gaussian(0, Math.max(0.20, localThickness * 0.31));

    const lumTail = Math.pow(rng.next(), 2.05);
    const isSupergiant = proximity > 0.74 && lumTail > 0.84;
    const isHiiKnot = !isSupergiant && proximity > 0.72 && rng.next() < 0.045;

    let cr: number;
    let cg: number;
    let cb: number;
    if (isHiiKnot) {
      [cr, cg, cb] = srgbToLinearColor([1.0, rng.range(0.18, 0.38), rng.range(0.48, 0.74)]);
    } else {
      const coolT = rng.range(3500, 5800);
      const hotT = rng.range(10000, config.armTemperatureK + 5500);
      const temp = lerp(coolT, hotT, Math.pow(proximity, 1.35));
      [cr, cg, cb] = temperatureToLinearColor(temp, 1.25);
    }

    stars.orbitRadius[idx] = r;
    stars.baseAngle[idx] = angle;
    stars.elevation[idx] = y;
    stars.orbitSpeed[idx] = computeOrbitalAngularSpeed(
      r,
      R,
      config.darkMatterHalo,
      config.blackHoleMass
    );
    stars.armPhase[idx] = armOffset;
    stars.densityWaveAmp[idx] = lerp(0.5, 1.0, Math.pow(proximity, 0.75));
    setRgb(stars.color, idx, cr, cg, cb);

    const baseSize = lerp(0.55, 1.75, Math.pow(proximity, 1.15)) + lumTail * 0.55;
    stars.size[idx] = isSupergiant ? baseSize + rng.range(1.0, 2.1) : Math.max(0.45, baseSize);
    stars.brightness[idx] = clamp(
      lerp(0.18, 1.05, Math.pow(proximity, 1.05) * (0.35 + 0.85 * lumTail)) +
        (isSupergiant ? 0.55 : 0),
      0.14,
      1.75
    );
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = isSupergiant && rng.next() < 0.36 ? rng.range(0.5, 0.95) : 0;
  }

  // 4D. Whirlpool M51 Interacting Golden Companion (NGC 5195) + Tidal Star Bridge
  let ngc5195X = 0;
  let ngc5195Y = 0;
  let ngc5195Z = 0;
  if (isWhirlpool && companionCount > 0) {
    const tipR = R * 0.86;
    const tipAngle = computeSpiralAngle(
      tipR,
      0,
      config.numArms,
      config.pitchAngleDeg,
      config.barStrength,
      bulgeR
    );
    const compR = R * 1.02;
    const compAngle = tipAngle + 0.16;
    ngc5195X = Math.cos(compAngle) * compR;
    ngc5195Y = 2.2;
    ngc5195Z = Math.sin(compAngle) * compR;

    const bridgeCount = Math.floor(companionCount * 0.22);

    for (let i = 0; i < companionCount && idx < starCount; i++, idx++) {
      let wx: number;
      let wy: number;
      let wz: number;
      let temp: number;
      let lum: number;
      let sz: number;

      if (i < bridgeCount) {
        // Curved tidal bridge linking M51 outer arm 0 into NGC 5195
        const t = rng.next();
        const midAngle = lerp(tipAngle, compAngle, t) + Math.sin(t * Math.PI) * 0.06;
        const midR = lerp(tipR * 0.94, compR, t);
        const spread = lerp(1.4, 2.4, Math.sin(t * Math.PI));
        wx = Math.cos(midAngle) * midR + rng.gaussian(0, spread);
        wz = Math.sin(midAngle) * midR + rng.gaussian(0, spread);
        wy = lerp(0, ngc5195Y, t) + rng.gaussian(0, 0.75);
        temp = lerp(rng.range(9500, 16500), rng.range(4000, 5600), t);
        lum = rng.range(0.38, 0.95);
        sz = rng.range(0.75, 1.55);
      } else {
        // Luminous golden lenticular/elliptical dwarf core NGC 5195 + swept tidal plume
        const isPlume = rng.next() < 0.20;
        if (isPlume) {
          const pFrac = Math.pow(rng.next(), 0.75);
          const plumeAngle = compAngle + 0.42 + pFrac * 0.65;
          const plumeR = 2.5 + pFrac * 10.5;
          wx = ngc5195X + Math.cos(plumeAngle) * plumeR + rng.gaussian(0, 1.7);
          wz = ngc5195Z + Math.sin(plumeAngle) * plumeR + rng.gaussian(0, 1.7);
          wy = ngc5195Y + rng.gaussian(0, 1.1);
          temp = rng.range(3800, 5400);
          lum = rng.range(0.24, 0.62) * (1.0 - 0.5 * pFrac);
          sz = rng.range(0.70, 1.45);
        } else {
          const u = Math.pow(rng.next(), 1.85);
          const rLoc = 0.2 + u * 9.5;
          const th = rng.range(0, Math.PI * 2);
          const cPhi = rng.range(-1, 1);
          const sPhi = Math.sqrt(Math.max(0, 1 - cPhi * cPhi));
          wx = ngc5195X + rLoc * sPhi * Math.cos(th) * 1.18;
          wz = ngc5195Z + rLoc * sPhi * Math.sin(th) * 0.86;
          wy = ngc5195Y + rLoc * cPhi * 0.68;
          const cf = 1.0 - clamp(rLoc / 9.5, 0, 1);
          temp = rng.range(3600, 4800) + cf * 1800;
          lum = lerp(0.32, 1.65, Math.pow(cf, 1.15)) * rng.range(0.65, 1.05);
          sz = rng.range(0.85, 2.15) + cf * 0.85;
        }
      }

      const orbitR = Math.max(1.0, Math.hypot(wx, wz));
      const baseAngle = Math.atan2(wz, wx);
      const [cr, cg, cb] = temperatureToLinearColor(temp, 1.24);

      // Co-rotate NGC 5195 and tidal bridge rigidly with M51's spiral pattern speed
      stars.orbitRadius[idx] = orbitR;
      stars.baseAngle[idx] = baseAngle;
      stars.elevation[idx] = wy;
      stars.orbitSpeed[idx] = config.patternSpeed;
      stars.armPhase[idx] = baseAngle;
      stars.densityWaveAmp[idx] = 0.0;
      setRgb(stars.color, idx, cr, cg, cb);
      stars.size[idx] = sz;
      stars.brightness[idx] = lum;
      stars.twinkle[idx] = rng.range(0, Math.PI * 2);
      stars.spike[idx] = 0;
    }
  }

  // 4E. Sombrero M104 Warm Halo Globular Clusters
  if (isSombrero && globularCount > 0) {
    for (let i = 0; i < globularCount && idx < starCount; i++, idx++) {
      const r = bulgeR * 0.82 + Math.pow(rng.next(), 0.78) * (R * 0.92);
      const theta = rng.range(0, Math.PI * 2);
      const cosPhi = rng.range(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const x = r * sinPhi * Math.cos(theta);
      const z = r * sinPhi * Math.sin(theta);
      const y = r * cosPhi * 0.78;
      const orbitR = Math.max(1.2, Math.hypot(x, z));
      const angle = Math.atan2(z, x);

      const [cr, cg, cb] = temperatureToLinearColor(rng.range(4000, 5400), 1.2);
      stars.orbitRadius[idx] = orbitR;
      stars.baseAngle[idx] = angle;
      stars.elevation[idx] = y;
      stars.orbitSpeed[idx] =
        computeOrbitalAngularSpeed(orbitR, R, config.darkMatterHalo, config.blackHoleMass) *
        0.55;
      stars.armPhase[idx] = angle;
      stars.densityWaveAmp[idx] = 0.0;
      setRgb(stars.color, idx, cr, cg, cb);
      stars.size[idx] = rng.range(1.6, 2.75);
      stars.brightness[idx] = rng.range(0.42, 0.95);
      stars.twinkle[idx] = rng.range(0, Math.PI * 2);
      stars.spike[idx] = 0;
    }
  }

  // 5. Spherical Halo & Outer Field Stars
  for (let i = 0; i < haloCount && idx < starCount; i++, idx++) {
    const r = rng.range(bulgeR * 1.05, R * 1.32);
    const theta = rng.range(0, Math.PI * 2);
    const cosPhi = rng.range(-1, 1);
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
    const x = r * sinPhi * Math.cos(theta);
    const z = r * sinPhi * Math.sin(theta);
    const y = r * cosPhi * 0.74;
    const orbitR = Math.max(1.0, Math.hypot(x, z));
    const angle = Math.atan2(z, x);

    const [cr, cg, cb] = temperatureToLinearColor(rng.range(3600, 6200), 1.14);
    stars.orbitRadius[idx] = orbitR;
    stars.baseAngle[idx] = angle;
    stars.elevation[idx] = y;
    stars.orbitSpeed[idx] = computeOrbitalAngularSpeed(
      orbitR,
      R,
      config.darkMatterHalo,
      config.blackHoleMass
    );
    stars.armPhase[idx] = angle;
    stars.densityWaveAmp[idx] = 0.0;
    setRgb(stars.color, idx, cr, cg, cb);
    stars.size[idx] = rng.range(0.5, 1.15);
    stars.brightness[idx] = rng.range(0.14, 0.42);
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = 0;
  }

  // 6. Clustered H-II Emission Knots, O-III Reflection Clouds & Core Glow
  const coreNebulaCount = Math.floor(nebulaCount * 0.12);
  const compNebulaCount = isWhirlpool ? Math.floor(nebulaCount * 0.08) : 0;
  const nurseryNebulaCount =
    nurseries.length > 0 ? Math.floor((nebulaCount - coreNebulaCount - compNebulaCount) * 0.48) : 0;

  for (let i = 0; i < nebulaCount; i++) {
    if (i < coreNebulaCount) {
      const r = 0.65 + Math.pow(rng.next(), 1.35) * bulgeR * 1.18;
      const angle = rng.range(0, Math.PI * 2);
      const y = rng.gaussian(0, bulgeR * (isSombrero ? 0.34 : 0.22));
      const [cr, cg, cb] = temperatureToLinearColor(
        config.coreTemperatureK + rng.range(-300, 800),
        1.15
      );

      nebulae.orbitRadius[i] = r;
      nebulae.baseAngle[i] = angle;
      nebulae.elevation[i] = y;
      nebulae.orbitSpeed[i] = computeOrbitalAngularSpeed(
        r,
        R,
        config.darkMatterHalo,
        config.blackHoleMass
      );
      nebulae.armPhase[i] = angle;
      nebulae.densityWaveAmp[i] = 0.14;
      setRgb(nebulae.color, i, cr, cg, cb);
      nebulae.size[i] = rng.range(5.0, 10.5);
      nebulae.brightness[i] = rng.range(0.018, 0.044);
      nebulae.twinkle[i] = rng.range(0, Math.PI * 2);
      nebulae.spike[i] = 0;
    } else if (i < coreNebulaCount + compNebulaCount) {
      // Warm golden volumetric core glow inside NGC 5195 companion
      const rLoc = Math.pow(rng.next(), 1.5) * 6.2;
      const th = rng.range(0, Math.PI * 2);
      const wx = ngc5195X + Math.cos(th) * rLoc;
      const wz = ngc5195Z + Math.sin(th) * rLoc;
      const wy = ngc5195Y + rng.gaussian(0, 1.1);
      const orbitR = Math.max(1.0, Math.hypot(wx, wz));
      const angle = Math.atan2(wz, wx);
      const [cr, cg, cb] = temperatureToLinearColor(rng.range(3800, 5000), 1.2);

      nebulae.orbitRadius[i] = orbitR;
      nebulae.baseAngle[i] = angle;
      nebulae.elevation[i] = wy;
      nebulae.orbitSpeed[i] = config.patternSpeed;
      nebulae.armPhase[i] = angle;
      nebulae.densityWaveAmp[i] = 0.0;
      setRgb(nebulae.color, i, cr, cg, cb);
      nebulae.size[i] = rng.range(5.2, 11.2);
      nebulae.brightness[i] = rng.range(0.055, 0.145);
      nebulae.twinkle[i] = rng.range(0, Math.PI * 2);
      nebulae.spike[i] = 0;
    } else if (i < coreNebulaCount + compNebulaCount + nurseryNebulaCount) {
      // Discrete glowing H-alpha (crimson-magenta) & O-III (sapphire-cyan) nursery knots
      const anchor = nurseries[(i - coreNebulaCount - compNebulaCount) % nurseries.length]!;
      const r = clamp(anchor.r + rng.gaussian(0, anchor.radiusSpread * 0.45), bulgeR * 0.65, R * 0.96);
      const angle =
        anchor.angle + rng.gaussian(0, (anchor.radiusSpread * 0.5) / Math.max(anchor.r, 4.0));
      const y = anchor.y + rng.gaussian(0, 0.22);

      const isPinkHii = anchor.isHiiDominant ? rng.next() < 0.72 : rng.next() < 0.32;
      let cr: number;
      let cg: number;
      let cb: number;
      if (isPinkHii) {
        // Vivid Hubble H-alpha crimson-magenta in true linear RGB
        [cr, cg, cb] = srgbToLinearColor([1.0, rng.range(0.16, 0.34), rng.range(0.46, 0.70)]);
      } else {
        // Young OB reflection nebula (electric sapphire-cyan)
        [cr, cg, cb] = srgbToLinearColor([
          rng.range(0.28, 0.48),
          rng.range(0.64, 0.84),
          1.0,
        ]);
      }

      nebulae.orbitRadius[i] = r;
      nebulae.baseAngle[i] = angle;
      nebulae.elevation[i] = y;
      nebulae.orbitSpeed[i] = computeOrbitalAngularSpeed(
        r,
        R,
        config.darkMatterHalo,
        config.blackHoleMass
      );
      nebulae.armPhase[i] = anchor.armOffset;
      nebulae.densityWaveAmp[i] = isRing ? 0.22 : 0.92;
      setRgb(nebulae.color, i, cr, cg, cb);
      nebulae.size[i] = isPinkHii ? rng.range(3.6, 7.6) : rng.range(4.8, 9.6);
      nebulae.brightness[i] = isPinkHii ? rng.range(0.095, 0.22) : rng.range(0.036, 0.082);
      nebulae.twinkle[i] = rng.range(0, Math.PI * 2);
      nebulae.spike[i] = 0;
    } else {
      // Diffuse blue spiral arm glow clouds
      const useRing = config.ringRatio > 0.3 && rng.next() < 0.72;
      let r: number;
      let angle: number;
      let armOffset = 0;
      let waveAmp = 0.88;

      if (useRing) {
        r = clamp(rng.gaussian(ringCenterR, ringWidth * 0.42), bulgeR * 1.5, R);
        angle = rng.range(0, Math.PI * 2);
        armOffset = angle - pitchK * Math.log(1.0 + r / Math.max(bulgeR * 0.65, 2.2));
        waveAmp = 0.2;
      } else {
        const armIndex = rng.int(0, Math.max(1, config.numArms));
        armOffset = armIndex * armSpacing;
        r = Math.max(1.2, sampleExponentialRadius(rng, R * 0.52, R * 0.96));
        const spiralAngle = computeSpiralAngle(
          r,
          armIndex,
          config.numArms,
          config.pitchAngleDeg,
          config.barStrength,
          bulgeR
        );
        angle = spiralAngle + rng.gaussian(0, config.armSpread * 0.36);
      }

      const y = rng.gaussian(0, config.diskThickness * 0.22);
      const [cr, cg, cb] = temperatureToLinearColor(
        rng.range(10500, config.armTemperatureK + 4500),
        1.28
      );

      nebulae.orbitRadius[i] = r;
      nebulae.baseAngle[i] = angle;
      nebulae.elevation[i] = y;
      nebulae.orbitSpeed[i] = computeOrbitalAngularSpeed(
        r,
        R,
        config.darkMatterHalo,
        config.blackHoleMass
      );
      nebulae.armPhase[i] = armOffset;
      nebulae.densityWaveAmp[i] = waveAmp;
      setRgb(nebulae.color, i, cr, cg, cb);
      nebulae.size[i] = rng.range(6.2, 12.8);
      nebulae.brightness[i] = rng.range(0.018, 0.044);
      nebulae.twinkle[i] = rng.range(0, Math.PI * 2);
      nebulae.spike[i] = 0;
    }
  }

  // 7. Deep-Field Chromatic Background Stars (power-law luminosity + Hubble diffraction spikes)
  const bgPos = new Float32Array(backgroundCount * 3);
  const bgColor = new Float32Array(backgroundCount * 3);
  const bgSize = new Float32Array(backgroundCount);
  const bgTwinkle = new Float32Array(backgroundCount);
  const bgSpike = new Float32Array(backgroundCount);

  for (let i = 0; i < backgroundCount; i++) {
    const dist = rng.range(260, 520);
    const theta = rng.range(0, Math.PI * 2);
    const cosPhi = rng.range(-1, 1);
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
    const o = i * 3;
    bgPos[o] = dist * sinPhi * Math.cos(theta);
    bgPos[o + 1] = dist * cosPhi;
    bgPos[o + 2] = dist * sinPhi * Math.sin(theta);

    const mag = Math.pow(rng.next(), 3.1);
    const isBrightFieldStar = i < 42;
    const temp = isBrightFieldStar
      ? rng.next() < 0.55
        ? rng.range(9000, 22000)
        : rng.range(3400, 5200)
      : rng.range(3100, 16000);
    const [cr, cg, cb] = temperatureToLinearColor(temp, 1.25);

    const gain = isBrightFieldStar ? rng.range(0.85, 1.65) : lerp(0.08, 0.72, mag);
    bgColor[o] = cr * gain;
    bgColor[o + 1] = cg * gain;
    bgColor[o + 2] = cb * gain;
    bgSize[i] = isBrightFieldStar ? rng.range(3.2, 5.8) : lerp(0.85, 2.5, mag);
    bgTwinkle[i] = rng.range(0, Math.PI * 2);
    bgSpike[i] = isBrightFieldStar ? rng.range(0.45, 0.95) : 0;
  }

  // 8. Hubble Deep Field Distant Background Galaxies (ellipticals, spirals, edge-on disks)
  const dgPos = new Float32Array(distantGalaxyCount * 3);
  const dgColor = new Float32Array(distantGalaxyCount * 3);
  const dgSize = new Float32Array(distantGalaxyCount);
  const dgTilt = new Float32Array(distantGalaxyCount);
  const dgAxisRatio = new Float32Array(distantGalaxyCount);
  const dgKind = new Float32Array(distantGalaxyCount);

  for (let i = 0; i < distantGalaxyCount; i++) {
    const dist = rng.range(330, 510);
    const theta = rng.range(0, Math.PI * 2);
    const cosPhi = rng.range(-0.96, 0.96);
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
    const o = i * 3;
    dgPos[o] = dist * sinPhi * Math.cos(theta);
    dgPos[o + 1] = dist * cosPhi;
    dgPos[o + 2] = dist * sinPhi * Math.sin(theta);

    const kindRoll = rng.next();
    const kind = kindRoll < 0.36 ? 0 : kindRoll < 0.78 ? 1 : 2;
    const temp =
      kind === 0
        ? rng.range(3400, 4800)
        : kind === 1
          ? rng.range(8500, 16500)
          : rng.range(4200, 7500);
    const [cr, cg, cb] = temperatureToLinearColor(temp, 1.22);
    const dim = rng.range(0.28, 0.78);
    dgColor[o] = cr * dim;
    dgColor[o + 1] = cg * dim;
    dgColor[o + 2] = cb * dim;
    dgSize[i] = rng.range(6.0, 16.5);
    dgTilt[i] = rng.range(0, Math.PI * 2);
    dgAxisRatio[i] = kind === 2 ? rng.range(0.22, 0.34) : rng.range(0.36, 0.92);
    dgKind[i] = kind;
  }

  return {
    stars,
    nebulae,
    dust,
    background: {
      count: backgroundCount,
      position: bgPos,
      color: bgColor,
      size: bgSize,
      twinkle: bgTwinkle,
      spike: bgSpike,
    },
    distantGalaxies: {
      count: distantGalaxyCount,
      position: dgPos,
      color: dgColor,
      size: dgSize,
      tilt: dgTilt,
      axisRatio: dgAxisRatio,
      kind: dgKind,
    },
    totalParticles:
      starCount + nebulaCount + dustCount + backgroundCount + distantGalaxyCount,
  };
}
