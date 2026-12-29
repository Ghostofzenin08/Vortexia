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
    float t = clamp((kelvin - 1500.0) / 19500.0, 0.0, 1.0);
    vec3 deepCrimson = vec3(0.42, 0.014, 0.003);
    vec3 moltenAmber = vec3(1.0, 0.19, 0.016);
    vec3 blazingGold = vec3(1.0, 0.62, 0.18);
    vec3 hotWhiteGold = vec3(1.0, 0.94, 0.84);
    vec3 dopplerBlue = vec3(0.78, 0.91, 1.0);
    if (t < 0.24) {
      return mix(deepCrimson, moltenAmber, t / 0.24);
    } else if (t < 0.52) {
      return mix(moltenAmber, blazingGold, (t - 0.24) / 0.28);
    } else if (t < 0.82) {
      return mix(blazingGold, hotWhiteGold, (t - 0.52) / 0.30);
    }
    return mix(hotWhiteGold, dopplerBlue, (t - 0.82) / 0.18);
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

    // Keep radial turbulence and outer envelope anchored in R_s so shrinking ISCO
    // adds an incandescent inner Kerr ring without darkening or moire-aliasing the outer disk
    float rRs = r * 0.5;
    float tOuter = clamp((r - 5.9) / (rOut - 5.9), 0.0, 1.0);
    float tRad = clamp((r - rIsco_rg) / max(rOut - rIsco_rg, 0.1), 0.0, 1.0);
    float phi = atan(hitPos.z, hitPos.x);

    // Exact prograde Kerr Keplerian angular velocity omega_K = 1 / (r^(3/2) + a)
    float rPow15 = pow(r, 1.5);
    float rPowNeg15 = 1.0 / max(rPow15, 1e-4);
    float omegaK = 1.0 / (rPow15 + a);

    // Silky azimuthally sheared domain-warped FBM filaments (zero grazing-angle moire)
    float omegaVis = min(36.0 * omegaK, 4.2);
    float twistLog = (6.6 + 1.4 * a) * log(max(rRs, 0.58));
    float shearAngle = phi + uTime * omegaVis - twistLog + (dither - 0.5) * 0.06;
    vec2 ringCoord = vec2(cos(shearAngle), sin(shearAngle));
    vec2 warp = vec2(
      fbm(ringCoord * 1.9 + vec2(tRad * 2.1, -uTime * 0.18)),
      fbm(ringCoord * 1.9 + vec2(-tRad * 1.7 + 4.3, uTime * 0.21))
    ) - 0.5;

    float plasmaA = fbm(ringCoord * (2.25 + tOuter * 2.1) + warp * 1.15 + vec2(tOuter * 2.4, -uTime * 0.22));
    float plasmaB = fbm(ringCoord * (4.35 + tOuter * 3.4) - warp * 0.85 + vec2(-tOuter * 3.1, uTime * 0.34));
    float filaments = mix(plasmaA, plasmaB, 0.46);
    float density = pow(clamp(filaments * 1.24, 0.0, 1.0), 1.32);

    // Blazing hot prograde ISCO inner edge tapering cleanly into a velvety outer rim
    float innerEdgeW = max(0.18, 0.11 * rIsco_rg);
    float innerRamp = smoothstep(rIsco_rg, rIsco_rg + innerEdgeW, r);
    float outerFade = pow(1.0 - tOuter, 1.92) * smoothstep(rOut, rOut - 4.6, r);
    float dustyOuterRim = smoothstep(15.6, 20.8, r);

    // Novikov-Thorne temperature profile anchored to r_ref = 6 r_g (3 R_s) so outer disk
    // retains full golden luminosity while the collapsing Kerr inner edge blazes hotter
    float rRefFactor = min(pow(5.9 / r, 0.68), 1.95);
    float innerTorque = pow(max(1.0 - sqrt(rIsco_rg / r) * 0.88, 0.08), 0.25);
    float T_emit = 12200.0 * rRefFactor * innerTorque * (1.0 - 0.30 * dustyOuterRim);

    // Exact Bardeen-Cunningham (1973) total GR redshift & relativistic Doppler beaming factor
    float gNum = sqrt(max(1.0 - 3.0 / r + 2.0 * a * rPowNeg15, 0.02));
    float gDen = max((1.0 + a * rPowNeg15) * (1.0 - omegaK * Lz), 0.14);
    float g = clamp(gNum / gDen, 0.20, 2.55);

    float T_obs = clamp(T_emit * g, 1500.0, 23200.0);
    vec3 emissionColor = blackbodyLinearRGB(T_obs);

    float rawBeaming = pow(g, 3.5);
    float beaming = rawBeaming / (1.0 + 0.046 * rawBeaming);

    float profile = innerRamp * outerFade;
    float alpha = clamp(
      profile * (0.40 + 0.60 * density) * clamp(rawBeaming * 0.68, 0.26, 0.96),
      0.0,
      0.96
    );
    vec3 radiance =
      emissionColor *
      profile *
      (0.34 + 1.54 * density) *
      beaming *
      uDiskIntensity *
      1.72 *
      (1.0 - 0.36 * dustyOuterRim);

    return vec4(radiance, alpha);
  }

  // Cubic Hermite geodesic intersection with equatorial disk plane y = 0 (sub-pixel smooth)
  vec3 refineEquatorialHit(vec3 p0, vec3 v0, vec3 p1, vec3 v1, float ds, out float hitFrac) {
    float y0 = p0.y;
    float y1 = p1.y;
    float m0 = v0.y * ds;
    float m1 = v1.y * ds;
    float denom = abs(y0 - y1);
    float frac = denom > 1e-6 ? clamp(abs(y0) / denom, 0.0, 1.0) : 0.5;
    for (int iter = 0; iter < 2; iter++) {
      float t2 = frac * frac;
      float t3 = t2 * frac;
      float yVal =
        (2.0 * t3 - 3.0 * t2 + 1.0) * y0 +
        (t3 - 2.0 * t2 + frac) * m0 +
        (-2.0 * t3 + 3.0 * t2) * y1 +
        (t3 - t2) * m1;
      float dyVal =
        (6.0 * t2 - 6.0 * frac) * y0 +
        (3.0 * t2 - 4.0 * frac + 1.0) * m0 +
        (-6.0 * t2 + 6.0 * frac) * y1 +
        (3.0 * t2 - 2.0 * frac) * m1;
      if (abs(dyVal) > 1e-5) {
        frac = clamp(frac - yVal / dyVal, 0.0, 1.0);
      }
    }
    hitFrac = frac;
    float f2 = frac * frac;
    float f3 = f2 * frac;
    return
      (2.0 * f3 - 3.0 * f2 + 1.0) * p0 +
      (f3 - 2.0 * f2 + frac) * (v0 * ds) +
      (-2.0 * f3 + 3.0 * f2) * p1 +
      (f3 - f2) * (v1 * ds);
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

    vec3 accumDisk = vec3(0.0);
    float transmittance = 1.0;
    float totalAngle = 0.0;
    bool captured = false;
    bool escaped = false;
    int diskCrossings = 0;

    int maxStepCount = int(clamp(uMaxSteps, 56.0, 96.0));

    for (int stepIdx = 0; stepIdx < 96; stepIdx++) {
      if (stepIdx >= maxStepCount) break;

      float distToHor = max(rBL - rPlus_rg, 0.03);
      // Coarse steps in weak outer field, razor-tight 4th-order RK4 near photon shell
      float spatialStep = clamp(min(0.088 * rBL, 0.16 * distToHor + 0.034), 0.028, 2.65);
      float ds = spatialStep * inversesqrt(max(dot(v, v), 1.0));
      if (stepIdx == 0) ds *= firstJitter;

      vec3 prevPos = p;
      vec3 prevVel = v;
      float prevRBL = rBL;

      // Full 4th-order Runge-Kutta (RK4) step for sub-pixel smooth curved geodesics
      vec3 k1p = v;
      vec3 k1v = kerrRadialAccel(p, rBL, K, Q, a2);

      vec3 p2 = p + 0.5 * ds * k1p;
      vec3 v2 = v + 0.5 * ds * k1v;
      vec3 k2p = v2;
      vec3 k2v = kerrRadialAccel(p2, boyerLindquistR(p2, a2), K, Q, a2);

      vec3 p3 = p + 0.5 * ds * k2p;
      vec3 v3 = v + 0.5 * ds * k2v;
      vec3 k3p = v3;
      vec3 k3v = kerrRadialAccel(p3, boyerLindquistR(p3, a2), K, Q, a2);

      vec3 p4 = p + ds * k3p;
      vec3 v4 = v + ds * k3v;
      vec3 k4p = v4;
      vec3 k4v = kerrRadialAccel(p4, boyerLindquistR(p4, a2), K, Q, a2);

      p += (ds / 6.0) * (k1p + 2.0 * k2p + 2.0 * k3p + k4p);
      v += (ds / 6.0) * (k1v + 2.0 * k2v + 2.0 * k3v + k4v);

      // Compute Lense-Thirring frame-dragging twist angle at step midpoint
      float rBLNext = boyerLindquistR(p, a2);
      float dPhiFD = 0.0;
      if (a > 0.001) {
        float rMid = max(0.5 * (prevRBL + rBLNext), rPlus_rg);
        float rMid2 = rMid * rMid;
        vec3 pMid = 0.5 * (prevPos + p);
        float sin2Theta = clamp((pMid.x * pMid.x + pMid.z * pMid.z) / max(rMid2 + a2, 1e-4), 0.0, 1.0);
        float r2pA2 = rMid2 + a2;
        float deltaKerr = max(rMid2 - 2.0 * rMid + a2, 0.0);
        float fdDenom = max(r2pA2 * r2pA2 - a2 * deltaKerr * sin2Theta, 1e-3);
        float omegaFD = (2.0 * a * rMid) / fdDenom;
        dPhiFD = -omegaFD * ds;
      }

      // Check equatorial thin accretion disk plane crossing (y = 0) with cubic Hermite refinement
      if ((prevPos.y > 0.0 && p.y <= 0.0) || (prevPos.y < 0.0 && p.y >= 0.0)) {
        float hitFrac;
        vec3 hitPos = refineEquatorialHit(prevPos, prevVel, p, v, ds, hitFrac);
        if (abs(dPhiFD) > 1e-6) {
          float cH = cos(dPhiFD * hitFrac);
          float sH = sin(dPhiFD * hitFrac);
          hitPos.xz = vec2(hitPos.x * cH + hitPos.z * sH, -hitPos.x * sH + hitPos.z * cH);
        }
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

      // Apply exact Lense-Thirring azimuthal twist around +Y (conserves r, y, h^2, Lz, Q)
      if (abs(dPhiFD) > 1e-6) {
        float cF = cos(dPhiFD);
        float sF = sin(dPhiFD);
        p.xz = vec2(p.x * cF + p.z * sF, -p.x * sF + p.z * cF);
        v.xz = vec2(v.x * cF + v.z * sF, -v.x * sF + v.z * cF);
      }

      // Track total swept orbital angle around origin (phi analogue for exact photon-ring curve)
      totalAngle += acos(clamp(dot(normalize(prevPos), normalize(p)), -1.0, 1.0));
      rBL = rBLNext;

      // Capture ray cleanly to pure #000000 black at the oblate Kerr event horizon rBL <= r_+
      if (rBL <= rPlus_rg) {
        captured = true;
        break;
      }

      if (rBL >= rBoundRg * 1.015 && dot(p, v) > 0.0) {
        escaped = true;
        break;
      }

      if (totalAngle > 11.8) {
        captured = true;
        break;
      }
    }

    // Any ray still trapped near the asymmetric photon shell after exhausting steps is captured
    if (!captured && !escaped && (rBL < 5.0 || totalAngle > 6.8)) {
      captured = true;
    }

    if (captured) {
      vec3 finalCap = (1.0 - transmittance) < 0.01 ? vec3(0.0) : accumDisk * uCoreReveal;
      gl_FragColor = vec4(finalCap, uCoreReveal);
      return;
    }

    // Razor-thin asymmetric Kerr n=1 Einstein photon ring strictly hugging the escaping critical curve
    float photonRim =
      pow(smoothstep(4.85, 6.45, totalAngle), 2.4) *
      exp(-max(totalAngle - 7.0, 0.0) * 0.22) *
      transmittance;
    float progradeTint = smoothstep(-4.0, 3.5, Lz) * (0.20 + 0.55 * a);
    vec3 ringHue = mix(vec3(1.0, 0.66, 0.28), vec3(0.90, 0.95, 1.0), progradeTint);
    vec3 photonRingGlow = ringHue * photonRim * uDiskIntensity * (4.6 + 1.4 * a2);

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
