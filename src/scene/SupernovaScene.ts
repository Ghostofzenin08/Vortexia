import * as THREE from 'three';
import { clamp, createSeededRng, srgbToLinearColor } from '../physics/astrophysics';
import {
  buildDipoleFieldLineGeometryData,
  computeSupernovaState,
  SUPERNOVA_ACT1_END_SEC,
  SUPERNOVA_BOUNCE_SEC,
  type SupernovaState,
} from '../physics/supernovaPhysics';
import {
  CRAB_NEBULA_FRAGMENT_SHADER,
  CRAB_NEBULA_VERTEX_SHADER,
  DIPOLE_FIELD_FRAGMENT_SHADER,
  DIPOLE_FIELD_VERTEX_SHADER,
  PULSAR_BEAM_FRAGMENT_SHADER,
  PULSAR_BEAM_VERTEX_SHADER,
  PULSAR_CORE_FRAGMENT_SHADER,
  PULSAR_CORE_VERTEX_SHADER,
  PULSAR_TORUS_FRAGMENT_SHADER,
  PULSAR_TORUS_VERTEX_SHADER,
  RED_SUPERGIANT_FRAGMENT_SHADER,
  RED_SUPERGIANT_VERTEX_SHADER,
  SHOCK_SHELL_FRAGMENT_SHADER,
  SHOCK_SHELL_VERTEX_SHADER,
  SUPERNOVA_EJECTA_FRAGMENT_SHADER,
  SUPERNOVA_EJECTA_VERTEX_SHADER,
  SUPERNOVA_FLASH_FRAGMENT_SHADER,
  SUPERNOVA_FLASH_VERTEX_SHADER,
} from '../shaders/supernovaShaders';
import type { SupernovaAudioEvent, SupernovaPhaseId } from '../types/galaxy';

export interface SupernovaFrameFeedback {
  chromaticPulse: number;
  fovPulse: number;
  triggerCameraShock: boolean;
  stateChanged: boolean;
}

export interface SupernovaTelemetrySlice {
  phase: SupernovaPhaseId;
  shockRadiusPc: number;
  expansionSpeedKms: number;
  pulsarHz: number;
  pulsarPower: number;
  simTimeSec: number;
  particleCount: number;
}

function setNumU(mat: THREE.ShaderMaterial, key: string, value: number): void {
  const u = mat.uniforms[key];
  if (u) u.value = value;
}

/**
 * Builds twin open-ended conical lighthouse beams extending along +Y and -Y
 * in the pulsar's tilted magnetic frame.
 */
