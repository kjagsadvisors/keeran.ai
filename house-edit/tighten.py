#!/usr/bin/env python3
"""Rough take windows -> exact speech spans (SKILL.md Lessons: 20 ms energy map, cut at -33 dB,
50 ms before / 60 ms after, split at internal pauses over 220 ms).

  python3 tighten.py proj/   reads proj/windows.json {"windows": [[s,e],...]} -> writes spans into proj/keep.json
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np

proj = Path(sys.argv[1])
raw = json.loads((proj / "project.json").read_text())["raw"]
W = json.loads((proj / "windows.json").read_text())
TH, PRE, POST, GAP = W.get("db", -33), 0.05, 0.06, W.get("gap", 0.22)
wav = proj / "a16k.raw"
if not wav.exists():
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw, "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-f", "s16le", str(wav)], check=True)
x = np.fromfile(wav, np.int16).astype(np.float32) / 32768
hop = 320
n = len(x) // hop
db = 20 * np.log10(np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9)
print(f"noise floor ~{np.percentile(db,10):.1f} dB, speech ~{np.percentile(db,90):.1f} dB", file=sys.stderr)
spans = []
for s, e in W["windows"]:
    a, b = int(s * 50), int(e * 50)
    on = db[a:b] > TH
    segs, i = [], 0
    while i < len(on):
        if on[i]:
            j = i
            while j < len(on) and on[j]: j += 1
            segs.append([i, j]); i = j
        else: i += 1
    merged = []
    for g in segs:
        if merged and (g[0] - merged[-1][1]) * 0.02 < GAP: merged[-1][1] = g[1]
        else: merged.append(g)
    merged = [g for g in merged if (g[1] - g[0]) * 0.02 >= 0.08]
    for g in merged:
        spans.append([round(max(s, (a + g[0]) * 0.02 - PRE), 3), round(min(e, (a + g[1]) * 0.02 + POST), 3)])
    print(f"[{s}-{e}] -> " + " ".join(f"{p[0]:.2f}-{p[1]:.2f}" for p in spans[-len(merged):]), file=sys.stderr)
K = json.loads((proj / "keep.json").read_text()) if (proj / "keep.json").exists() else {}
K.update({k: v for k, v in W.items() if k not in ("windows", "db", "gap")})
K["spans"] = spans
(proj / "keep.json").write_text(json.dumps(K, indent=1))
print(f"{len(spans)} spans, {sum(e-s for s,e in spans):.1f}s of speech")
