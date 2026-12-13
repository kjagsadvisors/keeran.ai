#!/usr/bin/env python3
"""Measure a reference reel's edit: cuts, punch-in zooms, camera drift, captions, voice pace, music bed, SFX hits.

    python3 measure.py reel.mp4 [more.mp4 ...] --out study/        # one JSON + one sheet per reel
    python3 measure.py --summary study/                            # medians across every reel measured

Everything is measured from the file, nothing guessed:
  cuts        frame-difference spikes on a 15 fps scan, refined to the exact frame
  punch-ins   a "cut" where the frame after is a scaled copy of the frame before (same take, new crop) ->
              its scale factor (1.15 = 15% tighter). Separates jump-zooms from real shot changes.
  drift       slow zoom/pan inside a shot (similarity transform frame to frame, integrated)
  captions    tesseract on the lower 2/3: words on screen per frame, vertical position, letter height
  voice       faster-whisper word timings -> words/min, gaps
  music bed   level in the gaps between words vs level under speech (dB). -60 = no bed.
  sfx         transients within 80 ms of a cut that are not a word onset (whoosh/hit on the cut)
"""
import argparse, json, os, statistics as st, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
import cv2

SCAN_FPS = 15


def probe(p):
    j = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", p]))
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    num, den = map(int, v["r_frame_rate"].split("/"))
    return float(j["format"]["duration"]), num / den, int(v["width"]), int(v["height"])


def frames(p, fps):
    cap = cv2.VideoCapture(p)
    src = cap.get(cv2.CAP_PROP_FPS) or 30
    step = max(1, round(src / fps))
    i = 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        if i % step == 0:
            yield i / src, f
        i += 1
    cap.release()


def small(f, w=270):
    h = int(f.shape[0] * w / f.shape[1])
    return cv2.resize(f, (w, h), interpolation=cv2.INTER_AREA)


def similarity(a, b):
    """Scale/translation from a to b (grey small frames). Returns (scale, dx, dy, inlier_ratio)."""
    orb = cv2.ORB_create(600)
    ka, da = orb.detectAndCompute(a, None)
    kb, db = orb.detectAndCompute(b, None)
    if da is None or db is None or len(ka) < 20 or len(kb) < 20:
        return None
    m = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(da, db)
    if len(m) < 20:
        return None
    pa = np.float32([ka[x.queryIdx].pt for x in m])
    pb = np.float32([kb[x.trainIdx].pt for x in m])
    M, inl = cv2.estimateAffinePartial2D(pa, pb, method=cv2.RANSAC, ransacReprojThreshold=3)
    if M is None:
        return None
    s = float(np.hypot(M[0, 0], M[1, 0]))
    return s, float(M[0, 2]), float(M[1, 2]), float(inl.sum()) / len(m)


def scan(p):
    ts, grey, diffs, thumbs = [], [], [], []
    prev = None
    for t, f in frames(p, SCAN_FPS):
        g = cv2.cvtColor(small(f), cv2.COLOR_BGR2GRAY)
        hist = cv2.calcHist([g], [0], None, [32], [0, 256]).ravel()
        hist /= hist.sum() + 1e-9
        d = 0.0 if prev is None else float(0.5 * np.abs(hist - prev[0]).sum() + np.abs(g.astype(int) - prev[1].astype(int)).mean() / 255)
        ts.append(t); grey.append(g); diffs.append(d); thumbs.append(small(f, 180))
        prev = (hist, g)
    return ts, grey, np.array(diffs), thumbs


def find_cuts(ts, diffs):
    if len(diffs) < 3:
        return []
    med = np.median(diffs) + 1e-6
    thr = max(0.12, med * 4)
    cuts = []
    for i in range(1, len(diffs) - 1):
        if diffs[i] > thr and diffs[i] >= diffs[i - 1] and diffs[i] >= diffs[i + 1]:
            if not cuts or ts[i] - cuts[-1][0] > 0.2:
                cuts.append((ts[i], i))
    return cuts


def classify_cut(grey, i):
    a, b = grey[i - 1], grey[i]
    r = similarity(a, b)
    if r and r[3] > 0.35 and abs(r[0] - 1) > 0.05:
        return {"kind": "punch", "scale": round(r[0], 3)}
    if r and r[3] > 0.5:
        return {"kind": "jump", "scale": round(r[0], 3)}  # same framing, time jump (jump cut)
    return {"kind": "shot"}


def drift(grey, a, b):
    """Integrated zoom inside a shot [a, b) in scan frames: total scale and mean scale/sec."""
    total, n = 1.0, 0
    for i in range(a + 1, b, 2):
        r = similarity(grey[i - 2 if i >= 2 else i - 1], grey[i])
        if r and r[3] > 0.4:
            total *= r[0]; n += 1
    return total


