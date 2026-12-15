"""Render a local 1920×1080, full-speed, silent review from the same frame data."""

import html
import json
import shutil
import subprocess
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from media import streams
from PIL import Image, ImageDraw, ImageFont
from reader import COLS, FPS, TILE_H, TILE_W, frames

BG = "#080d13"
WHITE = "#f0f5f8"
MUTED = "#a7b8c7"
TEAL = "#73efdb"
GOLD = "#ffc57a"
LINE = "#26343f"
FONTS = Path("/System/Library/Fonts")


@lru_cache(maxsize=100)
def font(size, bold=False, mono=False):
    path = (
        FONTS / "Menlo.ttc"
        if mono
        else FONTS / "Supplemental" / ("Arial Bold.ttf" if bold else "Arial.ttf")
    )
    fallback = "DejaVuSansMono.ttf" if mono else ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf")
    for name in (str(path), fallback, "arialbd.ttf" if bold else "arial.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def label(draw, x, y, text, size=20, color=WHITE, align="lm", bold=False, mono=True):
    draw.text((x, y), text, fill=color, font=font(size, bold, mono), anchor=align)


def stamp(frame):
    return f"{frame // 1500:02d}:{frame // 25 % 60:02d}.{frame % 25 * 40:03d}"


def group_words(words):
    groups = []
    n = 0
    for w in words:
        if (
            not groups
            or len(groups[-1]) >= 6
            or n + len(w["text"]) > 30
            or w["start"] - groups[-1][-1]["end"] > 12
        ):
            groups.append([])
            n = 0
        groups[-1].append(w)
        n += len(w["text"]) + 1
    return groups


def subtitle(draw, groups, index):
    if not groups:
        label(draw, 960, 895, "No clear words detected", 54, MUTED, "mm", True, False)
        return
    group = next((g for g in groups if g[0]["start"] <= index < g[-1]["end"]), None)
    if group is None:
        return
    for size in range(80, 14, -2):
        face = font(size, True)
        lengths = [face.getlength(w["text"]) for w in group]
        width = sum(lengths) + len(group) * 28
        if width < 1790:
            break
    x = (1920 - width) / 2 + 14
    for w, L in zip(group, lengths):
        accent = GOLD if w["text"] == "[unclear]" or not w.get("repeat", True) else TEAL
        active = w["start"] <= index < w["end"]
        if active:
            draw.rounded_rectangle((x - 10, 889 - size * 0.67, x + L + 10, 889 + size * 0.72), 9, accent)
        else:
            draw.line((x, 889 + size * 0.72, x + L, 889 + size * 0.72), accent, 3)
        draw.text((x, 884), w["text"], font=face, fill=BG if active else WHITE, anchor="lm")
        x += L + 28


def static_layer(data):
    image = Image.new("RGB", (1920, 1080), BG)
    draw = ImageDraw.Draw(image)
    for i, height in enumerate((11, 25, 38, 20, 11)):
        draw.rounded_rectangle((55 + i * 9, 52 - height / 2, 59 + i * 9, 52 + height / 2), 2, TEAL)
    control = data["control_only"]
    label(
        draw, 118, 52, "Local comparison" if control else "Astra Lip Reader", 37, WHITE, "lm", True, False
    )
    label(draw, 493, 53, "VISUAL SPEECH REVIEW", 20, MUTED)
    label(draw, 1270, 53, "SILENT   /   25 FPS", 21, TEAL, "mm")
    label(draw, 1867, 53, "UNVERIFIED READING", 21, GOLD, "rm")
    for y in (93, 759):
        draw.line((52, y, 1868, y), LINE, 2)
    label(
        draw,
        53,
        799,
        "AUTO-AVSR ONLY   /   ASTRA EXCLUDED" if control else "POSSIBLE READING   /   ASTRA",
        19,
        MUTED,
    )
    label(draw, 1560, 799, "All local passes" if control else "Possible word", 19, TEAL, "rm")
    label(draw, 1858, 799, "Varies" if control else "Unclear", 19, GOLD, "rm")
    draw.rounded_rectangle((1186, 647, 1868, 735), 8, "#111c26")
    label(draw, 1207, 675, "FACE DETECTIONS", 17, MUTED)
    label(
        draw,
        1207,
        710,
        "Tracking measures visibility. Any word could be wrong.",
        20,
        WHITE,
        "lm",
        False,
        False,
    )
    count = data["source"]["count"]
    step = 1816 / count
    for span in data["spans"]:
        t = span["track"]
        peak = max(max(t["motion"]), 1)
        for j, motion in enumerate(t["motion"]):
            x = 52 + step * (t["first"] + j)
            draw.rectangle(
                (x, 1007 - 36 * (motion / peak) ** 0.5, x + max(1, step - 2), 1010),
                "#489d93" if t["measured"][j] else "#ba8954",
            )
    interval = max(1, round(count / FPS / 17))
    for j in range(0, count, 5):
        x = 52 + step * j
        draw.line((x, 1016, x, 1028 if j % 25 == 0 else 1022), "#5b717d", 2)
        if j % (FPS * interval) == 0 and x < 1820:
            label(draw, x, 1045, f"{j // 25}s", 16, MUTED)
    return image


def layout(img, boxes):
    h, w = img.shape[:2]
    cover = max(1112 / w, 625 / h)
    mean = np.mean(boxes, axis=0)
    ox = min(0, max(1112 - w * cover, 556 - mean[0] * w * cover))
    oy = min(0, max(625 - h * cover, 422 - mean[1] * h * cover))
    for x, y, s in boxes:
        if not (
            0 <= ox + (x - s / 2) * w * cover <= 1112 - s * w * cover
            and 0 <= oy + (y * h - s * w / 4) * cover <= 625 - s * w * cover / 2
        ):
            cover = min(1112 / w, 625 / h)
            ox, oy = (1112 - w * cover) / 2, (625 - h * cover) / 2
            break
    return np.array([[cover, 0, ox], [0, cover, oy]])


def closeup(frame, d, img, matrix, r, sheet, i):
    x, y, w = r["boxes"][i]
    h0, w0 = img.shape[:2]
    cx, cy = matrix @ [x * w0, y * h0, 1] + (52, 111)
    radius = matrix[0, 0] * w0 * w / 2
    for u in [-1, 1]:
        for v in [-1, 1]:
            a, b = cx + u * radius, cy + v * radius * 0.5
            pts = [(a - u * 20, b), (a, b), (a, b - v * 20)]
            d.line(pts, "#182224", 6)
            d.line(pts, TEAL if r["measured"][i] else GOLD, 4)
    for offset in (None, -4, 0, 4):
        j = max(0, min(r["count"] - 1, i + (offset or 0)))
        a, b = j % COLS * TILE_W, j // COLS * TILE_H
        crop = sheet.crop((a, b, a + TILE_W, b + TILE_H))
        if offset is None:
            frame.paste(crop.resize((682, 341)), (1186, 111))
        else:
            x1 = 1186 + (1 + offset // 4) * 231
            frame.paste(crop.resize((220, 110)), (x1, 467))
            if offset == 0:
                d.rectangle((x1, 467, x1 + 219, 576), outline=TEAL, width=4)
            label(d, x1 + 110, 606, stamp(j + r["first"]), 17, TEAL if not offset else MUTED, "mm")
    d.rounded_rectangle((1204, 128, 1507, 171), 6, BG)
    label(d, 1219, 150, "02 / STABILIZED MOUTH", 20, TEAL)
    label(d, 1846, 675, f"{r['coverage']} / {r['count']} frames", 19, TEAL, "rm")


def replay(run, data):
    layer = static_layer(data)
    count = data["source"]["count"]
    boxes = [b for s in data["spans"] for b in s["track"]["boxes"]]
    frames_in = frames(run / "source.mp4", 0, count)
    for reg in data["regions"]:
        first, end = reg["first"], reg["end"]
        if "span" in reg:
            r = data["spans"][reg["span"]]["track"]
            sheet = Image.open(run / "spans" / f"{first:06d}" / "mouth.jpg")
            sheet.load()
            groups = group_words([w for w in data["words"] if first <= w["start"] < end])
        for i in range(first, end):
            img = next(frames_in)
            if i == 0:
                matrix = layout(img, boxes)
            frame = layer.copy()
            d = ImageDraw.Draw(frame)
            orig = cv2.warpAffine(img, matrix, (1112, 625))
            frame.paste(Image.fromarray(cv2.cvtColor(orig, cv2.COLOR_BGR2RGB)), (52, 111))
            if "span" in reg:
                closeup(frame, d, img, matrix, r, sheet, i - first)
                subtitle(d, groups, i)
            else:
                label(d, 1527, 362, "READING PAUSED", 32, MUTED, "mm")
                label(d, 1846, 675, "Outside track", 19, MUTED, "rm")
                label(d, 960, 891, reg["reason"], 42, MUTED, "mm", True, False)
            for y1, text in [(128, "01 / SOURCE"), (673, stamp(i))]:
                d.rounded_rectangle((70, y1, 253, y1 + 43), 6, BG)
                label(d, 85, y1 + 22, text, 20, TEAL)
            playhead = 52 + 1816 * i / (count - 1)
            d.line((playhead, 966, playhead, 1022), WHITE, 3)
            d.polygon([(playhead - 7, 962), (playhead + 7, 962), (playhead, 973)], WHITE)
            yield frame.tobytes()
        if "span" in reg:
            sheet.close()


def text_files(out, data):
    lines = ["UNVERIFIED · " + data["engine"], data["timing"], data["method"]]
    for region in data["regions"]:
        lines.extend(["", stamp(region["first"]) + " – " + stamp(region["end"])])
        if "reason" in region:
            lines.append(region["reason"])
            continue
        span = data["spans"][region["span"]]

        def phrase(words):
            return " ".join(w["text"] for w in words) or "[no clear words]"

        if "astra" in span:
            a = span["astra"]
            lines.extend([a["model"] + " · " + a["mode"], phrase(a["words"]), a["note"]])
        if "control" in span:
            c = span["control"]
            for name, row in zip(["A normal", "A mirrored", "B normal", "B mirrored"], c["passes"]):
                lines.append("Auto-AVSR " + name + "  " + phrase(row))
            for name, row in zip("AB", c["pooled"]):
                lines.append("Auto-AVSR " + name + " pooled  " + phrase(row))
    (out / "readings.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")

    def time(i):
        return "00:" + stamp(i).replace(".", ",")

    with (out / "unverified.srt").open("w", encoding="utf-8") as f:
        for i, w in enumerate(data["words"], 1):
            f.write(
                f"{i}\n{time(w['start'])} --> {time(w['end'])}\n[unverified] {html.escape(w['text'])}\n\n"
            )


def export(run, out, data):
    dest = out / "review.mp4"
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        "1920x1080",
        "-framerate",
        str(FPS),
        "-i",
        "pipe:0",
        "-an",
        "-vf",
        "scale=out_color_matrix=bt709,format=yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "16",
        "-threads",
        "5",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-movflags",
        "+faststart",
        str(dest),
    ]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as proc:
        for frame in replay(run, data):
            proc.stdin.write(frame)
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError("Could not encode the replay.")
    check = streams(dest)
    if (
        len(check) != 1
        or check[0]["avg_frame_rate"] != f"{FPS}/1"
        or int(check[0]["nb_frames"]) != data["source"]["count"]
    ):
        raise RuntimeError("The replay failed its timing or stream check.")
    shutil.copyfile(run / "source.mp4", out / "source.mp4")
    text_files(out, data)
    template = Path(__file__).with_name("player.html").read_text(encoding="utf-8")
    safe = json.dumps(data, ensure_ascii=True).replace("<", r"\u003c")
    (out / "index.html").write_text(template.replace("__REPORT__", safe), encoding="utf-8")
