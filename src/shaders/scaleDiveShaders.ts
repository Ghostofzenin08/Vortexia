/**
 * Linear AgX HDR GLSL shaders for Seamless Powers of 10 Cosmic Scale Dive:
 *   - Band 0: Cosmic Web & Laniakea Supercluster Galaxies + Translucent Filament Ribbons
 *   - Band 2: Local Interstellar Neighborhood / Galactic Nuclear S-Star Cluster
 *   - Band 3: Blazing Procedural Sun + Volumetric Corona, Ringed Gas Giant (Saturn + Cassini Rings)
 *   - Band 4: Living Blue Earth (Continents, Oceans, Clouds, Night City Lights, Rayleigh Halo) + Moon
 */

const DIVE_NOISE_GLSL = /* glsl */ `
  float hash31(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);

    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  float fbm3(vec3 p) {
    float sum = 0.0;
    float amp = 0.52;
    mat3 rot = mat3(
      0.00,  0.80,  0.60,
     -0.80,  0.36, -0.48,
     -0.60, -0.48,  0.64
    );
    for (int i = 0; i < 5; i++) {
      sum += amp * noise3(p);
      p = rot * p * 2.04 + vec3(9.1, 17.3, 6.7);
      amp *= 0.49;
    }
    return sum;
  }
`;

// --- Band 0: Cosmic Web & Laniakea Supercluster Points ---

export const SCALE_WEB_POINTS_VERTEX_SHADER = /* glsl */ `
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform float uTime;

  attribute vec3 aColor;
  attribute float aSize;
  attribute float aBrightness;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float dist = max(-mvPos.z, 1.0);
    // Softly dissolve galaxies passing right beside the camera lens during exponential zoom
    float nearFade = smoothstep(4.0, 26.0, dist);
    float pulse = 0.94 + 0.06 * sin(uTime * 0.9 + position.x * 0.17 + position.z * 0.13);

    vColor = aColor * aBrightness * pulse;
    vAlpha = uOpacity * nearFade;
    gl_PointSize = clamp((aSize * uPixelRatio * 145.0) / dist, 1.0, 24.0);
  }
`;

export const SCALE_WEB_POINTS_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.004) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;

    float core = exp(-d2 * 28.0);
    float halo = exp(-d2 * 7.2) * 0.36;
    float intensity = (core + halo) * vAlpha;

    gl_FragColor = vec4(vColor * intensity, clamp(intensity, 0.0, 1.0));
  }
`;

// --- Band 0: Cosmic Web Translucent 3D Filament Ribbons ---

export const SCALE_WEB_RIBBON_VERTEX_SHADER = /* glsl */ `
  uniform float uOpacity;
  attribute vec3 aColor;
  attribute float aAcross;

  varying vec3 vColor;
  varying float vAcross;
  varying float vAlpha;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float dist = max(-mvPos.z, 1.0);
    float nearFade = smoothstep(8.0, 42.0, dist);

    vColor = aColor;
    vAcross = aAcross;
    vAlpha = uOpacity * nearFade;
  }
`;

export const SCALE_WEB_RIBBON_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAcross;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.004) discard;
    float radial = exp(-vAcross * vAcross * 3.8);
    float alpha = radial * vAlpha * 0.155;
    if (alpha < 0.002) discard;

    gl_FragColor = vec4(vColor * alpha * 1.45, alpha);
  }
`;

// --- Band 2: Local Interstellar Neighborhood / Galactic Center S-Star Cluster ---

export const SCALE_STARFIELD_VERTEX_SHADER = /* glsl */ `
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uIsSgrA;

  attribute vec3 aColor;
  attribute float aSize;
  attribute float aBrightness;
  attribute float aSeed;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    // Gentle orbital swirl for Galactic Center S-stars when diving toward Sgr A*
    if (uIsSgrA > 0.5) {
      float r = max(length(p.xz), 0.35);
      float ang = uTime * (0.45 / pow(r, 0.72)) * (aSeed > 0.5 ? 1.0 : -1.0);
      float c = cos(ang);
      float s = sin(ang);
      p.xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c);
    }

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float dist = max(-mvPos.z, 0.5);
    float nearFade = smoothstep(1.2, 7.5, dist);
    float twinkle = 0.88 + 0.12 * sin(uTime * 2.4 + aSeed * 43.0);

    vec3 sgrATint = mix(vec3(1.0, 0.82, 0.52), vec3(0.75, 0.90, 1.0), aSeed);
    vec3 col = mix(aColor, sgrATint, uIsSgrA * 0.65);

    vColor = col * aBrightness * twinkle;
    vAlpha = uOpacity * nearFade;
    gl_PointSize = clamp((aSize * uPixelRatio * 42.0) / dist, 1.2, 22.0);
  }
`;

