<div align="center">

# VORTEXIA

**Real-Time GPU Astrophysics, Relativistic Raymarching & 5D Cosmology in the Browser**

[**Live Demo &nearr;**](https://vortexia-ten.vercel.app) &nbsp;&middot;&nbsp;
[**GitHub Pages Mirror &nearr;**](https://ghostofzenin08.github.io/Vortexia/) &nbsp;&middot;&nbsp;
[**Built by @Ghostofzenin08**](https://github.com/Ghostofzenin08)

![Vortexia Preview](public/og-preview.png)

<sub>WebGL2 &middot; TypeScript &middot; Three.js &middot; Custom GLSL &middot; Linear AgX HDR &middot; Web Workers &middot; Procedural Web Audio &middot; Zero Pre-Rendered Video</sub>

</div>

---

## What Makes Vortexia Different

Vortexia runs physically grounded galactic dynamics, general-relativistic null-geodesic raymarching, and real-time gravitational-wave audio synthesis **entirely on the GPU and Web Workers at interactive framerates** — no baked textures, no offline renders, no video loops.

- **Observatory Mode (`Optical` ↔ `JWST`):** Hybrid split-slab volumetric Beer–Lambert dust + up to **340K** GPU stars with real-time Hubble Optical ↔ JWST Infrared switching (`I`), live draggable **Split** wipe, morphing 4-point ↔ 6-point diffraction spikes, and interactive 3D landmark pins (`N`).
- **Schwarzschild Black Hole Core Dive (`C`):** Adaptive RK4 null-geodesic raymarcher (`d²u/dφ² + u = 1.5u²`) with Doppler-beamed turbulent plasma, pure `#000000` shadow, razor-thin Einstein photon ring, seamless outer-sphere fade, and `CubeCamera` starfield lensing.
- **Restricted N-Body Merger Sandbox:** Off-thread **Velocity-Verlet** Web Worker (`24K–48K` tracer stars, transferable `Float32Array` buffers) with tilted 3-component galaxy potentials, optional Chandrasekhar dynamical friction, pericenter starburst ignition, and interactive **Launch Rogue Black Hole**.
- **Binary Black Hole Merger + Live LIGO Chirp:** Dual-center geodesic raymarcher driven by Peters–Mathews quadrupole orbital decay, outward spacetime strain ripples (`h_+`, `h_×`), ringdown shockwave flash/camera tremor, live `h(t)` oscilloscope HUD, and real-time Web Audio chirp + sub-bass synthesis.
- **Spaghettification (TDE):** Paczyński–Wiita SMBH tidal disruption event tearing a granulated plunging star into continuous molten plasma streams, self-intersecting Eddington shock flare, and a newborn accretion disk.
- **Morris–Thorne Traversable Wormhole:** Null-geodesic raymarching across $r(l) = \sqrt{b_0^2 + l^2}$ connecting Universe A and a vibrant alien Universe B with animated **Traverse Portal** camera flight and FOV warp.
- **Boötes Cosmic Void:** Voronoi-inspired supercluster walls & translucent IllustrisTNG-style dark-matter filament ribbons surrounding an underdense ~352 Mly supervoid with **Dive / Exit Void** flight and Dark Energy (`Λ`) scaling.
- **5D M-Theory Parallel Branes (`Multiverse`):** Three vast stacked universe branes (`Brane +1`, `Brane 0`, `Brane −1`) rendered in a single GPU `Points` draw call (`~65K` stars desktop / `~42K` mobile), warped Lorentzian metric grids, asymmetric Einstein–Rosen hourglass flux bridges, plus **`Between Branes`**, **`Collide Branes`** (Ekpyrotic Big Bang), **`Timeline Fracture`** (4 Everett probability echoes), and **`Phase Split`** (dimensional rift crosscut).
- **Cinema Mode (`F`), Smart HUD & Export:** Smooth `2.39:1` anamorphic letterbox bars, 4-second peripheral HUD auto-hide, clean `.webm` recording (`V`), PNG snapshot (`P`), `CatmullRomCurve3` director rails, and full URL state sharing.
- **Luxury Editorial About Showcase (`A`):** Swiss split-screen developer profile over live `camera.setViewOffset`-framed backdrops (`Black Hole` · `Galaxy` · `5D Branes`) with damped mouse parallax and cached GitHub API metadata.

---

## Physics & Rendering Pipeline

### Galactic Potential & Unit System (`src/physics/potentials.ts`)
- **Units:** `1 world = 0.5 kpc` · `1 sim time = 10 Myr` · `1 mass = 10¹⁰ M☉` · `1 v = 48.8896 km/s` · `G_sim = 35.9862`
- **Three-Component Potential** (shared across Observatory speeds, live `v(r)` rotation curve, and Merger accelerations):
  1. **Hernquist Bulge:** $\Phi_b(r) = -\frac{G M_b}{r + a_b}$
  2. **Miyamoto–Nagai Disk:** $\Phi_d(R, y) = -\frac{G M_d}{\sqrt{R^2 + (a_d + \sqrt{y^2 + b_d^2})^2}}$
  3. **NFW Dark Matter Halo:** $M_{\text{NFW}}(<r) = M_h \left[\ln(1 + r/r_s) - \frac{r/r_s}{1 + r/r_s}\right]$

### Linear HDR & Tone Mapping (`src/engine/VortexiaEngine.ts`)
- Planckian blackbody temperatures convert via exact IEC 61966-2-1 `sRGB → Linear` (`temperatureToLinearColor`) into a `HalfFloatType` intermediate buffer before calibrated horizontal-bias `UnrealBloomPass` (`threshold >= 0.86–1.04`) and `OutputPass` with **`THREE.AgXToneMapping`**, vignette, transient chromatic shock pulse (merger contact, wormhole dive, brane impact), and `1/255` dithering.
- **Hybrid Observatory:** Analytical golden bulge + `10–16` IGN-dithered slab steps sampling 2D spiral-sheared ridged noise, exact analytical ray–midplane star extinction (`STAR_VERTEX_SHADER`), Whirlpool M51 companion **`NGC 5195`**, and `280` Sombrero M104 halo globular clusters.
- **Deep-Space Sky:** Zero external textures — procedural Milky Way dome (`pos.xyww`), dark absorption rift, `64` distant galaxies, and `3,400` power-law chromatic stars.

### Scientific Notes & Honest Approximations
- **Restricted N-Body:** Merger Sandbox computes galaxy/core/rogue forces on tracer stars with **no star–star self-gravity** (Toomre & Toomre style).
- **Core-Core Effective Mass:** Galaxy cores attract each other as softened point masses ($\epsilon = 1.4\text{ kpc}$) using $M_{\text{bulge}} + M_{\text{disk}} + 0.35 M_{\text{halo}} + M_{\text{SMBH}}$ while stars sample the full extended halo.
- **Symplecticity & Friction:** Strictly symplectic only with dynamical friction set to `0` and no active rogue black holes; Chandrasekhar friction dissipates energy, and rogue Plummer perturbers apply one-way scattering without back-reacting on cores.
- **Visual Core Scale:** The Observatory Schwarzschild radius ($R_s \approx 0.31\text{–}0.93\text{ kpc}$) is intentionally enlarged $\sim 10^8\text{–}10^9\times$ so the horizon shadow, photon ring, and accretion disk remain inspectable at galactic distance.
- **HUD Particle Breakdown:** Selected tier (`30K` / `60K` / `90K` / `190K` / `340K`) sets galactic stars; total `pts` adds volumetric nebulae (`~2.6%`) and `3,464` deep-field stars & galaxies (`dust` is volumetric).

---

## Controls & Shortcuts

| Action | Input |
| --- | --- |
| Orbit / Pan / Zoom | Drag · Right-Drag · Wheel / Pinch |
| Pause / Resume | `Space` |
| Dive to Schwarzschild Core | `C` |
| Reset Camera / Back to Galaxy | `R` |
| Optical ↔ JWST Infrared | `I` (or bottom `Optical \| Split \| JWST` pill) |
| Toggle Bloom / Dust Lanes | `G` · `D` |
| Toggle Star & Region Labels | `N` |
| 2.39:1 Cinema Letterbox Mode | `F` |
| Hide / Show HUD | `H` |
| Astrophysics Lab | `L` |
| About Showcase | `A` |
| Record Clean WebM / PNG Snapshot | `V` · `P` |
| Keyboard Shortcuts Modal | `?` |
| Close Overlay / Restore HUD / Cancel Rogue | `Esc` |

### Shareable URL Parameters (`src/utils/urlState.ts`)
`?p=` preset (`vortexia-grand`, `milky-way`, `whirlpool-m51`, `sombrero-m104`, `hoags-ring`, `quasar-agn`) · `?mode=` (`observatory`, `merger`, `cosmos`) · `?ph=` (`wormhole`, `bh-merger`, `cosmic-void`, `tde`, `multiverse`) · `?ir=0..1` · `?n=` star count · `?ac=1` (always show core) · `?hud=0`

---

## Project Layout

```text
src/
├── audio/SpaceAudioEngine.ts        # Web Audio LIGO chirp, sub-bass strain & 5D brane synth
├── components/
│   ├── AboutOverlay.tsx             # Luxury editorial profile showcase (GitHub API + parallax)
│   ├── AstrophysicsLab.tsx          # Live potential, morphology, spectral & Cosmos controls
│   ├── LigoStrainHud.tsx            # Real-time h(t) gravitational-wave oscilloscope
│   └── RotationCurvePlot.tsx        # Live v(r) bulge/disk/halo decomposition
├── engine/
│   ├── VortexiaEngine.ts            # Main WebGL2 / AgX / bloom / showcase orchestrator
│   └── directorSplines.ts           # CatmullRomCurve3 cinema rails
├── physics/                         # Potentials, galaxy generator, N-body, TDE, Cosmos math
├── scene/MultiverseScene.ts         # 5D M-Theory parallel branes scene & interactive events
├── shaders/                         # GLSL volumetric, black hole, cosmos, deep-space & brane shaders
└── workers/                         # Off-thread galaxy generation & Velocity-Verlet N-body
```

---

## Local Development

```bash
git clone https://github.com/Ghostofzenin08/Vortexia.git
cd Vortexia
npm install
npm run dev
```

Verification:

```bash
npm run typecheck
npm test
npm run build
npm audit --omit=dev
```

- **Performance & Resilience:** FPS-adaptive Auto quality (`30K–340K`), dedicated raymarch DPR cap (`<= 1.15`, stepping down to `0.85` under `50 FPS`), mobile-aware budgets, portrait FOV adaptation, and `webglcontextlost`/`webglcontextrestored` recovery.
- **Audit Status:** `npm audit --omit=dev` passes with **0 production vulnerabilities** (`three`, `react`, `react-dom`, `lucide-react`); `devDependencies` advisories are confined to `vitest` tooling.

Original Python/Pygame prototypes live in [`legacy/`](./legacy/README.md). Copyright © 2026 Oldest_dream08 — All rights reserved. See [LICENSE](./LICENSE).
