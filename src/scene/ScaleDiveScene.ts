import * as THREE from 'three';
import {
  clamp,
  createSeededRng,
  srgbToLinearColor,
  temperatureToLinearColor,
} from '../physics/astrophysics';
import {
  computeScaleDiveRigState,
  diveProgressToLogMeters,
  getScaleDiveMinLogMeters,
  SCALE_DIVE_MAX_LOG_M,
  type ScaleDiveRigState,
} from '../physics/scaleDivePhysics';
import {
  EARTH_ATMOSPHERE_FRAGMENT_SHADER,
  EARTH_ATMOSPHERE_VERTEX_SHADER,
  EARTH_SURFACE_FRAGMENT_SHADER,
  EARTH_SURFACE_VERTEX_SHADER,
  MOON_SURFACE_FRAGMENT_SHADER,
  MOON_SURFACE_VERTEX_SHADER,
  SATURN_PLANET_FRAGMENT_SHADER,
  SATURN_PLANET_VERTEX_SHADER,
  SATURN_RINGS_FRAGMENT_SHADER,
  SATURN_RINGS_VERTEX_SHADER,
  SCALE_STARFIELD_FRAGMENT_SHADER,
  SCALE_STARFIELD_VERTEX_SHADER,
  SCALE_WEB_POINTS_FRAGMENT_SHADER,
  SCALE_WEB_POINTS_VERTEX_SHADER,
  SCALE_WEB_RIBBON_FRAGMENT_SHADER,
  SCALE_WEB_RIBBON_VERTEX_SHADER,
  SOLAR_CORONA_FRAGMENT_SHADER,
  SOLAR_CORONA_VERTEX_SHADER,
  SOLAR_PHOTOSPHERE_FRAGMENT_SHADER,
  SOLAR_PHOTOSPHERE_VERTEX_SHADER,
} from '../shaders/scaleDiveShaders';
import type { ScaleDiveTargetId } from '../types/galaxy';

function setNumU(mat: THREE.ShaderMaterial, key: string, value: number): void {
  const u = mat.uniforms[key];
  if (u) u.value = value;
}

/**
 * Generates Band 0: Laniakea Supercluster + surrounding Cosmic Web galaxies &
 * translucent 3D crossed filament ribbons centered cleanly on our Local Group hub at (0,0,0).
 */
