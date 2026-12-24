/**
 * Linear HDR GLSL shaders for the Parallel Universes (Multiverse) Cosmos spectacle:
 *   1. Quantum Inflationary Bulk Sky Dome (velvety #010206 de Sitter backdrop + subtle metric lattice)
 *   2. Distant Background Micro-Universes (deep 3D parallax iridescent jewels)
 *   3. Quantum Entanglement & Decoherence Split Filaments
 *   4. Hero Pocket Universe Bubbles (refracted 3-shell 3D interior parallax, 7 distinct cosmological
 *      archetypes, razor-sharp Fresnel thin-film iridescence, exact analytical sphere-sphere collision
 *      plasma seam + shockwave ripples + lasting CMB Cosmic Bruise)
 *   5. Immersive 360° Interior Universe Dome & Floating 3D Parallax Interior Particles
 */

const MULTIVERSE_NOISE_COMMON = /* glsl */ `
  float mvHash31(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float mvNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = mvHash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = mvHash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = mvHash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = mvHash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = mvHash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = mvHash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = mvHash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = mvHash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);

    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  float mvFbm3(vec3 p) {
    float sum = 0.0;
    float amp = 0.54;
    mat3 rot = mat3(
      0.00,  0.80,  0.60,
     -0.80,  0.36, -0.48,
     -0.60, -0.48,  0.64
    );
    for (int i = 0; i < 3; i++) {
      sum += amp * mvNoise3(p);
      p = rot * p * 2.04 + vec3(9.7, 17.3, 6.1);
      amp *= 0.48;
    }
    return sum;
  }

  float mvRidged3(vec3 p) {
    float n1 = 1.0 - abs(mvNoise3(p) * 2.0 - 1.0);
    float n2 = 1.0 - abs(mvNoise3(p * 2.15 + vec3(5.3, -4.1, 8.7)) * 2.0 - 1.0);
    return n1 * n1 * 0.62 + n2 * n2 * 0.38;
  }

  vec3 mvStarCluster(vec3 dir, float scale, float threshold, vec3 tintA, vec3 tintB, float seed) {
    vec3 p = dir * scale + vec3(seed * 13.1, seed * 7.7, -seed * 5.3);
    vec3 cell = floor(p);
    vec3 local = fract(p) - 0.5;
    float h = mvHash31(cell);
    if (h < threshold) return vec3(0.0);
    vec3 j = (vec3(mvHash31(cell + 17.3), mvHash31(cell + 43.1), mvHash31(cell + 91.7)) - 0.5) * 0.52;
    float d2 = dot(local - j, local - j);
    float mag = (h - threshold) / max(1.0 - threshold, 1e-3);
    vec3 tint = mix(tintA, tintB, mvHash31(cell + 127.9));
    return tint * exp(-d2 * 52.0) * pow(mag, 1.75);
  }

  /*
   * Evaluates a cosmological shell at 3D direction dir (normalized) and depth shellDepth [0..1]
   * for each of the 7 pocket universe archetypes (uType 0..6) in Linear HDR.
   */
  vec3 evalUniverseArchetype(vec3 dir, float shellDepth, float uType, float seed, float time, float branchShift) {
    vec3 q = dir * (2.6 + shellDepth * 3.8) + vec3(seed * 3.1, -seed * 2.3, seed * 1.9);
    float slowT = time * (0.045 + shellDepth * 0.035);
    vec3 col = vec3(0.0);

    // 0: Universe alpha — Home Cosmos (sapphire spiral galaxies, warm golden superclusters, dark dust)
    if (uType < 0.5) {
      float galPlane = exp(-pow((dir.y * 0.85 + dir.x * 0.35) * (3.2 + shellDepth * 1.6), 2.0));
      float neb = mvFbm3(q + vec3(slowT, -slowT * 0.5, 0.0));
      float dust = mvRidged3(q * 1.65 - vec3(slowT * 0.7));
      vec3 sapphire = vec3(0.10, 0.34, 0.96);
      vec3 warmGold = vec3(1.0, 0.66, 0.24);
      vec3 ribbon = mix(sapphire, warmGold, smoothstep(0.38, 0.82, neb) * 0.58) * galPlane * smoothstep(0.28, 0.84, neb);
      ribbon *= (1.0 - 0.68 * smoothstep(0.45, 0.88, dust) * galPlane);

      // Embedded miniature spiral galaxy disks inside the depth shell
      vec3 gAxis = normalize(vec3(0.32, 0.86, -0.40));
      vec3 gRel = dir - gAxis * dot(dir, gAxis);
      float gAngle = atan(gRel.z, gRel.x);
      float gLat = abs(dot(dir, gAxis));
      float spiral = pow(0.5 + 0.5 * cos(2.0 * gAngle - 4.2 * log(1.0 + gLat * 5.0) + slowT * 2.0), 3.0);
      float miniGal = exp(-pow(gLat * 4.5, 2.0)) * spiral * 0.36;

      vec3 stars = mvStarCluster(dir, 14.0 + shellDepth * 14.0, 0.86, vec3(0.56, 0.82, 1.0), vec3(1.0, 0.78, 0.44), seed + shellDepth);
      col = ribbon * 0.72 + mix(sapphire, warmGold, 0.42) * miniGal + stars * (1.25 + shellDepth * 0.65);
    }
    // 1: Universe beta — Primordial CMB Fireball (t=380 kyr, molten-amber & ice-blue acoustic plasma)
    else if (uType < 1.5) {
      float ac1 = mvFbm3(q * 1.35 + vec3(slowT * 1.1, slowT * 0.6, -slowT * 0.4));
      float ac2 = mvFbm3(q * 2.85 - vec3(slowT * 0.9, -slowT * 0.8, slowT * 0.5));
      float acoustic = clamp(ac1 * 0.62 + ac2 * 0.52, 0.0, 1.0);
      vec3 iceBlue = vec3(0.14, 0.48, 0.98);
      vec3 deepAmber = vec3(0.85, 0.22, 0.02);
      vec3 moltenGold = vec3(1.0, 0.68, 0.20);
      vec3 hotPeak = vec3(1.0, 0.92, 0.78);
      vec3 plasma = mix(iceBlue, deepAmber, smoothstep(0.28, 0.56, acoustic));
      plasma = mix(plasma, moltenGold, smoothstep(0.54, 0.78, acoustic));
      plasma = mix(plasma, hotPeak, smoothstep(0.78, 0.95, acoustic) * 0.85);
      col = plasma * (0.42 + 0.78 * pow(acoustic, 1.3));
    }
    // 2: Universe gamma — High-Gravity Starburst (blazing sapphire-white super-galaxies & crimson H-II)
    else if (uType < 2.5) {
      float cloud = mvFbm3(q * 1.25 + vec3(-slowT, slowT * 0.7, 0.0));
      float knots = pow(smoothstep(0.44, 0.88, mvNoise3(q * 2.9 + vec3(slowT * 0.6))), 1.8);
      vec3 superSapphire = vec3(0.24, 0.56, 1.0);
      vec3 crimsonHii = vec3(1.0, 0.09, 0.34);
      vec3 starsA = mvStarCluster(dir, 16.0 + shellDepth * 16.0, 0.80, vec3(0.72, 0.90, 1.0), vec3(1.0, 0.86, 0.64), seed + shellDepth);
      vec3 starsB = mvStarCluster(dir, 9.0 + shellDepth * 8.0, 0.88, vec3(1.0, 0.24, 0.52), vec3(0.48, 0.82, 1.0), seed + 5.1 + shellDepth);
      col = superSapphire * smoothstep(0.32, 0.82, cloud) * 0.62
          + crimsonHii * knots * 1.25
          + starsA * 1.65 + starsB * 1.45;
    }
    // 3: Universe delta — Antimatter Quasar Cosmos (emerald-teal & electric-violet annihilation nebulae + jets)
    else if (uType < 3.5) {
      float n1 = mvFbm3(q * 1.2 + vec3(slowT * 0.8, -slowT * 0.6, slowT * 0.4));
      float ridge = mvRidged3(q * 1.85 - vec3(slowT * 0.5));
      vec3 emerald = vec3(0.03, 0.62, 0.52);
      vec3 violet = vec3(0.56, 0.10, 0.96);
      vec3 cyanFlash = vec3(0.36, 0.96, 1.0);

      // Bipolar relativistic micro-quasar jet cones along tilted axis
      vec3 jetAxis = normalize(vec3(0.45, 0.82, 0.35));
      float jetAlign = abs(dot(dir, jetAxis));
      float jetBeam = pow(smoothstep(0.92, 0.998, jetAlign), 2.4) * (0.65 + 0.35 * sin(shellDepth * 18.0 - time * 4.5));

      vec3 neb = mix(emerald, violet, smoothstep(0.32, 0.76, n1)) * pow(ridge, 1.4) * 0.88;
      vec3 stars = mvStarCluster(dir, 15.0 + shellDepth * 12.0, 0.87, cyanFlash, vec3(0.92, 0.48, 1.0), seed + shellDepth);
      col = neb + mix(cyanFlash, violet, 0.35) * jetBeam * 2.1 + stars * 1.35;
    }
    // 4: Universe epsilon — Dark Energy Void (sparse haunting deep-crimson redshifted lone galaxies)
    else if (uType < 4.5) {
      float stretch = mvFbm3(q * vec3(1.4, 0.8, 1.4) + vec3(0.0, slowT * 0.4, 0.0));
      vec3 voidMist = vec3(0.18, 0.014, 0.024) * smoothstep(0.48, 0.88, stretch) * 0.45;
      vec3 redGal = mvStarCluster(dir, 10.0 + shellDepth * 8.0, 0.925, vec3(1.0, 0.16, 0.08), vec3(0.95, 0.38, 0.14), seed + shellDepth);
      vec3 faintDots = mvStarCluster(dir, 20.0 + shellDepth * 10.0, 0.955, vec3(0.85, 0.22, 0.12), vec3(1.0, 0.48, 0.24), seed + 9.2 + shellDepth);
      col = voidMist + redGal * 1.75 + faintDots * 0.95;
    }
    // 5: Universe zeta — Black Hole Cosmos (dark obsidian studded with gleaming golden Einstein rings)
    else if (uType < 5.5) {
      vec3 p = dir * (6.2 + shellDepth * 4.4) + vec3(seed * 4.1, -seed * 2.7, seed * 1.7);
      vec3 cell = floor(p);
      vec3 local = fract(p) - 0.5;
      float h = mvHash31(cell);
      vec3 ringCol = vec3(0.0);
      if (h > 0.72) {
        vec3 j = (vec3(mvHash31(cell + 13.7), mvHash31(cell + 29.1), mvHash31(cell + 61.3)) - 0.5) * 0.34;
        float dist = length(local - j);
        float ringR = 0.14 + 0.07 * mvHash31(cell + 83.2);
        float einstein = exp(-pow((dist - ringR) / 0.024, 2.0));
        float shadow = smoothstep(ringR * 0.62, ringR * 0.96, dist);
        ringCol = vec3(1.0, 0.68, 0.24) * einstein * 1.85 * shadow;
      }
      vec3 subtleMist = vec3(0.025, 0.028, 0.048) * mvFbm3(q * 1.4);
      vec3 stars = mvStarCluster(dir, 18.0 + shellDepth * 12.0, 0.92, vec3(1.0, 0.84, 0.58), vec3(0.66, 0.80, 1.0), seed + shellDepth);
      col = subtleMist + ringCol + stars * 0.85;
    }
    // 6: Universe eta — Golden Filament Web (intricate IllustrisTNG luminous golden-cream web)
    else {
      float web1 = mvRidged3(q * 1.45 + vec3(slowT * 0.3));
      float web2 = mvRidged3(q * 2.85 - vec3(slowT * 0.25));
      float fil = pow(clamp(web1 * 0.65 + web2 * 0.50, 0.0, 1.0), 3.4);
      float nodes = pow(smoothstep(0.64, 0.94, web1 * web2 * 1.35), 2.0);
      vec3 webGold = vec3(1.0, 0.68, 0.22);
      vec3 webViolet = vec3(0.32, 0.26, 0.78);
      vec3 webCream = vec3(1.0, 0.92, 0.74);
      vec3 stars = mvStarCluster(dir, 16.0 + shellDepth * 12.0, 0.88, webCream, webGold, seed + shellDepth);
      col = mix(webViolet, webGold, smoothstep(0.18, 0.75, fil)) * fil * 1.35
          + webCream * nodes * 1.95
          + stars * 0.95;
    }

    // Everett Many-Worlds branch tint shift (-1 = warm sapphire-gold, +1 = crimson-violet)
    if (abs(branchShift) > 0.01) {
      vec3 branchA = col * vec3(0.86, 1.02, 1.24) + vec3(0.06, 0.04, 0.01) * length(col);
      vec3 branchB = col * vec3(1.32, 0.56, 1.18) + vec3(0.08, 0.01, 0.06) * length(col);
      col = branchShift < 0.0
        ? mix(col, branchA, clamp(-branchShift, 0.0, 1.0))
        : mix(col, branchB, clamp(branchShift, 0.0, 1.0));
    }

    return col;
  }
`;

