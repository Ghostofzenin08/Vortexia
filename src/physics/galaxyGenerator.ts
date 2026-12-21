import {
  clamp,
  computeOrbitalAngularSpeed,
  computePitchK,
  computeSpiralAngle,
  createSeededRng,
  lerp,
  rgbToHex,
  sampleExponentialRadius,
  temperatureToColor,
} from './astrophysics';
import type { GalaxyConfig, StarLandmark } from '../types/galaxy';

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
}

export interface GeneratedGalaxyData {
  stars: ParticleAttributeBuffers;
  nebulae: ParticleAttributeBuffers;
  dust: ParticleAttributeBuffers;
  background: BackgroundStarBuffers;
  landmarks: StarLandmark[];
  totalParticles: number;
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
  const nebulaCount = clamp(Math.round(starCount * 0.028), 2_200, 6_400);
  const dustCount = clamp(Math.round(starCount * 0.026), 1_800, 5_600);
  const backgroundCount = 2_800;

  const stars = allocateBuffers(starCount);
  const nebulae = allocateBuffers(nebulaCount);
  const dust = allocateBuffers(dustCount);

  const pitchK = computePitchK(config.pitchAngleDeg);
  const armSpacing = (Math.PI * 2) / Math.max(1, config.numArms);
  const R = config.galaxyRadius;
  const bulgeR = config.bulgeRadius;

  // Partition stars cleanly across bulge, disk, ring (if any), halo, and spiral arms
  const bulgeCount = Math.floor(starCount * clamp(config.bulgeRatio, 0.05, 0.55));
  const ringCount = Math.floor(starCount * clamp(config.ringRatio, 0, 0.72));
  const diskCount = Math.floor(starCount * clamp(config.diskRatio, 0.05, 0.45));
  const haloCount = Math.floor(starCount * 0.035);
  const armCount = Math.max(
    0,
    starCount - bulgeCount - ringCount - diskCount - haloCount
  );

  let idx = 0;