function createTwinBeamGeometry(
  length: number,
  baseRadius: number,
  tipRadius: number,
  radialSegs: number,
  heightSegs: number
): THREE.BufferGeometry {
  const rings = heightSegs + 1;
  const cols = radialSegs + 1;
  const vertsPerCone = rings * cols;
  const totalVerts = vertsPerCone * 2;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const along = new Float32Array(totalVerts);
  const angles = new Float32Array(totalVerts);
  const indices: number[] = [];

  const slope = (tipRadius - baseRadius) / Math.max(length, 1e-4);

  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    const baseVert = side * vertsPerCone;
    let ptr = baseVert;

    for (let iy = 0; iy <= heightSegs; iy++) {
      const v = iy / heightSegs;
      const y = sign * (0.44 + v * length);
      const r = baseRadius + (tipRadius - baseRadius) * v;
      for (let ix = 0; ix <= radialSegs; ix++) {
        const theta = (ix / radialSegs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        positions[ptr * 3] = cosT * r;
        positions[ptr * 3 + 1] = y;
        positions[ptr * 3 + 2] = sinT * r;

        const ny = -sign * slope;
        const nLen = Math.hypot(cosT, ny, sinT) || 1;
        normals[ptr * 3] = cosT / nLen;
        normals[ptr * 3 + 1] = ny / nLen;
        normals[ptr * 3 + 2] = sinT / nLen;

        along[ptr] = v;
        angles[ptr] = theta;
        ptr++;
      }
    }

    for (let iy = 0; iy < heightSegs; iy++) {
      for (let ix = 0; ix < radialSegs; ix++) {
        const a = baseVert + iy * cols + ix;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (sign > 0) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
  geo.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
  geo.setIndex(indices);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), length + 2.0);
  return geo;
}

/**
 * Generates Act 1 warm stellar wind embers + Act 2/3 sculpted Rayleigh-Taylor
 * Crab Nebula filament knots in a single GPU buffer.
 */
function createEjectaGeometry(isMobile: boolean): {
  geo: THREE.BufferGeometry;
  count: number;
} {
  const windCount = isMobile ? 1_100 : 2_000;
  const ejectaCount = isMobile ? 6_400 : 11_500;
  const count = windCount + ejectaCount;
  const rng = createSeededRng(10540704); // SN 1054 (Crab Supernova!)

  const positions = new Float32Array(count * 3);
  const directions = new Float32Array(count * 3);
  const speedScale = new Float32Array(count);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const kinds = new Float32Array(count);

  // Build 26 sculpted 3D filament ridge anchors so ejecta forms organic Crab tendrils
  const filamentSeeds: Array<[number, number, number]> = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 26; i++) {
    const y = 1 - (i / 25) * 2;
    const rY = Math.sqrt(Math.max(0, 1 - y * y));
    const th = goldenAngle * i + rng.range(-0.22, 0.22);
    filamentSeeds.push([Math.cos(th) * rY, y, Math.sin(th) * rY]);
  }

  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    const isWind = i < windCount;
    kinds[i] = isWind ? 0.0 : 1.0;
    seeds[i] = rng.next();

    if (isWind) {
      const cosT = rng.range(-1, 1);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rng.range(0, Math.PI * 2);
      directions[o3] = sinT * Math.cos(phi);
      directions[o3 + 1] = cosT;
      directions[o3 + 2] = sinT * Math.sin(phi);

      speedScale[i] = rng.range(0.35, 1.0);
      sizes[i] = rng.range(1.1, 2.5);

      const warmPick = rng.next();
      const [cr, cg, cb] =
        warmPick < 0.55
          ? srgbToLinearColor([1.0, rng.range(0.42, 0.62), rng.range(0.14, 0.24)])
          : srgbToLinearColor([1.0, rng.range(0.20, 0.34), rng.range(0.08, 0.14)]);
      colors[o3] = cr * 1.15;
      colors[o3 + 1] = cg * 1.15;
      colors[o3 + 2] = cb * 1.15;
    } else {
      const roll = rng.next();
      let dx = 0;
      let dy = 0;
      let dz = 0;
      let rScale = 1.0;
      let col: [number, number, number];
      let size = 1.6;

      if (roll < 0.26) {
        // Inner synchrotron Pulsar Wind Nebula (electric sapphire-cyan mist)
        const cosT = rng.range(-1, 1);
        const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
        const phi = rng.range(0, Math.PI * 2);
        dx = sinT * Math.cos(phi);
        dy = cosT;
        dz = sinT * Math.sin(phi);
        rScale = rng.range(0.32, 0.72);
        col = srgbToLinearColor([
          rng.range(0.28, 0.52),
          rng.range(0.76, 0.94),
          1.0,
        ]);
        col = [col[0] * 1.1, col[1] * 1.1, col[2] * 1.1];
        size = rng.range(1.5, 3.2);
      } else {
        // Sculpted Rayleigh-Taylor Crab Nebula filament bridges between anchor nodes
        const aIdx = Math.floor(rng.range(0, filamentSeeds.length));
        const bIdx = (aIdx + 1 + Math.floor(rng.range(0, 4))) % filamentSeeds.length;
        const a = filamentSeeds[aIdx]!;
        const b = filamentSeeds[bIdx]!;
        const t = rng.next();
        const jitter = rng.range(0.04, 0.22);
        dx = a[0] + (b[0] - a[0]) * t + rng.gaussian(0, jitter);
        dy = a[1] + (b[1] - a[1]) * t + rng.gaussian(0, jitter);
        dz = a[2] + (b[2] - a[2]) * t + rng.gaussian(0, jitter);
        const len = Math.hypot(dx, dy, dz) || 1;
        dx /= len;
        dy /= len;
        dz /= len;

        // Concentrate near the main shell with wispy outer tendrils
        const isOuterFinger = rng.next() < 0.24;
        rScale = isOuterFinger ? rng.range(0.96, 1.24) : rng.range(0.72, 1.02);

        const ionRoll = rng.next();
        if (ionRoll < 0.44) {
          // H-alpha fiery crimson-magenta Crab filaments
          const c = srgbToLinearColor([
            1.0,
            rng.range(0.22, 0.40),
            rng.range(0.16, 0.34),
          ]);
          col = [c[0] * 1.35, c[1] * 1.35, c[2] * 1.35];
        } else if (ionRoll < 0.74) {
          // O III ionized emerald-teal lattice
          const c = srgbToLinearColor([
            rng.range(0.18, 0.38),
            rng.range(0.86, 0.98),
            rng.range(0.80, 0.94),
          ]);
          col = [c[0] * 1.25, c[1] * 1.25, c[2] * 1.25];
        } else {
          // S II molten amber-copper shock knots
          const c = srgbToLinearColor([
            1.0,
            rng.range(0.54, 0.74),
            rng.range(0.18, 0.30),
          ]);
          col = [c[0] * 1.32, c[1] * 1.32, c[2] * 1.32];
        }
        size = rng.next() < 0.08 ? rng.range(2.6, 4.2) : rng.range(1.0, 2.4);
      }

      directions[o3] = dx;
      directions[o3 + 1] = dy;
      directions[o3 + 2] = dz;
      speedScale[i] = rScale;
      sizes[i] = size;
      colors[o3] = col[0];
      colors[o3 + 1] = col[1];
      colors[o3 + 2] = col[2];
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aDirection', new THREE.BufferAttribute(directions, 3));
  geo.setAttribute('aSpeedScale', new THREE.BufferAttribute(speedScale, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 36);
  return { geo, count };
}

export class SupernovaScene {
  public readonly group: THREE.Group;

  private readonly onAudioEvent: (event: SupernovaAudioEvent) => void;
  private readonly particleCount: number;

  // Act 1: Red Supergiant
  private readonly starMesh: THREE.Mesh;
  private readonly starMat: THREE.ShaderMaterial;

  // Act 2: Horizontal Anamorphic Detonation Flare
  private readonly flashMesh: THREE.Mesh;
  private readonly flashMat: THREE.ShaderMaterial;

  // Act 2/3: Forward Shock Shell + Dual Crab Nebula Filament Shells
  private readonly shockMesh: THREE.Mesh;
  private readonly shockMat: THREE.ShaderMaterial;
  private readonly nebulaInnerMesh: THREE.Mesh;
  private readonly nebulaInnerMat: THREE.ShaderMaterial;
  private readonly nebulaOuterMesh: THREE.Mesh;
  private readonly nebulaOuterMat: THREE.ShaderMaterial;

  // GPU Wind + Crab Ejecta Particle Field
  private readonly ejectaPoints: THREE.Points;
  private readonly ejectaMat: THREE.ShaderMaterial;

  // Act 3: Spinning Pulsar Assembly (Spin Frame -> Tilted Magnetic Frame)
  private readonly pulsarSpinGroup: THREE.Group;
  private readonly pulsarMagneticGroup: THREE.Group;
  private readonly pulsarCoreMesh: THREE.Mesh;
  private readonly pulsarCoreMat: THREE.ShaderMaterial;
  private readonly pulsarBeamInnerMesh: THREE.Mesh;
  private readonly pulsarBeamOuterMesh: THREE.Mesh;
  private readonly pulsarBeamMat: THREE.ShaderMaterial;
  private readonly dipoleLines: THREE.LineSegments;
  private readonly dipoleMat: THREE.ShaderMaterial;
  private readonly pulsarTorusMesh: THREE.Mesh;
  private readonly pulsarTorusMat: THREE.ShaderMaterial;

  // Runtime parameters & state
  private simTimeSec = 0;
  private prevSimTimeSec = 0;
  private pulsarSpinAngle = 0;
  private blastEnergy = 1.0;
  private pulsarHz = 11.2; // Vela Pulsar default (~11.2 Hz iconic tick-tick-tick)
  private filamentGain = 1.0;
  private state: SupernovaState = computeSupernovaState(0, {
    blastEnergy: 1.0,
    pulsarHz: 11.2,
  });

  constructor(options: {
    isMobile: boolean;
    pixelRatio: number;
    onAudioEvent: (event: SupernovaAudioEvent) => void;
  }) {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.onAudioEvent = options.onAudioEvent;

    const detail = options.isMobile ? 4 : 5;

    // 1. Boiling Betelgeuse-scale Red Supergiant
    const starGeo = new THREE.IcosahedronGeometry(1.0, detail);
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: RED_SUPERGIANT_VERTEX_SHADER,
      fragmentShader: RED_SUPERGIANT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uRadius: { value: 4.65 },
        uOpacity: { value: 1.0 },
        uInstability: { value: 0.0 },
        uImplosion: { value: 0.0 },
      },
      transparent: true,
      depthWrite: true,
    });
    this.starMesh = new THREE.Mesh(starGeo, this.starMat);
    this.starMesh.renderOrder = 6;
    this.starMesh.frustumCulled = false;

    // 2. Blinding Horizontal Anamorphic Detonation Billboard
    const flashGeo = new THREE.PlaneGeometry(2.0, 2.0);
    this.flashMat = new THREE.ShaderMaterial({
      vertexShader: SUPERNOVA_FLASH_VERTEX_SHADER,
      fragmentShader: SUPERNOVA_FLASH_FRAGMENT_SHADER,
      uniforms: {
        uScale: { value: 26.0 },
        uAnamorphic: { value: 0.0 },
        uCoreFlash: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.flashMesh = new THREE.Mesh(flashGeo, this.flashMat);
    this.flashMesh.renderOrder = 18;
    this.flashMesh.frustumCulled = false;
    this.flashMesh.visible = false;

    // 3A. Forward Blast Wave Shock Shell
    const shockGeo = new THREE.SphereGeometry(1.0, options.isMobile ? 36 : 52, options.isMobile ? 28 : 38);
    this.shockMat = new THREE.ShaderMaterial({
      vertexShader: SHOCK_SHELL_VERTEX_SHADER,
      fragmentShader: SHOCK_SHELL_FRAGMENT_SHADER,
      uniforms: {
        uRadius: { value: 1.0 },
        uTime: { value: 0.0 },
        uOpacity: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.shockMesh = new THREE.Mesh(shockGeo, this.shockMat);
    this.shockMesh.renderOrder = 11;
    this.shockMesh.frustumCulled = false;
    this.shockMesh.visible = false;

    // 3B. Dual Nested 3D Crab Nebula Filamentary Shells
    const crabGeo = new THREE.IcosahedronGeometry(1.0, detail);
    this.nebulaInnerMat = new THREE.ShaderMaterial({
      vertexShader: CRAB_NEBULA_VERTEX_SHADER,
      fragmentShader: CRAB_NEBULA_FRAGMENT_SHADER,
      uniforms: {
        uRadius: { value: 1.0 },
        uTime: { value: 0.0 },
        uOpacity: { value: 0.0 },
        uFilamentGain: { value: this.filamentGain },
        uLayerSeed: { value: 0.15 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.nebulaInnerMesh = new THREE.Mesh(crabGeo, this.nebulaInnerMat);
    this.nebulaInnerMesh.renderOrder = 8;
    this.nebulaInnerMesh.frustumCulled = false;
    this.nebulaInnerMesh.visible = false;

    this.nebulaOuterMat = new THREE.ShaderMaterial({
      vertexShader: CRAB_NEBULA_VERTEX_SHADER,
      fragmentShader: CRAB_NEBULA_FRAGMENT_SHADER,
      uniforms: {
        uRadius: { value: 1.0 },
        uTime: { value: 0.0 },
        uOpacity: { value: 0.0 },
        uFilamentGain: { value: this.filamentGain },
        uLayerSeed: { value: 0.92 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.nebulaOuterMesh = new THREE.Mesh(crabGeo, this.nebulaOuterMat);
    this.nebulaOuterMesh.rotation.set(0.45, 1.15, -0.32);
    this.nebulaOuterMesh.renderOrder = 9;
    this.nebulaOuterMesh.frustumCulled = false;
    this.nebulaOuterMesh.visible = false;

    // 4. GPU Stellar Wind & Sculpted Crab Ejecta Filament Knots
    const ejecta = createEjectaGeometry(options.isMobile);
    this.particleCount = ejecta.count;
    this.ejectaMat = new THREE.ShaderMaterial({
      vertexShader: SUPERNOVA_EJECTA_VERTEX_SHADER,
      fragmentShader: SUPERNOVA_EJECTA_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uPixelRatio: { value: options.pixelRatio },
        uStarRadius: { value: 4.65 },
        uStarOpacity: { value: 1.0 },
        uNebulaRadius: { value: 0.0 },
        uNebulaOpacity: { value: 0.0 },
        uImplosion: { value: 0.0 },
        uFilamentGain: { value: this.filamentGain },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ejectaPoints = new THREE.Points(ejecta.geo, this.ejectaMat);
    this.ejectaPoints.renderOrder = 10;
    this.ejectaPoints.frustumCulled = false;

    // 5. Act 3: Spinning Pulsar + Magnetic Obliquity Frame
    this.pulsarSpinGroup = new THREE.Group();
    this.pulsarSpinGroup.rotation.z = 0.28; // Graceful 16° spin-axis tilt in sky plane
    this.pulsarSpinGroup.visible = false;

    this.pulsarMagneticGroup = new THREE.Group();
    this.pulsarMagneticGroup.rotation.z = 0.59; // Iconic 34° magnetic dipole obliquity
    this.pulsarSpinGroup.add(this.pulsarMagneticGroup);

    // 5A. Hyper-dense Neutron Star Core
    const coreGeo = new THREE.SphereGeometry(0.46, 28, 22);
    this.pulsarCoreMat = new THREE.ShaderMaterial({
      vertexShader: PULSAR_CORE_VERTEX_SHADER,
      fragmentShader: PULSAR_CORE_FRAGMENT_SHADER,
      uniforms: {
        uPower: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      transparent: true,
      depthWrite: true,
    });
    this.pulsarCoreMesh = new THREE.Mesh(coreGeo, this.pulsarCoreMat);
    this.pulsarCoreMesh.renderOrder = 12;
    this.pulsarMagneticGroup.add(this.pulsarCoreMesh);

    // 5B. Twin Electric-Blue Relativistic Lighthouse Beams (Inner Jet + Volumetric Sheath)
    this.pulsarBeamMat = new THREE.ShaderMaterial({
      vertexShader: PULSAR_BEAM_VERTEX_SHADER,
      fragmentShader: PULSAR_BEAM_FRAGMENT_SHADER,
      uniforms: {
        uPower: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const innerBeamGeo = createTwinBeamGeometry(20.5, 0.14, 1.35, 24, 18);
    const outerBeamGeo = createTwinBeamGeometry(22.0, 0.26, 2.75, 24, 18);
    this.pulsarBeamInnerMesh = new THREE.Mesh(innerBeamGeo, this.pulsarBeamMat);
    this.pulsarBeamOuterMesh = new THREE.Mesh(outerBeamGeo, this.pulsarBeamMat);
    this.pulsarBeamInnerMesh.renderOrder = 14;
    this.pulsarBeamOuterMesh.renderOrder = 13;
    this.pulsarBeamInnerMesh.frustumCulled = false;
    this.pulsarBeamOuterMesh.frustumCulled = false;
    this.pulsarMagneticGroup.add(this.pulsarBeamOuterMesh, this.pulsarBeamInnerMesh);

    // 5C. Curved 3D Dipole Magnetic Field Lines (r = R_max * sin^2 theta)
    const dipoleData = buildDipoleFieldLineGeometryData({
      azimuthCount: options.isMobile ? 6 : 8,
      shellRadii: [4.3, 7.1],
      segmentsPerLine: options.isMobile ? 32 : 44,
    });
    const dipoleGeo = new THREE.BufferGeometry();
    dipoleGeo.setAttribute('position', new THREE.BufferAttribute(dipoleData.positions, 3));
    dipoleGeo.setAttribute(
      'aCurveProgress',
      new THREE.BufferAttribute(dipoleData.curveProgress, 1)
    );
    dipoleGeo.setAttribute('aLinePhase', new THREE.BufferAttribute(dipoleData.linePhase, 1));
    dipoleGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 9.0);

    this.dipoleMat = new THREE.ShaderMaterial({
      vertexShader: DIPOLE_FIELD_VERTEX_SHADER,
      fragmentShader: DIPOLE_FIELD_FRAGMENT_SHADER,
      uniforms: {
        uPower: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dipoleLines = new THREE.LineSegments(dipoleGeo, this.dipoleMat);
    this.dipoleLines.renderOrder = 12;
    this.dipoleLines.frustumCulled = false;
    this.pulsarMagneticGroup.add(this.dipoleLines);

    // 5D. Equatorial Synchrotron Pulsar Wind Torus (Chandra-style wisps)
    const torusGeo = new THREE.PlaneGeometry(11.6, 11.6);
    torusGeo.rotateX(-Math.PI / 2);
    this.pulsarTorusMat = new THREE.ShaderMaterial({
      vertexShader: PULSAR_TORUS_VERTEX_SHADER,
      fragmentShader: PULSAR_TORUS_FRAGMENT_SHADER,
      uniforms: {
        uPower: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.pulsarTorusMesh = new THREE.Mesh(torusGeo, this.pulsarTorusMat);
    this.pulsarTorusMesh.renderOrder = 11;
    this.pulsarSpinGroup.add(this.pulsarTorusMesh);

    this.group.add(
      this.starMesh,
      this.nebulaInnerMesh,
      this.nebulaOuterMesh,
      this.ejectaPoints,
      this.shockMesh,
      this.pulsarSpinGroup,
      this.flashMesh
    );

    this.syncVisuals(0);
  }

  public setPixelRatio(pixelRatio: number): void {
    setNumU(this.ejectaMat, 'uPixelRatio', pixelRatio);
  }

  public setSettings(options: {
    blastEnergy?: number;
    pulsarHz?: number;
    filamentGain?: number;
  }): void {
    if (options.blastEnergy !== undefined) {
      this.blastEnergy = clamp(options.blastEnergy, 0.6, 1.8);
    }
    if (options.pulsarHz !== undefined) {
      this.pulsarHz = clamp(options.pulsarHz, 0.5, 120.0);
    }
    if (options.filamentGain !== undefined) {
      this.filamentGain = clamp(options.filamentGain, 0.4, 1.6);
    }
    this.state = computeSupernovaState(this.simTimeSec, {
      blastEnergy: this.blastEnergy,
      pulsarHz: this.pulsarHz,
    });
    this.syncVisuals(this.simTimeSec);
  }

  public restart(): void {
    this.simTimeSec = 0;
    this.prevSimTimeSec = 0;
    this.pulsarSpinAngle = 0;
    this.state = computeSupernovaState(0, {
      blastEnergy: this.blastEnergy,
      pulsarHz: this.pulsarHz,
    });
    this.syncVisuals(0);
  }

  /** Jumps right to the brink of iron-core implosion so detonation hits within ~0.55 s. */
  public detonateNow(): void {
    this.simTimeSec = SUPERNOVA_ACT1_END_SEC - 0.14;
    this.prevSimTimeSec = this.simTimeSec;
    this.state = computeSupernovaState(this.simTimeSec, {
      blastEnergy: this.blastEnergy,
      pulsarHz: this.pulsarHz,
    });
    this.syncVisuals(this.simTimeSec);
  }

  /** Jumps cleanly into Act 3 (glowing Crab Nebula + ignited spinning Pulsar). */
  public jumpToPulsar(): void {
    this.simTimeSec = 10.6;
    this.prevSimTimeSec = this.simTimeSec;
    this.state = computeSupernovaState(this.simTimeSec, {
      blastEnergy: this.blastEnergy,
      pulsarHz: this.pulsarHz,
    });
    this.syncVisuals(this.simTimeSec);
  }

  public getStarCount(): number {
    return this.particleCount;
  }

  public getTelemetrySlice(): SupernovaTelemetrySlice {
    return {
      phase: this.state.phase,
      shockRadiusPc: this.state.shockRadiusPc,
      expansionSpeedKms: this.state.expansionSpeedKms,
      pulsarHz: this.state.pulsarHz,
      pulsarPower: this.state.pulsarPower,
      simTimeSec: this.simTimeSec,
      particleCount: this.particleCount,
    };
  }

  public update(dt: number, visualTime: number): SupernovaFrameFeedback {
    const prevPhase = this.state.phase;
    let triggerCameraShock = false;
    let stateChanged = false;

    if (dt !== 0) {
      this.prevSimTimeSec = this.simTimeSec;
      this.simTimeSec = Math.max(0, this.simTimeSec + dt);

      if (
        dt > 0 &&
        this.prevSimTimeSec < SUPERNOVA_ACT1_END_SEC &&
        this.simTimeSec >= SUPERNOVA_ACT1_END_SEC
      ) {
        this.onAudioEvent({ type: 'implosion' });
        stateChanged = true;
      }

      if (
        dt > 0 &&
        this.prevSimTimeSec < SUPERNOVA_BOUNCE_SEC &&
        this.simTimeSec >= SUPERNOVA_BOUNCE_SEC
      ) {
        this.onAudioEvent({ type: 'detonation' });
        triggerCameraShock = true;
        stateChanged = true;
      }
    }

    this.state = computeSupernovaState(this.simTimeSec, {
      blastEnergy: this.blastEnergy,
      pulsarHz: this.pulsarHz,
    });

    if (this.state.phase !== prevPhase) {
      stateChanged = true;
    }

    // Advance photosensitivity-safe visual lighthouse sweep (reverses cleanly when dt < 0, freezes when dt === 0)
    if (dt !== 0 && this.state.pulsarPower > 0.005) {
      this.pulsarSpinAngle += dt * this.state.visualSpinHz * Math.PI * 2;
    }

    this.syncVisuals(visualTime);

    const fovPulse =
      this.state.detonationCoreFlash > 0.02
        ? this.state.detonationCoreFlash * 6.5
        : this.state.implosionProgress > 0 && this.state.implosionProgress < 1
          ? -this.state.implosionProgress * 3.8
          : 0.0;

    return {
      chromaticPulse: this.state.chromaticPulse,
      fovPulse,
      triggerCameraShock,
      stateChanged,
    };
  }

  private syncVisuals(visualTime: number): void {
    const st = this.state;

    // Act 1 Red Supergiant
    this.starMesh.visible = st.starOpacity > 0.005 && st.starRadius > 0.05;
    if (this.starMesh.visible) {
      setNumU(this.starMat, 'uTime', visualTime);
      setNumU(this.starMat, 'uRadius', st.starRadius);
      setNumU(this.starMat, 'uOpacity', st.starOpacity);
      setNumU(this.starMat, 'uInstability', st.coreInstability);
      setNumU(this.starMat, 'uImplosion', st.implosionProgress);
      this.starMesh.rotation.y = visualTime * 0.055;
    }

    // Act 2 Horizontal Anamorphic Detonation Flare
    const flashActive = st.anamorphicFlash > 0.004 || st.detonationCoreFlash > 0.004;
    this.flashMesh.visible = flashActive;
    if (flashActive) {
      setNumU(this.flashMat, 'uScale', 18.0 + st.anamorphicFlash * 28.0);
      setNumU(this.flashMat, 'uAnamorphic', st.anamorphicFlash);
      setNumU(this.flashMat, 'uCoreFlash', st.detonationCoreFlash);
      setNumU(this.flashMat, 'uTime', visualTime);
    }

    // Act 2/3 Forward Blast Wave Shell
    this.shockMesh.visible = st.shockOpacity > 0.005 && st.shockRadiusWorld > 0.1;
    if (this.shockMesh.visible) {
      setNumU(this.shockMat, 'uRadius', st.shockRadiusWorld);
      setNumU(this.shockMat, 'uTime', visualTime);
      setNumU(this.shockMat, 'uOpacity', st.shockOpacity);
    }

    // Act 2/3 Dual 3D Crab Nebula Filamentary Shells
    const showNebula = st.nebulaOpacity > 0.005 && st.nebulaRadiusWorld > 0.2;
    this.nebulaInnerMesh.visible = showNebula;
    this.nebulaOuterMesh.visible = showNebula;
    if (showNebula) {
      setNumU(this.nebulaInnerMat, 'uRadius', st.nebulaRadiusWorld * 0.84);
      setNumU(this.nebulaInnerMat, 'uTime', visualTime);
      setNumU(this.nebulaInnerMat, 'uOpacity', st.nebulaOpacity);
      setNumU(this.nebulaInnerMat, 'uFilamentGain', this.filamentGain);
      this.nebulaInnerMesh.rotation.y = visualTime * 0.014;

      setNumU(this.nebulaOuterMat, 'uRadius', st.nebulaRadiusWorld * 1.02);
      setNumU(this.nebulaOuterMat, 'uTime', visualTime);
      setNumU(this.nebulaOuterMat, 'uOpacity', st.nebulaOpacity * 0.92);
      setNumU(this.nebulaOuterMat, 'uFilamentGain', this.filamentGain);
      this.nebulaOuterMesh.rotation.y = 1.15 - visualTime * 0.011;
    }

    // GPU Wind + Crab Ejecta Filament Knots
    setNumU(this.ejectaMat, 'uTime', visualTime);
    setNumU(this.ejectaMat, 'uStarRadius', Math.max(st.starRadius, 0.6));
    setNumU(this.ejectaMat, 'uStarOpacity', st.starOpacity);
    setNumU(this.ejectaMat, 'uNebulaRadius', st.nebulaRadiusWorld);
    setNumU(this.ejectaMat, 'uNebulaOpacity', st.nebulaOpacity);
    setNumU(this.ejectaMat, 'uImplosion', st.implosionProgress);
    setNumU(this.ejectaMat, 'uFilamentGain', this.filamentGain);

    // Act 3 Newborn Pulsar + Lighthouse Beams + Curved Magnetic Dipole Field Lines
    const showPulsar = st.pulsarPower > 0.005;
    this.pulsarSpinGroup.visible = showPulsar;
    if (showPulsar) {
      this.pulsarMagneticGroup.rotation.y = this.pulsarSpinAngle;
      setNumU(this.pulsarCoreMat, 'uPower', st.pulsarPower);
      setNumU(this.pulsarCoreMat, 'uTime', visualTime);
      setNumU(this.pulsarBeamMat, 'uPower', st.pulsarPower);
      setNumU(this.pulsarBeamMat, 'uTime', visualTime);
      setNumU(this.dipoleMat, 'uPower', st.pulsarPower);
      setNumU(this.dipoleMat, 'uTime', visualTime);
      setNumU(this.pulsarTorusMat, 'uPower', st.pulsarPower);
      setNumU(this.pulsarTorusMat, 'uTime', visualTime);
    }
  }

  public dispose(): void {
    this.starMesh.geometry.dispose();
    this.starMat.dispose();
    this.flashMesh.geometry.dispose();
    this.flashMat.dispose();
    this.shockMesh.geometry.dispose();
    this.shockMat.dispose();
    this.nebulaInnerMesh.geometry.dispose();
    this.nebulaInnerMat.dispose();
    this.nebulaOuterMat.dispose();
    this.ejectaPoints.geometry.dispose();
    this.ejectaMat.dispose();
    this.pulsarCoreMesh.geometry.dispose();
    this.pulsarCoreMat.dispose();
    this.pulsarBeamInnerMesh.geometry.dispose();
    this.pulsarBeamOuterMesh.geometry.dispose();
    this.pulsarBeamMat.dispose();
    this.dipoleLines.geometry.dispose();
    this.dipoleMat.dispose();
    this.pulsarTorusMesh.geometry.dispose();
    this.pulsarTorusMat.dispose();
  }
}
