import * as THREE from 'three';
import { clamp, createSeededRng, srgbToLinearColor } from '../physics/astrophysics';
import {
  BRANE_FRACTURE_ECHO_FRAGMENT_SHADER,
  BRANE_FRACTURE_ECHO_VERTEX_SHADER,
  BRANE_GRID_FRAGMENT_SHADER,
  BRANE_GRID_VERTEX_SHADER,
  BRANE_STARS_FRAGMENT_SHADER,
  BRANE_STARS_VERTEX_SHADER,
  BULK_5D_SKY_FRAGMENT_SHADER,
  BULK_5D_SKY_VERTEX_SHADER,
  COHERENCE_FILAMENTS_FRAGMENT_SHADER,
  COHERENCE_FILAMENTS_VERTEX_SHADER,
  FLUX_BRIDGE_FRAGMENT_SHADER,
  FLUX_BRIDGE_VERTEX_SHADER,
  PHASE_RIFT_FRAGMENT_SHADER,
  PHASE_RIFT_VERTEX_SHADER,
  SHOCKWAVE_RING_FRAGMENT_SHADER,
  SHOCKWAVE_RING_VERTEX_SHADER,
} from '../shaders/multiverseShaders';
import type { MultiverseAudioEvent, MultiverseEventMode } from '../types/galaxy';

interface GalaxyTemplate {
  cx: number;
  cz: number;
  radius: number;
  arms: number;
  kind: 'spiral' | 'barred' | 'elliptical';
  tiltX: number;
  tiltZ: number;
  spin: number;
  massWeight: number;
  isBridgeAnchor?: boolean;
}

interface BridgeRuntime {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  x: number;
  z: number;
  connectsUpper: boolean; // true: Brane 0 <-> +1, false: Brane -1 <-> 0
}

export interface MultiverseFrameFeedback {
  chromaticPulse: number;
  fovPulse: number;
  triggerCameraShock: boolean;
  cameraOverridePos?: THREE.Vector3;
  cameraOverrideTarget?: THREE.Vector3;
  stateChanged?: boolean;
}

export interface MultiverseTelemetrySlice {
  braneCount: number;
  starCount: number;
  label: string;
  eventMode: MultiverseEventMode;
}

const BRANE_Y_UPPER = 11.4;
const BRANE_Y_CENTER = 0.0;
const BRANE_Y_LOWER = -11.4;
const BRANE_RADIUS = 52.0;

// Asymmetrically staggered upper & lower hourglass throats so they never stack like table legs
const BRIDGE_ANCHORS: Array<{ x: number; z: number; upper: boolean; seed: number; mouthR: number }> = [
  { x: -16.5, z: -7.2, upper: true, seed: 1.1, mouthR: 3.1 },
  { x: 17.8, z: -10.4, upper: true, seed: 2.7, mouthR: 2.85 },
  { x: 9.4, z: 13.8, upper: false, seed: 4.3, mouthR: 2.95 },
  { x: -20.2, z: 12.6, upper: false, seed: 5.9, mouthR: 2.8 },
];

// 6 shared Lorentzian gravity well descriptors aligned with staggered bridges & grand galaxies
const GRAVITY_WELLS: THREE.Vector4[] = [
  new THREE.Vector4(-16.5, -7.2, 12.2, 4.4),
  new THREE.Vector4(17.8, -10.4, 11.4, 4.2),
  new THREE.Vector4(9.4, 13.8, 11.0, 4.2),
  new THREE.Vector4(-20.2, 12.6, 10.6, 4.1),
  new THREE.Vector4(0.6, -1.2, 15.2, 5.6),
  new THREE.Vector4(26.5, 9.2, 8.8, 4.0),
];

const BRIDGE_MOUTHS: THREE.Vector4[] = BRIDGE_ANCHORS.map(
  (a) => new THREE.Vector4(a.x, a.z, a.upper ? 1.0 : -1.0, a.mouthR)
);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function setNumU(mat: THREE.ShaderMaterial, key: string, value: number): void {
  const u = mat.uniforms[key];
  if (u) u.value = value;
}

function makeBridgeGeometry(radialSegs: number, heightSegs: number): THREE.BufferGeometry {
  const verts = (heightSegs + 1) * (radialSegs + 1);
  const positions = new Float32Array(verts * 3);
  const normY = new Float32Array(verts);
  const theta = new Float32Array(verts);
  const indices: number[] = [];

  let ptr = 0;
  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;
    const ny = v * 2 - 1; // [-1..+1]
    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs;
      const th = u * Math.PI * 2;
      positions[ptr * 3] = Math.cos(th);
      positions[ptr * 3 + 1] = ny;
      positions[ptr * 3 + 2] = Math.sin(th);
      normY[ptr] = ny;
      theta[ptr] = th;
      ptr++;
    }
  }

  const row = radialSegs + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aNormY', new THREE.BufferAttribute(normY, 1));
  geo.setAttribute('aTheta', new THREE.BufferAttribute(theta, 1));
  geo.setIndex(indices);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 22);
  return geo;
}

function getBraneGalaxyLayout(braneId: -1 | 0 | 1): GalaxyTemplate[] {
  // Monumental ~3.5-4x richer Hubble-scale spiral & barred galaxies spanning each 52-unit brane
  const layout: GalaxyTemplate[] = [
    // Sweeping central grand-design galaxy anchoring the heart of each reality
    {
      cx: 0.6,
      cz: -1.2,
      radius: braneId === 0 ? 23.5 : braneId === -1 ? 21.5 : 22.0,
      arms: braneId === 0 ? 4 : braneId === 1 ? 3 : 2,
      kind: braneId === -1 ? 'barred' : 'spiral',
      tiltX: braneId === 0 ? 0.03 : braneId * -0.05,
      tiltZ: braneId * 0.04,
      spin: braneId === 1 ? -0.28 : 0.24,
      massWeight: 1.85,
    },
    // Upper-bridge anchor galaxies (Brane 0 & +1 share exact mouth, Brane -1 staggered naturally)
    {
      cx: braneId >= 0 ? -16.5 : -24.5,
      cz: braneId >= 0 ? -7.2 : -15.5,
      radius: braneId >= 0 ? 15.8 : 13.5,
      arms: 3,
      kind: 'spiral',
      tiltX: 0.06,
      tiltZ: -0.05,
      spin: 0.31,
      massWeight: 1.25,
      isBridgeAnchor: braneId >= 0,
    },
    {
      cx: braneId >= 0 ? 17.8 : 26.2,
      cz: braneId >= 0 ? -10.4 : -14.8,
      radius: braneId >= 0 ? 15.2 : 12.8,
      arms: 2,
      kind: 'barred',
      tiltX: -0.04,
      tiltZ: 0.06,
      spin: -0.28,
      massWeight: 1.18,
      isBridgeAnchor: braneId >= 0,
    },
    // Lower-bridge anchor galaxies (Brane 0 & -1 share exact mouth, Brane +1 staggered naturally)
    {
      cx: braneId <= 0 ? 9.4 : 21.5,
      cz: braneId <= 0 ? 13.8 : 16.5,
      radius: braneId <= 0 ? 15.4 : 13.2,
      arms: 3,
      kind: 'spiral',
      tiltX: 0.05,
      tiltZ: 0.04,
      spin: 0.33,
      massWeight: 1.20,
      isBridgeAnchor: braneId <= 0,
    },
    {
      cx: braneId <= 0 ? -20.2 : -27.4,
      cz: braneId <= 0 ? 12.6 : 16.8,
      radius: braneId <= 0 ? 14.4 : 12.2,
      arms: 2,
      kind: 'elliptical',
      tiltX: -0.04,
      tiltZ: -0.04,
      spin: -0.22,
      massWeight: 1.05,
      isBridgeAnchor: braneId <= 0,
    },
    // Outer sweeping companion galaxy for edge-to-edge density
    {
      cx: 26.5 + braneId * 1.4,
      cz: 9.2 - braneId * 2.2,
      radius: 13.8,
      arms: 3,
      kind: 'spiral',
      tiltX: 0.07,
      tiltZ: -0.06,
      spin: 0.27,
      massWeight: 0.95,
    },
  ];
  return layout;
}

