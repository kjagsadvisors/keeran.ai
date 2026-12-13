"""S-Log3 -> Rec.709 LUT white-balanced off a known-white object (a white t-shirt).

gains are applied in Rec.709 scene linear so the reference reads `keep` (a hint of warmth,
not dead neutral). No creative look on skin: gentle contrast, saturation 1.04, slight fade.

  python3 wb_lut.py <R/G of shirt> <B/G of shirt> <ev> <out.cube> [keepR keepB]
"""
import sys, numpy as np
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import color as C

rg, bg, ev, out = float(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
keep_r = float(sys.argv[5]) if len(sys.argv) > 5 else 1.04
keep_b = float(sys.argv[6]) if len(sys.argv) > 6 else 0.95
gains = np.array([keep_r / rg, 1.0, keep_b / bg])


def look(rgb):
    rgb = C._curve(rgb, 0.22)
    rgb = C.saturate(rgb, 1.04)
    return 0.02 + rgb * (1 - 0.02 - 0.01)


def transform(v):
    with np.errstate(all="ignore"):
        lin = C.slog3_to_linear(v) * 2.0 ** ev
        lin = lin @ C.SG3C_TO_709.T
        lin = lin * gains
        y = np.maximum(lin @ C.LUMA, 1e-6)[..., None]
        m = np.min(lin, axis=-1, keepdims=True)
        k = np.where(m < 0, y / np.maximum(y - m, 1e-6), 1.0)
        lin = y + (lin - y) * k
        rgb = np.power(C.filmic(lin * 0.62), 1 / 2.2)
        return np.clip(look(rgb), 0, 1)


g = np.linspace(0, 1, C.SIZE)
b, gg, r = np.meshgrid(g, g, g, indexing="ij")
o = transform(np.stack([r, gg, b], -1).reshape(-1, 3))
with open(out, "w") as f:
    f.write(f'TITLE "slog3 wb"\nLUT_3D_SIZE {C.SIZE}\n')
    np.savetxt(f, o, fmt="%.6f")
print(out, "gains", np.round(gains, 3))