export const SCALE_STARFIELD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.004) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;

    float core = exp(-d2 * 36.0);
    float halo = exp(-d2 * 8.5) * 0.34;
    // Crisp subtle 4-point diffraction glint on bright neighborhood stars
    float spike =
      exp(-abs(uv.x) * 34.0) * exp(-abs(uv.y) * 5.2) +
      exp(-abs(uv.y) * 34.0) * exp(-abs(uv.x) * 5.2);
    float intensity = (core + halo + spike * 0.14) * vAlpha;

    gl_FragColor = vec4(vColor * intensity, clamp(intensity, 0.0, 1.0));
  }
`;

// --- Band 3: Blazing Procedural Sun Photosphere & Volumetric Corona ---

export const SOLAR_PHOTOSPHERE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vNormalObj = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normalize(position));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SOLAR_PHOTOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uOpacity;

  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  ${DIVE_NOISE_GLSL}

  void main() {
    if (uOpacity <= 0.004) discard;

    vec3 dir = normalize(vNormalObj);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(normalize(vNormalWorld), viewDir), 0.0, 1.0);

    float gran = fbm3(dir * 6.5 + vec3(uTime * 0.16, -uTime * 0.11, uTime * 0.09));
    float fine = noise3(dir * 18.0 - vec3(uTime * 0.35, uTime * 0.24, 0.0));
    float spot = smoothstep(0.68, 0.84, fbm3(dir * 2.9 + vec3(4.2, 1.7, -3.1)));

    float heat = clamp(gran * 0.72 + fine * 0.28 - spot * 0.34, 0.0, 1.2);

    vec3 deepAmber = vec3(1.15, 0.28, 0.02);
    vec3 solarGold = vec3(2.45, 1.28, 0.24);
    vec3 blazingWhite = vec3(4.4, 3.65, 2.35);

    vec3 col = mix(deepAmber, solarGold, smoothstep(0.18, 0.62, heat));
    col = mix(col, blazingWhite, smoothstep(0.55, 0.96, heat));

    // Limb darkening + fiery chromospheric rim
    float limb = pow(ndv, 0.36);
    float rim = pow(1.0 - ndv, 2.8) * 1.45;
    col = col * (0.58 + 0.52 * limb) + vec3(2.1, 0.75, 0.14) * rim;

    gl_FragColor = vec4(col * uOpacity, uOpacity);
  }
`;

export const SOLAR_CORONA_VERTEX_SHADER = /* glsl */ `
  uniform float uScale;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 mvOrigin = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mvOrigin.xy += position.xy * uScale;
    gl_Position = projectionMatrix * mvOrigin;
  }
`;

export const SOLAR_CORONA_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uOpacity;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    if (uOpacity <= 0.004) discard;
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);
    float streamers =
      0.80 +
      0.14 * sin(ang * 7.0 + uTime * 0.28) +
      0.08 * cos(ang * 13.0 - uTime * 0.42);

    float inner = exp(-r * r * 14.0) * 2.4;
    float outer = exp(-r * 3.8) * 0.95 * streamers;
    float horizFlare = exp(-abs(p.y) * 24.0) * exp(-abs(p.x) * 2.2) * 0.55;
    float edgeFade = smoothstep(1.0, 0.55, r);

    vec3 col =
      vec3(3.2, 2.35, 1.25) * inner +
      vec3(1.65, 0.72, 0.16) * outer +
      vec3(1.4, 1.05, 0.55) * horizFlare;
    col *= edgeFade * uOpacity;

    float luma = max(col.r, max(col.g, col.b));
    if (luma < 0.003) discard;
    gl_FragColor = vec4(col, clamp(luma, 0.0, 1.0));
  }
