#!/usr/bin/env python3
"""house-edit: a raw talking-head take -> a finished 9:16 reel in the house style (see SKILL.md).

  python3 house_edit.py words  raw.mov proj/            transcript with word times + numbered phrases (phrases.md)
  python3 house_edit.py cut    proj/                     apply proj/keep.json -> proj/cut.mp4 (tight jump cuts), re-transcribe
  python3 house_edit.py prep   proj/                     1080x1920 frames + speaker cut-out + head track (link-edit's prep)
  python3 house_edit.py auto   proj/                     draft proj/edit.json: captions, punch-ins, grade (you add cards/depth/cta)
  python3 house_edit.py check  proj/                     lint the plan against the house rules
  python3 house_edit.py mix    proj/ [--music f.m4a --music-start 31.5]     voice + bed + sfx -> proj/mix.wav
  python3 house_edit.py render proj/ [--half] [--still 1,4.2]               -> proj/out/edit.mp4
  python3 house_edit.py sheet  proj/out/edit.mp4         contact sheet (one frame per second) for review

Every number in here comes from STYLE.md (measured from top talking-head reels; the finish is credited to @viashaan).
"""
import argparse, json, os, re, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
LINK_EDIT = HERE.parent / "link-edit" / "link_edit.py"
SFX = HERE / "sfx"

# --- house numbers (STYLE.md) ---
GAP_KEEP = 0.10          # silence left between kept phrases (s): breath-free
PAD_IN, PAD_OUT = 0.04, 0.08
CAP_MAX_WORDS = 3
CAP_BREAK_GAP = 0.22     # a pause this long starts a new caption group
PUNCH_EVERY = (2.6, 4.5) # seconds between punch-ins on talking stretches
PUNCH_SCALES = [1.0, 1.18, 1.0, 1.28]
BED_DB = -21             # music bed level vs voice (dB) under speech
SFX_DB = -14


def sh(cmd, **kw):
    return subprocess.run(cmd, check=True, **kw)


def transcribe(media, model="medium.en"):
    from faster_whisper import WhisperModel
    with tempfile.TemporaryDirectory() as td:
        wav = f"{td}/a.wav"
        sh(["ffmpeg", "-v", "error", "-y", "-i", str(media), "-ac", "1", "-ar", "16000", wav])
        m = WhisperModel(os.environ.get("WHISPER_MODEL", model), device="cpu", compute_type="int8")
        segs, _ = m.transcribe(wav, word_timestamps=True, vad_filter=True)
        return [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)} for s in segs for w in s.words]


def phrases(words, gap=0.35):
    out, cur = [], []
    for w in words:
        if cur and (w["s"] - cur[-1]["e"] > gap or re.search(r"[.?!]$", cur[-1]["w"])):
            out.append(cur); cur = []
        cur.append(w)
    if cur:
        out.append(cur)
    return out


def cmd_words(a):
    proj = Path(a.proj); proj.mkdir(parents=True, exist_ok=True)
    words = transcribe(a.raw)
    (proj / "raw.words.json").write_text(json.dumps(words))
    ph = phrases(words)
    lines = [f"P{i+1:03d} [{p[0]['s']:.2f}-{p[-1]['e']:.2f}] {' '.join(w['w'] for w in p)}" for i, p in enumerate(ph)]
    (proj / "phrases.md").write_text("\n".join(lines) + "\n")
    (proj / "project.json").write_text(json.dumps({"raw": str(Path(a.raw).resolve())}, indent=1))
    print("\n".join(lines))
    print(f"\n-> {proj/'phrases.md'}  ({len(ph)} phrases). Write {proj/'keep.json'}: "
          '{"keep": ["P001-P004", "P007", ...]}  (last clean take of each line)', file=sys.stderr)


def expand(ids, n):
    keep = []
    for x in ids:
        m = re.fullmatch(r"P(\d+)(?:-P(\d+))?", x.strip())
        a_, b_ = int(m.group(1)), int(m.group(2) or m.group(1))
        keep += list(range(a_, b_ + 1))
    return [k for k in keep if 1 <= k <= n]


