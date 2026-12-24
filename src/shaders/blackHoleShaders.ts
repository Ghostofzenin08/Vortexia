/**
 * General-relativistic Schwarzschild black hole bounding-sphere raymarcher.
 *
 * Integrates null geodesics in the orbital plane using 4th-order Runge-Kutta on
 * the Binet equation in dimensionless Schwarzschild units (R_s = 2M = 1, u = 1/r):
 *   d^2 u / dphi^2 + u = 1.5 * u^2
 *
 * Features:
 *   - Linear-light Planckian blackbody emission for AgX HDR tone mapping (no
 *     double-gamma beige washout).
 *   - IGN-dithered adaptive RK4 integration + clean photon-sphere capture guard
 *     (eliminates concentric banding and triangular rim kinks).
 *   - Razor-sharp secondary Einstein photon ring along the critical shadow rim.
 *   - Seamless uCoreReveal optical crossfade from galactic nucleus to core dive.
 */

export const BLACK_HOLE_RAYMARCH_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const BLACK_HOLE_RAYMARCH_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform samplerCube uGalaxyEnvCube;
  uniform float uHasEnvCube;
  uniform float uTime;
  uniform float uSchwarzschildR;
  uniform float uBoundRadius;
  uniform float uDiskIntensity;
  uniform float uLensingOpacity;
  uniform float uCoreReveal;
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

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += amp * noise2D(p);
      p = rot * p * 2.07 + vec2(17.1, 31.7);
      amp *= 0.46;
    }
    return v;
  }

  // Incandescent linear-light thermal plasma ramp (deep molten crimson -> amber -> blazing gold -> white-gold)
  vec3 blackbodyLinearRGB(float kelvin) {
    float t = clamp((kelvin - 1500.0) / 19500.0, 0.0, 1.0);
    vec3 deepCrimson = vec3(0.42, 0.014, 0.003);
    vec3 moltenAmber = vec3(1.0, 0.19, 0.016);
    vec3 blazingGold = vec3(1.0, 0.62, 0.18);
    vec3 hotWhiteGold = vec3(1.0, 0.94, 0.84);
    vec3 dopplerBlue = vec3(0.88, 0.94, 1.0);
    if (t < 0.24) {
      return mix(deepCrimson, moltenAmber, t / 0.24);
    } else if (t < 0.52) {
      return mix(moltenAmber, blazingGold, (t - 0.24) / 0.28);
    } else if (t < 0.82) {
      return mix(blazingGold, hotWhiteGold, (t - 0.52) / 0.30);
    }
    return mix(hotWhiteGold, dopplerBlue, (t - 0.82) / 0.18);
  }

  // Evaluate thin equatorial accretion disk emission & opacity at crossing hitPos (in R_s units)
  vec4 sampleAccretionDisk(vec3 hitPos, vec3 rayDirAtHit, float dither) {
    float r = length(hitPos.xz);
    float rIsco = 2.95;
    float rOut = 10.6;
    if (r < rIsco || r > rOut) return vec4(0.0);

    float tRad = clamp((r - rIsco) / (rOut - rIsco), 0.0, 1.0);
    float phi = atan(hitPos.z, hitPos.x);

    // Silky azimuthally sheared domain-warped FBM turbulence (zero matte horizontal banding)
    float omegaK = 14.0 / pow(r, 1.5);
    float shearAngle = phi + uTime * omegaK - 7.4 * log(r) + (dither - 0.5) * 0.08;
    vec2 ringCoord = vec2(cos(shearAngle), sin(shearAngle));
    vec2 warp = vec2(
      fbm(ringCoord * 1.9 + vec2(tRad * 2.1, -uTime * 0.18)),
      fbm(ringCoord * 1.9 + vec2(-tRad * 1.7 + 4.3, uTime * 0.21))
    ) - 0.5;

    float plasmaA = fbm(ringCoord * (2.25 + tRad * 2.1) + warp * 1.15 + vec2(tRad * 2.4, -uTime * 0.22));
    float plasmaB = fbm(ringCoord * (4.35 + tRad * 3.4) - warp * 0.85 + vec2(-tRad * 3.1, uTime * 0.34));
    float filaments = mix(plasmaA, plasmaB, 0.46);
    float density = pow(clamp(filaments * 1.24, 0.0, 1.0), 1.32);

    // Blazing hot ISCO core tapering cleanly into a darker velvety outer rim
    float innerRamp = smoothstep(rIsco, rIsco + 0.34, r);
    float outerFade = pow(1.0 - tRad, 1.95) * smoothstep(rOut, rOut - 2.3, r);
    float dustyOuterRim = smoothstep(7.8, 10.4, r);
    float ssFactor = pow(rIsco / r, 0.72) * pow(max(1.0 - sqrt(rIsco / r) * 0.90, 0.06), 0.25);
    float T_emit = 12200.0 * ssFactor * (1.0 - 0.30 * dustyOuterRim);

    // Prograde clockwise swirl so approaching side blazes incandescent white-gold on the LEFT
    float beta = clamp(sqrt(0.56 / max(r - 1.0, 0.5)), 0.0, 0.66);
    vec3 velTangent = normalize(vec3(hitPos.z, 0.0, -hitPos.x));
    vec3 photonToObs = -normalize(rayDirAtHit);
    float betaDotN = dot(velTangent * beta, photonToObs);

    float gamma = inversesqrt(max(1.0 - beta * beta, 0.05));
    float gravRedshift = sqrt(max(1.0 - 1.0 / r, 0.05));
    float gFactor = clamp(gravRedshift / (gamma * max(1.0 - betaDotN, 0.19)), 0.22, 2.55);

    float T_obs = clamp(T_emit * gFactor, 1500.0, 22800.0);
    vec3 emissionColor = blackbodyLinearRGB(T_obs);

    float rawBeaming = pow(gFactor, 3.75);
    float beaming = rawBeaming / (1.0 + 0.046 * rawBeaming);

    float profile = innerRamp * outerFade;
    float alpha = clamp(profile * (0.38 + 0.62 * density) * clamp(rawBeaming * 0.66, 0.26, 0.96), 0.0, 0.96);
    vec3 radiance =
      emissionColor *
      profile *
      (0.32 + 1.52 * density) *
      beaming *
      uDiskIntensity *
      1.68 *
      (1.0 - 0.36 * dustyOuterRim);

    return vec4(radiance, alpha);
  }

  // RK4 step for Schwarzschild null geodesic: u' = v, v' = 1.5*u^2 - u
  void rk4Step(inout float u, inout float v, float h) {
    float k1u = v;
    float k1v = 1.5 * u * u - u;

    float u2 = u + 0.5 * h * k1u;
    float v2 = v + 0.5 * h * k1v;
    float k2u = v2;
    float k2v = 1.5 * u2 * u2 - u2;

    float u3 = u + 0.5 * h * k2u;
    float v3 = v + 0.5 * h * k2v;
    float k3u = v3;
    float k3v = 1.5 * u3 * u3 - u3;

    float u4 = u + h * k3u;
    float v4 = v + h * k3v;
    float k4u = v4;
    float k4v = 1.5 * u4 * u4 - u4;

    u += (h / 6.0) * (k1u + 2.0 * k2u + 2.0 * k3u + k4u);
    v += (h / 6.0) * (k1v + 2.0 * k2v + 2.0 * k3v + k4v);
  }

  void main() {
    if (uCoreReveal <= 0.004) discard;

    vec3 ro = cameraPosition;
    vec3 rd = normalize(vWorldPos - cameraPosition);

    // Intersect camera ray with bounding sphere centered at (0,0,0)
    float b = dot(ro, rd);
    float c = dot(ro, ro) - uBoundRadius * uBoundRadius;
    float disc = b * b - c;
    if (disc < 0.0) discard;

    float sqrtDisc = sqrt(disc);
    float tEnter = max(0.0, -b - sqrtDisc);
    float tExit = -b + sqrtDisc;
    if (tExit <= 0.0) discard;

    float impactWorld = length(cross(ro, rd));
    float boundRatio = impactWorld / uBoundRadius;

    // Convert entry point to dimensionless Schwarzschild units (R_s = 1)
    float invRs = 1.0 / max(uSchwarzschildR, 0.01);
    vec3 p0 = (ro + rd * tEnter) * invRs;
    float r0 = length(p0);
    float rBoundRs = uBoundRadius * invRs;

    if (r0 <= 1.005) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, uCoreReveal);
      return;
    }

    vec3 e1 = p0 / r0;
    float rdDotE1 = dot(rd, e1);
    vec3 tang = rd - rdDotE1 * e1;
    float tangLen = length(tang);

    if (tangLen < 1e-4) {
      if (rdDotE1 < 0.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, uCoreReveal);
        return;
      }
      discard;
    }

    vec3 e2 = tang / tangLen;

    float u = 1.0 / r0;
    float v = -u * (rdDotE1 / tangLen);
    float phi = 0.0;

    // Per-pixel IGN dithering eliminates concentric RK4 ringing & lower-disk matte banding
    float pixelDither = ign(gl_FragCoord.xy);
    float firstJitter = 0.45 + 0.55 * pixelDither;
    vec3 prevPos = p0;
    vec3 accumDisk = vec3(0.0);
    float transmittance = 1.0;
    bool captured = false;
    bool escaped = false;
    float uMax = u;
    int diskCrossings = 0;

    float uEscape = 1.0 / (rBoundRs * 1.02);
    int maxStepCount = int(clamp(uMaxSteps, 60.0, 96.0));

    for (int stepIdx = 0; stepIdx < 96; stepIdx++) {
      if (stepIdx >= maxStepCount) break;

      // Adaptive angular geodesic step: coarse far out (r > 3.5 R_s), tight precision near photon sphere
      float rCurrRatio = 1.0 / max(u, 1e-4);
      float baseDPhi = mix(0.088, 0.026, 1.0 - smoothstep(1.4, 3.5, rCurrRatio));
      float dPhi = (stepIdx == 0) ? baseDPhi * firstJitter : baseDPhi;
      rk4Step(u, v, dPhi);
      phi += dPhi;
      uMax = max(uMax, u);

      if (u >= 0.992) {
        captured = true;
        break;
      }

      if (u <= uEscape && v < 0.0) {
        escaped = true;
        break;
      }

      float rCurr = 1.0 / max(u, 1e-4);
      vec3 rHat = cos(phi) * e1 + sin(phi) * e2;
      vec3 currPos = rHat * rCurr;

      // Check equatorial thin disk plane crossing (y = 0)
      if ((prevPos.y > 0.0 && currPos.y <= 0.0) || (prevPos.y < 0.0 && currPos.y >= 0.0)) {
        float denom = abs(prevPos.y - currPos.y);
        float frac = denom > 1e-6 ? abs(prevPos.y) / denom : 0.5;
        vec3 hitPos = mix(prevPos, currPos, frac);
        vec3 localDir = normalize(currPos - prevPos);
        vec4 diskSample = sampleAccretionDisk(hitPos, localDir, pixelDither);

        // Secondary & higher-order lensed disk crossings (n >= 1) form the razor-sharp photon ring
        float ringBoost = (diskCrossings >= 1) ? 1.45 : 1.0;
        accumDisk += transmittance * diskSample.rgb * ringBoost;
        transmittance *= (1.0 - diskSample.a);
        diskCrossings++;
        if (transmittance < 0.012) {
          break;
        }
      }

      prevPos = currPos;
      if (phi > 11.8) {
        captured = true;
        break;
      }
    }

    // Any ray still trapped near the photon sphere after exhausting steps is captured (fixes rim kinks)
    if (!captured && !escaped && u > 0.42) {
      captured = true;
    }

    if (captured) {
      vec3 finalCap = (1.0 - transmittance) < 0.01 ? vec3(0.0) : accumDisk * uCoreReveal;
      gl_FragColor = vec4(finalCap, uCoreReveal);
      return;
    }

    // Razor-thin, ~3x sharper n=1 Einstein photon ring strictly outside captured horizon shadow
    float photonRim =
      exp(-pow((uMax - 0.667) * 180.0, 2.0)) *
      smoothstep(3.2, 4.8, phi) *
      transmittance;
    vec3 photonRingGlow = vec3(1.0, 0.68, 0.30) * photonRim * uDiskIntensity * 5.2;

    // Compute exact deflected escape direction for background starfield lensing
    vec3 rHatEnd = cos(phi) * e1 + sin(phi) * e2;
    vec3 phiHatEnd = -sin(phi) * e1 + cos(phi) * e2;
    vec3 escapeDir = normalize(-(v / max(u, 1e-4)) * rHatEnd + phiHatEnd);
    float deflection = acos(clamp(dot(rd, escapeDir), -1.0, 1.0));

    vec3 bgLensed = vec3(0.0);
    if (uHasEnvCube > 0.5) {
      vec3 rawEnv = textureCube(uGalaxyEnvCube, escapeDir).rgb;
      bgLensed = rawEnv / (1.0 + 0.72 * rawEnv);
    }

    // Smooth radial outer fade eliminates ANY visible bounding-sphere outline seam against deep space
    float outerSphereFade = smoothstep(0.99, 0.76, boundRatio);
    float edgeFeather = smoothstep(0.84, 0.42, boundRatio);
    float lensingWeight = smoothstep(0.11, 0.45, deflection) * edgeFeather * uLensingOpacity * 0.46;

    float diskOpacity = 1.0 - transmittance;
    float rawAlpha = clamp(max(diskOpacity, max(lensingWeight, photonRim * 0.65)), 0.0, 1.0);
    vec3 rawColor = accumDisk + photonRingGlow + transmittance * bgLensed * lensingWeight;

    float finalAlpha = rawAlpha * uCoreReveal * outerSphereFade;
    vec3 finalColor = rawColor * uCoreReveal * outerSphereFade;

    if (finalAlpha < 0.004) discard;
    gl_FragColor = vec4(finalColor, finalAlpha);
  }
