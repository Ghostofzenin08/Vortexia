/**
 * Linear AgX HDR GLSL shaders for Core-Collapse Supernova -> Spinning Pulsar Birth:
 *   1. Act 1: Boiling Betelgeuse-scale Red Supergiant (3D convective plasma cells + collapse)
 *   2. Act 2: Blinding Horizontal Anamorphic Detonation Streak + Incandescent Core Flash
 *   3. Act 2/3: Forward Relativistic Blast Shell + 3D Crab Nebula Filamentary Shock Shells
 *   4. Act 1-3: GPU Stellar Wind & Sculpted Rayleigh-Taylor Ejecta Knots
 *   5. Act 3: Neutron Star Core, Twin Electric-Blue Relativistic Lighthouse Beams,
 *             Curved Magnetic Dipole Field Lines, and Equatorial Synchrotron Torus
 */

const SHARED_NOISE_GLSL = /* glsl */ `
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
    for (int i = 0; i < 4; i++) {
      sum += amp * noise3(p);
      p = rot * p * 2.03 + vec3(7.3, 13.1, 5.7);
      amp *= 0.5;
    }
    return sum;
  }

  float ridged3(vec3 p) {
    float sum = 0.0;
    float amp = 0.55;
    float weight = 1.0;
    mat3 rot = mat3(
      0.00,  0.80,  0.60,
     -0.80,  0.36, -0.48,
     -0.60, -0.48,  0.64
    );
    for (int i = 0; i < 4; i++) {
      float n = 1.0 - abs(noise3(p) * 2.0 - 1.0);
      n = n * n * weight;
      weight = clamp(n * 1.8, 0.25, 1.0);
      sum += n * amp;
      p = rot * p * 2.08 + vec3(11.7, -4.3, 8.9);
      amp *= 0.5;
    }
    return sum;
  }
`;

// --- 1. Act 1: Boiling Red Supergiant Photosphere ---

export const RED_SUPERGIANT_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uRadius;
  uniform float uInstability;
  uniform float uImplosion;

  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vDisplacement;

  ${SHARED_NOISE_GLSL}

  void main() {
    vec3 dir = normalize(position);
    float boil = fbm3(dir * 3.1 + vec3(0.0, uTime * 0.26, uTime * 0.14));
    float fine = noise3(dir * 8.4 - vec3(uTime * 0.48, 0.0, uTime * 0.31));
    float cellPush = (boil - 0.5) * 0.22 + (fine - 0.5) * 0.06;
    float tremor = sin(uTime * 22.0 + dir.y * 8.0 + dir.x * 6.0) * 0.045 * uInstability;
    float pinch = (1.0 - uImplosion * 0.82);

    float disp = (cellPush + tremor) * pinch;
    vDisplacement = disp;

    vec3 displaced = dir * (uRadius * (1.0 + disp));
    vNormalObj = dir;
    vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * dir);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const RED_SUPERGIANT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uInstability;
  uniform float uImplosion;

  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vDisplacement;

  ${SHARED_NOISE_GLSL}

  void main() {
    if (uOpacity <= 0.005) discard;

    vec3 dir = normalize(vNormalObj);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(normalize(vNormalWorld), viewDir), 0.0, 1.0);

    // Betelgeuse-scale boiling convective supergranules
    vec3 flow = vec3(uTime * 0.18, -uTime * 0.24, uTime * 0.12);
    float macroCell = fbm3(dir * 2.85 + flow);
    float ridge = ridged3(dir * 5.6 - flow * 1.45);
    float granules = fbm3(dir * 12.5 + vec3(uTime * 0.52, uTime * 0.35, -uTime * 0.41));

    // Hot convective updrafts vs cool ruby-umber intergranular lanes
    float heat = clamp(macroCell * 0.62 + ridge * 0.44 + granules * 0.18 + vDisplacement * 1.4, 0.0, 1.35);

    vec3 coolUmbra = vec3(0.14, 0.012, 0.003);
    vec3 crimsonPlasma = vec3(0.95, 0.13, 0.018);
    vec3 moltenAmber = vec3(2.15, 0.56, 0.06);
    vec3 whiteGoldPlume = vec3(3.6, 2.05, 0.82);

    vec3 col = mix(coolUmbra, crimsonPlasma, smoothstep(0.24, 0.58, heat));
    col = mix(col, moltenAmber, smoothstep(0.55, 0.88, heat));
    col = mix(col, whiteGoldPlume, smoothstep(0.84, 1.18, heat));

    // Solar limb darkening + blazing crimson-amber chromospheric rim
    float limbDark = pow(ndv, 0.42);
    float coronaRim = pow(1.0 - ndv, 2.6) * (0.75 + 0.55 * ridge);
    col = col * (0.48 + 0.62 * limbDark) + vec3(1.65, 0.32, 0.05) * coronaRim;

    // Late Act 1 / Implosion: incandescent blue-white neutrino-heated core tearing through fractures
    float crackMask = smoothstep(0.58, 0.94, ridge) * (uInstability * 0.55 + uImplosion * 1.65);
    vec3 coreBreak = vec3(1.5, 2.4, 4.8) * (crackMask + uImplosion * uImplosion * 3.8);
    col += coreBreak;

    gl_FragColor = vec4(col * uOpacity, uOpacity);
  }
