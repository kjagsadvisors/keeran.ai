#!/usr/bin/env python3
"""screen-hop: a photo reel where every photo turns out to be on a screen / frame / sign in the next photo.
Stop-motion pull-back: the camera steps out in hard jumps held 3 frames each (24 fps), then holds.

  python3 screenhop.py grid PHOTO --out g.jpg [--quad x,y,...] [--zoom] [--aspect 3:4]   read screen corners
  python3 screenhop.py render SPEC.json

SPEC.json
{
  "out": "hop.mp4",
  "aspect": "1:1",          # the video's shape: square by default (also 4:5, 3:4, 3:2)
  "frame": "square",        # "9:16" puts the strip in a black 9:16 frame instead
  "fps": 24,
  "step_frames": 3,         # frames each zoom step is held ("on threes")
  "steps": 6,               # frames per pull, incl. the first (the reference's rhythm)
  "hold": 7,                # frames the landed photo holds (5 pull frames x 3 + 10 = a 25-frame hop)
  "end_hold": 24,
  "grade": "flash",
  "music": null,
  "photos": [
    {"src": "a.jpg"},
    {"src": "b.jpg", "screen": [x1,y1, x2,y2, x3,y3, x4,y4]}    # % of the cropped photo, TL TR BR BL
  ]
}
Per photo: "hold" (0 = pass straight through, the pull carries on into the next photo), "border" [r,g,b] for prints,
"fit": "cover" (default, previous photo cropped to the screen's shape) or "stretch", "focus": [x%,y%] for that crop.
"""
import argparse, json, math, os, subprocess, sys, tempfile
import numpy as np
import cv2

OUT_W, OUT_H = 1080, 1920


def ffmpeg_bin():
    """System ffmpeg, else the one bundled with `pip install imageio-ffmpeg` (Claude chat / Cowork sandboxes have no
    Homebrew, so pip is the only way in)."""
    import shutil
    if shutil.which("ffmpeg"):
        return "ffmpeg"
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None
SRC_SCALE = 2  # photos kept at 2x the strip size so zoomed-in steps stay sharp


def strip_size(aspect="1:1"):
    a, b = [float(x) for x in aspect.split(":")]
    return OUT_W, int(round(OUT_W * b / a / 2) * 2)


def read_photo(path):
    if not os.path.exists(path):
        sys.exit(f"can't find {path}")
    im = cv2.imread(path, cv2.IMREAD_COLOR)
    if im is None:  # HEIC etc: macOS converts it with sips; elsewhere Pillow (+ pillow-heif) if installed
        tmp = tempfile.mktemp(suffix=".jpg")
        if sys.platform == "darwin":
            try:
                subprocess.run(["sips", "-s", "format", "jpeg", path, "--out", tmp], capture_output=True)
                im = cv2.imread(tmp)
            except FileNotFoundError:
                pass
    if im is None:
        try:
            from PIL import Image, ImageOps
            try:
                import pillow_heif; pillow_heif.register_heif_opener()
            except ImportError:
                pass
            pim = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
            im = cv2.cvtColor(np.asarray(pim), cv2.COLOR_RGB2BGR)
        except Exception:
            pass
    if im is None:
        sys.exit(f"can't read {path}: save it as a JPG (or `pip install pillow pillow-heif` for HEIC) and run again")
    return im


def cover(im, W, H):
    h, w = im.shape[:2]
    s = max(W / w, H / h)
    im = cv2.resize(im, (int(math.ceil(w * s)), int(math.ceil(h * s))), interpolation=cv2.INTER_AREA)
    y, x = (im.shape[0] - H) // 2, (im.shape[1] - W) // 2
    return im[y:y + H, x:x + W]


def parse_quad(v, W, H):
    vals = [float(x) for x in (v.split(",") if isinstance(v, str) else v)]
    return np.array(vals, float).reshape(4, 2) * np.array([W / 100.0, H / 100.0])


def quad_aspect(q):
    w = (np.linalg.norm(q[1] - q[0]) + np.linalg.norm(q[2] - q[3])) / 2
    h = (np.linalg.norm(q[3] - q[0]) + np.linalg.norm(q[2] - q[1])) / 2
    return w / max(h, 1e-6)


