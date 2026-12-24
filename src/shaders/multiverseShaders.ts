// 5D M-Theory Parallel Branes — Linear HDR GLSL Shaders (AgX + Horizontal Anamorphic Bloom)
// Zero soap bubbles, zero opaque plastic tubes, zero giant blurry bokeh blobs.

export const BULK_5D_SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const BULK_5D_SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldDir;

  float bHash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);

    // Pure deep velvety obsidian 5D hyperspace (#010205 base, maximum IMAX contrast)
    vec3 obsidian = vec3(0.0008, 0.0012, 0.0034);
    float zenith = abs(dir.y);
    vec3 col = mix(vec3(0.0018, 0.0030, 0.0076), obsidian, smoothstep(0.0, 0.50, zenith));

    // Ultra-faint 5D equatorial horizon haze so stacked branes pop sharply in depth
    float equator = exp(-pow(dir.y * 6.8, 2.0));
    float azWave = 0.55 + 0.45 * sin(atan(dir.z, dir.x) * 3.0 + uTime * 0.04);
    col += mix(vec3(0.003, 0.007, 0.015), vec3(0.009, 0.006, 0.003), azWave) * equator * 0.38;

    // Crisp subtle depth star specks
    vec3 cell = floor(dir * 165.0);
    vec3 local = fract(dir * 165.0) - 0.5;
    float h = bHash31(cell);
    if (h > 0.991) {
      vec3 jit = (vec3(bHash31(cell + 17.3), bHash31(cell + 43.1), bHash31(cell + 91.7)) - 0.5) * 0.52;
      float d2 = dot(local - jit, local - jit);
      float mag = (h - 0.991) / 0.009;
      vec3 starTint = mix(vec3(0.58, 0.76, 1.0), vec3(1.0, 0.86, 0.64), bHash31(cell + 11.7));
      col += starTint * exp(-d2 * 56.0) * pow(mag, 1.65) * 0.44;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Shared GLSL block computing the curved Lorentzian spacetime metric displacement
 * across each brane so stars and architectural geodesic grids stay locked together.
 */
const LORENTZIAN_WELLS_GLSL = /* glsl */ `
  uniform vec4 uWells[6];          // xy = world (x, z), z = well depth scale, w = softening
  uniform float uCollisionRipple;  // [0..1] pre-impact gravitational wave amplitude
  uniform float uCollisionTime;    // seconds since collision start (or contact)
  uniform float uShockwaveRadius;  // expanding Ekpyrotic wave radius [0..56]
  uniform float uShockwaveAlpha;   // [0..1] expanding wave strength
  uniform float uRiftX;            // Phase Split X position
  uniform float uRiftActive;       // [0..1] Phase Split visibility

  float computePhaseMix(float xPos) {
    if (uRiftActive < 0.001) return 0.0;
    return smoothstep(uRiftX - 0.65, uRiftX + 0.65, xPos);
  }

  float evalMetricHeight(vec2 xz, float braneId, float time, float phaseMix) {
    // Subtle monumental bow curvature across the 42-unit brane
    float r2 = dot(xz, xz);
    float bow = -braneId * 0.00055 * r2;

    // Lorentzian gravity wells under major galaxies & wormhole bridge mouths
    // Brane +1 curves downward slightly toward 0; Brane 0 & -1 pull into deep throats
    float wellSign = (braneId > 0.5) ? -0.68 : -1.0;
    if (braneId < -0.5) wellSign = -1.25;
    float phaseDepthScale = mix(1.0, 1.72, phaseMix);

    float wells = 0.0;
    for (int i = 0; i < 6; i++) {
      vec4 w = uWells[i];
      float dx = xz.x - w.x;
      float dz = xz.y - w.y;
      float d2 = dx * dx + dz * dz;
      wells += (wellSign * w.z * phaseDepthScale) / sqrt(d2 + w.w * w.w);
    }

    // Ekpyrotic gravitational-wave ripples undulating across Brane 0 & Brane +1
    float ripple = 0.0;
    if (braneId > -0.5 && uCollisionRipple > 0.001) {
      float r = sqrt(r2 + 0.5);
      ripple += sin(r * 0.72 - time * 5.8) * uCollisionRipple * exp(-r * 0.032) * 0.85;
      ripple += sin(r * 1.35 - time * 8.4 + 1.2) * uCollisionRipple * exp(-r * 0.05) * 0.35;
    }

    // Expanding Big Bang shockwave ridge right at the collision wave front
    if (uShockwaveAlpha > 0.001) {
      float r = sqrt(r2 + 0.1);
      float distWave = r - uShockwaveRadius;
      float waveRidge = exp(-(distWave * distWave) * 0.18) * uShockwaveAlpha;
      ripple += sin(distWave * 2.1) * waveRidge * 1.15;
    }

    return bow + wells + ripple;
  }
`;

export const BRANE_STARS_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aGalaxyCenter;
  attribute vec3 aLocalOffset;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aBraneId;
  attribute float aSpinRate;
  attribute float aStarKind; // 0 = galaxy star, 1 = field/filament, 2 = Ekpyrotic newborn burst, 3 = 5D dust mote

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBraneYPos;
  uniform float uBraneYZero;
  uniform float uBraneYNeg;
  uniform float uCollisionBurst;     // [0..1] newborn HDR star eruption
  uniform float uCollisionBurstTime; // seconds since impact
  uniform float uOpacity;
  uniform float uBetweenBranesDim;   // slight lift when flying between branes

  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;

  ${LORENTZIAN_WELLS_GLSL}

  void main() {
    float braneY = uBraneYZero;
    if (aBraneId > 0.5) braneY = uBraneYPos;
    else if (aBraneId < -0.5) braneY = uBraneYNeg;

    vec3 worldPos;
    vec3 starCol = aColor;
    float alpha = 1.0;
    float ptSize = aSize;
    vKind = aStarKind;

    if (aStarKind > 2.5) {
      // 3: Sparse 5D bulk quantum vacuum dust motes drifting between branes
      vec3 p = aGalaxyCenter + aLocalOffset;
      p.x += sin(uTime * 0.14 + aSpinRate * 6.0) * 1.8;
      p.y += cos(uTime * 0.11 + aSpinRate * 4.7) * 1.1;
      p.z += sin(uTime * 0.12 + aSpinRate * 5.2 + 1.3) * 1.8;
      worldPos = p;
      alpha = (0.28 + 0.18 * sin(uTime * 0.8 + aSpinRate * 12.0)) * (1.0 + uBetweenBranesDim * 0.35);
      ptSize = aSize * 0.9;
    } else if (aStarKind > 1.5) {
      // 2: Ekpyrotic Big Bang newborn HDR star burst radiating outward along collision plane
      if (uCollisionBurst <= 0.002) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 0.0;
        vAlpha = 0.0;
        vColor = vec3(0.0);
        return;
      }
      float radDirLen = max(length(aLocalOffset.xz), 0.001);
      vec2 radDir = aLocalOffset.xz / radDirLen;
      float speed = 10.0 + abs(aSpinRate) * 28.0;
      float expandR = 0.8 + uCollisionBurstTime * speed + aLocalOffset.x * 0.08;
      float verticalSpray = aLocalOffset.y * (1.0 + uCollisionBurstTime * 1.45) * exp(-uCollisionBurstTime * 0.18);
      worldPos = vec3(radDir.x * expandR, verticalSpray, radDir.y * expandR);

      float fade = uCollisionBurst * smoothstep(56.0, 10.0, expandR);
      float hotFlash = exp(-uCollisionBurstTime * 1.8);
      starCol = mix(starCol, vec3(1.15, 1.25, 1.55), hotFlash * 0.72) * (1.15 + hotFlash * 1.45);
      alpha = fade * 0.96;
      ptSize = aSize * (1.0 + hotFlash * 0.55);
    } else {
      // 0: Galaxy stars with realistic differential orbital spin around galaxy center
      // 1: Field & intergalactic filament stars drifting slowly on the brane
      float rLocal = length(aLocalOffset.xz);
      float phaseMixPre = computePhaseMix(aGalaxyCenter.x + aLocalOffset.x);
      float spinMult = mix(1.0, 2.15, phaseMixPre);
      float angle = aSpinRate * spinMult * uTime * (aStarKind < 0.5 ? (1.0 / (0.65 + rLocal * 0.24)) : 0.08);
      float ca = cos(angle);
      float sa = sin(angle);
      vec2 rotXZ = vec2(
        aLocalOffset.x * ca - aLocalOffset.z * sa,
        aLocalOffset.x * sa + aLocalOffset.z * ca
      );

      vec2 wxz = aGalaxyCenter.xz + rotXZ;
      float phaseMix = computePhaseMix(wxz.x);
      float wellY = evalMetricHeight(wxz, aBraneId, uTime, phaseMix);
      worldPos = vec3(wxz.x, braneY + aLocalOffset.y + wellY, wxz.y);

      // Phase Split color transformation: Home <-> Alternate High-Gravity / Antimatter reality
      if (phaseMix > 0.001) {
        vec3 altCol;
        if (aBraneId > 0.5) {
          // Upper cyan/violet shifts to blazing molten amber-gold
          altCol = vec3(starCol.b * 1.15, starCol.g * 0.72, starCol.r * 0.42);
        } else if (aBraneId < -0.5) {
          // Lower amber-crimson shifts to ice-cyan / electric sapphire
          altCol = vec3(starCol.b * 0.55, starCol.g * 1.05, starCol.r * 1.25);
        } else {
          // Home sapphire-gold shifts to emerald-cyan / violet-magenta antimatter cosmos
          altCol = vec3(starCol.r * 0.62 + starCol.b * 0.45, starCol.g * 1.18, starCol.b * 1.22 + starCol.r * 0.28);
        }
        starCol = mix(starCol, altCol, phaseMix);

        // Crisp luminous rift highlight right on the dimensional seam
        float seam = exp(-pow((wxz.x - uRiftX) * 1.65, 2.0)) * uRiftActive;
        starCol = mix(starCol, vec3(1.5, 1.85, 2.2), seam * 0.85);
        ptSize *= 1.0 + seam * 0.45;
      }

      // Soft outer brane horizon taper (~20% wider edge-to-edge sweep)
      float rBrane = length(wxz);
      float edgeFade = smoothstep(54.0, 39.0, rBrane);
      // Slight scintillation
      float twinkle = 0.88 + 0.12 * sin(uTime * 2.1 + aSpinRate * 31.7 + rLocal * 3.1);
      alpha = edgeFade * twinkle * (aStarKind < 0.5 ? 0.96 : 0.72);
    }

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    float dist = max(-mvPos.z, 1.0);

    // Strict star sharpness: razor-sharp Hubble jewels, clamped <= 5.0 px at DPR 1
    float computedSize = ptSize * (56.0 / dist);
    gl_PointSize = clamp(computedSize, 0.85, 5.0) * uPixelRatio;

    // Gentle close-range radiance attenuation so flying between galaxies stays crisp
    float closeFade = smoothstep(0.6, 3.2, dist);
    vColor = starCol;
    vAlpha = alpha * closeFade * uOpacity;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const BRANE_STARS_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;

  void main() {
    if (vAlpha <= 0.004) discard;
    vec2 p = gl_PointCoord - 0.5;
    float d2 = dot(p, p);
    if (d2 > 0.25) discard;

    // Crisp pinpoint Gaussian core with tight halo
    float core = exp(-d2 * 30.0);
    float halo = exp(-d2 * 11.0) * 0.34;
    float energy = core + halo;

    // Newborn Ekpyrotic stars & galaxy cores punch slightly hotter into AgX white-gold
    vec3 col = vColor * energy * (vKind > 1.5 && vKind < 2.5 ? 1.38 : 1.05);
    gl_FragColor = vec4(col * vAlpha, vAlpha * energy);
  }
`;

/**
 * Everett Many-Worlds Timeline Fracture echoes:
 * Reuses Brane 0's crisp star BufferGeometry across 4 diverging probability layers.
 */
export const BRANE_FRACTURE_ECHO_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aGalaxyCenter;
  attribute vec3 aLocalOffset;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSpinRate;
  attribute float aStarKind;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uEchoOffsetY;
  uniform float uEchoPhaseShift;
  uniform vec3 uEchoTint;
  uniform float uEchoOpacity;

  varying vec3 vColor;
  varying float vAlpha;

  ${LORENTZIAN_WELLS_GLSL}

  void main() {
    if (uEchoOpacity <= 0.004 || aStarKind > 1.5) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vColor = vec3(0.0);
      return;
    }

    float rLocal = length(aLocalOffset.xz);
    float angle = aSpinRate * (uTime + uEchoPhaseShift * 9.5) * (aStarKind < 0.5 ? (1.0 / (0.65 + rLocal * 0.24)) : 0.08) + uEchoPhaseShift * 0.14;
    float ca = cos(angle);
    float sa = sin(angle);
    vec2 rotXZ = vec2(
      aLocalOffset.x * ca - aLocalOffset.z * sa,
      aLocalOffset.x * sa + aLocalOffset.z * ca
    );

    vec2 wxz = aGalaxyCenter.xz + rotXZ;
    float phaseMix = computePhaseMix(wxz.x);
    float wellY = evalMetricHeight(wxz, 0.0, uTime, phaseMix) * 0.65;
    vec3 worldPos = vec3(wxz.x, uEchoOffsetY + aLocalOffset.y * 0.85 + wellY, wxz.y);

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    float dist = max(-mvPos.z, 1.0);
    gl_PointSize = clamp(aSize * (50.0 / dist), 0.8, 4.8) * uPixelRatio;

    float rBrane = length(wxz);
    float edgeFade = smoothstep(53.0, 38.0, rBrane);
    vColor = mix(aColor, uEchoTint * (0.45 + 0.85 * length(aColor)), 0.72);
    vAlpha = uEchoOpacity * edgeFade * (aStarKind < 0.5 ? 0.86 : 0.52);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const BRANE_FRACTURE_ECHO_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.004) discard;
    vec2 p = gl_PointCoord - 0.5;
    float d2 = dot(p, p);
    if (d2 > 0.25) discard;
    float core = exp(-d2 * 28.0);
    float halo = exp(-d2 * 10.0) * 0.28;
    float e = core + halo;
    gl_FragColor = vec4(vColor * e * vAlpha * 1.15, vAlpha * e);
  }
`;

export const BRANE_GRID_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBraneId;
  uniform float uBraneY;

  varying vec2 vXZ;
  varying float vWellDisp;
  varying float vPhaseMix;
  varying float vRiftDist;
  varying float vShockWave;

  ${LORENTZIAN_WELLS_GLSL}

  void main() {
    vec2 xz = position.xz;
    float phaseMix = computePhaseMix(xz.x);
    float dispY = evalMetricHeight(xz, uBraneId, uTime, phaseMix);

    vXZ = xz;
    vWellDisp = abs(dispY);
    vPhaseMix = phaseMix;
    vRiftDist = abs(xz.x - uRiftX);

    float r = length(xz);
    vShockWave = uShockwaveAlpha * exp(-pow(r - uShockwaveRadius, 2.0) * 0.16);

    vec3 displaced = vec3(xz.x, uBraneY + dispY, xz.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const BRANE_GRID_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBraneId;
  uniform vec3 uGridColor;
  uniform vec3 uAltGridColor;
  uniform float uOpacity;
  uniform float uRiftActive;
  uniform float uCollisionRipple;
  uniform vec4 uMouths[4]; // xy = bridge (x, z), z = +1 (upper 0<->+1) or -1 (lower -1<->0), w = mouth radius

  varying vec2 vXZ;
  varying float vWellDisp;
  varying float vPhaseMix;
  varying float vRiftDist;
  varying float vShockWave;

  float gHash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float gNoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = gHash21(i);
    float b = gHash21(i + vec2(1.0, 0.0));
    float c = gHash21(i + vec2(0.0, 1.0));
    float d = gHash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float gFbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      v += a * gNoise2(p);
      p = rot * p * 2.05 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  float antiAliasedGrid(vec2 coord, float spacing, float lineWidth) {
    vec2 g = coord / spacing;
    vec2 grid = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-4));
    float line = min(grid.x, grid.y);
    return 1.0 - smoothstep(lineWidth, lineWidth + 0.9, line);
  }

  void main() {
    float r = length(vXZ);
    if (r > 52.5) discard;

    // Wide circular brane horizon dissolve (~20% wider edge-to-edge sweep)
    float edgeMask = smoothstep(52.5, 34.5, r);

    // Hair-thin architectural geodesic lattice (strongly dialed back in flat voids)
    float majorLine = antiAliasedGrid(vXZ, 3.6, 0.14);
    float minorLine = antiAliasedGrid(vXZ, 1.2, 0.09) * 0.18;
    float lattice = max(majorLine, minorLine);

    // Illuminate grid smoothly ONLY along steep gravity wells, wave crests & shockwaves
    float wellNorm = smoothstep(0.55, 4.1, vWellDisp);
    float waveGlow = uCollisionRipple * (0.45 + 0.55 * sin(r * 0.68 - uTime * 5.8)) * exp(-r * 0.026);
    float baseAlpha = 0.011; // ~70% quieter in flat voids
    float alpha = (baseAlpha + pow(wellNorm, 1.35) * 0.36 + waveGlow * 0.24 + vShockWave * 0.82) * lattice * edgeMask * uOpacity;

    // Velvety low-opacity procedural spiral / nebular gas continuum beneath the galaxies
    float ang = atan(vXZ.y, vXZ.x);
    float spinSign = (uBraneId > 0.5) ? -1.0 : 1.0;
    float logR = log(max(r, 1.2));
    vec2 swirlUv = vXZ * 0.068 + vec2(cos(ang + logR * 2.1 * spinSign), sin(ang + logR * 2.1 * spinSign)) * 0.35;
    float nebBase = gFbm2(swirlUv + vec2(uTime * 0.012 * spinSign, -uTime * 0.008));
    float nebDetail = gFbm2(vXZ * 0.145 - vec2(uBraneId * 3.1, uTime * 0.016));
    float spiralRibbon = pow(0.5 + 0.5 * sin(ang * 3.0 - logR * 3.4 * spinSign + nebDetail * 2.8), 1.75);
    float nebMask = (0.35 + 0.65 * spiralRibbon) * smoothstep(0.28, 0.82, nebBase) * smoothstep(49.0, 12.0, r) * edgeMask;

    // Core warm glow beneath the grand central galaxy + translucent nebular sheen
    float centralNeb = exp(-r * r * 0.0075);
    vec3 nebTintA;
    vec3 nebTintB;
    if (uBraneId > 0.5) {
      // Brane +1: deep cyan-violet
      nebTintA = vec3(0.03, 0.14, 0.28);
      nebTintB = vec3(0.11, 0.06, 0.26);
    } else if (uBraneId < -0.5) {
      // Brane -1: molten copper-crimson
      nebTintA = vec3(0.24, 0.08, 0.02);
      nebTintB = vec3(0.20, 0.03, 0.04);
    } else {
      // Brane 0: sapphire-cream-gold
      nebTintA = vec3(0.03, 0.10, 0.26);
      nebTintB = vec3(0.24, 0.17, 0.07);
    }
    vec3 nebCol = mix(nebTintA, nebTintB, smoothstep(0.32, 0.78, nebDetail) * 0.65 + centralNeb * 0.35);
    vec3 phaseAltNeb = mix(vec3(0.02, 0.18, 0.18), vec3(0.18, 0.05, 0.22), centralNeb);
    nebCol = mix(nebCol, phaseAltNeb, vPhaseMix * 0.72) * (nebMask * 0.28 + centralNeb * 0.16) * uOpacity;

    // Circular gravitational vortex glow directly around each wormhole bridge mouth on this brane
    vec3 mouthGlow = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec4 m = uMouths[i];
      // Match bridge mouths belonging to this brane:
      // Brane +1 gets upper (m.z > 0), Brane -1 gets lower (m.z < 0), Brane 0 gets all 4
      bool attached = (uBraneId > 0.5 && m.z > 0.0) || (uBraneId < -0.5 && m.z < 0.0) || (abs(uBraneId) < 0.5);
      if (attached) {
        vec2 dv = vXZ - m.xy;
        float md = length(dv);
        float mr = m.w;
        float swirl = 0.76 + 0.24 * sin(atan(dv.y, dv.x) * 5.0 - md * 1.4 - uTime * 2.2 * m.z);
        float ring = exp(-pow((md - mr * 0.92) / (mr * 0.52), 2.0));
        float innerCore = exp(-(md * md) / (mr * mr * 1.15));
        vec3 mTint = (m.z > 0.0)
          ? mix(vec3(0.32, 0.95, 1.35), vec3(1.25, 0.95, 0.45), uBraneId < 0.5 ? 0.48 : 0.15)
          : mix(vec3(1.35, 0.62, 0.22), vec3(1.25, 0.92, 0.42), abs(uBraneId) < 0.5 ? 0.42 : 0.18);
        mouthGlow += mTint * (ring * 0.34 * swirl + innerCore * 0.22) * uOpacity;
      }
    }

    // Subtle membrane sheen strictly inside deep gravity wells
    float wellSheen = pow(wellNorm, 1.75) * 0.065 * edgeMask * uOpacity;

    vec3 gridCol = mix(uGridColor, uAltGridColor, vPhaseMix);
    vec3 shockCol = vec3(1.5, 1.28, 0.95);
    vec3 finalCol = nebCol + mouthGlow + gridCol * (alpha * 1.35 + wellSheen) + shockCol * vShockWave * (0.18 + lattice * 0.65) * edgeMask;

    // Razor-sharp iridescent vertical Phase Split seam right on the metric sheet
    if (uRiftActive > 0.001) {
      float seam = exp(-pow(vRiftDist * 2.1, 2.0)) * uRiftActive * edgeMask;
      finalCol += mix(vec3(0.85, 1.55, 2.0), vec3(1.85, 1.35, 0.72), 0.5 + 0.5 * sin(vXZ.y * 0.35 + uTime * 2.5)) * seam * 0.95;
      alpha = max(alpha, seam * 0.85);
    }

    float outAlpha = clamp(alpha + wellSheen + nebMask * 0.22 + length(mouthGlow) * 0.45, 0.0, 1.0);
    if (outAlpha <= 0.002 && length(finalCol) <= 0.002) discard;
    gl_FragColor = vec4(finalCol, outAlpha);
  }