`;

// --- 2. Act 2: Horizontal Anamorphic Detonation Flare Billboard ---

export const SUPERNOVA_FLASH_VERTEX_SHADER = /* glsl */ `
  uniform float uScale;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    // Camera-aligned billboard quad centered at origin
    vec4 mvOrigin = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mvOrigin.xy += position.xy * uScale;
    gl_Position = projectionMatrix * mvOrigin;
  }
`;

export const SUPERNOVA_FLASH_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uAnamorphic;
  uniform float uCoreFlash;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);

    // Scorching blue-white detonation core flash
    float core = exp(-r * r * 36.0) * 5.2 + exp(-r * 6.2) * 1.45;
    // Razor-sharp wide horizontal anamorphic optical streak
    float horizCore = exp(-abs(p.y) * 54.0) * exp(-abs(p.x) * 1.65);
    float horizHalo = exp(-abs(p.y) * 13.5) * exp(-abs(p.x) * 1.05) * 0.52;
    // Subtle vertical cross-diffraction glint
    float vertGlint = exp(-abs(p.x) * 44.0) * exp(-abs(p.y) * 3.2) * 0.35;
    // Concentric optical shock halo ring during peak detonation
    float lensRing = exp(-pow((r - 0.28) * 22.0, 2.0)) * 0.42;

    float shimmer = 0.94 + 0.06 * sin(p.x * 18.0 - uTime * 8.0);
    vec3 coreCol = vec3(2.8, 3.3, 4.4) * core * uCoreFlash;
    vec3 streakCol =
      (vec3(1.45, 2.35, 4.2) * horizCore +
       vec3(0.42, 0.98, 2.65) * horizHalo +
       vec3(1.1, 1.7, 3.2) * vertGlint +
       vec3(0.65, 1.45, 3.1) * lensRing) * uAnamorphic * shimmer;

    vec3 col = coreCol + streakCol;
    float edgeFade = smoothstep(1.0, 0.72, max(abs(p.x), abs(p.y)));
    col *= edgeFade;

    float luma = max(col.r, max(col.g, col.b));
    if (luma < 0.002) discard;

    gl_FragColor = vec4(col, clamp(luma, 0.0, 1.0));
  }
`;

// --- 3A. Outer Forward Blast Wave Shell ---

export const SHOCK_SHELL_VERTEX_SHADER = /* glsl */ `
  uniform float uRadius;
  uniform float uTime;

  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying vec3 vDir;

  ${SHARED_NOISE_GLSL}

  void main() {
    vec3 dir = normalize(position);
    float ripple = (fbm3(dir * 3.6 + vec3(uTime * 0.22, -uTime * 0.14, 0.0)) - 0.5) * 0.085;
    vec3 pos = dir * (uRadius * (1.0 + ripple));

    vDir = dir;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * dir);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SHOCK_SHELL_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uOpacity;

  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying vec3 vDir;

  ${SHARED_NOISE_GLSL}

  void main() {
    if (uOpacity <= 0.004) discard;

    vec3 dir = normalize(vDir);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - abs(dot(normalize(vNormalWorld), viewDir)), 2.55);

    float shockWeb = ridged3(dir * 4.8 + vec3(uTime * 0.14, -uTime * 0.1, uTime * 0.08));
    float crest = smoothstep(0.32, 0.92, shockWeb);

    vec3 outerBlue = vec3(0.28, 0.78, 2.35);
    vec3 hotWhiteCyan = vec3(1.45, 2.25, 3.6);
    vec3 col = mix(outerBlue, hotWhiteCyan, crest * 0.65) * fresnel * (0.55 + 0.95 * crest);

    gl_FragColor = vec4(col * uOpacity, clamp(fresnel * uOpacity, 0.0, 1.0));
  }
`;