function buildCosmicWebGeometry(isMobile: boolean): {
  pointsGeo: THREE.BufferGeometry;
  ribbonGeo: THREE.BufferGeometry;
  pointCount: number;
} {
  const rng = createSeededRng(20261010);
  const pointCount = isMobile ? 7_500 : 14_000;
  const clusterCount = 26;
  const centers: Array<[number, number, number]> = [[0, 0, 0]]; // Index 0 = Laniakea / Local Supercluster hub

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 1; i < clusterCount; i++) {
    const y = 1 - (i / (clusterCount - 1)) * 2;
    const rY = Math.sqrt(Math.max(0, 1 - y * y));
    const th = goldenAngle * i + rng.range(-0.22, 0.22);
    const shellR = i < 9 ? rng.range(26, 48) : rng.range(50, 88);
    centers.push([Math.cos(th) * rY * shellR, y * shellR * 0.78, Math.sin(th) * rY * shellR]);
  }

  // Connect each node to 3 nearest neighbors (creating a luminous cosmic-web spiderweb converging on Laniakea)
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < clusterCount; i++) {
    const ci = centers[i]!;
    const dists: Array<{ j: number; d2: number }> = [];
    for (let j = 0; j < clusterCount; j++) {
      if (i === j) continue;
      const cj = centers[j]!;
      const dx = cj[0] - ci[0];
      const dy = cj[1] - ci[1];
      const dz = cj[2] - ci[2];
      dists.push({ j, d2: dx * dx + dy * dy + dz * dz });
    }
    dists.sort((a, b) => a.d2 - b.d2);
    const links = i === 0 ? 5 : 3;
    for (let k = 0; k < links; k++) {
      const target = dists[k]?.j;
      if (target !== undefined && i < target) {
        edges.push([i, target]);
      }
    }
  }

  const positions = new Float32Array(pointCount * 3);
  const colors = new Float32Array(pointCount * 3);
  const sizes = new Float32Array(pointCount);
  const brightness = new Float32Array(pointCount);

  const hubQuota = Math.floor(pointCount * 0.12);
  const clusterQuota = Math.floor(pointCount * 0.36);

  for (let i = 0; i < pointCount; i++) {
    const o3 = i * 3;
    let x = 0;
    let y = 0;
    let z = 0;
    let temp = 5600;
    let size = 1.6;
    let bright = 0.85;

    if (i < hubQuota) {
      // Glowing central Laniakea / Local Supercluster hub surrounding our Milky Way
      const rad = Math.abs(rng.gaussian(0, 7.2));
      const cosT = rng.range(-1, 1);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rng.range(0, Math.PI * 2);
      x = rad * sinT * Math.cos(phi);
      y = rad * cosT * 0.72;
      z = rad * sinT * Math.sin(phi);
      temp = rng.range(3800, 6200);
      size = rng.next() < 0.08 ? rng.range(3.2, 5.6) : rng.range(1.2, 2.6);
      bright = rng.range(0.7, 1.45);
    } else if (i < hubQuota + clusterQuota) {
      const c = centers[1 + Math.floor(rng.range(0, clusterCount - 1))]!;
      const rad = Math.abs(rng.gaussian(0, 6.2));
      const cosT = rng.range(-1, 1);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rng.range(0, Math.PI * 2);
      x = c[0] + rad * sinT * Math.cos(phi);
      y = c[1] + rad * cosT;
      z = c[2] + rad * sinT * Math.sin(phi);
      temp = rng.range(3600, 5800);
      size = rng.next() < 0.06 ? rng.range(3.0, 5.2) : rng.range(1.1, 2.4);
      bright = rng.range(0.55, 1.2);
    } else {
      const edge = edges[Math.floor(rng.range(0, edges.length))]!;
      const a = centers[edge[0]!]!;
      const b = centers[edge[1]!]!;
      const t = rng.next();
      const perp = 2.4 + 3.4 * Math.sin(Math.PI * t);
      x = a[0] + (b[0] - a[0]) * t + rng.gaussian(0, perp);
      y = a[1] + (b[1] - a[1]) * t + rng.gaussian(0, perp);
      z = a[2] + (b[2] - a[2]) * t + rng.gaussian(0, perp);
      temp = rng.next() < 0.52 ? rng.range(7800, 16000) : rng.range(4000, 6200);
      size = rng.range(0.95, 2.2);
      bright = rng.range(0.35, 0.85);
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
  }

  const pointsGeo = new THREE.BufferGeometry();
  pointsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pointsGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  pointsGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  pointsGeo.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
  pointsGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 120);

  // Build 2 crossed translucent volumetric ribbon planes per filament segment
  const subSegs = 4;
  const totalVerts = edges.length * subSegs * 12;
  const rPos = new Float32Array(totalVerts * 3);
  const rCol = new Float32Array(totalVerts * 3);
  const rAcross = new Float32Array(totalVerts);
  let pC = 0;
  let cC = 0;
  let aC = 0;

  const pushTri = (
    ax: number, ay: number, az: number, ca: [number, number, number], aa: number,
    bx: number, by: number, bz: number, cb: [number, number, number], ab: number,
    cx: number, cy: number, cz: number, cc: [number, number, number], ac: number
  ) => {
    rPos[pC++] = ax; rPos[pC++] = ay; rPos[pC++] = az;
    rPos[pC++] = bx; rPos[pC++] = by; rPos[pC++] = bz;
    rPos[pC++] = cx; rPos[pC++] = cy; rPos[pC++] = cz;
    rCol[cC++] = ca[0]; rCol[cC++] = ca[1]; rCol[cC++] = ca[2];
    rCol[cC++] = cb[0]; rCol[cC++] = cb[1]; rCol[cC++] = cb[2];
    rCol[cC++] = cc[0]; rCol[cC++] = cc[1]; rCol[cC++] = cc[2];
    rAcross[aC++] = aa; rAcross[aC++] = ab; rAcross[aC++] = ac;
  };

  for (let e = 0; e < edges.length; e++) {
    const edge = edges[e]!;
    const a = centers[edge[0]!]!;
    const b = centers[edge[1]!]!;
    for (let s = 0; s < subSegs; s++) {
      const t0 = s / subSegs;
      const t1 = (s + 1) / subSegs;
      const x0 = a[0] + (b[0] - a[0]) * t0;
      const y0 = a[1] + (b[1] - a[1]) * t0;
      const z0 = a[2] + (b[2] - a[2]) * t0;
      const x1 = a[0] + (b[0] - a[0]) * t1;
      const y1 = a[1] + (b[1] - a[1]) * t1;
      const z1 = a[2] + (b[2] - a[2]) * t1;

      const n0 = Math.pow(Math.abs(2 * t0 - 1), 1.4);
      const n1 = Math.pow(Math.abs(2 * t1 - 1), 1.4);
      const col0: [number, number, number] = [0.42 + 0.58 * n0, 0.26 + 0.44 * n0, 1.0 - 0.7 * n0];
      const col1: [number, number, number] = [0.42 + 0.58 * n1, 0.26 + 0.44 * n1, 1.0 - 0.7 * n1];

      const dx = x1 - x0;
      const dy = y1 - y0;
      const dz = z1 - z0;
      const len = Math.max(Math.hypot(dx, dy, dz), 1e-4);
      const tx = dx / len;
      const ty = dy / len;
      const tz = dz / len;
      const ux = Math.abs(ty) < 0.88 ? 0 : 1;
      const uy = Math.abs(ty) < 0.88 ? 1 : 0;
      let sAx = ty * 0 - tz * uy;
      let sAy = tz * ux - tx * 0;
      let sAz = tx * uy - ty * ux;
      const sAL = Math.max(Math.hypot(sAx, sAy, sAz), 1e-4);
      sAx /= sAL; sAy /= sAL; sAz /= sAL;
      const sBx = ty * sAz - tz * sAy;
      const sBy = tz * sAx - tx * sAz;
      const sBz = tx * sAy - ty * sAx;

      const w0 = 1.65 + 1.45 * n0;
      const w1 = 1.65 + 1.45 * n1;
      pushTri(
        x0 - sAx * w0, y0 - sAy * w0, z0 - sAz * w0, col0, -1,
        x0 + sAx * w0, y0 + sAy * w0, z0 + sAz * w0, col0, 1,
        x1 + sAx * w1, y1 + sAy * w1, z1 + sAz * w1, col1, 1
      );
      pushTri(
        x0 - sAx * w0, y0 - sAy * w0, z0 - sAz * w0, col0, -1,
        x1 + sAx * w1, y1 + sAy * w1, z1 + sAz * w1, col1, 1,
        x1 - sAx * w1, y1 - sAy * w1, z1 - sAz * w1, col1, -1
      );
      pushTri(
        x0 - sBx * w0, y0 - sBy * w0, z0 - sBz * w0, col0, -1,
        x0 + sBx * w0, y0 + sBy * w0, z0 + sBz * w0, col0, 1,
        x1 + sBx * w1, y1 + sBy * w1, z1 + sBz * w1, col1, 1
      );
      pushTri(
        x0 - sBx * w0, y0 - sBy * w0, z0 - sBz * w0, col0, -1,
        x1 + sBx * w1, y1 + sBy * w1, z1 + sBz * w1, col1, 1,
        x1 - sBx * w1, y1 - sBy * w1, z1 - sBz * w1, col1, -1
      );
    }
  }

  const ribbonGeo = new THREE.BufferGeometry();
  ribbonGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
  ribbonGeo.setAttribute('aColor', new THREE.BufferAttribute(rCol, 3));
  ribbonGeo.setAttribute('aAcross', new THREE.BufferAttribute(rAcross, 1));
  ribbonGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 120);

  return { pointsGeo, ribbonGeo, pointCount };
}

