/**
 * Procedural deep-space backdrop shaders (zero external textures):
 *   1. Infinite sky dome (BackSide, translation-free view matrix, pos.xyww)
 *      with ultra-subtle dark-sky Milky Way integrated starlight veil, dark
 *      absorption rift, faint Integrated Flux Nebula (IFN), and multi-magnitude
 *      distant micro-stars in true linear HDR space.
 *   2. Hubble Deep Field distant background galaxies (1 instanced Points call
 *      rendering tiny inclined spirals, ellipticals, and edge-on disks).
 */

export const DEEP_SPACE_DOME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;

  void main() {
    vDir = position;
    // Strip camera translation so the sky dome remains infinitely distant
    mat4 rotView = mat4(mat3(viewMatrix));
    vec4 clipPos = projectionMatrix * rotView * vec4(position, 1.0);
    gl_Position = clipPos.xyww;
  }
`;

export const DEEP_SPACE_DOME_FRAGMENT_SHADER = /* glsl */ `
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
      p = rot * p * 2.05 + vec3(13.1, 7.7, 19.3);
      amp *= 0.5;
    }
    return sum;
  }

  // Smoothly antialiased procedural distant star-dust layer
  vec3 microStarLayer(vec3 dir, float scale, float threshold, float gain) {
    vec3 p = dir * scale;
    vec3 cell = floor(p);
    vec3 local = fract(p) - 0.5;
    float h = hash31(cell);
    if (h < threshold) return vec3(0.0);

    vec3 jitter = vec3(
      hash31(cell + 17.3) - 0.5,
      hash31(cell + 41.7) - 0.5,
      hash31(cell + 89.1) - 0.5
    ) * 0.58;

    float d2 = dot(local - jitter, local - jitter);
    float mag = (h - threshold) / (1.0 - threshold);
    float core = exp(-d2 * 64.0) * pow(mag, 3.2) * gain;

    // Subtle spectral tint in linear RGB (warm K-type to cool B-type)
    float tempSeed = hash31(cell + 131.7);
    vec3 col = mix(vec3(1.0, 0.68, 0.42), vec3(0.62, 0.78, 1.0), tempSeed);
    return col * core;
  }

  void main() {
    vec3 ray = normalize(vDir);
    int octaves = uMobileProfile > 0.5 ? 2 : 3;

    // Deep obsidian cosmic background (true linear values — rich black, not washed grey)
    vec3 col = vec3(0.00045, 0.00065, 0.00135);

    // Tilted distant galactic plane (subtle integrated Milky Way band + dark rift)
    vec3 gRay = mat3(
      0.866, -0.354,  0.354,
      0.433,  0.866, -0.250,
     -0.250,  0.354,  0.901
    ) * ray;

    float planeMask = exp(-pow(gRay.y * 4.2, 2.0));
    float broadMask = exp(-pow(gRay.y * 1.9, 2.0));

    // Faint Integrated Flux Nebula (galactic cirrus) across the sky
    float cirrus = fbm3(gRay * 2.6 + vec3(3.2, -1.4, 5.1), octaves);
    col += vec3(0.0020, 0.0028, 0.0048) * smoothstep(0.46, 0.85, cirrus) * (0.35 + 0.65 * broadMask);

    if (planeMask > 0.015) {
      float cloud = fbm3(gRay * 3.8 + vec3(1.7, 4.1, -2.3), octaves);
      float rift = noise3(gRay * 8.4 + vec3(9.4, -3.1, 2.8));
      float bulgeGlow = exp(-pow(length(gRay.xz - vec2(0.75, -0.66)) * 1.65, 2.0));

      vec3 coolStarlight = vec3(0.0062, 0.0086, 0.0145);
      vec3 warmCoreDust = vec3(0.0165, 0.0108, 0.0062);
      vec3 bandCol = mix(coolStarlight, warmCoreDust, clamp(bulgeGlow * 0.85 + cloud * 0.25, 0.0, 1.0));

      // Dark molecular rift silhouetted along the Milky Way midplane
      float riftCore = exp(-pow(gRay.y * 14.0, 2.0));
      float extinction = 1.0 - riftCore * smoothstep(0.36, 0.72, rift) * 0.80;
      col += bandCol * planeMask * (0.45 + 0.95 * smoothstep(0.28, 0.82, cloud)) * extinction;
    }

    // Ultra-faint unresolved deep-field star dust
    col += microStarLayer(ray, 210.0, 0.968, 0.24 + 0.35 * planeMask);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const DEEP_SPACE_DOME_SAMPLE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform samplerCube uSkyCube;
  varying vec3 vDir;

  void main() {
    gl_FragColor = textureCube(uSkyCube, normalize(vDir));
  }
`;

export const DISTANT_GALAXY_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aTilt;
  attribute float aAxisRatio;
  attribute float aKind;

  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vTilt;
  varying float vAxisRatio;
  varying float vKind;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(-mvPosition.z, 120.0);

    vColor = aColor;
    vTilt = aTilt;
    vAxisRatio = aAxisRatio;
    vKind = aKind;

    float px = aSize * uPixelRatio * (420.0 / dist);
    gl_PointSize = clamp(px, 3.0, 26.0);
  }
`;

export const DISTANT_GALAXY_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vTilt;
  varying float vAxisRatio;
  varying float vKind;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float c = cos(vTilt);
    float s = sin(vTilt);
    vec2 rot = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);

    // Squash along minor axis to emulate 3D inclination
    vec2 disk = vec2(rot.x, rot.y / max(vAxisRatio, 0.2));
    float r = length(disk);
    if (r > 0.5) discard;

    float edge = smoothstep(0.5, 0.14, r);
    // Warm golden de Vaucouleurs core
    float core = exp(-pow(r * 6.5, 0.85)) * 0.85;
    float halo = exp(-r * 6.2) * 0.34;
    vec3 coreColor = vec3(1.0, 0.72, 0.40);

    vec3 outCol = vec3(0.0);
    if (vKind < 0.5) {
      // Distant elliptical galaxy
      outCol = mix(vColor, coreColor, 0.65) * (core + halo) * edge;
    } else if (vKind < 1.5) {
      // Tiny inclined 2-arm Hubble Deep Field spiral
      float theta = atan(disk.y, disk.x);
      float spiral = 0.5 + 0.5 * cos(2.0 * theta - 7.5 * log(r + 0.04));
      float arms = pow(spiral, 1.8) * exp(-r * 5.2) * smoothstep(0.04, 0.14, r);
      outCol = (coreColor * core * 0.95 + vColor * (arms * 0.85 + halo * 0.35)) * edge;
    } else {
      // Tiny edge-on lenticular / spiral with central dark dust seam
      float dustSeam = 1.0 - 0.65 * exp(-pow(rot.y * 28.0, 2.0)) * smoothstep(0.03, 0.12, abs(rot.x));
      outCol = mix(coreColor, vColor, smoothstep(0.05, 0.32, abs(rot.x))) * (core * 0.9 + halo * 0.5) * dustSeam * edge;
    }

    float lum = max(outCol.r, max(outCol.g, outCol.b));
    if (lum < 0.003) discard;
    gl_FragColor = vec4(outCol * 0.62, clamp(lum * 0.85, 0.0, 0.95));
  }
`;
