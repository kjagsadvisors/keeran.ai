#!/usr/bin/env python3
"""Extract numbered frames with presentation timestamps, then package a marked swing."""
import argparse
import base64
import json
import math
from pathlib import Path
import re
import subprocess
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent


def require(valid, message):
    if not valid:
        raise SystemExit(message)


def extract(a):
    require(a.video.is_file(), 'Choose a local video file.')
    require(a.start >= 0 and 0 < a.seconds <= 12, 'Use a nonnegative start and a clip up to 12 seconds long.')
    require(not a.folder.exists() or not any(a.folder.iterdir()), 'Choose an empty output directory.')
    a.folder.mkdir(parents=True, exist_ok=True)
    # Keep native presentation timestamps. Limit decoded frames to bound high-speed captures.
    filters = ("scale=w='min(iw,960)':h='min(ih,1280)':force_original_aspect_ratio=decrease:"
               "force_divisible_by=2,setsar=1,showinfo")
    result = subprocess.run([
        'ffmpeg', '-nostdin', '-hide_banner', '-loglevel', 'info', '-copyts',
        '-start_at_zero', '-ss', str(a.start), '-t', str(a.seconds), '-i', str(a.video.resolve()),
        '-map', '0:v:0', '-an', '-vf', filters, '-vsync', '0', '-frames:v', '480',
        '-q:v', '2', '-start_number', '0', str(a.folder / '%04d.jpg')
    ], capture_output=True, text=True)
    require(result.returncode == 0, result.stderr[-900:])
    paths = sorted(a.folder.glob('*.jpg'))
    times = [float(t) for t in re.findall(r'\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:([-+.eE\d]+)', result.stderr)][:len(paths)]
    require(len(times) == len(paths) >= 4, 'Need at least four frames with timestamps. Check the selected time range.')
    require(all(x < y for x, y in zip(times, times[1:])), 'Missing or non-increasing frame timestamps.')
    with Image.open(paths[0]) as image:
        w, h = image.size
    info = dict(width=w, height=h, seconds=times)
    (a.folder / 'frames.json').write_text(json.dumps(info, indent=2))
    for base in range(0, len(paths), 24):
        screen = Image.new('RGB', (6 * 204, 4 * 246), '#102822')
        for j, path in enumerate(paths[base:base + 24]):
            x, y = (j % 6) * 204, (j // 6) * 246
            with Image.open(path) as im:
                require(im.size == (w, h), 'Frame dimensions changed. Extract one uninterrupted shot.')
                im.thumbnail((200, 218))
                screen.paste(im, (x + (204 - im.width) // 2, y + 2))
            ImageDraw.Draw(screen).text((x + 7, y + 223), f'F{base+j:03}   {times[base+j]:.4f} s', fill='white')
        screen.save(a.folder / f'sheet-{base:04d}.jpg', quality=91)
    print(f'{len(paths)} frames, {w} x {h}, {times[0]:.4f} to {times[-1]:.4f} s')
    if len(paths) == 480:
        print('Reached 480 frames. Check the finish is visible or choose a shorter window.')


def build(a):
    meta = json.loads((a.folder / 'frames.json').read_text())
    m = json.loads(a.marks.read_text())
    t = meta['seconds']
    stages = [m[k] for k in ('setup', 'top', 'impact', 'finish')]
    require(all(type(x) is int and 0 <= x < len(t) for x in stages)
            and all(x < y for x, y in zip(stages, stages[1:])),
            'Give four increasing frame numbers inside the extracted window.')
    start, top, hit, end = stages
    w, h = meta['width'], meta['height']
    grip = m.get('grip', [])
    prev = -1
    for i, x, y in grip:
        require(type(i) is int and prev < i < len(t) and 0 <= x < w and 0 <= y < h,
                'Grip marks must be in ascending order and inside the image.')
        prev = i
    lo, hi = max(0, start - 5), min(len(t), end + 6)
    payload = dict(stages=stages, grip=grip, times=t, width=w, height=h, lo=lo,
                   note=str(m.get('note', ''))[:230], drill=str(m.get('drill', ''))[:230], frames=[])
    for i in range(lo, hi):
        raw = (a.folder / f'{i:04d}.jpg').read_bytes()
        payload['frames'].append('data:image/jpeg;base64,' + base64.b64encode(raw).decode())
    template = (HERE / 'replay.html').read_text(encoding='utf-8')
    blob = json.dumps(payload, separators=(',', ':'), allow_nan=False).replace('<', r'\u003c')
    require(a.out.suffix.lower() == '.html', 'Choose an .html output file.')
    with a.out.open('x', encoding='utf-8') as file:
        file.write(template.replace('/*SWING_DATA*/', blob))
    print(f'{hit-top} frame intervals, {t[hit]-t[top]:.4f} s from top to impact. Saved {a.out}')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest='action', required=True)
    p = sub.add_parser('extract')
    p.add_argument('video', type=Path)
    p.add_argument('folder', type=Path)
    p.add_argument('--start', type=float, default=0)
    p.add_argument('--seconds', type=float, default=4)
    p.set_defaults(run=extract)
    p = sub.add_parser('build')
    p.add_argument('folder', type=Path)
    p.add_argument('marks', type=Path)
    p.add_argument('out', type=Path)
    p.set_defaults(run=build)
    args = cli.parse_args()
    args.run(args)