  // 1. Spheroidal Bulge & Galactic Bar core (true 3D spherical SMBH cavity — no cylindrical clamp)
  const smbhCavity = Math.max(2.4, config.blackHoleMass * 3.8);
  for (let i = 0; i < bulgeCount; i++, idx++) {
    const u = Math.pow(rng.next(), 1.25);
    const r = smbhCavity + u * Math.max(bulgeR * 1.48 - smbhCavity * 0.5, 3.0);
    const theta = rng.range(0, Math.PI * 2);
    const cosPhi = rng.range(-1, 1);
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));

    // Optional galactic bar elongation along X axis
    const barStretch = 1.0 + config.barStrength * 0.95;
    const barSquash = 1.0 - config.barStrength * 0.42;

    const x = r * sinPhi * Math.cos(theta) * barStretch;
    const z = r * sinPhi * Math.sin(theta) * barSquash;
    const flattening = config.morphology === 'sombrero' ? 0.58 : 0.44;
    const y = r * cosPhi * flattening;

    const orbitR = Math.max(0.45, Math.hypot(x, z));
    const angle = Math.atan2(z, x);
    const coreFraction = 1.0 - clamp((r - smbhCavity) / (bulgeR * 1.35), 0, 1);

    const temp =
      config.coreTemperatureK +
      rng.range(-700, 1100) +
      Math.pow(coreFraction, 2.4) * 2600;
    const [cr, cg, cb] = temperatureToColor(temp);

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
    stars.densityWaveAmp[idx] = config.barStrength * 0.25;
    setRgb(stars.color, idx, cr, cg, cb);
    stars.size[idx] = rng.range(0.75, 1.75) + coreFraction * 0.65;
    stars.brightness[idx] = lerp(0.32, 0.72, Math.pow(coreFraction, 0.8)) * rng.range(0.65, 1.0);
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = coreFraction > 0.82 && rng.next() < 0.025 ? rng.range(0.4, 0.75) : 0;
  }

  // 2. Exponential Freeman Disk (Population I/II background stars)
  const diskScale = R * 0.34;
  for (let i = 0; i < diskCount; i++, idx++) {
    const r = Math.max(smbhCavity * 0.95, sampleExponentialRadius(rng, diskScale, R * 1.04));
    const angle = rng.range(0, Math.PI * 2);
    const localThickness =
      config.diskThickness * (1.05 - r / (R * 1.35)) + 0.35;
    const y = rng.gaussian(0, Math.max(0.28, localThickness * 0.38));

    const temp = rng.range(3100, 6800);
    const [cr, cg, cb] = temperatureToColor(temp);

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
    stars.densityWaveAmp[idx] = 0.28;
    setRgb(stars.color, idx, cr, cg, cb);
    stars.size[idx] = rng.range(0.55, 1.35);
    stars.brightness[idx] = rng.range(0.22, 0.62);
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = 0;
  }

  // 3. Detached Ring / Outer Equatorial Disk (Hoag's Ring or Sombrero Rim)
  const ringCenterR = config.morphology === 'sombrero' ? R * 0.72 : R * 0.66;
  const ringWidth = config.morphology === 'sombrero' ? R * 0.19 : R * 0.11;
  for (let i = 0; i < ringCount; i++, idx++) {
    const r = clamp(rng.gaussian(ringCenterR, ringWidth * 0.48), bulgeR * 1.5, R * 1.06);
    const angle = rng.range(0, Math.PI * 2);
    const radialDist = Math.abs(r - ringCenterR) / Math.max(ringWidth, 0.1);
    const proximity = clamp(1.0 - radialDist, 0, 1);

    const y = rng.gaussian(0, config.diskThickness * 0.28);
    const isHii = proximity > 0.7 && rng.next() < 0.08;
    let cr: number;
    let cg: number;
    let cb: number;
    if (isHii) {
      cr = 1.0;
      cg = rng.range(0.32, 0.52);
      cb = rng.range(0.64, 0.85);
    } else {
      const temp = lerp(4500, config.armTemperatureK, Math.pow(proximity, 1.35));
      [cr, cg, cb] = temperatureToColor(temp);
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
    stars.armPhase[idx] = angle - pitchK * Math.log(1.0 + r / Math.max(bulgeR * 0.65, 2.2));
    stars.densityWaveAmp[idx] = 0.22;
    setRgb(stars.color, idx, cr, cg, cb);
    stars.size[idx] = lerp(0.75, 2.35, proximity) + (isHii ? 0.8 : 0);
    stars.brightness[idx] = lerp(0.38, 1.0, proximity);
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = proximity > 0.82 && rng.next() < 0.03 ? rng.range(0.55, 0.95) : 0;
  }

  // 4. Spiral Arm Stars & Young OB / H-II Starburst Associations
  for (let i = 0; i < armCount; i++, idx++) {
    const armIndex = rng.int(0, Math.max(1, config.numArms));
    const armOffset = armIndex * armSpacing;
    const minArmR = bulgeR * 0.38;
    const r = Math.max(
      minArmR,
      sampleExponentialRadius(rng, R * 0.54, R)
    );

    const spiralAngle = computeSpiralAngle(
      r,
      armIndex,
      config.numArms,
      config.pitchAngleDeg,
      config.barStrength,
      bulgeR
    );

    // Angular scatter widens gracefully in outer spurs while staying sharp in inner arms
    const scatterSigma =
      config.armSpread * (0.28 + 0.72 * Math.pow(r / R, 0.55)) * (6.5 / Math.max(r, 4.5) + 0.58);
    const angularDelta = rng.gaussian(0, scatterSigma);
    const angle = spiralAngle + angularDelta;
    const proximity = clamp(1.0 - Math.abs(angularDelta) / (scatterSigma * 2.1), 0, 1);

    const localThickness =
      config.diskThickness * (1.0 - r / (R * 1.32)) + 0.25;
    const y = rng.gaussian(0, Math.max(0.22, localThickness * 0.33));

    const isSupergiant = proximity > 0.78 && rng.next() < 0.045;
    const isHiiKnot = !isSupergiant && proximity > 0.72 && rng.next() < 0.06;

    let cr: number;
    let cg: number;
    let cb: number;
    if (isHiiKnot) {
      // Ionized H-alpha emission region (vivid nebula pink-magenta)
      cr = 1.0;
      cg = rng.range(0.28, 0.48);
      cb = rng.range(0.62, 0.84);
    } else {
      const coolT = rng.range(3300, 5600);
      const hotT = rng.range(9000, config.armTemperatureK + 4500);
      const temp = lerp(coolT, hotT, Math.pow(proximity, 1.45));
      [cr, cg, cb] = temperatureToColor(temp);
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

    const baseSize = lerp(0.6, 1.95, Math.pow(proximity, 1.2)) + rng.range(-0.15, 0.25);
    stars.size[idx] = isSupergiant ? baseSize + rng.range(1.1, 2.2) : Math.max(0.45, baseSize);
    stars.brightness[idx] = clamp(
      lerp(0.32, 1.0, Math.pow(proximity, 1.15)) + (isSupergiant ? 0.25 : 0),
      0.18,
      1.0
    );
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = isSupergiant && rng.next() < 0.38 ? rng.range(0.55, 1.0) : 0;
  }

  // 5. Spherical Halo & Outer Globular Cluster Stars
  for (let i = 0; i < haloCount && idx < starCount; i++, idx++) {
    const r = rng.range(bulgeR * 1.1, R * 1.32);
    const theta = rng.range(0, Math.PI * 2);
    const cosPhi = rng.range(-1, 1);
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
    const x = r * sinPhi * Math.cos(theta);
    const z = r * sinPhi * Math.sin(theta);
    const y = r * cosPhi * 0.72;
    const orbitR = Math.max(1.0, Math.hypot(x, z));
    const angle = Math.atan2(z, x);

    const [cr, cg, cb] = temperatureToColor(rng.range(3600, 6200));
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
    stars.size[idx] = rng.range(0.5, 1.2);
    stars.brightness[idx] = rng.range(0.18, 0.48);
    stars.twinkle[idx] = rng.range(0, Math.PI * 2);
    stars.spike[idx] = 0;
  }

  // 6. Volumetric Nebula & Bulge Glow Clouds
  const coreNebulaCount = Math.floor(nebulaCount * 0.16);
  for (let i = 0; i < nebulaCount; i++) {
    if (i < coreNebulaCount) {
      // Warm central bulge luminosity kept outside inner SMBH shadow cavity
      const r = smbhCavity * 1.1 + Math.pow(rng.next(), 1.2) * bulgeR * 1.2;
      const angle = rng.range(0, Math.PI * 2);
      const y = rng.gaussian(0, bulgeR * 0.22);
      const [cr, cg, cb] = temperatureToColor(config.coreTemperatureK + rng.range(-300, 900));

      nebulae.orbitRadius[i] = Math.max(smbhCavity, r);
      nebulae.baseAngle[i] = angle;
      nebulae.elevation[i] = y;
      nebulae.orbitSpeed[i] = computeOrbitalAngularSpeed(
        Math.max(smbhCavity, r),
        R,
        config.darkMatterHalo,
        config.blackHoleMass
      );
      nebulae.armPhase[i] = angle;
      nebulae.densityWaveAmp[i] = 0.15;
      setRgb(nebulae.color, i, cr, cg, cb);
      nebulae.size[i] = rng.range(5.5, 11.5);
      nebulae.brightness[i] = rng.range(0.024, 0.056);
      nebulae.twinkle[i] = rng.range(0, Math.PI * 2);
      nebulae.spike[i] = 0;
    } else {
      // Spiral Arm Blue Emission + H-alpha Star-Forming Clouds
      const useRing = config.ringRatio > 0.3 && rng.next() < 0.72;
      let r: number;
      let angle: number;
      let armOffset = 0;
      let waveAmp = 0.9;

      if (useRing) {
        r = clamp(rng.gaussian(ringCenterR, ringWidth * 0.42), bulgeR * 1.5, R);
        angle = rng.range(0, Math.PI * 2);
        armOffset = angle - pitchK * Math.log(1.0 + r / Math.max(bulgeR * 0.65, 2.2));
        waveAmp = 0.2;
      } else {
        const armIndex = rng.int(0, Math.max(1, config.numArms));
        armOffset = armIndex * armSpacing;
        r = Math.max(smbhCavity * 1.05, sampleExponentialRadius(rng, R * 0.52, R * 0.96));
        const spiralAngle = computeSpiralAngle(
          r,
          armIndex,
          config.numArms,
          config.pitchAngleDeg,
          config.barStrength,
          bulgeR
        );
        angle = spiralAngle + rng.gaussian(0, config.armSpread * 0.38);
      }

      const y = rng.gaussian(0, config.diskThickness * 0.22);
      const isPinkHii = rng.next() < 0.24;
      let cr: number;
      let cg: number;
      let cb: number;
      if (isPinkHii) {
        cr = rng.range(0.88, 1.0);
        cg = rng.range(0.2, 0.38);
        cb = rng.range(0.55, 0.82);
      } else {
        [cr, cg, cb] = temperatureToColor(rng.range(10500, config.armTemperatureK + 3000));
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
      nebulae.armPhase[i] = armOffset;
      nebulae.densityWaveAmp[i] = waveAmp;
      setRgb(nebulae.color, i, cr, cg, cb);
      nebulae.size[i] = isPinkHii ? rng.range(4.8, 9.8) : rng.range(7.0, 14.5);
      nebulae.brightness[i] = isPinkHii ? rng.range(0.042, 0.088) : rng.range(0.028, 0.065);
      nebulae.twinkle[i] = rng.range(0, Math.PI * 2);
      nebulae.spike[i] = 0;
    }
  }

  // 7. Trailing Dark Dust Lanes (silhouette absorption along inner arm ridges & Sombrero rim)
  for (let i = 0; i < dustCount; i++) {
    let r: number;
    let angle: number;
    let armOffset = 0;
    let waveAmp = 0.85;

    if (config.morphology === 'sombrero') {
      r = clamp(rng.gaussian(R * 0.8, R * 0.075), bulgeR * 1.4, R * 1.02);
      angle = rng.range(0, Math.PI * 2);
      armOffset = angle - pitchK * Math.log(1.0 + r / Math.max(bulgeR * 0.65, 2.2));
      waveAmp = 0.15;
    } else {
      const armIndex = rng.int(0, Math.max(1, config.numArms));
      armOffset = armIndex * armSpacing;
      r = Math.max(bulgeR * 0.42, sampleExponentialRadius(rng, R * 0.46, R * 0.88));
      const spiralAngle = computeSpiralAngle(
        r,
        armIndex,
        config.numArms,
        config.pitchAngleDeg,
        config.barStrength,
        bulgeR
      );
      // Trailing dust sits slightly inside the bright star-forming shock front
      const dustLag = -rng.range(0.06, 0.24);
      angle = spiralAngle + dustLag + rng.gaussian(0, config.armSpread * 0.22);
    }

    const y = rng.gaussian(0, Math.max(0.16, config.diskThickness * 0.16));
    dust.orbitRadius[i] = r;
    dust.baseAngle[i] = angle;
    dust.elevation[i] = y;
    dust.orbitSpeed[i] = computeOrbitalAngularSpeed(
      r,
      R,
      config.darkMatterHalo,
      config.blackHoleMass
    );
    dust.armPhase[i] = armOffset;
    dust.densityWaveAmp[i] = waveAmp;
    // Deep warm cosmic dust umber/crimson-charcoal
    setRgb(
      dust.color,
      i,
      rng.range(0.06, 0.12),
      rng.range(0.025, 0.05),
      rng.range(0.03, 0.06)
    );
    dust.size[i] = rng.range(5.0, 12.5);
    dust.brightness[i] = rng.range(0.24, 0.48);
    dust.twinkle[i] = rng.range(0, Math.PI * 2);
    dust.spike[i] = 0;
  }

  // 8. Deep-Field Cosmic Background Stars
  const bgPos = new Float32Array(backgroundCount * 3);
  const bgColor = new Float32Array(backgroundCount * 3);
  const bgSize = new Float32Array(backgroundCount);
  const bgTwinkle = new Float32Array(backgroundCount);
  for (let i = 0; i < backgroundCount; i++) {
    const dist = rng.range(240, 480);
    const theta = rng.range(0, Math.PI * 2);
    const cosPhi = rng.range(-1, 1);
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
    const o = i * 3;
    bgPos[o] = dist * sinPhi * Math.cos(theta);
    bgPos[o + 1] = dist * cosPhi;
    bgPos[o + 2] = dist * sinPhi * Math.sin(theta);

    const [cr, cg, cb] = temperatureToColor(rng.range(3200, 14000));
    const dim = rng.range(0.25, 0.92);
    bgColor[o] = cr * dim;
    bgColor[o + 1] = cg * dim;
    bgColor[o + 2] = cb * dim;
    bgSize[i] = rng.next() < 0.88 ? rng.range(0.9, 1.8) : rng.range(2.0, 3.3);
    bgTwinkle[i] = rng.range(0, Math.PI * 2);
  }

  // 9. Inspectable Astronomical Landmarks
  const landmarks = buildLandmarks(config);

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
    },
    landmarks,
    totalParticles: starCount + nebulaCount + dustCount + backgroundCount,
  };
}

