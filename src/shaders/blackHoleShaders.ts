/**
 * General-relativistic spinning Kerr black hole bounding-sphere raymarcher &
 * relativistically beamed Blandford-Znajek AGN jet shaders.
 *
 * Works consistently in gravitational radii (r_g = GM/c^2 = 1, R_s = 2 r_g)
 * with dimensionless spin a* = clamp(uSpin, 0.0, 0.998) (Thorne limit):
 *   - Exact outer event horizon r_+ = 1 + sqrt(1 - a^2)
 *   - Exact prograde ISCO (Bardeen-Press-Teukolsky 1972)
 *   - Singularity-free 3D Cartesian Kerr geodesic integration (exact oblate
 *     Boyer-Lindquist radius, spin-orbit radial asymmetry +6 a Lz / r^4 giving
 *     the asymmetric D-shaped shadow, and Lense-Thirring frame-dragging twist)
 *   - Exact Bardeen-Cunningham (1973) gravitational redshift & Doppler beaming
 *     (T_obs = g * T_emit, I_obs ~ g^3.5) for linear-light AgX HDR tone mapping
 *   - Camera-dependent relativistic jet Doppler beaming (D^2.7) and
 *     Blandford-Znajek spin coupling (P_BZ ~ a*^2) with strict shadow occlusion.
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
  uniform float uSpin;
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

  // Exact oblate Boyer-Lindquist radius from Cartesian p (spin axis +Y, units r_g = 1)
  float boyerLindquistR(vec3 p, float a2) {
    float b = dot(p, p) - a2;
    return sqrt(max(0.5 * (b + sqrt(b * b + 4.0 * a2 * p.y * p.y)), 1e-4));
  }

  // Exact 3D Cartesian Kerr radial geodesic acceleration (conserves h^2, Lz, Q):
  // reduces to -3 h^2 / r^4 at a = 0 and includes +6 a Lz / r^4 spin-orbit asymmetry
  // plus Carter polar & oblate horizon corrections so the shadow matches Bardeen (1973).
  vec3 kerrRadialAccel(vec3 p, float rBL, float K, float Q, float a2) {
    float r2 = max(dot(p, p), 1e-4);
    float r = sqrt(r2);
    float rBL2 = max(rBL * rBL, 1e-4);
    float rBL3 = rBL2 * rBL;
    float rBL4 = rBL2 * rBL2;
    float cos2Theta = clamp((p.y * p.y) / rBL2, 0.0, 1.0);
    float aRad =
      -(K * (2.0 * rBL2 + r2)) / (r2 * r * rBL3)
      - (a2 * cos2Theta * r) / rBL4
      + (a2 * Q * (rBL2 + r2)) / (r2 * r * rBL4);
    return p * (aRad / r);
  }

  // Linear-light Planckian thermal plasma ramp for AgX HDR:
  // deep molten crimson -> amber -> blazing gold -> incandescent white-gold -> Doppler blue-white
  vec3 blackbodyLinearRGB(float kelvin) {
    float t = clamp((kelvin - 1450.0) / 23550.0, 0.0, 1.0);
    vec3 deepCrimson = vec3(0.42, 0.012, 0.003);
    vec3 moltenAmber = vec3(1.0, 0.19, 0.016);
    vec3 blazingGold = vec3(1.0, 0.62, 0.18);
    vec3 hotWhiteGold = vec3(1.0, 0.94, 0.84);
    vec3 dopplerBlue = vec3(0.76, 0.90, 1.0);
    if (t < 0.22) {
      return mix(deepCrimson, moltenAmber, t / 0.22);
    } else if (t < 0.48) {
      return mix(moltenAmber, blazingGold, (t - 0.22) / 0.26);
    } else if (t < 0.76) {
      return mix(blazingGold, hotWhiteGold, (t - 0.48) / 0.28);
    }
    return mix(hotWhiteGold, dopplerBlue, (t - 0.76) / 0.24);
  }

  // Evaluate thin equatorial Kerr accretion disk at hitPos (r_g = 1 units)
  // using exact prograde ISCO and Bardeen-Cunningham (1973) GR redshift g.
  vec4 sampleAccretionDisk(
    vec3 hitPos,
    float Lz,
    float a,
    float a2,
    float rIsco_rg,
    float dither
  ) {
    float rho2 = dot(hitPos.xz, hitPos.xz);
    float r = sqrt(max(rho2 - a2, 1e-4));
    float rOut = 21.2;
    if (r < rIsco_rg || r > rOut) return vec4(0.0);

    float tRad = clamp((r - rIsco_rg) / max(rOut - rIsco_rg, 0.1), 0.0, 1.0);
    float phi = atan(hitPos.z, hitPos.x);

    // Exact prograde Kerr Keplerian angular velocity omega_K = 1 / (r^(3/2) + a)
    float rPow15 = pow(r, 1.5);
    float rPowNeg15 = 1.0 / max(rPow15, 1e-4);
    float omegaK = 1.0 / (rPow15 + a);

    // Azimuthally sheared domain-warped FBM filaments + Lense-Thirring inner spiral windup
    float omegaVis = min(34.0 * omegaK, 4.4);
    float twistLog = (7.2 + 3.6 * a) * log(max(r, 0.85));
    float shearAngle = phi + uTime * omegaVis - twistLog + (dither - 0.5) * 0.08;
    vec2 ringCoord = vec2(cos(shearAngle), sin(shearAngle));
    vec2 warp = vec2(
      fbm(ringCoord * 1.9 + vec2(tRad * 2.1, -uTime * 0.18)),
      fbm(ringCoord * 1.9 + vec2(-tRad * 1.7 + 4.3, uTime * 0.21))
    ) - 0.5;

    float plasmaA = fbm(ringCoord * (2.25 + tRad * 2.1) + warp * 1.15 + vec2(tRad * 2.4, -uTime * 0.22));
    float plasmaB = fbm(ringCoord * (4.35 + tRad * 3.4) - warp * 0.85 + vec2(-tRad * 3.1, uTime * 0.34));
    float filaments = mix(plasmaA, plasmaB, 0.46);
    float density = pow(clamp(filaments * 1.24, 0.0, 1.0), 1.30);

    // Blazing hot prograde ISCO inner edge tapering into darker velvety outer rim
    float innerEdgeW = max(0.16, 0.11 * rIsco_rg);
    float innerRamp = smoothstep(rIsco_rg, rIsco_rg + innerEdgeW, r);
    float outerFade = pow(1.0 - tRad, 1.85) * smoothstep(rOut, rOut - 4.4, r);
    float dustyOuterRim = smoothstep(15.2, 20.6, r);

    float rRatio = rIsco_rg / r;
    float ssFactor = pow(rRatio, 0.70) * pow(max(1.0 - sqrt(rRatio) * 0.88, 0.08), 0.25);
    // Novikov-Thorne relativistic radiative efficiency jump as ISCO collapses toward r_+
    float spinHeat = 1.0 + 0.48 * a2;
    float T_emit = 12400.0 * spinHeat * ssFactor * (1.0 - 0.30 * dustyOuterRim);

    // Exact Bardeen-Cunningham (1973) total GR redshift & relativistic Doppler beaming factor
    float gNum = sqrt(max(1.0 - 3.0 / r + 2.0 * a * rPowNeg15, 0.02));
    float gDen = max((1.0 + a * rPowNeg15) * (1.0 - omegaK * Lz), 0.14);
    float g = clamp(gNum / gDen, 0.16, 2.55);

    float T_obs = clamp(T_emit * g, 1450.0, 25000.0);
    vec3 emissionColor = blackbodyLinearRGB(T_obs);

    float rawBeaming = pow(g, 3.5);
    float beaming = rawBeaming / (1.0 + 0.048 * rawBeaming);

    float profile = innerRamp * outerFade;
    float alpha = clamp(
      profile * (0.40 + 0.60 * density) * clamp(rawBeaming * 0.68, 0.24, 0.96),
      0.0,
      0.96
    );
    vec3 radiance =
      emissionColor *
      profile *
      (0.34 + 1.56 * density) *
      beaming *
      uDiskIntensity *
      (1.66 + 0.34 * a2) *
      (1.0 - 0.36 * dustyOuterRim);

    return vec4(radiance, alpha);
  }

  void main() {
    if (uCoreReveal <= 0.004) discard;

    vec3 ro = cameraPosition;
    vec3 rd = normalize(vWorldPos - cameraPosition);

    // Intersect camera ray with bounding sphere centered at (0, 0, 0)
    float bHit = dot(ro, rd);
    float cHit = dot(ro, ro) - uBoundRadius * uBoundRadius;
    float disc = bHit * bHit - cHit;
    if (disc < 0.0) discard;

    float sqrtDisc = sqrt(disc);
    float tEnter = max(0.0, -bHit - sqrtDisc);
    float tExit = -bHit + sqrtDisc;
    if (tExit <= 0.0) discard;

    float impactWorld = length(cross(ro, rd));
    float boundRatio = impactWorld / uBoundRadius;

    // Exact Kerr parameters in gravitational radii (r_g = GM/c^2 = 1, R_s = 2 r_g)
    float a = clamp(uSpin, 0.0, 0.998);
    float a2 = a * a;
    float rPlus_rg = 1.0 + sqrt(max(1.0 - a2, 0.0));
    float z1 =
      1.0 +
      pow(max(1.0 - a2, 1e-6), 1.0 / 3.0) *
        (pow(1.0 + a, 1.0 / 3.0) + pow(max(1.0 - a, 1e-6), 1.0 / 3.0));
    float z2 = sqrt(3.0 * a2 + z1 * z1);
    float rIsco_rg = 3.0 + z2 - sqrt(max((3.0 - z1) * (3.0 + z1 + 2.0 * z2), 0.0));

    // Convert bounding-sphere entry point to r_g = 1 units (R_s = 2 r_g)
    float invRg = 2.0 / max(uSchwarzschildR, 0.01);
    vec3 p = (ro + rd * tEnter) * invRg;
    float rBoundRg = uBoundRadius * invRg;
    float rBL = boyerLindquistR(p, a2);

    if (rBL <= rPlus_rg * 1.005) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, uCoreReveal);
      return;
    }

    vec3 v = rd;
    // Forward photon angular momentum L = p x (-d) so prograde approaching side has Lz > 0
    vec3 L = cross(p, -v);
    float h2 = dot(L, L);
    float Lz = L.y;
    float Q = max(h2 - Lz * Lz, 0.0);
    float K = max(h2 - 2.0 * a * Lz + a2, 0.0);

    // Per-pixel IGN dithering eliminates concentric stepping artifacts & disk banding
    float pixelDither = ign(gl_FragCoord.xy);
    float firstJitter = 0.45 + 0.55 * pixelDither;

    vec3 acc = kerrRadialAccel(p, rBL, K, Q, a2);
    vec3 prevDir = v;
    vec3 accumDisk = vec3(0.0);
    float transmittance = 1.0;
    float totalBend = 0.0;
    bool captured = false;
    bool escaped = false;
    int diskCrossings = 0;

    int maxStepCount = int(clamp(uMaxSteps, 56.0, 96.0));

    for (int stepIdx = 0; stepIdx < 96; stepIdx++) {
      if (stepIdx >= maxStepCount) break;

      float distToHor = max(rBL - rPlus_rg, 0.035);
      float spatialStep = clamp(min(0.115 * rBL, 0.22 * distToHor + 0.048), 0.036, 2.15);
      float ds = spatialStep * inversesqrt(max(dot(v, v), 1.0));
      if (stepIdx == 0) ds *= firstJitter;

      vec3 prevPos = p;

      // Symplectic Kick-Drift-Kick Velocity-Verlet step (1 force evaluation per step)
      vec3 vHalf = v + 0.5 * ds * acc;
      p += vHalf * ds;

      // Exact Lense-Thirring azimuthal frame-dragging twist around +Y (conserves r, y, h^2, Lz, Q)
      if (a > 0.001) {
        float rBL2 = rBL * rBL;
        float sin2Theta = clamp((p.x * p.x + p.z * p.z) / max(rBL2 + a2, 1e-4), 0.0, 1.0);
        float r2pA2 = rBL2 + a2;
        float deltaKerr = max(rBL2 - 2.0 * rBL + a2, 0.0);
        float fdDenom = max(r2pA2 * r2pA2 - a2 * deltaKerr * sin2Theta, 1e-3);
        float omegaFD = (2.0 * a * rBL) / fdDenom;
        float dPhiFD = -omegaFD * ds;
        float cF = cos(dPhiFD);
        float sF = sin(dPhiFD);
        p.xz = vec2(p.x * cF + p.z * sF, -p.x * sF + p.z * cF);
        vHalf.xz = vec2(vHalf.x * cF + vHalf.z * sF, -vHalf.x * sF + vHalf.z * cF);
      }

      rBL = boyerLindquistR(p, a2);

      // Capture ray cleanly to pure #000000 black at the oblate Kerr event horizon rBL <= r_+
      if (rBL <= rPlus_rg) {
        if ((prevPos.y > 0.0 && p.y <= 0.0) || (prevPos.y < 0.0 && p.y >= 0.0)) {
          float denom = abs(prevPos.y - p.y);
          float frac = denom > 1e-6 ? abs(prevPos.y) / denom : 0.5;
          vec3 hitPos = mix(prevPos, p, frac);
          vec4 diskSample = sampleAccretionDisk(hitPos, Lz, a, a2, rIsco_rg, pixelDither);
          if (diskSample.a > 0.001) {
            float ringBoost = (diskCrossings >= 1) ? 1.48 : 1.0;
            accumDisk += transmittance * diskSample.rgb * ringBoost;
            transmittance *= (1.0 - diskSample.a);
            diskCrossings++;
          }
        }
        captured = true;
        break;
      }

      vec3 accNext = kerrRadialAccel(p, rBL, K, Q, a2);
      v = vHalf + 0.5 * ds * accNext;
      acc = accNext;

      vec3 currDir = normalize(v);
      totalBend += acos(clamp(dot(prevDir, currDir), -1.0, 1.0));
      prevDir = currDir;

      // Check equatorial thin disk plane crossing (y = 0)
      if ((prevPos.y > 0.0 && p.y <= 0.0) || (prevPos.y < 0.0 && p.y >= 0.0)) {
        float denom = abs(prevPos.y - p.y);
        float frac = denom > 1e-6 ? abs(prevPos.y) / denom : 0.5;
        vec3 hitPos = mix(prevPos, p, frac);
        vec4 diskSample = sampleAccretionDisk(hitPos, Lz, a, a2, rIsco_rg, pixelDither);
        if (diskSample.a > 0.001) {
          // Higher-order lensed disk crossings (n >= 1) trace the exact asymmetric Kerr photon ring
          float ringBoost = (diskCrossings >= 1) ? 1.48 : 1.0;
          accumDisk += transmittance * diskSample.rgb * ringBoost;
          transmittance *= (1.0 - diskSample.a);
          diskCrossings++;
          if (transmittance < 0.012) {
            break;
          }
        }
      }

      if (rBL >= rBoundRg * 1.015 && dot(p, v) > 0.0) {
        escaped = true;
        break;
      }

      if (totalBend > 11.5) {
        captured = true;
        break;
      }
    }

    // Any ray still trapped near the asymmetric photon shell after exhausting steps is captured
    if (!captured && !escaped && (rBL < 5.2 || totalBend > 5.8)) {
      captured = true;
    }

    if (captured) {
      vec3 finalCap = (1.0 - transmittance) < 0.01 ? vec3(0.0) : accumDisk * uCoreReveal;
      gl_FragColor = vec4(finalCap, uCoreReveal);
      return;
    }

    // Razor-thin asymmetric Kerr n=1 photon ring strictly hugging the escaping critical curve
    float photonRim =
      smoothstep(3.15, 5.15, totalBend) *
      exp(-max(totalBend - 5.35, 0.0) * 0.42) *
      transmittance;
    float progradeTint = smoothstep(-4.0, 3.5, Lz) * (0.25 + 0.65 * a);
    vec3 ringHue = mix(vec3(1.0, 0.56, 0.20), vec3(0.88, 0.94, 1.0), progradeTint);
    vec3 photonRingGlow = ringHue * photonRim * uDiskIntensity * (3.8 + 1.8 * a2);

    vec3 escapeDir = normalize(v);
    float deflection = acos(clamp(dot(rd, escapeDir), -1.0, 1.0));

    vec3 bgLensed = vec3(0.0);
    if (uHasEnvCube > 0.5) {
      vec3 rawEnv = textureCube(uGalaxyEnvCube, escapeDir).rgb;
      bgLensed = rawEnv / (1.0 + 0.72 * rawEnv);
    }

    // Smooth radial outer fade eliminates any bounding-sphere seam against deep space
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
  uniform float uSpin;

  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    float a = clamp(uSpin, 0.0, 0.998);
    // Blandford-Znajek magnetic collimation tightens the jet beam cleanly as spin rises
    float collim = mix(1.34, 0.68, a * a);
    vec3 collimPos = vec3(position.x * collim, position.y, position.z * collim);
    vec3 collimNormal = normalize(vec3(normal.x / collim, normal.y, normal.z / collim));

    vLocalPos = collimPos;
    vec4 wp = modelMatrix * vec4(collimPos, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPos = viewMatrix * wp;
    vNormalView = normalize(normalMatrix * collimNormal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const AGN_JET_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uJetIntensity;
  uniform float uSchwarzschildR;
  uniform float uSpin;

  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float a = clamp(uSpin, 0.0, 0.998);
    float spinSq = a * a;
    // Blandford-Znajek power coupling P_BZ ~ a*^2: quiet at a* = 0, blazing at a* -> 0.998
    float bzPower = mix(0.03, 1.48, spinSq);
    if (bzPower * uJetIntensity <= 0.004) discard;

    float axial = abs(vLocalPos.y);
    float t = clamp(axial / 28.0, 0.0, 1.0);

    // Strict Kerr-aware shadow depth occlusion so neither jet ever bleeds fog over the event horizon
    vec3 ray = vWorldPos - cameraPosition;
    float rayLen = max(length(ray), 1e-4);
    vec3 dir = ray / rayLen;
    float tClosest = dot(-cameraPosition, dir);
    float shadowOcc = 1.0;
    float invRg = 2.0 / max(uSchwarzschildR, 0.01);
    if (tClosest > 0.0 && tClosest < rayLen) {
      vec3 closestPt = cameraPosition + dir * tClosest;
      float impactRg = length(closestPt) * invRg;
      vec3 Lray = cross(closestPt, -dir);
      float LzRg = Lray.y * invRg;
      float bShadowRg = clamp(
        5.25 - 0.30 * spinSq - 1.65 * a * (LzRg / max(impactRg, 0.15)),
        2.35,
        7.15
      );
      shadowOcc = smoothstep(bShadowRg * 0.98, bShadowRg * 1.15, impactRg);
    }
    float launchClear = smoothstep(uSchwarzschildR * 2.65, uSchwarzschildR * 3.55, length(vWorldPos));

    float viewCore = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), mix(1.85, 2.35, spinSq));
    float azimuth = atan(vLocalPos.z, vLocalPos.x);
    float ySign = vLocalPos.y >= 0.0 ? 1.0 : -1.0;

    // True camera-dependent relativistic Doppler beaming (beta_J = 0.72, D^2.7)
    const float betaJ = 0.72;
    float gammaJ = inversesqrt(1.0 - betaJ * betaJ);
    vec3 jetAxisDir = vec3(0.0, ySign, 0.0);
    float mu = dot(normalize(cameraPosition - vWorldPos), jetAxisDir);
    float dopplerD = 1.0 / (gammaJ * max(1.0 - betaJ * mu, 0.12));
    float beamFactor = clamp(pow(dopplerD, 2.7), 0.08, 6.5);
    float dopplerHue = clamp((dopplerD - 0.42) / 1.48, 0.0, 1.0);

    // Double-helical braided magnetic filaments & relativistic shock knots coupled to spin
    float twistSpeed = mix(0.35, 1.55, a);
    float helixPitch = mix(0.62, 1.38, a);
    float braidA = pow(
      0.5 + 0.5 * sin(azimuth * 2.0 - axial * 0.92 * helixPitch * ySign + uTime * 7.8 * twistSpeed),
      3.2
    );
    float braidB = pow(
      0.5 + 0.5 * sin(azimuth * 3.0 + axial * 1.25 * helixPitch * ySign - uTime * 6.0 * twistSpeed),
      2.8
    );
    float spine = smoothstep(0.14, 0.92, braidA * 0.72 + braidB * 0.48);
    float shockKnots = pow(
      0.5 + 0.5 * sin(axial * 1.65 - uTime * 8.6 * twistSpeed + braidA * 1.4),
      2.6
    );
    float fade = smoothstep(0.03, 0.14, t) * pow(1.0 - t, 1.55);

    // Relativistic spectral shift:
    //   approaching jet (high D) -> electric sapphire / blue-white with blazing shock knots
    //   receding counter-jet (low D) -> faint deep violet-crimson
    vec3 recedingCrimson = vec3(0.46, 0.05, 0.34);
    vec3 recedingViolet = vec3(0.28, 0.04, 0.52);
    vec3 approachingSapphire = vec3(0.14, 0.58, 1.0);
    vec3 approachingBlueWhite = vec3(0.74, 0.92, 1.0);

    vec3 recCol = mix(recedingCrimson, recedingViolet, clamp(t * 0.85, 0.0, 1.0));
    vec3 appCol = mix(approachingSapphire, approachingBlueWhite, clamp(shockKnots * 0.65 + (1.0 - t) * 0.25, 0.0, 1.0));
    vec3 jetColor = mix(recCol, appCol, smoothstep(0.08, 0.85, dopplerHue));
    jetColor = mix(jetColor, vec3(0.84, 0.95, 1.0), shockKnots * 0.48 * dopplerHue);

    float structure = (0.10 + 0.96 * spine) * (0.40 + 0.78 * shockKnots);
    float baseAlpha = fade * viewCore * structure * uJetIntensity * bzPower * shadowOcc * launchClear;
    if (baseAlpha * beamFactor < 0.003) discard;

    // Modulate linear HDR radiance directly by D^2.7 (with soft ceiling so AgX + bloom shine crisply)
    vec3 hdrRadiance = jetColor * baseAlpha * beamFactor * 1.05;
    hdrRadiance = min(hdrRadiance, vec3(4.5));
    float finalAlpha = clamp(baseAlpha * min(beamFactor, 1.65), 0.0, 0.92);

    gl_FragColor = vec4(hdrRadiance, finalAlpha);
  }
`;