def cmd_cut(a):
    """keep.json: {"keep": ["P001-P004"]} (phrase ids) or {"spans": [[s, e], ...]} (exact source seconds, for word-level
    picks). Optional "vf": a filter chain run on the source before scaling (e.g. the S-Log3 LUT from tools/color.py)."""
    proj = Path(a.proj)
    raw = json.loads((proj / "project.json").read_text())["raw"]
    K = json.loads((proj / "keep.json").read_text())
    if K.get("spans"):
        spans = [list(x) for x in K["spans"]]
    else:
        words = json.loads((proj / "raw.words.json").read_text())
        ph = phrases(words)
        spans = []
        for k in expand(K["keep"], len(ph)):
            p = ph[k - 1]
            s, e = max(0, p[0]["s"] - PAD_IN), p[-1]["e"] + PAD_OUT
            if spans and s - spans[-1][1] < GAP_KEEP:
                spans[-1][1] = e
            else:
                spans.append([s, e])
    pre = (K["vf"] + ",") if K.get("vf") else ""
    fps = K.get("fps", 30)
    # Overlapped joins. Each take's audio crossfades X s into the next,
    # and the picture switches J s after the next take's audio starts (J-cut: you hear the line, then see it).
    X, J = K.get("overlap", 0.0), K.get("jcut", 0.0)
    n = len(spans)
    lens = [e - s for s, e in spans]
    starts = [0.0]
    for L in lens[:-1]:
        starts.append(starts[-1] + L - X)
    v, au = [], []
    for i, (s, e) in enumerate(spans):
        vin = s + (J if i > 0 else 0.0)
        vout = s + (starts[i + 1] + J - starts[i]) if i < n - 1 else e
        v.append(f"[0:v]trim={vin:.3f}:{vout:.3f},setpts=PTS-STARTPTS[v{i}]")
        au.append(f"[0:a]atrim={s:.3f}:{e:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.015,afade=t=out:st={max(0, lens[i]-0.015):.3f}:d=0.015[a{i}]")
    if X > 0 and n > 1:
        chain, last = [], "a0"
        for i in range(1, n):
            lab = f"x{i}" if i < n - 1 else "a"
            chain.append(f"[{last}][a{i}]acrossfade=d={X:.3f}:c1=tri:c2=tri[{lab}]")
            last = lab
        amix = ";".join(chain)
    else:
        amix = "".join(f"[a{i}]" for i in range(n)) + f"concat=n={n}:v=0:a=1[a]"
    fg = ";".join(v + au) + ";" + "".join(f"[v{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=0[vc];" + amix + ";" + \
        f"[vc]{pre}scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,fps={fps},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]"
    out = proj / "cut.mp4"
    sh(["ffmpeg", "-v", "error", "-y", "-i", raw, "-filter_complex", fg, "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-crf", "14", "-preset", "fast", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-color_range", "tv", "-c:a", "pcm_s16le", str(proj / "cut.mov")])
    os.replace(proj / "cut.mov", out.with_suffix(".mov"))
    sh(["ffmpeg", "-v", "error", "-y", "-i", str(out.with_suffix(".mov")), "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", str(out)])
    w2 = transcribe(out)
    (proj / "cut.words.json").write_text(json.dumps(w2))
    (proj / "cut.spans.json").write_text(json.dumps(spans))
    dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(out)]))
    print(f"{out}  {len(spans)} jump cuts, {dur:.1f}s")


def cmd_voice(a):
    """Master the cut's voice with Auphonic (voice-studio's auphonic.py, next to this skill) -> voice.auph.wav; mix uses it."""
    proj = Path(a.proj)
    proj = proj.resolve(); wav = proj / "voice.wav"
    sh(["ffmpeg", "-v", "error", "-y", "-i", str(proj / "cut.mp4"), "-vn", "-ac", "1", "-ar", "48000", str(wav)])
    auph = HERE.parent / "voice-studio" / "auphonic.py"
    if not auph.exists():
        sys.exit("voice needs the voice-studio skill next to this one (auphonic.py) and an Auphonic API key. "
                 "It's optional: skip it and mix uses the raw cut.")
    sh([sys.executable, str(auph), str(wav), "--loudness", "-16"] + (a.extra or []), cwd=str(proj))
    print(proj / "voice.auph.wav")


def cmd_prep(a):
    proj = Path(a.proj)
    sh([sys.executable, str(LINK_EDIT), "prep", str(proj / "cut.mp4"), str(proj / "work")])


def caption_groups(words):
    groups, cur = [], []
    for w in words:
        txt = w["w"].strip()
        if not txt:
            continue
        brk = cur and (len(cur) >= CAP_MAX_WORDS or w["s"] - cur[-1]["e"] > CAP_BREAK_GAP or re.search(r"[.?!,:;]$", cur[-1]["w"]))
        if brk:
            groups.append(cur); cur = []
        cur.append(w)
    if cur:
        groups.append(cur)
    out = []
    for i, g in enumerate(groups):
        end = groups[i + 1][0]["s"] if i + 1 < len(groups) else g[-1]["e"] + 0.3
        out.append({"t": round(g[0]["s"], 3), "e": round(min(end, g[-1]["e"] + 0.6), 3),
                    "words": [{"w": re.sub(r"[.,;:]$", "", x["w"])} for x in g]})
    return out