`;

// --- Band 3: Procedural Ringed Gas Giant (Saturn) & Translucent Cassini Rings ---

export const SATURN_PLANET_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vNormalObj = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normalize(position));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SATURN_PLANET_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uOpacity;

  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  ${DIVE_NOISE_GLSL}

  void main() {
    if (uOpacity <= 0.004) discard;

    vec3 dir = normalize(vNormalObj);
    vec3 nWorld = normalize(vNormalWorld);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 sunDir = normalize(uSunDir);

    // Banded Jovian/Saturnian atmospheric belts with swirling zonal jets
    float lat = dir.y;
    float jet = fbm3(vec3(dir.x * 2.4 + uTime * 0.03, lat * 12.0, dir.z * 2.4));
    float bands = sin(lat * 26.0 + jet * 3.8) * 0.5 + 0.5;
    float fineBands = sin(lat * 58.0 - jet * 2.2) * 0.5 + 0.5;

    vec3 creamGold = vec3(0.84, 0.72, 0.48);
    vec3 warmOchre = vec3(0.56, 0.40, 0.22);
    vec3 paleIvory = vec3(0.95, 0.88, 0.72);
    vec3 polarSlate = vec3(0.30, 0.36, 0.42);

    vec3 albedo = mix(warmOchre, creamGold, bands);
    albedo = mix(albedo, paleIvory, fineBands * 0.36 * (1.0 - abs(lat)));
    albedo = mix(albedo, polarSlate, smoothstep(0.72, 0.96, abs(lat)) * 0.65);

    float ndl = dot(nWorld, sunDir);
    float diffuse = smoothstep(-0.14, 0.75, ndl);
    float rim = pow(1.0 - clamp(dot(nWorld, viewDir), 0.0, 1.0), 3.0) * smoothstep(-0.1, 0.5, ndl);

    vec3 col = albedo * (0.045 + 1.18 * diffuse) + vec3(0.95, 0.82, 0.56) * rim * 0.38;
    gl_FragColor = vec4(col * uOpacity, uOpacity);
  }
`;

export const SATURN_RINGS_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    vLocalPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SATURN_RINGS_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uSunDir;
  uniform vec3 uPlanetCenter;
  uniform float uPlanetRadius;
  uniform float uOpacity;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    if (uOpacity <= 0.004) discard;
    float r = length(vLocalPos.xz);
    if (r < 1.24 || r > 2.42) discard;

    // Normalize radial coordinate across C, B, Cassini Division, and A rings
    float u = (r - 1.24) / (2.42 - 1.24);
    float ringlets =
      0.55 +
      0.26 * sin(u * 135.0) +
      0.14 * sin(u * 290.0 + 1.4) +
      0.08 * cos(u * 480.0);

    // Ring optical depth profile: translucent C ring, bright dense B ring, sharp Cassini gap, crisp A ring
    float cRing = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.22, 0.27, u)) * 0.34;
    float bRing = smoothstep(0.24, 0.30, u) * (1.0 - smoothstep(0.58, 0.62, u)) * 0.96;
    float aRing = smoothstep(0.67, 0.71, u) * (1.0 - smoothstep(0.95, 1.0, u)) * 0.74;
    // Crisp Encke division near outer A ring
    float encke = 1.0 - exp(-pow((u - 0.89) * 52.0, 2.0)) * 0.85;

    float density = (cRing + bRing + aRing) * encke * clamp(ringlets, 0.35, 1.15);
    if (density < 0.015) discard;

    // Analytical spherical planet shadow cast across the back of the rings
    vec3 sunDir = normalize(uSunDir);
    vec3 rel = vWorldPos - uPlanetCenter;
    float proj = dot(rel, sunDir);
    float shadow = 1.0;
    if (proj < 0.0) {
      vec3 perp = rel - sunDir * proj;
      float dPerp = length(perp) / max(uPlanetRadius, 0.01);
      shadow = smoothstep(0.96, 1.06, dPerp);
    }

    vec3 icyCream = mix(vec3(0.58, 0.50, 0.40), vec3(0.95, 0.88, 0.74), smoothstep(0.18, 0.65, u));
    vec3 col = icyCream * (0.06 + 1.05 * shadow) * (0.75 + 0.35 * density);

    gl_FragColor = vec4(col * uOpacity, clamp(density * 0.88 * uOpacity, 0.0, 1.0));
  }