// --- 3B. 3D Crab Nebula Filamentary Shock Shell ---

export const CRAB_NEBULA_VERTEX_SHADER = /* glsl */ `
  uniform float uRadius;
  uniform float uTime;
  uniform float uLayerSeed;

  varying vec3 vDir;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vRidge;

  ${SHARED_NOISE_GLSL}

  void main() {
    vec3 dir = normalize(position);
    vec3 sampleP = dir * (2.6 + uLayerSeed * 0.85) + vec3(uLayerSeed * 5.7, uTime * 0.04, -uLayerSeed * 3.1);
    float ridge = ridged3(sampleP);
    // Elongate slightly along an asymmetric Crab-like triaxial ellipsoid + Rayleigh-Taylor plumes
    vec3 ellip = vec3(1.16, 0.86, 1.04);
    float disp = 0.78 + ridge * 0.42;
    vec3 pos = (dir * ellip) * (uRadius * disp);

    vDir = dir;
    vRidge = ridge;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * dir);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const CRAB_NEBULA_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uFilamentGain;
  uniform float uLayerSeed;

  varying vec3 vDir;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vRidge;

  ${SHARED_NOISE_GLSL}

  void main() {
    if (uOpacity <= 0.004) discard;

    vec3 dir = normalize(vDir);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndv = abs(dot(normalize(vNormalWorld), viewDir));
    float shellDepth = 0.28 + 0.95 * pow(1.0 - ndv, 1.45);

    // Multi-scale Crab Nebula tangled filament network
    vec3 pA = dir * (4.4 + uLayerSeed * 1.2) + vec3(uLayerSeed * 7.3, uTime * 0.035, 2.1);
    vec3 pB = dir * (8.8 + uLayerSeed * 1.8) - vec3(3.4, uTime * 0.05, uLayerSeed * 6.2);
    float filA = ridged3(pA);
    float filB = ridged3(pB);
    float filaments = smoothstep(0.46, 0.92, filA * 0.68 + filB * 0.45);
    float fineStrands = pow(smoothstep(0.56, 0.95, filB), 1.6);

    // Hubble/Chandra Crab Nebula palette:
    // Inner synchrotron electric sapphire-cyan + O III teal + outer H-alpha / S II crimson-copper
    float ionMix = fbm3(dir * 3.1 + vec3(4.2, -2.8, uLayerSeed * 9.0));
    vec3 synchrotronCyan = vec3(0.09, 0.46, 1.38);
    vec3 o3Teal = vec3(0.08, 0.84, 0.72);
    vec3 hAlphaCrimson = vec3(1.48, 0.20, 0.14);
    vec3 sulfurAmber = vec3(1.55, 0.58, 0.10);

    vec3 innerMist = mix(synchrotronCyan, o3Teal, smoothstep(0.32, 0.72, ionMix)) * (0.24 + 0.36 * vRidge);
    vec3 strandCol = mix(hAlphaCrimson, sulfurAmber, smoothstep(0.38, 0.78, filA));
    strandCol = mix(strandCol, o3Teal * 1.25, smoothstep(0.62, 0.92, ionMix) * 0.48);

    // Inner layer leans synchrotron blue-teal; outer layer leans fiery H-alpha/amber tendrils
    float outerBias = clamp(uLayerSeed, 0.0, 1.0);
    vec3 col =
      innerMist * (1.0 - outerBias * 0.45) * 0.48 +
      strandCol * (filaments * 0.85 + fineStrands * 0.95) * (0.65 + outerBias * 0.55);

    col *= shellDepth * uOpacity * uFilamentGain * 0.46;
    float alpha = clamp((filaments * 0.65 + 0.16) * shellDepth * uOpacity, 0.0, 1.0);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

// --- 4. GPU Stellar Wind & Crab Ejecta Filament Knots ---

export const SUPERNOVA_EJECTA_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uStarRadius;
  uniform float uStarOpacity;
  uniform float uNebulaRadius;
  uniform float uNebulaOpacity;
  uniform float uImplosion;
  uniform float uFilamentGain;

  attribute vec3 aDirection;
  attribute float aSpeedScale;
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aSeed;
  attribute float aKind; // 0 = Act 1 stellar wind ember, 1 = Act 2/3 Crab ejecta filament knot

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 worldPos;
    float alpha = 0.0;
    float pointSize = aSize;

    if (aKind < 0.5) {
      // Act 1 boiling Red Supergiant stellar wind outflow (gets sucked inward during implosion)
      float cycle = fract(aSeed + uTime * (0.08 + aSpeedScale * 0.06));
      float r = uStarRadius * (1.04 + cycle * 2.15) * (1.0 - uImplosion * 0.68);
      float swirl = uTime * 0.18 + aSeed * 6.28318;
      vec3 tang = normalize(cross(aDirection, vec3(0.0, 1.0, 0.15)));
      worldPos = aDirection * r + tang * (sin(swirl) * 0.35 * cycle);
      alpha = sin(cycle * 3.14159) * uStarOpacity * 0.75;
      pointSize = aSize * (0.7 + 0.5 * (1.0 - cycle));
    } else {
      // Act 2/3 Crab Nebula sculpted Rayleigh-Taylor ejecta knots expanding analytically
      vec3 ellip = vec3(1.16, 0.86, 1.04);
      float r = uNebulaRadius * aSpeedScale;
      // Subtle slow internal thermal drift once expanded
      vec3 drift = vec3(
        sin(uTime * 0.25 + aSeed * 21.0),
        cos(uTime * 0.22 + aSeed * 17.0),
        sin(uTime * 0.19 + aSeed * 29.0)
      ) * 0.16 * uNebulaOpacity;
      worldPos = (aDirection * ellip) * r + drift;
      float hotEarly = exp(-max(uNebulaRadius - 1.5, 0.0) * 0.18);
      alpha = uNebulaOpacity * (0.62 + 0.38 * hotEarly) * clamp(uFilamentGain, 0.4, 1.6);
      pointSize = aSize * (0.85 + 0.45 * hotEarly);
    }

    vColor = aColor;
    vAlpha = alpha;

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float dist = max(-mvPos.z, 1.0);
    gl_PointSize = clamp((pointSize * uPixelRatio * 48.0) / dist, 1.0, 26.0);
  }
`;

