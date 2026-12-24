import * as THREE from 'three';
import { clamp, createSeededRng, srgbToLinearColor } from '../physics/astrophysics';
import {
  BULK_SKY_FRAGMENT_SHADER,
  BULK_SKY_VERTEX_SHADER,
  DISTANT_BUBBLES_FRAGMENT_SHADER,
  DISTANT_BUBBLES_VERTEX_SHADER,
  ENTANGLEMENT_FILAMENT_FRAGMENT_SHADER,
  ENTANGLEMENT_FILAMENT_VERTEX_SHADER,
  INTERIOR_PARTICLES_FRAGMENT_SHADER,
  INTERIOR_PARTICLES_VERTEX_SHADER,
  INTERIOR_UNIVERSE_FRAGMENT_SHADER,
  INTERIOR_UNIVERSE_VERTEX_SHADER,
  POCKET_UNIVERSE_FRAGMENT_SHADER,
  POCKET_UNIVERSE_VERTEX_SHADER,
} from '../shaders/multiverseShaders';
import type {
  MultiverseAudioEvent,
  MultiverseEventMode,
  MultiverseHoverInfo,
} from '../types/galaxy';

interface HeroUniverseSpec {
  id: string;
  symbol: string;
  name: string;
  constantsLabel: string;
  shortConstants: string;
  universeType: number; // 0..6
  seed: number;
  basePos: [number, number, number];
  radius: number;
  rimTint: [number, number, number];
  pitchFactor: number;
  expansionRate: number;
}

interface HeroBubbleRuntime {
  spec: HeroUniverseSpec;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  currentPos: THREE.Vector3;
  basePos: THREE.Vector3;
  radius: number;
  hoverAmount: number;
  bruiseDir: THREE.Vector3;
  bruiseStrength: number;
  branchShift: number;
  bobPhase: number;
  isSplitBranch?: boolean;
}

export interface MultiverseFrameFeedback {
  chromaticPulse: number;
  fovPulse: number;
  triggerCameraShock: boolean;
  cameraOverridePos?: THREE.Vector3;
  cameraOverrideTarget?: THREE.Vector3;
  insideUniverseChanged?: boolean;
}

export interface MultiverseTelemetrySlice {
  bubbleCount: number;
  insideId: string | null;
  insideName: string | null;
  constantsLabel: string;
  eventMode: MultiverseEventMode;
}

const HERO_UNIVERSE_SPECS: HeroUniverseSpec[] = [
  {
    id: 'alpha',
    symbol: 'α',
    name: 'Home Cosmos',
    constantsLabel: 'G 1.0× · Λ 1.0× · α 1/137',
    shortConstants: 'G 1.0× · Λ 1.0×',
    universeType: 0,
    seed: 1.37,
    basePos: [-1.4, 0.4, 1.2],
    radius: 4.1,
    rimTint: [0.48, 0.78, 1.0],
    pitchFactor: 1.0,
    expansionRate: 1.0,
  },
  {
    id: 'beta',
    symbol: 'β',
    name: 'Primordial CMB Fireball',
    constantsLabel: 't 380 kyr · T 3000K · Ω_b 0.05',
    shortConstants: 't 380 kyr · 3000K',
    universeType: 1,
    seed: 2.71,
    basePos: [-12.6, 3.8, -5.4],
    radius: 3.4,
    rimTint: [1.0, 0.68, 0.30],
    pitchFactor: 1.18,
    expansionRate: 1.35,
  },
  {
    id: 'gamma',
    symbol: 'γ',
    name: 'High-Gravity Starburst',
    constantsLabel: 'G 2.6× · Λ 0.2× · α 1/137',
    shortConstants: 'G 2.6× · Λ 0.2×',
    universeType: 2,
    seed: 3.14,
    basePos: [10.4, 5.2, -4.8],
    radius: 3.6,
    rimTint: [0.62, 0.74, 1.0],
    pitchFactor: 0.86,
    expansionRate: 0.7,
  },
  {
    id: 'delta',
    symbol: 'δ',
    name: 'Antimatter Quasar Cosmos',
    constantsLabel: 'CP-Inverted · α 1/118 · G 1.1×',
    shortConstants: 'CP-Inv · α 1/118',
    universeType: 3,
    seed: 4.66,
    basePos: [10.8, -1.2, 4.2],
    radius: 3.6,
    rimTint: [0.34, 0.96, 0.88],
    pitchFactor: 1.33,
    expansionRate: 1.15,
  },
  {
    id: 'epsilon',
    symbol: 'ε',
    name: 'Dark Energy Void',
    constantsLabel: 'Λ 14.0× · Big Rip Era · G 0.8×',
    shortConstants: 'Λ 14.0× · Big Rip',
    universeType: 4,
    seed: 5.82,
    basePos: [-11.8, -5.6, 5.2],
    radius: 3.1,
    rimTint: [0.96, 0.36, 0.32],
    pitchFactor: 0.74,
    expansionRate: 2.6,
  },
  {
    id: 'zeta',
    symbol: 'ζ',
    name: 'Black Hole Cosmos',
    constantsLabel: 'Ω_m 4.8× · G 3.1× · Λ 0.05×',
    shortConstants: 'Ω_m 4.8× · G 3.1×',
    universeType: 5,
    seed: 6.28,
    basePos: [2.2, -7.8, -7.6],
    radius: 3.3,
    rimTint: [1.0, 0.76, 0.36],
    pitchFactor: 0.66,
    expansionRate: 0.45,
  },
  {
    id: 'eta',
    symbol: 'η',
    name: 'Golden Filament Web',
    constantsLabel: 'G 1.4× · α 1/142 · Λ 0.6×',
    shortConstants: 'G 1.4× · α 1/142',
    universeType: 6,
    seed: 7.91,
    basePos: [-2.6, 8.2, -9.2],
    radius: 3.4,
    rimTint: [1.0, 0.82, 0.46],
    pitchFactor: 1.09,
    expansionRate: 0.9,
  },
  {
    id: 'theta',
    symbol: 'θ',
    name: 'Deep Inflation Bubble',
    constantsLabel: 'G 1.2× · Λ 2.1× · α 1/134',
    shortConstants: 'G 1.2× · Λ 2.1×',
    universeType: 0,
    seed: 9.45,
    basePos: [16.8, -5.8, -10.4],
    radius: 2.6,
    rimTint: [0.58, 0.86, 1.0],
    pitchFactor: 1.25,
    expansionRate: 1.4,
  },
];