`;

// --- Band 4: Living Blue Earth (Continents, Oceans, Clouds, Night City Lights, Rayleigh Halo) ---

export const EARTH_SURFACE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vNormalObj = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normalize(position));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const EARTH_SURFACE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uOpacity;

  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  ${DIVE_NOISE_GLSL}

  void main() {
    if (uOpacity <= 0.004) discard;

    vec3 dir = normalize(vNormalObj);
    vec3 nWorld = normalize(vNormalWorld);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 sunDir = normalize(uSunDir);

    // Domain-warped fractal continents & mountain chains
    vec3 warp = vec3(
      fbm3(dir * 2.1 + vec3(3.1, -1.4, 2.2)),
      fbm3(dir * 2.1 + vec3(-4.2, 2.8, -1.9)),
      fbm3(dir * 2.1 + vec3(1.5, 4.1, -3.7))
    ) - 0.5;
    float continent = fbm3(dir * 2.35 + warp * 0.95);
    float detail = fbm3(dir * 7.8 + warp * 0.45);
    float seaLevel = 0.515;
    float landMask = smoothstep(seaLevel - 0.014, seaLevel + 0.018, continent);
    float elevation = clamp((continent - seaLevel) / 0.32, 0.0, 1.0);

    // Bathymetry-shaded sapphire oceans + coastal turquoise shelf
    float coastShelf = smoothstep(seaLevel - 0.085, seaLevel, continent) * (1.0 - landMask);
    vec3 deepOcean = vec3(0.008, 0.042, 0.145);
    vec3 midOcean = vec3(0.014, 0.095, 0.265);
    vec3 shelfCyan = vec3(0.035, 0.24, 0.36);
    vec3 oceanCol = mix(deepOcean, midOcean, smoothstep(0.28, 0.50, continent));
    oceanCol = mix(oceanCol, shelfCyan, coastShelf * 0.72);

    // Terrestrial biomes: emerald forests, warm desert ochre, snowy highlands & polar ice
    float lat = abs(dir.y);
    float arid = smoothstep(0.36, 0.68, detail) * (1.0 - smoothstep(0.45, 0.72, lat));
    vec3 forestGreen = vec3(0.045, 0.175, 0.055);
    vec3 savannaOchre = vec3(0.36, 0.27, 0.12);
    vec3 alpineRock = vec3(0.22, 0.20, 0.18);
    vec3 snowIce = vec3(0.82, 0.88, 0.94);

    vec3 landCol = mix(forestGreen, savannaOchre, arid * 0.82);
    landCol = mix(landCol, alpineRock, smoothstep(0.42, 0.78, elevation));
    float iceCap = smoothstep(0.76 - detail * 0.08, 0.87, lat + elevation * 0.24);
    landCol = mix(landCol, snowIce, iceCap);

    vec3 surfaceAlbedo = mix(oceanCol, landCol, landMask);
    surfaceAlbedo = mix(surfaceAlbedo, snowIce, smoothstep(0.84, 0.93, lat) * (1.0 - landMask) * 0.85);

    // Swirling animated 3D fractal atmospheric cloud deck
    vec3 cloudDir = dir * 3.6 + vec3(uTime * 0.022, 0.0, -uTime * 0.014);
    vec3 cWarp = vec3(fbm3(cloudDir * 0.85), fbm3(cloudDir * 0.85 + 5.2), fbm3(cloudDir * 0.85 - 3.7)) - 0.5;
    float cloudRaw = fbm3(cloudDir + cWarp * 1.15);
    float clouds = smoothstep(0.48, 0.74, cloudRaw);
    float cloudShadow = smoothstep(0.50, 0.76, fbm3(cloudDir + cWarp * 1.15 - sunDir * 0.08)) * 0.28;

    // Physically inspired day/night lighting + solar ocean specular glint
    float ndl = dot(nWorld, sunDir);
    float dayFactor = smoothstep(-0.10, 0.24, ndl);
    float sunDiffuse = max(ndl, 0.0);

    vec3 halfVec = normalize(sunDir + viewDir);
    float oceanSpec = pow(max(dot(nWorld, halfVec), 0.0), 42.0) * (1.0 - landMask) * (1.0 - clouds) * dayFactor;

    vec3 litGround = surfaceAlbedo * (1.0 - cloudShadow) * (0.012 + 1.24 * sunDiffuse) + vec3(1.4, 1.32, 1.15) * oceanSpec * 0.85;
    vec3 litClouds = vec3(0.95, 0.97, 1.0) * (0.018 + 1.18 * sunDiffuse);

    // Warm burnt-amber Rayleigh sunset scatter right along the day-night terminator
    float terminator = exp(-pow((ndl + 0.02) * 8.5, 2.0));
    vec3 sunsetTint = vec3(0.95, 0.34, 0.09) * terminator * (0.20 + 0.24 * clouds);

    vec3 col = mix(litGround, litClouds, clouds * 0.88) + sunsetTint;

    // Twinkling golden night-side city lights clustered across dark continental lowlands
    float nightMask = smoothstep(0.06, -0.22, ndl);
    if (nightMask > 0.01 && landMask > 0.3) {
      float urbanCluster = smoothstep(0.58, 0.80, fbm3(dir * 14.5 + vec3(2.4, -3.1, 1.9)));
      float citySpark = smoothstep(0.74, 0.94, noise3(dir * 58.0));
      float cityGlow = landMask * (1.0 - iceCap) * (1.0 - clouds * 0.78) * urbanCluster * (0.28 + 0.72 * citySpark);
      col += vec3(1.55, 0.88, 0.28) * cityGlow * nightMask * 0.85;
    }

    // Crisp Rayleigh electric-blue atmospheric scattering rim on the sunlit limb
    float fresnel = pow(1.0 - clamp(dot(nWorld, viewDir), 0.0, 1.0), 3.1);
    vec3 rayleighRim = vec3(0.18, 0.56, 1.85) * fresnel * (0.14 + 1.15 * dayFactor);
    col += rayleighRim;

    gl_FragColor = vec4(col * uOpacity, uOpacity);
  }
`;

