#!/usr/bin/env python3
"""Stage a private visual speech review in a new directory outside the skill."""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import astra
import httpx
import media
import reader
from assets import digest
from reader import FPS


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def save(path, data):
    with path.open("x", encoding="utf-8") as file:
        json.dump(data, file, ensure_ascii=False, indent=2)
        file.write("\n")


def source(run):
    info = read(run / "source.json")
    if digest(run / "source.mp4") != info["proxy_sha256"]:
        raise ValueError("The source proxy changed. Prepare a new run.")
    return info


def prepare(args):
    clip = args.clip.resolve()
    run = args.run
    if run.exists():
        raise ValueError("Choose a new directory. Existing reviews are preserved.")
    run.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=run.parent) as folder:
        out = Path(folder)
        count = media.convert(clip, out)
        proxy = out / "source.mp4"
        streams = media.streams(clip)
        info = {
            "sha256": digest(clip),
            "streams": streams,
            "source_audio": any(x["codec_type"] == "audio" for x in streams),
            "url": args.url,
            "posted": args.posted,
            "proxy_sha256": digest(proxy),
            "fps": FPS,
            "count": count,
        }
        save(out / "source.json", info)
        (out / "spans").mkdir()
        out.rename(run)
    print(f"{run / 'source.mp4'} · {count} frames at {FPS} fps · source audio {info['source_audio']}")


def span_dir(run, first):
    return run / "spans" / f"{first:06d}"


def load_span(run, first):
    folder = span_dir(run, first)
    track = read(folder / "track.json")
    if track["first"] != first or track["proxy_sha256"] != source(run)["proxy_sha256"]:
        raise ValueError("This span does not belong to the prepared source.")
    return folder, track


def track(args):
    info = source(args.run)
    first, end = args.first, args.end
    count = end - first
    if not 0 <= first < end <= info["count"] or not FPS <= count <= 20 * FPS:
        raise ValueError("Choose a span of 25–500 frames within the silent proxy. End is exclusive.")
    for existing in (args.run / "spans").glob("*/track.json"):
        old = read(existing)
        if old["first"] < end and old["first"] + old["count"] > first:
            raise ValueError("Overlapping spans. Use a new run to re-track this interval.")
    folder = span_dir(args.run, first)
    with tempfile.TemporaryDirectory(dir=args.run) as temp:
        out = Path(temp)
        meta, tiles = reader.stabilize(
            args.run / "source.mp4", first, count, args.at, args.anchor, args.radius, out
        )
        crop = out / "mouth.mp4"
        media.mouth_video(tiles, count, crop)
        meta.update(proxy_sha256=info["proxy_sha256"], crop_sha256=digest(crop))
        astra.verify_crop(crop, meta)
        save(out / "track.json", meta)
        (out / "prompt.txt").write_text(astra.PROMPT.format(count=count) + "\n", encoding="utf-8")
        out.rename(folder)
    print(
        f"{folder / 'mouth.mp4'} · {meta['coverage']}/{count} direct detections. Check the crop before reading."
    )


def analyze(args):
    folder, meta = load_span(args.run, args.first)
    crop = folder / "mouth.mp4"
    result = folder / "astra.json"
    if result.exists():
        raise ValueError("An Astra result already exists. Preserve the first read.")
    astra.require_model(args.model)
    if args.command == "native":
        astra.verify_crop(crop, meta)
        # CLI flags are an operator record, never API attestation.
        report = dict(
            **astra.validate_reading(read(args.result), meta["count"]),
            model=args.model,
            mode="Native session (operator reported)",
        )
    else:
        report = astra.request(crop, meta, args.model, allow_upload=args.allow_upload)
    save(result, dict(**report, crop_sha256=meta["crop_sha256"]))
    print(result)


def compare(args):
    folder, meta = load_span(args.run, args.first)
    second = None
    comparison = None
    if args.compare:
        other = Path(args.compare[0])
        at = int(args.compare[1])
        second, other_meta = load_span(other, at)
        info = source(other)
        if meta["count"] != other_meta["count"] or source(args.run)["sha256"] == info["sha256"]:
            raise ValueError("Use distinct source files aligned to the same frame count.")
        comparison = {
            "source": info,
            "first": at,
            "coverage": other_meta["coverage"],
            "crop_sha256": other_meta["crop_sha256"],
        }
    data = reader.control(folder, second)
    dest = folder / "control.json"
    save(dest, dict(**data, comparison=comparison, crop_sha256=meta["crop_sha256"]))
    print(dest)


