# Legacy Python Prototypes

These are the original handcoded Pygame 3D galactic simulation scripts that inspired **Vortexia**:

- `main.py` — First prototype: 6,000 stars, 4 spiral arms, blackbody Kelvin-to-RGB (`temperature_to_color`), differential orbital speeds, additive core glow, and interactive yaw/pitch/zoom camera.
- `spiral_3d.py` — Second prototype: 5,500 stars, logarithmic 14° spiral pitch (`ARM_PITCH_DEG = 14`), exponential disk radial sampling, stellar bulge + disk + spiral arm + OB cluster glow layers, trailing dark dust lanes, anti-aliased rendering, and keyboard toggles (`SPACE`, `R`, `G`, `D`).

Vortexia upgrades these exact algorithms to run at 200,000+ particles on the GPU using custom GLSL shaders, Lin–Shu spiral density-wave stabilization, a relativistic supermassive black hole core, and HDR post-processing bloom.

## Running the Legacy Scripts

```bash
pip install pygame
python legacy/spiral_3d.py
```