export const SUPERNOVA_EJECTA_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.004) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;

    float core = exp(-d2 * 24.0);
    float halo = exp(-d2 * 7.5) * 0.42;
    float intensity = (core + halo) * vAlpha;

    gl_FragColor = vec4(vColor * intensity, clamp(intensity, 0.0, 1.0));
  }
`;

// --- 5A. Newborn Neutron Star / Pulsar Core ---

export const PULSAR_CORE_VERTEX_SHADER = /* glsl */ `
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

export const PULSAR_CORE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uPower;
  uniform float uTime;

  varying vec3 vNormalObj;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    if (uPower <= 0.005) discard;

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(normalize(vNormalWorld), viewDir), 0.0, 1.0);
    float poleCap = pow(abs(normalize(vNormalObj).y), 4.0);

    vec3 surface = vec3(1.15, 1.95, 3.85) * (0.65 + 0.55 * ndv);
    vec3 polarHotspot = vec3(3.4, 4.4, 6.2) * poleCap * (0.9 + 0.12 * sin(uTime * 14.0));
    vec3 rim = vec3(0.45, 1.25, 3.6) * pow(1.0 - ndv, 2.0) * 1.4;

    vec3 col = (surface + polarHotspot + rim) * uPower;
    gl_FragColor = vec4(col, uPower);
  }
