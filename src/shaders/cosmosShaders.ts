/**
 * Relativistic GPU raymarch shaders for Cosmos Phenomena mode:
 *   1. Universe B Cubemap Shader (alien emerald-gold cosmos refracted inside Wormhole)
 *   2. Morris–Thorne / Ellis Traversable Wormhole Null-Geodesic Raymarcher
 *   3. Binary Black Hole Merger & Quadrupole Gravitational-Wave Ringdown Raymarcher
 */

export const WORMHOLE_UNIVERSE_B_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uMobileProfile;
  varying vec3 vDir;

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

  float fbm3(vec3 p, int octaves) {
    float sum = 0.0;
    float amp = 0.52;
    mat3 rot = mat3(
      0.00,  0.80,  0.60,
     -0.80,  0.36, -0.48,
     -0.60, -0.48,  0.64
    );
    for (int i = 0; i < 4; i++) {
      if (i >= octaves) break;
      sum += amp * noise3(p);
      p = rot * p * 2.04 + vec3(11.3, 19.7, 7.1);
      amp *= 0.5;
    }
    return sum;
  }

  vec3 starLayer(vec3 dir, float scale, float threshold, float gain, vec3 tintA, vec3 tintB) {
    vec3 p = dir * scale;
    vec3 cell = floor(p);
    vec3 local = fract(p) - 0.5;
    float h = hash31(cell);
    if (h < threshold) return vec3(0.0);

    vec3 jitter = vec3(
      hash31(cell + 19.3) - 0.5,
      hash31(cell + 43.1) - 0.5,
      hash31(cell + 97.7) - 0.5
    ) * 0.55;

    float d2 = dot(local - jitter, local - jitter);
    float mag = (h - threshold) / (1.0 - threshold);
    float core = exp(-d2 * 135.0) * pow(mag, 2.2) * gain;
    vec3 col = mix(tintA, tintB, hash31(cell + 151.3));
    return col * core;
  }

  void main() {
    vec3 ray = normalize(vDir);
    int octaves = uMobileProfile > 0.5 ? 2 : 3;

    // Rich alien cosmos: dark sapphire-obsidian sky, glowing emerald-teal & magenta emission nebulae + inclined portal galaxy
    vec3 col = vec3(0.0006, 0.0018, 0.0032);

    vec3 bRay = mat3(
      0.550,  0.620, -0.560,
     -0.710,  0.690,  0.140,
      0.440,  0.370,  0.816
    ) * ray;

    float nebBand = exp(-pow(bRay.y * 3.1, 2.0));
    float cloudA = fbm3(bRay * 3.6 + vec3(4.2, -1.7, 4.2), octaves);
    float cloudB = fbm3(bRay * 8.2 + vec3(-2.3, 5.1, 3.4), octaves);

    vec3 emeraldTeal = vec3(0.015, 0.145, 0.135);
    vec3 electricCyan = vec3(0.035, 0.22, 0.38);
    vec3 magentaIon = vec3(0.32, 0.045, 0.24);
    vec3 amberFlame = vec3(0.42, 0.155, 0.028);

    float fil = smoothstep(0.42, 0.86, cloudA);
    float knot = smoothstep(0.56, 0.90, cloudB);
    vec3 nebula = mix(emeraldTeal, electricCyan, smoothstep(0.30, 0.82, cloudB));
    nebula = mix(nebula, magentaIon, smoothstep(0.48, 0.84, cloudA) * 0.56);
    nebula = mix(nebula, amberFlame, knot * 0.68);
    col += nebula * (0.10 + 0.66 * nebBand) * (0.22 + 0.96 * fil);

    // Dark cosmic dust lanes carving crisp filamentary structure through the nebula ribbon
    float rift = exp(-pow(bRay.y * 10.5, 2.0)) * smoothstep(0.38, 0.78, cloudB);
    col *= 1.0 - rift * 0.84;

    // Luminous inclined grand-design spiral galaxy right behind the Wormhole throat line-of-sight
    vec3 galCenter = normalize(vec3(0.14, -0.14, -0.98));
    vec3 galUp = normalize(vec3(-0.34, 0.88, -0.32));
    vec3 galRight = normalize(cross(galUp, galCenter));
    vec3 galFwd = cross(galRight, galUp);
    vec3 rel = ray - galCenter * dot(ray, galCenter);
    float gx = dot(rel, galRight) * 6.2;
    float gy = dot(rel, galFwd) * 11.4; // inclined disk foreshortening
    if (dot(ray, galCenter) > 0.35) {
      float gr = length(vec2(gx, gy));
      float gAng = atan(gy, gx);
      float spiralArm = pow(0.5 + 0.5 * cos(2.0 * (gAng - 2.6 * log(1.0 + gr * 2.2))), 2.6);
      float bulge = exp(-gr * gr * 12.0) * 1.45 + exp(-gr * 4.8) * 0.28;
      float disk = exp(-gr * 2.1) * smoothstep(1.45, 0.32, gr) * (0.20 + 0.80 * spiralArm);
      float gDust = exp(-gr * 2.4) * pow(0.5 + 0.5 * cos(2.0 * (gAng + 0.38 - 2.6 * log(1.0 + gr * 2.2))), 3.8);
      vec3 galCol = vec3(1.0, 0.76, 0.38) * bulge + vec3(0.32, 0.88, 1.0) * disk * (1.0 - 0.65 * gDust);
      col += galCol * 1.24;
    }

    // Vibrant magenta-violet + cyan nebula clouds flanking the throat sightline
    float magLobe = exp(-pow(length(ray - normalize(vec3(-0.26, 0.15, -0.95))) * 3.5, 2.0));
    col += magentaIon * magLobe * (0.62 + 0.90 * fil) * 1.65;

    // Multi-scale pinpoint starfields stay razor-sharp inside throat magnification
    col += starLayer(ray, 260.0, 0.946, 1.45 + 0.80 * nebBand, vec3(0.46, 0.96, 0.92), vec3(1.0, 0.74, 0.42));
    col += starLayer(ray, 145.0, 0.970, 1.85, vec3(0.72, 0.96, 1.0), vec3(1.0, 0.66, 0.34));
    col += starLayer(ray, 72.0, 0.988, 2.15, vec3(0.84, 0.92, 1.0), vec3(1.0, 0.52, 0.74));

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const COSMOS_RAYMARCH_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const WORMHOLE_RAYMARCH_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform samplerCube uUniverseACube;
  uniform samplerCube uUniverseBCube;
  uniform float uTime;
  uniform float uThroatRadius;
  uniform float uBoundRadius;
  uniform float uLensingStrength;
  uniform float uCameraSide; // +1.0 = Universe A side, -1.0 = Universe B side
  uniform float uShowExoticHalo;
  uniform float uMaxSteps;

  varying vec3 vWorldPos;

  float ign(vec2 pixel) {
    return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
  }

  void main() {
    vec3 ro = cameraPosition;
    vec3 rd = normalize(vWorldPos - cameraPosition);

    float b0 = max(uThroatRadius, 0.6);
    float rBound = max(uBoundRadius, b0 * 2.5);

    // Intersect outer bounding sphere cleanly (handles camera inside or outside sphere)
    float b = dot(ro, rd);
    float c = dot(ro, ro) - rBound * rBound;
    float disc = b * b - c;
    if (disc <= 0.0) discard;

    float sqrtDisc = sqrt(disc);
    float tEnter = max(-b - sqrtDisc, 0.0);
    float tExit = -b + sqrtDisc;
    if (tExit <= tEnter) discard;

    vec3 p0 = ro + rd * tEnter;
    float r0 = max(length(p0), b0 * 1.001);

    // Radial-tangential basis in the spherical symmetry plane
    vec3 e_r = p0 / length(p0);
    vec3 perp = rd - dot(rd, e_r) * e_r;
    float perpLen = length(perp);
    vec3 e_phi = perpLen > 1e-5
      ? perp / perpLen
      : normalize(cross(e_r, abs(e_r.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));

    // Conserved photon angular momentum scaled cleanly by user lensing control
    float h = r0 * perpLen * mix(0.65, 1.45, clamp(uLensingStrength, 0.2, 1.5) * 0.65);
    float vl = dot(rd, e_r);

    // Proper radial coordinate l starts positive on camera's universe side
    float l = sqrt(max(r0 * r0 - b0 * b0, 1e-4));
    float lEscape = sqrt(max(rBound * rBound - b0 * b0, 1e-2));
    float phi = 0.0;
    float r = r0;

    float dither = ign(gl_FragCoord.xy);
    int steps = int(clamp(uMaxSteps, 26.0, 56.0));
    float dlScale = (rBound / float(steps)) * 1.35;
    float minR = r;
    bool crossedThroat = false;

    for (int i = 0; i < 56; i++) {
      if (i >= steps) break;

      r = sqrt(b0 * b0 + l * l);
      minR = min(minR, r);

      // Adaptive step size: tiny near throat for sharp Einstein ring, larger in far field
      float ds = clamp(0.11 * r, 0.045, dlScale) * (i == 0 ? 0.65 + 0.70 * dither : 1.0);

      // Velocity-Verlet geodesic advance in Morris–Thorne metric:
      //   d^2 l / d_lambda^2 = h^2 * l / r^4,   d phi / d_lambda = h / r^2
      float r2 = r * r;
      float r4 = r2 * r2;
      float a0 = (h * h * l) / r4;
      float omega0 = h / r2;

      float vlHalf = vl + 0.5 * a0 * ds;
      float lNext = l + vlHalf * ds;
      float rNext = sqrt(b0 * b0 + lNext * lNext);
      float rNext2 = rNext * rNext;
      float a1 = (h * h * lNext) / (rNext2 * rNext2);
      float vlNext = vlHalf + 0.5 * a1 * ds;
      float omega1 = h / rNext2;

      phi += 0.5 * (omega0 + omega1) * ds;
      if (l * lNext <= 0.0) {
        crossedThroat = true;
      }
      l = lNext;
      vl = vlNext;

      if (abs(l) > lEscape) break;
    }

    r = sqrt(b0 * b0 + l * l);
    if (l < 0.0) {
      crossedThroat = true;
    }

    // Asymptotic 3D ray exit direction preserves signed vl across l = 0 into Universe B
    vec3 outRadial = cos(phi) * e_r + sin(phi) * e_phi;
    vec3 outTangent = -sin(phi) * e_r + cos(phi) * e_phi;
    vec3 exitDir = normalize(vl * outRadial + clamp(h / max(r, 1e-3), 0.0, 0.999) * outTangent);

    // Pick which universe the ray exits into: opposite cube when passing through l = 0 throat
    float destSide = crossedThroat ? -uCameraSide : uCameraSide;
    vec3 skyColor = destSide > 0.0
      ? textureCube(uUniverseACube, exitDir).rgb
      : textureCube(uUniverseBCube, exitDir).rgb;

    // Crisp Einstein-ring azimuthal star-streaking along grazing throat rays
    float shearArc = smoothstep(0.75, 2.6, phi) * exp(-abs(h - b0) / max(b0, 0.5) * 4.5);
    if (shearArc > 0.02) {
      vec3 streakA = destSide > 0.0
        ? textureCube(uUniverseACube, normalize(exitDir + outTangent * (0.028 * shearArc))).rgb
        : textureCube(uUniverseBCube, normalize(exitDir + outTangent * (0.028 * shearArc))).rgb;
      vec3 streakB = destSide > 0.0
        ? textureCube(uUniverseACube, normalize(exitDir - outTangent * (0.028 * shearArc))).rgb
        : textureCube(uUniverseBCube, normalize(exitDir - outTangent * (0.028 * shearArc))).rgb;
      skyColor = mix(skyColor, max(skyColor, (streakA + streakB) * 0.68), 0.72 * shearArc);
    }

    // Smooth edge feathering eliminates sphere seam while keeping throat portal 100% opaque
    float deflection = acos(clamp(dot(rd, exitDir), -1.0, 1.0));
    float boundRatio = length(cross(ro, rd)) / rBound;
    float edgeFeather = smoothstep(1.0, 0.62, boundRatio);
    float lensingWeight = crossedThroat
      ? 1.0
      : smoothstep(0.025, 0.24, deflection) * edgeFeather;

    // Crisp gleaming photon-ring shimmer strictly along critical impact horizon h ~ b0 (zero interior ringing)
    float ringDist = abs(h - b0) / b0;
    float photonRing = (exp(-ringDist * 34.0) * 0.90 + exp(-ringDist * 10.0) * 0.12) * edgeFeather;
    vec3 haloCol = destSide < 0.0
      ? vec3(0.42, 0.96, 0.88)
      : vec3(1.0, 0.76, 0.36);

    vec3 haloGlow = haloCol * photonRing * uShowExoticHalo;
    vec3 finalRgb = skyColor * lensingWeight + haloGlow;
    float finalAlpha = clamp(max(lensingWeight, photonRing * 0.72 * uShowExoticHalo), 0.0, 1.0);
    if (finalAlpha < 0.004) discard;

    gl_FragColor = vec4(finalRgb, finalAlpha);
  }
`;

export const BINARY_BH_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform samplerCube uSkyCube;
  uniform float uTime;
  uniform vec3 uCore0Pos;
  uniform vec3 uCore1Pos;
  uniform float uRs0;
  uniform float uRs1;
  uniform float uSeparation;
  uniform float uOrbitalAngle;
  uniform float uCoalesceProgress;
  uniform float uGwWaveAmp;
  uniform float uGwWavePhase;
  uniform float uGwWaveRadius;
  uniform float uContactFlash;
  uniform float uDiskIntensity;
  uniform float uBoundRadius;
  uniform float uMaxSteps;

  varying vec3 vWorldPos;

  float ign(vec2 pixel) {
    return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31bh(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  // Fast 3-octave band-limited 2D FBM for silky turbulent accretion filaments (no radial stripes)
  float fbmPlasma(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      v += a * noise2(p);
      p = rot * p * 2.03 + vec2(13.7, 27.3);
      a *= 0.48;
    }
    return v;
  }

  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / max(k, 1e-4), 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  // Planckian HDR ramp: deep molten crimson-amber (receding) -> amber -> gold -> blue-white (approaching)
  vec3 blackbodyLinearRGB(float kelvin) {
    float t = clamp((kelvin - 1500.0) / 19500.0, 0.0, 1.0);
    vec3 crimsonAmber = vec3(0.42, 0.014, 0.002);
    vec3 moltenOrange = vec3(1.0, 0.17, 0.012);
    vec3 blazingGold = vec3(1.0, 0.58, 0.16);
    vec3 hotWhiteGold = vec3(1.0, 0.92, 0.82);
    vec3 dopplerBlueWhite = vec3(0.76, 0.90, 1.0);
    if (t < 0.24) return mix(crimsonAmber, moltenOrange, t / 0.24);
    if (t < 0.52) return mix(moltenOrange, blazingGold, (t - 0.24) / 0.28);
    if (t < 0.80) return mix(blazingGold, hotWhiteGold, (t - 0.52) / 0.28);
    return mix(hotWhiteGold, dopplerBlueWhite, (t - 0.80) / 0.20);
  }

  // Crisp, non-flickering lensed background stars + subtle diagonal Milky Way band
  vec3 sampleCrispBackground(vec3 dir, vec3 skyCubeSample) {
    vec3 mwDir = mat3(
      0.72,  0.54, -0.43,
     -0.48,  0.84,  0.25,
      0.50,  0.03,  0.87
    ) * dir;
    float mwLat = mwDir.y;
    float mwBand = exp(-pow(mwLat * 4.4, 2.0));
    float mwTex = noise2(vec2(atan(mwDir.z, mwDir.x) * 2.2, mwLat * 5.0));
    float mwRift = smoothstep(0.35, 0.78, noise2(vec2(atan(mwDir.z, mwDir.x) * 4.5 + 3.1, mwLat * 11.0)));
    vec3 mwCol = mix(vec3(0.018, 0.032, 0.068), vec3(0.095, 0.072, 0.048), mwTex) * mwBand * (1.0 - 0.62 * mwRift);

    // Dual-layer smooth Gaussian pinhole stars (zero sub-pixel aliasing)
    vec3 p1 = dir * 92.0;
    vec3 c1 = floor(p1);
    vec3 l1 = fract(p1) - 0.5;
    float h1 = hash31bh(c1);
    vec3 starCol = vec3(0.0);
    if (h1 > 0.945) {
      vec3 j1 = (vec3(hash31bh(c1 + 17.1), hash31bh(c1 + 41.3), hash31bh(c1 + 79.7)) - 0.5) * 0.52;
      float d2 = dot(l1 - j1, l1 - j1);
      float mag = (h1 - 0.945) / 0.055;
      vec3 tint = mix(vec3(0.68, 0.86, 1.0), vec3(1.0, 0.82, 0.58), hash31bh(c1 + 113.5));
      starCol += tint * exp(-d2 * 52.0) * pow(mag, 1.8) * (1.15 + 1.45 * mwBand);
    }

    vec3 p2 = dir * 145.0;
    vec3 c2 = floor(p2);
    vec3 l2 = fract(p2) - 0.5;
    float h2 = hash31bh(c2 + 211.0);
    if (h2 > 0.972) {
      vec3 j2 = (vec3(hash31bh(c2 + 29.3), hash31bh(c2 + 53.9), hash31bh(c2 + 91.1)) - 0.5) * 0.48;
      float d2b = dot(l2 - j2, l2 - j2);
      float mag2 = (h2 - 0.972) / 0.028;
      vec3 tint2 = mix(vec3(0.75, 0.90, 1.0), vec3(1.0, 0.74, 0.42), hash31bh(c2 + 157.1));
      starCol += tint2 * exp(-d2b * 58.0) * mag2 * 1.45;
    }

    return skyCubeSample * 1.15 + mwCol + starCol;
  }

  vec4 sampleCircumbinaryPlasma(vec3 hitPos, vec3 rayDir) {
    // Propagating quadrupole spacetime strain (h_+, h_x) across the circumbinary disk
    float rRaw = length(hitPos.xz);
    float rawPhi = atan(hitPos.z, hitPos.x);
    float waveFront = mod(uGwWaveRadius - 6.0, max(uBoundRadius, 16.0) * 0.95) + 6.0;
    float diskWave = exp(-pow((rRaw - waveFront) / 5.0, 2.0)) * uGwWaveAmp * smoothstep(2.0, 4.5, rRaw);
    float hPlus = sin(2.0 * rawPhi - uGwWavePhase + rRaw * 0.32) * diskWave;
    float hCross = cos(2.0 * rawPhi - uGwWavePhase + rRaw * 0.32) * diskWave;
    vec3 strainedPos = vec3(
      hitPos.x * (1.0 + hPlus * 0.075) + hitPos.z * (hCross * 0.055),
      hitPos.y,
      hitPos.z * (1.0 - hPlus * 0.075) + hitPos.x * (hCross * 0.055)
    );

    float r = length(strainedPos.xz);
    float innerGap = max(uSeparation * 0.88, 2.38 * (uRs0 + uRs1)) * (1.0 - 0.50 * uCoalesceProgress);
    float outerDisk = 12.2;

    float d0 = length(strainedPos.xz - uCore0Pos.xz);
    float d1 = uRs1 > 0.02 ? length(strainedPos.xz - uCore1Pos.xz) : 99.0;

    float mini0 = (uRs0 > 0.05)
      ? smoothstep(uRs0 * 1.44, uRs0 * 2.08, d0) * smoothstep(max(uRs0 * 3.8, uSeparation * 0.44), uRs0 * 2.35, d0)
      : 0.0;
    float mini1 = (uRs1 > 0.05)
      ? smoothstep(uRs1 * 1.44, uRs1 * 2.08, d1) * smoothstep(max(uRs1 * 3.8, uSeparation * 0.42), uRs1 * 2.35, d1)
      : 0.0;

    float circum = smoothstep(innerGap * 0.72, innerGap * 1.18, r) * smoothstep(outerDisk, outerDisk * 0.42, r);
    float densityMask = max(circum, max(mini0, mini1) * 1.08);
    if (densityMask < 0.01) return vec4(0.0);

    // Silky azimuthally sheared 3-octave FBM filaments (zero radial woodgrain stripes)
    float phi = atan(strainedPos.z, strainedPos.x);
    float logR = log(max(r, 0.55));
    float omegaShear = uTime * 2.5 / pow(max(r, 1.15), 1.38);
    float shearAngle = phi - uOrbitalAngle * 0.68 + omegaShear - logR * 2.35;
    vec2 ringCoord = vec2(cos(shearAngle), sin(shearAngle));

    float turbA = fbmPlasma(ringCoord * 1.75 + vec2(logR * 1.65 - uTime * 0.28, uTime * 0.19));
    float turbB = fbmPlasma(ringCoord * 3.15 + vec2(-logR * 2.10, -uTime * 0.36));
    float filament = pow(clamp(mix(turbA, turbB, 0.42) * 1.18, 0.0, 1.0), 1.25);
    float twoArmTide = 0.56 + 0.44 * cos(2.0 * (phi - uOrbitalAngle) - logR * 2.2);

    // Subtle darker dusty outer rim absorbs & warms edge opacity naturally
    float outerDustRim = smoothstep(outerDisk * 0.66, outerDisk * 0.98, r);
    float plasma = densityMask * (0.28 + 1.15 * filament) * twoArmTide * (1.0 - 0.34 * outerDustRim);

    // Strong relativistic Doppler beaming: dot(orbitalVelocity, viewRay)
    vec3 velDir = normalize(vec3(-strainedPos.z, 0.0, strainedPos.x) + 1e-4);
    float beta = clamp(sqrt(0.54 / max(r, 1.12)), 0.0, 0.64);
    float vDotView = dot(velDir, -normalize(rayDir));
    float gDoppler = 1.0 / max(1.0 - beta * vDotView, 0.36);

    float heat = clamp(1.0 - (r - 1.4) / outerDisk, 0.0, 1.0);
    float baseT = mix(1950.0, 11800.0, pow(heat, 1.15)) + max(mini0, mini1) * 3200.0 + uCoalesceProgress * 1800.0 + diskWave * 2200.0;
    float obsT = clamp(baseT * pow(gDoppler, 0.85) * (1.0 - 0.25 * outerDustRim), 1500.0, 22500.0);

    float rawBeam = pow(gDoppler, 2.75);
    float beam = rawBeam / (1.0 + 0.06 * rawBeam);

    vec3 col = blackbodyLinearRGB(obsT) * plasma * beam * uDiskIntensity * (1.05 - 0.32 * outerDustRim);
    float alpha = clamp(plasma * (0.76 + 0.16 * outerDustRim), 0.0, 0.92);
    return vec4(col, alpha);
  }

  void main() {
    vec3 ro = cameraPosition;
    vec3 rd = normalize(vWorldPos - cameraPosition);

    float rBound = max(uBoundRadius, 16.0);
    float b = dot(ro, rd);
    float c = dot(ro, ro) - rBound * rBound;
    float disc = b * b - c;
    if (disc <= 0.0) discard;

    float sqrtDisc = sqrt(disc);
    float tEnter = max(-b - sqrtDisc, 0.0);
    float tExit = -b + sqrtDisc;
    if (tExit <= tEnter) discard;

    int steps = int(clamp(uMaxSteps, 48.0, 68.0));
    float farStepMin = max((tExit - tEnter) / float(steps) * 1.45, 0.88);
    float jitter = 0.86 + 0.28 * ign(gl_FragCoord.xy);

    vec3 p = ro + rd * tEnter;
    vec3 dir = rd;

    float secWeight = 1.0 - smoothstep(0.76, 0.96, uCoalesceProgress);
    float effRs1 = uRs1 * secWeight;

    vec3 accumCol = vec3(0.0);
    float trans = 1.0;
    bool captured = false;
    float minRatio = 99.0;
    int diskHits = 0;

    for (int i = 0; i < 68; i++) {
      if (i >= steps) break;

      vec3 r0Vec = p - uCore0Pos;
      vec3 r1Vec = p - uCore1Pos;
      float r0Sq = dot(r0Vec, r0Vec) + 1e-5;
      float r1Sq = dot(r1Vec, r1Vec) + 1e-5;
      float r0 = sqrt(r0Sq);
      float r1 = sqrt(r1Sq);

      float ratio0 = uRs0 > 0.01 ? r0 / uRs0 : 99.0;
      float ratio1 = effRs1 > 0.01 ? r1 / effRs1 : 99.0;
      float curRatio = effRs1 > 0.01 ? smin(ratio0, ratio1, 0.14) : ratio0;
      minRatio = min(minRatio, curRatio);

      if (ratio0 <= 1.03 || ratio1 <= 1.03) {
        captured = true;
        break;
      }

      // Smooth adaptive geodesic stepping: fine inside r < 3.5 R_s, smooth ramp to far-field
      float nearDist = min(r0, effRs1 > 0.01 ? r1 : r0);
      float stepFactor = mix(0.068, 0.165, smoothstep(1.8, 3.6, curRatio));
      float ds = clamp(stepFactor * nearDist, 0.032, farStepMin);
      if (i == 0) {
        ds *= jitter;
      }

      // Dual-center Schwarzschild null-geodesic bending
      float rd0 = dot(r0Vec, dir);
      float perp0Sq = max(r0Sq - rd0 * rd0, 0.0);
      vec3 accel = -1.5 * uRs0 * (perp0Sq / (r0Sq * r0Sq * r0)) * r0Vec;

      if (effRs1 > 0.01) {
        float rd1 = dot(r1Vec, dir);
        float perp1Sq = max(r1Sq - rd1 * rd1, 0.0);
        accel += -1.5 * effRs1 * (perp1Sq / (r1Sq * r1Sq * r1)) * r1Vec;
      }

      vec3 nextDir = normalize(dir + accel * ds);
      vec3 nextP = p + 0.5 * (dir + nextDir) * ds;

      // Exact continuous segment closest approach prevents step slicing along horizon/photon ring
      vec3 seg = nextP - p;
      float segLenSq = max(dot(seg, seg), 1e-6);
      float tSeg0 = clamp(dot(uCore0Pos - p, seg) / segLenSq, 0.0, 1.0);
      float segRatio0 = uRs0 > 0.01 ? length((p + seg * tSeg0) - uCore0Pos) / uRs0 : 99.0;
      float segRatio = segRatio0;
      if (effRs1 > 0.01) {
        float tSeg1 = clamp(dot(uCore1Pos - p, seg) / segLenSq, 0.0, 1.0);
        float segRatio1 = length((p + seg * tSeg1) - uCore1Pos) / effRs1;
        segRatio = smin(segRatio0, segRatio1, 0.14);
      }
      minRatio = min(minRatio, segRatio);
      if (segRatio0 <= 1.03 || (effRs1 > 0.01 && segRatio <= 1.03)) {
        captured = true;
        break;
      }

      // Equatorial accretion plane crossing
      if (uDiskIntensity > 0.01 && p.y * nextP.y <= 0.0) {
        float tHit = abs(p.y) / max(abs(p.y - nextP.y), 1e-5);
        vec3 hitPos = mix(p, nextP, tHit);
        vec4 diskSample = sampleCircumbinaryPlasma(hitPos, dir);
        if (diskSample.a > 0.005) {
          float orderAtten = diskHits == 0 ? 1.0 : (diskHits == 1 ? 0.88 : 0.42);
          accumCol += trans * diskSample.rgb * orderAtten;
          trans *= 1.0 - diskSample.a * orderAtten;
          diskHits++;
          if (trans < 0.02) break;
        }
      }

      p = nextP;
      dir = nextDir;

      if (dot(p, p) > rBound * rBound * 1.02 && i > 2) break;
    }

    // Strict pure #000000 inside captured horizons; smooth sub-pixel anti-aliased edge on grazing capture
    float shadowClear = captured ? 0.0 : smoothstep(1.03, 1.16, minRatio);
    if (shadowClear <= 0.002) {
      vec3 capCol = (1.0 - trans) < 0.01 ? vec3(0.0) : accumCol;
      gl_FragColor = vec4(capCol, 1.0);
      return;
    }

    // Razor-thin, ~3x sharper n=1 photon ring strictly outside pure black shadow
    float rimGlow =
      exp(-pow((minRatio - 1.48) / 0.054, 2.0)) *
      smoothstep(1.18, 1.38, minRatio) *
      (1.38 + 0.52 * uCoalesceProgress);
    vec3 ringGlow = vec3(1.0, 0.78, 0.44) * rimGlow * (0.85 + 0.45 * uDiskIntensity);
    accumCol += trans * ringGlow * shadowClear;

    // Brief (~0.4s) incandescent blue-white energy flash right at Horizon Contact
    if (uContactFlash > 0.005) {
      float flashRadius = mix(1.56, 5.4, 1.0 - uContactFlash);
      float shockRing = exp(-pow((minRatio - flashRadius) / 0.42, 2.0));
      float innerBurst = exp(-pow((minRatio - 1.54) / 0.24, 2.0)) * smoothstep(1.24, 1.42, minRatio);
      vec3 flashCol = vec3(0.68, 0.90, 1.0) * (shockRing * 0.95 + innerBurst * 1.35) * uContactFlash;
      accumCol += trans * flashCol * shadowClear;
    }

    vec3 outDir = normalize(dir);
    float deflection = acos(clamp(dot(rd, outDir), -1.0, 1.0));
    float boundRatio = length(cross(ro, rd)) / rBound;
    float edgeFeather = smoothstep(1.0, 0.64, boundRatio);

    float rayImpact = length(cross(ro, rd));
    float waveFront = mod(uGwWaveRadius - 6.0, rBound * 0.95) + 6.0;
    float waveBand = exp(-pow((rayImpact - waveFront) / 4.8, 2.0));
    float gwMask = mix(0.24, 1.0, waveBand) * edgeFeather * uGwWaveAmp;

    vec3 skyCol = vec3(0.0);
    vec3 gwTint = vec3(0.0);
    float lensingWeight = 0.0;

    if (trans > 0.01) {
      if (uGwWaveAmp > 0.01) {
        float skyPhi = atan(outDir.z, outDir.x);
        float skyTheta = acos(clamp(outDir.y, -1.0, 1.0));
        float strainPlus = sin(2.0 * skyPhi - uGwWavePhase + skyTheta * 5.2) * gwMask;
        float strainCross = cos(2.0 * skyPhi - uGwWavePhase + skyTheta * 5.2) * gwMask;
        vec3 tang = normalize(cross(outDir, abs(outDir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        vec3 bitang = normalize(cross(outDir, tang));
        outDir = normalize(outDir + tang * (strainPlus * 0.052) + bitang * (strainCross * 0.032));
        gwTint = vec3(0.16, 0.42, 0.92) * pow(max(strainPlus, 0.0), 1.6) * waveBand * 0.22;
      }
      vec3 cubeCol = textureCube(uSkyCube, outDir).rgb;
      skyCol = sampleCrispBackground(outDir, cubeCol);
      lensingWeight = max(
        smoothstep(0.025, 0.22, deflection) * edgeFeather,
        smoothstep(0.08, 0.35, gwMask) * 0.58
      );
    }

    float diskOpacity = 1.0 - trans;
    vec3 finalRgb = accumCol + trans * (skyCol * lensingWeight + gwTint) * shadowClear;
    float shadowOcc = 1.0 - shadowClear;
    float finalAlpha = clamp(
      max(shadowOcc, max(diskOpacity, max(lensingWeight, max(rimGlow * 0.72, uContactFlash * 0.45)))),
      0.0,
      1.0
    );
    if (finalAlpha < 0.004) discard;

    gl_FragColor = vec4(finalRgb, finalAlpha);
  }
`;

export const COSMIC_VOID_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aBrightness;
  attribute float aIsVoid;

  uniform float uPixelRatio;
  uniform float uLambda;
  uniform float uTime;
  uniform float uVoidDepth;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float r = max(length(position), 0.1);
    // Accelerated Dark Energy expansion: underdense void boundary stretches mildly faster than bound clusters
    float expansionBoost = mix(0.08, 0.24, smoothstep(14.0, 38.0, r));
    float cycle = sin(uTime * 0.22) * 0.5 + 0.5;
    float scale = 1.0 + uLambda * expansionBoost * cycle;
    vec3 pos = position * scale;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float dist = max(-mvPos.z, 1.2);
    // Subtle cosmological redshift tint on high-distance web clusters
    float redshift = smoothstep(22.0, 72.0, r) * (0.12 + 0.25 * uLambda);
    vColor = mix(aColor, vec3(1.0, 0.42, 0.24), clamp(redshift, 0.0, 0.55));

    float depthDim = aIsVoid > 0.5 ? mix(1.0, 0.28, clamp(uVoidDepth, 0.0, 1.0)) : 1.0;
    float distAtten = clamp(1.25 - dist / 240.0, 0.32, 1.25);
    vAlpha = aBrightness * depthDim * distAtten;

    gl_PointSize = clamp(aSize * uPixelRatio * (112.0 / dist), 1.3, 11.5);
  }
`;

export const COSMIC_VOID_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float core = exp(-d * d * 42.0);
    float halo = exp(-d * d * 10.5) * 0.42;
    float intensity = (core * 1.45 + halo) * smoothstep(0.5, 0.14, d) * vAlpha;
    vec3 col = mix(vColor, vec3(1.0), smoothstep(0.65, 1.0, core) * 0.22);

    gl_FragColor = vec4(col * min(intensity, 2.0), clamp(intensity, 0.0, 1.0));
  }
`;

export const COSMIC_WEB_FILAMENT_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAcross;

  uniform float uLambda;
  uniform float uTime;
  uniform float uVoidDepth;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vAcross;

  void main() {
    float r = max(length(position), 0.1);
    float expansionBoost = mix(0.08, 0.24, smoothstep(14.0, 38.0, r));
    float cycle = sin(uTime * 0.22) * 0.5 + 0.5;
    vec3 pos = position * (1.0 + uLambda * expansionBoost * cycle);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float dist = max(-mvPos.z, 2.0);
    float atten = clamp(1.22 - dist / 195.0, 0.24, 1.0);
    vColor = aColor;
    vAcross = aAcross;
    vAlpha = (0.24 + 0.10 * sin(r * 0.22 - uTime * 0.8)) * atten * mix(1.0, 0.80, clamp(uVoidDepth, 0.0, 1.0));
  }
`;

export const COSMIC_WEB_FILAMENT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vAcross;

  void main() {
    // Soft translucent Gaussian cross-section for IllustrisTNG volumetric web tendrils
    float core = exp(-vAcross * vAcross * 14.0) * 0.95;
    float aura = exp(-vAcross * vAcross * 3.8) * 0.42;
    float edgeFade = smoothstep(1.0, 0.18, abs(vAcross));
    float alpha = (core + aura) * edgeFade * vAlpha;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(vColor * alpha * 1.45, clamp(alpha, 0.0, 0.85));
  }
`;

export const TDE_PLUNGE_STAR_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const TDE_PLUNGE_STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uOpacity;

  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  float hash3p(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3p(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n0 = mix(hash3p(i), hash3p(i + vec3(1, 0, 0)), f.x);
    float n1 = mix(hash3p(i + vec3(0, 1, 0)), hash3p(i + vec3(1, 1, 0)), f.x);
    float n2 = mix(hash3p(i + vec3(0, 0, 1)), hash3p(i + vec3(1, 0, 1)), f.x);
    float n3 = mix(hash3p(i + vec3(0, 1, 1)), hash3p(i + vec3(1, 1, 1)), f.x);
    return mix(mix(n0, n1, f.y), mix(n2, n3, f.y), f.z);
  }

  void main() {
    if (uOpacity <= 0.01) discard;
    vec3 n = normalize(vLocalPos);
    float gran = noise3p(n * 5.2 + vec3(uTime * 0.45, -uTime * 0.35, 0.0)) * 0.65
               + noise3p(n * 11.4 - vec3(uTime * 0.7)) * 0.35;
    float mu = clamp(dot(normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
    float limb = 0.38 + 0.62 * pow(mu, 0.55);
    float corona = pow(1.0 - mu, 2.8) * 1.15;

    vec3 solarCore = mix(vec3(1.0, 0.36, 0.06), vec3(1.0, 0.84, 0.36), smoothstep(0.28, 0.78, gran));
    vec3 col = solarCore * (limb * 1.85) + vec3(1.0, 0.62, 0.18) * corona;
    gl_FragColor = vec4(col * uOpacity, uOpacity);
  }
`;

export const TDE_STAR_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aHeat;
  attribute vec3 aVel;

  uniform float uPixelRatio;
  uniform float uSchwarzschildR;

  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vScreenDir;
  varying float vStreak;

  void main() {
    vec4 clipCurr = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec4 clipAhead = projectionMatrix * modelViewMatrix * vec4(position + aVel * 0.24, 1.0);
    gl_Position = clipCurr;

    vec2 ndcCurr = clipCurr.xy / max(abs(clipCurr.w), 1e-4);
    vec2 ndcAhead = clipAhead.xy / max(abs(clipAhead.w), 1e-4);
    vec2 vel2D = (ndcAhead - ndcCurr) * vec2(1.0, -1.0); // gl_PointCoord +y runs downward
    float velLen = length(vel2D);
    vScreenDir = velLen > 1e-4 ? vel2D / velLen : vec2(1.0, 0.0);

    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(-mvPos.z, 1.2);
    // Analytical event-horizon shadow occlusion for debris streams passing behind the BH
    vec3 ray = position - cameraPosition;
    float rayLen = max(length(ray), 1e-4);
    vec3 dir = ray / rayLen;
    float tClosest = dot(-cameraPosition, dir);
    float shadowOcc = 1.0;
    if (tClosest > 0.0 && tClosest < rayLen) {
      float impactR = length(cameraPosition + dir * tClosest);
      shadowOcc = smoothstep(uSchwarzschildR * 2.48, uSchwarzschildR * 2.76, impactR);
    }

    // Molten solar river: deep crimson edges -> molten orange -> solar gold -> white-hot / UV blue-white Eddington shock
    vec3 deepRed = vec3(0.88, 0.16, 0.02);
    vec3 moltenOrange = vec3(1.0, 0.44, 0.07);
    vec3 solarGold = vec3(1.0, 0.80, 0.34);
    vec3 eddingtonShock = vec3(0.62, 0.89, 1.0);
    vec3 streamCol = mix(deepRed, moltenOrange, smoothstep(0.08, 0.38, aHeat));
    streamCol = mix(streamCol, solarGold, smoothstep(0.36, 0.72, aHeat));
    vColor = mix(streamCol, eddingtonShock, smoothstep(0.74, 1.0, aHeat) * 0.88);
    vAlpha = (0.14 + 0.28 * aHeat) * shadowOcc;

    float speedStretch = clamp(velLen * 22.0 + aHeat * 0.55, 0.0, 1.0);
    vStreak = speedStretch;
    // Overlapping soft plasma wisps fuse into a continuous glowing river (not discrete sparklers)
    float basePx = (aSize * 1.45 + aHeat * 1.85 + speedStretch * 3.8) * uPixelRatio * (62.0 / dist);
    gl_PointSize = clamp(basePx, 2.4, 20.0);
  }
`;

export const TDE_STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vScreenDir;
  varying float vStreak;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    vec2 perpDir = vec2(-vScreenDir.y, vScreenDir.x);
    float along = dot(uv, vScreenDir);
    float across = dot(uv, perpDir);

    // Soft overlapping velocity-aligned molten plasma wisp
    float alongScale = mix(0.95, 0.42, vStreak);
    float acrossScale = mix(1.05, 1.75, vStreak);
    float distSq = across * across * (acrossScale * acrossScale) + along * along * (alongScale * alongScale);
    if (distSq > 0.25) discard;

    float d = sqrt(distSq);
    float hotCore = exp(-distSq * 30.0);
    float softGas = exp(-distSq * 7.8) * 0.62;
    float intensity = (hotCore * 0.92 + softGas) * smoothstep(0.5, 0.08, d) * vAlpha;
    vec3 edgeRed = mix(vec3(0.92, 0.20, 0.03), vColor, smoothstep(0.45, 0.12, d));
    vec3 col = mix(edgeRed, vec3(1.0, 0.96, 0.88), smoothstep(0.55, 1.0, hotCore) * 0.35);
    gl_FragColor = vec4(col * min(intensity, 1.35), clamp(intensity, 0.0, 1.0));
  }
`;

export const TDE_BH_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform samplerCube uSkyCube;
  uniform float uSchwarzschildR;
  uniform float uBoundRadius;
  uniform float uMaxSteps;
  uniform float uTime;
  uniform float uFlareProgress;

  varying vec3 vWorldPos;

  void main() {
    vec3 ro = cameraPosition;
    vec3 rd = normalize(vWorldPos - cameraPosition);

    float rBound = max(uBoundRadius, 8.5);
    float rs = max(uSchwarzschildR, 0.4);
    float b = dot(ro, rd);
    float c = dot(ro, ro) - rBound * rBound;
    float disc = b * b - c;
    if (disc <= 0.0) discard;

    float sqrtDisc = sqrt(disc);
    float tEnter = max(-b - sqrtDisc, 0.0);
    float tExit = -b + sqrtDisc;
    if (tExit <= tEnter) discard;

    vec3 p = ro + rd * tEnter;
    vec3 dir = rd;
    int steps = int(clamp(uMaxSteps, 36.0, 48.0));
    float farStepMin = max((tExit - tEnter) / float(steps) * 1.45, 0.42);

    bool captured = false;
    float minRatio = 99.0;
    vec3 flareGlow = vec3(0.0);

    for (int i = 0; i < 48; i++) {
      if (i >= steps) break;
      float r2 = dot(p, p) + 1e-5;
      float r = sqrt(r2);
      float ratio = r / rs;
      minRatio = min(minRatio, ratio);

      if (ratio <= 1.04) {
        captured = true;
        break;
      }

      float ds = clamp(mix(0.072, 0.165, smoothstep(1.8, 3.5, ratio)) * r, 0.03, farStepMin);
      float rdDot = dot(p, dir);
      float perpSq = max(r2 - rdDot * rdDot, 0.0);
      vec3 accel = -1.5 * rs * (perpSq / (r2 * r2 * r)) * p;

      vec3 nextDir = normalize(dir + accel * ds);
      vec3 nextP = p + 0.5 * (dir + nextDir) * ds;

      // Exact continuous closest approach along [p, nextP] for alias-free shadow & photon ring
      vec3 seg = nextP - p;
      float tSeg = clamp(dot(-p, seg) / max(dot(seg, seg), 1e-6), 0.0, 1.0);
      float segRatio = length(p + seg * tSeg) / rs;
      minRatio = min(minRatio, segRatio);
      if (segRatio <= 1.04) {
        captured = true;
        break;
      }

      // Newborn swirling fiery accretion disk during Eddington disruption flare
      if (uFlareProgress > 0.02 && p.y * nextP.y <= 0.0) {
        float tHit = abs(p.y) / max(abs(p.y - nextP.y), 1e-5);
        vec3 hit = mix(p, nextP, tHit);
        float hr = length(hit.xz) / rs;
        if (hr > 2.7 && hr < 6.4) {
          float ang = atan(hit.z, hit.x) - uTime * 2.4 - log(hr) * 2.8;
          float swirl = 0.45 + 0.55 * sin(ang * 2.0 + hr * 1.8);
          float band = exp(-pow((hr - 3.9) / 1.05, 2.0)) * (0.28 + 0.72 * swirl);
          vec3 ringTint = mix(vec3(1.0, 0.46, 0.10), vec3(0.62, 0.88, 1.0), smoothstep(4.5, 2.8, hr) * 0.65);
          flareGlow += ringTint * band * uFlareProgress * 0.18;
        }
      }

      p = nextP;
      dir = nextDir;

      if (dot(p, p) > rBound * rBound * 1.02 && i > 2) break;
    }

    float shadowClear = captured ? 0.0 : smoothstep(1.04, 1.16, minRatio);
    if (shadowClear <= 0.002) {
      gl_FragColor = vec4(flareGlow, 1.0);
      return;
    }

    // Razor-sharp, silky-smooth 1.5 R_s Einstein photon ring
    float rim = exp(-pow((minRatio - 1.48) / 0.056, 2.0)) * smoothstep(1.18, 1.38, minRatio) * 1.45;
    vec3 rimGlow = mix(vec3(1.0, 0.80, 0.48), vec3(0.74, 0.92, 1.0), uFlareProgress * 0.35) * rim * shadowClear;

    vec3 outDir = normalize(dir);
    float deflection = acos(clamp(dot(rd, outDir), -1.0, 1.0));
    float boundRatio = length(cross(ro, rd)) / rBound;
    float edgeFeather = smoothstep(1.0, 0.52, boundRatio);
    float lensingWeight = smoothstep(0.022, 0.22, deflection) * edgeFeather;

    vec3 skyCol = textureCube(uSkyCube, outDir).rgb;
    vec3 finalRgb = flareGlow + rimGlow + skyCol * lensingWeight * shadowClear;
    float finalAlpha = clamp(max(1.0 - shadowClear, max(lensingWeight, max(rim * 0.75, length(flareGlow) * 0.65))), 0.0, 1.0);
    if (finalAlpha < 0.004) discard;

    gl_FragColor = vec4(finalRgb, finalAlpha);
  }
`;
