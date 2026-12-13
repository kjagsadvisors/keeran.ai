#!/usr/bin/env python3
"""S-Log3 / S-Gamut3.Cine -> display LUTs, with creative looks baked in.

The A7 IV footage is S-Log3 (S-Gamut3.Cine). Every frame goes through one 3D LUT
built here from Sony's published formulas, so nothing has to be downloaded:

    code value -> scene linear -> exposure (EV) -> Rec.709 primaries -> look -> filmic tone map -> gamma

A LUT is cached per (look, ev, temp) so each shot can carry its own exposure trim.

    python3 tools/color.py build --look sunkissed --ev 0.33     # prints the .cube path
    python3 tools/color.py test                                 # renders luts/test/*.jpg
"""
import argparse, hashlib, os, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.abspath(__file__))
LUT_DIR = os.path.join(ROOT, "luts")
SIZE = 65

# ffmpeg input chain: Sony XAVC is BT.709-matrix, limited range, untagged. Without this
# ffmpeg assumes BT.601 and the colours shift. Always put this in front of lut3d.
TO_RGB = "scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=gbrp16le"


# ---- S-Log3 decode (Sony "Technical Summary for S-Gamut3.Cine/S-Log3") ----
def slog3_to_linear(v):
    """v = ffmpeg full-range RGB 0-1 (legal range already expanded). Returns scene linear, 0.18 = mid grey."""
    cv = (64.0 + v * 876.0) / 1023.0          # back to 10-bit code value / 1023
    lin = np.where(cv >= 171.2102946929 / 1023.0,
                   np.power(10.0, (cv * 1023.0 - 420.0) / 261.5) * (0.18 + 0.01) - 0.01,
                   (cv * 1023.0 - 95.0) * 0.01125 / (171.2102946929 - 95.0))
    return lin


def _rgb_to_xyz(prim, white=(0.3127, 0.3290)):
    xyz = lambda x, y: np.array([x / y, 1.0, (1 - x - y) / y])
    P = np.stack([xyz(*p) for p in prim], axis=1)
    S = np.linalg.solve(P, xyz(*white))
    return P * S


SGAMUT3_CINE = [(0.766, 0.275), (0.225, 0.800), (0.089, -0.087)]
REC709 = [(0.64, 0.33), (0.30, 0.60), (0.15, 0.06)]
SG3C_TO_709 = np.linalg.solve(_rgb_to_xyz(REC709), _rgb_to_xyz(SGAMUT3_CINE))

LUMA = np.array([0.2126, 0.7152, 0.0722])


def filmic(x):
    """Narkowicz ACES fit: soft toe, long highlight shoulder. Per channel, so hot highlights desaturate like film."""
    x = np.maximum(x, 0.0)
    return np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def saturate(rgb, amount, luma=None):
    y = (rgb @ LUMA)[..., None] if luma is None else luma
    return y + (rgb - y) * amount


def temp_tint(lin, temp=0.0, tint=0.0):
    """Rough white-balance trim in linear light. temp +1 ~ noticeably warmer, tint + = magenta."""
    gains = np.array([1.0 + 0.10 * temp + 0.03 * tint, 1.0 - 0.06 * tint, 1.0 - 0.12 * temp + 0.03 * tint])
    return lin * gains


# ---- looks: functions on display-referred RGB (0-1, gamma encoded), after the tone map ----
def look_neutral(rgb):
    return rgb


def look_sunkissed(rgb):
    """Warm golden travel look: rich blues, warm skin/highlights, soft lifted blacks, film-ish rolloff."""
    y = rgb @ LUMA
    hi = smoothstep(0.45, 0.95, y)[..., None]
    lo = (1 - smoothstep(0.05, 0.45, y))[..., None]
    rgb = rgb + hi * np.array([0.045, 0.018, -0.040]) + lo * np.array([-0.012, 0.004, 0.022])
    rgb = saturate(rgb, 1.22)
    # S-curve on luma, keep chroma
    y0 = rgb @ LUMA
    y1 = y0 + (smoothstep(0.0, 1.0, np.clip(y0, 0, 1)) - y0) * 0.35
    rgb = rgb + (y1 - y0)[..., None]
    return 0.035 + rgb * (1 - 0.035 - 0.02)          # matte blacks, slightly soft whites


