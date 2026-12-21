import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  clamp,
  computeOrbitalAngularSpeed,
  computePitchK,
  evaluateParticlePosition,
} from '../physics/astrophysics';
import {
  generateGalaxyData,
  type GeneratedGalaxyData,
  type ParticleAttributeBuffers,
} from '../physics/galaxyGenerator';
import {
  ACCRETION_DISK_FRAGMENT_SHADER,
  ACCRETION_DISK_VERTEX_SHADER,
  AGN_JET_FRAGMENT_SHADER,
  AGN_JET_VERTEX_SHADER,
  EVENT_HORIZON_FRAGMENT_SHADER,
  EVENT_HORIZON_VERTEX_SHADER,
  LENSING_HALO_FRAGMENT_SHADER,
  LENSING_HALO_VERTEX_SHADER,
} from '../shaders/blackHoleShaders';
import {
  BACKGROUND_FRAGMENT_SHADER,
  BACKGROUND_VERTEX_SHADER,
  DUST_FRAGMENT_SHADER,
  DUST_VERTEX_SHADER,
  NEBULA_FRAGMENT_SHADER,
  NEBULA_VERTEX_SHADER,
  STAR_FRAGMENT_SHADER,
  STAR_VERTEX_SHADER,
} from '../shaders/galaxyShaders';
import type {
  CameraMode,
  GalaxyConfig,
  SimTelemetry,
  StarLandmark,
} from '../types/galaxy';

interface CameraFlight {
  startTimeMs: number;
  durationMs: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
}

export interface EngineCallbacks {
  onTelemetry: (telemetry: SimTelemetry) => void;
  onLandmarksReady: (landmarks: StarLandmark[]) => void;
  onError: (message: string) => void;
}