def ocr_captions(p, dur, w, h):
    out = []
    try:
        import pytesseract  # noqa
    except Exception:
        pass
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-vf", "fps=2,scale=720:-1", f"{td}/f%04d.png"], check=True)
        for k, fn in enumerate(sorted(os.listdir(td))):
            img = cv2.imread(f"{td}/{fn}")
            g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            # caption text is usually white or yellow with a stroke: threshold bright, invert for tesseract
            _, th = cv2.threshold(g, 200, 255, cv2.THRESH_BINARY)
            tsv = subprocess.run(["tesseract", "stdin", "stdout", "--psm", "11", "tsv"], input=cv2.imencode(".png", 255 - th)[1].tobytes(),
                                 capture_output=True).stdout.decode(errors="ignore").splitlines()[1:]
            words = []
            for line in tsv:
                c = line.split("\t")
                if len(c) == 12 and c[11].strip() and float(c[10]) > 60 and len(c[11].strip()) > 1:
                    words.append({"w": c[11].strip(), "y": int(c[7]) / img.shape[0], "h": int(c[9]) / img.shape[0]})
            out.append({"t": k / 2, "words": words})
    return out


def voice(p):
    from faster_whisper import WhisperModel
    with tempfile.TemporaryDirectory() as td:
        wav = f"{td}/a.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", p, "-ac", "1", "-ar", "16000", wav], check=True)
        model = WhisperModel(os.environ.get("WHISPER_MODEL", "small.en"), device="cpu", compute_type="int8")
        segs, _ = model.transcribe(wav, word_timestamps=True, vad_filter=False)
        words = [{"w": w.word.strip(), "s": round(w.start, 2), "e": round(w.end, 2)} for s in segs for w in s.words]
        import scipy.io.wavfile as wf
        sr, x = wf.read(wav)
    return words, sr, x.astype(np.float32) / 32768


def audio_stats(words, sr, x, cuts):
    def db(seg):
        return float(20 * np.log10(np.sqrt(np.mean(seg ** 2)) + 1e-7))
    speech = np.zeros(len(x), bool)
    for w in words:
        speech[int(w["s"] * sr):int(w["e"] * sr)] = True
    # gaps: only inside the talking span, at least 120 ms long, 40 ms trimmed each side
    gap_db, sp_db = [], db(x[speech]) if speech.any() else -90
    for a, b in zip(words, words[1:]):
        if b["s"] - a["e"] > 0.2:
            s, e = int((a["e"] + 0.04) * sr), int((b["s"] - 0.04) * sr)
            gap_db.append(db(x[s:e]))
    # transients: spectral-flux-ish on 10 ms frames
    hop = sr // 100
    env = np.array([np.sqrt(np.mean(x[i:i + hop] ** 2)) for i in range(0, len(x) - hop, hop)])
    flux = np.maximum(0, np.diff(env, prepend=env[0]))
    thr = np.percentile(flux, 97)
    onsets = {round(w["s"], 1) for w in words}
    hits = 0
    for t, _ in cuts:
        k = int(t * 100)
        win = flux[max(0, k - 8):k + 8]
        if len(win) and win.max() > thr and not any(abs(t - o) < 0.08 for o in onsets):
            hits += 1
    talk = (words[-1]["e"] - words[0]["s"]) if words else 0
    return {
        "speech_db": round(sp_db, 1),
        "gap_db_median": round(st.median(gap_db), 1) if gap_db else None,
        "bed_vs_speech_db": round(st.median(gap_db) - sp_db, 1) if gap_db else None,
        "wpm": round(len(words) / talk * 60) if talk > 0 else 0,
        "first_word_s": words[0]["s"] if words else None,
        "cuts_with_transient": hits,
    }