`;

export const FLUX_BRIDGE_VERTEX_SHADER = /* glsl */ `
  attribute float aNormY; // [-1..+1] along bridge height
  attribute float aTheta; // [0..2PI] azimuth around throat

  uniform float uBottomY;
  uniform float uTopY;
  uniform float uMinRadius;
  uniform float uFlareK;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vNormY;
  varying float vTheta;

  void main() {
    float midY = 0.5 * (uBottomY + uTopY);
    float halfH = max(0.25, 0.5 * (uTopY - uBottomY));
    float y = midY + aNormY * halfH;

    // Parametric Einstein–Rosen hyperboloid: r(y) = r_min * cosh(k * y)
    float radius = uMinRadius * cosh(uFlareK * aNormY);
    float drdy = (uMinRadius * uFlareK * sinh(uFlareK * aNormY)) / halfH;

    vec3 localPos = vec3(cos(aTheta) * radius, y, sin(aTheta) * radius);
    vec3 localNormal = normalize(vec3(cos(aTheta), -drdy, sin(aTheta)));

    vec4 wp = modelMatrix * vec4(localPos, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
    vNormY = aNormY;
    vTheta = aTheta;

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const FLUX_BRIDGE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorBottom;
  uniform vec3 uColorTop;
  uniform float uOpacity;
  uniform float uFlowDir;
  uniform float uSeed;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vNormY;
  varying float vTheta;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndv = abs(dot(normalize(vWorldNormal), viewDir));

    // Crisp Fresnel grazing throat rim — zero opaque plastic tube interior!
    float fresnel = pow(1.0 - ndv, 2.35);

    // Vertically streaming incandescent gravitational flux filaments
    float ang = vTheta * 8.0 + sin(vNormY * 3.6 + uTime * 0.55 + uSeed) * 1.25;
    float strandA = pow(max(0.0, sin(ang + uTime * 0.68 * uFlowDir)), 9.0);
    float strandB = pow(max(0.0, sin(vTheta * 14.0 - vNormY * 5.0 - uTime * 1.25 * uFlowDir + uSeed * 2.1)), 13.0);
    float pulseWave = 0.55 + 0.45 * sin(vNormY * 14.0 - uTime * 2.8 * uFlowDir + uSeed * 3.7);
    float throatGlow = exp(-vNormY * vNormY * 4.5);

    // Animated incandescent energy motes & bright vertical streaks travelling between realities
    float moteTrackA = pow(max(0.0, sin(vTheta * 12.0 + uSeed * 3.1)), 16.0);
    float moteRunA = pow(max(0.0, sin(vNormY * 19.0 - uTime * 3.6 * uFlowDir + vTheta * 3.0 + uSeed)), 18.0);
    float moteTrackB = pow(max(0.0, sin(vTheta * 17.0 - uSeed * 4.3)), 18.0);
    float moteRunB = pow(max(0.0, sin(vNormY * 24.0 + uTime * 2.9 * uFlowDir - vTheta * 2.0 + uSeed * 1.9)), 20.0);
    float motes = moteTrackA * moteRunA * 1.45 + moteTrackB * moteRunB * 1.15;

    // Deep smooth vertical fade to alpha=0 at top & bottom mouths (zero blunt strand tips!)
    float mouthFade = smoothstep(1.0, 0.54, abs(vNormY));
    mouthFade = mouthFade * mouthFade;
    vec3 baseTint = mix(uColorBottom, uColorTop, smoothstep(-0.85, 0.85, vNormY));

    float energy = (fresnel * 0.68 + strandA * 0.44 * pulseWave + strandB * 0.56 + throatGlow * 0.24 + motes * 0.85) * mouthFade;
    vec3 col = mix(baseTint, vec3(1.65, 1.55, 1.32), throatGlow * 0.35 + strandB * 0.48 + clamp(motes, 0.0, 1.0) * 0.72) * energy;

    // Crisp rim edge highlight tapering cleanly to 0 at mouths
    col += baseTint * pow(1.0 - ndv, 4.0) * mouthFade * 0.95;

    gl_FragColor = vec4(col * uOpacity, clamp(energy * uOpacity, 0.0, 1.0));
  }
`;

export const SHOCKWAVE_RING_VERTEX_SHADER = /* glsl */ `
  varying vec2 vLocalXZ;
  void main() {
    vLocalXZ = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SHOCKWAVE_RING_FRAGMENT_SHADER = /* glsl */ `
  uniform float uRadius;
  uniform float uAlpha;
  uniform float uTime;

  varying vec2 vLocalXZ;

  void main() {
    if (uAlpha <= 0.004) discard;
    float r = length(vLocalXZ);
    float d = r - uRadius;

    // Blazing narrow core ring + softer trailing wake
    float primaryRing = exp(-pow(d / 1.35, 2.0));
    float innerRipple = exp(-pow((d + 3.8) / 2.2, 2.0)) * 0.48;
    float outerHalo = exp(-pow(d / 5.2, 2.0)) * 0.28;

    float ang = atan(vLocalXZ.y, vLocalXZ.x);
    float shimmer = 0.86 + 0.14 * sin(ang * 14.0 + uTime * 7.0) * sin(ang * 7.0 - uTime * 4.5);

    vec3 coreCol = vec3(2.4, 2.15, 1.75); // Incandescent white-gold (triggers sleek AgX horizontal bloom)
    vec3 cyanCol = vec3(0.42, 1.55, 2.35);
    vec3 col = coreCol * primaryRing * 1.6 + cyanCol * (innerRipple * 1.2 + outerHalo) * shimmer;

    float edgeFade = smoothstep(56.0, 38.0, r);
    gl_FragColor = vec4(col * uAlpha * edgeFade, clamp((primaryRing + innerRipple) * uAlpha * edgeFade, 0.0, 1.0));
  }
`;

export const PHASE_RIFT_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const PHASE_RIFT_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;

  varying vec2 vUv;

  void main() {
    if (uOpacity <= 0.004) discard;
    // Vertical glowing chromatic dimensional rift plane spanning z and y
    float edgeY = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
    float edgeZ = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
    float centerBand = exp(-pow((vUv.y - 0.5) * 2.6, 2.0));

    // Delicate vertical quantum shear striations
    float stria = 0.55 + 0.45 * sin(vUv.x * 58.0 + uTime * 2.6) * sin(vUv.y * 22.0 - uTime * 3.8);
    float energy = (0.28 + centerBand * 0.45) * edgeY * edgeZ * (0.65 + 0.35 * stria);

    // Chromatic seam: ice-cyan left edge -> incandescent white center -> warm gold right edge
    vec3 col = mix(vec3(0.28, 1.25, 2.15), vec3(1.85, 1.38, 0.62), smoothstep(0.25, 0.75, vUv.y + 0.08 * sin(uTime * 1.4 + vUv.x * 8.0)));
    col = mix(col, vec3(2.2, 2.35, 2.55), centerBand * 0.45);

    gl_FragColor = vec4(col * energy * uOpacity * 0.42, clamp(energy * uOpacity * 0.55, 0.0, 1.0));
  }
`;

export const COHERENCE_FILAMENTS_VERTEX_SHADER = /* glsl */ `
  attribute float aProgress; // [0..1] bottom to top
  attribute float aSeed;

  uniform float uTime;
  varying float vProgress;
  varying float vSeed;

  void main() {
    vProgress = aProgress;
    vSeed = aSeed;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const COHERENCE_FILAMENTS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;

  varying float vProgress;
  varying float vSeed;

  void main() {
    if (uOpacity <= 0.004) discard;
    float pulse = 0.45 + 0.55 * sin(vProgress * 18.0 - uTime * 6.5 + vSeed * 12.0);
    float endFade = smoothstep(0.0, 0.10, vProgress) * smoothstep(1.0, 0.90, vProgress);
    vec3 gold = vec3(1.85, 1.42, 0.62);
    vec3 cyan = vec3(0.65, 1.35, 1.85);
    vec3 col = mix(gold, cyan, smoothstep(0.3, 0.9, sin(vSeed * 7.0) * 0.5 + 0.5)) * pulse * endFade;
    gl_FragColor = vec4(col * uOpacity * 0.95, clamp(pulse * endFade * uOpacity, 0.0, 1.0));
  }
`;
