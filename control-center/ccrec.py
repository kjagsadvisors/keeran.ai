#!/usr/bin/env python3
"""Control Center trend from a real iPhone screen recording (1:1 with iOS: real glass, real icons, real toggles).

You record 6-8 s on your iPhone: Control Center open, Focus -> Do Not Disturb, then drag the volume up. This script:
  1. finds every glass tile in the recording (their crisp rims against the blurred home screen),
  2. lifts the panel off the background and lays it, scaled like the trend (~42% of frame width), over your calm shot,
     with the footage showing through the glass,
  3. reads the volume slider in every frame and opens the song from muffled to full exactly as your finger moves,
  4. hard-cuts to your montage on the song's drop, one cut per N beats.

  python3 ccrec.py plan.json [--out dir] [--stills 1,3,5]

plan.json:
  {"name": "bali",
   "recording": "ScreenRecording.MP4",          # optional: your own recording; default is the bundled iOS 26 one
   "hold":  {"src": "ride.mov", "in": 3.0},       # calm shot under the panel
   "clips": [{"src": "ride.mov", "in": 41.0}, ...],
   "song":  {"file": "song.m4a", "drop": 14.6},  # drop lands on the first cut
   "after": 8.0, "beats_per_cut": 2,
   "panel": {"width": 0.42, "x": 0.27, "y": 0.18, "rows": 4}}   # grid width as share of frame; top-left; tile rows kept
"""
import argparse, json, os, subprocess, sys
from pathlib import Path
import numpy as np, cv2

HERE = Path(__file__).resolve().parent
W, H, FPS = 1080, 1920, 30


def sh(cmd, **kw):
    return subprocess.run(cmd, check=True, **kw)


def probe(p, entries):
    return subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", entries,
                                    "-of", "csv=p=0:s=x", str(p)]).decode().strip()


def read_frames(src, start, dur, size=None, fill=True):
    """BGR frames at 30 fps. size=(w,h): fill by cropping (never padded)."""
    if size:
        w, h = size
        vf = f"fps={FPS},scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},format=bgr24"
    else:
        w, h = [int(v) for v in probe(src, "stream=width,height").split("x")]
        vf = f"fps={FPS},format=bgr24"
    p = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{start}", "-t", f"{dur + 0.1}", "-i", str(src), "-vf", vf,
                        "-f", "rawvideo", "-"], capture_output=True, check=True)
    b = np.frombuffer(p.stdout, np.uint8)
    n = len(b) // (w * h * 3)
    fr = [b[i * w * h * 3:(i + 1) * w * h * 3].reshape(h, w, 3) for i in range(n)]
    need = int(round(dur * FPS))
    if not fr:
        sys.exit(f"no frames from {src} at {start}s")
    while len(fr) < need:
        fr.append(fr[-1])
    return fr[:need]