const ENTANGLEMENT_PAIRS: Array<[number, number]> = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [0, 5],
  [0, 6],
  [1, 6],
  [2, 3],
  [3, 7],
  [4, 5],
];

const FILAMENT_SEGMENTS = 22;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function setNumU(mat: THREE.ShaderMaterial, key: string, value: number): void {
  const u = mat.uniforms[key];
  if (u) u.value = value;
}

function setVec3U(mat: THREE.ShaderMaterial, key: string, v: THREE.Vector3): void {
  const u = mat.uniforms[key];
  if (u && u.value instanceof THREE.Vector3) {
    u.value.copy(v);
  }
}

export class MultiverseScene {
  public readonly group = new THREE.Group();

  private readonly sharedBubbleGeo: THREE.SphereGeometry;
  private readonly bulkSkyDome: THREE.Mesh;
  private readonly bulkSkyMat: THREE.ShaderMaterial;
  private readonly distantBubbles: THREE.Points;
  private readonly distantBubblesMat: THREE.ShaderMaterial;
  private readonly entanglementLines: THREE.LineSegments;
  private readonly entanglementMat: THREE.ShaderMaterial;
  private readonly splitBridgeLine: THREE.Line;
  private readonly splitBridgeMat: THREE.ShaderMaterial;

  private readonly interiorGroup = new THREE.Group();
  private readonly interiorDome: THREE.Mesh;
  private readonly interiorDomeMat: THREE.ShaderMaterial;
  private readonly interiorParticles: THREE.Points;
  private readonly interiorParticlesMat: THREE.ShaderMaterial;
  private readonly interiorParticleCount: number;

  private readonly bubbles: HeroBubbleRuntime[] = [];
  private splitBranchBubble: HeroBubbleRuntime | null = null;
  private hoveredBubbleId: string | null = null;

  // Event 1: Coleman-De Luccia Collision State
  private collisionAnim: {
    active: boolean;
    elapsed: number;
    impactFired: boolean;
    shockTime: number;
    idxA: number;
    idxB: number;
    startPosA: THREE.Vector3;
    startPosB: THREE.Vector3;
  } | null = null;

  // Event 2: Dive In / Exit to Bulk State
  private insideBubble: HeroBubbleRuntime | null = null;
  private breachAnim: {
    entering: boolean;
    targetBubble: HeroBubbleRuntime;
    elapsed: number;
    duration: number;
    swapped: boolean;
    startCamPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    returnCamPos: THREE.Vector3;
  } | null = null;
  private breachFlashTimer = 0;

  // Event 3: Everett Many-Worlds Quantum Split State
  private splitAnim: {
    elapsed: number;
    duration: number;
    snapFired: boolean;
    axis: THREE.Vector3;
    originPos: THREE.Vector3;
  } | null = null;

  // Scratch vectors to avoid per-frame allocations
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpProj = new THREE.Vector3();

  private readonly onAudioEvent: (ev: MultiverseAudioEvent) => void;

