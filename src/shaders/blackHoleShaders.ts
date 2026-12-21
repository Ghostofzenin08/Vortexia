/**
 * General-relativistic Schwarzschild black hole bounding-sphere raymarcher.
 *
 * Integrates null geodesics in the orbital plane using 4th-order Runge-Kutta on
 * the Binet equation in dimensionless Schwarzschild units (R_s = 2M = 1, u = 1/r):
 *   d^2 u / dphi^2 + u = 1.5 * u^2
 *
 * Features:
 *   - True background starfield/nebula gravitational lensing via live cubemap sampling
 *     along the exact deflected escape tangent vector (forming an Einstein ring).
 *   - Equatorial thin accretion disk (r_ISCO = 3 R_s to r_out = 10.8 R_s) with
 *     Shakura-Sunyaev radial temperature profile, Keplerian sheared FBM plasma,
 *     exact relativistic Doppler + gravitational redshift factor
 *     g = sqrt(1 - 1/r) / (gamma * (1 - beta . n_hat)), g^3.5 beaming, and
 *     Planckian blackbody temperature color shift.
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

  varying vec3 vWorldPos;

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
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * noise2D(p);
      p = p * 2.04 + vec2(17.1, 31.7);
      amp *= 0.5;
    }
    return v;
  }

  // Planckian blackbody RGB approximation (T in Kelvin)
  vec3 blackbodyRGB(float kelvin) {
    float t = clamp(kelvin, 1200.0, 36000.0) / 100.0;
    float r = (t <= 66.0) ? 255.0 : 329.698727 * pow(max(t - 60.0, 0.1), -0.1332048);
    float g = (t <= 66.0)
      ? (99.470803 * log(max(t, 1.0)) - 161.119568)
      : (288.122170 * pow(max(t - 60.0, 0.1), -0.0755148));
    float b = (t >= 66.0)
      ? 255.0
      : (t <= 19.0 ? 0.0 : 138.517731 * log(max(t - 10.0, 1.0)) - 305.044793);
    return clamp(vec3(r, g, b) / 255.0, 0.0, 1.0);
  }

  // Evaluate thin equatorial accretion disk emission & opacity at crossing hitPos (in R_s units)
  vec4 sampleAccretionDisk(vec3 hitPos, vec3 rayDirAtHit) {
    float r = length(hitPos.xz);
    float rIsco = 3.0;
    float rOut = 10.8;
    if (r < rIsco || r > rOut) return vec4(0.0);

    float tRad = clamp((r - rIsco) / (rOut - rIsco), 0.0, 1.0);
    float phi = atan(hitPos.z, hitPos.x);

    // Keplerian angular frequency Omega_K ~ r^(-3/2)
    float omegaK = 14.0 / pow(r, 1.5);
    float shearAngle = phi + uTime * omegaK - 6.8 * log(r);
    vec2 ringCoord = vec2(cos(shearAngle), sin(shearAngle));

    float plasmaA = fbm(ringCoord * (2.4 + tRad * 5.2) + vec2(tRad * 4.0, -uTime * 0.22));
    float plasmaB = fbm(ringCoord * (5.2 + tRad * 8.5) + vec2(-tRad * 6.5, uTime * 0.34));
    float spiralBands = 0.68 + 0.32 * sin(r * 4.2 - uTime * 1.8 + plasmaA * 2.4);
    float density = mix(plasmaA, plasmaB, 0.45) * spiralBands;

    // Shakura-Sunyaev radial temperature profile normalized so peak at r ~ 4.2 R_s is ~6000 K:
    // approaching side (g ~ 1.75) shifts to ~10,500 K blue-white; receding side (g ~ 0.52) shifts to ~3,100 K orange-red.
    float innerRamp = smoothstep(rIsco, rIsco + 0.55, r);
    float outerFade = pow(1.0 - tRad, 2.05) * smoothstep(rOut, rOut - 1.6, r);
    float ssFactor = pow(rIsco / r, 0.75) * pow(max(1.0 - sqrt(rIsco / r) * 0.92, 0.05), 0.25);
    float T_emit = 11500.0 * ssFactor;

    // Relativistic circular velocity beta = sqrt(M / (r - 2M)) = sqrt(0.5 / (r - 1.0))
    float beta = clamp(sqrt(0.5 / max(r - 1.0, 0.5)), 0.0, 0.62);
    vec3 velTangent = normalize(vec3(-hitPos.z, 0.0, hitPos.x));
    // Photon travels opposite to raymarch direction (from emitter toward camera)
    vec3 photonToObs = -normalize(rayDirAtHit);
    float betaDotN = dot(velTangent * beta, photonToObs);

    float gamma = inversesqrt(max(1.0 - beta * beta, 0.05));
    float gravRedshift = sqrt(max(1.0 - 1.0 / r, 0.05));
    float gFactor = clamp(gravRedshift / (gamma * max(1.0 - betaDotN, 0.24)), 0.34, 2.05);

    // Observed temperature shifted by g, specific intensity boosted by g^3.5 with soft HDR roll-off
    float T_obs = clamp(T_emit * gFactor, 1600.0, 28000.0);
    vec3 emissionColor = blackbodyRGB(T_obs);
    float rawBeaming = pow(gFactor, 3.5);
    float beaming = rawBeaming / (1.0 + 0.16 * rawBeaming);

    float profile = innerRamp * outerFade;
    float alpha = clamp(profile * (0.36 + 0.64 * density) * clamp(rawBeaming * 0.52, 0.25, 0.95), 0.0, 0.90);
    vec3 radiance = emissionColor * profile * (0.30 + 0.85 * density) * beaming * uDiskIntensity * 0.50;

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

    // Closest straight-line impact parameter for smooth outer boundary feathering
    float impactWorld = length(cross(ro, rd));
    float boundRatio = impactWorld / uBoundRadius;

    // Convert entry point to dimensionless Schwarzschild units (R_s = 1)
    float invRs = 1.0 / max(uSchwarzschildR, 0.01);
    vec3 p0 = (ro + rd * tEnter) * invRs;
    float r0 = length(p0);
    float rBoundRs = uBoundRadius * invRs;

    // If camera is inside event horizon
    if (r0 <= 1.005) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    vec3 e1 = p0 / r0;
    float rdDotE1 = dot(rd, e1);
    vec3 tang = rd - rdDotE1 * e1;
    float tangLen = length(tang);

    // Dead-center radial inward ray hits event horizon directly
    if (tangLen < 1e-4) {
      if (rdDotE1 < 0.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
      }
      discard;
    }

    vec3 e2 = tang / tangLen;

    float u = 1.0 / r0;
    float v = -u * (rdDotE1 / tangLen);
    float phi = 0.0;

    vec3 prevPos = p0;
    vec3 accumDisk = vec3(0.0);
    float transmittance = 1.0;
    bool captured = false;

    float uEscape = 1.0 / (rBoundRs * 1.02);

    for (int stepIdx = 0; stepIdx < 128; stepIdx++) {
      // Fine adaptive angular step eliminates concentric ringing near the photon sphere (u ~ 0.67)
      float dPhi = mix(0.075, 0.025, clamp(u * 1.6, 0.0, 1.0));
      rk4Step(u, v, dPhi);
      phi += dPhi;

      if (u >= 0.995) {
        captured = true;
        break;
      }

      if (u <= uEscape && v < 0.0) {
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
        vec4 diskSample = sampleAccretionDisk(hitPos, localDir);

        accumDisk += transmittance * diskSample.rgb;
        transmittance *= (1.0 - diskSample.a);
        if (transmittance < 0.015) {
          break;
        }
      }

      prevPos = currPos;
      if (phi > 11.5) {
        captured = true;
        break;
      }
    }

    // Compute exact deflected escape direction for background starfield lensing
    vec3 rHatEnd = cos(phi) * e1 + sin(phi) * e2;
    vec3 phiHatEnd = -sin(phi) * e1 + cos(phi) * e2;
    vec3 escapeDir = normalize(-(v / max(u, 1e-4)) * rHatEnd + phiHatEnd);

    // Measure actual deflection angle relative to undeflected ray
    float deflection = acos(clamp(dot(rd, escapeDir), -1.0, 1.0));

    vec3 bgLensed = vec3(0.0);
    if (!captured && uHasEnvCube > 0.5) {
      bgLensed = textureCube(uGalaxyEnvCube, escapeDir).rgb;
    }

    // Smooth boundary feather so lensed sphere blends invisibly into live 3D galaxy
    float edgeFeather = smoothstep(1.0, 0.68, boundRatio);
    float lensingWeight = smoothstep(0.025, 0.22, deflection) * edgeFeather * uLensingOpacity;

    if (captured) {
      // Pure black event horizon shadow behind any foreground accretion plasma
      gl_FragColor = vec4(accumDisk, 1.0);
      return;
    }

    float diskOpacity = 1.0 - transmittance;
    float finalAlpha = clamp(max(diskOpacity, lensingWeight), 0.0, 1.0);
    vec3 finalColor = accumDisk + transmittance * bgLensed * lensingWeight;

    if (finalAlpha < 0.004) discard;
    gl_FragColor = vec4(finalColor, finalAlpha);
  }
`;

export const AGN_JET_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const AGN_JET_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uJetIntensity;

  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float axial = abs(vLocalPos.y);
    float t = clamp(axial / 28.0, 0.0, 1.0);

    float viewCore = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.75);
    float azimuth = atan(vLocalPos.z, vLocalPos.x);
    float shockKnots = 0.65 + 0.35 * sin(axial * 1.45 - uTime * 6.8 + azimuth * 2.0);
    float fade = smoothstep(0.02, 0.14, t) * pow(1.0 - t, 1.75);

    vec3 jetColor = mix(vec3(0.62, 0.86, 1.0), vec3(0.66, 0.42, 1.0), t);
    float alpha = fade * viewCore * (0.4 + 0.6 * shockKnots) * uJetIntensity;

    gl_FragColor = vec4(jetColor * alpha * 1.85, clamp(alpha, 0.0, 0.92));
  }
`;