export const BULK_SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const BULK_SKY_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uMobileProfile;

  varying vec3 vWorldDir;

  ${MULTIVERSE_NOISE_COMMON}

  void main() {
    vec3 ray = normalize(vWorldDir);

    // Velvety obsidian-indigo quantum vacuum (#010206 -> #050814)
    float elev = abs(ray.y);
    vec3 col = mix(vec3(0.0020, 0.0036, 0.0105), vec3(0.0005, 0.0008, 0.0028), smoothstep(0.0, 0.85, elev));

    // Ultra-subtle slow-drifting dark-gold & deep-indigo quantum fluctuation wisps
    float t = uTime * 0.018;
    float w1 = mvFbm3(ray * 2.4 + vec3(t, -t * 0.6, t * 0.4));
    float w2 = mvRidged3(ray * 4.2 - vec3(t * 0.5, t * 0.4, -t * 0.3));
    float wisp = smoothstep(0.42, 0.88, w1) * (0.35 + 0.65 * w2);
    vec3 indigoWisp = vec3(0.009, 0.014, 0.046);
    vec3 goldWisp = vec3(0.032, 0.020, 0.006);
    col += mix(indigoWisp, goldWisp, smoothstep(0.50, 0.86, w2) * 0.48) * wisp * 0.82;

    // Whisper-subtle curved de Sitter spacetime metric lattice near equatorial bulk
    float lat = asin(clamp(ray.y, -1.0, 1.0));
    float lon = atan(ray.z, ray.x);
    float warp = (w1 - 0.5) * 0.24;
    float gridLon = abs(fract((lon / 3.14159265) * 12.0 + warp) - 0.5);
    float gridLat = abs(fract((lat / 1.5707963) * 8.0 - warp * 0.7) - 0.5);
    float lineMask = max(smoothstep(0.014, 0.0, gridLon), smoothstep(0.014, 0.0, gridLat));
    float eqFade = exp(-pow(ray.y * 2.2, 2.0));
    col += vec3(0.012, 0.026, 0.056) * lineMask * eqFade * (uMobileProfile > 0.5 ? 0.16 : 0.24);

    // Faint distant micro-bubbles glittering at cosmic infinity
    vec3 infStars = mvStarCluster(ray, 115.0, 0.962, vec3(0.58, 0.82, 1.0), vec3(1.0, 0.82, 0.54), 4.2);
    col += infStars * 0.55;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const DISTANT_BUBBLES_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;

  void main() {
    vec3 pos = position;
    pos.y += sin(uTime * 0.22 + aPhase) * 0.45;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float dist = max(-mvPos.z, 6.0);
    float pulse = 0.78 + 0.22 * sin(uTime * 0.55 + aPhase * 2.1);
    vColor = aColor;
    vPhase = aPhase;
    vAlpha = clamp(1.35 - dist / 210.0, 0.18, 0.92) * pulse * uOpacity;

    gl_PointSize = clamp(aSize * uPixelRatio * (150.0 / dist), 2.0, 14.0 * uPixelRatio);
  }
`;

export const DISTANT_BUBBLES_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Tiny luminous jewel-like distant pocket universe (dark crystal core + sharp iridescent Fresnel ring)
    float rNorm = d * 2.0;
    float rim = exp(-pow((rNorm - 0.76) / 0.15, 2.0));
    float core = exp(-rNorm * rNorm * 5.2) * 0.45;
    vec3 irid = 0.5 + 0.5 * cos(6.28318 * (0.45 * rNorm + vPhase * 0.15 + vec3(0.0, 0.28, 0.58)));
    vec3 col = vColor * core + mix(vColor, irid, 0.52) * rim * 1.15;
    float alpha = (core * 0.55 + rim * 0.92) * smoothstep(1.0, 0.78, rNorm) * vAlpha;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col * alpha, clamp(alpha, 0.0, 1.0));
  }
`;

export const ENTANGLEMENT_FILAMENT_VERTEX_SHADER = /* glsl */ `
  attribute float aProgress;
  attribute float aSeed;

  uniform float uTime;
  uniform float uEnergy;
  uniform float uIntensity;

  varying float vProgress;
  varying float vSeed;
  varying float vEnergy;

  void main() {
    vProgress = aProgress;
    vSeed = aSeed;
    vEnergy = uEnergy * uIntensity;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const ENTANGLEMENT_FILAMENT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;

  varying float vProgress;
  varying float vSeed;
  varying float vEnergy;

  void main() {
    float endFade = sin(clamp(vProgress, 0.0, 1.0) * 3.14159265);
    float packetA = exp(-pow(fract(vProgress - uTime * 0.24 + vSeed) - 0.5, 2.0) * 28.0);
    float packetB = exp(-pow(fract(vProgress + uTime * 0.17 + vSeed * 1.7) - 0.5, 2.0) * 36.0);
    float shimmer = 0.22 + 0.85 * packetA + 0.55 * packetB;
    vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(vProgress * 6.28318 - uTime * 1.4 + vSeed * 4.0));
    float alpha = endFade * shimmer * vEnergy;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col * alpha * 1.35, clamp(alpha, 0.0, 0.95));
  }
`;

export const POCKET_UNIVERSE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSplitStretch;
  uniform vec3 uSplitAxis;
  uniform float uSplitShimmer;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;

  void main() {
    vec3 pos = position;

    // Smooth liquid-spacetime elongation during Everett Many-Worlds Quantum Split
    if (uSplitStretch > 0.002) {
      vec3 ax = normalize(uSplitAxis);
      float along = dot(pos, ax);
      vec3 perp = pos - ax * along;
      float pinch = 1.0 - 0.26 * uSplitStretch * exp(-along * along * 6.0);
      float ripple = sin(along * 9.0 - uTime * 7.5) * 0.032 * uSplitShimmer;
      pos = ax * (along * (1.0 + uSplitStretch * 0.58)) + perp * (pinch + ripple);
    }

    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vLocalPos = normalize(position);
    vWorldNormal = normalize(mat3(modelMatrix) * normalize(pos));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const POCKET_UNIVERSE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uUniverseType;
  uniform float uSeed;
  uniform float uRadius;
  uniform vec3 uCenter;
  uniform vec3 uRimTint;
  uniform float uHover;
  uniform float uOpacity;
  uniform float uBranchShift;

  // Event 1: Coleman-De Luccia Sphere-Sphere Collision Seam + Shockwave + CMB Cosmic Bruise
  uniform vec3 uColliderCenter;
  uniform float uColliderRadius;
  uniform float uCollisionActive;
  uniform float uCollisionShockTime;
  uniform vec3 uBruiseDir;
  uniform float uBruiseStrength;

  // Event 3: Quantum Split membrane shimmer
  uniform float uSplitShimmer;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;

  ${MULTIVERSE_NOISE_COMMON}

  void main() {
    if (uOpacity <= 0.004) discard;

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float NdotV = clamp(dot(N, V), 0.0, 1.0);

    // 1. Crystal-clear refracted interior parallax ray (index of refraction 1.07 -> subtle lens curvature)
    vec3 rd = normalize(refract(-V, N, 1.0 / 1.07));
    vec3 localEntry = (vWorldPos - uCenter) / max(uRadius, 0.05);

    // Slowly rotate interior universe uniquely per seed
    float rotA = uTime * (0.04 + 0.012 * fract(uSeed * 0.37)) + uSeed * 1.3;
    float cR = cos(rotA);
    float sR = sin(rotA);
    mat2 spinXZ = mat2(cR, -sR, sR, cR);

    // Evaluate 3 nested spherical parallax depth shells (r = 0.82, 0.56, 0.30) along refracted ray
    // Chord length through unit sphere from surface entry along rd: L = -2 * dot(localEntry, rd)
    float chord = max(-2.0 * dot(localEntry, rd), 0.08);
    vec3 pOuter = localEntry + rd * (chord * 0.16);
    vec3 pMid = localEntry + rd * (chord * 0.44);
    vec3 pDeep = localEntry + rd * (chord * 0.76);

    vec3 dOuter = normalize(pOuter);
    vec3 dMid = normalize(pMid);
    vec3 dDeep = normalize(pDeep);
    dOuter.xz = spinXZ * dOuter.xz;
    dMid.xz = spinXZ * dMid.xz;
    dDeep.xz = spinXZ * dDeep.xz;

    vec3 shellOuter = evalUniverseArchetype(dOuter, 0.18, uUniverseType, uSeed, uTime, uBranchShift);
    vec3 shellMid = evalUniverseArchetype(dMid, 0.56, uUniverseType, uSeed + 1.7, uTime, uBranchShift);
    vec3 shellDeep = evalUniverseArchetype(dDeep, 0.88, uUniverseType, uSeed + 3.4, uTime, uBranchShift);

    // Central volumetric core glow inside the pocket universe
    float impactSq = dot(localEntry, localEntry) - pow(dot(localEntry, rd), 2.0);
    float coreProx = exp(-max(impactSq, 0.0) * 6.5);
    vec3 coreGlow = mix(uRimTint, vec3(1.0, 0.90, 0.72), 0.45) * coreProx * 0.32;

    // Combine deep cosmic interior (deepest near center, crystal-clear glass depth)
    vec3 interiorCol =
      vec3(0.0025, 0.004, 0.009) +
      shellOuter * 0.42 +
      shellMid * 0.58 +
      shellDeep * 0.72 +
      coreGlow;

    // 2. Lasting CMB Cosmic Bruise imprinted on interior sky after Coleman-De Luccia collision
    if (uBruiseStrength > 0.005) {
      float cosBruise = dot(normalize(vLocalPos), normalize(uBruiseDir));
      float bruiseRing = exp(-pow((cosBruise - 0.78) / 0.052, 2.0));
      float bruiseInner = smoothstep(0.68, 0.96, cosBruise) * 0.24;
      vec3 bruiseCol = mix(vec3(0.28, 0.78, 1.0), vec3(1.0, 0.72, 0.26), smoothstep(0.74, 0.84, cosBruise));
      interiorCol += bruiseCol * (bruiseRing * 1.15 + bruiseInner) * uBruiseStrength;
    }

    // 3. Physically inspired Fresnel thin-film relativistic horizon membrane (strictly on grazing rim)
    float fresnel = pow(1.0 - NdotV, 3.6);
    float ripplePhase = sin(vLocalPos.y * 14.0 - uTime * 1.35 + mvNoise3(vLocalPos * 4.5 + uTime * 0.15) * 4.0);
    float filmThickness = 1.65 + 0.18 * ripplePhase + 0.25 * uSplitShimmer;
    vec3 irid = 0.5 + 0.5 * cos(6.28318 * (filmThickness * NdotV + vec3(0.0, 0.28, 0.58)));
    // Restrained pearlescent gold / ice-cyan / soft rose-violet tint (zero neon kaleidoscope)
    vec3 pearlRim = mix(uRimTint, irid * vec3(1.0, 0.88, 0.96), 0.46);
    float rimIntensity = fresnel * (1.28 + 0.55 * uHover + 0.65 * uSplitShimmer) * (0.86 + 0.14 * ripplePhase);
    vec3 rimGlow = pearlRim * rimIntensity;

    // Subtle specular de Sitter glint
    vec3 keyLight = normalize(vec3(0.55, 0.72, 0.42));
    vec3 halfVec = normalize(keyLight + V);
    float spec = pow(max(dot(N, halfVec), 0.0), 48.0) * (0.28 + 0.22 * fresnel);
    rimGlow += vec3(0.95, 0.97, 1.0) * spec;

    // 4. Exact Analytical Sphere-Sphere Phase-Transition Intersection Seam + Shockwave Ripples
    vec3 collisionGlow = vec3(0.0);
    if (uCollisionActive > 0.005 && uColliderRadius > 0.05) {
      float distToOther = length(vWorldPos - uColliderCenter);
      float seamDist = abs(distToOther - uColliderRadius);
      // Blazing HDR white-gold / electric-cyan plasma ring right at exact sphere-sphere intersection
      float seamCore = exp(-pow(seamDist / 0.14, 2.0));
      float seamHalo = exp(-pow(seamDist / 0.58, 2.0));
      float plasmaTurb = 0.68 + 0.32 * mvNoise3(vWorldPos * 3.4 - vec3(0.0, uTime * 3.2, 0.0));
      vec3 seamCol = mix(vec3(0.32, 0.88, 1.0), vec3(1.0, 0.92, 0.72), seamCore);
      collisionGlow += seamCol * (seamCore * 4.2 + seamHalo * 1.15) * plasmaTurb * uCollisionActive;

      // Concentric phase-transition shockwave ripples radiating outward across membrane
      if (uCollisionShockTime > 0.0) {
        float waveR = uColliderRadius + uCollisionShockTime * 4.4;
        float waveEnv = exp(-uCollisionShockTime * 0.78);
        float rippleA = exp(-pow((distToOther - waveR) / 0.34, 2.0));
        float rippleB = exp(-pow((distToOther - max(waveR - 1.15, uColliderRadius)) / 0.45, 2.0)) * 0.55;
        collisionGlow += vec3(0.45, 0.86, 1.0) * (rippleA + rippleB) * waveEnv * 1.65 * uCollisionActive;
      }
    }

    // Quantum split shimmering phase-decoherence halo
    if (uSplitShimmer > 0.01) {
      float splitNoise = mvRidged3(vLocalPos * 5.2 + vec3(uTime * 1.4, -uTime * 0.9, 0.0));
      rimGlow += vec3(0.58, 0.88, 1.0) * splitNoise * (0.28 + 0.95 * fresnel) * uSplitShimmer;
    }

    // Center stays crystal-clear glass jewel (alpha ~0.92); grazing rim is crisp luminous membrane
    vec3 finalRgb = interiorCol * (1.0 - 0.25 * fresnel) + rimGlow + collisionGlow;
    float finalAlpha = clamp(mix(0.92, 1.0, fresnel) * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(finalRgb, finalAlpha);
  }
`;

export const INTERIOR_UNIVERSE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;

  void main() {
    vDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const INTERIOR_UNIVERSE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uUniverseType;
  uniform float uSeed;
  uniform float uBranchShift;
  uniform vec3 uBruiseDir;
  uniform float uBruiseStrength;
  uniform float uOpacity;

  varying vec3 vDir;

  ${MULTIVERSE_NOISE_COMMON}

  void main() {
    if (uOpacity <= 0.004) discard;
    vec3 dir = normalize(vDir);

    vec3 nearShell = evalUniverseArchetype(dir, 0.25, uUniverseType, uSeed, uTime, uBranchShift);
    vec3 farShell = evalUniverseArchetype(dir, 0.82, uUniverseType, uSeed + 2.9, uTime, uBranchShift);
    vec3 col = vec3(0.0015, 0.0025, 0.0065) + nearShell * 0.56 + farShell * 0.78;

    // Ghostly translucent neighboring parallel universes faintly visible beyond cosmic horizon
    vec3 nDirA = normalize(vec3(0.68, 0.28, -0.68));
    vec3 nDirB = normalize(vec3(-0.74, -0.18, -0.65));
    vec3 nDirC = normalize(vec3(0.18, 0.62, 0.76));
    for (int k = 0; k < 3; k++) {
      vec3 nd = k == 0 ? nDirA : (k == 1 ? nDirB : nDirC);
      float rad = k == 0 ? 0.16 : (k == 1 ? 0.13 : 0.11);
      float angDist = acos(clamp(dot(dir, nd), -1.0, 1.0));
      if (angDist < rad * 1.4) {
        float rn = angDist / rad;
        float ghostRim = exp(-pow((rn - 0.94) / 0.075, 2.0)) * 0.26;
        float ghostFill = smoothstep(1.02, 0.25, rn) * 0.045;
        vec3 gTint = k == 0
          ? vec3(0.32, 0.82, 0.96)
          : (k == 1 ? vec3(1.0, 0.64, 0.28) : vec3(0.76, 0.42, 1.0));
        col += gTint * (ghostRim + ghostFill);
      }
    }

    // Visible CMB Cosmic Bruise across the interior sky if this universe collided
    if (uBruiseStrength > 0.005) {
      float cosBruise = dot(dir, normalize(uBruiseDir));
      float bruiseRing = exp(-pow((cosBruise - 0.82) / 0.036, 2.0));
      float bruiseGlow = smoothstep(0.72, 0.95, cosBruise) * 0.14;
      vec3 bruiseCol = mix(vec3(0.34, 0.82, 1.0), vec3(1.0, 0.74, 0.28), smoothstep(0.78, 0.86, cosBruise));
      col += bruiseCol * (bruiseRing * 1.1 + bruiseGlow) * uBruiseStrength;
    }

    gl_FragColor = vec4(col * uOpacity, uOpacity);
  }
`;

export const INTERIOR_PARTICLES_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform float uExpansionRate;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float drift = 1.0 + sin(uTime * 0.18 + aPhase) * 0.04 * uExpansionRate;
    vec3 pos = position * drift;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float dist = max(-mvPos.z, 2.0);
    float twinkle = 0.82 + 0.18 * sin(uTime * 1.8 + aPhase * 3.1);
    vColor = aColor;
    vAlpha = clamp(1.35 - dist / 145.0, 0.15, 1.0) * twinkle * uOpacity;

    gl_PointSize = clamp(aSize * uPixelRatio * (110.0 / dist), 1.4, 12.0 * uPixelRatio);
  }
`;

export const INTERIOR_PARTICLES_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float core = exp(-d * d * 42.0);
    float halo = exp(-d * d * 10.5) * 0.42;
    float intensity = (core * 1.55 + halo) * smoothstep(0.5, 0.14, d) * vAlpha;
    if (intensity < 0.004) discard;
    gl_FragColor = vec4(vColor * min(intensity, 2.0), clamp(intensity, 0.0, 1.0));
  }
`;
