# Vortexia — Social Media Publishing Scripts & Launch Kit

One master file containing ready-to-copy posts, video scripts, carousel copy, deep links, capture commands, and reply templates for publishing **Vortexia** across every major social platform.

> **Important note on video audio:** Pressing `V` records a clean 60 FPS / 12 Mbps `.webm` directly from the canvas (`canvas.captureStream`), which is **video-only (silent)**. For clips featuring the live Web Audio LIGO chirp or 5D brane synth, record your browser tab with OBS or a screen recorder that captures tab/system audio.

---

## Quick Jump

- [1. Canonical Links & Deep-Link Vault](#1-canonical-links--deep-link-vault)
- [2. Capture & Export Cheat Sheet](#2-capture--export-cheat-sheet)
- [3. X / Twitter](#3-x--twitter)
- [4. LinkedIn](#4-linkedin)
- [5. Instagram (Reels, Post & Carousel)](#5-instagram-reels-post--carousel)
- [6. YouTube (Shorts & Long-Form Video)](#6-youtube-shorts--long-form-video)
- [7. TikTok](#7-tiktok)
- [8. Reddit (Subreddit-Tailored Posts)](#8-reddit-subreddit-tailored-posts)
- [9. Hacker News (Show HN)](#9-hacker-news-show-hn)
- [10. Bluesky & Threads](#10-bluesky--threads)
- [11. Facebook](#11-facebook)
- [12. Discord & Developer Communities](#12-discord--developer-communities)
- [13. Dev.to / Hashnode / Medium](#13-devto--hashnode--medium)
- [14. Product Hunt](#14-product-hunt)
- [15. Elevator Pitches, DMs & Emails](#15-elevator-pitches-dms--emails)
- [16. Comment & FAQ Reply Templates](#16-comment--faq-reply-templates)
- [17. Fact-Check Guardrails](#17-fact-check-guardrails)
- [18. 14-Day Rollout Schedule](#18-14-day-rollout-schedule)

---

## 1. Canonical Links & Deep-Link Vault

Replace any `[bracketed]` item (such as your X/IG handle) before posting.

| Label | URL |
| --- | --- |
| Live Demo (Primary) | `https://vortexia-ten.vercel.app` |
| GitHub Pages Mirror | `https://ghostofzenin08.github.io/Vortexia/` |
| GitHub Profile | `https://github.com/Ghostofzenin08` |
| GitHub Repo (README link) | `https://github.com/Ghostofzenin08/Vortexia` |
| GitHub Repo (git remote) | `https://github.com/Ghostofzenin08/3D-Galactic-Model` |
| Preview Image (1200×630) | `https://vortexia-ten.vercel.app/og-preview.png` |

> **Repo URL check:** `README.md` links `Ghostofzenin08/Vortexia`, while this local clone's `origin` remote is `Ghostofzenin08/3D-Galactic-Model`. Confirm which URL is public/canonical before publishing.

### Verified Deep Links (from `src/utils/urlState.ts`)

| Scene / Feature | Shareable Link |
| --- | --- |
| Default Grand Spiral (Optical) | `https://vortexia-ten.vercel.app/?p=vortexia-grand` |
| Grand Spiral (JWST Infrared) | `https://vortexia-ten.vercel.app/?p=vortexia-grand&ir=1` |
| Milky Way | `https://vortexia-ten.vercel.app/?p=milky-way` |
| Whirlpool M51 (+ NGC 5195) | `https://vortexia-ten.vercel.app/?p=whirlpool-m51` |
| Sombrero M104 (+ 280 globular clusters) | `https://vortexia-ten.vercel.app/?p=sombrero-m104` |
| Hoag's Ring | `https://vortexia-ten.vercel.app/?p=hoags-ring` |
| Quasar / AGN Jets | `https://vortexia-ten.vercel.app/?p=quasar-agn` |
| Always-visible Black Hole Core | `https://vortexia-ten.vercel.app/?p=vortexia-grand&ac=1` |
| Galaxy Merger Sandbox (N-Body) | `https://vortexia-ten.vercel.app/?mode=merger&p=vortexia-grand` |
| Binary Black Hole Merger + LIGO Chirp | `https://vortexia-ten.vercel.app/?mode=cosmos&ph=bh-merger` |
| Spaghettification (TDE) | `https://vortexia-ten.vercel.app/?mode=cosmos&ph=tde` |
| Morris–Thorne Wormhole | `https://vortexia-ten.vercel.app/?mode=cosmos&ph=wormhole` |
| Boötes Cosmic Void | `https://vortexia-ten.vercel.app/?mode=cosmos&ph=cosmic-void` |
| 5D M-Theory Parallel Branes | `https://vortexia-ten.vercel.app/?mode=cosmos&ph=multiverse` |

### Core Hashtag Sets

- **Short (X / Bluesky / Threads):** `#WebGL #ThreeJS #Astrophysics #CreativeCoding`
- **Medium (LinkedIn):** `#WebGL #ThreeJS #TypeScript #Astrophysics #GraphicsProgramming #GLSL #FrontendEngineering #Space`
- **Long (Instagram / TikTok):** `#astrophysics #space #blackhole #webgl #threejs #creativecoding #shaders #glsl #physics #cosmos #jwst #webdev #indiedev #science #programming`

---

## 2. Capture & Export Cheat Sheet

### In-App Shortcuts for Clean Visuals

| Shortcut | What to capture |
| --- | --- |
| `F` | Toggle `2.39:1` anamorphic cinema letterbox bars |
| `H` | Hide / show HUD for clean B-roll |
| `V` | Start / stop silent 60 FPS `.webm` canvas recording |
| `P` | Save clean PNG snapshot |
| `C` | Dive smoothly into the Schwarzschild Black Hole core |
| `I` | Morph Hubble Optical ↔ JWST Infrared dust & diffraction spikes |
| `N` | Show / hide 3D star & region landmark pins |
| `Space` | Pause / resume simulation for static framing |
| `L` | Open Astrophysics Lab (swap Cosmos scenarios & sliders) |
| `R` | Reset camera |

### Convert `.webm` → Social-Ready `.mp4` (H.264 / AAC)

**Landscape (16:9 — X, LinkedIn, YouTube, Reddit):**
```bash
ffmpeg -i vortexia.webm -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart vortexia-16x9.mp4
```

**Vertical center-crop (9:16 — Reels, TikTok, Shorts):**
```bash
ffmpeg -i vortexia.webm -vf "crop=ih*9/16:ih,scale=1080:1920" -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart vortexia-9x16.mp4
```

**Vertical fit with dark blurred fill (keeps wide galaxy arms visible):**
```bash
ffmpeg -i vortexia.webm -vf "split[bg][fg];[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5[b];[fg]scale=1080:-2[f];[b][f]overlay=(W-w)/2:(H-h)/2" -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart vortexia-9x16-fit.mp4
```

**Best Shot List (Record These 7 Clips Once, Reuse Everywhere):**
1. **Optical ↔ JWST Split Wipe** (6–8s) — strongest 3-second scroll-stopper.
2. **Core Dive (`C`) into Schwarzschild Black Hole** (8–10s) — photon ring & Doppler beam.
3. **Binary Black Hole Merger + LIGO Chirp** (12s, record with tab audio!) — ripples + `h(t)` oscilloscope.
4. **Spaghettification (TDE)** (10s) — star tearing into molten plasma stream.
5. **Morris–Thorne Wormhole Traversal** (8s) — flying from Universe A into Universe B.
6. **Galaxy Merger + Rogue Black Hole launch** (10s) — tidal tails ripping apart.
7. **5D Parallel Branes — `Collide Branes` (Ekpyrotic flash)** (10s) — dramatic finale.

---

## 3. X / Twitter

### A. Single Launch Tweet (Standard ≤ 280 chars — attach Optical↔JWST + Black Hole Dive clip)

```text
No pre-rendered video. No baked textures. All live in your browser.

I built Vortexia — WebGL2 astrophysics:
• 340K GPU stars + JWST IR wipe
• RK4 black hole dive
• Binary BH merger + live LIGO chirp
• TDE, wormhole & 5D branes

https://vortexia-ten.vercel.app
#WebGL #ThreeJS
```

### B. 7-Tweet Technical Thread (Every tweet ≤ 280 chars)

**Tweet 1/7 (Hook + Best 15s montage clip):**
```text
I built a real-time astrophysics & 5D cosmology simulator in the browser — zero video, zero baked sky textures.

WebGL2 + Three.js + custom GLSL + AgX HDR + Web Workers + Web Audio.

Here's what runs under the hood 🧵👇
https://vortexia-ten.vercel.app
```

**Tweet 2/7 (Observatory + Clip 1: Optical↔JWST Split wipe):**
```text
1/ Optical ↔ JWST Observatory

Up to 340K GPU stars inside split-slab volumetric Beer–Lambert dust lanes.

Toggle `I` or drag Split to shift from Hubble Optical extinction into JWST Infrared emission — with morphing 4↔6 diffraction spikes.
```

**Tweet 3/7 (Black Hole + Clip 2: Core Dive `C`):**
```text
2/ Schwarzschild Black Hole Dive

Press `C` to dive into an adaptive RK4 null-geodesic raymarcher (d²u/dφ² + u = 1.5u²).

Doppler-beamed plasma, pure black shadow, razor-thin photon ring, and CubeCamera starfield lensing.
```

**Tweet 4/7 (Binary BH + Clip 3: LIGO audio recording):**
```text
3/ Binary Black Hole Merger + LIGO Chirp

Dual-center geodesic raymarching driven by Peters–Mathews quadrupole orbital decay.

Sound on: Web Audio synthesizes the chirp & sub-bass strain live alongside an h(t) oscilloscope HUD.
```

**Tweet 5/7 (Merger Sandbox + Clip 6):**
```text
4/ Restricted N-Body Merger Sandbox

24K–48K tracer stars computed off-thread in a Velocity-Verlet Web Worker (transferable Float32Array buffers).

Hernquist + Miyamoto–Nagai + NFW potentials, optional dynamical friction & Rogue BH launcher.
```

**Tweet 6/7 (Cosmos Scenarios + Clip 4/5/7):**
```text
5/ Four more interactive Cosmos modes:

• Spaghettification (TDE) — Paczyński–Wiita star tearing
• Morris–Thorne Wormhole — fly into Universe B
• Boötes Cosmic Void — ~352 Mly supervoid + Λ scaling
• 5D M-Theory Branes — 3 universes + Ekpyrotic flash
```

**Tweet 7/7 (Honest Caveats + CTA):**
```text
6/ Honest notes (no black-box hype):
• Merger is restricted N-body (no star–star gravity)
• Central black hole radius is enlarged so you can inspect the photon ring
• AgX tone mapping + HalfFloat HDR bloom

Live: https://vortexia-ten.vercel.app
Code: https://github.com/Ghostofzenin08/Vortexia
```

### C. Short Quote-Tweet / Bump Reply

```text
Best path on desktop:
Press `I` for the JWST Infrared wipe, `C` to dive straight into the black hole shadow, then `L` for the Binary BH merger (sound on).
https://vortexia-ten.vercel.app
```

---

## 4. LinkedIn

### A. Main Launch Post (Engineering + Storytelling — attach 16:9 showcase video)

```text
Most browser "space demos" play a looping video behind a frosted card.

I wanted to see how far real-time GPU physics and relativistic shaders could go directly in a browser tab — no baked textures, no offline renders, no pre-rendered video.

So I built Vortexia.

What runs live on your GPU and Web Workers:
• Observatory Mode (Optical ↔ JWST Infrared): Up to 340K GPU stars with volumetric Beer–Lambert dust extinction, linear HDR AgX tone mapping, and a live draggable Split wipe.
• Schwarzschild Black Hole Core Dive: Adaptive RK4 null-geodesic raymarcher (d²u/dφ² + u = 1.5u²) with Doppler-beamed accretion plasma and a razor-thin photon ring.
• Binary Black Hole Merger + Live LIGO Chirp: Dual-center geodesic raymarching driven by Peters–Mathews orbital decay, live h(t) strain oscilloscope, and procedural Web Audio chirp synthesis.
• Restricted N-Body Galaxy Merger Sandbox: Off-thread Velocity-Verlet Web Worker (24K–48K tracer stars, transferable Float32Array buffers) over a shared 3-component galactic potential (Hernquist bulge + Miyamoto–Nagai disk + NFW dark matter halo), plus a Rogue Black Hole launcher.
• Cosmos Lab: Spaghettification (TDE), Morris–Thorne traversable wormhole, Boötes Cosmic Void, and a 5D M-Theory parallel branes scene with Ekpyrotic collision.

Stack: WebGL2 · TypeScript · React 19 · Three.js · Custom GLSL · Web Workers · Web Audio API.

What I kept honest in the engineering:
The merger sandbox is restricted N-body (no star–star self-gravity), dynamical friction breaks strict symplecticity when enabled, and the Observatory Schwarzschild radius is intentionally enlarged visually so the horizon and photon ring remain inspectable at galactic scale.

If you open it on a laptop or phone, it auto-scales star tiers and raymarch DPR to stay smooth — and includes WebGL context-loss recovery, URL state sharing, and one-key 60 FPS WebM export.

Live Demo: https://vortexia-ten.vercel.app
GitHub: https://github.com/Ghostofzenin08/Vortexia

I'd love feedback from fellow graphics engineers, physicists, and creative developers — what phenomenon would you add next?

#WebGL #ThreeJS #TypeScript #GLSL #Astrophysics #GraphicsProgramming #FrontendEngineering #Space
```

### B. Short Visual Follow-Up Post (1 week later — attach Binary BH + LIGO chirp clip)

```text
Turn your volume up for the last 5 seconds. 🔊

Every frame and every millisecond of that gravitational-wave chirp is synthesized live in the browser — no MP3, no pre-rendered video.

Dual-center geodesic raymarching + Peters–Mathews orbital decay + Web Audio oscillator synthesis + live h(t) oscilloscope HUD.

Try the Binary Black Hole Merger directly:
https://vortexia-ten.vercel.app/?mode=cosmos&ph=bh-merger

#WebGL #GLSL #WebAudio #Astrophysics #ThreeJS #Engineering
```

---

## 5. Instagram (Reels, Post & Carousel)

### A. Instagram Reel Script (30–35 seconds, 9:16 vertical)

| Time | Visual on screen | On-screen text (big, centered) | Voiceover / Audio |
| --- | --- | --- | --- |
| `0:00–0:03` | Fast **Optical ↔ JWST Split wipe** across the galaxy | `NO VIDEO. ALL MATH.` | "This isn't a video. It's running live in my browser right now." |
| `0:03–0:08` | Press `C`: camera dives into the Schwarzschild black hole shadow | `RK4 Black Hole Raymarcher` | "Every photon around this black hole is being raymarched in real time using general relativity." |
| `0:08–0:14` | Binary BH Merger + live `h(t)` oscilloscope (real tab audio!) | `Live LIGO Chirp (Web Audio)` | "And when two black holes merge — that chirp isn't an audio file. It's synthesized live from the orbital decay." |
| `0:14–0:20` | Quick 2s cuts: TDE spaghettification → Wormhole flight → Rogue BH tearing arms | `Spaghettification • Wormhole • N-Body` | "You can tear a star apart, fly through a wormhole, or drop a rogue black hole into a galaxy." |
| `0:20–0:27` | 5D Parallel Branes → **`Collide Branes`** flash | `5D M-Theory Branes` | "Even smash parallel universe branes together in a single GPU draw call." |
| `0:27–0:33` | Clean wide galaxy orbit (HUD hidden, letterbox on) | `VORTEXIA` / `Link in bio to try it` | "It's free, open in your browser, link in bio. Try it on desktop for 340K stars." |

### B. Reel / Feed Caption

```text
Not a video. Not AI-generated. Just WebGL2, custom GLSL, and real physics running live in your browser. 🌌

Meet Vortexia — an interactive 3D astrophysics observatory & playground:
• Up to 340K GPU stars + Hubble Optical ↔ JWST Infrared wipe
• Real-time Schwarzschild black hole core dive
• Binary black hole merger with a LIVE synthesized LIGO chirp
• Spaghettification (TDE), traversable wormhole & Boötes Cosmic Void
• N-Body galaxy merger sandbox + Rogue Black Hole launcher
• 5D M-Theory parallel branes collision

Try it free right now (link in bio): vortexia-ten.vercel.app
Comment "SPACE" or bookmark this to test on desktop later.

#astrophysics #blackhole #space #webgl #threejs #creativecoding #glsl #shaders #jwst #cosmos #physics #programming #webdev #indiedev #science
```

### C. 7-Slide Instagram Carousel

- **Slide 1 (Cover):** High-res PNG (`P`) of Grand Spiral — Headline: **`I Built a Universe in One Browser Tab`** / Sub: `Zero video. Zero baked textures. Live GPU astrophysics.`
- **Slide 2:** Side-by-side Optical vs. JWST Infrared — **`Optical ↔ JWST`** / `Volumetric Beer–Lambert dust lanes & morphing 4-point to 6-point diffraction spikes — up to 340K GPU stars.`
- **Slide 3:** Black Hole Core Dive close-up — **`Schwarzschild Core`** / `Adaptive RK4 null-geodesic raymarching (d²u/dφ² + u = 1.5u²) with Doppler-beamed plasma and photon ring.`
- **Slide 4:** Binary BH Merger with `h(t)` HUD visible — **`Hear Gravity`** / `Peters–Mathews orbital decay driving real-time Web Audio LIGO chirp synthesis and spacetime strain ripples.`
- **Slide 5:** Merger Sandbox tidal tails — **`Destroy a Galaxy`** / `Off-thread Velocity-Verlet Web Worker running 24K–48K tracer stars — plus a Rogue Black Hole launcher.`
- **Slide 6:** TDE / Wormhole / Cosmic Void / 5D Branes grid — **`4 More Worlds`** / `Tidal disruption, Morris–Thorne wormhole flight, ~352 Mly Boötes Void, and Ekpyrotic 5D brane collisions.`
- **Slide 7 (CTA):** Clean `og-preview.png` or `About` screenshot — **`Try Vortexia Live`** / `vortexia-ten.vercel.app • Built by @Ghostofzenin08 • Save & send to a space nerd.`

---

## 6. YouTube (Shorts & Long-Form Video)

### A. YouTube Short Script (45–50 seconds, 9:16)

**Title options (pick one):**
- `I Built a Black Hole & 340,000-Star Galaxy in a Browser Tab`
- `Real-Time LIGO Black Hole Merger (Zero Video, All Browser Math)`
- `This 3D Universe Runs Live in Chrome — Optical to JWST`

**Script:**
```text
[0:00–0:04 | Split Optical↔JWST wipe]
Everything you're about to see is running live inside a normal web browser — zero video, zero AI, zero pre-rendered frames.

[0:04–0:12 | Core Dive (`C`) into Schwarzschild black hole]
Hit C, and you dive into a real-time RK4 raymarched black hole. That bent light ring? The math is literally solving curved spacetime around a shadow every single frame.

[0:12–0:21 | Binary BH Merger WITH live tab audio]
Switch to Binary Black Holes and turn up your audio. [PAUSE 2s for chirp!] That LIGO chirp is synthesized live by Web Audio as the two horizons spiral inward.

[0:21–0:32 | Fast cuts: TDE → Wormhole → Rogue BH merger]
You can rip a star into plasma with tidal forces, fly straight through a traversable wormhole into an alien universe, or drop a rogue black hole into a galaxy running on an off-thread Web Worker.

[0:32–0:41 | 5D Parallel Branes → Collide Branes]
And yes — you can even collide three 5D universe branes together for an Ekpyrotic Big Bang.

[0:41–0:48 | Smooth loopable pullback to Optical spiral]
It's called Vortexia. Link's in the description and pinned comment — try it yourself and tell me which mode broke your brain first.
```

### B. Long-Form Showcase Video Script (5–7 minutes, 16:9)

- **Title options:**
  - `Building Vortexia: Real-Time Black Holes, 340K Stars & 5D Branes in WebGL2`
  - `I Coded an Entire Interactive Astrophysics Observatory in the Browser (Three.js + GLSL)`
  - `No Pre-Rendered Video: Inside My Browser-Based Black Hole & Galaxy Engine`

**Spoken Outline & B-Roll Cues:**
1. **`0:00–0:30` Cold Open (Hook)** — Show Optical↔JWST wipe → black hole dive → LIGO chirp cliffhanger. *"No pre-rendered video. No baked sky textures. Just WebGL2, TypeScript, custom GLSL, and physics running live in your browser."*
2. **`0:30–1:15` Why I Built Vortexia** — Introduce yourself briefly (`Oldest_dream08` / `@Ghostofzenin08`), aerospace engineering meets frontend graphics, migrating from early Python/Pygame prototypes in `legacy/` to a real-time WebGL2 engine.
3. **`1:15–2:15` Observatory Mode & Linear AgX HDR** — Demo `I` (Optical ↔ JWST), `Split` wipe, volumetric Beer–Lambert dust slabs, blackbody colors (`sRGB → Linear` → `HalfFloatType` → `AgX`), 4↔6 diffraction spikes, `NGC 5195` on Whirlpool M51, 280 globular clusters on Sombrero M104.
4. **`2:15–3:10` Schwarzschild Black Hole Core Dive** — Press `C`. Explain RK4 null-geodesic raymarching (`d²u/dφ² + u = 1.5u²`), Doppler beaming, photon ring, `CubeCamera` lensing, and be honest that $R_s$ is visually scaled up so you can actually inspect it.
5. **`3:10–4:05` Binary BH Merger & Live LIGO Chirp** — Demo `bh-merger`, let the chirp ring out unobstructed, explain Peters–Mathews quadrupole decay, `h_+`/`h_×` ripples, `h(t)` oscilloscope HUD, Web Audio synthesis.
6. **`4:05–4:55` Restricted N-Body Merger Sandbox** — Launch Rogue Black Hole, show live `v(r)` rotation curve decomposition (Hernquist + Miyamoto–Nagai + NFW), explain off-thread Velocity-Verlet Web Worker with transferable `Float32Array` buffers and the honest caveat (no star–star self-gravity).
7. **`4:55–5:55` Cosmos Lab Lightning Tour** — Spaghettification (TDE) → Morris–Thorne Wormhole traversal → Boötes Cosmic Void (~352 Mly + `Λ` slider) → 5D M-Theory Branes (`Between Branes`, `Timeline Fracture`, `Collide Branes`, `Phase Split`).
8. **`5:55–6:30` Performance, Export & CTA** — Show Cinema Mode (`F`), `V` export, URL deep-link sharing, FPS-adaptive auto-tiering, point viewers to `vortexia-ten.vercel.app` and GitHub.

**YouTube Description:**
```text
Try Vortexia live in your browser: https://vortexia-ten.vercel.app
Source & docs: https://github.com/Ghostofzenin08/Vortexia
GitHub Pages mirror: https://ghostofzenin08.github.io/Vortexia/

Vortexia is a real-time WebGL2 astrophysics observatory, relativistic geodesic raymarcher, and 5D cosmology playground — zero pre-rendered video, zero external sky textures.

Jump straight to any scene:
• Observatory (JWST Infrared): https://vortexia-ten.vercel.app/?p=vortexia-grand&ir=1
• Whirlpool M51: https://vortexia-ten.vercel.app/?p=whirlpool-m51
• Galaxy Merger Sandbox: https://vortexia-ten.vercel.app/?mode=merger&p=vortexia-grand
• Binary Black Hole Merger + LIGO Chirp: https://vortexia-ten.vercel.app/?mode=cosmos&ph=bh-merger
• Spaghettification (TDE): https://vortexia-ten.vercel.app/?mode=cosmos&ph=tde
• Morris–Thorne Wormhole: https://vortexia-ten.vercel.app/?mode=cosmos&ph=wormhole
• Boötes Cosmic Void: https://vortexia-ten.vercel.app/?mode=cosmos&ph=cosmic-void
• 5D M-Theory Branes: https://vortexia-ten.vercel.app/?mode=cosmos&ph=multiverse

Chapters:
0:00 Live in the browser
0:30 From Pygame to WebGL2
1:15 Observatory (Optical ↔ JWST) & AgX HDR
2:15 Schwarzschild Black Hole Core Dive
3:10 Binary BH Merger & Live LIGO Chirp
4:05 Restricted N-Body Merger Sandbox
4:55 TDE, Wormhole, Cosmic Void & 5D Branes
5:55 Performance, Export & Try It Live

Stack: WebGL2, TypeScript, React 19, Three.js, custom GLSL, AgX HDR, Web Workers, Web Audio API.
Honest physics notes: restricted N-body (no star–star self-gravity), dynamical friction breaks strict symplecticity when enabled, and the Observatory Schwarzschild radius is visually enlarged for inspection.

#WebGL #ThreeJS #Astrophysics #BlackHole #GLSL #CreativeCoding #Science
```

**Pinned Comment:**
```text
Link to explore it yourself: https://vortexia-ten.vercel.app
Best shortcuts once it loads:
`I` = Optical ↔ JWST wipe
`C` = Dive into the black hole core
`L` = Open Astrophysics Lab (Binary BH, TDE, Wormhole, Void, 5D Branes)
`F` = 2.39:1 Cinema Mode
Which scene hit the hardest for you?
```

**YouTube Tags (paste into Studio):**
`webgl, threejs, glsl, shaders, astrophysics, black hole simulation, gravitational waves, ligo chirp, jwst, spiral galaxy, n-body simulation, wormhole, spaghettification, 5d branes, creative coding, typescript, react, browser 3d`

---

## 7. TikTok

### Script A — "POV: You open a random link" (25–30s, 9:16)

| Time | Visual | On-screen caption | VO / Sound |
| --- | --- | --- | --- |
| `0:00–0:03` | Optical ↔ JWST split wipe snapping left-right | `POV: this isn't a video` | Trending subtle ambient OR clean VO: *"Everyone thinks this is a Blender render."* |
| `0:03–0:09` | Black hole dive (`C`) | `Nope. Live browser math.` | *"It's running live in Chrome with curved-spacetime raymarching."* |
| `0:09–0:17` | Binary BH merger (real audio!) | `turn sound on for the chirp` | Let the live LIGO chirp play cleanly! |
| `0:17–0:24` | TDE → Wormhole → 5D Brane collision | `5D branes + wormhole + TDE` | *"Tear a star apart, fly through a wormhole, or collide 5D universes."* |
| `0:24–0:28` | Clean wide shot | `vortexia-ten.vercel.app` | *"Free in your browser. Save this for your desktop."* |

### Script B — "No AI Video. Pure Shaders." (20–25s, 9:16)

- On-screen hook (0–3s): **`Zero AI video. Zero baked textures.`**
- Visual sequence: `340K stars` → `JWST IR` → `Black Hole shadow` → `Rogue BH wrecking a galaxy` → `Ekpyrotic 5D flash`
- Closing text: **`Vortexia — Link in bio • Built with WebGL2 + GLSL`**

**TikTok Caption:**
```text
Not AI. Not Blender. Not a video loop. Every star, black hole shadow, and gravitational-wave chirp is computed live in your browser. Try it on desktop for the full 340K-star mode: vortexia-ten.vercel.app (link in bio) #space #blackhole #astrophysics #coding #webgl #threejs #physics #cosmos #science
```

---

## 8. Reddit (Subreddit-Tailored Posts)

Reddit rewards humility, technical honesty, and zero marketing fluff. Post links natively with a short screen recording or gallery, and add a detailed author comment immediately.

### A. `r/threejs` & `r/webgl`

**Title:** `ELI5: I made a live 3D universe in a browser tab — no videos, just math drawing 340,000 stars, bending light around black holes, and making the sound of two black holes crashing`

**Body:**
```text
I've been pushing how far a zero-external-texture Three.js/WebGL2 app can go for interactive astrophysics, and just wrapped up Vortexia v2.

Live demo: https://vortexia-ten.vercel.app
Source: https://github.com/Ghostofzenin08/Vortexia

A few technical details that might be interesting here:
- **Linear HDR + AgX:** Blackbody star colors convert via IEC 61966-2-1 sRGB → Linear into a `HalfFloatType` buffer before a horizontal-biased `UnrealBloomPass` and `OutputPass` with `THREE.AgXToneMapping` + dithering.
- **Volumetric Dust + Optical ↔ JWST:** Split-slab IGN-dithered Beer–Lambert dust sampling (10–16 steps) with analytical ray–midplane star extinction, live draggable Split wipe, and morphing 4↔6 diffraction spikes.
- **Black Hole Core:** Adaptive RK4 null-geodesic raymarcher (`d²u/dφ² + u = 1.5u²`) with Doppler-beamed plasma and `CubeCamera` starfield lensing.
- **Off-thread N-Body Merger:** Restricted N-body Velocity-Verlet Web Worker (24K–48K tracers) over transferable `Float32Array` buffers with Hernquist + Miyamoto–Nagai + NFW potentials.
- **Cosmos Lab:** Binary BH merger (dual-center raymarching + Peters–Mathews decay + live Web Audio chirp), TDE spaghettification, Morris–Thorne wormhole, Boötes Cosmic Void, and a 5D M-Theory branes scene (~65K stars desktop / ~42K mobile in one `Points` draw call).
- **Perf budget:** Raymarch DPR capped at `<= 1.15` (auto-steps to `0.85` under 50 FPS), FPS-adaptive star tiering (`30K–340K`), and `webglcontextlost` recovery.

Honest caveats: restricted N-body (no star–star self-gravity), dynamical friction breaks strict symplecticity when toggled on, and the Observatory Schwarzschild radius is scaled up visually so the photon ring is inspectable from galactic distance.

Happy to share shader/worker details or answer questions!
```

### B. `r/space` / `r/astrophysics` / `r/Astronomy`

**Title:** `ELI5: I built a website where you can see through space dust with infrared vision, dive into a black hole, hear two black holes crash, and throw a rogue black hole at a galaxy`

**Body:**
```text
I'm an aerospace engineer & developer and built **Vortexia** as a real-time browser sandbox for visualizing astrophysical phenomena — with zero pre-rendered video.

Link: https://vortexia-ten.vercel.app

Modes you can try directly:
- **Observatory (Optical ↔ JWST IR):** Toggle `I` or drag the Split wipe to compare optical dust extinction vs. infrared emission on presets like Milky Way, Whirlpool M51 (+ NGC 5195), Sombrero M104 (+ 280 globular clusters), Hoag's Ring, and Quasar/AGN.
- **Schwarzschild Core Dive (`C`):** Adaptive RK4 null-geodesic raymarching around a black hole shadow and photon ring.
- **Binary Black Hole Merger:** Dual-center geodesic raymarching driven by Peters–Mathews orbital decay with live `h(t)` oscilloscope and synthesized Web Audio chirp.
- **Spaghettification (TDE), Traversable Wormhole, Boötes Cosmic Void (~352 Mly), and 5D Parallel Branes** inside the Astrophysics Lab (`L`).
- **Galaxy Merger Sandbox:** Hernquist bulge + Miyamoto–Nagai disk + NFW halo with live `v(r)` rotation curve plot and optional Chandrasekhar dynamical friction.

**Transparency on simplifications (so nothing misleads anyone):**
- The galaxy merger is a *restricted* N-body simulation (tracer stars feel galaxy/core/rogue potentials, no star–star self-gravity).
- Dynamical friction dissipates energy, so the integrator is only strictly symplectic when friction is 0 and no rogue black hole is active.
- The Observatory black hole's Schwarzschild radius is intentionally enlarged ~10⁸–10⁹× so you can actually see the shadow, photon ring, and disk at galactic scale.

Would genuinely appreciate critique from anyone studying galactic dynamics or GR — especially on what approximations to refine next.
```

### C. `r/InternetIsBeautiful` / `r/webdev`

**Title:** `ELI5: A free website that turns your browser into a toy universe — zoom through a 340,000-star galaxy, dive into a black hole, fly through a wormhole, and crash whole galaxies together`

**Body:**
```text
Built a real-time WebGL2 space simulator where you can drag between Hubble Optical and JWST Infrared on up to 340K GPU stars, dive into a raymarched black hole (`C`), hear a live synthesized LIGO chirp as two black holes merge, tear a star apart via tidal disruption, fly through a wormhole, or drop a rogue black hole into a colliding galaxy.

No login, no install, no pre-rendered video — just open it in your browser: https://vortexia-ten.vercel.app

(Desktop recommended for highest star count; mobile automatically scales down to stay smooth. Press `F` for cinema letterbox mode and `H` to hide the UI.)
```

---

## 9. Hacker News (Show HN)

**Title:** `Show HN: Vortexia – Real-time WebGL2 galaxies, RK4 black hole raymarching, and 5D branes`

**URL:** `https://vortexia-ten.vercel.app`

**First Comment (post immediately after submitting):**
```text
Hi HN — I built Vortexia, an interactive WebGL2 astrophysics & cosmology sandbox that runs entirely on the GPU and Web Workers with zero pre-rendered video and zero external sky textures.

Repo: https://github.com/Ghostofzenin08/Vortexia

What's actually inside:
- Observatory (Optical ↔ JWST IR): Up to 340K GPU stars inside IGN-dithered Beer–Lambert volumetric dust slabs, IEC 61966-2-1 sRGB→Linear blackbody temperatures into HalfFloatType HDR, AgX tone mapping, and a draggable Optical/JWST Split wipe.
- Schwarzschild Core Dive (`C`): Adaptive RK4 null-geodesic raymarcher (d²u/dφ² + u = 1.5u²) with Doppler-beamed plasma, photon ring, and CubeCamera starfield lensing.
- Binary BH Merger: Dual-center geodesic raymarching driven by Peters–Mathews quadrupole decay, outward strain ripples, live h(t) oscilloscope, and procedural Web Audio chirp + sub-bass synthesis.
- Restricted N-Body Merger Sandbox: Off-thread Velocity-Verlet Web Worker (24K–48K tracer stars, transferable Float32Array buffers) over shared Hernquist + Miyamoto–Nagai + NFW potentials, plus optional Chandrasekhar dynamical friction and a Rogue Black Hole launcher.
- Cosmos Lab (`L`): TDE spaghettification, Morris–Thorne wormhole traversal, Boötes Cosmic Void (~352 Mly), and a 5D M-Theory parallel branes scene (~65K stars desktop / ~42K mobile in a single Points draw call).

Known honest limitations & tradeoffs:
1. Merger sandbox is restricted N-body (Toomre & Toomre style) — no star–star self-gravity.
2. Core-core attraction uses softened point masses (ε = 1.4 kpc) with 0.35 * M_halo while tracer stars feel the full NFW halo.
3. Strictly symplectic only when dynamical friction = 0 and no rogue Plummer perturber is active.
4. Observatory Schwarzschild radius is intentionally enlarged visually (~10⁸–10⁹×) so it can be inspected at galactic distance.
5. Raymarch DPR is capped at <= 1.15 (stepping down to 0.85 below 50 FPS) to keep laptops responsive.

Originally started as Python/Pygame scripts (still archived in `legacy/`). Curious to hear feedback on the rendering pipeline, shader bottlenecks, or which physics model I should sharpen next.
```

---

## 10. Bluesky & Threads

### Bluesky (strictly ≤ 300 chars per post)

**Post 1/3:**
```text
I built Vortexia — real-time WebGL2 astrophysics & 5D cosmology in your browser. Zero pre-rendered video, zero baked sky textures.

Up to 340K GPU stars, Optical ↔ JWST wipe, RK4 black hole dive & live LIGO chirp.

Try it: https://vortexia-ten.vercel.app
#WebGL #ThreeJS #Astrophysics
```

**Post 2/3:**
```text
Inside the Astrophysics Lab (`L`):
• Binary BH merger + real-time Web Audio LIGO chirp
• Spaghettification (TDE)
• Morris–Thorne wormhole flight
• Boötes Cosmic Void (~352 Mly)
• 5D M-Theory parallel branes collision
• Off-thread N-body galaxy merger sandbox
```

**Post 3/3:**
```text
Built with Three.js, TypeScript, custom GLSL, linear AgX HDR, Web Workers & Web Audio.

Honest physics notes + full source:
https://github.com/Ghostofzenin08/Vortexia

Press `I` for JWST mode, `C` for the black hole dive, `F` for cinema bars.
```

### Threads

```text
Not a video. Not AI-generated. Just WebGL2, custom shaders, and math running live in your browser. 🌌

I built Vortexia — an interactive 3D astrophysics observatory where you can:
• Slide between Hubble Optical & JWST Infrared across 340K GPU stars
• Dive straight into a raymarched Schwarzschild black hole (`C`)
• Hear a live synthesized LIGO chirp as two black holes merge
• Tear a star apart, fly through a wormhole, or collide 5D parallel branes

Open it on desktop when you have 2 minutes: https://vortexia-ten.vercel.app
```

---

## 11. Facebook

### Main Feed / Personal Profile

```text
Finally shipped v2 of my browser-based universe simulator: Vortexia. 🌌

No pre-rendered video, no download needed — it runs live right inside Chrome/Safari/Edge using your GPU.

You can switch a spiral galaxy from Hubble Optical to JWST Infrared in real time, dive straight into a raymarched black hole, listen to a live gravitational-wave chirp as two black holes merge, tear a star apart via spaghettification, fly through a wormhole into another universe, drop a rogue black hole into a galaxy collision, or smash three 5D universe branes together.

Try it here (works on mobile too, best on a laptop/desktop):
https://vortexia-ten.vercel.app

Shortcuts if you open it on desktop: `I` for Infrared, `C` to dive into the black hole, `L` for all the extra cosmic modes, `F` for cinema bars. Let me know which mode is your favorite!
```

---

## 12. Discord & Developer Communities

*(For Three.js, WebGL, Creative Coding, Indie Dev, and Space showcase channels)*

```markdown
**Vortexia v2 — Real-Time WebGL2 Astrophysics, Geodesic Raymarching & 5D Branes**

Built a zero-video, zero-external-texture 3D space observatory & cosmology playground in the browser.

🔗 **Live Demo:** https://vortexia-ten.vercel.app
📦 **GitHub:** https://github.com/Ghostofzenin08/Vortexia

**Highlights:**
- **Observatory (`I`):** Up to 340K GPU stars, IGN-dithered Beer–Lambert volumetric dust, Optical ↔ JWST IR Split wipe, Linear AgX HDR bloom.
- **Black Hole Dive (`C`):** Adaptive RK4 null-geodesic raymarcher (`d²u/dφ² + u = 1.5u²`), Doppler-beamed plasma, photon ring.
- **Merger Sandbox:** Off-thread Velocity-Verlet Web Worker (24K–48K tracers) + Rogue BH launcher.
- **Cosmos Lab (`L`):** Binary BH Merger + live Web Audio LIGO chirp, TDE spaghettification, Morris–Thorne wormhole, Boötes Void, 5D M-Theory parallel branes.

Would love FPS reports across different GPUs/phones and any shader critique!
```

---

## 13. Dev.to / Hashnode / Medium

**Title:** `How I Built a Real-Time 340K-Star Galaxy, Raymarched Black Hole, and Live LIGO Chirp in WebGL2`

**Subtitle:** `Zero pre-rendered video, zero external sky textures — engineering Vortexia with Three.js, custom GLSL, AgX HDR, Web Workers, and Web Audio.`

**Tags:** `webgl`, `threejs`, `typescript`, `astrophysics`, `glsl`

**Section-by-Section Outline (ready to expand):**
1. **Hook & Live Embed Link** — Lead with GIF/video of Optical↔JWST wipe + Black Hole Dive + link to `https://vortexia-ten.vercel.app`.
2. **From Pygame Prototype to WebGL2 Engine** — Briefly reference `legacy/` and why moving physics off the main thread mattered.
3. **One Shared 3-Component Galactic Potential (`src/physics/potentials.ts`)** — Walk through Hernquist + Miyamoto–Nagai + NFW, units (`1 world = 0.5 kpc`), and why sharing the exact math across Observatory speeds, `v(r)` plots, and N-body accelerations prevents visual drift.
4. **Making Stars Look Photographic with Linear AgX HDR** — IEC 61966-2-1 `sRGB → Linear` blackbody colors, `HalfFloatType` render target, `UnrealBloomPass` threshold discipline (`0.86–1.04`), `THREE.AgXToneMapping`, and volumetric Beer–Lambert dust slabs.
5. **RK4 Null-Geodesic Raymarching & Dual-Center Mergers** — Explaining `d²u/dφ² + u = 1.5u²` in GLSL, DPR capping (`<= 1.15`), and Peters–Mathews decay driving procedural Web Audio chirp synthesis.
6. **Keeping 60 FPS with Web Workers & Adaptive Budgets** — Transferable `Float32Array` buffers for Velocity-Verlet tracers, single-draw-call 5D branes (`~65K` desktop / `~42K` mobile), FPS-adaptive star tiering, and `webglcontextlost` recovery.
7. **Honest Scientific Caveats** — Restricted N-body, dynamical friction energy dissipation, visually enlarged $R_s$.
8. **Try It & Contribute Ideas** — Deep links to every mode + GitHub link.

---

## 14. Product Hunt

- **Name:** `Vortexia`
- **Tagline (57 / 60 chars):** `Real-time 3D galaxies, black holes & 5D branes in browser`
- **Description (247 / 260 chars):** `Interactive WebGL2 astrophysics observatory with zero pre-rendered video. Explore 340K GPU stars, Optical↔JWST dust wipe, RK4 black hole dive, live Web Audio LIGO chirp, N-body galaxy mergers, wormholes, TDE spaghettification & 5D parallel branes.`
- **Maker's First Comment:**

```text
Hey Product Hunt! 👋

I'm Harshal (Oldest_dream08 / @Ghostofzenin08), an aerospace engineer & developer, and I built Vortexia because I wanted a browser space experience that wasn't just a looping MP4 behind a landing page.

Everything in Vortexia runs live on your GPU and Web Workers — zero pre-rendered video and zero baked sky textures:
• Observatory (`I` or Split wipe): Up to 340K GPU stars with Hubble Optical ↔ JWST Infrared volumetric dust
• Black Hole Core Dive (`C`): Adaptive RK4 null-geodesic raymarching
• Binary BH Merger: Dual-center raymarching + live synthesized LIGO chirp & h(t) oscilloscope
• Galaxy Merger Sandbox: Off-thread Velocity-Verlet Web Worker + Rogue Black Hole launcher
• Cosmos Lab (`L`): TDE spaghettification, Morris–Thorne wormhole, Boötes Cosmic Void & 5D M-Theory parallel branes

Honest note: the merger sandbox uses restricted N-body dynamics (no star–star self-gravity) and the Observatory black hole horizon is scaled up visually so you can inspect the photon ring.

Try it free (no sign-up): https://vortexia-ten.vercel.app
I'll be in the comments all day — tell me your device/FPS and what cosmic phenomenon you want to see next!
```

- **Gallery Shot Order:**
  1. `og-preview.png` (Hero Grand Spiral)
  2. Optical vs. JWST Split wipe frame
  3. Schwarzschild Black Hole Core Dive close-up
  4. Binary Black Hole Merger with `h(t)` HUD
  5. 5D M-Theory Parallel Branes / Collide Branes flash

---

## 15. Elevator Pitches, DMs & Emails

**1-Line Pitch (Bio / Readme / Intro):**
> Vortexia is a real-time WebGL2 astrophysics observatory with 340K GPU stars, an RK4 raymarched black hole, a live Web Audio LIGO chirp, N-body mergers, and 5D branes — zero pre-rendered video.

**2-Sentence Pitch (Portfolio / Resume / Grant / Hackathon):**
> Built Vortexia, a real-time WebGL2/Three.js astrophysics simulator combining linear HDR AgX volumetric dust rendering, RK4 Schwarzschild and dual-center binary black hole geodesic raymarching, an off-thread Velocity-Verlet N-body Web Worker, and procedural Web Audio gravitational-wave synthesis. Designed with honest scientific modeling (Hernquist + Miyamoto–Nagai + NFW potentials), FPS-adaptive budgets (`30K–340K` stars), deep-link URL state sharing, and zero production dependency vulnerabilities.

**Short DM / Email (to mentors, recruiters, creators, science communicators):**
```text
Subject: Built a real-time WebGL2 black hole & galaxy observatory (live link)

Hi [Name],

Thought you might enjoy this — I just launched Vortexia, a real-time astrophysics & relativistic raymarching simulator that runs directly in the browser (no video loops, no baked textures).

Live link: https://vortexia-ten.vercel.app

Quick highlights if you open it on desktop: press `I` for the Optical ↔ JWST Infrared wipe, `C` to dive straight into the raymarched black hole core, and `L` to check out the Binary BH merger with a live synthesized LIGO chirp (turn sound on), TDE spaghettification, wormhole, and 5D branes.

Would love your quick thoughts if you get 2 minutes to explore it!

Best,
Harshal (@Ghostofzenin08)
```

---

## 16. Comment & FAQ Reply Templates

**"Is this AI-generated / a looping video?"**
```text
Nope! Zero pre-rendered video and zero AI frames — even the deep-space Milky Way sky has zero external textures. Every star, volumetric dust slab, raymarched black hole photon ring, and LIGO chirp sound is generated live on your GPU, Web Workers, and Web Audio API. You can orbit, zoom, and break things right now at vortexia-ten.vercel.app.
```

**"What tech stack did you use?"**
```text
WebGL2, Three.js (0.172), TypeScript, React 19, custom GLSL shaders, Linear HDR + AgX tone mapping, Web Workers (Velocity-Verlet with transferable Float32Array buffers), procedural Web Audio API, and Vite.
```

**"Is the physics actually real?"**
```text
Grounded in real models, with honest approximations documented in the README:
• Shared 3-component galactic potential (Hernquist bulge + Miyamoto–Nagai disk + NFW halo)
• Adaptive RK4 null-geodesic raymarching (d²u/dφ² + u = 1.5u²)
• Peters–Mathews quadrupole decay for the binary black hole merger chirp
Simplifications: Merger sandbox is restricted N-body (no star–star self-gravity), dynamical friction dissipates energy, and the Observatory black hole radius is visually enlarged so you can actually inspect the photon ring.
```

**"It lags on my device / phone."**
```text
It automatically detects GPU/mobile budgets and adapts star tiers (30K–340K) and raymarch DPR (stepping down to 0.85 under 50 FPS). If you want even smoother performance, lower the star tier in the Astrophysics Lab (`L`) or turn off bloom (`G`). Also curious what device/browser you're on so I can tune it!
```

**"Link?"**
```text
Here you go — no sign-up, runs straight in the browser: https://vortexia-ten.vercel.app
(If you want the Binary BH merger with audio immediately: https://vortexia-ten.vercel.app/?mode=cosmos&ph=bh-merger)
```

---

## 17. Fact-Check Guardrails

Double-check any claim before posting publicly — keep these numbers exact (sourced from `README.md`):

- **Star counts:** Tier selector is `30K` / `60K` / `90K` / `190K` / `340K` *galactic stars* (total HUD `pts` adds `~2.6%` nebulae + `3,464` deep-field stars & galaxies; dust is volumetric).
- **Merger sandbox:** `24K–48K` tracer stars, **restricted** N-body (no star–star self-gravity).
- **5D Branes:** `~65K` stars desktop / `~42K` mobile in a single GPU `Points` draw call.
- **Core-core mass:** Softened point masses (`ε = 1.4 kpc`) using `M_bulge + M_disk + 0.35 * M_halo + M_SMBH`.
- **Symplecticity:** Strictly symplectic only with dynamical friction = `0` and no rogue black hole active.
- **Visual scale:** Observatory Schwarzschild radius (`~0.31–0.93 kpc`) is enlarged `~10⁸–10⁹×` for visual inspection.
- **Boötes Void:** `~352 Mly` supervoid.
- **Dependency audit:** `npm audit --omit=dev` has `0` production vulnerabilities.
- **Recording:** Key `V` records silent video only (`canvas.captureStream`).

---

## 18. 14-Day Rollout Schedule

Reuse the 7 clips from [Section 2](#2-capture--export-cheat-sheet) across two weeks instead of burning everything on Day 1:

| Day | Focus Clip | Platforms |
| --- | --- | --- |
| Day 1 | **Launch Montage + Optical↔JWST** | X thread, LinkedIn main post, Bluesky, Threads, Discord |
| Day 2 | **Optical↔JWST Reel/Short** | Instagram Reel, TikTok (Script A), YouTube Short |
| Day 3 | **Technical Deep Dive** | Reddit (`r/threejs`, `r/webgl`), Hacker News (`Show HN`) |
| Day 4 | **Black Hole Core Dive (`C`)** | X single clip, Instagram Carousel (7 slides) |
| Day 5 | **Binary BH Merger + LIGO Chirp (AUDIO!)** | LinkedIn follow-up, TikTok (Script B), Instagram Reel #2 |
| Day 7 | **Space Community Post** | Reddit (`r/space` or `r/astrophysics`), Facebook |
| Day 9 | **Long-Form Video + Article** | YouTube 5–7 min showcase, Dev.to / Hashnode / Medium |
| Day 11 | **TDE + Wormhole + Rogue BH** | Short vertical clip → Reels, Shorts, TikTok |
| Day 14 | **Product Hunt Launch + 5D Branes Finale** | Product Hunt, X quote-tweet bump, `r/InternetIsBeautiful` |