function sampleBranePalette(
  braneId: -1 | 0 | 1,
  radialNorm: number,
  isKnot: boolean,
  rng: ReturnType<typeof createSeededRng>
): [number, number, number] {
  if (braneId === 1) {
    // Upper — Antimatter / CP-Inverted: electric ice-cyan, deep indigo-violet, white-blue cores
    if (radialNorm < 0.16) return srgbToLinearColor([0.92, 0.97, 1.0]);
    if (isKnot) return srgbToLinearColor([0.45, 0.92, 1.0]);
    const t = clamp(radialNorm * 1.15 + rng.range(-0.1, 0.1), 0, 1);
    return srgbToLinearColor([
      0.34 + 0.24 * t,
      0.86 - 0.42 * t,
      1.0,
    ]);
  }
  if (braneId === -1) {
    // Lower — High-Gravity Ancient: molten amber-gold super-galaxies, crimson-orange clusters
    if (radialNorm < 0.18) return srgbToLinearColor([1.0, 0.91, 0.68]);
    if (isKnot) return srgbToLinearColor([1.0, 0.36, 0.22]);
    const t = clamp(radialNorm * 1.15 + rng.range(-0.1, 0.1), 0, 1);
    return srgbToLinearColor([
      1.0,
      0.72 - 0.44 * t,
      0.28 - 0.16 * t,
    ]);
  }
  // Center — Home Reality: deep Hubble sapphire-blue arms, warm cream-gold cores, ruby H-II knots
  if (radialNorm < 0.17) return srgbToLinearColor([1.0, 0.90, 0.72]);
  if (isKnot) return srgbToLinearColor([0.98, 0.28, 0.56]);
  const t = clamp(radialNorm * 1.18 + rng.range(-0.1, 0.1), 0, 1);
  return srgbToLinearColor([
    0.86 - 0.58 * t,
    0.82 - 0.24 * t,
    0.66 + 0.34 * t,
  ]);
}

/**
 * 5D M-Theory Parallel Branes Multiverse Scene:
 *  - 3 vast stacked universe branes (Y = +11, 0, -11, radius 42)
 *  - Single GPU Points draw call (~65,000 crisp stars desktop / ~42,000 mobile)
 *  - 3 warped Lorentzian spacetime metric grid membranes
 *  - 4 open-ended Einstein–Rosen hyperboloid gravitational flux bridges
 *  - Interactive modes: Between Branes, Collide Branes (Ekpyrotic Big Bang),
 *    Timeline Fracture (Everett 4-echo decoherence), Phase Split (chromatic rift plane).
 */
export class MultiverseScene {
  public readonly group = new THREE.Group();

  private readonly bulkSkyDome: THREE.Mesh;
  private readonly bulkSkyMat: THREE.ShaderMaterial;

  private readonly starsMesh: THREE.Points;
  private readonly starsMat: THREE.ShaderMaterial;
  private readonly totalStarCount: number;

  private readonly gridMeshes: THREE.Mesh[] = [];
  private readonly gridMats: THREE.ShaderMaterial[] = [];

  private readonly bridgeGeo: THREE.BufferGeometry;
  private readonly bridges: BridgeRuntime[] = [];

  private readonly shockwaveRing: THREE.Mesh;
  private readonly shockwaveMat: THREE.ShaderMaterial;

  private readonly phaseRiftPlane: THREE.Mesh;
  private readonly phaseRiftMat: THREE.ShaderMaterial;

  private readonly echoGeo: THREE.BufferGeometry;
  private readonly echoMeshes: THREE.Points[] = [];
  private readonly echoMats: THREE.ShaderMaterial[] = [];

  private readonly coherenceLines: THREE.LineSegments;
  private readonly coherenceMat: THREE.ShaderMaterial;

  // Dynamic simulation state
  private braneYUpper = BRANE_Y_UPPER;
  private braneYCenter = BRANE_Y_CENTER;
  private braneYLower = BRANE_Y_LOWER;

  // 1. Between Branes camera toggle
  private betweenBranes = false;

  // 2. Ekpyrotic Big Bang Collision state
  private collisionAnim: {
    elapsed: number;
    impactFired: boolean;
    contactTime: number;
  } | null = null;

  // 3. Everett Timeline Fracture state (4 cascading probability echoes)
  private fractureAnim: {
    elapsed: number;
    duration: number;
    active: boolean;
    settled: boolean;
  } | null = null;

  // 4. Phase Split chromatic dimensional rift state
  private phaseSplitAnim: {
    active: boolean;
    sweeping: boolean;
    sweepElapsed: number;
    riftX: number;
    opacity: number;
  } = {
    active: false,
    sweeping: false,
    sweepElapsed: 0,
    riftX: 0,
    opacity: 0,
  };

  private readonly sharedWells: THREE.Vector4[] = GRAVITY_WELLS.map((v) => v.clone());
  private readonly sharedMouths: THREE.Vector4[] = BRIDGE_MOUTHS.map((v) => v.clone());
  private readonly onAudioEvent: (ev: MultiverseAudioEvent) => void;