def look_film(rgb):
    """Portra-ish: muted greens, warm mids, cyan-leaning shadows, faded blacks."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    g = g * 0.97 + 0.015 * r
    rgb = np.stack([r, g, b], -1)
    y = rgb @ LUMA
    mid = (smoothstep(0.15, 0.5, y) * (1 - smoothstep(0.5, 0.9, y)))[..., None]
    lo = (1 - smoothstep(0.0, 0.35, y))[..., None]
    rgb = rgb + mid * np.array([0.03, 0.012, -0.025]) + lo * np.array([-0.02, 0.008, 0.02])
    rgb = saturate(rgb, 1.06)
    return 0.055 + rgb * (1 - 0.055 - 0.03)


def look_clean(rgb):
    """Punchy natural: just contrast + saturation, for when the light already did the work."""
    y0 = rgb @ LUMA
    y1 = y0 + (smoothstep(0.0, 1.0, np.clip(y0, 0, 1)) - y0) * 0.25
    rgb = rgb + (y1 - y0)[..., None]
    return saturate(rgb, 1.15)


def _curve(rgb, amount):
    y0 = rgb @ LUMA
    y1 = y0 + (smoothstep(0.0, 1.0, np.clip(y0, 0, 1)) - y0) * amount
    return rgb + (y1 - y0)[..., None]


def look_golden(rgb):
    """@calebwielhouwer: one deep golden-hour hue over everything, rich orange highs, dense shadows."""
    y = rgb @ LUMA
    rgb = rgb * np.array([1.06, 0.97, 0.80])
    hi = smoothstep(0.35, 0.9, y)[..., None]
    rgb = rgb + hi * np.array([0.06, 0.015, -0.05])
    rgb = saturate(rgb, 1.32)
    rgb = _curve(rgb, 0.45)
    return 0.012 + rgb * (1 - 0.012 - 0.015)


def look_kodak(rgb):
    """@hudsonhaddon_: warm yellow-orange highlights, teal shadows, punchy, a touch of fade."""
    y = rgb @ LUMA
    hi = smoothstep(0.4, 0.95, y)[..., None]
    lo = (1 - smoothstep(0.0, 0.4, y))[..., None]
    rgb = rgb + hi * np.array([0.05, 0.03, -0.06]) + lo * np.array([-0.035, 0.012, 0.03])
    rgb = saturate(rgb, 1.25)
    rgb = _curve(rgb, 0.4)
    return 0.03 + rgb * (1 - 0.03 - 0.01)


def look_mono(rgb):
    """@ellison_dueck / @bennji.fm black-and-white: contrasty, slightly lifted, faintly warm paper tone."""
    y = rgb @ LUMA
    y = y + (smoothstep(0.0, 1.0, np.clip(y, 0, 1)) - y) * 0.5
    rgb = np.stack([y * 1.01, y, y * 0.97], -1)
    return 0.03 + rgb * (1 - 0.03 - 0.02)


def look_matte(rgb):
    """@joshwielhouwer documentary: warm, lifted milky blacks, soft contrast."""
    rgb = rgb * np.array([1.03, 1.0, 0.93])
    rgb = saturate(rgb, 1.05)
    return 0.085 + rgb * (1 - 0.085 - 0.06)


LOOKS = {"neutral": look_neutral, "sunkissed": look_sunkissed, "film": look_film, "clean": look_clean,
         "golden": look_golden, "kodak": look_kodak, "mono": look_mono, "matte": look_matte}


def transform(v, look="sunkissed", ev=0.0, temp=0.0, tint=0.0, src="slog3"):
    with np.errstate(all="ignore"):  # numpy 2 + Accelerate raises spurious matmul FP warnings
        if src == "rec709":
            return _transform_709(v, look, ev, temp, tint)
        return _transform(v, look, ev, temp, tint)


def _transform_709(v, look, ev, temp, tint):
    """Already display-referred (phone / standard profile): exposure + WB in linear, then the look."""
    lin = temp_tint(np.power(np.clip(v, 0, 1), 2.4) * (2.0 ** ev), temp, tint)
    rgb = np.power(np.clip(lin, 0, 1), 1 / 2.4)
    return np.clip(LOOKS[look](rgb), 0.0, 1.0)


def _transform(v, look, ev, temp, tint):
    if look == "raw":
        return np.clip(v, 0.0, 1.0)
    lin = slog3_to_linear(v)
    lin = temp_tint(lin * (2.0 ** ev), temp, tint)
    lin = lin @ SG3C_TO_709.T
    # gamut: pull negative channels in toward luma instead of hard clipping (keeps saturated sea/sky clean)
    y = np.maximum(lin @ LUMA, 1e-6)[..., None]
    m = np.min(lin, axis=-1, keepdims=True)
    k = np.where(m < 0, y / np.maximum(y - m, 1e-6), 1.0)
    lin = y + (lin - y) * k
    disp = filmic(lin * 0.62)              # 0.62 puts 18% grey near 0.42 after gamma
    rgb = np.power(disp, 1 / 2.2)
    rgb = LOOKS[look](rgb)
    return np.clip(rgb, 0.0, 1.0)


def lut_path(look="sunkissed", ev=0.0, temp=0.0, tint=0.0, src="slog3"):
    key = ("r709_" if src == "rec709" else "") + f"{look}_ev{ev:+.2f}_t{temp:+.2f}_n{tint:+.2f}"
    return os.path.join(LUT_DIR, f"{key}.cube")


def build(look="sunkissed", ev=0.0, temp=0.0, tint=0.0, src="slog3"):
    path = lut_path(look, ev, temp, tint, src)
    if os.path.exists(path):
        return path
    os.makedirs(LUT_DIR, exist_ok=True)
    g = np.linspace(0.0, 1.0, SIZE)
    # .cube order: red changes fastest
    b, gg, r = np.meshgrid(g, g, g, indexing="ij")
    v = np.stack([r, gg, b], -1).reshape(-1, 3)
    out = transform(v, look, ev, temp, tint, src)
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        f.write(f'TITLE "slog3 {os.path.basename(path)}"\nLUT_3D_SIZE {SIZE}\n')
        np.savetxt(f, out, fmt="%.6f")
    os.replace(tmp, path)
    return path


def vf(look="sunkissed", ev=0.0, temp=0.0, tint=0.0):
    """ffmpeg filter fragment: S-Log3 source in -> graded RGB out."""
    return f"{TO_RGB},lut3d=file='{build(look, ev, temp, tint)}':interp=tetrahedral"


def test():
    src = [("/Volumes/T7/untitled folder/Day 2/C0542.MP4", 3), ("/Volumes/T7/untitled folder/Day 2/C0600.MP4", 3),
           ("/Volumes/T7/untitled folder/Day 2/C0650.MP4", 3)]
    out = os.path.join(LUT_DIR, "test")
    os.makedirs(out, exist_ok=True)
    for path, t in src:
        name = os.path.basename(path).split(".")[0]
        for look in ["neutral", "sunkissed", "film", "clean"]:
            o = os.path.join(out, f"{name}_{look}.jpg")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", path, "-frames:v", "1",
                            "-vf", f"scale=960:-2,{vf(look)},format=yuvj444p", "-q:v", "3", o], check=True)
        # side-by-side strip
        subprocess.run(["ffmpeg", "-v", "error", "-y"] + sum([["-i", os.path.join(out, f"{name}_{l}.jpg")] for l in
                       ["neutral", "sunkissed", "film", "clean"]], []) +
                       ["-filter_complex", "[0][1][2][3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0", "-q:v", "3",
                        os.path.join(out, f"{name}_grid.jpg")], check=True)
        print(os.path.join(out, f"{name}_grid.jpg"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["build", "test"])
    ap.add_argument("--look", default="sunkissed", choices=list(LOOKS))
    ap.add_argument("--ev", type=float, default=0.0)
    ap.add_argument("--temp", type=float, default=0.0)
    ap.add_argument("--tint", type=float, default=0.0)
    a = ap.parse_args()
    if a.cmd == "build":
        print(build(a.look, a.ev, a.temp, a.tint))
    else:
        test()