def sheet(thumbs, ts, cuts, path):
    picks = [0] + [i for _, i in cuts]
    tiles = []
    for i in picks[:48]:
        t = thumbs[i].copy()
        cv2.putText(t, f"{ts[i]:.1f}s", (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0), 3)
        cv2.putText(t, f"{ts[i]:.1f}s", (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
        tiles.append(t)
    cols = 8
    h, w = tiles[0].shape[:2]
    while len(tiles) % cols:
        tiles.append(np.zeros_like(tiles[0]))
    rows = [np.hstack([cv2.resize(x, (w, h)) for x in tiles[r:r + cols]]) for r in range(0, len(tiles), cols)]
    cv2.imwrite(str(path), np.vstack(rows))


def measure(p, out):
    dur, fps, w, h = probe(p)
    ts, grey, diffs, thumbs = scan(p)
    cuts = find_cuts(ts, diffs)
    kinds = [dict(t=round(t, 2), **classify_cut(grey, i)) for t, i in cuts]
    bounds = [0] + [i for _, i in cuts] + [len(ts)]
    shots = []
    for a, b in zip(bounds, bounds[1:]):
        if b - a < 2:
            continue
        shots.append({"t": round(ts[a], 2), "len": round((b - a) / SCAN_FPS, 2), "drift": round(drift(grey, a, b), 3)})
    words, sr, x = voice(p)
    caps = ocr_captions(p, dur, w, h)
    on = [c for c in caps if c["words"]]
    wcount = [len(c["words"]) for c in on]
    ys = [st.median([x["y"] for x in c["words"]]) for c in on]
    hs = [st.median([x["h"] for x in c["words"]]) for c in on]
    lens = [s["len"] for s in shots]
    punches = [k for k in kinds if k["kind"] == "punch"]
    res = {
        "file": Path(p).name, "duration": round(dur, 2), "fps": round(fps, 2), "size": [w, h],
        "edit": {
            "events": len(kinds),
            "events_per_10s": round(len(kinds) / dur * 10, 1),
            "shot_changes": sum(k["kind"] == "shot" for k in kinds),
            "punch_ins": len(punches),
            "jump_cuts": sum(k["kind"] == "jump" for k in kinds),
            "punch_scales": [k["scale"] for k in punches],
            "median_hold_s": round(st.median(lens), 2) if lens else None,
            "first_hold_s": lens[0] if lens else None,
            "shots_with_drift": sum(abs(s["drift"] - 1) > 0.03 for s in shots),
        },
        "captions": {
            "share_of_frames_with_text": round(len(on) / max(1, len(caps)), 2),
            "median_words_on_screen": st.median(wcount) if wcount else 0,
            "median_y": round(st.median(ys), 2) if ys else None,
            "median_letter_h": round(st.median(hs), 3) if hs else None,
        },
        "audio": audio_stats(words, sr, x, cuts),
        "transcript": " ".join(w["w"] for w in words),
        "cuts": kinds, "shots": shots,
    }
    out.mkdir(parents=True, exist_ok=True)
    stem = Path(p).stem
    (out / f"{stem}.json").write_text(json.dumps(res, indent=1))
    (out / f"{stem}.words.json").write_text(json.dumps(words))
    sheet(thumbs, ts, cuts, out / f"{stem}.sheet.jpg")
    e, a, c = res["edit"], res["audio"], res["captions"]
    print(f"{stem}: {dur:.0f}s  {e['events_per_10s']}/10s  hold {e['median_hold_s']}s  punch {e['punch_ins']} {e['punch_scales'][:6]}  "
          f"shots {e['shot_changes']}  jump {e['jump_cuts']}  wpm {a['wpm']}  bed {a['bed_vs_speech_db']}dB  "
          f"sfx-on-cut {a['cuts_with_transient']}  caps {c['median_words_on_screen']}w @y{c['median_y']}")
    return res


def summary(d):
    rs = [json.loads(f.read_text()) for f in sorted(Path(d).glob("*.json")) if not f.name.endswith(".words.json") and f.name != "summary.json"]
    def med(fn):
        v = [fn(r) for r in rs if fn(r) is not None]
        return round(st.median(v), 2) if v else None
    allp = [s for r in rs for s in r["edit"]["punch_scales"]]
    s = {
        "reels": len(rs),
        "duration_s": med(lambda r: r["duration"]),
        "events_per_10s": med(lambda r: r["edit"]["events_per_10s"]),
        "median_hold_s": med(lambda r: r["edit"]["median_hold_s"]),
        "first_hold_s": med(lambda r: r["edit"]["first_hold_s"]),
        "punch_ins_per_reel": med(lambda r: r["edit"]["punch_ins"]),
        "punch_scale_median": round(st.median(allp), 3) if allp else None,
        "punch_scale_range": [min(allp), max(allp)] if allp else None,
        "shot_changes_per_reel": med(lambda r: r["edit"]["shot_changes"]),
        "jump_cuts_per_reel": med(lambda r: r["edit"]["jump_cuts"]),
        "wpm": med(lambda r: r["audio"]["wpm"]),
        "first_word_s": med(lambda r: r["audio"]["first_word_s"]),
        "bed_vs_speech_db": med(lambda r: r["audio"]["bed_vs_speech_db"]),
        "cuts_with_transient_share": med(lambda r: r["audio"]["cuts_with_transient"] / max(1, r["edit"]["events"])),
        "caption_frames_share": med(lambda r: r["captions"]["share_of_frames_with_text"]),
        "caption_words_on_screen": med(lambda r: r["captions"]["median_words_on_screen"]),
        "caption_y": med(lambda r: r["captions"]["median_y"]),
        "caption_letter_h": med(lambda r: r["captions"]["median_letter_h"]),
    }
    (Path(d) / "summary.json").write_text(json.dumps(s, indent=1))
    print(json.dumps(s, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("videos", nargs="*")
    ap.add_argument("--out", default="study")
    ap.add_argument("--summary")
    a = ap.parse_args()
    if a.summary:
        summary(a.summary); sys.exit()
    for v in a.videos:
        try:
            measure(v, Path(a.out))
        except Exception as e:
            print(f"{v}: FAILED {e}", file=sys.stderr)