function buildParticleGeometry(buffers: ParticleAttributeBuffers): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  // Position placeholder required by Three.js bounding sphere & Points draw call
  const dummyPos = new Float32Array(buffers.count * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
  geo.setAttribute('aOrbitRadius', new THREE.BufferAttribute(buffers.orbitRadius, 1));
  geo.setAttribute('aBaseAngle', new THREE.BufferAttribute(buffers.baseAngle, 1));
  geo.setAttribute('aElevation', new THREE.BufferAttribute(buffers.elevation, 1));
  geo.setAttribute('aOrbitSpeed', new THREE.BufferAttribute(buffers.orbitSpeed, 1));
  geo.setAttribute('aArmPhase', new THREE.BufferAttribute(buffers.armPhase, 1));
  geo.setAttribute('aDensityWaveAmp', new THREE.BufferAttribute(buffers.densityWaveAmp, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(buffers.color, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(buffers.size, 1));
  geo.setAttribute('aBrightness', new THREE.BufferAttribute(buffers.brightness, 1));
  geo.setAttribute('aTwinkle', new THREE.BufferAttribute(buffers.twinkle, 1));
  geo.setAttribute('aSpike', new THREE.BufferAttribute(buffers.spike, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 140);
  return geo;
}

function setUniform(
  mat: THREE.ShaderMaterial | null,
  key: string,
  value: number
): void {
  if (!mat) return;
  const uniform = mat.uniforms[key];
  if (uniform) {
    uniform.value = value;
  }
}

export class VortexiaEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: EngineCallbacks;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private composer!: EffectComposer;
  private bloomPass!: UnrealBloomPass;

  private starPoints: THREE.Points | null = null;
  private nebulaPoints: THREE.Points | null = null;
  private dustPoints: THREE.Points | null = null;
  private bgPoints: THREE.Points | null = null;
  private landmarkReticle: THREE.Group | null = null;

  private starMaterial: THREE.ShaderMaterial | null = null;
  private nebulaMaterial: THREE.ShaderMaterial | null = null;
  private dustMaterial: THREE.ShaderMaterial | null = null;
  private bgMaterial: THREE.ShaderMaterial | null = null;

  // Supermassive Black Hole assembly
  private blackHoleGroup: THREE.Group | null = null;
  private eventHorizonMesh: THREE.Mesh | null = null;
  private eventHorizonMat: THREE.ShaderMaterial | null = null;
  private accretionDiskMesh: THREE.Mesh | null = null;
  private accretionDiskMat: THREE.ShaderMaterial | null = null;
  private lensingHaloMesh: THREE.Mesh | null = null;
  private lensingHaloMat: THREE.ShaderMaterial | null = null;
  private jetGroup: THREE.Group | null = null;
  private jetMat: THREE.ShaderMaterial | null = null;

  private config: GalaxyConfig;
  private generatedData: GeneratedGalaxyData | null = null;
  private paused = false;
  private glowEnabled = true;
  private dustEnabled = true;
  private nebulaEnabled = true;
  private cameraMode: CameraMode = 'orbit';
  private activeLandmark: StarLandmark | null = null;

  private simTime = 0;
  private visualTime = 0;
  private lastFrameTimeMs = 0;
  private fpsSamples = 0;
  private fpsAccumulator = 0;
  private currentFps = 60;
  private lastTelemetryTimeMs = 0;
  private rafId: number | null = null;
  private disposed = false;
  private isDragging = false;
  private flight: CameraFlight | null = null;

  private readonly resizeObserver: ResizeObserver;

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: GalaxyConfig,
    initialCamera: { position: [number, number, number]; target: [number, number, number] },
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    this.config = { ...initialConfig };
    this.callbacks = callbacks;

    this.initRendererAndScene(initialCamera);
    this.buildBlackHoleCore();
    this.buildLandmarkReticle();
    this.rebuildGalaxyGeometry();
    this.syncUniforms();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    if (canvas.parentElement) {
      this.resizeObserver.observe(canvas.parentElement);
    }
    this.handleResize();

    this.lastFrameTimeMs = performance.now();
    this.animate(this.lastFrameTimeMs);
  }

  private initRendererAndScene(initialCamera: {
    position: [number, number, number];
    target: [number, number, number];
  }): void {
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
    } catch {
      this.callbacks.onError(
        'WebGL2 context could not be initialized on this device. Please ensure hardware acceleration is enabled.'
      );
      return;
    }

    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#02040b');

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.08, 1200);
    this.camera.position.set(...initialCamera.position);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(...initialCamera.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 210;
    this.controls.zoomSpeed = 0.95;
    this.controls.rotateSpeed = 0.72;
    this.controls.panSpeed = 0.65;

    this.controls.addEventListener('start', () => {
      this.isDragging = true;
      this.flight = null;
      if (this.cameraMode === 'tour') {
        this.cameraMode = 'orbit';
      }
    });
    this.controls.addEventListener('end', () => {
      this.isDragging = false;
    });

    const renderTarget = new THREE.WebGLRenderTarget(
      Math.floor(width * pixelRatio),
      Math.floor(height * pixelRatio),
      {
        type: THREE.HalfFloatType,
        samples: 0,
      }
    );

    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.config.bloomStrength,
      0.46,
      0.56
    );
    const outputPass = new OutputPass();

    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);
  }

  private buildBlackHoleCore(): void {
    if (!this.scene) return;
    this.blackHoleGroup = new THREE.Group();

    // 1. Event Horizon Shadow Sphere
    const horizonGeo = new THREE.SphereGeometry(1, 48, 48);
    this.eventHorizonMat = new THREE.ShaderMaterial({
      vertexShader: EVENT_HORIZON_VERTEX_SHADER,
      fragmentShader: EVENT_HORIZON_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 1.0 },
      },
      depthWrite: true,
      depthTest: true,
    });
    this.eventHorizonMesh = new THREE.Mesh(horizonGeo, this.eventHorizonMat);
    // Render Event Horizon first with depthWrite=true so background stars behind shadow are occluded
    this.eventHorizonMesh.renderOrder = 1;
    this.blackHoleGroup.add(this.eventHorizonMesh);

    // 2. Relativistic Einstein Gravitational Lensing Halo
    const haloGeo = new THREE.PlaneGeometry(2, 2);
    this.lensingHaloMat = new THREE.ShaderMaterial({
      vertexShader: LENSING_HALO_VERTEX_SHADER,
      fragmentShader: LENSING_HALO_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 1.05 },
        uShadowRadiusNorm: { value: 0.34 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.lensingHaloMesh = new THREE.Mesh(haloGeo, this.lensingHaloMat);
    this.lensingHaloMesh.renderOrder = 5;
    this.lensingHaloMesh.frustumCulled = false;
    this.blackHoleGroup.add(this.lensingHaloMesh);

    // 3. Swirling Relativistic Accretion Disk (geometry rotated onto XZ plane)
    const diskGeo = new THREE.PlaneGeometry(2, 2);
    diskGeo.rotateX(-Math.PI / 2);
    this.accretionDiskMat = new THREE.ShaderMaterial({
      vertexShader: ACCRETION_DISK_VERTEX_SHADER,
      fragmentShader: ACCRETION_DISK_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uInnerRadius: { value: 0.19 },
        uOuterRadius: { value: 1.0 },
        uIntensity: { value: 1.15 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.accretionDiskMesh = new THREE.Mesh(diskGeo, this.accretionDiskMat);
    this.accretionDiskMesh.renderOrder = 6;
    this.blackHoleGroup.add(this.accretionDiskMesh);

    // 4. Bipolar Relativistic AGN Jets
    this.jetGroup = new THREE.Group();
    const jetHeight = 28;
    const topGeo = new THREE.CylinderGeometry(2.6, 0.22, jetHeight, 36, 1, true);
    topGeo.translate(0, jetHeight / 2 + 0.55, 0);
    const botGeo = new THREE.CylinderGeometry(0.22, 2.6, jetHeight, 36, 1, true);
    botGeo.translate(0, -jetHeight / 2 - 0.55, 0);

    this.jetMat = new THREE.ShaderMaterial({
      vertexShader: AGN_JET_VERTEX_SHADER,
      fragmentShader: AGN_JET_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uJetIntensity: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    const topJet = new THREE.Mesh(topGeo, this.jetMat);
    const botJet = new THREE.Mesh(botGeo, this.jetMat);
    topJet.renderOrder = 7;
    botJet.renderOrder = 7;
    this.jetGroup.add(topJet, botJet);
    this.blackHoleGroup.add(this.jetGroup);

    this.scene.add(this.blackHoleGroup);
    this.updateBlackHoleScale();
  }

  private buildLandmarkReticle(): void {
    if (!this.scene) return;
    this.landmarkReticle = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.9, 1.12, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#63d2ff',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ringA = new THREE.Mesh(ringGeo, ringMat);
    const ringB = new THREE.Mesh(ringGeo, ringMat);
    ringB.rotation.z = Math.PI / 2;
    this.landmarkReticle.add(ringA, ringB);
    this.landmarkReticle.visible = false;
    this.scene.add(this.landmarkReticle);
  }

  private updateBlackHoleScale(): void {
    if (
      !this.eventHorizonMesh ||
      !this.lensingHaloMesh ||
      !this.accretionDiskMesh ||
      !this.accretionDiskMat ||
      !this.lensingHaloMat ||
      !this.jetGroup
    ) {
      return;
    }

    const mass = clamp(this.config.blackHoleMass, 0.3, 3.0);
    const shadowRadius = 0.85 * mass;
    const haloRadius = shadowRadius * 3.1;
    const diskOuterRadius = shadowRadius * 6.5;

    this.eventHorizonMesh.scale.setScalar(shadowRadius);
    this.lensingHaloMesh.scale.setScalar(haloRadius);
    setUniform(this.lensingHaloMat, 'uShadowRadiusNorm', shadowRadius / haloRadius);

    this.accretionDiskMesh.scale.setScalar(diskOuterRadius);
    setUniform(
      this.accretionDiskMat,
      'uInnerRadius',
      (shadowRadius * 1.32) / diskOuterRadius
    );
    setUniform(this.accretionDiskMat, 'uOuterRadius', 1.0);

    this.jetGroup.visible = this.config.agnJets && this.config.jetIntensity > 0.02;
    this.jetGroup.scale.set(0.6 + mass * 0.35, 0.8 + mass * 0.3, 0.6 + mass * 0.35);
  }

  private createOrbitalUniforms(pointScale: number, brightnessScale: number) {
    const pixelRatio = this.renderer ? this.renderer.getPixelRatio() : 1;
    return {
      uTime: { value: this.simTime },
      uPixelRatio: { value: pixelRatio },
      uNumArms: { value: this.config.numArms },
      uPitchK: { value: computePitchK(this.config.pitchAngleDeg) },
      uBarRadius: { value: this.config.bulgeRadius },
      uPatternSpeed: { value: this.config.patternSpeed },
      uDensityWaveStrength: { value: this.config.densityWaveStrength },
      uTwinkleEnabled: { value: this.config.twinkleEnabled ? 1.0 : 0.0 },
      uSpikesEnabled: { value: this.config.diffractionSpikes ? 1.0 : 0.0 },
      uPointScale: { value: pointScale },
      uBrightnessScale: { value: brightnessScale },
      uCoreExposure: { value: 1.0 },
    };
  }

  public rebuildGalaxyGeometry(): void {
    if (!this.scene) return;

    const data = generateGalaxyData(this.config);
    this.generatedData = data;
    this.callbacks.onLandmarksReady(data.landmarks);

    // Dispose prior geometries/materials cleanly
    for (const obj of [this.starPoints, this.nebulaPoints, this.dustPoints, this.bgPoints]) {
      if (obj) {
        this.scene.remove(obj);
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    }

    // 1. Deep-Field Background Stars
    const bgGeo = new THREE.BufferGeometry();
    bgGeo.setAttribute('position', new THREE.BufferAttribute(data.background.position, 3));
    bgGeo.setAttribute('aColor', new THREE.BufferAttribute(data.background.color, 3));
    bgGeo.setAttribute('aSize', new THREE.BufferAttribute(data.background.size, 1));
    bgGeo.setAttribute('aTwinkle', new THREE.BufferAttribute(data.background.twinkle, 1));
    this.bgMaterial = new THREE.ShaderMaterial({
      vertexShader: BACKGROUND_VERTEX_SHADER,
      fragmentShader: BACKGROUND_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: this.visualTime },
        uPixelRatio: { value: this.renderer.getPixelRatio() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.bgPoints = new THREE.Points(bgGeo, this.bgMaterial);
    this.bgPoints.renderOrder = 0;
    this.bgPoints.frustumCulled = false;
    this.scene.add(this.bgPoints);

    // 2. Volumetric Nebula & Bulge Glow Clouds
    const nebulaGeo = buildParticleGeometry(data.nebulae);
    this.nebulaMaterial = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERTEX_SHADER,
      fragmentShader: NEBULA_FRAGMENT_SHADER,
      uniforms: this.createOrbitalUniforms(1.0, this.config.nebulaIntensity),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.nebulaPoints = new THREE.Points(nebulaGeo, this.nebulaMaterial);
    this.nebulaPoints.renderOrder = 2;
    this.nebulaPoints.frustumCulled = false;
    this.nebulaPoints.visible = this.nebulaEnabled;
    this.scene.add(this.nebulaPoints);

    // 3. Stars (Primary GPU Particle Field)
    const starGeo = buildParticleGeometry(data.stars);
    this.starMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: this.createOrbitalUniforms(1.0, 0.62),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMaterial);
    this.starPoints.renderOrder = 3;
    this.starPoints.frustumCulled = false;
    this.scene.add(this.starPoints);

    // 4. Trailing Dark Absorption Dust Lanes
    const dustGeo = buildParticleGeometry(data.dust);
    this.dustMaterial = new THREE.ShaderMaterial({
      vertexShader: DUST_VERTEX_SHADER,
      fragmentShader: DUST_FRAGMENT_SHADER,
      uniforms: this.createOrbitalUniforms(1.0, this.config.dustOpacity),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
    });
    this.dustPoints = new THREE.Points(dustGeo, this.dustMaterial);
    this.dustPoints.renderOrder = 4;
    this.dustPoints.frustumCulled = false;
    this.dustPoints.visible = this.dustEnabled;
    this.scene.add(this.dustPoints);

    this.updateBlackHoleScale();
  }

  public updateConfig(nextConfig: GalaxyConfig, requiresRebuild: boolean): void {
    this.config = { ...nextConfig };
    if (requiresRebuild) {
      this.rebuildGalaxyGeometry();
    }
    this.updateBlackHoleScale();
    this.syncUniforms();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setLayerToggles(options: {
    glowEnabled: boolean;
    dustEnabled: boolean;
    nebulaEnabled: boolean;
  }): void {
    this.glowEnabled = options.glowEnabled;
    this.dustEnabled = options.dustEnabled;
    this.nebulaEnabled = options.nebulaEnabled;

    if (this.dustPoints) this.dustPoints.visible = this.dustEnabled;
    if (this.nebulaPoints) this.nebulaPoints.visible = this.nebulaEnabled;
    if (this.bloomPass) {
      this.bloomPass.strength = this.glowEnabled ? this.config.bloomStrength : 0.0;
    }
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    if (mode === 'core') {
      this.diveToCore();
    } else if (mode === 'edge') {
      this.flyTo([0, 3.2, 66], [0, 0, 0], 1300);
    }
  }

  public flyTo(
    position: [number, number, number],
    target: [number, number, number] = [0, 0, 0],
    durationMs = 1250
  ): void {
    if (!this.camera || !this.controls) return;
    this.flight = {
      startTimeMs: performance.now(),
      durationMs,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(...position),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...target),
    };
  }

  public diveToCore(): void {
    const m = clamp(this.config.blackHoleMass, 0.3, 3.0);
    this.activeLandmark = this.generatedData?.landmarks[0] ?? null;
    this.flyTo([3.2 * m, 1.55 * m, 5.6 * m], [0, 0, 0], 1350);
  }

  public selectLandmark(landmark: StarLandmark | null): void {
    this.activeLandmark = landmark;
    if (!landmark) {
      if (this.landmarkReticle) this.landmarkReticle.visible = false;
      return;
    }

    if (landmark.id === 'smbh-core') {
      this.diveToCore();
      return;
    }

    const pos = this.computeLandmarkWorldPos(landmark);
    const radialDir = new THREE.Vector3(pos[0], 0, pos[2]).normalize();
    const camPos: [number, number, number] = [
      pos[0] + radialDir.x * 8.5 + 3.0,
      pos[1] + 5.2,
      pos[2] + radialDir.z * 8.5 + 3.0,
    ];
    this.flyTo(camPos, pos, 1300);
  }

  private computeLandmarkWorldPos(landmark: StarLandmark): [number, number, number] {
    if (landmark.orbitRadius <= 0.01) return [0, 0, 0];
    const pitchK = computePitchK(this.config.pitchAngleDeg);
    const r = landmark.orbitRadius;
    const speed = computeOrbitalAngularSpeed(
      r,
      this.config.galaxyRadius,
      this.config.darkMatterHalo,
      this.config.blackHoleMass
    );
    return evaluateParticlePosition({
      orbitRadius: r,
      baseAngle: landmark.orbitAngle,
      elevation: landmark.elevation,
      orbitSpeed: speed,
      armPhase: landmark.orbitAngle - pitchK * Math.log(1.0 + r / Math.max(this.config.bulgeRadius * 0.65, 2.2)),
      densityWaveAmp: landmark.category === 'Globular Cluster' ? 0 : 0.9,
      simTime: this.simTime,
      numArms: this.config.numArms,
      pitchK,
      barRadius: this.config.bulgeRadius,
      patternSpeed: this.config.patternSpeed,
      densityWaveStrength: this.config.densityWaveStrength,
    });
  }

  private syncUniforms(): void {
    const pitchK = computePitchK(this.config.pitchAngleDeg);
    const orbitalMaterials = [this.starMaterial, this.nebulaMaterial, this.dustMaterial];

    for (const mat of orbitalMaterials) {
      if (!mat) continue;
      setUniform(mat, 'uTime', this.simTime);
      setUniform(mat, 'uNumArms', this.config.numArms);
      setUniform(mat, 'uPitchK', pitchK);
      setUniform(mat, 'uBarRadius', this.config.bulgeRadius);
      setUniform(mat, 'uPatternSpeed', this.config.patternSpeed);
      setUniform(mat, 'uDensityWaveStrength', this.config.densityWaveStrength);
      setUniform(mat, 'uTwinkleEnabled', this.config.twinkleEnabled ? 1.0 : 0.0);
      setUniform(mat, 'uSpikesEnabled', this.config.diffractionSpikes ? 1.0 : 0.0);
    }

    setUniform(this.nebulaMaterial, 'uBrightnessScale', this.config.nebulaIntensity);
    setUniform(this.dustMaterial, 'uBrightnessScale', this.config.dustOpacity);
    if (this.bloomPass) {
      this.bloomPass.strength = this.glowEnabled ? this.config.bloomStrength : 0.0;
    }
    setUniform(this.jetMat, 'uJetIntensity', this.config.jetIntensity);
    setUniform(
      this.accretionDiskMat,
      'uIntensity',
      1.05 + (this.config.agnJets ? 0.35 * this.config.jetIntensity : 0)
    );
  }

  public async captureSnapshot(): Promise<Blob | null> {
    if (!this.composer || !this.renderer) return null;
    this.composer.render();
    return new Promise((resolve) => {
      this.canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);
    });
  }

  private handleResize(): void {
    if (!this.renderer || !this.camera || !this.composer) return;
    const parent = this.canvas.parentElement;
    const width = Math.max(1, parent ? parent.clientWidth : window.innerWidth);
    const height = Math.max(1, parent ? parent.clientHeight : window.innerHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);

    for (const mat of [
      this.starMaterial,
      this.nebulaMaterial,
      this.dustMaterial,
      this.bgMaterial,
    ]) {
      if (mat && mat.uniforms.uPixelRatio) {
        mat.uniforms.uPixelRatio.value = pixelRatio;
      }
    }
    this.composer.render();
  }

  private animate = (nowMs: number): void => {
    if (this.disposed || !this.composer) return;
    this.rafId = requestAnimationFrame(this.animate);

    const rawDt = Math.max(0, Math.min((nowMs - this.lastFrameTimeMs) / 1000, 0.1));
    this.lastFrameTimeMs = nowMs;

    this.fpsSamples++;
    this.fpsAccumulator += rawDt;
    if (this.fpsAccumulator >= 0.4) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccumulator);
      this.fpsSamples = 0;
      this.fpsAccumulator = 0;
    }

    if (!this.paused) {
      this.simTime += rawDt * this.config.rotationSpeed;
      this.visualTime += rawDt;
    }

    // Adapt core brightness smoothly as camera approaches the SMBH so disk & shadow shine cleanly
    const camDist = this.camera.position.length();
    const coreZoomRatio = clamp((camDist - 6.0) / 18.0, 0, 1);
    const coreExposure = 0.24 + 0.76 * coreZoomRatio;

    // Update shader clocks and core adaptation
    for (const mat of [this.starMaterial, this.nebulaMaterial, this.dustMaterial]) {
      setUniform(mat, 'uTime', this.simTime);
      setUniform(mat, 'uCoreExposure', coreExposure);
    }
    setUniform(this.bgMaterial, 'uTime', this.visualTime);
    setUniform(this.eventHorizonMat, 'uTime', this.visualTime);
    setUniform(this.lensingHaloMat, 'uTime', this.visualTime);
    setUniform(this.accretionDiskMat, 'uTime', this.visualTime);
    setUniform(this.jetMat, 'uTime', this.visualTime);

    // Camera animation or gentle orbital drift
    if (this.flight) {
      const tRaw = (nowMs - this.flight.startTimeMs) / this.flight.durationMs;
      const t = clamp(tRaw, 0, 1);
      // Smoothstep-quintic ease
      const ease = t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
      this.camera.position.lerpVectors(this.flight.fromPos, this.flight.toPos, ease);
      this.controls.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, ease);
      if (t >= 1) {
        this.flight = null;
      }
    } else if (!this.isDragging && !this.paused) {
      if (this.cameraMode === 'tour') {
        const orbitAngle = this.visualTime * 0.14;
        const radius = 58 + 18 * Math.sin(this.visualTime * 0.22);
        const height = 24 + 22 * Math.sin(this.visualTime * 0.17);
        this.camera.position.lerp(
          new THREE.Vector3(
            Math.cos(orbitAngle) * radius,
            height,
            Math.sin(orbitAngle) * radius
          ),
          0.025
        );
        this.controls.target.lerp(new THREE.Vector3(0, 0, 0), 0.04);
      } else {
        // Gentle orbital rotation honoring AUTO_ROTATE_SPEED in legacy/spiral_3d.py
        const offset = this.camera.position.clone().sub(this.controls.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.032 * rawDt);
        this.camera.position.copy(this.controls.target).add(offset);
      }
    }

    // Track active landmark reticle if selected
    if (this.landmarkReticle && this.activeLandmark && this.activeLandmark.id !== 'smbh-core') {
      const pos = this.computeLandmarkWorldPos(this.activeLandmark);
      this.landmarkReticle.position.set(pos[0], pos[1], pos[2]);
      this.landmarkReticle.rotation.y = this.visualTime * 1.4;
      this.landmarkReticle.visible = true;
    } else if (this.landmarkReticle) {
      this.landmarkReticle.visible = false;
    }

    this.controls.update();
    this.composer.render();

    if (nowMs - this.lastTelemetryTimeMs >= 160) {
      this.lastTelemetryTimeMs = nowMs;
      const distWorld = this.camera.position.length();
      this.callbacks.onTelemetry({
        fps: this.currentFps,
        simTimeMyr: Number((this.simTime * 14.5).toFixed(1)),
        totalParticles: this.generatedData?.totalParticles ?? 0,
        cameraDistanceKly: Number((distWorld * 1.04).toFixed(1)),
        isCoreCloseUp: distWorld < 15.0 * this.config.blackHoleMass,
        coreRadiusWorld: 0.56 * this.config.blackHoleMass,
      });
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    this.resizeObserver.disconnect();
    this.controls?.dispose();

    for (const obj of [
      this.starPoints,
      this.nebulaPoints,
      this.dustPoints,
      this.bgPoints,
      this.eventHorizonMesh,
      this.lensingHaloMesh,
      this.accretionDiskMesh,
    ]) {
      if (obj) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    }

    for (const group of [this.jetGroup, this.landmarkReticle]) {
      if (group) {
        group.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry.dispose();
            if (Array.isArray(child.material)) {
              child.material.forEach((m) => m.dispose());
            } else {
              child.material.dispose();
            }
          }
        });
      }
    }

    this.composer?.dispose();
    this.renderer?.dispose();
  }
}