  constructor(
    isMobile: boolean,
    pixelRatio: number,
    onAudioEvent: (ev: MultiverseAudioEvent) => void
  ) {
    this.onAudioEvent = onAudioEvent;
    this.group.visible = false;

    // 1. Deep #010205 5D Hyperspace Bulk Sky Dome
    this.bulkSkyMat = new THREE.ShaderMaterial({
      vertexShader: BULK_5D_SKY_VERTEX_SHADER,
      fragmentShader: BULK_5D_SKY_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    this.bulkSkyDome = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 20), this.bulkSkyMat);
    this.bulkSkyDome.renderOrder = -20;
    this.bulkSkyDome.frustumCulled = false;
    this.group.add(this.bulkSkyDome);

    // 2. Single GPU Draw Call for All 3 Branes' Galaxies + Field Stars + Burst Stars + 5D Dust
    const perBraneBudget = isMobile ? 11_500 : 18_500;
    const burstBudget = isMobile ? 6_000 : 8_200;
    const dustBudget = isMobile ? 900 : 1_300;
    this.totalStarCount = perBraneBudget * 3 + burstBudget + dustBudget;

    const { starsGeo, echoGeo } = this.buildBraneStarBuffers(
      perBraneBudget,
      burstBudget,
      dustBudget
    );
    this.echoGeo = echoGeo;

    this.starsMat = new THREE.ShaderMaterial({
      vertexShader: BRANE_STARS_VERTEX_SHADER,
      fragmentShader: BRANE_STARS_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uBraneYPos: { value: BRANE_Y_UPPER },
        uBraneYZero: { value: BRANE_Y_CENTER },
        uBraneYNeg: { value: BRANE_Y_LOWER },
        uWells: { value: this.sharedWells },
        uCollisionRipple: { value: 0 },
        uCollisionTime: { value: 0 },
        uShockwaveRadius: { value: 0 },
        uShockwaveAlpha: { value: 0 },
        uCollisionBurst: { value: 0 },
        uCollisionBurstTime: { value: 0 },
        uRiftX: { value: 0 },
        uRiftActive: { value: 0 },
        uOpacity: { value: 1.0 },
        uBetweenBranesDim: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.starsMesh = new THREE.Points(starsGeo, this.starsMat);
    this.starsMesh.renderOrder = 4;
    this.starsMesh.frustumCulled = false;
    this.group.add(this.starsMesh);

    // 3. Three Warped Spacetime Metric Membrane Grids
    const segs = isMobile ? 84 : 128;
    const gridDefs: Array<{
      id: -1 | 0 | 1;
      y: number;
      color: [number, number, number];
      altColor: [number, number, number];
    }> = [
      {
        id: 1,
        y: BRANE_Y_UPPER,
        color: [0.24, 0.78, 1.0],
        altColor: [1.0, 0.66, 0.24],
      },
      {
        id: 0,
        y: BRANE_Y_CENTER,
        color: [0.82, 0.72, 0.44],
        altColor: [0.28, 0.92, 0.84],
      },
      {
        id: -1,
        y: BRANE_Y_LOWER,
        color: [1.0, 0.46, 0.18],
        altColor: [0.34, 0.72, 1.0],
      },
    ];

    const sharedGridGeo = new THREE.PlaneGeometry(BRANE_RADIUS * 2.08, BRANE_RADIUS * 2.08, segs, segs);
    sharedGridGeo.rotateX(-Math.PI / 2);

    for (const def of gridDefs) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: BRANE_GRID_VERTEX_SHADER,
        fragmentShader: BRANE_GRID_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uBraneId: { value: def.id },
          uBraneY: { value: def.y },
          uGridColor: { value: new THREE.Vector3(...srgbToLinearColor(def.color)) },
          uAltGridColor: { value: new THREE.Vector3(...srgbToLinearColor(def.altColor)) },
          uWells: { value: this.sharedWells },
          uMouths: { value: this.sharedMouths },
          uCollisionRipple: { value: 0 },
          uCollisionTime: { value: 0 },
          uShockwaveRadius: { value: 0 },
          uShockwaveAlpha: { value: 0 },
          uRiftX: { value: 0 },
          uRiftActive: { value: 0 },
          uOpacity: { value: 1.0 },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(sharedGridGeo, mat);
      mesh.renderOrder = 1;
      mesh.frustumCulled = false;
      this.gridMeshes.push(mesh);
      this.gridMats.push(mat);
      this.group.add(mesh);
    }

    // 4. Sculpted Parametric Hyperboloid Einstein–Rosen Gravitational Flux Bridges
    this.bridgeGeo = makeBridgeGeometry(isMobile ? 28 : 40, isMobile ? 20 : 28);
    for (const anchor of BRIDGE_ANCHORS) {
      const bottomCol = anchor.upper
        ? srgbToLinearColor([1.0, 0.78, 0.34])
        : srgbToLinearColor([1.0, 0.42, 0.18]);
      const topCol = anchor.upper
        ? srgbToLinearColor([0.36, 0.88, 1.0])
        : srgbToLinearColor([1.0, 0.82, 0.42]);

      const mat = new THREE.ShaderMaterial({
        vertexShader: FLUX_BRIDGE_VERTEX_SHADER,
        fragmentShader: FLUX_BRIDGE_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uBottomY: { value: anchor.upper ? BRANE_Y_CENTER - 0.85 : BRANE_Y_LOWER - 0.85 },
          uTopY: { value: anchor.upper ? BRANE_Y_UPPER - 0.35 : BRANE_Y_CENTER - 0.65 },
          uMinRadius: { value: anchor.upper ? 1.05 : 0.98 },
          uFlareK: { value: 1.86 },
          uColorBottom: { value: new THREE.Vector3(...bottomCol) },
          uColorTop: { value: new THREE.Vector3(...topCol) },
          uOpacity: { value: 1.0 },
          uFlowDir: { value: anchor.upper ? 1.0 : -1.0 },
          uSeed: { value: anchor.seed },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });

      const mesh = new THREE.Mesh(this.bridgeGeo, mat);
      mesh.position.set(anchor.x, 0, anchor.z);
      mesh.renderOrder = 3;
      mesh.frustumCulled = false;
      this.bridges.push({
        mesh,
        mat,
        x: anchor.x,
        z: anchor.z,
        connectsUpper: anchor.upper,
      });
      this.group.add(mesh);
    }

    // 5. Blazing Horizontal Ekpyrotic Big Bang Shockwave Ring
    const swGeo = new THREE.PlaneGeometry(118, 118, 1, 1);
    swGeo.rotateX(-Math.PI / 2);
    this.shockwaveMat = new THREE.ShaderMaterial({
      vertexShader: SHOCKWAVE_RING_VERTEX_SHADER,
      fragmentShader: SHOCKWAVE_RING_FRAGMENT_SHADER,
      uniforms: {
        uRadius: { value: 0 },
        uAlpha: { value: 0 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.shockwaveRing = new THREE.Mesh(swGeo, this.shockwaveMat);
    this.shockwaveRing.position.y = 0.05;
    this.shockwaveRing.renderOrder = 6;
    this.shockwaveRing.visible = false;
    this.group.add(this.shockwaveRing);

    // 6. Razor-Sharp Vertical Chromatic Phase Split Dimensional Rift Plane
    const riftGeo = new THREE.PlaneGeometry(108, 36, 1, 1);
    riftGeo.rotateY(Math.PI / 2); // spans Z and Y at fixed X
    this.phaseRiftMat = new THREE.ShaderMaterial({
      vertexShader: PHASE_RIFT_VERTEX_SHADER,
      fragmentShader: PHASE_RIFT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.phaseRiftPlane = new THREE.Mesh(riftGeo, this.phaseRiftMat);
    this.phaseRiftPlane.renderOrder = 7;
    this.phaseRiftPlane.visible = false;
    this.group.add(this.phaseRiftPlane);

    // 7. Everett Timeline Fracture: 4 Shared-Geometry Quantum Probability Echo Layers
    const echoSpecs: Array<{
      targetY: number;
      phase: number;
      tint: [number, number, number];
    }> = [
      { targetY: 2.2, phase: 0.45, tint: [1.0, 0.78, 0.34] },   // warm gold
      { targetY: -2.2, phase: -0.45, tint: [1.0, 0.32, 0.62] }, // rose-magenta
      { targetY: 4.4, phase: 0.92, tint: [0.34, 0.88, 1.0] },   // ice-cyan
      { targetY: -4.4, phase: -0.92, tint: [0.32, 0.56, 1.0] }, // deep sapphire
    ];
    for (const spec of echoSpecs) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: BRANE_FRACTURE_ECHO_VERTEX_SHADER,
        fragmentShader: BRANE_FRACTURE_ECHO_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: pixelRatio },
          uEchoOffsetY: { value: 0 },
          uEchoPhaseShift: { value: spec.phase },
          uEchoTint: { value: new THREE.Vector3(...srgbToLinearColor(spec.tint)) },
          uEchoOpacity: { value: 0 },
          uWells: { value: this.sharedWells },
          uMouths: { value: this.sharedMouths },
          uCollisionRipple: { value: 0 },
          uCollisionTime: { value: 0 },
          uShockwaveRadius: { value: 0 },
          uShockwaveAlpha: { value: 0 },
          uRiftX: { value: 0 },
          uRiftActive: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Points(this.echoGeo, mat);
      mesh.renderOrder = 5;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.userData.targetY = spec.targetY;
      this.echoMeshes.push(mesh);
      this.echoMats.push(mat);
      this.group.add(mesh);
    }

    // 8. Vertical Golden Quantum Coherence Filaments for Timeline Fracture
    const cohCount = 44;
    const cohPos = new Float32Array(cohCount * 2 * 3);
    const cohProg = new Float32Array(cohCount * 2);
    const cohSeed = new Float32Array(cohCount * 2);
    const cRng = createSeededRng(73109);
    const homeGalaxies = getBraneGalaxyLayout(0);
    for (let i = 0; i < cohCount; i++) {
      const gal = homeGalaxies[i % homeGalaxies.length]!;
      const r = cRng.range(0.15, gal.radius * 0.72);
      const th = cRng.range(0, Math.PI * 2);
      const x = gal.cx + Math.cos(th) * r;
      const z = gal.cz + Math.sin(th) * r;

      cohPos[i * 6] = x;
      cohPos[i * 6 + 1] = -4.5;
      cohPos[i * 6 + 2] = z;
      cohPos[i * 6 + 3] = x;
      cohPos[i * 6 + 4] = 4.5;
      cohPos[i * 6 + 5] = z;

      cohProg[i * 2] = 0;
      cohProg[i * 2 + 1] = 1;
      const s = cRng.next();
      cohSeed[i * 2] = s;
      cohSeed[i * 2 + 1] = s;
    }
    const cohGeo = new THREE.BufferGeometry();
    cohGeo.setAttribute('position', new THREE.BufferAttribute(cohPos, 3));
    cohGeo.setAttribute('aProgress', new THREE.BufferAttribute(cohProg, 1));
    cohGeo.setAttribute('aSeed', new THREE.BufferAttribute(cohSeed, 1));
    this.coherenceMat = new THREE.ShaderMaterial({
      vertexShader: COHERENCE_FILAMENTS_VERTEX_SHADER,
      fragmentShader: COHERENCE_FILAMENTS_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.coherenceLines = new THREE.LineSegments(cohGeo, this.coherenceMat);
    this.coherenceLines.renderOrder = 6;
    this.coherenceLines.visible = false;
    this.group.add(this.coherenceLines);
  }

  private buildBraneStarBuffers(
    perBraneCount: number,
    burstCount: number,
    dustCount: number
  ): { starsGeo: THREE.BufferGeometry; echoGeo: THREE.BufferGeometry } {
    const total = perBraneCount * 3 + burstCount + dustCount;
    const dummyPos = new Float32Array(total * 3);
    const galaxyCenter = new Float32Array(total * 3);
    const localOffset = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const braneIdArr = new Float32Array(total);
    const spinRate = new Float32Array(total);
    const starKind = new Float32Array(total);

    const rng = createSeededRng(20261224);
    let cursor = 0;

    // Also snapshot Brane 0 stars into a compact BufferGeometry for Timeline Fracture echoes
    const echoCenter = new Float32Array(perBraneCount * 3);
    const echoOffset = new Float32Array(perBraneCount * 3);
    const echoColor = new Float32Array(perBraneCount * 3);
    const echoSize = new Float32Array(perBraneCount);
    const echoSpin = new Float32Array(perBraneCount);
    const echoKind = new Float32Array(perBraneCount);
    let echoCursor = 0;

    const branes: Array<-1 | 0 | 1> = [1, 0, -1];
    for (const bId of branes) {
      const galaxies = getBraneGalaxyLayout(bId);
      const totalMass = galaxies.reduce((s, g) => s + g.massWeight, 0);
      const galaxyStarBudget = Math.floor(perBraneCount * 0.80);
      const fieldStarBudget = perBraneCount - galaxyStarBudget;

    // 1. Rich miniature spiral / barred / elliptical galaxies
      let assigned = 0;
      for (let gIdx = 0; gIdx < galaxies.length; gIdx++) {
        const g = galaxies[gIdx]!;
        const count =
          gIdx === galaxies.length - 1
            ? galaxyStarBudget - assigned
            : Math.round((galaxyStarBudget * g.massWeight) / totalMass);
        assigned += count;

        const ctX = Math.cos(g.tiltX);
        const stX = Math.sin(g.tiltX);
        const ctZ = Math.cos(g.tiltZ);
        const stZ = Math.sin(g.tiltZ);

        // Pre-seed distinct H-II star-forming knot clusters along spiral arms
        const knotCount = g.kind === 'elliptical' ? 0 : g.arms * 4;
        const knotX = new Float32Array(knotCount);
        const knotZ = new Float32Array(knotCount);
        for (let k = 0; k < knotCount; k++) {
          const ka = k % g.arms;
          const kf = rng.range(0.24, 0.86);
          const kr = (0.09 + 0.91 * kf) * g.radius;
          const kAng = (ka / g.arms) * Math.PI * 2 + kf * (g.kind === 'barred' ? 3.25 : 4.55) + rng.range(-0.14, 0.14);
          knotX[k] = Math.cos(kAng) * kr;
          knotZ[k] = Math.sin(kAng) * kr;
        }

        for (let i = 0; i < count; i++) {
          const isBulge = i < count * 0.24;
          const isClusteredKnot = !isBulge && knotCount > 0 && rng.next() < 0.095;
          let lx = 0;
          let ly = 0;
          let lz = 0;
          let radNorm = 0;
          let isKnot = false;

          if (isBulge) {
            const br = g.radius * 0.20 * Math.pow(rng.next(), 1.6);
            const th = rng.range(0, Math.PI * 2);
            const phi = Math.acos(rng.range(-1, 1));
            lx = br * Math.sin(phi) * Math.cos(th);
            ly = br * Math.cos(phi) * 0.36;
            lz = br * Math.sin(phi) * Math.sin(th);
            radNorm = br / g.radius;
          } else if (isClusteredKnot) {
            const kIdx = Math.floor(rng.next() * knotCount);
            const krScatter = g.radius * rng.range(0.008, 0.036);
            const kTh = rng.range(0, Math.PI * 2);
            lx = knotX[kIdx]! + Math.cos(kTh) * krScatter;
            lz = knotZ[kIdx]! + Math.sin(kTh) * krScatter;
            ly = rng.range(-0.18, 0.18);
            radNorm = Math.hypot(lx, lz) / g.radius;
            isKnot = true;
          } else if (g.kind === 'elliptical') {
            const r = g.radius * Math.pow(rng.next(), 1.32);
            const th = rng.range(0, Math.PI * 2);
            lx = r * Math.cos(th);
            lz = r * Math.sin(th) * 0.68;
            ly = rng.range(-1, 1) * (0.72 * (1 - (r / g.radius) * 0.72));
            radNorm = r / g.radius;
          } else {
            const armIdx = i % g.arms;
            const rFrac = Math.pow(rng.next(), 0.74);
            const r = (0.08 + 0.92 * rFrac) * g.radius;
            const baseArm = (armIdx / g.arms) * Math.PI * 2;
            const twist = rFrac * (g.kind === 'barred' ? 3.25 : 4.55);
            const spread = (rng.range(-1, 1) + rng.range(-1, 1)) * 0.21 * (0.30 + rFrac * 0.92);
            const angle = baseArm + twist + spread;

            lx = Math.cos(angle) * r;
            lz = Math.sin(angle) * r;
            ly = (rng.range(-1, 1) + rng.range(-1, 1)) * 0.18 * (1 - rFrac * 0.42);
            radNorm = rFrac;
            isKnot = rFrac > 0.26 && rFrac < 0.88 && rng.next() < 0.045;
          }

          // Apply subtle micro-disk tilt
          const y1 = ly * ctX - lz * stX;
          const z1 = ly * stX + lz * ctX;
          const x2 = lx * ctZ - y1 * stZ;
          const y2 = lx * stZ + y1 * ctZ;

          const col = sampleBranePalette(bId, radNorm, isKnot, rng);
          const bright = isBulge
            ? rng.range(1.15, 1.85)
            : isKnot
              ? rng.range(1.25, 1.95)
              : rng.range(0.58, 1.32);
          const sz = isBulge
            ? rng.range(1.25, 2.45)
            : isKnot
              ? rng.range(1.55, 2.65)
              : rng.range(0.85, 1.95);

          galaxyCenter[cursor * 3] = g.cx;
          galaxyCenter[cursor * 3 + 1] = 0;
          galaxyCenter[cursor * 3 + 2] = g.cz;
          localOffset[cursor * 3] = x2;
          localOffset[cursor * 3 + 1] = y2;
          localOffset[cursor * 3 + 2] = z1;
          colors[cursor * 3] = col[0] * bright;
          colors[cursor * 3 + 1] = col[1] * bright;
          colors[cursor * 3 + 2] = col[2] * bright;
          sizes[cursor] = sz;
          braneIdArr[cursor] = bId;
          spinRate[cursor] = g.spin;
          starKind[cursor] = 0;

          if (bId === 0 && echoCursor < perBraneCount) {
            echoCenter[echoCursor * 3] = g.cx;
            echoCenter[echoCursor * 3 + 1] = 0;
            echoCenter[echoCursor * 3 + 2] = g.cz;
            echoOffset[echoCursor * 3] = x2;
            echoOffset[echoCursor * 3 + 1] = y2;
            echoOffset[echoCursor * 3 + 2] = z1;
            echoColor[echoCursor * 3] = col[0] * bright;
            echoColor[echoCursor * 3 + 1] = col[1] * bright;
            echoColor[echoCursor * 3 + 2] = col[2] * bright;
            echoSize[echoCursor] = sz;
            echoSpin[echoCursor] = g.spin;
            echoKind[echoCursor] = 0;
            echoCursor++;
          }
          cursor++;
        }
      }

      // 2. Scattered field stars & delicate intergalactic filament bridges
      for (let i = 0; i < fieldStarBudget; i++) {
        let fx = 0;
        let fy = 0;
        let fz = 0;
        if (i < fieldStarBudget * 0.62) {
          // Luminous cosmic-web star filaments linking neighboring galaxies across the brane
          const ga = galaxies[i % galaxies.length]!;
          const gb = galaxies[(i + 1 + (i % 3)) % galaxies.length]!;
          const t = rng.next();
          const scatter = 1.1 + Math.sin(t * Math.PI) * 2.1;
          fx = ga.cx + (gb.cx - ga.cx) * t + rng.range(-scatter, scatter);
          fz = ga.cz + (gb.cz - ga.cz) * t + rng.range(-scatter, scatter);
          fy = rng.range(-0.35, 0.35);
        } else {
          // Uniform disc scatter across wider radius 51
          const r = BRANE_RADIUS * 0.96 * Math.sqrt(rng.next());
          const th = rng.range(0, Math.PI * 2);
          fx = Math.cos(th) * r;
          fz = Math.sin(th) * r;
          fy = rng.range(-0.65, 0.65);
        }

        const col = sampleBranePalette(bId, rng.range(0.35, 0.98), false, rng);
        const bright = rng.range(0.38, 0.95);
        const sz = rng.range(0.85, 1.75);

        galaxyCenter[cursor * 3] = fx;
        galaxyCenter[cursor * 3 + 1] = 0;
        galaxyCenter[cursor * 3 + 2] = fz;
        localOffset[cursor * 3] = 0;
        localOffset[cursor * 3 + 1] = fy;
        localOffset[cursor * 3 + 2] = 0;
        colors[cursor * 3] = col[0] * bright;
        colors[cursor * 3 + 1] = col[1] * bright;
        colors[cursor * 3 + 2] = col[2] * bright;
        sizes[cursor] = sz;
        braneIdArr[cursor] = bId;
        spinRate[cursor] = rng.range(-0.18, 0.18);
        starKind[cursor] = 1;

        if (bId === 0 && echoCursor < perBraneCount) {
          echoCenter[echoCursor * 3] = fx;
          echoCenter[echoCursor * 3 + 1] = 0;
          echoCenter[echoCursor * 3 + 2] = fz;
          echoOffset[echoCursor * 3] = 0;
          echoOffset[echoCursor * 3 + 1] = fy;
          echoOffset[echoCursor * 3 + 2] = 0;
          echoColor[echoCursor * 3] = col[0] * bright;
          echoColor[echoCursor * 3 + 1] = col[1] * bright;
          echoColor[echoCursor * 3 + 2] = col[2] * bright;
          echoSize[echoCursor] = sz;
          echoSpin[echoCursor] = spinRate[cursor]!;
          echoKind[echoCursor] = 1;
          echoCursor++;
        }
        cursor++;
      }
    }

    // 3. Latent Ekpyrotic Big Bang newborn HDR star burst (kind = 2)
    for (let i = 0; i < burstCount; i++) {
      const ang = rng.range(0, Math.PI * 2);
      const vSpread = rng.range(-1.9, 1.9);
      const isCyan = rng.next() < 0.42;
      const col = isCyan
        ? srgbToLinearColor([0.48, 0.94, 1.0])
        : srgbToLinearColor([1.0, 0.86, 0.56]);
      const bright = rng.range(1.2, 2.3);

      galaxyCenter[cursor * 3] = 0;
      galaxyCenter[cursor * 3 + 1] = 0;
      galaxyCenter[cursor * 3 + 2] = 0;
      localOffset[cursor * 3] = Math.cos(ang);
      localOffset[cursor * 3 + 1] = vSpread;
      localOffset[cursor * 3 + 2] = Math.sin(ang);
      colors[cursor * 3] = col[0] * bright;
      colors[cursor * 3 + 1] = col[1] * bright;
      colors[cursor * 3 + 2] = col[2] * bright;
      sizes[cursor] = rng.range(1.2, 2.8);
      braneIdArr[cursor] = 0;
      spinRate[cursor] = rng.range(0.15, 1.15);
      starKind[cursor] = 2;
      cursor++;
    }

    // 4. Sparse 5D bulk quantum-vacuum dust motes drifting between branes (kind = 3)
    for (let i = 0; i < dustCount; i++) {
      const r = rng.range(4, 42);
      const th = rng.range(0, Math.PI * 2);
      const y = rng.range(-14.5, 14.5);
      const warm = rng.next() < 0.45;
      const col = warm
        ? srgbToLinearColor([1.0, 0.78, 0.44])
        : srgbToLinearColor([0.48, 0.82, 1.0]);
      galaxyCenter[cursor * 3] = Math.cos(th) * r;
      galaxyCenter[cursor * 3 + 1] = y;
      galaxyCenter[cursor * 3 + 2] = Math.sin(th) * r;
      localOffset[cursor * 3] = 0;
      localOffset[cursor * 3 + 1] = 0;
      localOffset[cursor * 3 + 2] = 0;
      colors[cursor * 3] = col[0] * 0.75;
      colors[cursor * 3 + 1] = col[1] * 0.75;
      colors[cursor * 3 + 2] = col[2] * 0.75;
      sizes[cursor] = rng.range(0.9, 1.85);
      braneIdArr[cursor] = 0;
      spinRate[cursor] = rng.next();
      starKind[cursor] = 3;
      cursor++;
    }

    const starsGeo = new THREE.BufferGeometry();
    starsGeo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    starsGeo.setAttribute('aGalaxyCenter', new THREE.BufferAttribute(galaxyCenter, 3));
    starsGeo.setAttribute('aLocalOffset', new THREE.BufferAttribute(localOffset, 3));
    starsGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    starsGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    starsGeo.setAttribute('aBraneId', new THREE.BufferAttribute(braneIdArr, 1));
    starsGeo.setAttribute('aSpinRate', new THREE.BufferAttribute(spinRate, 1));
    starsGeo.setAttribute('aStarKind', new THREE.BufferAttribute(starKind, 1));
    starsGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 120);

    const echoGeo = new THREE.BufferGeometry();
    echoGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(perBraneCount * 3), 3));
    echoGeo.setAttribute('aGalaxyCenter', new THREE.BufferAttribute(echoCenter, 3));
    echoGeo.setAttribute('aLocalOffset', new THREE.BufferAttribute(echoOffset, 3));
    echoGeo.setAttribute('aColor', new THREE.BufferAttribute(echoColor, 3));
    echoGeo.setAttribute('aSize', new THREE.BufferAttribute(echoSize, 1));
    echoGeo.setAttribute('aSpinRate', new THREE.BufferAttribute(echoSpin, 1));
    echoGeo.setAttribute('aStarKind', new THREE.BufferAttribute(echoKind, 1));
    echoGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 100);

    return { starsGeo, echoGeo };
  }

  public setPixelRatio(pixelRatio: number): void {
    setNumU(this.starsMat, 'uPixelRatio', pixelRatio);
    for (const m of this.echoMats) {
      setNumU(m, 'uPixelRatio', pixelRatio);
    }
  }

  public isBetweenBranes(): boolean {
    return this.betweenBranes;
  }

  public isPhaseSplitActive(): boolean {
    return this.phaseSplitAnim.active;
  }

  public getStarCount(): number {
    return this.totalStarCount;
  }

  public getTelemetrySlice(): MultiverseTelemetrySlice {
    let eventMode: MultiverseEventMode = 'idle';
    let label = '5D Bulk';
    if (this.collisionAnim) {
      eventMode = 'colliding';
      label = this.collisionAnim.impactFired ? 'Ekpyrotic Impact' : 'Branes Converging';
    } else if (this.fractureAnim?.active) {
      eventMode = 'fracturing';
      label = 'Decoherence';
    } else if (this.phaseSplitAnim.active) {
      eventMode = 'phase-split';
      label = 'Phase Split';
    } else if (this.betweenBranes) {
      eventMode = 'between-branes';
      label = 'Between Branes';
    } else if (this.fractureAnim?.settled) {
      label = '5 Parallel Timelines';
    }

    return {
      braneCount: 3,
      starCount: this.totalStarCount,
      label,
      eventMode,
    };
  }

  public toggleBetweenBranes(): boolean {
    this.betweenBranes = !this.betweenBranes;
    this.onAudioEvent({ type: 'between-branes', entering: this.betweenBranes });
    return this.betweenBranes;
  }

  public triggerCollision(): void {
    this.fractureAnim = null;
    this.hideFractureMeshes();
    this.collisionAnim = {
      elapsed: 0,
      impactFired: false,
      contactTime: -1,
    };
    this.shockwaveRing.visible = false;
    this.onAudioEvent({ type: 'collision-approach' });
  }

  public triggerTimelineFracture(): void {
    this.collisionAnim = null;
    this.braneYUpper = BRANE_Y_UPPER;
    this.braneYCenter = BRANE_Y_CENTER;
    this.braneYLower = BRANE_Y_LOWER;
    this.shockwaveRing.visible = false;
    this.fractureAnim = {
      elapsed: 0,
      duration: 4.0,
      active: true,
      settled: false,
    };
    for (const mesh of this.echoMeshes) mesh.visible = true;
    this.coherenceLines.visible = true;
    this.onAudioEvent({ type: 'timeline-fracture' });
  }

  public togglePhaseSplit(): boolean {
    if (this.phaseSplitAnim.active) {
      this.phaseSplitAnim = {
        active: false,
        sweeping: false,
        sweepElapsed: 0,
        riftX: 0,
        opacity: 0,
      };
      this.phaseRiftPlane.visible = false;
      return false;
    }
    this.phaseSplitAnim = {
      active: true,
      sweeping: true,
      sweepElapsed: 0,
      riftX: -40.0,
      opacity: 1.0,
    };
    this.phaseRiftPlane.visible = true;
    this.onAudioEvent({ type: 'phase-split' });
    return true;
  }

  public reset(): void {
    this.betweenBranes = false;
    this.collisionAnim = null;
    this.fractureAnim = null;
    this.phaseSplitAnim = {
      active: false,
      sweeping: false,
      sweepElapsed: 0,
      riftX: 0,
      opacity: 0,
    };

    this.braneYUpper = BRANE_Y_UPPER;
    this.braneYCenter = BRANE_Y_CENTER;
    this.braneYLower = BRANE_Y_LOWER;
    this.shockwaveRing.visible = false;
    this.phaseRiftPlane.visible = false;
    this.hideFractureMeshes();
    this.syncSharedEventUniforms(0, 0, 0, 0, 0, 0, 0, 0);
  }

  private hideFractureMeshes(): void {
    for (let i = 0; i < this.echoMeshes.length; i++) {
      this.echoMeshes[i]!.visible = false;
      setNumU(this.echoMats[i]!, 'uEchoOpacity', 0);
      setNumU(this.echoMats[i]!, 'uEchoOffsetY', 0);
    }
    this.coherenceLines.visible = false;
    setNumU(this.coherenceMat, 'uOpacity', 0);
  }

  private syncSharedEventUniforms(
    collisionRipple: number,
    collisionTime: number,
    shockRadius: number,
    shockAlpha: number,
    burstAlpha: number,
    burstTime: number,
    riftX: number,
    riftActive: number
  ): void {
    const mats = [this.starsMat, ...this.gridMats, ...this.echoMats];
    for (const m of mats) {
      setNumU(m, 'uCollisionRipple', collisionRipple);
      setNumU(m, 'uCollisionTime', collisionTime);
      setNumU(m, 'uShockwaveRadius', shockRadius);
      setNumU(m, 'uShockwaveAlpha', shockAlpha);
      setNumU(m, 'uRiftX', riftX);
      setNumU(m, 'uRiftActive', riftActive);
    }
    setNumU(this.starsMat, 'uCollisionBurst', burstAlpha);
    setNumU(this.starsMat, 'uCollisionBurstTime', burstTime);
  }

  public update(dt: number, visualTime: number): MultiverseFrameFeedback {
    const feedback: MultiverseFrameFeedback = {
      chromaticPulse: 0,
      fovPulse: 0,
      triggerCameraShock: false,
    };

    setNumU(this.bulkSkyMat, 'uTime', visualTime);
    setNumU(this.starsMat, 'uTime', visualTime);
    setNumU(this.starsMat, 'uBetweenBranesDim', this.betweenBranes ? 1.0 : 0.0);
    setNumU(this.shockwaveMat, 'uTime', visualTime);
    setNumU(this.phaseRiftMat, 'uTime', visualTime);
    setNumU(this.coherenceMat, 'uTime', visualTime);

    // Subtle organic 5D brane breathing
    let yUpper = BRANE_Y_UPPER + Math.sin(visualTime * 0.28) * 0.28;
    let yCenter = BRANE_Y_CENTER;
    let yLower = BRANE_Y_LOWER - Math.sin(visualTime * 0.24 + 1.1) * 0.28;

    let collisionRipple = 0;
    let collisionTime = 0;
    let shockRadius = 0;
    let shockAlpha = 0;
    let burstAlpha = 0;
    let burstTime = 0;

    // --- Event 2: Ekpyrotic Big Bang Collision ---
    if (this.collisionAnim) {
      const anim = this.collisionAnim;
      anim.elapsed += dt;
      collisionTime = anim.elapsed;

      if (anim.elapsed < 3.5) {
        // Draw Brane +1 & Brane 0 toward y = 0 with rising gravitational-wave ripples
        const u = smoothstep(0, 3.5, anim.elapsed);
        const accel = u * u * (2.2 - 1.2 * u);
        yUpper = BRANE_Y_UPPER * (1 - accel) + 0.35 * accel;
        yCenter = -0.35 * accel;
        yLower = BRANE_Y_LOWER - 1.8 * u;
        collisionRipple = Math.pow(u, 1.35) * 0.95;
      } else {
        if (!anim.impactFired) {
          anim.impactFired = true;
          anim.contactTime = 0;
          feedback.triggerCameraShock = true;
          this.onAudioEvent({ type: 'collision-impact' });
          this.shockwaveRing.visible = true;
          feedback.stateChanged = true;
        }
        anim.contactTime += dt;
        const ct = anim.contactTime;
        burstTime = ct;

        // Blazing shockwave ring & newborn star burst
        shockRadius = 1.2 + ct * 24.5;
        shockAlpha = Math.exp(-ct * 0.85) * smoothstep(0, 0.08, ct);
        burstAlpha = Math.exp(-ct * 0.44) * smoothstep(0, 0.06, ct);
        collisionRipple = Math.exp(-ct * 0.62) * 0.85;

        if (ct < 0.85) {
          feedback.chromaticPulse = Math.max(feedback.chromaticPulse, Math.exp(-ct / 0.22) * 1.05);
        }

        // Slow elastic rebound across the 5D bulk
        const reboundU = smoothstep(0.18, 4.2, ct);
        const easeBack = 1 - Math.pow(1 - reboundU, 2.4);
        yUpper = 0.35 + (BRANE_Y_UPPER - 0.35) * easeBack;
        yCenter = -0.35 * (1 - easeBack);
        yLower = BRANE_Y_LOWER - 1.8 * (1 - easeBack);

        setNumU(this.shockwaveMat, 'uRadius', shockRadius);
        setNumU(this.shockwaveMat, 'uAlpha', shockAlpha);

        if (ct >= 4.4) {
          this.collisionAnim = null;
          this.shockwaveRing.visible = false;
          feedback.stateChanged = true;
        }
      }
    }

    this.braneYUpper = yUpper;
    this.braneYCenter = yCenter;
    this.braneYLower = yLower;

    // Update brane heights on star shader & metric grid sheets
    setNumU(this.starsMat, 'uBraneYPos', this.braneYUpper);
    setNumU(this.starsMat, 'uBraneYZero', this.braneYCenter);
    setNumU(this.starsMat, 'uBraneYNeg', this.braneYLower);

    if (this.gridMats[0]) setNumU(this.gridMats[0], 'uBraneY', this.braneYUpper);
    if (this.gridMats[1]) setNumU(this.gridMats[1], 'uBraneY', this.braneYCenter);
    if (this.gridMats[2]) setNumU(this.gridMats[2], 'uBraneY', this.braneYLower);
    for (const gm of this.gridMats) setNumU(gm, 'uTime', visualTime);

    // Stretch/compress vertical Einstein–Rosen bridges cleanly between moving branes
    for (const b of this.bridges) {
      setNumU(b.mat, 'uTime', visualTime);
      if (b.connectsUpper) {
        setNumU(b.mat, 'uBottomY', this.braneYCenter - 0.75);
        setNumU(b.mat, 'uTopY', this.braneYUpper - 0.4);
        const gap = Math.max(0.1, this.braneYUpper - this.braneYCenter);
        setNumU(b.mat, 'uOpacity', smoothstep(0.9, 4.2, gap));
      } else {
        setNumU(b.mat, 'uBottomY', this.braneYLower - 0.75);
        setNumU(b.mat, 'uTopY', this.braneYCenter - 0.6);
      }
    }

    // --- Event 3: Everett Timeline Fracture (4 cascading quantum probability echoes) ---
    if (this.fractureAnim) {
      const fa = this.fractureAnim;
      if (fa.active) {
        fa.elapsed += dt;
        const t = clamp(fa.elapsed / fa.duration, 0, 1);
        const fanEase = 1 - Math.pow(1 - t, 3.0);
        const echoOpacity = smoothstep(0.0, 0.22, t) * (0.76 - 0.16 * smoothstep(0.75, 1.0, t));
        const cohOpacity = smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.58, 1.0, t));

        for (let i = 0; i < this.echoMeshes.length; i++) {
          const mesh = this.echoMeshes[i]!;
          const mat = this.echoMats[i]!;
          const targetY = mesh.userData.targetY as number;
          setNumU(mat, 'uTime', visualTime);
          setNumU(mat, 'uEchoOffsetY', targetY * fanEase + this.braneYCenter);
          setNumU(mat, 'uEchoOpacity', echoOpacity);
        }
        setNumU(this.coherenceMat, 'uOpacity', cohOpacity);

        if (t >= 1.0) {
          fa.active = false;
          fa.settled = true;
          this.coherenceLines.visible = false;
          feedback.stateChanged = true;
        }
      } else {
        for (let i = 0; i < this.echoMeshes.length; i++) {
          const mesh = this.echoMeshes[i]!;
          const mat = this.echoMats[i]!;
          const targetY = mesh.userData.targetY as number;
          setNumU(mat, 'uTime', visualTime);
          setNumU(mat, 'uEchoOffsetY', targetY + this.braneYCenter + Math.sin(visualTime * 0.4 + i) * 0.12);
          setNumU(mat, 'uEchoOpacity', 0.58);
        }
      }
    }

    // --- Event 4: Phase Split Chromatic Dimensional Rift Sweep ---
    let riftX = 0;
    let riftActive = 0;
    if (this.phaseSplitAnim.active) {
      const ps = this.phaseSplitAnim;
      if (ps.sweeping) {
        ps.sweepElapsed += dt;
        const u = clamp(ps.sweepElapsed / 2.6, 0, 1);
        // Sweep dramatically across -40 -> +40, then glide back cleanly to x = 0 center split
        if (u < 0.65) {
          const s = smoothstep(0, 0.65, u);
          ps.riftX = -40.0 + 80.0 * s;
        } else {
          const s = smoothstep(0.65, 1.0, u);
          ps.riftX = 40.0 * (1 - s);
        }
        if (u >= 1.0) {
          ps.sweeping = false;
          ps.riftX = 0.0;
        }
      }
      riftX = ps.riftX;
      riftActive = ps.opacity;
      this.phaseRiftPlane.position.x = riftX;
      setNumU(this.phaseRiftMat, 'uOpacity', riftActive);
    }

    this.syncSharedEventUniforms(
      collisionRipple,
      collisionTime,
      shockRadius,
      shockAlpha,
      burstAlpha,
      burstTime,
      riftX,
      riftActive
    );

    return feedback;
  }

  public dispose(): void {
    this.bulkSkyDome.geometry.dispose();
    this.bulkSkyMat.dispose();
    this.starsMesh.geometry.dispose();
    this.starsMat.dispose();
    if (this.gridMeshes[0]) {
      this.gridMeshes[0].geometry.dispose();
    }
    for (const m of this.gridMats) m.dispose();
    this.bridgeGeo.dispose();
    for (const b of this.bridges) b.mat.dispose();
    this.shockwaveRing.geometry.dispose();
    this.shockwaveMat.dispose();
    this.phaseRiftPlane.geometry.dispose();
    this.phaseRiftMat.dispose();
    this.echoGeo.dispose();
    for (const m of this.echoMats) m.dispose();
    this.coherenceLines.geometry.dispose();
    this.coherenceMat.dispose();
  }
}