def report(run, control_only=False, gaps=()):
    info = source(run)
    spans = []
    words = []
    regions = []
    for path in sorted((run / "spans").glob("*/track.json")):
        folder, meta = load_span(run, int(path.parent.name))
        first = meta["first"]
        entry = {"track": meta}
        for name in ("astra", "control"):
            p = folder / (name + ".json")
            if p.exists() and not (control_only and name == "astra"):
                reading = read(p)
                if reading["crop_sha256"] != meta["crop_sha256"]:
                    raise ValueError("Mismatched crop and result.")
                entry[name] = reading
        if control_only:
            if "control" not in entry:
                raise ValueError(f"Missing local comparison for frame {first}.")
            items = entry["control"]["pooled"][0]
        else:
            if "astra" not in entry:
                raise ValueError(f"Missing Astra reading for frame {first}. No automatic fallback.")
            a = entry["astra"]
            astra.require_model(a["model"], a.get("requested"))
            items = astra.validate_reading(a, meta["count"])["words"]
        for word in items:
            w = dict(word)
            for key in ("frame", "last", "start", "end"):
                if key in w:
                    w[key] += first
            words.append(w)
        spans.append(entry)
        regions.append({"first": first, "end": first + meta["count"], "span": len(spans) - 1})
    if not spans:
        raise ValueError("Track a visible speaking span first.")
    for start, end, reason in gaps:
        if not reason.strip() or len(reason) > 56:
            raise ValueError("Give a short reason for each gap (up to 56 characters).")
        regions.append({"first": int(start), "end": int(end), "reason": reason})
    timeline = []
    cursor = 0
    for r in sorted(regions, key=lambda x: x["first"]):
        if not cursor <= r["first"] < r["end"] <= info["count"]:
            raise ValueError("Out-of-range or overlapping timeline regions.")
        if cursor < r["first"]:
            timeline.append({"first": cursor, "end": r["first"], "reason": "Outside reviewed spans"})
        timeline.append(r)
        cursor = r["end"]
    if cursor < info["count"]:
        timeline.append({"first": cursor, "end": info["count"], "reason": "Outside reviewed spans"})
    return {
        "source": info,
        "engine": "Auto-AVSR only · Astra excluded" if control_only else "Astra",
        "control_only": control_only,
        "unverified": True,
        "audio": False,
        "timing": "25 fps, end exclusive. Timeline and top-level words are absolute. Span readings and raw passes use crop-local frames.",
        "method": "Local passes run normal then mirrored for each copy. A match is the same word within four frames of the pooled primary emission. The counts measure repeatability only.",
        "regions": timeline,
        "spans": spans,
        "words": words,
    }


def export(args):
    import render

    data = report(args.run, args.control_only, args.gap)
    dest = args.run / ("comparison" if args.control_only else "review")
    if dest.exists():
        raise ValueError(f"Keep the previous export or move it before rerunning. Found {dest}.")
    with tempfile.TemporaryDirectory(dir=args.run) as temp:
        out = Path(temp)
        render.export(args.run, out, data)
        save(out / "readings.json", data)
        out.rename(dest)
    print(dest / "index.html")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="command", required=True)
    for command, func, help_text in [
        ("prepare", prepare, "Create a silent full-speed proxy and record source metadata"),
        ("track", track, "Isolate a visible speaker in one uninterrupted span"),
        ("native", analyze, "Record a reading from a verified native video session"),
        ("api", analyze, "Use the billed OpenAI video API on one silent crop"),
        ("control", compare, "Run the optional non-commercial research comparison"),
        ("export", export, "Build a full-speed replay and evidence files"),
    ]:
        sub = subs.add_parser(command, help=help_text)
        sub.set_defaults(func=func)
        if command == "prepare":
            sub.add_argument("clip", type=Path)
            sub.add_argument("--url", help="Public source URL without credentials")
            sub.add_argument("--posted", help="Original published time with zone")
        sub.add_argument("run", type=Path)
        if command not in ("prepare", "export"):
            sub.add_argument("first", type=int, help="First frame of this span on the 25 fps proxy")
        if command == "track":
            sub.add_argument("end", type=int, help="Exclusive end frame")
            sub.add_argument("--at", nargs=2, type=float, metavar=("X", "Y"))
            sub.add_argument(
                "--anchor", nargs=3, type=float, action="append", default=[], metavar=("FRAME", "X", "Y")
            )
            sub.add_argument("--radius", type=float, default=0.24)
        elif command == "native":
            sub.add_argument("result", type=Path)
            sub.add_argument("--model", required=True)
            sub.add_argument(
                "--verified-session-video",
                action="store_true",
                required=True,
                help="Confirm the host model and actual full-span video inspection",
            )
        elif command == "api":
            sub.add_argument("--model", default=astra.MODEL)
            sub.add_argument("--allow-upload", action="store_true", required=True)
        elif command == "control":
            sub.add_argument("--compare", nargs=2, metavar=("OTHER_RUN", "FIRST"))
        elif command == "export":
            sub.add_argument("--control-only", action="store_true")
            sub.add_argument(
                "--gap", nargs=3, action="append", default=[], metavar=("FIRST", "END", "REASON")
            )
    args = parser.parse_args()
    try:
        args.func(args)
    except (
        TypeError,
        ValueError,
        KeyError,
        OSError,
        ImportError,
        RuntimeError,
        subprocess.SubprocessError,
        httpx.HTTPError,
    ) as exc:
        sys.exit(f"Review stopped. {exc}")


if __name__ == "__main__":
    main()