# ---------------------------------------------------------------- reading the recording
def tile_mask(frame):
    """Glass tiles = filled outlines of the crisp rims; the home screen behind is blurred, so it has no edges."""
    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY).astype(np.float32)
    mag = np.hypot(cv2.Scharr(g, cv2.CV_32F, 1, 0), cv2.Scharr(g, cv2.CV_32F, 0, 1))
    e = cv2.morphologyEx((mag > 60).astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    cnts, _ = cv2.findContours(e, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    m = np.zeros(g.shape, np.uint8)
    keep = []
    for c in cnts:
        a = cv2.contourArea(c)
        if a < 3000:
            continue
        x, y, w, h = cv2.boundingRect(c)
        if y < 0.1 * g.shape[0]:                          # status bar: Dynamic Island, recording pill, battery
            continue
        hull = cv2.contourArea(cv2.convexHull(c))
        if hull and a / hull > 0.85:                       # tiles are convex: rounded rects, circles, pills
            keep.append(c)
    cv2.drawContours(m, keep, -1, 255, -1)
    return m, keep


def background(frame, mask):
    """The blurred home screen behind the panel, filled in under the tiles."""
    s = 8
    small = cv2.resize(frame, (frame.shape[1] // s, frame.shape[0] // s), interpolation=cv2.INTER_AREA)
    ms = cv2.resize(cv2.dilate(mask, np.ones((41, 41), np.uint8)), (small.shape[1], small.shape[0]), interpolation=cv2.INTER_NEAREST)
    fill = cv2.inpaint(small, ms, 9, cv2.INPAINT_TELEA)
    fill = cv2.GaussianBlur(fill, (0, 0), 6)
    return cv2.resize(fill, (frame.shape[1], frame.shape[0]), interpolation=cv2.INTER_CUBIC).astype(np.float32)


def slider_curve(frames, box):
    """Share of the volume slider that is filled (white), per frame, 0..1."""
    x0, y0, x1, y1 = box
    v = []
    for f in frames:
        col = cv2.cvtColor(f[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY).mean(axis=1)
        v.append(float((col > 200).mean()))
    v = np.array(v)
    lo, hi = v.min(), v.max()
    return np.clip((v - lo) / max(hi - lo, 1e-3), 0, 1)


# ---------------------------------------------------------------- Now Playing
# Layout of the iOS 26 Now Playing tile as shares of its box, measured from a real recording (1320x2868, iPhone).
NP = {"art": (0.088, 0.0846, 0.43, 0.4115), "text": (0.10, 0.5423, 0.528, 0.60), "play": (0.442, 0.7385, 0.574, 0.8808),
      "rew": (0.134, 0.7635, 0.288, 0.8462), "ff": (0.714, 0.7635, 0.864, 0.8462)}
SF = "/System/Library/Fonts/SFNS.ttf"


def cover_image(song, out):
    """The song's cover: a file, a URL, or looked up on the iTunes Search API by title + artist."""
    import urllib.parse, urllib.request
    c = song.get("cover")
    if c and os.path.exists(c):
        return cv2.imread(c)
    url = c
    if not url and song.get("title"):
        q = urllib.parse.urlencode({"term": f'{song.get("artist", "")} {song["title"]}', "entity": "song", "limit": 1})
        try:
            r = json.load(urllib.request.urlopen(f"https://itunes.apple.com/search?{q}", timeout=20))["results"]
            url = r[0]["artworkUrl100"].replace("100x100bb", "600x600bb") if r else None
        except Exception as e:
            print(f"cover lookup failed ({e})")
    if not url:
        return None
    dst = out / "cover.jpg"
    urllib.request.urlretrieve(url, dst)
    return cv2.imread(str(dst))


def now_playing(frame, box, cover, title, artist, explicit=False):
    """Fill a 'Not Playing' tile: cover in the art square, title + artist, pause instead of play, skip buttons lit."""
    from PIL import Image, ImageDraw, ImageFont
    tx, ty, tw, th = box
    R = lambda k: (int(tx + NP[k][0] * tw), int(ty + NP[k][1] * th), int(tx + NP[k][2] * tw), int(ty + NP[k][3] * th))
    f = frame.copy()
    g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
    # erase "Not Playing" and the play triangle (the glass under them is smooth, so inpaint fills it cleanly)
    er = np.zeros(g.shape, np.uint8)
    for k, pad in (("text", 10), ("play", 10)):
        x0, y0, x1, y1 = R(k)
        x0, y0, x1, y1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad
        er[y0:y1, x0:x1] = (g[y0:y1, x0:x1] > 135).astype(np.uint8) * 255
    er = cv2.dilate(er, np.ones((7, 7), np.uint8))
    f = cv2.inpaint(f, er, 9, cv2.INPAINT_TELEA)
    # skip buttons: greyed out when nothing plays, white when something does
    for k in ("rew", "ff"):
        x0, y0, x1, y1 = R(k)
        x0, y0, x1, y1 = x0 - 6, y0 - 6, x1 + 6, y1 + 6
        sub = f[y0:y1, x0:x1].astype(np.float32)
        gg = cv2.cvtColor(sub.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
        bgv = np.percentile(gg, 30)
        a = np.clip((gg - bgv - 8) / max(np.percentile(gg, 99) - bgv - 8, 1), 0, 1)[..., None]
        f[y0:y1, x0:x1] = (sub * (1 - a) + 255 * a).astype(np.uint8)
    # draw at 3x and scale down for clean edges
    im = Image.fromarray(cv2.cvtColor(f, cv2.COLOR_BGR2RGB)).convert("RGBA")
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    # cover
    if cover is not None:
        x0, y0, x1, y1 = R("art")
        w, h = x1 - x0, y1 - y0
        art = Image.fromarray(cv2.cvtColor(cv2.resize(cover, (w * 3, h * 3), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB))
        mk = Image.new("L", (w * 3, h * 3), 0)
        ImageDraw.Draw(mk).rounded_rectangle((0, 0, w * 3 - 1, h * 3 - 1), radius=int(w * 3 * 0.175), fill=255)
        art, mk = art.resize((w, h), Image.LANCZOS), mk.resize((w, h), Image.LANCZOS)
        lay.paste(art, (x0, y0), mk)
    # pause
    x0, y0, x1, y1 = R("play")
    cx, cy, pw, ph = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    bw, bh, gap = pw * 0.27, ph * 0.80, pw * 0.22
    for sx in (-1, 1):
        bx = cx + sx * (gap / 2 + bw / 2)
        d.rounded_rectangle((bx - bw / 2, cy - bh / 2, bx + bw / 2, cy + bh / 2), radius=bw * 0.32, fill=(255, 255, 255, 255))
    # title + artist: SF Pro, same size as "Not Playing"; the title moves up a little and the artist sits under it
    size = round(0.0712 * th)
    ft = ImageFont.truetype(SF, size); ft.set_variation_by_axes([100, 17, 400, 650])
    fa = ImageFont.truetype(SF, size); fa.set_variation_by_axes([100, 17, 400, 500])
    x0 = R("text")[0]
    maxw = int(tx + tw * 0.92) - x0

    def fit(s, font):
        if font.getlength(s) <= maxw:
            return s
        while s and font.getlength(s + "…") > maxw:
            s = s[:-1]
        return s.rstrip() + "…"
    t, ar = fit(title, ft), fit(artist, fa)
    top = ft.getbbox("H")[1]
    ty_t = ty + 0.494 * th - top
    ty_a = ty + 0.604 * th - top
    d.text((x0, ty_t), t, font=ft, fill=(255, 255, 255, 255))
    if explicit:
        ex = x0 + ft.getlength(t) + size * 0.3
        bs = size * 0.78
        d.rounded_rectangle((ex, ty + 0.494 * th + 1, ex + bs, ty + 0.494 * th + 1 + bs), radius=bs * 0.18, fill=(255, 255, 255, 235))
        fe = ImageFont.truetype(SF, round(size * 0.6)); fe.set_variation_by_axes([100, 17, 400, 700])
        ew = fe.getlength("E")
        d.text((ex + (bs - ew) / 2, ty + 0.494 * th + 1 + bs * 0.12 - fe.getbbox("E")[1] + 1), "E", font=fe, fill=(40, 40, 40, 255))
    d.text((x0, ty_a), ar, font=fa, fill=(255, 255, 255, 150))
    im = Image.alpha_composite(im, lay)
    return cv2.cvtColor(np.array(im.convert("RGB")), cv2.COLOR_RGB2BGR)


def ease(k):
    k = np.clip(k, 0, 1)
    return np.where(k < .5, 4 * k ** 3, 1 - (-2 * k + 2) ** 3 / 2)


def beats_for(song_file):
    bj = Path(song_file).with_suffix(".beats.json")
    if bj.exists():
        return json.load(open(bj))["beats"]
    import librosa
    y, sr = librosa.load(song_file, sr=22050, mono=True)
    _, b = librosa.beat.beat_track(y=y, sr=sr, units="time")
    return [float(x) for x in b]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("plan")
    ap.add_argument("--out")
    ap.add_argument("--stills")
    a = ap.parse_args()
    plan_p = Path(a.plan).resolve()
    P = json.load(open(plan_p))
    base = plan_p.parent
    rel = lambda s: s if os.path.isabs(s) else str((base / s).resolve())
    out = Path(a.out or base / "out").resolve()
    out.mkdir(parents=True, exist_ok=True)
    name = P.get("name", "control-center")
    pan = {"width": 0.55, "x": 0.20, "y": 0.17, "rows": 4, **P.get("panel", {})}

    rec = rel(P["recording"]) if P.get("recording") else str(HERE / "assets" / "control-center-ios26.mp4")   # bundled: a real iOS 26 recording
    rec_dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", rec]))
    R = read_frames(rec, 0, rec_dur)
    rh, rw = R[0].shape[:2]

    # tiles, from the last frame (everything is settled there); the volume slider is the tallest tile on the right
    mask, cnts = tile_mask(R[-1])
    bx = [cv2.boundingRect(c) for c in cnts]
    ch = np.median([b[3] for b in bx if 0.85 < b[3] / b[2] < 1.15])
    cnts = [c for c, b in zip(cnts, bx) if b[3] >= 0.5 * ch]          # status-bar bits (battery, recording pill) are short
    mask = np.zeros_like(mask); cv2.drawContours(mask, cnts, -1, 255, -1)
    boxes = sorted([cv2.boundingRect(c) for c in cnts], key=lambda b: (b[1], b[0]))
    top = min(b[1] for b in boxes)
    sliders = [b for b in boxes if b[3] > 1.6 * b[2]]
    vol_box = max(sliders, key=lambda b: b[0]) if sliders else None
    # rows of tiles: group by top edge; keep the first `rows` rows (count small circles per row)
    circle_h = np.median([b[3] for b in boxes if 0.85 < b[3] / b[2] < 1.15])
    row_tops = []
    for b in boxes:
        if not any(abs(b[1] - t) < circle_h * 0.4 for t in row_tops):
            row_tops.append(b[1])
    row_tops.sort()
    last_row = row_tops[min(len(row_tops), int(pan["rows"])) - 1]          # rows by top edge: tiles, circles+sliders, Focus pill, next circles
    kept = [c for c, b in zip(cnts, [cv2.boundingRect(c) for c in cnts]) if b[1] <= last_row + 2]
    keep_mask = np.zeros_like(mask)
    cv2.drawContours(keep_mask, kept, -1, 255, -1)
    kb = [cv2.boundingRect(c) for c in kept]
    gx0, gy0 = min(b[0] for b in kb), min(b[1] for b in kb)
    gx1, gy1 = max(b[0] + b[2] for b in kb), max(b[1] + b[3] for b in kb)
    # the page icons to the right of the grid (heart, music, antenna) belong to the panel too
    cx0, cy0, cx1, cy1 = max(0, gx0 - 12), max(0, gy0 - 12), min(rw, gx1 + int((gx1 - gx0) * 0.12)), min(rh, gy1 + 12)
    s = pan["width"] * W / (gx1 - gx0)
    ow, oh = int(round((cx1 - cx0) * s)), int(round((cy1 - cy0) * s))
    ox, oy = int(round(pan["x"] * W - (gx0 - cx0) * s)), int(round(pan["y"] * H - (gy0 - cy0) * s))

    # Frames where the panel is as it settles (diff vs the last frame, on the top row of tiles) vs. a Focus menu or a
    # transition. The volume slider and Now Playing are read/filled on settled frames only.
    top_row = lambda f: cv2.resize(f[gy0:gy0 + (gy1 - gy0) // 3, gx0:gx1], (130, 60), interpolation=cv2.INTER_AREA).astype(np.float32)
    ref_row = top_row(R[-1])
    diff = np.array([np.abs(top_row(f) - ref_row).mean() for f in R])
    settled = diff < 6
    menu_items = int(P.get("menu_items", 4))   # Focus modes shown when the menu is open (the rest are often personal names)
    per_frame = {}                              # frame -> (keep mask, background) for Focus-menu frames
    for i in np.where(~settled)[0]:
        fm, fc = tile_mask(R[i])
        fb = [cv2.boundingRect(c) for c in fc]
        pills = sorted([(b, c) for b, c in zip(fb, fc) if b[2] > 0.7 * (gx1 - gx0) and b[1] >= cy0 and b[1] + b[3] <= cy1], key=lambda x: x[0][1])
        if len(pills) >= 2:
            km = np.zeros_like(fm); cv2.drawContours(km, [c for _, c in pills[:menu_items]], -1, 255, -1)
            per_frame[int(i)] = (km, background(R[i], fm))
    print(f"recording: {settled.sum()} settled frames, {len(per_frame)} Focus-menu frames, {len(R) - settled.sum() - len(per_frame)} in transition")

    # Now Playing: if the recording was made with nothing playing, fill the tile with the song (cover, title, artist, pause)
    song_meta = P.get("song", {})
    if song_meta.get("title") and P.get("fill_now_playing", True):
        first_row = [b for b in boxes if abs(b[1] - top) < 30]
        np_box = max(first_row, key=lambda b: b[0])
        cov = cover_image({**song_meta, "cover": rel(song_meta["cover"]) if song_meta.get("cover") and not song_meta["cover"].startswith("http") else song_meta.get("cover")}, out)
        R = [now_playing(f, np_box, cov, song_meta["title"], song_meta.get("artist", ""), song_meta.get("explicit", False)) if i not in per_frame and diff[i] < 30 else f
             for i, f in enumerate(R)]
    bg = background(R[-1], mask)
    vol = np.zeros(len(R))
    if vol_box:
        idx = np.where(settled)[0]
        vs = slider_curve([R[i] for i in idx], (vol_box[0] + 10, vol_box[1] + 10, vol_box[0] + vol_box[2] - 10, vol_box[1] + vol_box[3] - 10))
        last = 0.0
        for i in range(len(R)):                 # menu / transition frames hold the last settled reading
            if settled[i]: last = vs[np.searchsorted(idx, i)]
            vol[i] = last
    t_full = (int(np.argmax(vol >= 0.98)) if (vol >= 0.98).any() else len(R) - 1) / FPS
    t_start = (int(np.argmax(vol > 0.02)) if (vol > 0.02).any() else 0) / FPS
    hold_dur = min(rec_dur, t_full + float(P.get("tail", 0.55)))
    print(f"panel {gx1 - gx0}x{gy1 - gy0}px in the recording -> scale {s:.3f}; volume rises {t_start:.2f}-{t_full:.2f}s; cut at {hold_dur:.2f}s")

    def crop_scaled(img, interp=cv2.INTER_AREA):
        return cv2.resize(img[cy0:cy1, cx0:cx1], (ow, oh), interpolation=interp)

    bg_c = crop_scaled(bg.astype(np.float32))
    m_c = crop_scaled(keep_mask.astype(np.float32) / 255)[..., None]
    m_c = cv2.GaussianBlur(m_c, (0, 0), 0.8)[..., None] if m_c.ndim == 2 else cv2.GaussianBlur(m_c[..., 0], (0, 0), 0.8)[..., None]
    side = np.zeros((oh, ow, 1), np.float32)            # page icons right of the grid: opaque only, no glass
    side[:, int((gx1 - cx0) * s):] = 1

    pf_c = {}
    def composite(foot, recf, fade=1.0, i=None):
        f = foot.astype(np.float32)
        mc, bgc = m_c, bg_c
        if i in per_frame:
            if i not in pf_c:
                km, fb = per_frame[i]
                pm = crop_scaled(km.astype(np.float32) / 255)
                pf_c[i] = (cv2.GaussianBlur(pm, (0, 0), 0.8)[..., None], crop_scaled(fb.astype(np.float32)))
            mc, bgc = pf_c[i]
        x0, y0 = max(ox, 0), max(oy, 0)
        x1, y1 = min(ox + ow, W), min(oy + oh, H)
        region = f[y0:y1, x0:x1]
        sl = (slice(y0 - oy, y1 - oy), slice(x0 - ox, x1 - ox))
        rc = crop_scaled(recf.astype(np.float32))[sl]
        d = rc - bgc[sl]
        dl = np.abs(d).mean(axis=2, keepdims=True)
        m = mc[sl]
        frost = cv2.GaussianBlur(region, (0, 0), 2.2) * 0.82           # footage seen through the glass
        glass = frost * 0.45 + rc * 0.55                                # the recorded glass tint over it
        w = np.clip((dl - 22) / 45, 0, 1)                               # icons, white fills, coloured buttons: opaque
        inside = glass * (1 - w) + rc * w
        outside = region * (1 - w * side[sl]) + rc * (w * side[sl])
        res = inside * m + outside * (1 - m)
        f[y0:y1, x0:x1] = region * (1 - fade) + res * fade
        return np.clip(f, 0, 255).astype(np.uint8)

    hold = P["hold"]
    if a.stills:
        for t in [float(x) for x in a.stills.split(",")]:
            i = min(int(t * FPS), len(R) - 1)
            fo = read_frames(rel(hold["src"]), hold["in"] + t, 1 / FPS, (W, H))[0]
            cv2.imwrite(str(out / f"still_{t}.jpg"), composite(fo, R[i], i=i), [cv2.IMWRITE_JPEG_QUALITY, 92])
            print(out / f"still_{t}.jpg")
        return

    # ---- song: the drop lands on the cut ----
    song = rel(P["song"]["file"])
    drop = float(P["song"]["drop"])
    s0 = drop - hold_dur
    if s0 < 0:
        sys.exit(f"song.drop has to be at least {hold_dur:.2f}s into the song")
    after = float(P.get("after", 8.0))
    total = hold_dur + after
    beats = [b - s0 for b in beats_for(song) if hold_dur - 0.02 <= b - s0 <= total + 0.01]
    if not beats or abs(beats[0] - hold_dur) > 0.15:
        beats = [hold_dur] + beats
    step, burst = int(P.get("beats_per_cut", 2)), int(P.get("burst", 0))
    cuts, i = [], 0
    while i < len(beats):
        cuts.append(beats[i])
        i += 1 if len(cuts) <= burst else step
    cuts = [c for c in cuts if c < total - 0.25] + [total]
    clips = P.get("clips", [])
    if len(clips) < len(cuts) - 1:
        sys.exit(f"need {len(cuts) - 1} montage clips, plan has {len(clips)}")

    silent = out / f"{name}-upload.mp4"
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS),
                            "-i", "-", "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-pix_fmt", "yuv420p",
                            "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart",
                            str(silent)], stdin=subprocess.PIPE)
    hf = read_frames(rel(hold["src"]), hold["in"], hold_dur, (W, H))
    for i, fo in enumerate(hf):
        fade = min(1.0, (i + 1) / 6)                        # the panel settles in over 0.2 s
        enc.stdin.write(composite(fo, R[min(i, len(R) - 1)], fade, i=min(i, len(R) - 1)).tobytes())
    for k, (c0, c1) in enumerate(zip(cuts, cuts[1:])):
        n = int(round(c1 * FPS)) - int(round(c0 * FPS))
        for fo in read_frames(rel(clips[k]["src"]), clips[k]["in"], n / FPS, (W, H))[:n]:
            enc.stdin.write(fo.tobytes())
    enc.stdin.close(); enc.wait()

    # ---- sound follows the slider: muffled and lower until the swipe, open and full once it tops out ----
    seg, muf = out / "song.wav", out / "song_muffled.wav"
    sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{s0}", "-t", f"{total}", "-i", song, "-ac", "2", "-ar", "48000", str(seg)])
    sh(["ffmpeg", "-v", "error", "-y", "-i", str(seg), "-af", "lowpass=f=520,lowpass=f=520,volume=2.2", str(muf)])
    rd = lambda p: np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-f", "f32le", "-ac", "2", "-ar", "48000", "-"],
                                                capture_output=True, check=True).stdout, np.float32).reshape(-1, 2)
    c, mu = rd(seg), rd(muf)
    n = min(len(c), len(mu))
    t = np.arange(n) / 48000
    kv = np.interp(t, np.arange(len(vol)) / FPS, vol, right=1.0)
    kv[t >= hold_dur] = 1.0
    k = ease(kv)[:, None]
    level = 10 ** ((-5 + 5 * k) / 20)
    mix = np.clip((mu[:n] * (1 - k) + c[:n] * k) * level * np.clip((total - t) / 0.25, 0, 1)[:, None], -1, 1)
    raw = out / "mix.f32"
    mix.astype(np.float32).tofile(raw)
    final = out / f"{name}.mp4"
    sh(["ffmpeg", "-v", "error", "-y", "-i", str(silent), "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", str(raw),
        "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", str(final)])
    print(final, f"{total:.2f}s, {len(cuts) - 1} cuts")
    print(silent, f"(picture only: to post with Instagram's own sound, start the song at {s0:.2f}s)")


if __name__ == "__main__":
    main()