/**
 * Generates Band 2: 3D Local Interstellar Neighborhood / Galactic Nuclear S-Star Cluster.
 */
function buildInterstellarFieldGeometry(isMobile: boolean): {
  geo: THREE.BufferGeometry;
  count: number;
} {
  const count = isMobile ? 3_200 : 6_000;
  const rng = createSeededRng(884210);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const brightness = new Float32Array(count);
  const seeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    // Stratified shell distribution so stars continuously rush past across 5+ orders of magnitude
    const u = rng.next();
    const r = 1.6 + Math.pow(u, 1.35) * 44.0;
    const cosT = rng.range(-1, 1);
    const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
    const phi = rng.range(0, Math.PI * 2);

    positions[o3] = r * sinT * Math.cos(phi);
    positions[o3 + 1] = r * cosT * 0.78;
    positions[o3 + 2] = r * sinT * Math.sin(phi);

    const spectralRoll = rng.next();
    const temp =
      spectralRoll < 0.14
        ? rng.range(13000, 26000)
        : spectralRoll < 0.45
          ? rng.range(6200, 10500)
          : rng.range(3400, 5900);
    const [cr, cg, cb] = temperatureToLinearColor(temp, 1.32);
    colors[o3] = cr;
    colors[o3 + 1] = cg;
    colors[o3 + 2] = cb;

    sizes[i] = spectralRoll < 0.08 ? rng.range(2.6, 4.6) : rng.range(0.95, 2.3);
    brightness[i] = rng.range(0.45, 1.35);
    seeds[i] = rng.next();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 55);
  return { geo, count };
}

/** Creates a crisp hairline circular planetary orbit loop in the XZ plane around the Sun. */
function buildOrbitLoopLine(
  center: THREE.Vector3,
  radius: number,
  colorHex: string,
  opacity: number
): THREE.LineLoop {
  const segs = 128;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    pts.push(
      new THREE.Vector3(
        center.x + Math.cos(th) * radius,
        center.y,
        center.z + Math.sin(th) * radius
      )
    );
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const loop = new THREE.LineLoop(geo, mat);
  loop.renderOrder = 5;
  loop.frustumCulled = false;
  return loop;
}

export class ScaleDiveScene {
  public readonly group: THREE.Group;