export const EARTH_ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normalize(position));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const EARTH_ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uSunDir;
  uniform float uOpacity;

  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    if (uOpacity <= 0.004) discard;
    vec3 nWorld = normalize(vNormalWorld);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 sunDir = normalize(uSunDir);

    float ndv = abs(dot(nWorld, viewDir));
    float limb = pow(1.0 - clamp(ndv, 0.0, 1.0), 3.6);
    float daySide = smoothstep(-0.28, 0.45, dot(nWorld, sunDir));

    vec3 skyBlue = mix(vec3(0.14, 0.46, 1.65), vec3(0.45, 0.88, 2.35), limb);
    vec3 col = skyBlue * limb * (0.12 + 1.18 * daySide) * uOpacity;
    float alpha = clamp(limb * (0.22 + 0.78 * daySide) * uOpacity, 0.0, 1.0);
    if (alpha < 0.003) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

// --- Band 4 Companion: Procedural Cratered Moon ---

export const MOON_SURFACE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vNormalObj = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normalize(position));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const MOON_SURFACE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uSunDir;
  uniform float uOpacity;

  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  ${DIVE_NOISE_GLSL}

  void main() {
    if (uOpacity <= 0.004) discard;

    vec3 dir = normalize(vNormalObj);
    vec3 nWorld = normalize(vNormalWorld);
    vec3 sunDir = normalize(uSunDir);

    float maria = fbm3(dir * 2.8 + vec3(1.2, -2.5, 3.4));
    float craters = noise3(dir * 16.0) * 0.6 + noise3(dir * 34.0) * 0.4;
    vec3 regolith = mix(vec3(0.18, 0.19, 0.21), vec3(0.56, 0.56, 0.54), smoothstep(0.38, 0.68, maria));
    regolith *= 0.82 + 0.34 * craters;

    float diffuse = max(dot(nWorld, sunDir), 0.0);
    vec3 col = regolith * (0.02 + 1.15 * diffuse);
    gl_FragColor = vec4(col * uOpacity, uOpacity);
  }
`;
