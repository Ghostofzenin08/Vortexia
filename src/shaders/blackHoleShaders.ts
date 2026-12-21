export const EVENT_HORIZON_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const EVENT_HORIZON_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  void main() {
    float ndotv = clamp(dot(normalize(vNormalWorld), normalize(vViewDir)), 0.0, 1.0);
    // Razor-thin Schwarzschild photon sphere rim
    float photonRim = pow(1.0 - ndotv, 7.5);
    float shimmer = 0.9 + 0.1 * sin(uTime * 3.2);
    vec3 rimColor = vec3(1.0, 0.76, 0.42) * photonRim * (1.85 * uIntensity * shimmer);
    gl_FragColor = vec4(rimColor, 1.0);
  }
`;

export const ACCRETION_DISK_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const ACCRETION_DISK_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uInnerRadius;
  uniform float uOuterRadius;
  uniform float uIntensity;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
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
      v += amp * noise(p);
      p *= 2.05;
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    float r = length(vLocalPos.xz);
    if (r < uInnerRadius || r > uOuterRadius) discard;

    float t = clamp((r - uInnerRadius) / (uOuterRadius - uInnerRadius), 0.0, 1.0);
    float angle = atan(vLocalPos.z, vLocalPos.x);

    // Keplerian differential swirl accelerates near the ISCO (continuous 2D spiral coords eliminate atan seam)
    float swirlSpeed = 2.6 / pow(max(t + 0.14, 0.14), 1.15);
    float spiralAngle = angle + uTime * swirlSpeed - 7.5 * log(r + 0.2);
    vec2 spiralVec = vec2(cos(spiralAngle), sin(spiralAngle));

    float rings = 0.65 + 0.35 * sin(t * 28.0 - uTime * 2.2);
    float plasma = fbm(spiralVec * (2.2 + t * 4.5) + vec2(t * 3.5, -uTime * 0.25));
    float filaments = fbm(spiralVec * (4.2 + t * 7.0) + vec2(-t * 5.0, uTime * 0.35));
    float density = mix(plasma, filaments, 0.48) * rings;

    // Inner & outer radial falloff
    float innerEdge = smoothstep(0.0, 0.09, t);
    float outerEdge = pow(1.0 - t, 1.85);
    float radialMask = innerEdge * outerEdge;

    // Relativistic Doppler beaming (approaching plasma brightens & blue-shifts)
    vec3 tangent = normalize(vec3(-vLocalPos.z, 0.0, vLocalPos.x));
    vec3 toCam = normalize(cameraPosition - vWorldPos);
    float doppler = dot(tangent, toCam);
    float beaming = pow(1.0 + 0.42 * doppler, 2.1);

    // Blackbody temperature gradient from superheated white-blue ISCO to amber-crimson outer ring
    vec3 hotCore = vec3(1.0, 0.96, 0.92);
    vec3 midGold = vec3(1.0, 0.64, 0.24);
    vec3 coolOuter = vec3(0.78, 0.18, 0.10);

    vec3 diskColor = mix(hotCore, midGold, smoothstep(0.0, 0.38, t));
    diskColor = mix(diskColor, coolOuter, smoothstep(0.32, 0.95, t));

    // Subtle Doppler blue/red tinting (vivid ice-blue approaching plasma vs warm crimson receding)
    diskColor = mix(
      diskColor,
      vec3(0.76, 0.92, 1.24),
      clamp(doppler * 0.55, 0.0, 0.58)
    );
    diskColor = mix(
      diskColor,
      diskColor * vec3(1.16, 0.72, 0.58),
      clamp(-doppler * 0.45, 0.0, 0.45)
    );

    float outerSoft = smoothstep(uOuterRadius, uOuterRadius * 0.78, r);
    float alpha = clamp(radialMask * outerSoft * (0.45 + 0.85 * density) * beaming, 0.0, 1.0);
    vec3 finalColor = diskColor * radialMask * outerSoft * (0.65 + 1.45 * density) * beaming * uIntensity;

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

export const LENSING_HALO_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying float vEdgeFactor;

  void main() {
    vUv = uv * 2.0 - 1.0;
    // Measure how edge-on the camera views the galactic equatorial plane
    vec3 camDir = normalize(cameraPosition + vec3(0.0, 0.0001, 0.0));
    vEdgeFactor = 1.0 - abs(camDir.y);

    // Billboard quad facing camera at origin, preserving mesh world scale
    float worldScale = length(vec3(modelMatrix[0].xyz));
    vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mvCenter.xy += position.xy * worldScale;
    gl_Position = projectionMatrix * mvCenter;
  }
`;

export const LENSING_HALO_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uShadowRadiusNorm;

  varying vec2 vUv;
  varying float vEdgeFactor;

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;

    // Einstein photon ring tightly hugging the shadow radius
    float ringDist = abs(r - uShadowRadiusNorm);
    float photonRing = exp(-ringDist * ringDist * 420.0) * 1.45;

    // Bent light arches above and below the shadow when viewed obliquely/edge-on
    float verticalBias = pow(abs(vUv.y) / max(r, 0.001), 1.6);
    float warpDist = abs(r - (uShadowRadiusNorm * 1.24));
    float bentArc =
      exp(-warpDist * warpDist * 88.0) *
      verticalBias *
      smoothstep(0.15, 0.85, vEdgeFactor);

    // Soft outer coronal scattering glow
    float corona = exp(-max(r - uShadowRadiusNorm, 0.0) * 5.2) * smoothstep(uShadowRadiusNorm * 0.88, uShadowRadiusNorm * 1.05, r) * 0.45;

    float shimmer = 0.92 + 0.08 * sin(atan(vUv.y, vUv.x) * 4.0 - uTime * 2.4);
    float intensity = (photonRing + bentArc + corona) * shimmer * smoothstep(1.0, 0.65, r) * uIntensity;

    vec3 ringColor = mix(vec3(1.0, 0.68, 0.28), vec3(1.0, 0.93, 0.82), clamp(photonRing, 0.0, 1.0));
    gl_FragColor = vec4(ringColor * intensity, clamp(intensity, 0.0, 1.0));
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

    // Smooth view-facing centerline without any cylinder UV seam
    float viewCore = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.75);
    float azimuth = atan(vLocalPos.z, vLocalPos.x);
    float shockKnots = 0.65 + 0.35 * sin(axial * 1.45 - uTime * 6.8 + azimuth * 2.0);
    float fade = smoothstep(0.02, 0.14, t) * pow(1.0 - t, 1.75);

    vec3 jetColor = mix(vec3(0.62, 0.86, 1.0), vec3(0.66, 0.42, 1.0), t);
    float alpha = fade * viewCore * (0.4 + 0.6 * shockKnots) * uJetIntensity;

    gl_FragColor = vec4(jetColor * alpha * 1.85, clamp(alpha, 0.0, 0.92));
  }
`;