  // Band 0: Cosmic Web & Laniakea Supercluster (centered at (0,0,0))
  private readonly webGroup: THREE.Group;
  private readonly webPoints: THREE.Points;
  private readonly webPointsMat: THREE.ShaderMaterial;
  private readonly webRibbons: THREE.Mesh;
  private readonly webRibbonMat: THREE.ShaderMaterial;
  private readonly webPointCount: number;

  // Inner floating-origin anchor (glides smoothly from (0,0,0) -> (16.4,0,0) for Orion Arm Solar System)
  private readonly innerAnchorGroup: THREE.Group;

  // Band 2: Local Interstellar Neighborhood / Galactic Nuclear S-Star Cluster
  private readonly starfieldGroup: THREE.Group;
  private readonly starfieldPoints: THREE.Points;
  private readonly starfieldMat: THREE.ShaderMaterial;
  private readonly starfieldCount: number;

  // Band 3: Procedural Solar System (positioned relative to Earth at local origin (0,0,0))
  private readonly solarGroup: THREE.Group;
  private readonly sunPosLocal = new THREE.Vector3(-12.8, 1.35, -8.4);
  private readonly sunDirNorm = new THREE.Vector3(-12.8, 1.35, -8.4).normalize();
  private readonly sunToSaturnDir = new THREE.Vector3(-23.4, 2.1, 4.8).normalize();
  private readonly sunMesh: THREE.Mesh;
  private readonly sunMat: THREE.ShaderMaterial;
  private readonly sunCoronaMesh: THREE.Mesh;
  private readonly sunCoronaMat: THREE.ShaderMaterial;
  private readonly saturnGroup: THREE.Group;
  private readonly saturnPlanetMesh: THREE.Mesh;
  private readonly saturnPlanetMat: THREE.ShaderMaterial;
  private readonly saturnRingsMesh: THREE.Mesh;
  private readonly saturnRingsMat: THREE.ShaderMaterial;
  private readonly orbitLines: THREE.LineLoop[] = [];
  private readonly innerPlanets: Array<{
    mesh: THREE.Mesh;
    orbitR: number;
    angle: number;
    speed: number;
  }> = [];

  // Band 4: Living Blue Earth + Rayleigh Atmosphere + Orbiting Moon (centered at innerAnchorGroup origin!)
  private readonly earthGroup: THREE.Group;
  private readonly earthMesh: THREE.Mesh;
  private readonly earthMat: THREE.ShaderMaterial;
  private readonly earthAtmoMesh: THREE.Mesh;
  private readonly earthAtmoMat: THREE.ShaderMaterial;
  private readonly moonMesh: THREE.Mesh;
  private readonly moonMat: THREE.ShaderMaterial;

  // Continuous logarithmic dive state
  private target: ScaleDiveTargetId = 'solar-system';
  private logMeters = SCALE_DIVE_MAX_LOG_M;
  private targetLogMeters = SCALE_DIVE_MAX_LOG_M;
  private autoPlaying = false;
  private autoSpeed = 0.72; // powers of 10 per second during cinematic Auto-Dive (~26s full dive)
  private rigState: ScaleDiveRigState = computeScaleDiveRigState(
    SCALE_DIVE_MAX_LOG_M,
    'solar-system'
  );
  private readonly tmpWorldPos = new THREE.Vector3();

