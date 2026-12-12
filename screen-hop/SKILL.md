---
name: screen-hop
description: Make a "screen-hop" photo reel - every photo turns out to be on something in the next photo (a laptop screen, a phone, a TV, a reflection in sunglasses, a mirror, a print on a T-shirt), and the camera pulls back through them in stop-motion jumps on the beat, like a summer of memories on shuffle. Square video from the person's own photos, placed on real surfaces with perspective, glare and fabric shading, no AI generation. Use for "screen hop", "nested photos edit", "memories on shuffle", "put each photo inside the next one", "photo dump reel", "summer recap reel", "year recap", or a trip recap in this style.
---

# screen-hop

Each photo holds for a beat, then the camera pulls back in hard stop-motion jumps and the photo is now *on*
something in the next photo: a laptop screen, a phone, a TV, someone's sunglasses, a mirror, a T-shirt print. Ten
photos, ten seconds, one continuous pull back through a summer.

`screenhop.py` does the geometry: perspective placement, exact outlines, glare, fabric shading, the stepped camera,
the grade. **The result is only as good as the photos and where they're placed.** Spend the effort there.

Read `TASTE.md` before choosing anything.

## Setup (once)

```bash
brew install ffmpeg
python3 -m venv .venv
source .venv/bin/activate
python -m pip install opencv-python numpy
```

Run the commands below in that environment. The first export is silent and doesn't need a browser or login.
For an optional timing preview, set `"music": "file.m4a"` to a local audio file you have permission to use
(relative to the spec or an absolute path). Omit `music` or set it to `"none"` for silence.

## 1. Get the photos: ask them to upload

**Recommend the person uploads the photos themselves** (drag them into the chat or drop a folder): 10-20 photos
from one trip, summer or year, the ones they'd actually post. They know who should be in it and what it's about;
picking from thousands of library photos by guesswork goes wrong. Ask once what the reel is about (the trip, the
people, the vibe) and which grade they want (hard flash or light).

If they'd rather Claude look, ask which trip or months, then browse the Photos app with computer control (Trips and
shared albums first; Photos search understands objects and dates, e.g. "sunglasses 2026") or pull their Instagram
carousels with gallery-dl. Show the shortlist as a contact sheet before using any of it.

## 2. Judge every photo

Make a numbered contact sheet with palettes: `python3 screenhop.py palette *.jpg --out pal.jpg`. Then look at each
photo at full size and write one line per photo:

- **Does it look good?** Sharp, well lit (flash or golden light), a moment, not a throwaway.
- **Right people?** The people the reel is about, faces visible, not cropped off by the square.
- **Fits the vibe?** Same world as the rest (same trip, summer, friend group). No business, screenshots or off-trip photos.
- **Host?** Is there a real surface facing the camera that could hold another photo (screen, lens, mirror, print)?
  Where exactly?
- **Palette:** warm / cool / green / night.

Drop anything that fails the first three, however good its host is.

## 3. Build the chain

One photo is the innermost (the opener, the hook: faces, flash, energy). Every other photo needs a host. The last
is the widest, calmest photo.

For each hop, say why the previous photo would really be there: "last night's photo on the laptop at the villa next
morning", "the rooftop session on the TV", "the lawn printed on a tee on another lawn". Order so colors carry
across (palette sheet). Aim for ~10 photos to fill the song (fewer if it's short). Write the chain with its reasons
and show it to the person before rendering.

## 4. Mark each host exactly

Corners are % of the square photo, TL, TR, BR, BL:

```bash
python3 screenhop.py grid photo.jpg --out g.jpg                                   # 5% grid
python3 screenhop.py grid photo.jpg --quad 31,66,53,64,54,77,32,78 --zoom --out z.jpg   # corners up close
python3 screenhop.py shape photo.jpg --quad ... --out m.jpg                       # auto outline (red = photo)
python3 screenhop.py shape photo.jpg --quad ... --screen --out m.jpg              # snap to a dark screen's corners
```

Per host:
- **Lenses, rounded or odd shapes:** `"shape": "auto"` traces the real outline and leaves a thin rim (`"rim"`). Seed
  the quad on one lens only, or it joins both lenses.
- **Dark flat screens (laptop, TV, phone):** `"shape": "screen"` snaps to the glass inside the bezel; if it bleeds
  into the background, use the hand-read quad.
- **Lit phone screens, mirrors, frames:** the hand-read quad.
- **Prints on fabric or paper:** `"print": 0.9` carries the folds and shading onto the photo.
- `"glass": 0.4-0.7` lays the surface's glare back on top (lenses, screens). `"focus": [x,y]` picks which part of
  the previous photo shows on a surface of a different shape.

Look at every zoom and outline before rendering.

## 5. Render

```json
{
  "out": "summer.mp4",
  "aspect": "1:1",
  "fps": 24, "steps": 6, "step_frames": 3, "hold": 7, "end_hold": 24,
  "grade": "flash",
  "photos": [
    {"src": "photos/night.jpg", "hold": 10},
    {"src": "photos/sunglasses-on-shirt.jpg", "screen": [41.3,78.5, 46,78.5, 46,85, 41.3,85], "shape": "auto", "glass": 0.7},
    {"src": "photos/laptop.jpg", "screen": [36.2,65.4, 52.6,63.9, 53.2,76, 36.6,77.4], "shape": "screen", "glass": 0.5},
    {"src": "photos/lawn.jpg", "screen": [21.6,80.8, 29.2,80.8, 29,91.6, 21.8,91.8], "print": 0.9}
  ]
}
```
```bash
python3 screenhop.py render spec.json
```

- **Square by default.** `"frame": "9:16"` puts it in a black 9:16 frame instead; `"aspect"` changes the shape.
- **Grades:** `flash` (hard on-camera flash: hot center, crushed blacks, punchy color, grain) or `light` (airy, soft).
  Night-heavy reels want flash; daylight-heavy reels want light. Render both if unsure.
- **Rhythm:** first photo holds 10 frames, then every hop is 5 stop-motion jumps of 3 frames + the landed photo held
  10 (25 frames, ~1 s). Keep it so the jumps land on the beat of the song.
- **Music:** the named MP4 is silent by default. If you provide a local track, the named MP4 is a preview
  with audio and `-upload.mp4` is the silent copy. If you add audio when posting, use a track cleared for
  your use on that platform, including sponsored posts or ads.

## 6. Check before showing

```bash
ffmpeg -i summer.mp4 -vf "mpdecimate,setpts=N/TB,scale=180:-1,tile=10x6" -frames:v 1 sheet.jpg
```
One tile per distinct frame. Check: every photo sits inside its surface, every pull stays on its surface while it
steps out, nothing reads as a pasted rectangle. Then crop each landed host at full size and look at the edges.
Send it, then ask what's off, and add their corrections to `TASTE.md` (or their own log).