def punch_ins(words, groups):
    """Punch-ins land on caption-group starts (a new phrase), every 2.6-4.5 s, cycling 1.0/1.18/1.0/1.28."""
    zs, last, k = [], 0.0, 1
    for g in groups[1:]:
        gap = g["t"] - last
        if gap >= PUNCH_EVERY[0] and (gap >= PUNCH_EVERY[1] or g is not groups[-1]):
            zs.append({"t": g["t"], "s": PUNCH_SCALES[k % len(PUNCH_SCALES)]})
            last, k = g["t"], k + 1
    return zs


def cmd_auto(a):
    proj = Path(a.proj)
    words = json.loads((proj / "cut.words.json").read_text())
    groups = caption_groups(words)
    edit_p = proj / "edit.json"
    old = json.loads(edit_p.read_text()) if edit_p.exists() else {}
    plan = old.get("plan", {})
    plan.update({
        "grade": plan.get("grade") or {"warm": 0.35, "contrast": 1.05, "saturate": 0.96, "vignette": 0.28, "grain": 0.035},
        "accent": plan.get("accent", "#C15F3C"),
        "captions": {**{"off": True, "font": "pixel", "size": 46, "y": 0.665}, **{k: v for k, v in (plan.get("captions") or {}).items() if k != "groups"},
                     "groups": groups},
        "zooms": punch_ins(words, groups) if a.rezoom or "zooms" not in plan else plan["zooms"],
    })
    plan.setdefault("beats", [])
    plan.setdefault("sfx", [])
    edit_p.write_text(json.dumps({"work": "work", "plan": plan}, indent=1))
    print(f"{edit_p}: {len(groups)} caption groups (off: add captions in Edits or CapCut after export), {len(plan['zooms'])} punch-ins. Now write beats.md, then plan.beats.")


def cmd_check(a):
    proj = Path(a.proj)
    P = json.loads((proj / "edit.json").read_text())["plan"]
    words = json.loads((proj / "cut.words.json").read_text())
    dur = words[-1]["e"] + 0.2
    B = P.get("beats") or []
    issues = []
    # 1. something on screen almost all the time; never more than 2.5 s of bare face (the reference: ~6 s bare in 78 s)
    cover = sorted((b["t"], b.get("e", dur)) for b in B if b["type"] != "sticker")
    t, gaps, bare = 0.0, [], 0.0
    for s0, e0 in cover:
        if s0 - t > 0.05:
            gaps.append((t, s0)); bare += s0 - t
        t = max(t, e0)
    if dur - t > 0.05:
        gaps.append((t, dur)); bare += dur - t
    for g0, g1 in gaps:
        if g1 - g0 > 2.5:
            said = " ".join(w["w"] for w in words if g0 <= w["s"] < g1)
            issues.append(f"{g1-g0:.1f}s of bare face at {g0:.1f}-{g1:.1f}s while saying: \"{said}\"")
    if bare / dur > 0.2:
        issues.append(f"bare face {bare/dur:.0%} of the reel; the bar is under 10%")
    # 2. every visual changes or moves at least every 2 s (marks, cursor, scroll, counters, new items count)
    ev = sorted({round(x, 2) for b in B for x in [b["t"]] + [m["t"] for m in b.get("marks", [])] + [c["t"] for c in b.get("cursor", [])]
                 + [i.get("t", b["t"]) for i in b.get("items", []) if isinstance(i, dict)] + ([b["count"].get("t", b["t"])] if b.get("count") else [])
                 + [z["t"] for z in P.get("zooms", [])]
                 + [x / 2 for b in B if b.get("video") or b.get("scroll") for x in range(int(b["t"] * 2), int(b.get("e", dur) * 2))]})
    for x, y in zip([0.0] + ev, ev + [dur]):
        if y - x > 2.6:
            issues.append(f"nothing changes for {y-x:.1f}s ({x:.1f}-{y:.1f}s): add a highlight, cursor, scroll, counter or the next asset")
    # 3. proper nouns / numbers named without an asset on screen at that moment
    for w in words:
        tok = w["w"].strip(".,?!")
        if (tok[:1].isupper() and tok.lower() not in {"i", "i'll", "i'm", "so", "and", "then", "the", "it", "you", "comment", "first", "but", "now", "this"}) or re.search(r"\d", tok):
            if not any(b["t"] - 0.3 <= w["s"] <= b.get("e", dur) for b in B if b["type"] not in ("sticker",)):
                issues.append(f"'{tok}' at {w['s']:.1f}s has nothing on screen")
    # 4. house limits
    if sum(b["type"] == "depth" for b in B) + len(P.get("depth") or []) > 2:
        issues.append("more than 2 depth beats")
    if sum(b["type"] == "word" for b in B) > 6:
        issues.append("more than 6 big words: they stop meaning anything")
    for z in P.get("zooms") or []:
        if z["s"] > 1.4:
            issues.append(f"punch-in {z['s']} at {z['t']}s: cap 1.4")
    for b in B:
        for k in ("img", "src", "video"):
            if isinstance(b.get(k), str) and not (proj / b[k]).exists():
                issues.append(f"missing file {b[k]}")
        for it in b.get("items", []):
            src = it.get("src") if isinstance(it, dict) else it
            if isinstance(src, str) and src.startswith("assets") and not (proj / src).exists():
                issues.append(f"missing file {src}")
    if not any(b["type"] == "cta" for b in B) and not P.get("cta"):
        issues.append("no cta: every reel ends on one comment word")
    print("\n".join("- " + i for i in issues) if issues else "plan passes the house rules")