  constructor(options: { isMobile: boolean; pixelRatio: number }) {
    this.group = new THREE.Group();
    this.group.visible = false;

    // --- Band 0: Cosmic Web & Laniakea Supercluster ---
    this.webGroup = new THREE.Group();
    const web = buildCosmicWebGeometry(options.isMobile);
    this.webPointCount = web.pointCount;

    this.webPointsMat = new THREE.ShaderMaterial({
      vertexShader: SCALE_WEB_POINTS_VERTEX_SHADER,
      fragmentShader: SCALE_WEB_POINTS_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: options.pixelRatio },
        uOpacity: { value: 1.0 },
        uTime: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.webPoints = new THREE.Points(web.pointsGeo, this.webPointsMat);
    this.webPoints.renderOrder = 3;
    this.webPoints.frustumCulled = false;

    this.webRibbonMat = new THREE.ShaderMaterial({
      vertexShader: SCALE_WEB_RIBBON_VERTEX_SHADER,
      fragmentShader: SCALE_WEB_RIBBON_FRAGMENT_SHADER,
      uniforms: {
        uOpacity: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.webRibbons = new THREE.Mesh(web.ribbonGeo, this.webRibbonMat);
    this.webRibbons.renderOrder = 2;
    this.webRibbons.frustumCulled = false;

    this.webGroup.add(this.webRibbons, this.webPoints);
    this.group.add(this.webGroup);

    // --- Inner Floating-Origin Anchor ---
    this.innerAnchorGroup = new THREE.Group();
    this.group.add(this.innerAnchorGroup);

    // --- Band 2: Local Interstellar Neighborhood / Nuclear Star Cluster ---
    this.starfieldGroup = new THREE.Group();
    const sf = buildInterstellarFieldGeometry(options.isMobile);
    this.starfieldCount = sf.count;
    this.starfieldMat = new THREE.ShaderMaterial({
      vertexShader: SCALE_STARFIELD_VERTEX_SHADER,
      fragmentShader: SCALE_STARFIELD_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: options.pixelRatio },
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
        uIsSgrA: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.starfieldPoints = new THREE.Points(sf.geo, this.starfieldMat);
    this.starfieldPoints.renderOrder = 4;
    this.starfieldPoints.frustumCulled = false;
    this.starfieldGroup.add(this.starfieldPoints);
    this.innerAnchorGroup.add(this.starfieldGroup);

    // --- Band 3: Procedural Solar System (Blazing Sun + Ringed Saturn + Planetary Orbits) ---
    this.solarGroup = new THREE.Group();
    const sphereDetail = options.isMobile ? 4 : 5;

    const sunGeo = new THREE.SphereGeometry(2.35, 36, 28);
    this.sunMat = new THREE.ShaderMaterial({
      vertexShader: SOLAR_PHOTOSPHERE_VERTEX_SHADER,
      fragmentShader: SOLAR_PHOTOSPHERE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uOpacity: { value: 0.0 },
      },
      transparent: true,
      depthWrite: true,
    });
    this.sunMesh = new THREE.Mesh(sunGeo, this.sunMat);
    this.sunMesh.position.copy(this.sunPosLocal);
    this.sunMesh.renderOrder = 7;

    const coronaGeo = new THREE.PlaneGeometry(2.0, 2.0);
    this.sunCoronaMat = new THREE.ShaderMaterial({
      vertexShader: SOLAR_CORONA_VERTEX_SHADER,
      fragmentShader: SOLAR_CORONA_FRAGMENT_SHADER,
      uniforms: {
        uScale: { value: 9.5 },
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sunCoronaMesh = new THREE.Mesh(coronaGeo, this.sunCoronaMat);
    this.sunCoronaMesh.position.copy(this.sunPosLocal);
    this.sunCoronaMesh.renderOrder = 8;
    this.sunCoronaMesh.frustumCulled = false;

    // Heliocentric planetary orbits centered on the Sun (Earth's orbit passes right through local (0,0,0)!)
    const earthOrbitR = Math.hypot(this.sunPosLocal.x, this.sunPosLocal.z);
    const orbitSpecs = [
      { r: earthOrbitR * 0.38, col: '#94a3b8', op: 0.16 }, // Mercury
      { r: earthOrbitR * 0.72, col: '#fcd34d', op: 0.20 }, // Venus
      { r: earthOrbitR, col: '#38bdf8', op: 0.34 },        // Earth (passes through (0,0,0)!)
      { r: earthOrbitR * 1.48, col: '#fb7185', op: 0.18 }, // Mars
      { r: earthOrbitR * 2.15, col: '#fdba74', op: 0.22 }, // Saturn / Outer gas giant
    ];
    for (const spec of orbitSpecs) {
      const loop = buildOrbitLoopLine(
        new THREE.Vector3(this.sunPosLocal.x, 0, this.sunPosLocal.z),
        spec.r,
        spec.col,
        spec.op
      );
      this.orbitLines.push(loop);
      this.solarGroup.add(loop);
    }

    // Subtle inner rocky planets (Venus & Mars accents on their orbits)
    const innerGeo = new THREE.SphereGeometry(0.28, 16, 12);
    const planetDefs = [
      { r: earthOrbitR * 0.72, angle: 0.85, speed: 0.14, col: '#f59e0b', scale: 0.95 },
      { r: earthOrbitR * 1.48, angle: -0.32, speed: 0.06, col: '#ef4444', scale: 0.82 },
    ];
    for (const pd of planetDefs) {
      const [cr, cg, cb] = srgbToLinearColor([
        parseInt(pd.col.slice(1, 3), 16) / 255,
        parseInt(pd.col.slice(3, 5), 16) / 255,
        parseInt(pd.col.slice(5, 7), 16) / 255,
      ]);
      const pMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(cr, cg, cb),
        transparent: true,
        opacity: 0.0,
      });
      const mesh = new THREE.Mesh(innerGeo, pMat);
      mesh.scale.setScalar(pd.scale);
      this.innerPlanets.push({ mesh, orbitR: pd.r, angle: pd.angle, speed: pd.speed });
      this.solarGroup.add(mesh);
    }

    // Procedural Ringed Gas Giant (Saturn with tilted icy Cassini rings!)
    this.saturnGroup = new THREE.Group();
    this.saturnGroup.position.set(10.6, -0.75, -13.2);
    this.saturnGroup.rotation.set(0.42, 0.25, -0.26);

    const saturnGeo = new THREE.SphereGeometry(1.45, 36, 26);
    this.saturnPlanetMat = new THREE.ShaderMaterial({
      vertexShader: SATURN_PLANET_VERTEX_SHADER,
      fragmentShader: SATURN_PLANET_FRAGMENT_SHADER,
      uniforms: {
        uSunDir: { value: this.sunDirNorm.clone() },
        uTime: { value: 0.0 },
        uOpacity: { value: 0.0 },
      },
      transparent: true,
      depthWrite: true,
    });
    this.saturnPlanetMesh = new THREE.Mesh(saturnGeo, this.saturnPlanetMat);
    this.saturnPlanetMesh.renderOrder = 7;

    const ringGeo = new THREE.RingGeometry(1.24, 2.42, 96, 4);
    ringGeo.rotateX(-Math.PI / 2);
    this.saturnRingsMat = new THREE.ShaderMaterial({
      vertexShader: SATURN_RINGS_VERTEX_SHADER,
      fragmentShader: SATURN_RINGS_FRAGMENT_SHADER,
      uniforms: {
        uSunDir: { value: this.sunDirNorm.clone() },
        uPlanetCenter: { value: new THREE.Vector3() },
        uPlanetRadius: { value: 1.45 },
        uOpacity: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.saturnRingsMesh = new THREE.Mesh(ringGeo, this.saturnRingsMat);
    this.saturnRingsMesh.scale.setScalar(1.45);
    this.saturnRingsMesh.renderOrder = 8;
    this.saturnGroup.add(this.saturnPlanetMesh, this.saturnRingsMesh);

    this.solarGroup.add(this.sunMesh, this.sunCoronaMesh, this.saturnGroup);
    this.innerAnchorGroup.add(this.solarGroup);

    // --- Band 4: Living Blue Earth + Rayleigh Atmosphere + Cratered Moon ---
    this.earthGroup = new THREE.Group();

    const earthGeo = new THREE.IcosahedronGeometry(1.0, sphereDetail);
    this.earthMat = new THREE.ShaderMaterial({
      vertexShader: EARTH_SURFACE_VERTEX_SHADER,
      fragmentShader: EARTH_SURFACE_FRAGMENT_SHADER,
      uniforms: {
        uSunDir: { value: this.sunDirNorm.clone() },
        uTime: { value: 0.0 },
        uOpacity: { value: 0.0 },
      },
      transparent: true,
      depthWrite: true,
    });
    this.earthMesh = new THREE.Mesh(earthGeo, this.earthMat);
    this.earthMesh.rotation.z = -0.41; // Earth's authentic 23.4° axial obliquity!
    this.earthMesh.renderOrder = 9;

    const atmoGeo = new THREE.IcosahedronGeometry(1.045, Math.max(3, sphereDetail - 1));
    this.earthAtmoMat = new THREE.ShaderMaterial({
      vertexShader: EARTH_ATMOSPHERE_VERTEX_SHADER,
      fragmentShader: EARTH_ATMOSPHERE_FRAGMENT_SHADER,
      uniforms: {
        uSunDir: { value: this.sunDirNorm.clone() },
        uOpacity: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    this.earthAtmoMesh = new THREE.Mesh(atmoGeo, this.earthAtmoMat);
    this.earthAtmoMesh.renderOrder = 10;

    const moonGeo = new THREE.SphereGeometry(0.26, 24, 18);
    this.moonMat = new THREE.ShaderMaterial({
      vertexShader: MOON_SURFACE_VERTEX_SHADER,
      fragmentShader: MOON_SURFACE_FRAGMENT_SHADER,
      uniforms: {
        uSunDir: { value: this.sunDirNorm.clone() },
        uOpacity: { value: 0.0 },
      },
      transparent: true,
      depthWrite: true,
    });
    this.moonMesh = new THREE.Mesh(moonGeo, this.moonMat);
    this.moonMesh.position.set(2.95, 0.42, 1.35);
    this.moonMesh.renderOrder = 9;

    this.earthGroup.add(this.earthMesh, this.earthAtmoMesh, this.moonMesh);
    this.innerAnchorGroup.add(this.earthGroup);

    this.syncVisuals(0);
  }

  public setPixelRatio(pixelRatio: number): void {
    setNumU(this.webPointsMat, 'uPixelRatio', pixelRatio);
    setNumU(this.starfieldMat, 'uPixelRatio', pixelRatio);
  }

  public getTarget(): ScaleDiveTargetId {
    return this.target;
  }

  public isAutoPlaying(): boolean {
    return this.autoPlaying;
  }

  public setTarget(nextTarget: ScaleDiveTargetId): void {
    this.target = nextTarget;
    const minLog = getScaleDiveMinLogMeters(nextTarget);
    this.targetLogMeters = clamp(this.targetLogMeters, minLog, SCALE_DIVE_MAX_LOG_M);
    this.logMeters = clamp(this.logMeters, minLog, SCALE_DIVE_MAX_LOG_M);
    this.rigState = computeScaleDiveRigState(this.logMeters, this.target);
    this.syncVisuals(0);
  }

  public reset(): void {
    this.logMeters = SCALE_DIVE_MAX_LOG_M;
    this.targetLogMeters = SCALE_DIVE_MAX_LOG_M;
    this.autoPlaying = false;
    this.rigState = computeScaleDiveRigState(this.logMeters, this.target);
    this.syncVisuals(0);
  }

  public setAutoPlay(playing: boolean): void {
    this.autoPlaying = playing;
    if (playing) {
      const minLog = getScaleDiveMinLogMeters(this.target);
      // If user already reached the bottom of the dive, smoothly restart from 100 Mpc!
      if (this.targetLogMeters <= minLog + 0.15) {
        this.logMeters = SCALE_DIVE_MAX_LOG_M;
        this.targetLogMeters = SCALE_DIVE_MAX_LOG_M;
      }
    }
  }

  /** Direct logarithmic jump / scrubber input from the bottom Scale Ruler (0..1). */
  public setProgress(progress: number): void {
    this.autoPlaying = false;
    this.targetLogMeters = diveProgressToLogMeters(progress, this.target);
  }

  /** Smooth wheel / pinch logarithmic scale nudge (positive delta zooms IN toward smaller scales). */
  public nudgeLogMeters(deltaLogM: number): void {
    this.autoPlaying = false;
    const minLog = getScaleDiveMinLogMeters(this.target);
    this.targetLogMeters = clamp(
      this.targetLogMeters - deltaLogM,
      minLog,
      SCALE_DIVE_MAX_LOG_M
    );
  }

  public getRigState(): ScaleDiveRigState {
    return this.rigState;
  }

  public getParticleCount(): number {
    return this.webPointCount + this.starfieldCount;
  }

  public update(dt: number, visualTime: number): ScaleDiveRigState {
    const minLog = getScaleDiveMinLogMeters(this.target);

    if (this.autoPlaying && dt !== 0) {
      this.targetLogMeters = clamp(
        this.targetLogMeters - dt * this.autoSpeed,
        minLog,
        SCALE_DIVE_MAX_LOG_M
      );
      if (dt > 0 && this.targetLogMeters <= minLog + 1e-4) {
        this.autoPlaying = false;
      }
    }

    // Silky exponential damping toward targetLogMeters (even while paused if scrubbing the ruler!)
    const dampStep = Math.min(1, Math.max(Math.abs(dt), 0.016) * 7.5);
    this.logMeters += (this.targetLogMeters - this.logMeters) * dampStep;
    if (Math.abs(this.targetLogMeters - this.logMeters) < 1e-4) {
      this.logMeters = this.targetLogMeters;
    }

    this.rigState = computeScaleDiveRigState(this.logMeters, this.target);
    this.syncVisuals(visualTime);
    return this.rigState;
  }

  private syncVisuals(visualTime: number): void {
    const st = this.rigState;

    // Band 0: Cosmic Web & Laniakea Supercluster
    const showWeb = st.webOpacity > 0.004;
    this.webGroup.visible = showWeb;
    if (showWeb) {
      this.webGroup.scale.setScalar(st.webScale);
      setNumU(this.webPointsMat, 'uOpacity', st.webOpacity);
      setNumU(this.webPointsMat, 'uTime', visualTime);
      setNumU(this.webRibbonMat, 'uOpacity', st.webOpacity);
    }

    // Inner floating-origin anchor smoothly follows the Orion Arm pivot (0 -> 16.4)
    this.innerAnchorGroup.position.set(st.pivotX, 0, 0);

    // Band 2: Local Interstellar Neighborhood / Galactic Nuclear S-Star Cluster
    const showStars = st.interstellarOpacity > 0.004;
    this.starfieldGroup.visible = showStars;
    if (showStars) {
      this.starfieldGroup.scale.setScalar(st.interstellarScale);
      setNumU(this.starfieldMat, 'uOpacity', st.interstellarOpacity);
      setNumU(this.starfieldMat, 'uTime', visualTime);
      setNumU(this.starfieldMat, 'uIsSgrA', st.target === 'sgr-a' ? 1.0 : 0.0);
    }

    // Band 3: Procedural Solar System (Blazing Sun + Ringed Saturn + Orbits)
    const showSolar = st.solarSystemOpacity > 0.004;
    this.solarGroup.visible = showSolar;
    if (showSolar) {
      this.solarGroup.scale.setScalar(st.solarSystemScale);
      setNumU(this.sunMat, 'uOpacity', st.solarSystemOpacity);
      setNumU(this.sunMat, 'uTime', visualTime);
      setNumU(this.sunCoronaMat, 'uOpacity', st.solarSystemOpacity);
      setNumU(this.sunCoronaMat, 'uTime', visualTime);
      setNumU(this.sunCoronaMat, 'uScale', 9.2 * Math.max(0.25, Math.min(2.6, st.solarSystemScale)));

      setNumU(this.saturnPlanetMat, 'uOpacity', st.solarSystemOpacity);
      setNumU(this.saturnPlanetMat, 'uTime', visualTime);
      setNumU(this.saturnRingsMat, 'uOpacity', st.solarSystemOpacity);
      this.saturnPlanetMesh.rotation.y = visualTime * 0.14;

      // Keep Saturn's planet shadow centered accurately in world coordinates as Band 3 scales
      this.innerAnchorGroup.updateMatrixWorld(true);
      this.saturnGroup.getWorldPosition(this.tmpWorldPos);
      (this.saturnRingsMat.uniforms.uPlanetCenter?.value as THREE.Vector3 | undefined)?.copy(
        this.tmpWorldPos
      );
      setNumU(this.saturnRingsMat, 'uPlanetRadius', 1.45 * st.solarSystemScale);

      // Update solar-to-Saturn lighting direction
      (this.saturnPlanetMat.uniforms.uSunDir?.value as THREE.Vector3 | undefined)?.copy(
        this.sunToSaturnDir
      );
      (this.saturnRingsMat.uniforms.uSunDir?.value as THREE.Vector3 | undefined)?.copy(
        this.sunToSaturnDir
      );

      for (const loop of this.orbitLines) {
        const mat = loop.material as THREE.LineBasicMaterial;
        mat.opacity = 0.24 * st.solarSystemOpacity;
      }
      for (const p of this.innerPlanets) {
        const ang = p.angle + visualTime * p.speed;
        p.mesh.position.set(
          this.sunPosLocal.x + Math.cos(ang) * p.orbitR,
          0,
          this.sunPosLocal.z + Math.sin(ang) * p.orbitR
        );
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = st.solarSystemOpacity;
      }
    }

    // Band 4: Living Blue Earth + Rayleigh Atmosphere + Cratered Moon
    const showEarth = st.earthOpacity > 0.004;
    this.earthGroup.visible = showEarth;
    if (showEarth) {
      this.earthGroup.scale.setScalar(st.earthScale);
      this.earthMesh.rotation.y = 0.72 + visualTime * 0.055;
      setNumU(this.earthMat, 'uOpacity', st.earthOpacity);
      setNumU(this.earthMat, 'uTime', visualTime);
      setNumU(this.earthAtmoMat, 'uOpacity', st.earthOpacity);

      const moonAng = 0.42 + visualTime * 0.085;
      this.moonMesh.position.set(
        Math.cos(moonAng) * 3.1,
        Math.sin(moonAng * 0.7) * 0.42,
        Math.sin(moonAng) * 3.1
      );
      // Fade moon gracefully when diving right down onto Earth's 100 km horizon
      const moonFade = st.earthOpacity * clamp((st.logMeters - 5.6) / 1.4, 0, 1);
      this.moonMesh.visible = moonFade > 0.01;
      setNumU(this.moonMat, 'uOpacity', moonFade);
    }
  }

  public dispose(): void {
    this.webPoints.geometry.dispose();
    this.webPointsMat.dispose();
    this.webRibbons.geometry.dispose();
    this.webRibbonMat.dispose();
    this.starfieldPoints.geometry.dispose();
    this.starfieldMat.dispose();
    this.sunMesh.geometry.dispose();
    this.sunMat.dispose();
    this.sunCoronaMesh.geometry.dispose();
    this.sunCoronaMat.dispose();
    this.saturnPlanetMesh.geometry.dispose();
    this.saturnPlanetMat.dispose();
    this.saturnRingsMesh.geometry.dispose();
    this.saturnRingsMat.dispose();
    for (const loop of this.orbitLines) {
      loop.geometry.dispose();
      (loop.material as THREE.Material).dispose();
    }
    const disposedInnerGeo = new Set<THREE.BufferGeometry>();
    for (const p of this.innerPlanets) {
      if (!disposedInnerGeo.has(p.mesh.geometry)) {
        disposedInnerGeo.add(p.mesh.geometry);
        p.mesh.geometry.dispose();
      }
      (p.mesh.material as THREE.Material).dispose();
    }
    this.earthMesh.geometry.dispose();
    this.earthMat.dispose();
    this.earthAtmoMesh.geometry.dispose();
    this.earthAtmoMat.dispose();
    this.moonMesh.geometry.dispose();
    this.moonMat.dispose();
  }
}
