# Vortexia — Real-Time 3D GPU Galactic Observatory

**Vortexia** transforms a handcoded Python/Pygame 3D galaxy prototype into a GPU-accelerated WebGL astrophysical simulation rendering **240,000+ dynamic particles** at 60 FPS with custom GLSL shaders, Lin–Shu spiral density-wave stabilization, volumetric H-II nebulae, trailing dust lanes, and an interactive relativistic supermassive black hole core.

---

## Key Features

- **200K–340K+ GPU Shader Particles (`90K / 216K / 340K` tiers)**: Zero-CPU-overhead vertex orbital kinematics, Airy-disk Point Spread Function rendering, subtle scintillation, and diffraction spikes on O/B hypergiants.
- **Solves the Galactic Winding Problem**: Implements Lin–Shu quasi-stationary spiral density-wave phase locking alongside a Vera Rubin flat dark-matter halo rotation curve. Slide **Density-Wave Lock** to `0%` in the Astrophysics Lab to watch raw differential winding unfold in real time.
- **Interactive Supermassive Black Hole (`Vortexia A*`)**: Zoom straight into `(0, 0, 0)` or press **`C` (Dive to Core)** to inspect the Schwarzschild event horizon shadow, Doppler-beamed relativistic accretion disk, bent Einstein gravitational lensing halo, and optional bipolar AGN quasar jets.
- **Six Curated Cosmic Morphologies**:
  - **Vortexia Grand** — 2-arm 14° logarithmic spiral honoring the original `legacy/spiral_3d.py`
  - **Milky Way Barred** — 4-arm barred spiral honoring `legacy/main.py`
  - **Whirlpool M51** — High-contrast starburst arms & H-alpha ionization knots
  - **Sombrero M104** — Luminous golden spheroid bulge & equatorial absorption dust ring
  - **Hoag's Ring** — Detached sapphire star-forming ring around an ancient core
  - **Centaurus AGN** — Active quasar core with supersonic bipolar relativistic jets
- **Spectral Blackbody Coloring**: Direct evolution of `temperature_to_color(K)` mapping stellar surface temperatures (`2,800 K` M-dwarfs to `26,000 K` O-supergiants) across Planckian RGB loci.
- **Shareable Seeds, Clean Photo Mode & PNG Snapshots**: Encode any seed and physics configuration into a shareable URL, toggle Clean Photo Mode (`H`), or capture full-resolution HDR-tonemapped PNG frames (`P`).

---

## Controls

| Action | Control |
| --- | --- |
| Orbit / Pan / Zoom | Drag · Right-Drag · Mouse Wheel / Pinch |
| Pause / Resume | `Space` |
| Dive to Black Hole Core | `C` |
| Reset Camera Framing | `R` |
| Toggle HDR Bloom Glow | `G` |
| Toggle Dark Dust Lanes | `D` |
| Toggle Clean Photo Mode (Hide HUD) | `H` |
| Capture PNG Snapshot | `P` |
| Toggle Astrophysics Lab | `L` |
| Shortcuts Reference | `?` |

---

## Local Development

```bash
npm install
npm run dev
```

Run checks and production build:

```bash
npm run typecheck
npm test
npm run build
```

---

## Deployment

### Vercel
This repository includes [`vercel.json`](./vercel.json). Import the repository into Vercel and deploy with the default Vite build (`npm run build`, output `dist`).

### GitHub Pages
A workflow is configured in [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml). Enable **Settings → Pages → Source: GitHub Actions** and push to `main` to build, test, and publish automatically.

---

## Original Heritage (`legacy/`)

The original handcoded Pygame prototypes (`main.py` and `spiral_3d.py`) are preserved in [`legacy/`](./legacy/README.md).

## License

MIT License — see [`LICENSE`](./LICENSE).