def cmd_mix(a):
    proj = Path(a.proj)
    P = json.loads((proj / "edit.json").read_text())["plan"]
    voice = proj / "cut.mp4"
    dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(voice)]))
    # sfx: explicit plan.sfx entries, plus automatic ones (depth swells, big words, cursor clicks, ticks, cta hit)
    events = list(P.get("sfx") or [])
    if not a.no_auto_sfx:
        last = -9
        for b in sorted(P.get("beats") or [], key=lambda b: b["t"]):
            ty = b["type"]
            if ty == "depth":
                events += [{"t": b["t"] - 0.25, "f": "riser_short", "db": -20}, {"t": b["t"], "f": "boom_soft", "db": -15}]
            elif ty == "cta":
                events.append({"t": b.get("wordT", b["t"] + 0.25), "f": "boom_soft", "db": -13})
            elif ty == "word":
                events.append({"t": b["t"], "f": "hit", "db": -17})
            elif ty in ("panel", "html", "stack", "teaser"):
                # Assets land silent (no swipe, pop or whoosh). Claude prompt screenshots get keystrokes as they land.
                if "claude-" in str(b.get("img", "")):
                    events.append({"t": b["t"] + 0.05, "f": "typing", "db": -17})
            # Every cursor click is a real recorded mouse click (press + release), up front in the mix
            # (sfx/click.wav, cut from a generated recording; the old synthetic one vanished on phone speakers).
            for c in b.get("cursor", []):
                if c.get("click"):
                    events.append({"t": c["t"], "f": "click", "db": P.get("click_db", -6)})  # outdoor/bright voice: raise to +2
            if ty in ("logos", "list"):
                for it in b.get("items", []):
                    if "t" in it:
                        events.append({"t": it["t"], "f": "tick", "db": -16})
            if ty == "html" and b.get("tick") and b.get("src"):
                ts = sorted({float(m.group(1)) for m in re.finditer(r'data-t="([\d.]+)"', (proj / b["src"]).read_text())})
                for x in [x for x in ts if x > b["t"] + 0.05][:4]:   # at most 4 ticks a card, or it reads as motion graphics
                    events.append({"t": x, "f": "tick", "db": -16})
    # Pops, swipes and whooshes sound cheap on phone speakers: they are not shipped, and any left in a plan are dropped.
    events = [e for e in events if (SFX / f"{e.get('f')}.wav").exists()]
    auph = proj / "voice.auph.wav"
    # raw_voice: the voice exactly as recorded (cut.mp4), no Auphonic and no processing; sfx and music still mixed in.
    inputs = ["-i", str(voice if P.get("raw_voice") or not auph.exists() else auph)]
    if P.get("raw_voice"):
        chains = ["[0:a]aformat=sample_rates=48000:channel_layouts=stereo[vox]"]
    elif P.get("mix_v2"):
        # Gentle chain for takes that clip at the source (mic held at the mouth): declip, de-ess and take 2.5 dB off
        # the top end; no second compressor on top of Auphonic.
        chains = ["[0:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=90,adeclip,deesser=i=0.3:m=0.5:f=0.5,"
                  "treble=g=-1.5:f=8000,volume=-3dB[vox]"]
    else:
        chains = ["[0:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=70,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,"
                  "loudnorm=I=-15:TP=-1.5:LRA=7[vox]"]
    mixins = ["[vox]"]
    idx = 1
    music = a.music or (P.get("music") or {}).get("file")
    if music:
        mstart = a.music_start if a.music_start is not None else (P.get("music") or {}).get("start", 0)
        mdb = (P.get("music") or {}).get("db", BED_DB)
        inputs += ["-stream_loop", "-1", "-ss", str(mstart), "-t", str(dur + 1), "-i", str(Path(music).resolve())]
        chains.append(f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume={mdb}dB,afade=t=in:d=0.4,"
                      f"afade=t=out:st={max(0, dur-1.2):.2f}:d=1.2[bedraw]")
        chains.append("[vox]asplit=2[vox][key]")
        chains.append("[bedraw][key]sidechaincompress=threshold=0.03:ratio=4:attack=30:release=350[bed]")
        mixins.append("[bed]"); idx += 1
    for ev in events:
        f = SFX / f"{ev['f']}.wav"
        if not f.exists() or ev["t"] < 0:
            continue
        inputs += ["-i", str(f)]
        ms = int(ev["t"] * 1000)
        chains.append(f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume={ev.get('db', SFX_DB)}dB,adelay={ms}|{ms}[s{idx}]")
        mixins.append(f"[s{idx}]"); idx += 1
    final = "alimiter=limit=0.89" if P.get("raw_voice") else ("loudnorm=I=-16:TP=-2:LRA=11" if P.get("mix_v2") else "alimiter=limit=0.89")
    chains.append("".join(mixins) + f"amix=inputs={len(mixins)}:normalize=0:duration=first,{final}[out]")
    out = proj / "mix.wav"
    sh(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(chains), "-map", "[out]", "-t", f"{dur:.3f}", str(out)])
    print(f"{out}  ({len(events)} sfx{', bed ' + Path(music).name if music else ', no music'})")


