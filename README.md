# Vortexia

**[Live Demo — https://vortexia-ten.vercel.app](https://vortexia-ten.vercel.app)** · **[GitHub Pages Mirror](https://ghostofzenin08.github.io/Vortexia/)**

![Vortexia Preview](public/og-preview.png)

Real-time WebGL2 galactic dynamics simulator with a **Linear HDR (`AgX`) Hybrid Volumetric + Particle Observatory** (up to 340K GPU stars, Beer–Lambert dust extinction, deep-field cosmos), an **RK4 Schwarzschild geodesic raymarched core**, a **restricted N-body Merger Sandbox** (Toomre & Toomre style), and **Cosmos Relativistic & Cosmological Phenomena** (**Morris–Thorne Traversable Wormhole**, **Binary Black Hole Merger + GW Ringdown**, **Boötes Cosmic Void**, & **Tidal Disruption Spaghettification**).

---

## Physics & Architecture

### Physical Unit System (`src/physics/potentials.ts`)
- Length: `1 world unit = 0.5 kpc`
- Time: `1 sim unit = 10 Myr`
- Mass: `1 mass unit = 10¹⁰ M☉`
- Velocity: `1 world / sim unit = 48.8896 km/s`
- Gravitational constant: `G_sim = 35.9862` (derived directly from `G = 43,007.1 kpc (km/s)² / 10¹⁰ M☉`)

### Three-Component Galactic Potential
Observatory orbital speeds (`computeOrbitalAngularSpeed`), the live `v(r)` rotation curve (`src/components/RotationCurvePlot.tsx`), and Merger Sandbox accelerations (`addGalaxyAcceleration`) evaluate the exact 3D gradient of:
1. **Hernquist Bulge**: $\Phi_b(r) = -\frac{G M_b}{r + a_b}$
2. **Miyamoto–Nagai Disk**: $\Phi_d(R, y) = -\frac{G M_d}{\sqrt{R^2 + \left(a_d + \sqrt{y^2 + b_d^2}\right)^2}}$
3. **NFW Dark Matter Halo**: $M_{\text{NFW}}(<r) = M_h \left[\ln(1 + r/r_s) - \frac{r/r_s}{1 + r/r_s}\right]$, scaled live by the Dark Matter Halo slider

### Linear HDR Pipeline & Tone Mapping (`src/physics/astrophysics.ts`, `src/engine/VortexiaEngine.ts`)
- **Linear-Light Color Pipeline**: Planckian blackbody temperatures convert through exact IEC 61966-2-1 `sRGB -> Linear` transfer (`temperatureToLinearColor`), rendering into a `HalfFloatType` linear buffer (`NoToneMapping` intermediate) before calibrated `UnrealBloomPass` (`threshold = 0.90`, `radius = 0.52`) and `OutputPass`.
- **`THREE.AgXToneMapping`**: Prevents double-gamma washout and ACES hue skew, desaturating intense star cores and Doppler-boosted accretion plasma naturally toward white while preserving outer spectral chroma.

### Hybrid Volumetric Continuum, Spectral Filter & Particle Observatory (`src/shaders/galaxyVolumeShaders.ts`, `src/shaders/galaxyShaders.ts`, `src/physics/galaxyGenerator.ts`)
- **Split-Slab Volumetric Disk & Golden Bulge**: A single `BackSide` bounding-box pass splits each ray into three segments—analytical scale-invariant golden bulge/bar continuum in front of and behind the plane, plus `10–14` IGN-dithered steps across `|y| <= slabHalfH` sampling 2-octave 2D spiral-sheared ridged noise (`ridgedDust2`) modulated by `sech²(y/h)`.
- **Beer–Lambert Dust Extinction & Shared Star Reddening**: Filamentary dust attenuates continuum emission with wavelength-dependent reddening (`vec3(0.72, 1.0, 1.38)`). `STAR_VERTEX_SHADER` and `NEBULA_VERTEX_SHADER` compute the exact analytical ray–midplane (`y = 0`) crossing plus local self-embedding column density (`computeStarDustExtinction`) so stars behind edge-on belts (such as Sombrero M104) dim and redden consistently.
- **Real-Time Hubble Optical ↔ JWST Infrared Filter & Split-Screen Wipe (`I`, `?ir=`)**: `uInfraredBlend` (`0.0 -> 1.0`) smoothly shifts optical silicate absorption toward infrared transparency while igniting the same filamentary dust map into glowing crimson-amber PAH mid-IR emission and transitioning bright diffraction spikes from 4-point Hubble axes to 6-point JWST hexagonal spikes (accessible via the bottom-bar `Optical | Split | JWST` pill with a live draggable comparison divider, keyboard `I`, or Astrophysics Lab presets & slider).
- **Zoom-Adaptive Clarity, Illuminated Dust Rims & 3D Star/Region Labels (`N`)**: Close-range procedural micro-detail sharpens dust lanes and star PSF cores as you zoom in; core-lit rim scattering and multi-lobe O-III/H-α nebulae add volumetric depth; interactive co-rotating 3D star and landmark pins let you click to fly directly to stars, nebulae, and companions with live spectral and orbital-velocity cards.
- **Organic Morphology & Presets**: GPU Lin–Shu density-wave phase locking (`computeGalacticPosition`), `18–24` branching spiral spurs, `76–150` clustered OB supergiant + H-α / O-III star-forming nurseries, IMF-like power-law brightness distribution, Whirlpool M51 co-rotating golden companion **`NGC 5195`** + tidal star bridge, and `280` Sombrero M104 halo globular clusters.
- **Particle Tiers & HUD Breakdown**: Auto-quality + manual tiers (`30K` / `60K` / `90K` / `190K` / `340K`) configure galactic stars; the HUD `pts` readout totals stars plus volumetric H-II/reflection nebulae (`~2.6%`) and `3,464` deep-field stars & galaxies (`dustCount = 0`, dust rendered volumetrically). Hover the HUD count or open **Astrophysics Lab** (`L`) for exact layer counts.

### Procedural Deep-Space Cosmos (`src/shaders/deepSpaceShaders.ts`)
- **Infinite Sky Dome**: Translation-free sky shader (`pos.xyww`) rendering a faint tilted Milky Way starlight band, dark molecular absorption rift, faint Integrated Flux Nebula cirrus, and procedural micro-stars with zero external textures.
- **Hubble Deep Field Background**: `64` inclined procedural distant background galaxies (ellipticals, 2-arm spirals, edge-on disks) plus `3,400` power-law chromatic background stars (`42` bright field stars with 4-point diffraction spikes).

### Schwarzschild Geodesic Raymarcher & Core Reveal (`src/shaders/blackHoleShaders.ts`, `src/engine/VortexiaEngine.ts`)
- **Multi-Scale Optical Crossfade**: Above `18 kpc` the center renders as a natural golden galactic nucleus, crossfading smoothly (`18 kpc -> 9.5 kpc`) into the raymarched Schwarzschild core on zoom or **Core Dive** (`C`), with an optional **Always Show Enlarged Core** Lab toggle (`?ac=1`, off by default).
- **Visual Scale Note**: The rendered Schwarzschild radius ($R_s \approx 0.31\text{–}0.93\text{ kpc}$) and accretion disk are intentionally enlarged by $\sim 10^8\text{–}10^9\times$ relative to physical SMBHs so the shadow, photon ring, and disk remain inspectable inside a kpc-scale galaxy.
- **RK4 Geodesics, Photon Ring & Clean Lensing**: IGN-dithered adaptive 4th-order Runge–Kutta integration of $\frac{d^2 u}{d\varphi^2} + u = \frac{3}{2} u^2$, photon-sphere rim capture guard, escaping Einstein photon ring ($r_{\text{photon}} = 1.5 R_s$), linear-light thermal accretion disk ($3 R_s$–$10.8 R_s$, $g^{3.5}$ Doppler beaming), and clean `CubeCamera` starfield lensing (volumetric slab, nebulae, and dust hidden during capture).

### Restricted N-Body Merger Sandbox (`src/physics/nbodySolver.ts`, `src/workers/nbodyWorker.ts`)
- **Restricted N-body (Toomre & Toomre style)**: Off-thread Web Worker running fixed-step (`dt = 0.32 Myr`) **Kick-Drift-Kick Velocity-Verlet** over `24K–48K` tracer stars & gas/H-II knots (plus `3,464` deep-field stars & galaxies) with transferable `Float32Array` buffers. Particles render in linear HDR blackbody colors inside volumetric tilted golden core halos (`SANDBOX_CORE_FRAGMENT_SHADER`), and tagged H-II seeds ignite into crimson starbursts (or fiery IR PAH emission in JWST mode) along pericenter tidal shear bridges. Stars feel both tilted galaxy potentials (`addGalaxyAcceleration` transforms offsets into each galaxy's tilted frame and accelerations back) and rogue black holes, with **no star-star self-gravity**.
- **Core-Core Effective Mass Approximation**: While stars sample the full extended Hernquist + tilted Miyamoto–Nagai + NFW halo potential, galactic cores attract each other as softened point-like masses ($\epsilon = 1.4\text{ kpc}$) using an effective enclosed mass ($M_{\text{bulge}} + M_{\text{disk}} + 0.35 M_{\text{halo}} + M_{\text{SMBH}}$) so pairwise core forces obey Newton's third law and conserve core-pair momentum.
- **Dynamical Friction & Symplecticity**: Optional **Chandrasekhar dynamical friction** uses overlapping NFW density $\rho_{\text{NFW}}(r)$ and the Maxwellian bracket $\operatorname{erf}(X) - \frac{2X}{\sqrt{\pi}}e^{-X^2}$. Integration is strictly symplectic and energy-conserving only when friction is `0` (with no active rogues); enabling friction dissipates orbital energy while keeping core-pair momentum balanced.
- **One-Way Rogue Perturbers**: **Launch Rogue Black Hole** injects moving Plummer potentials $\Phi_p(r) = -\frac{G M_p}{\sqrt{r^2 + \epsilon^2}}$ that orbit under both cores and scatter tracer stars without back-reaction on the cores (total momentum is not conserved while rogues are active).

### Cosmos Phenomena Mode (`src/physics/cosmosPhysics.ts`, `src/shaders/cosmosShaders.ts`)
- **Morris–Thorne Traversable Wormhole**: Integrates null geodesics across the proper radial metric $r(l) = \sqrt{b_0^2 + l^2}$ between Universe A (Milky Way / Hubble deep-field cubemap) and Universe B (emerald-amber alien cosmos cubemap), featuring a razor-sharp photon throat ring and animated **Traverse Portal** camera dive (`A ↔ B`).
- **Binary Black Hole Merger & GW Ringdown**: Evaluates analytic Peters–Mathews quadrupole orbital decay ($a(t) \propto (1 - t/\tau)^{1/4}$) and rising chirp frequency inside a dual-center Schwarzschild null-geodesic raymarcher, rendering warped shadows, circumbinary + mini accretion disks, and outward-propagating quadrupole gravitational-wave ($h_+/h_\times$) spacetime ripples through coalescence and ringdown.
- **Boötes Cosmic Void (`cosmic-void`)**: Voronoi-inspired cosmic-web filaments & supercluster halos enclosing a >90% underdense ~352 Mly spherical supervoid with interactive **Dive Into Void** transit and Dark Energy ($\Lambda$) accelerated expansion.
- **Tidal Disruption Event — Spaghettification (`tde`)**: Integrates `10K–15K` stellar plasma elements under a Paczyński–Wiita SMBH potential (3 $R_s$ ISCO + apsidal precession) with self-binding fading inside Hills radius $R_t$, circularizing Eddington flare heating, and analytical event-horizon shadow occlusion.

### Director Mode, Capture & Resilience (`src/engine/directorSplines.ts`, `src/utils/videoRecorder.ts`, `src/utils/capabilities.ts`)
- Interruptible `1.8s` quintic ease-out opening arrival glide on fresh loads (skipped when URL parameters or `mode=merger` are present).
- Three interruptible `CatmullRomCurve3` camera rails (`Grand Flythrough`, `Core Dive`, `Merger Time-Lapse`), clean `MediaRecorder` `.webm` capture (`V`) with `native` / `16:9` / `9:16` framing, PNG export (`P`), and URL-serialized configs (`p`, `s`, `n`, `ac`, `ir`, `mode`, `hud`, etc.).
- Mobile `<= 680px` overflow menu and wrapped bottom presets/merger toolbar, portrait FOV widening, `devicePixelRatio` capped at `1.2–1.55`, low-end/mobile fallback (`30K` mobile / `60K` integrated Observatory, `18K–26K` Merger stars, `8–10` volumetric ray steps), FPS-adaptive Auto quality (`< 28 FPS` for 2s), and `webglcontextlost`/`webglcontextrestored` recovery.

---

## Controls & Workflow

| Action | Key / Input |
| --- | --- |
| Orbit / Pan / Zoom | Drag · Right-Drag · Wheel / Pinch |
| Pause / Resume | `Space` |
| Dive to Schwarzschild Core | `C` |
| Reset Camera / Back to Galaxy | `R` |
| Toggle Bloom / Dust Lanes | `G` · `D` |
| Toggle Optical / JWST Infrared | `I` |
| Toggle Star & Region Labels | `N` |
| Hide / Show HUD | `H` |
| Record Clean WebM Video | `V` |
| Capture PNG Frame | `P` |
| Toggle Astrophysics Lab | `L` |
| Controls Dialog | `?` |
| Close Modal / Menu / Lab, Restore HUD, or Cancel Rogue BH | `Esc` |

Shareable query parameters (`src/utils/urlState.ts`, `src/App.tsx`): `?p=` preset (`vortexia-grand`, `milky-way`, `whirlpool-m51`, `sombrero-m104`, `hoags-ring`, `quasar-agn`), `?mode=merger`, `?mode=cosmos&ph=wormhole|bh-merger|cosmic-void|tde`, `?hud=0`, `?ac=1` (always show enlarged core), `?ir=1` (JWST infrared blend `0..1`), `?n=` star count, plus spiral, potential, and rendering parameters.

---

## Development

```bash
git clone https://github.com/Ghostofzenin08/Vortexia.git
cd Vortexia
npm install
npm run dev
```

Verification gates:

```bash
npm run typecheck
npm test
npm run build
npm audit --omit=dev
```

Dependency audit status: `npm audit --omit=dev` passes with **0 vulnerabilities** in production dependencies (`three`, `react`, `react-dom`, `lucide-react`); `npm audit` flags 3 upstream advisories (1 moderate in `@vitest/mocker`, 2 critical in `tinypool`) confined to `vitest` in `devDependencies`.

Original Python/Pygame prototypes are preserved in [`legacy/`](./legacy/README.md). Copyright © 2026 Oldest_dream08 — All rights reserved. See [LICENSE](./LICENSE).