`;

export const AGN_JET_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPos = viewMatrix * wp;
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const AGN_JET_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uJetIntensity;
  uniform float uSchwarzschildR;

  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float axial = abs(vLocalPos.y);
    float t = clamp(axial / 28.0, 0.0, 1.0);

    // Occlude rear jet segments behind the Schwarzschild shadow and clear the horizon launch zone
    vec3 ray = vWorldPos - cameraPosition;
    float rayLen = max(length(ray), 1e-4);
    vec3 dir = ray / rayLen;
    float tClosest = dot(-cameraPosition, dir);
    float shadowOcc = 1.0;
    if (tClosest > 0.0 && tClosest < rayLen) {
      float impactR = length(cameraPosition + dir * tClosest);
      shadowOcc = smoothstep(uSchwarzschildR * 2.50, uSchwarzschildR * 2.82, impactR);
    }
    float launchClear = smoothstep(uSchwarzschildR * 2.68, uSchwarzschildR * 3.60, length(vWorldPos));

    float viewCore = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.15);
    float azimuth = atan(vLocalPos.z, vLocalPos.x);
    float ySign = vLocalPos.y >= 0.0 ? 1.0 : -1.0;

    // Double helical braided magnetic filaments + bright moving synchrotron shock knots
    float braidA = pow(0.5 + 0.5 * sin(azimuth * 2.0 - axial * 0.92 * ySign + uTime * 7.8), 3.2);
    float braidB = pow(0.5 + 0.5 * sin(azimuth * 3.0 + axial * 1.25 * ySign - uTime * 6.0), 2.8);
    float spine = smoothstep(0.14, 0.92, braidA * 0.72 + braidB * 0.48);
    float shockKnots = pow(0.5 + 0.5 * sin(axial * 1.65 - uTime * 8.4 + braidA * 1.4), 2.6);
    float fade = smoothstep(0.03, 0.14, t) * pow(1.0 - t, 1.55);

    // Saturated electric cyan-blue & UV-violet braided plasma (avoids flat white AgX saturation)
    vec3 coreCyan = vec3(0.16, 0.68, 1.0);
    vec3 violetPlasma = vec3(0.52, 0.14, 1.0);
    vec3 knotFlash = vec3(0.68, 0.88, 1.0);
    vec3 jetColor = mix(coreCyan, violetPlasma, clamp(t * 0.85, 0.0, 1.0));
    jetColor = mix(jetColor, knotFlash, shockKnots * 0.42);

    float intensity = (0.10 + 0.96 * spine) * (0.40 + 0.78 * shockKnots);
    float alpha = fade * viewCore * intensity * uJetIntensity * shadowOcc * launchClear;
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(jetColor * alpha * 1.12, clamp(alpha, 0.0, 0.88));
  }
`;