def resolve(proj):
    """edit.json -> edit.resolved.json: video panels become frame folders, html beats get their file inlined."""
    E = json.loads((proj / "edit.json").read_text())
    for b in E["plan"].get("beats", []):
        if b.get("video"):
            src = proj / b["video"]
            d = proj / "assets" / "_frames" / src.stem
            if not (d / "00001.jpg").exists() or d.stat().st_mtime < src.stat().st_mtime:
                d.mkdir(parents=True, exist_ok=True)
                ss = ["-ss", str(b.get("vstart", 0))]
                sh(["ffmpeg", "-v", "error", "-y", *ss, "-i", str(src), "-t", str(b["e"] - b["t"] + 0.2), "-vf",
                    f"fps=30,scale={b.get('vw', 1080)}:-2", "-q:v", "3", str(d / "%05d.jpg")])
            b["frames"] = str(d.relative_to(proj))
            b["nframes"] = len(list(d.glob("*.jpg")))
        if b.get("type") == "html" and b.get("src"):
            b["html"] = (proj / b["src"]).read_text()
    (proj / "edit.resolved.json").write_text(json.dumps(E))
    return proj / "edit.resolved.json"


def cmd_render(a):
    proj = Path(a.proj)
    node = ["node", str(HERE / "engine" / "render.mjs"), str(resolve(proj))]
    if a.still:
        sys.exit(subprocess.run(node + ["--still", a.still]).returncode)
    out = proj / "out" / ("edit.half.mp4" if a.half else "edit.mp4")
    mix = proj / "mix.wav"
    node += ["--out", str(out)] + (["--audio", str(mix)] if mix.exists() else []) + (["--half"] if a.half else [])
    sys.exit(subprocess.run(node).returncode)


def cmd_sheet(a):
    v = Path(a.video)
    out = v.with_suffix(".sheet.jpg")
    sh(["ffmpeg", "-v", "error", "-y", "-i", str(v), "-vf", "fps=1,scale=216:-1,tile=8x6", "-frames:v", "1", str(out)])
    print(out)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("words"); p.add_argument("raw"); p.add_argument("proj")
    for n in ("cut", "prep", "check"):
        sub.add_parser(n).add_argument("proj")
    p = sub.add_parser("auto"); p.add_argument("proj"); p.add_argument("--rezoom", action="store_true")
    p = sub.add_parser("voice"); p.add_argument("proj"); p.add_argument("extra", nargs="*")
    p = sub.add_parser("mix"); p.add_argument("proj"); p.add_argument("--music"); p.add_argument("--music-start", type=float)
    p.add_argument("--no-auto-sfx", action="store_true")
    p = sub.add_parser("render"); p.add_argument("proj"); p.add_argument("--half", action="store_true"); p.add_argument("--still")
    p = sub.add_parser("sheet"); p.add_argument("video")
    a = ap.parse_args()
    globals()["cmd_" + a.cmd](a)


if __name__ == "__main__":
    main()