  constructor(
    isMobile: boolean,
    pixelRatio: number,
    onAudioEvent: (ev: MultiverseAudioEvent) => void
  ) {
    this.onAudioEvent = onAudioEvent;
    this.group.visible = false;

    this.sharedBubbleGeo = new THREE.SphereGeometry(1, isMobile ? 48 : 64, isMobile ? 36 : 48);

    // 1. Quantum Inflationary Bulk Sky Dome
    this.bulkSkyMat = new THREE.ShaderMaterial({
      vertexShader: BULK_SKY_VERTEX_SHADER,
      fragmentShader: BULK_SKY_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uMobileProfile: { value: isMobile ? 1.0 : 0.0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    this.bulkSkyDome = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 24), this.bulkSkyMat);
    this.bulkSkyDome.renderOrder = -20;
    this.bulkSkyDome.frustumCulled = false;
    this.group.add(this.bulkSkyDome);

    // 2. Distant Background Micro-Universes (~130 tiny iridescent bubbles for deep parallax)
    const distantCount = isMobile ? 96 : 132;
    const rng = createSeededRng(88421);
    const dPos = new Float32Array(distantCount * 3);
    const dCol = new Float32Array(distantCount * 3);
    const dSize = new Float32Array(distantCount);
    const dPhase = new Float32Array(distantCount);
    const palette: Array<[number, number, number]> = [
      [0.45, 0.78, 1.0],
      [1.0, 0.72, 0.34],
      [0.36, 0.95, 0.86],
      [0.82, 0.48, 1.0],
      [1.0, 0.42, 0.44],
    ];
    for (let i = 0; i < distantCount; i++) {
      const r = rng.range(42, 168);
      const theta = rng.range(0, Math.PI * 2);
      const cosPhi = rng.range(-0.92, 0.92);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      dPos[i * 3] = r * sinPhi * Math.cos(theta);
      dPos[i * 3 + 1] = r * cosPhi;
      dPos[i * 3 + 2] = r * sinPhi * Math.sin(theta);

      const pick = palette[i % palette.length]!;
      const [lr, lg, lb] = srgbToLinearColor(pick);
      dCol[i * 3] = lr;
      dCol[i * 3 + 1] = lg;
      dCol[i * 3 + 2] = lb;
      dSize[i] = rng.range(2.4, 6.2);
      dPhase[i] = rng.range(0, Math.PI * 2);
    }
    const distantGeo = new THREE.BufferGeometry();
    distantGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    distantGeo.setAttribute('aColor', new THREE.BufferAttribute(dCol, 3));
    distantGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
    distantGeo.setAttribute('aPhase', new THREE.BufferAttribute(dPhase, 1));
    this.distantBubblesMat = new THREE.ShaderMaterial({
      vertexShader: DISTANT_BUBBLES_VERTEX_SHADER,
      fragmentShader: DISTANT_BUBBLES_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uOpacity: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.distantBubbles = new THREE.Points(distantGeo, this.distantBubblesMat);
    this.distantBubbles.renderOrder = -6;
    this.distantBubbles.frustumCulled = false;
    this.group.add(this.distantBubbles);

    // 3. Hero Pocket Universes (8 distinct glowing glass jewels)
    for (let i = 0; i < HERO_UNIVERSE_SPECS.length; i++) {
      const bubble = this.createHeroBubble(HERO_UNIVERSE_SPECS[i]!, i * 0.92);
      this.bubbles.push(bubble);
      this.group.add(bubble.mesh);
    }

    // 4. Quantum Entanglement Cubic-Bezier Filaments
    const totalLineVerts = ENTANGLEMENT_PAIRS.length * FILAMENT_SEGMENTS * 2;
    const fPos = new Float32Array(totalLineVerts * 3);
    const fProg = new Float32Array(totalLineVerts);
    const fSeed = new Float32Array(totalLineVerts);
    const filGeo = new THREE.BufferGeometry();
    filGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    filGeo.setAttribute('aProgress', new THREE.BufferAttribute(fProg, 1));
    filGeo.setAttribute('aSeed', new THREE.BufferAttribute(fSeed, 1));
    this.entanglementMat = new THREE.ShaderMaterial({
      vertexShader: ENTANGLEMENT_FILAMENT_VERTEX_SHADER,
      fragmentShader: ENTANGLEMENT_FILAMENT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.34 },
        uIntensity: { value: 1.0 },
        uColorA: { value: new THREE.Vector3(0.32, 0.84, 1.0) },
        uColorB: { value: new THREE.Vector3(1.0, 0.74, 0.34) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.entanglementLines = new THREE.LineSegments(filGeo, this.entanglementMat);
    this.entanglementLines.renderOrder = 2;
    this.entanglementLines.frustumCulled = false;
    this.group.add(this.entanglementLines);

    // 5. Quantum Split Decoherence Bridge
    const bridgeCount = 28;
    const bPos = new Float32Array(bridgeCount * 3);
    const bProg = new Float32Array(bridgeCount);
    const bSeed = new Float32Array(bridgeCount);
    for (let i = 0; i < bridgeCount; i++) {
      bProg[i] = i / (bridgeCount - 1);
      bSeed[i] = 3.1;
    }
    const bridgeGeo = new THREE.BufferGeometry();
    bridgeGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bridgeGeo.setAttribute('aProgress', new THREE.BufferAttribute(bProg, 1));
    bridgeGeo.setAttribute('aSeed', new THREE.BufferAttribute(bSeed, 1));
    this.splitBridgeMat = new THREE.ShaderMaterial({
      vertexShader: ENTANGLEMENT_FILAMENT_VERTEX_SHADER,
      fragmentShader: ENTANGLEMENT_FILAMENT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.0 },
        uIntensity: { value: 1.8 },
        uColorA: { value: new THREE.Vector3(0.62, 0.92, 1.0) },
        uColorB: { value: new THREE.Vector3(1.0, 0.94, 0.86) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.splitBridgeLine = new THREE.Line(bridgeGeo, this.splitBridgeMat);
    this.splitBridgeLine.renderOrder = 14;
    this.splitBridgeLine.frustumCulled = false;
    this.splitBridgeLine.visible = false;
    this.group.add(this.splitBridgeLine);

    // 6. Immersive 360° Interior Universe Dome + Floating 3D Parallax Particles
    this.interiorDomeMat = new THREE.ShaderMaterial({
      vertexShader: INTERIOR_UNIVERSE_VERTEX_SHADER,
      fragmentShader: INTERIOR_UNIVERSE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uUniverseType: { value: 0 },
        uSeed: { value: 1.37 },
        uBranchShift: { value: 0 },
        uBruiseDir: { value: new THREE.Vector3(1, 0, 0) },
        uBruiseStrength: { value: 0 },
        uOpacity: { value: 0 },
      },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.interiorDome = new THREE.Mesh(new THREE.SphereGeometry(220, 40, 28), this.interiorDomeMat);
    this.interiorDome.renderOrder = -15;
    this.interiorDome.frustumCulled = false;
    this.interiorGroup.add(this.interiorDome);

    this.interiorParticleCount = isMobile ? 2_400 : 4_200;
    const ipPos = new Float32Array(this.interiorParticleCount * 3);
    const ipCol = new Float32Array(this.interiorParticleCount * 3);
    const ipSize = new Float32Array(this.interiorParticleCount);
    const ipPhase = new Float32Array(this.interiorParticleCount);
    const iRng = createSeededRng(42019);
    for (let i = 0; i < this.interiorParticleCount; i++) {
      const r = iRng.range(10, 128);
      const th = iRng.range(0, Math.PI * 2);
      const cPhi = iRng.range(-1, 1);
      const sPhi = Math.sqrt(Math.max(0, 1 - cPhi * cPhi));
      ipPos[i * 3] = r * sPhi * Math.cos(th);
      ipPos[i * 3 + 1] = r * cPhi;
      ipPos[i * 3 + 2] = r * sPhi * Math.sin(th);
      ipCol[i * 3] = 0.75;
      ipCol[i * 3 + 1] = 0.85;
      ipCol[i * 3 + 2] = 1.0;
      ipSize[i] = iRng.range(1.1, 3.4);
      ipPhase[i] = iRng.range(0, Math.PI * 2);
    }
    const ipGeo = new THREE.BufferGeometry();
    ipGeo.setAttribute('position', new THREE.BufferAttribute(ipPos, 3));
    ipGeo.setAttribute('aColor', new THREE.BufferAttribute(ipCol, 3));
    ipGeo.setAttribute('aSize', new THREE.BufferAttribute(ipSize, 1));
    ipGeo.setAttribute('aPhase', new THREE.BufferAttribute(ipPhase, 1));

    this.interiorParticlesMat = new THREE.ShaderMaterial({
      vertexShader: INTERIOR_PARTICLES_VERTEX_SHADER,
      fragmentShader: INTERIOR_PARTICLES_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uOpacity: { value: 0 },
        uExpansionRate: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.interiorParticles = new THREE.Points(ipGeo, this.interiorParticlesMat);
    this.interiorParticles.renderOrder = 4;
    this.interiorParticles.frustumCulled = false;
    this.interiorGroup.add(this.interiorParticles);
    this.interiorGroup.visible = false;
    this.group.add(this.interiorGroup);

    this.updateEntanglementGeometry(0);
  }

  private createHeroBubble(spec: HeroUniverseSpec, bobPhase: number): HeroBubbleRuntime {
    const mat = new THREE.ShaderMaterial({
      vertexShader: POCKET_UNIVERSE_VERTEX_SHADER,
      fragmentShader: POCKET_UNIVERSE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uUniverseType: { value: spec.universeType },
        uSeed: { value: spec.seed },
        uRadius: { value: spec.radius },
        uCenter: { value: new THREE.Vector3(...spec.basePos) },
        uRimTint: { value: new THREE.Vector3(...spec.rimTint) },
        uHover: { value: 0 },
        uOpacity: { value: 1.0 },
        uBranchShift: { value: 0.0 },
        uColliderCenter: { value: new THREE.Vector3(0, 0, 0) },
        uColliderRadius: { value: 0.0 },
        uCollisionActive: { value: 0.0 },
        uCollisionShockTime: { value: -1.0 },
        uBruiseDir: { value: new THREE.Vector3(1, 0, 0) },
        uBruiseStrength: { value: 0.0 },
        uSplitStretch: { value: 0.0 },
        uSplitAxis: { value: new THREE.Vector3(1, 0.22, -0.18).normalize() },
        uSplitShimmer: { value: 0.0 },
      },
      transparent: true,
      depthWrite: true,
      depthTest: true,
      side: THREE.FrontSide,
    });

    const mesh = new THREE.Mesh(this.sharedBubbleGeo, mat);
    mesh.position.set(...spec.basePos);
    mesh.scale.setScalar(spec.radius);
    mesh.renderOrder = 8;
    mesh.userData.multiverseBubbleId = spec.id;

    return {
      spec,
      mesh,
      mat,
      currentPos: new THREE.Vector3(...spec.basePos),
      basePos: new THREE.Vector3(...spec.basePos),
      radius: spec.radius,
      hoverAmount: 0,
      bruiseDir: new THREE.Vector3(1, 0, 0),
      bruiseStrength: 0,
      branchShift: 0,
      bobPhase,
    };
  }

  public setPixelRatio(pixelRatio: number): void {
    setNumU(this.distantBubblesMat, 'uPixelRatio', pixelRatio);
    setNumU(this.interiorParticlesMat, 'uPixelRatio', pixelRatio);
  }

  public isInsideUniverse(): boolean {
    return this.insideBubble !== null;
  }

  public getTelemetrySlice(): MultiverseTelemetrySlice {
    const inside = this.insideBubble;
    const eventMode: MultiverseEventMode = inside
      ? 'inside'
      : this.collisionAnim?.active
        ? 'colliding'
        : this.splitAnim
          ? 'splitting'
          : 'idle';

    return {
      bubbleCount: this.bubbles.length,
      insideId: inside ? inside.spec.id : null,
      insideName: inside ? `Universe ${inside.spec.symbol} · ${inside.spec.name}` : null,
      constantsLabel: inside ? inside.spec.constantsLabel : 'de Sitter Vacuum · Eternal Inflation',
      eventMode,
    };
  }

  public pickBubble(
    raycaster: THREE.Raycaster,
    camera: THREE.Camera
  ): MultiverseHoverInfo | null {
    if (!this.group.visible || this.insideBubble || this.breachAnim) {
      this.hoveredBubbleId = null;
      return null;
    }

    const meshes = this.bubbles.filter((b) => b.mesh.visible).map((b) => b.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) {
      this.hoveredBubbleId = null;
      return null;
    }

    const hitId = hits[0]!.object.userData.multiverseBubbleId as string | undefined;
    const found = this.bubbles.find((b) => b.spec.id === hitId) ?? null;
    if (!found) {
      this.hoveredBubbleId = null;
      return null;
    }

    this.hoveredBubbleId = found.spec.id;
    this.tmpProj.copy(found.currentPos);
    this.tmpProj.y += found.radius * 0.92;
    this.tmpProj.project(camera);

    const xPct = clamp((this.tmpProj.x * 0.5 + 0.5) * 100, 12, 88);
    const yPct = clamp((-this.tmpProj.y * 0.5 + 0.5) * 100, 14, 82);

    return {
      id: found.spec.id,
      symbol: found.spec.symbol,
      name: found.spec.name,
      constantsLabel: found.spec.constantsLabel,
      xPct,
      yPct,
    };
  }

  public clearHover(): void {
    this.hoveredBubbleId = null;
  }

  public triggerCollision(camera?: THREE.PerspectiveCamera, controlsTarget?: THREE.Vector3): void {
    if (this.insideBubble || this.breachAnim) {
      this.exitToBulkImmediate();
    }
    this.splitAnim = null;
    const idxA = 0; // Universe alpha (Home Cosmos)
    const idxB = 3; // Universe delta (Antimatter Quasar)
    const bA = this.bubbles[idxA];
    const bB = this.bubbles[idxB];
    if (!bA || !bB) return;

    this.collisionAnim = {
      active: true,
      elapsed: 0,
      impactFired: false,
      shockTime: -1,
      idxA,
      idxB,
      startPosA: bA.currentPos.clone(),
      startPosB: bB.currentPos.clone(),
    };

    if (camera && controlsTarget) {
      controlsTarget.set(3.2, 0.0, 2.4);
    }
  }

  public triggerQuantumSplit(): void {
    if (this.insideBubble || this.breachAnim) {
      this.exitToBulkImmediate();
    }
    this.collisionAnim = null;
    this.clearCollisionUniforms();

    // Remove prior split branch cleanly before re-running
    if (this.splitBranchBubble) {
      this.removeSplitBranch();
    }

    const alpha = this.bubbles[0];
    if (!alpha) return;
    alpha.branchShift = 0;
    setNumU(alpha.mat, 'uBranchShift', 0);
    alpha.basePos.set(...HERO_UNIVERSE_SPECS[0]!.basePos);
    alpha.currentPos.copy(alpha.basePos);

    this.splitAnim = {
      elapsed: 0,
      duration: 4.5,
      snapFired: false,
      axis: new THREE.Vector3(0.94, 0.24, -0.24).normalize(),
      originPos: alpha.basePos.clone(),
    };
    this.onAudioEvent({ type: 'quantum-split' });
  }

  public diveIntoBubble(
    bubbleId: string | null,
    camera: THREE.PerspectiveCamera,
    controlsTarget: THREE.Vector3
  ): boolean {
    if (this.breachAnim) return false;
    if (this.insideBubble) {
      this.exitToBulk(camera, controlsTarget);
      return true;
    }

    const target =
      (bubbleId ? this.bubbles.find((b) => b.spec.id === bubbleId) : null) ??
      (this.hoveredBubbleId
        ? this.bubbles.find((b) => b.spec.id === this.hoveredBubbleId)
        : null) ??
      this.bubbles[0];
    if (!target) return false;

    this.hoveredBubbleId = null;
    this.breachAnim = {
      entering: true,
      targetBubble: target,
      elapsed: 0,
      duration: 1.55,
      swapped: false,
      startCamPos: camera.position.clone(),
      startTarget: controlsTarget.clone(),
      returnCamPos: camera.position.clone(),
    };
    return true;
  }

  public exitToBulk(camera: THREE.PerspectiveCamera, controlsTarget: THREE.Vector3): void {
    if (!this.insideBubble || this.breachAnim) return;
    const bubble = this.insideBubble;
    const returnDir = bubble.currentPos.clone().add(new THREE.Vector3(0, 6.2, 24.0));
    this.breachAnim = {
      entering: false,
      targetBubble: bubble,
      elapsed: 0,
      duration: 1.35,
      swapped: false,
      startCamPos: camera.position.clone(),
      startTarget: controlsTarget.clone(),
      returnCamPos: returnDir,
    };
  }

  private exitToBulkImmediate(): void {
    this.insideBubble = null;
    this.breachAnim = null;
    this.interiorGroup.visible = false;
    setNumU(this.interiorDomeMat, 'uOpacity', 0);
    setNumU(this.interiorParticlesMat, 'uOpacity', 0);
    this.bulkSkyDome.visible = true;
    this.distantBubbles.visible = true;
    this.entanglementLines.visible = true;
    for (const b of this.bubbles) {
      b.mesh.visible = true;
      setNumU(b.mat, 'uOpacity', 1.0);
    }
  }

  public reset(): void {
    this.exitToBulkImmediate();
    this.collisionAnim = null;
    this.splitAnim = null;
    this.breachFlashTimer = 0;
    this.hoveredBubbleId = null;
    this.splitBridgeLine.visible = false;
    setNumU(this.splitBridgeMat, 'uEnergy', 0);

    if (this.splitBranchBubble) {
      this.removeSplitBranch();
    }

    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i]!;
      const spec = HERO_UNIVERSE_SPECS[i]!;
      b.basePos.set(...spec.basePos);
      b.currentPos.copy(b.basePos);
      b.radius = spec.radius;
      b.bruiseStrength = 0;
      b.branchShift = 0;
      b.hoverAmount = 0;
      b.mesh.position.copy(b.currentPos);
      b.mesh.scale.setScalar(b.radius);
      b.mesh.visible = true;
      setVec3U(b.mat, 'uCenter', b.currentPos);
      setNumU(b.mat, 'uRadius', b.radius);
      setNumU(b.mat, 'uOpacity', 1.0);
      setNumU(b.mat, 'uBranchShift', 0.0);
      setNumU(b.mat, 'uBruiseStrength', 0.0);
      setNumU(b.mat, 'uSplitStretch', 0.0);
      setNumU(b.mat, 'uSplitShimmer', 0.0);
    }
    this.clearCollisionUniforms();
    this.updateEntanglementGeometry(0);
  }

  private clearCollisionUniforms(): void {
    for (const b of this.bubbles) {
      setNumU(b.mat, 'uCollisionActive', 0.0);
      setNumU(b.mat, 'uCollisionShockTime', -1.0);
      setNumU(b.mat, 'uColliderRadius', 0.0);
    }
  }

  private removeSplitBranch(): void {
    if (!this.splitBranchBubble) return;
    const idx = this.bubbles.indexOf(this.splitBranchBubble);
    if (idx >= 0) this.bubbles.splice(idx, 1);
    this.group.remove(this.splitBranchBubble.mesh);
    this.splitBranchBubble.mat.dispose();
    this.splitBranchBubble = null;
  }

  private recolorInteriorParticles(bubble: HeroBubbleRuntime): void {
    const colAttr = this.interiorParticles.geometry.getAttribute('aColor') as THREE.BufferAttribute;
    const arr = colAttr.array as Float32Array;
    const rng = createSeededRng(Math.floor(bubble.spec.seed * 10_000));
    const t = bubble.spec.universeType;

    let palA: [number, number, number] = [0.54, 0.80, 1.0];
    let palB: [number, number, number] = [1.0, 0.78, 0.42];
    if (t === 1) {
      palA = [1.0, 0.64, 0.22];
      palB = [0.42, 0.78, 1.0];
    } else if (t === 2) {
      palA = [0.68, 0.88, 1.0];
      palB = [1.0, 0.22, 0.48];
    } else if (t === 3) {
      palA = [0.22, 0.96, 0.84];
      palB = [0.76, 0.34, 1.0];
    } else if (t === 4) {
      palA = [1.0, 0.26, 0.14];
      palB = [0.92, 0.48, 0.24];
    } else if (t === 5) {
      palA = [1.0, 0.74, 0.30];
      palB = [0.66, 0.76, 0.94];
    } else if (t === 6) {
      palA = [1.0, 0.84, 0.46];
      palB = [0.78, 0.70, 1.0];
    }

    if (bubble.branchShift > 0.3) {
      palA = [1.0, 0.36, 0.56];
      palB = [0.72, 0.34, 1.0];
    } else if (bubble.branchShift < -0.3) {
      palA = [0.46, 0.82, 1.0];
      palB = [1.0, 0.84, 0.44];
    }

    const linA = srgbToLinearColor(palA);
    const linB = srgbToLinearColor(palB);

    for (let i = 0; i < this.interiorParticleCount; i++) {
      const m = rng.next();
      const gain = rng.range(0.65, 1.35);
      arr[i * 3] = (linA[0] * (1 - m) + linB[0] * m) * gain;
      arr[i * 3 + 1] = (linA[1] * (1 - m) + linB[1] * m) * gain;
      arr[i * 3 + 2] = (linA[2] * (1 - m) + linB[2] * m) * gain;
    }
    colAttr.needsUpdate = true;

    setNumU(this.interiorDomeMat, 'uUniverseType', bubble.spec.universeType);
    setNumU(this.interiorDomeMat, 'uSeed', bubble.spec.seed);
    setNumU(this.interiorDomeMat, 'uBranchShift', bubble.branchShift);
    setVec3U(this.interiorDomeMat, 'uBruiseDir', bubble.bruiseDir);
    setNumU(this.interiorDomeMat, 'uBruiseStrength', bubble.bruiseStrength);
    setNumU(this.interiorParticlesMat, 'uExpansionRate', bubble.spec.expansionRate);
  }

  private updateEntanglementGeometry(visualTime: number): void {
    const posAttr = this.entanglementLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const progAttr = this.entanglementLines.geometry.getAttribute('aProgress') as THREE.BufferAttribute;
    const seedAttr = this.entanglementLines.geometry.getAttribute('aSeed') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const progArr = progAttr.array as Float32Array;
    const seedArr = seedAttr.array as Float32Array;

    let vCursor = 0;
    for (let p = 0; p < ENTANGLEMENT_PAIRS.length; p++) {
      const [ia, ib] = ENTANGLEMENT_PAIRS[p]!;
      const bA = this.bubbles[ia];
      const bB = this.bubbles[ib];
      if (!bA || !bB) continue;

      const p0 = bA.currentPos;
      const p3 = bB.currentPos;
      this.tmpVecA.lerpVectors(p0, p3, 0.33);
      this.tmpVecB.lerpVectors(p0, p3, 0.67);
      const arch = 1.6 + (p % 3) * 0.7;
      const sway = Math.sin(visualTime * 0.35 + p * 1.1) * 0.65;
      this.tmpVecA.y += arch + sway;
      this.tmpVecB.y -= arch * 0.55 - sway;

      for (let s = 0; s < FILAMENT_SEGMENTS; s++) {
        const t0 = s / FILAMENT_SEGMENTS;
        const t1 = (s + 1) / FILAMENT_SEGMENTS;
        this.evalCubicBezier(p0, this.tmpVecA, this.tmpVecB, p3, t0, this.tmpVecC);
        posArr[vCursor * 3] = this.tmpVecC.x;
        posArr[vCursor * 3 + 1] = this.tmpVecC.y;
        posArr[vCursor * 3 + 2] = this.tmpVecC.z;
        progArr[vCursor] = t0;
        seedArr[vCursor] = p * 0.37;
        vCursor++;

        this.evalCubicBezier(p0, this.tmpVecA, this.tmpVecB, p3, t1, this.tmpVecC);
        posArr[vCursor * 3] = this.tmpVecC.x;
        posArr[vCursor * 3 + 1] = this.tmpVecC.y;
        posArr[vCursor * 3 + 2] = this.tmpVecC.z;
        progArr[vCursor] = t1;
        seedArr[vCursor] = p * 0.37;
        vCursor++;
      }
    }
    posAttr.needsUpdate = true;
    progAttr.needsUpdate = true;
    seedAttr.needsUpdate = true;
  }

  private evalCubicBezier(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    t: number,
    out: THREE.Vector3
  ): void {
    const u = 1 - t;
    const uu = u * u;
    const tt = t * t;
    const uuu = uu * u;
    const ttt = tt * t;
    out.set(
      uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
      uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
      uuu * p0.z + 3 * uu * t * p1.z + 3 * u * tt * p2.z + ttt * p3.z
    );
  }

  public update(dt: number, visualTime: number): MultiverseFrameFeedback {
    const feedback: MultiverseFrameFeedback = {
      chromaticPulse: 0,
      fovPulse: 0,
      triggerCameraShock: false,
    };

    setNumU(this.bulkSkyMat, 'uTime', visualTime);
    setNumU(this.distantBubblesMat, 'uTime', visualTime);
    setNumU(this.entanglementMat, 'uTime', visualTime);
    setNumU(this.splitBridgeMat, 'uTime', visualTime);
    setNumU(this.interiorDomeMat, 'uTime', visualTime);
    setNumU(this.interiorParticlesMat, 'uTime', visualTime);

    // Gentle de Sitter floating bob on all hero bubbles (overridden during active collision/split)
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i]!;
      const bobY = Math.sin(visualTime * 0.42 + b.bobPhase) * 0.38;
      const bobX = Math.cos(visualTime * 0.28 + b.bobPhase * 1.3) * 0.22;
      b.currentPos.set(b.basePos.x + bobX, b.basePos.y + bobY, b.basePos.z);

      const targetHover = this.hoveredBubbleId === b.spec.id ? 1.0 : 0.0;
      b.hoverAmount += (targetHover - b.hoverAmount) * Math.min(1, dt * 8.0);
    }

    // --- Event 1: Coleman-De Luccia Bubble Collision Choreography ---
    if (this.collisionAnim?.active) {
      const anim = this.collisionAnim;
      anim.elapsed += dt;
      const bA = this.bubbles[anim.idxA]!;
      const bB = this.bubbles[anim.idxB]!;

      const midX = 3.6;
      const midY = -0.3;
      const midZ = 2.6;
      const sumR = bA.radius + bB.radius;
      const minSep = sumR * 0.66; // deep physical overlap so the analytical intersection ring shines brightly

      let sepFrac: number;
      if (anim.elapsed < 2.2) {
        // Approach onto collision course
        const u = smoothstep(0, 2.2, anim.elapsed);
        sepFrac = 1.0 - u;
      } else if (anim.elapsed < 4.5) {
        // Slow-motion physical phase-transition intersection hold
        const holdU = (anim.elapsed - 2.2) / 2.3;
        sepFrac = Math.sin(holdU * Math.PI) * -0.06;
      } else if (anim.elapsed < 6.8) {
        // Gentle recoil separation
        const u = smoothstep(4.5, 6.8, anim.elapsed);
        sepFrac = u * 0.85;
      } else {
        sepFrac = 0.85;
        anim.active = false;
      }

      const startDist = anim.startPosA.distanceTo(anim.startPosB);
      const curDist = minSep + (startDist - minSep) * clamp(sepFrac, -0.08, 1.0);
      const half = curDist * 0.5;
      bA.currentPos.set(midX - half, midY + 0.15, midZ - 0.35);
      bB.currentPos.set(midX + half, midY - 0.15, midZ + 0.35);

      const actualDist = bA.currentPos.distanceTo(bB.currentPos);
      const touching = actualDist < sumR * 1.02;

      if (touching && !anim.impactFired) {
        anim.impactFired = true;
        anim.shockTime = 0.0;
        feedback.triggerCameraShock = true;
        this.onAudioEvent({ type: 'collision-impact' });

        // Imprint lasting CMB Cosmic Bruise directions facing contact normal
        bA.bruiseDir.copy(bB.currentPos).sub(bA.currentPos).normalize();
        bB.bruiseDir.copy(bA.currentPos).sub(bB.currentPos).normalize();
      }

      if (anim.impactFired) {
        anim.shockTime += dt;
        const bruiseTarget = smoothstep(0.0, 1.4, anim.shockTime);
        bA.bruiseStrength = Math.max(bA.bruiseStrength, bruiseTarget * 0.92);
        bB.bruiseStrength = Math.max(bB.bruiseStrength, bruiseTarget * 0.92);
        if (anim.shockTime < 0.75) {
          feedback.chromaticPulse = Math.max(
            feedback.chromaticPulse,
            Math.exp(-anim.shockTime / 0.22) * 0.95
          );
        }
      }

      const overlapGlow = touching
        ? smoothstep(sumR * 1.04, sumR * 0.82, actualDist)
        : 0.0;
      setVec3U(bA.mat, 'uColliderCenter', bB.currentPos);
      setNumU(bA.mat, 'uColliderRadius', bB.radius);
      setNumU(bA.mat, 'uCollisionActive', overlapGlow);
      setNumU(bA.mat, 'uCollisionShockTime', anim.shockTime);

      setVec3U(bB.mat, 'uColliderCenter', bA.currentPos);
      setNumU(bB.mat, 'uColliderRadius', bA.radius);
      setNumU(bB.mat, 'uCollisionActive', overlapGlow);
      setNumU(bB.mat, 'uCollisionShockTime', anim.shockTime);

      if (!anim.active) {
        bA.basePos.copy(bA.currentPos);
        bB.basePos.copy(bB.currentPos);
        this.clearCollisionUniforms();
      }
    }

    // --- Event 3: Everett Many-Worlds 4.5s Quantum Split ---
    if (this.splitAnim) {
      const sp = this.splitAnim;
      sp.elapsed += dt;
      const t = clamp(sp.elapsed / sp.duration, 0, 1);
      const alpha = this.bubbles[0]!;

      if (t < 0.31) {
        // Phase 1: Liquid-spacetime elongation & quantum shimmer
        const u = smoothstep(0, 0.31, t);
        setVec3U(alpha.mat, 'uSplitAxis', sp.axis);
        setNumU(alpha.mat, 'uSplitStretch', u);
        setNumU(alpha.mat, 'uSplitShimmer', u);
        this.splitBridgeLine.visible = false;
      } else {
        // Spawn Everett Branch B on crossing bifurcation threshold
        if (!this.splitBranchBubble) {
          const branchSpec: HeroUniverseSpec = {
            id: 'alpha-branch-b',
            symbol: 'α′',
            name: 'Everett Branch B',
            constantsLabel: 'G 1.0× · Λ 1.08× · α 1/136 · Decohered',
            shortConstants: 'G 1.0× · Λ 1.08×',
            universeType: 0,
            seed: 1.93,
            basePos: [sp.originPos.x, sp.originPos.y, sp.originPos.z],
            radius: alpha.radius * 0.84,
            rimTint: [0.96, 0.44, 0.88],
            pitchFactor: 1.12,
            expansionRate: 1.08,
          };
          this.splitBranchBubble = this.createHeroBubble(branchSpec, 2.4);
          this.splitBranchBubble.isSplitBranch = true;
          this.bubbles.push(this.splitBranchBubble);
          this.group.add(this.splitBranchBubble.mesh);
        }

        const branchB = this.splitBranchBubble;
        const divU = smoothstep(0.31, 0.88, t);
        const settleU = 1.0 - smoothstep(0.31, 0.72, t);
        const sepDist = divU * 6.8;

        alpha.currentPos.copy(sp.originPos).addScaledVector(sp.axis, -sepDist * 0.52);
        branchB.currentPos.copy(sp.originPos).addScaledVector(sp.axis, sepDist * 0.68);
        alpha.radius = HERO_UNIVERSE_SPECS[0]!.radius * (1.0 - 0.10 * divU);
        branchB.radius = HERO_UNIVERSE_SPECS[0]!.radius * (0.62 + 0.24 * divU);

        // Diverging probability tints: Branch A warm sapphire-gold, Branch B crimson-violet
        alpha.branchShift = -0.82 * divU;
        branchB.branchShift = 0.92 * divU;
        setNumU(alpha.mat, 'uSplitStretch', settleU * 0.85);
        setNumU(branchB.mat, 'uSplitStretch', settleU * 0.95);

        const snapPeak = Math.exp(-Math.pow((t - 0.80) / 0.055, 2.0));
        const bridgeVisible = t < 0.87;
        setNumU(alpha.mat, 'uSplitShimmer', Math.max(settleU, snapPeak));
        setNumU(branchB.mat, 'uSplitShimmer', Math.max(settleU, snapPeak));

        if (t >= 0.80 && !sp.snapFired) {
          sp.snapFired = true;
          feedback.triggerCameraShock = true;
          feedback.chromaticPulse = Math.max(feedback.chromaticPulse, 0.85);
        }

        this.splitBridgeLine.visible = bridgeVisible;
        if (bridgeVisible) {
          setNumU(
            this.splitBridgeMat,
            'uEnergy',
            (0.75 + 1.85 * snapPeak) * (1.0 - smoothstep(0.80, 0.87, t))
          );
          const bAttr = this.splitBridgeLine.geometry.getAttribute('position') as THREE.BufferAttribute;
          const bArr = bAttr.array as Float32Array;
          const nPts = bAttr.count;
          for (let i = 0; i < nPts; i++) {
            const frac = i / (nPts - 1);
            this.tmpVecA.lerpVectors(alpha.currentPos, branchB.currentPos, frac);
            const crackle = Math.sin(frac * Math.PI) * (0.45 + 0.65 * snapPeak);
            this.tmpVecA.y += Math.sin(frac * 18.0 - visualTime * 22.0) * crackle * 0.42;
            this.tmpVecA.z += Math.cos(frac * 14.0 + visualTime * 19.0) * crackle * 0.35;
            bArr[i * 3] = this.tmpVecA.x;
            bArr[i * 3 + 1] = this.tmpVecA.y;
            bArr[i * 3 + 2] = this.tmpVecA.z;
          }
          bAttr.needsUpdate = true;
        }
      }

      if (t >= 1.0) {
        alpha.basePos.copy(alpha.currentPos);
        if (this.splitBranchBubble) {
          this.splitBranchBubble.basePos.copy(this.splitBranchBubble.currentPos);
          setNumU(this.splitBranchBubble.mat, 'uSplitStretch', 0);
          setNumU(this.splitBranchBubble.mat, 'uSplitShimmer', 0);
        }
        setNumU(alpha.mat, 'uSplitStretch', 0);
        setNumU(alpha.mat, 'uSplitShimmer', 0);
        this.splitBridgeLine.visible = false;
        this.splitAnim = null;
      }
    }

    // --- Event 2: Membrane Breach Dive In / Exit to Bulk ---
    if (this.breachAnim) {
      const ba = this.breachAnim;
      ba.elapsed += dt;
      const t = clamp(ba.elapsed / ba.duration, 0, 1);

      if (ba.entering) {
        const ease = t < 0.56 ? Math.pow(t / 0.56, 2.6) : 1.0;
        if (t < 0.56) {
          // Fly straight into the bubble membrane
          const camPos = this.tmpVecA.lerpVectors(ba.startCamPos, ba.targetBubble.currentPos, ease);
          feedback.cameraOverridePos = camPos.clone();
          feedback.cameraOverrideTarget = ba.targetBubble.currentPos.clone();
          feedback.fovPulse = Math.pow(t / 0.56, 2.0) * 18.0;
        } else {
          if (!ba.swapped) {
            ba.swapped = true;
            this.insideBubble = ba.targetBubble;
            this.breachFlashTimer = 0.38;
            this.recolorInteriorParticles(ba.targetBubble);
            this.interiorGroup.visible = true;
            this.bulkSkyDome.visible = false;
            this.distantBubbles.visible = false;
            this.entanglementLines.visible = false;
            this.splitBridgeLine.visible = false;
            for (const b of this.bubbles) b.mesh.visible = false;
            this.onAudioEvent({
              type: 'breach-in',
              pitchFactor: ba.targetBubble.spec.pitchFactor,
            });
            feedback.insideUniverseChanged = true;
          }
          const emergeU = smoothstep(0.56, 1.0, t);
          setNumU(this.interiorDomeMat, 'uOpacity', emergeU);
          setNumU(this.interiorParticlesMat, 'uOpacity', emergeU);
          feedback.cameraOverridePos = new THREE.Vector3(0, 1.8 * emergeU, 18.0 * (0.25 + 0.75 * emergeU));
          feedback.cameraOverrideTarget = new THREE.Vector3(0, 0, 0);
          feedback.fovPulse = (1.0 - emergeU) * 18.0;
        }
      } else {
        // Exit back out into the Quantum Bulk
        if (t < 0.44) {
          const outU = smoothstep(0, 0.44, t);
          setNumU(this.interiorDomeMat, 'uOpacity', 1.0 - outU);
          setNumU(this.interiorParticlesMat, 'uOpacity', 1.0 - outU);
          feedback.fovPulse = outU * 16.0;
        } else {
          if (!ba.swapped) {
            ba.swapped = true;
            this.insideBubble = null;
            this.breachFlashTimer = 0.35;
            this.interiorGroup.visible = false;
            this.bulkSkyDome.visible = true;
            this.distantBubbles.visible = true;
            this.entanglementLines.visible = true;
            for (const b of this.bubbles) {
              b.mesh.visible = true;
              setNumU(b.mat, 'uOpacity', 1.0);
            }
            this.onAudioEvent({ type: 'breach-out' });
            feedback.insideUniverseChanged = true;
          }
          const pullU = 1.0 - Math.pow(1.0 - smoothstep(0.44, 1.0, t), 3.0);
          const camPos = this.tmpVecA.lerpVectors(ba.targetBubble.currentPos, ba.returnCamPos, pullU);
          feedback.cameraOverridePos = camPos.clone();
          feedback.cameraOverrideTarget = new THREE.Vector3(0, 0, 0);
          feedback.fovPulse = (1.0 - pullU) * 16.0;
        }
      }

      if (t >= 1.0) {
        if (this.insideBubble) {
          setNumU(this.interiorDomeMat, 'uOpacity', 1.0);
          setNumU(this.interiorParticlesMat, 'uOpacity', 1.0);
        }
        this.breachAnim = null;
      }
    }

    if (this.breachFlashTimer > 0) {
      this.breachFlashTimer = Math.max(0, this.breachFlashTimer - dt);
      feedback.chromaticPulse = Math.max(
        feedback.chromaticPulse,
        (this.breachFlashTimer / 0.38) * 1.15
      );
    }

    // Sync all hero bubble uniforms & transforms
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i]!;
      b.mesh.position.copy(b.currentPos);
      b.mesh.scale.setScalar(b.radius);
      setNumU(b.mat, 'uTime', visualTime);
      setVec3U(b.mat, 'uCenter', b.currentPos);
      setNumU(b.mat, 'uRadius', b.radius);
      setNumU(b.mat, 'uHover', b.hoverAmount);
      setNumU(b.mat, 'uBranchShift', b.branchShift);
      setVec3U(b.mat, 'uBruiseDir', b.bruiseDir);
      setNumU(b.mat, 'uBruiseStrength', b.bruiseStrength);
    }

    if (!this.insideBubble) {
      this.updateEntanglementGeometry(visualTime);
    }

    return feedback;
  }

  public dispose(): void {
    this.sharedBubbleGeo.dispose();
    this.bulkSkyDome.geometry.dispose();
    this.bulkSkyMat.dispose();
    this.distantBubbles.geometry.dispose();
    this.distantBubblesMat.dispose();
    this.entanglementLines.geometry.dispose();
    this.entanglementMat.dispose();
    this.splitBridgeLine.geometry.dispose();
    this.splitBridgeMat.dispose();
    this.interiorDome.geometry.dispose();
    this.interiorDomeMat.dispose();
    this.interiorParticles.geometry.dispose();
    this.interiorParticlesMat.dispose();
    for (const b of this.bubbles) {
      b.mat.dispose();
    }
    this.bubbles.length = 0;
  }
}
