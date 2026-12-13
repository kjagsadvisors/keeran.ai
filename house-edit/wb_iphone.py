"""iPhone (Rec.709/sRGB, already tone-mapped) white balance LUT off a known-white object.

Gains in linear light so the shirt reads (keepR, keepB) relative to G. No tone curve: the
iPhone already did that. Optional EV in linear.

  python3 wb_iphone.py <R/G shirt> <B/G shirt> <out.cube> [keepR keepB ev]
"""
import sys, numpy as np
rg, bg, out = float(sys.argv[1]), float(sys.argv[2]), sys.argv[3]
kr = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
kb = float(sys.argv[5]) if len(sys.argv) > 5 else 1.0
ev = float(sys.argv[6]) if len(sys.argv) > 6 else 0.0
gains = np.array([kr / rg, 1.0, kb / bg]) * 2.0 ** ev
gains = gains / max(1.0, gains.max()) if ev == 0 else gains  # never clip whites by gain alone
N = 33
g = np.linspace(0, 1, N)
b, gg, r = np.meshgrid(g, g, g, indexing="ij")
v = np.stack([r, gg, b], -1).reshape(-1, 3)
lin = np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4) * gains
lin = np.clip(lin, 0, 1)
o = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
with open(out, "w") as f:
    f.write(f'TITLE "iphone wb"\nLUT_3D_SIZE {N}\n')
    np.savetxt(f, o, fmt="%.6f")
print(out, "gains", np.round(gains, 3))