def inner_rect(q):
    (tlx, tly), (trx, try_), (brx, bry), (blx, bly) = q
    return max(tlx, blx), max(tly, try_), min(trx, brx), min(bly, bry)


def order_pts(pts):
    pts = np.asarray(pts, np.float32)
    s, d = pts.sum(1), np.diff(pts, axis=1).ravel()
    return np.float32([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]])


def auto_shape(img, q, rim=0.07):
    """Exact outline of the surface around quad q (img coords): GrabCut seeded by the quad.
    Returns (mask float 0..1 at img size, quad covering the outline)."""
    h, w = img.shape[:2]
    c = q.mean(0)
    gc = np.full((h, w), cv2.GC_BGD, np.uint8)
    cv2.fillConvexPoly(gc, ((q - c) * 1.45 + c).astype(np.int32), cv2.GC_PR_BGD)
    cv2.fillConvexPoly(gc, ((q - c) * 0.95 + c).astype(np.int32), cv2.GC_PR_FGD)
    cv2.fillConvexPoly(gc, ((q - c) * 0.45 + c).astype(np.int32), cv2.GC_FGD)
    bg, fg = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(img, gc, None, bg, fg, 6, cv2.GC_INIT_WITH_MASK)
    m = np.where((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
    keep = lab[int(c[1]), int(c[0])]
    if keep == 0:
        keep = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    m = np.where(lab == keep, 255, 0).astype(np.uint8)
    k = max(3, int(0.012 * max(h, w)) | 1)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cnt = max(cnts, key=cv2.contourArea)
    m = np.zeros((h, w), np.uint8); cv2.drawContours(m, [cnt], -1, 255, -1, lineType=cv2.LINE_AA)  # holes filled
    if rim > 0:  # keep a thin ring of the real lens/bezel so the surface still reads
        _, _, bw, bh = cv2.boundingRect(cnt)
        r = max(1, int(rim * min(bw, bh)))
        m = cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
    m = cv2.GaussianBlur(m, (3, 3), 0).astype(np.float32) / 255.0
    box = order_pts(cv2.boxPoints(cv2.minAreaRect(cnt)))
    bc = box.mean(0)
    return m, (box - bc) * 1.04 + bc


def refine_screen(img, q, inset=0.04):
    """Snap a rough quad to the real corners of a dark screen/panel: segment the dark region around it,
    fit a 4-corner polygon, then inset so the real bezel stays visible. img and q in the same coords."""
    h, w = img.shape[:2]
    c = q.mean(0)
    roi = np.zeros((h, w), np.uint8); cv2.fillConvexPoly(roi, ((q - c) * 1.3 + c).astype(np.int32), 255)
    v = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)[..., 2]
    v = cv2.GaussianBlur(v, (5, 5), 0)
    inner = np.zeros_like(roi); cv2.fillConvexPoly(inner, ((q - c) * 0.6 + c).astype(np.int32), 255)
    thr = np.percentile(v[inner > 0], 97) + 25  # a bit brighter than most of the screen
    m = ((v <= thr) & (roi > 0)).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab = cv2.connectedComponents(m)
    keep = lab[int(c[1]), int(c[0])]
    if keep == 0:
        return q
    m = np.where(lab == keep, 255, 0).astype(np.uint8)
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    hull = cv2.convexHull(max(cnts, key=cv2.contourArea))
    peri = cv2.arcLength(hull, True)
    for e in np.linspace(0.01, 0.1, 30):
        ap = cv2.approxPolyDP(hull, e * peri, True)
        if len(ap) == 4:
            break
    if len(ap) != 4:
        return q
    box = order_pts(ap.reshape(4, 2))
    bc = box.mean(0)
    return (box - bc) * (1 - inset) + bc


class Chain:
    def __init__(self, spec, base):
        self.W, self.H = strip_size(spec.get("aspect", "1:1"))
        W, H = self.W, self.H
        self.src, self.Hq, self.border, self.shape, self.glass, self.prnt = [], [], [], [], [], []
        for i, p in enumerate(spec["photos"]):
            self.src.append(cover(read_photo(os.path.join(base, p["src"])), W * SRC_SCALE, H * SRC_SCALE))
            self.border.append(p.get("border"))
            self.shape.append(None); self.glass.append(None); self.prnt.append(None)
            if i == 0:
                self.Hq.append(None); continue
            if "screen" not in p:
                sys.exit(f"photo {i} ({p['src']}) needs a 'screen' quad")
            q = parse_quad(p["screen"], W, H)
            src = self.src[-1]
            if p.get("shape") == "screen":  # dark flat screen: snap to its real corners
                q = refine_screen(src, q * SRC_SCALE, p.get("inset", 0.04)) / SRC_SCALE
                print(f"  {p['src']} screen corners:", np.round(q / np.array([W / 100, H / 100]), 1).ravel().tolist())
            if p.get("shape", "quad") == "auto":  # follow the surface's real outline (lens, rounded screen, frame)
                m, box = auto_shape(src, q * SRC_SCALE, p.get("rim", 0.07))
                self.shape[-1] = m
                q = box / SRC_SCALE
            if p.get("print", 0):  # printed on fabric/paper: carry the host's folds and shading onto the photo
                g = cv2.cvtColor(src, cv2.COLOR_BGR2GRAY).astype(np.float32)
                sh = cv2.GaussianBlur(g, (0, 0), 2.5 * SRC_SCALE)
                qm = np.zeros(g.shape, np.uint8); cv2.fillConvexPoly(qm, (q * SRC_SCALE).astype(np.int32), 1)
                sh = np.clip(sh / max(np.percentile(sh[qm > 0], 80), 1), 0.35, 1.15)
                self.prnt[-1] = 1 + float(p["print"]) * (sh - 1)
            if p.get("glass", 0):  # the host's own glare/reflections laid back over the inner photo
                f = src.astype(np.float32)
                hl = np.clip(f - cv2.GaussianBlur(f, (0, 0), 6 * SRC_SCALE), 0, 255)
                self.glass[-1] = hl * float(p["glass"])
            if p.get("fit", "cover") == "cover":  # which part of the previous photo shows on the screen
                a = quad_aspect(q)
                cw, ch = (W, W / a) if a > W / H else (H * a, H)
                fx, fy = p.get("focus", [50, 50])
                x0 = min(max(W * fx / 100 - cw / 2, 0), W - cw); y0 = min(max(H * fy / 100 - ch / 2, 0), H - ch)
                rect = np.float32([[x0, y0], [x0 + cw, y0], [x0 + cw, y0 + ch], [x0, y0 + ch]])
            else:
                rect = np.float32([[0, 0], [W, 0], [W, H], [0, H]])
            self.Hq.append((cv2.getPerspectiveTransform(rect, q.astype(np.float32)), q))

    def draw(self, k, cam, out=None, mask=None):
        """Draw photo k through cam (photo-k strip coords -> output), then the photos nested inside it."""
        W, H = self.W, self.H
        S = np.diag([1 / SRC_SCALE, 1 / SRC_SCALE, 1])
        img = cv2.warpPerspective(self.src[k], cam @ S, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        if out is None:
            out = img
        else:
            out[:] = (out * (1 - mask) + img * mask).astype(np.uint8)
        if k > 0:
            Hm, q = self.Hq[k]
            M = cam @ Hm
            area = cv2.contourArea(cv2.perspectiveTransform(q.reshape(-1, 1, 2).astype(np.float32), cam))
            if area > 6:
                # clip to the screen's outline (4x supersampled for a clean edge)
                if self.shape[k] is not None:
                    m = cv2.warpPerspective(self.shape[k], cam @ S, (W, H), flags=cv2.INTER_LINEAR)[..., None]
                else:
                    qo = cv2.perspectiveTransform(q.reshape(-1, 1, 2).astype(np.float32), cam).reshape(4, 2)
                    big = np.zeros((H * 4, W * 4), np.uint8)
                    cv2.fillConvexPoly(big, np.round(qo * 16).astype(np.int32), 255, lineType=cv2.LINE_AA, shift=2)
                    m = cv2.resize(big, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32)[..., None] / 255.0
                if mask is not None:
                    m = m * mask
                if self.border[k]:
                    edge = cv2.dilate((m[..., 0] > 0.5).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32)[..., None]
                    if mask is not None:
                        edge *= mask
                    out[:] = (out * (1 - edge) + np.array(self.border[k], np.float32)[::-1] * edge).astype(np.uint8)
                self.draw(k - 1, M, out, m)
                if self.prnt[k] is not None:
                    sh = cv2.warpPerspective(self.prnt[k], cam @ S, (W, H), flags=cv2.INTER_LINEAR, borderValue=1)[..., None]
                    out[:] = np.clip(out * (1 - m) + out * sh * m, 0, 255).astype(np.uint8)
                if self.glass[k] is not None:
                    g = cv2.warpPerspective(self.glass[k], cam @ S, (W, H), flags=cv2.INTER_LINEAR)
                    out[:] = np.clip(out + g * m, 0, 255).astype(np.uint8)
        return out

    def cam_start(self, k):
        """First step of the pull: the whole screen in view with a little of what's around it (as in the reference)."""
        q = self.Hq[k][1]
        x0, y0 = q.min(0); x1, y1 = q.max(0)
        s = min(self.W / max(x1 - x0, 2), self.H / max(y1 - y0, 2)) * 0.9
        return s, (x0 + x1) / 2, (y0 + y1) / 2

    def cam(self, s, cx, cy):
        return np.array([[s, 0, self.W / 2 - s * cx], [0, s, self.H / 2 - s * cy], [0, 0, 1]], float)


_FALL = {}


def grade(img, kind, rng):
    """flash: on-camera flash look - hot center falling off to the edges, hard S-curve, crushed blacks, punchy color, grain."""
    if kind == "none":
        return img
    if kind == "light":  # airy: lifted, soft contrast, gently warm, fine grain
        f = img.astype(np.float32) / 255.0
        f = 0.06 + f * 0.94
        f = f * f * (3 - 2 * f) * 0.25 + f * 0.75
        f = f ** np.array([1.0, 0.98, 0.95], np.float32)
        lum = f.mean(2, keepdims=True); f = lum + (f - lum) * 1.05
        h, w = f.shape[:2]
        n = cv2.resize(rng.standard_normal((h // 2, w // 2)).astype(np.float32), (w, h))[..., None]
        return (np.clip(f + n * 0.018, 0, 1) * 255).astype(np.uint8)
    h, w = img.shape[:2]
    if (h, w) not in _FALL:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        r2 = ((xx - w / 2) / (w / 2)) ** 2 + ((yy - h * 0.45) / (h / 2)) ** 2
        _FALL[(h, w)] = (1.1 - 0.28 * np.clip(r2, 0, 1.6))[..., None]
    f = img.astype(np.float32) / 255.0
    f = f * _FALL[(h, w)]                                           # flash falloff
    f = np.clip((f - 0.07) / 0.9, 0, 1)                             # crush blacks, lift whites
    f = f * f * (3 - 2 * f) * 0.55 + f * 0.45                       # S-curve
    f = f ** np.array([1.04, 1.0, 0.94], np.float32)                # warm (BGR)
    lum = f.mean(2, keepdims=True)
    f = lum + (f - lum) * 1.22                                      # saturation
    n = cv2.resize(rng.standard_normal((h // 2, w // 2)).astype(np.float32), (w, h))[..., None]
    f = f + n * 0.04 * (1.3 - lum)                                  # grain, heavier in shadows
    return (np.clip(f, 0, 1) * 255).astype(np.uint8)


def to_canvas(img, frame="square"):
    if frame != "9:16":  # default: the video is the photo strip itself, no bars
        return img
    c = np.zeros((OUT_H, OUT_W, 3), np.uint8)
    y = (OUT_H - img.shape[0]) // 2
    c[y:y + img.shape[0]] = img
    return c


def timeline(chain, spec):
    """(frames, photo k, camera) per still. Pull from photo k-1 out to photo k in log-even steps."""
    sf, ratio = spec.get("step_frames", 3), spec.get("step_ratio", 1.55)
    photos, hold_default = spec["photos"], spec.get("hold", 10)
    seq = [(max(photos[0].get("hold", hold_default), 1), 0, np.eye(3))]
    for k in range(1, len(photos)):
        s0, cx0, cy0 = chain.cam_start(k)
        n = spec.get("steps") or max(2, int(round(math.log(s0) / math.log(ratio))))
        n = max(1, n - 1) if spec.get("steps") else n  # fixed: "steps" distinct frames per pull incl. the first
        for i in range(0, n + 1):  # step 0 = the screen filling the frame, bezel showing
            t = 1 - (1 - i / n) ** 1.35  # slightly bigger jumps first
            s = math.exp(math.log(s0) * (1 - t))
            # anchor on the screen: its center glides from mid-frame to where it sits in the full photo
            px = chain.W / 2 + (cx0 - chain.W / 2) * t
            py = chain.H / 2 + (cy0 - chain.H / 2) * t
            seq.append((sf, k, np.array([[s, 0, px - s * cx0], [0, s, py - s * cy0], [0, 0, 1]], float)))
        last = k == len(photos) - 1
        h = photos[k].get("hold", spec.get("end_hold", 30) if last else hold_default)
        if h > 0:
            seq.append((h, k, np.eye(3)))
    return seq


def cmd_render(a):
    import shutil
    ff = ffmpeg_bin()
    if not ff:
        sys.exit("ffmpeg isn't installed: `python3 -m pip install imageio-ffmpeg` (works anywhere, including Claude's "
                 "sandbox), or `brew install ffmpeg` (Mac) / `winget install ffmpeg` (Windows), then run again")
    spec = json.load(open(a.spec))
    base = os.path.dirname(os.path.abspath(a.spec))
    chain = Chain(spec, base)
    fps = spec.get("fps", 24)
    out = os.path.join(base, spec["out"])
    rng = np.random.default_rng(3)
    silent = os.path.splitext(out)[0] + "-upload.mp4"  # silent: post this one and add the song in Instagram/TikTok
    frame = spec.get("frame", "square")
    vw, vh = (OUT_W, OUT_H) if frame == "9:16" else (chain.W, chain.H)
    enc = subprocess.Popen([ff, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{vw}x{vh}",
                            "-r", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "16",
                            "-profile:v", "high", "-level", "4.2", "-pix_fmt", "yuv420p", "-color_primaries", "bt709",
                            "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart", silent],
                           stdin=subprocess.PIPE)
    total = 0
    for frames, k, cam in timeline(chain, spec):
        img = to_canvas(grade(chain.draw(k, cam), spec.get("grade", "flash"), rng), frame).tobytes()
        for _ in range(frames):
            enc.stdin.write(img)
        total += frames
    enc.stdin.close(); enc.wait()
    dur = total / fps
    music = spec.get("music", "reference")
    song = None
    if music in ("reference", None) or str(music).startswith("http"):  # pull the exact song off the reel
        song = fetch_song(os.path.join(base, "song.m4a"), music if str(music).startswith("http") else None)
    elif music != "none":
        song = os.path.join(base, music)
        if not os.path.exists(song):
            print(f"music file {music} not found: the video is silent", file=sys.stderr); song = None
    if song:
        r = subprocess.run([ff, "-v", "error", "-y", "-i", silent, "-i", song,
                            "-t", str(dur), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                            "-af", f"afade=t=out:st={max(dur - 0.5, 0)}:d=0.5", out])
        if r.returncode != 0:
            print("couldn't add the song: the video is silent", file=sys.stderr); song = None
    if not song:
        shutil.copy(silent, out)
    print(out, f"{dur:.2f}s", f"{total} frames", "" if song else "(no song: add it in Instagram/TikTok)")


def cmd_grid(a):
    W, H = strip_size(a.aspect)
    im = cover(read_photo(a.photo), W, H)
    for i in range(1, 20):
        x, y = int(W * i / 20), int(H * i / 20)
        col = (0, 255, 255) if i % 2 == 0 else (0, 140, 140)
        cv2.line(im, (x, 0), (x, H), col, 1); cv2.line(im, (0, y), (W, y), col, 1)
        if i % 2 == 0:
            cv2.putText(im, str(i * 5), (x + 2, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, col, 1)
            cv2.putText(im, str(i * 5), (2, y - 3), cv2.FONT_HERSHEY_SIMPLEX, 0.5, col, 1)
    if a.quad:
        q = parse_quad(a.quad, W, H)
        cv2.polylines(im, [q.astype(np.int32)], True, (0, 0, 255), 2)
        if a.zoom:  # crop around the quad for precise corners
            x0, y0 = q.min(0) - 80; x1, y1 = q.max(0) + 80
            im = im[int(max(y0, 0)):int(min(y1, H)), int(max(x0, 0)):int(min(x1, W))]
            im = cv2.resize(im, None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR)
    cv2.imwrite(a.out, im); print(a.out)


REF_REEL = "https://www.instagram.com/reel/Dg0NKyUooua/"  # the reference edit; its sound is "vintage vuitton" by earfzilla
# Where the reel's 10 s sound sits in the full track, for when Instagram can't be reached (measured against the
# reel's audio: same speed, starts 70.61 s in)
SONG_SEARCH = ["ytsearch1:earfzilla vintage vuitton", "scsearch1:earfzilla vintage vuitton"]
SONG_START, SONG_LEN = 70.61, 10.01


def fetch_song(out, url=None):
    """Pull the exact sound off the reel (default: the reference, "vintage vuitton" by earfzilla). Tries without
    a login first, then with Chrome's cookies."""
    if os.path.exists(out):
        return out
    base = os.path.splitext(out)[0]
    import shutil
    ytdlp = ["yt-dlp"] if shutil.which("yt-dlp") else [sys.executable, "-m", "yt_dlp"]
    ff = ffmpeg_bin()
    if ff and ff != "ffmpeg":
        ytdlp += ["--ffmpeg-location", ff]
    tries = [[]] + ([["--cookies-from-browser", "chrome"]] if sys.platform in ("darwin", "win32") else [])
    for extra in tries:
        try:
            r = subprocess.run([*ytdlp, "--no-update", "-q", "-x", "--audio-format", "m4a", "-o", base + ".%(ext)s",
                                *extra, url or REF_REEL], capture_output=True, text=True, timeout=180)
        except FileNotFoundError:
            print("yt-dlp isn't installed, so the song can't be pulled (`python3 -m pip install yt-dlp`)", file=sys.stderr)
            return None
        except subprocess.TimeoutExpired:
            continue
        if r.returncode == 0 and os.path.exists(base + ".m4a"):
            return base + ".m4a"
        if "No module named yt_dlp" in (r.stderr or ""):
            print("yt-dlp isn't installed, so the song can't be pulled (`python3 -m pip install yt-dlp`)", file=sys.stderr)
            return None
    if not url:  # Instagram blocked: take the same 10 s from the full track on YouTube or SoundCloud
        for q in SONG_SEARCH:
            full = base + ".full"
            try:
                r = subprocess.run([*ytdlp, "--no-update", "-q", "--no-playlist", "-x", "--audio-format", "m4a",
                                    "-o", full + ".%(ext)s", q], capture_output=True, text=True, timeout=180)
            except subprocess.TimeoutExpired:
                continue
            if r.returncode == 0 and os.path.exists(full + ".m4a"):
                subprocess.run([ff or "ffmpeg", "-v", "error", "-y", "-ss", str(SONG_START), "-t", str(SONG_LEN),
                                "-i", full + ".m4a", "-c:a", "aac", "-b:a", "192k", base + ".m4a"], check=False)
                os.remove(full + ".m4a")
                if os.path.exists(base + ".m4a"):
                    print("Instagram wasn't reachable: took the same 10 s of the song from "
                          + ("YouTube" if q.startswith("yt") else "SoundCloud"), file=sys.stderr)
                    return base + ".m4a"
    print("couldn't pull the song off Instagram (it may want a login, or this sandbox can't reach Instagram): the "
          "video is rendered silent. Post it and pick \"vintage vuitton\" by earfzilla in Instagram's music picker, "
          "or set \"music\" to your own audio file and render again", file=sys.stderr)
    return None


def cmd_song(a):
    """Download a reel's/TikTok's audio to use as the timing preview (default: the reference edit's sound)."""
    out = os.path.abspath(a.out)
    base = os.path.splitext(out)[0]
    cmd = ["yt-dlp", "-x", "--audio-format", "m4a", "-o", base + ".%(ext)s", a.url or REF_REEL]
    if a.browser:
        cmd[1:1] = ["--cookies-from-browser", a.browser]
    subprocess.run(cmd, check=True)
    print(base + ".m4a")


def cmd_shape(a):
    """Show the auto outline found for a quad, to check before rendering."""
    W, H = strip_size(a.aspect)
    im = cover(read_photo(a.photo), W * SRC_SCALE, H * SRC_SCALE)
    q = parse_quad(a.quad, W, H) * SRC_SCALE
    if a.screen:
        box = refine_screen(im, q)
        m = np.zeros(im.shape[:2], np.float32); cv2.fillConvexPoly(m, box.astype(np.int32), 1.0)
    else:
        m, box = auto_shape(im, q)
    ov = im.copy(); ov[m > 0.5] = (ov[m > 0.5] * 0.4 + np.array([0, 0, 255]) * 0.6).astype(np.uint8)
    cv2.polylines(ov, [box.astype(np.int32)], True, (0, 255, 0), 2)
    x0, y0 = (box.min(0) - 120).clip(0).astype(int); x1, y1 = (box.max(0) + 120).astype(int)
    cv2.imwrite(a.out, ov[y0:y1, x0:x1]); print(a.out)


def cmd_palette(a):
    """Contact sheet with each photo's 5 main colors and mean brightness/warmth, for ordering by color."""
    tiles = []
    for path in a.photos:
        im = cover(read_photo(path), 300, int(300 * strip_size(a.aspect)[1] / OUT_W))
        px = im.reshape(-1, 3).astype(np.float32)
        _, lab, cen = cv2.kmeans(px, 5, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1), 3, cv2.KMEANS_PP_CENTERS)
        cnt = np.bincount(lab.ravel(), minlength=5); order = np.argsort(-cnt)
        bar = np.zeros((40, 300, 3), np.uint8); x = 0
        for i in order:
            w = int(round(300 * cnt[i] / cnt.sum())); bar[:, x:x + w] = cen[i]; x += w
        b, g, r = px.mean(0)
        info = np.full((24, 300, 3), 25, np.uint8)
        cv2.putText(info, f"{os.path.basename(path)[:14]} L{int((r+g+b)/3)} W{int(r-b):+d}", (4, 17), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 255), 1)
        tiles.append(np.vstack([im, bar, info]))
    tiles += [np.zeros_like(tiles[0])] * ((5 - len(tiles) % 5) % 5)
    cv2.imwrite(a.out, np.vstack([np.hstack(tiles[i:i + 5]) for i in range(0, len(tiles), 5)])); print(a.out)


def main():
    p = argparse.ArgumentParser(); sp = p.add_subparsers(dest="cmd", required=True)
    g = sp.add_parser("grid"); g.add_argument("photo"); g.add_argument("--out", required=True)
    g.add_argument("--quad"); g.add_argument("--aspect", default="1:1"); g.add_argument("--zoom", action="store_true")
    r = sp.add_parser("render"); r.add_argument("spec")
    so = sp.add_parser("song"); so.add_argument("url", nargs="?"); so.add_argument("--out", default="song.m4a")
    so.add_argument("--browser", help="e.g. chrome, if Instagram asks for a login")
    pl = sp.add_parser("palette"); pl.add_argument("photos", nargs="+"); pl.add_argument("--out", required=True)
    pl.add_argument("--aspect", default="1:1")
    sh = sp.add_parser("shape"); sh.add_argument("photo"); sh.add_argument("--quad", required=True)
    sh.add_argument("--out", required=True); sh.add_argument("--aspect", default="1:1")
    sh.add_argument("--screen", action="store_true", help="snap to a dark flat screen's corners")
    a = p.parse_args()
    {"grid": cmd_grid, "render": cmd_render, "palette": cmd_palette, "shape": cmd_shape, "song": cmd_song}[a.cmd](a)


if __name__ == "__main__":
    main()
