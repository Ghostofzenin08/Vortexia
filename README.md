# Vortexia

**[Live Demo — https://vortexia-ten.vercel.app](https://vortexia-ten.vercel.app)**

![Vortexia Preview](public/og-preview.png)

<!-- Drop recorded Director Mode WebM/GIF showcase clip here -->

Real-time WebGL2 galactic dynamics simulator with an analytic **Observatory Mode** (up to 340K GPU stars plus nebulae, dust, and background stars), a **restricted N-body Merger Sandbox Mode** (Toomre & Toomre style fixed-step Velocity-Verlet tidal collisions + interactive Plummer perturber), and an **RK4 Schwarzschild geodesic raymarched core**.

---

## Physics & Architecture

### Physical Unit System (`src/physics/potentials.ts`)
- Length: `1 world unit = 0.5 kpc`
- Time: `1 sim unit = 10 Myr`
- Mass: `1 mass unit = 10¹⁰ M☉`
- Velocity: `1 world / sim unit = 48.8896 km/s`
- Gravitational constant: `G_sim = 35.9862` (derived directly from `G = 43,007.1 kpc (km/s)² / 10¹⁰ M☉`)

### Three-Component Galactic Potential
Both Observatory angular speeds, the live `v(r)` rotation curve plot (`src/components/RotationCurvePlot.tsx`), and Merger Sandbox accelerations evaluate the exact 3D gradient of:
1. **Hernquist Bulge**: $\Phi_b(r) = -\frac{G M_b}{r + a_b}$
2. **Miyamoto–Nagai Disk**: $\Phi_d(R, y) = -\frac{G M_d}{\sqrt{R^2 + \left(a_d + \sqrt{y^2 + b_d^2}\right)^2}}$
3. **NFW Dark Matter Halo**: $M_{\text{NFW}}(<r) = M_h \left[\ln(1 + r/r_s) - \frac{r/r_s}{1 + r/r_s}\right]$, scaled live by the Dark Matter Halo slider

### Observatory Mode (`src/shaders/galaxyShaders.ts`)
- GPU vertex kinematics with Lin–Shu quasi-stationary spiral density-wave phase locking (`0%` exhibits differential winding; `100%` locks logarithmic arms at rigid pattern speed $\Omega_p$).
- Tanner Helland Planckian blackbody RGB mapping (`temperatureToColor`), truncated exponential Freeman radial disk sampling, Airy-disk PSF fragments, volumetric H-II nebulae, and trailing absorption dust lanes.
- Quality tiers (`90K` / `190K` / `340K`) configure galactic star count; the HUD particle total (`pts`) also counts volumetric nebulae (`~2.8%`), dust lanes (`~2.6%`), and `2.8K` deep-field background stars (e.g., `90K` stars = `98K` total particles).

### Merger Sandbox Mode (`src/physics/nbodySolver.ts`, `src/workers/nbodyWorker.ts`)
- **Restricted N-body (Toomre & Toomre style)**: An off-thread Web Worker runs fixed-step (`dt = 0.32 Myr`) **Kick-Drift-Kick Velocity-Verlet (Leapfrog)** integration over 24K–48K tracer stars (plus `2.8K` static background stars). Tracer stars feel the combined analytic gravitational potentials of both tilted galaxies and any injected rogue black holes, **without star-star self-gravity**.
- **Core-Core Effective Mass Approximation**: While stars experience the full extended Hernquist + tilted Miyamoto–Nagai + NFW halo potential of each galaxy, the two galactic cores attract each other as softened point-like masses ($\epsilon = 1.4\text{ kpc}$) using an effective enclosed core mass ($M_{\text{bulge}} + M_{\text{disk}} + 0.35 M_{\text{halo}} + M_{\text{SMBH}}$) so core-core forces stay symmetric and conserve core-pair momentum.
- **Dynamical Friction & Symplecticity**: Optional **Chandrasekhar dynamical friction** uses local overlapping NFW density $\rho_{\text{NFW}}(r)$ and the Maxwellian bracket $\operatorname{erf}(X) - \frac{2X}{\sqrt{\pi}}e^{-X^2}$. Integration is strictly symplectic and energy-conserving only with dynamical friction set to `0` (and no active rogues); enabling friction dissipates orbital energy while keeping core-pair linear momentum balanced.
- **One-Way Rogue Perturbers**: The **Launch Rogue Black Hole** tool injects moving Plummer potentials $\Phi_p(r) = -\frac{G M_p}{\sqrt{r^2 + \epsilon^2}}$ that orbit under both galactic cores and scatter tracer stars, without exerting gravitational back-reaction on the two cores (total linear momentum is not conserved while rogues are active).

### Schwarzschild Geodesic Raymarcher (`src/shaders/blackHoleShaders.ts`)
- Bounding-sphere fragment shader integrating null geodesics in the 2D orbital plane via 4th-order Runge-Kutta on the Binet equation in dimensionless Schwarzschild units ($R_s = 2M = 1$, $u = 1/r$):
  $$\frac{d^2 u}{d\varphi^2} + u = \frac{3}{2} u^2$$
- **Visual Scale Note**: The rendered Schwarzschild radius ($R_s \approx 0.31\text{–}0.93\text{ kpc}$) and accretion disk are intentionally enlarged by $\sim 10^8\text{–}10^9\times$ physical SMBH scales so the event horizon shadow, photon ring, and disk remain inspectable inside a kpc-scale galaxy.
- **True Background Lensing**: Samples an offscreen `CubeCamera` render of the live starfield along the deflected escape tangent vector, producing an Einstein ring around the event horizon shadow.
- **Relativistic Thin Accretion Disk** ($r_{\text{ISCO}} = 3 R_s$ to $10.8 R_s$): Shakura–Sunyaev radial temperature profile, Keplerian sheared multi-octave FBM plasma, gravitational redshift and Doppler factor $g = \frac{\sqrt{1 - 1/r}}{\gamma (1 - \boldsymbol{\beta} \cdot \hat{\mathbf{n}})}$, radiance boosted by $g^{3.5}$, and shifted blackbody temperature $T_{\text{obs}} = g T_{\text{emit}}$.

### Director Mode, Capture & Resilience (`src/engine/directorSplines.ts`, `src/utils/videoRecorder.ts`, `src/utils/capabilities.ts`)
- Three interruptible `CatmullRomCurve3` camera rails (`Grand Flythrough`, `Core Dive`, `Merger Time-Lapse`).
- Clean `MediaRecorder` `.webm` capture (`V`) with HUD auto-hide and selectable `native` / `16:9` / `9:16` frame aspect ratio.
- `devicePixelRatio` capped at `2`, WebGL2/float-FBO capability probing with `90K` fallback on mobile/low-core GPUs, rolling FPS watchdog (`< 28 FPS` for 3s steps tier down), and `webglcontextlost`/`webglcontextrestored` recovery.

---

## Controls

| Action | Key / Input |
| --- | --- |
| Orbit / Pan / Zoom | Drag · Right-Drag · Wheel / Pinch |
| Pause / Resume | `Space` |
| Dive to Schwarzschild Core | `C` |
| Reset Camera | `R` |
| Toggle Bloom / Dust | `G` · `D` |
| Hide / Show HUD | `H` |
| Record Clean WebM Video | `V` |
| Capture PNG Frame | `P` |
| Toggle Astrophysics Lab | `L` |
| Controls Dialog | `?` |

---

## Development

```bash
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

Original Python/Pygame prototypes are preserved in [`legacy/`](./legacy/README.md). Licensed under [MIT](./LICENSE).