function buildLandmarks(config: GalaxyConfig): StarLandmark[] {
  const R = config.galaxyRadius;
  const obRadius = R * 0.44;
  const obAngle = computeSpiralAngle(
    obRadius,
    0,
    config.numArms,
    config.pitchAngleDeg,
    config.barStrength,
    config.bulgeRadius
  );

  const hiiRadius = R * 0.62;
  const hiiAngle = computeSpiralAngle(
    hiiRadius,
    Math.min(1, config.numArms - 1),
    config.numArms,
    config.pitchAngleDeg,
    config.barStrength,
    config.bulgeRadius
  );

  const exoRadius = R * 0.52;
  const exoAngle = obAngle + 0.85;

  const haloRadius = R * 0.84;

  return [
    {
      id: 'smbh-core',
      name: 'Vortexia A*',
      category: 'SMBH',
      spectralClass: 'Kerr Singularity · Relativistic Accretion',
      temperatureK: 14500,
      massSolar: `${(config.blackHoleMass * 4.3).toFixed(1)} × 10⁶ M☉`,
      distanceKly: 0.0,
      orbitalVelocityKms: 0,
      orbitRadius: 0,
      orbitAngle: 0,
      elevation: 0,
      colorHex: '#ffb86c',
      description:
        'Supermassive black hole anchoring the galactic nucleus with a Doppler-beamed plasma accretion disk and Einstein gravitational lensing halo.',
    },
    {
      id: 'ob-hypergiant',
      name: 'Cygnus V-Hyperion',
      category: 'OB Supergiant',
      spectralClass: 'O4 Ia+ Blue Hypergiant',
      temperatureK: Math.round(config.armTemperatureK + 6500),
      massSolar: '68 M☉',
      distanceKly: Number((obRadius * 1.04).toFixed(1)),
      orbitalVelocityKms: 242,
      orbitRadius: obRadius,
      orbitAngle: obAngle,
      elevation: 0.25,
      colorHex: rgbToHex(temperatureToColor(config.armTemperatureK + 6500)),
      description:
        'Luminous young blue supergiant born inside the leading spiral density shock wave, radiating fierce ultraviolet stellar winds.',
    },
    {
      id: 'hii-nursery',
      name: 'Carina Ionization Front',
      category: 'H-II Nursery',
      spectralClass: 'Hα Nebular Complex',
      temperatureK: 11200,
      massSolar: '420,000 M☉ (Gas Cloud)',
      distanceKly: Number((hiiRadius * 1.04).toFixed(1)),
      orbitalVelocityKms: 229,
      orbitRadius: hiiRadius,
      orbitAngle: hiiAngle,
      elevation: -0.18,
      colorHex: '#ff5ca8',
      description:
        'Compressed molecular hydrogen cloud ignited by newborn OB clusters along the spiral arm crest, glowing crimson-magenta.',
    },
    {
      id: 'exo-host',
      name: 'Kepler-Vortex 442',
      category: 'Exoplanet Host',
      spectralClass: 'G2V Main Sequence (Solar Twin)',
      temperatureK: 5780,
      massSolar: '1.03 M☉',
      distanceKly: Number((exoRadius * 1.04).toFixed(1)),
      orbitalVelocityKms: 224,
      orbitRadius: exoRadius,
      orbitAngle: exoAngle,
      elevation: 0.1,
      colorHex: rgbToHex(temperatureToColor(5780)),
      description:
        'Co-orbital Galactic Habitable Zone star located safely between spiral shock fronts where heavy elements and low radiation favor rocky worlds.',
    },
    {
      id: 'halo-cluster',
      name: 'Omega Halo M-13',
      category: 'Globular Cluster',
      spectralClass: 'Pop II K-Giant Cluster',
      temperatureK: 4150,
      massSolar: '850,000 M☉',
      distanceKly: Number((haloRadius * 1.04).toFixed(1)),
      orbitalVelocityKms: 178,
      orbitRadius: haloRadius,
      orbitAngle: 2.35,
      elevation: 11.5,
      colorHex: rgbToHex(temperatureToColor(4150)),
      description:
        'Ancient metal-poor stellar swarm orbiting high above the galactic plane on an inclined halo trajectory.',
    },
  ];
}