`;

// --- 5B. Twin Electric-Blue Relativistic Lighthouse Beams ---

export const PULSAR_BEAM_VERTEX_SHADER = /* glsl */ `
  attribute float aAlong; // [0..1] distance from neutron star pole to beam tip
  attribute float aAngle;

  varying float vAlong;
  varying float vAngle;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vAlong = aAlong;
    vAngle = aAngle;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const PULSAR_BEAM_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uPower;
  uniform float uTime;

  varying float vAlong;
  varying float vAngle;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    if (uPower <= 0.005) discard;

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    // Soft volumetric cylinder silhouette: brightest through the optical center, zero hard polygon edges
    float centerWeight = pow(abs(dot(normalize(vNormalWorld), viewDir)), 1.35);

    // Relativistic outflow waves streaming outward along the beam axis at c
    float streamA = 0.72 + 0.28 * sin(vAlong * 26.0 - uTime * 18.0 + sin(vAngle * 2.0) * 0.9);
    float streamB = 0.80 + 0.20 * sin(vAlong * 52.0 - uTime * 29.0 - vAngle * 3.0);
    float plasmaFlow = streamA * streamB;

    // Fade in smoothly from the polar cap and taper gracefully into deep space
    float launchFade = smoothstep(0.0, 0.055, vAlong);
    float tipFade = pow(1.0 - vAlong, 1.75);
    float coreIntensity = exp(-vAlong * 2.8) * 1.35 + 0.38;

    vec3 electricBlue = vec3(0.18, 0.74, 2.75);
    vec3 coreWhiteCyan = vec3(1.65, 2.55, 4.4);
    vec3 col = mix(electricBlue, coreWhiteCyan, pow(centerWeight, 1.8) * (0.35 + 0.65 * exp(-vAlong * 2.2)));

    float alpha = centerWeight * launchFade * tipFade * uPower;
    col *= alpha * plasmaFlow * coreIntensity;

    if (alpha < 0.002) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

// --- 5C. Curved 3D Dipole Magnetic Field Lines ---

export const DIPOLE_FIELD_VERTEX_SHADER = /* glsl */ `
  attribute float aCurveProgress;
  attribute float aLinePhase;

  varying float vProgress;
  varying float vLinePhase;

  void main() {
    vProgress = aCurveProgress;
    vLinePhase = aLinePhase;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const DIPOLE_FIELD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uPower;
  uniform float uTime;

  varying float vProgress;
  varying float vLinePhase;

  void main() {
    if (uPower <= 0.005) discard;

    // Smooth taper near the neutron star poles
    float poleFade = smoothstep(0.0, 0.12, vProgress) * smoothstep(1.0, 0.88, vProgress);

    // Relativistic electron-positron charge packets streaming along dipole flux lines
    float packetA = fract(vProgress * 2.0 - uTime * 0.55 + vLinePhase);
    float packetB = fract(vProgress * 2.0 + uTime * 0.42 + vLinePhase * 1.7);
    float pulse =
      exp(-pow((packetA - 0.5) * 9.0, 2.0)) * 0.95 +
      exp(-pow((packetB - 0.5) * 11.0, 2.0)) * 0.55;

    vec3 baseCyan = vec3(0.16, 0.62, 1.95);
    vec3 violetArc = vec3(0.45, 0.34, 1.85);
    vec3 sparkWhite = vec3(1.65, 2.45, 4.1);

    float equator = sin(vProgress * 3.14159);
    vec3 col = mix(baseCyan, violetArc, equator * 0.45) * (0.28 + 0.32 * equator);
    col += sparkWhite * pulse * 0.65;

    float alpha = (0.34 + 0.56 * pulse) * poleFade * uPower;
    gl_FragColor = vec4(col * poleFade * uPower, clamp(alpha, 0.0, 1.0));
  }
`;

// --- 5D. Equatorial Synchrotron Pulsar Wind Torus (Chandra-style Wisps) ---

export const PULSAR_TORUS_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const PULSAR_TORUS_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uPower;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    if (uPower <= 0.005) discard;
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || r < 0.08) discard;

    float angle = atan(p.y, p.x);
    // Concentric outward-propagating Crab Pulsar synchrotron wisps
    float ring1 = exp(-pow((r - 0.42) * 8.5, 2.0));
    float ring2 = exp(-pow((r - 0.72) * 6.5, 2.0)) * 0.62;
    float wispWave = 0.68 + 0.32 * sin(r * 26.0 - uTime * 3.6 + sin(angle * 2.0) * 0.45);
    float innerFade = smoothstep(0.10, 0.28, r);
    float outerFade = smoothstep(1.0, 0.65, r);

    float intensity = (ring1 + ring2) * wispWave * innerFade * outerFade * uPower;
    vec3 col = mix(vec3(0.14, 0.56, 1.85), vec3(0.75, 1.55, 2.95), ring1) * intensity * 0.75;

    if (intensity < 0.004) discard;
    gl_FragColor = vec4(col, clamp(intensity * 0.85, 0.0, 1.0));
  }
`;
