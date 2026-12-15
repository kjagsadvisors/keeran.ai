"""Local import. Only a silent constant-rate video proxy is kept per clip."""

import json
import math
import subprocess as sp
from pathlib import Path

from reader import FPS, Unreadable

MAX_DURATION = 120
MAX_BYTES = 512 * 1024 * 1024
PROTOCOLS = ["-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm,avi"]


def streams(src):
    cmd = [
        "ffprobe",
        "-v",
        "error",
        *PROTOCOLS,
        "-show_entries",
        "stream=codec_type,codec_name,width,height,avg_frame_rate,nb_frames,duration",
        "-of",
        "json",
        str(src),
    ]
    return json.loads(sp.check_output(cmd, timeout=20))["streams"]


def inspect(src):
    try:
        result = sp.run(
            [
                "ffprobe",
                "-v",
                "error",
                *PROTOCOLS,
                "-select_streams",
                "V:0",
                "-show_entries",
                "stream=codec_type,width,height,color_transfer,color_space,nb_frames,duration:format=duration",
                "-of",
                "json",
                str(src),
            ],
            capture_output=True,
            timeout=15,
            check=True,
        )
        data = json.loads(result.stdout)
        stream = data["streams"][0]
        duration = float(stream.get("duration") or data["format"]["duration"])
        if not math.isfinite(duration) or not 1 <= duration <= MAX_DURATION:
            raise Unreadable("Import a clip between 1 second and 2 minutes long.")
        if stream["width"] * stream["height"] > 4096 * 4096 or min(stream["width"], stream["height"]) < 64:
            raise Unreadable("Use footage up to 4K and at least 64 pixels per side.")
        return stream
    except (sp.SubprocessError, IndexError, KeyError, json.JSONDecodeError) as exc:
        raise Unreadable("Couldn’t open the clip. Try a standard MP4, MOV or WebM video.") from exc


def convert(src: Path, folder: Path):
    if not src.is_file() or src.stat().st_size > MAX_BYTES:
        raise Unreadable("Use a local video file up to 512 MiB.")
    stream = inspect(src)
    scale = "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos"
    if stream.get("color_space", "").startswith("bt2020"):
        scale += ":in_color_matrix=bt2020:out_color_matrix=bt709:out_transfer=1:out_primaries=1"
    filters = f"fps={FPS},{scale},setsar=1,format=yuv420p"
    dest = folder / "source.mp4"
    try:
        sp.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-y",
                *PROTOCOLS,
                "-threads",
                "4",
                "-i",
                str(src),
                "-t",
                str(MAX_DURATION),
                "-map",
                "0:V:0",
                "-an",
                "-sn",
                "-dn",
                "-map_metadata",
                "-1",
                "-map_chapters",
                "-1",
                "-vf",
                filters,
                "-color_trc",
                "bt709",
                "-color_primaries",
                "bt709",
                "-colorspace",
                "bt709",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "16",
                "-threads",
                "5",
                "-movflags",
                "+faststart",
                str(dest),
            ],
            check=True,
            timeout=180,
            capture_output=True,
        )
        return int(inspect(dest)["nb_frames"])
    except sp.SubprocessError as exc:
        raise Unreadable("Couldn’t prepare that video. Try a shorter MP4 or MOV.") from exc


def mouth_video(tiles, count, dest):
    from reader import COLS, TILE_H, TILE_W

    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "gray",
        "-s",
        f"{TILE_W}x{TILE_H}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-crf",
        "15",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(dest),
    ]
    with sp.Popen(cmd, stdin=sp.PIPE) as proc:
        for i in range(count):
            x, y = i % COLS * TILE_W, i // COLS * TILE_H
            proc.stdin.write(tiles[y : y + TILE_H, x : x + TILE_W].tobytes())
        proc.stdin.close()
        if proc.wait():
            raise Unreadable("Could not encode the silent crop.")
