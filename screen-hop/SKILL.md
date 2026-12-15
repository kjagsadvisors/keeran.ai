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

First work out where you're running: `uname -s; which brew; ls /mnt/user-data 2>/dev/null`.

**Claude chat (claude.ai, desktop or phone app) or Cowork** — a Linux sandbox: no Homebrew, no Photos app, no
Chrome. Everything comes from pip:

```bash
python3 -m pip install -q opencv-python-headless numpy pillow pillow-heif imageio-ffmpeg yt-dlp \
  || python3 -m pip install -q --break-system-packages opencv-python-headless numpy pillow pillow-heif imageio-ffmpeg yt-dlp
python3 -c "import cv2, numpy, imageio_ffmpeg; print('ok')"     # check before going on
```

Use `opencv-python-headless` here, not `opencv-python`: the normal build needs desktop libraries (libGL) that the
sandbox doesn't have, and `import cv2` fails. `imageio-ffmpeg` brings its own ffmpeg, and the script finds it. If
code execution is off, ask them to turn it on (Settings → Capabilities) — the skill can't render without it.

**Claude Code on a Mac or PC:**

```bash
brew install ffmpeg yt-dlp            # Windows: winget install ffmpeg yt-dlp
python3 -m pip install opencv-python numpy \
  || python3 -m pip install --user --break-system-packages opencv-python numpy   # Homebrew Python blocks plain pip
python3 -c "import cv2, numpy" && ffmpeg -version | head -1      # check before going on
```

No Homebrew? Install it first (brew.sh), or use a venv: `python3 -m venv ~/.screenhop && ~/.screenhop/bin/pip install
opencv-python numpy imageio-ffmpeg`, then run the script with `~/.screenhop/bin/python`.

The song: every render tries to pull the exact sound this edit is cut to, "vintage vuitton" by earfzilla, straight
off the reference reel (saved as `song.m4a` next to the spec, reused after that). If Instagram wants a login it
retries with Chrome's (Mac/PC only). If Instagram can't be reached (often in Claude chat and Cowork), it takes the
same 10 seconds from the full track on YouTube, then SoundCloud. Only if all three fail is the video silent: then
point them to Instagram's music picker. `"music": "<reel or TikTok link>"` pulls a different sound, `"music": "file.m4a"` uses an audio file
they upload, `"music": "none"` renders silent.

## 1. Get the photos: ask them to upload

**Recommend the person uploads the photos themselves**: 10-20 photos from one trip, summer or year, the ones they'd
actually post. Where they land depends on where you're running:

- **Claude chat:** they attach the photos to the message. The files are in `/mnt/user-data/uploads/` (check with
  `ls`). If a photo only shows up as an image in the chat and not as a file there, ask them to attach it again as a
  file. Photos sent from the phone app are often compressed, so ask for originals if they look soft. Save the video
  to `/mnt/user-data/outputs/` so they can download it.
- **Cowork:** ask them to point Cowork at the folder the photos are in, and work from there.
- **Claude Code:** use the file paths the chat gives you, or ask for the folder (dragging it onto the chat pastes
  its path).

iPhone HEIC files are fine everywhere (Pillow + pillow-heif read them). They know who should be in it and what it's about;
picking from thousands of library photos by guesswork goes wrong. Ask once what the reel is about (the trip, the
people, the vibe) and which grade they want (hard flash or light).

If they'd rather Claude look (Claude Code on their own computer only), ask which trip or months, then browse the Photos app with computer control (Trips and
shared albums first; Photos search understands objects and dates, e.g. "sunglasses 2026") or pull their Instagram
carousels with gallery-dl. Show the shortlist as a contact sheet before using any of it.

## 2. Judge every photo

Make a numbered contact sheet with palettes: `python3 screenhop.py palette *.jpg --out pal.jpg`. Then look at each
photo at full size and write one line per photo:

- **Does it look good?** Sharp, well lit (flash or golden light), a moment, not a throwaway.
- **Right people?** The people the reel is about, faces visible, not cropped off by the square.
- **Fits the vibe?** Same world as the rest (same trip, summer, friend group). No business, screenshots or off-trip photos.
- **Host?** Where in this photo could another photo sit? Name the best spot and a backup (see "Finding a host"
  below). Every photo has one.
- **Palette:** warm / cool / green / night.

Drop anything that fails the first three, however good its host is. Never drop a photo because it has no screen,
lens or mirror: the person picked it, so find it a spot.

### Finding a host

Screens, lenses, mirrors and prints are the best hosts, not the only ones. Go down this list until something fits,
and use every photo the person gave you:

1. **Screens:** a laptop, a TV, a phone or tablet in someone's hand or on a tripod, a monitor, a car's dash screen.
2. **Glass:** sunglasses lenses (small is fine, that's the trend), a mirror, a window, a car window, a shop window,
   a picture frame's glass.
3. **Prints and paper:** a T-shirt or tote print, a poster, a painting or framed photo on the wall, a menu, a book
   or magazine page, a postcard, a sign, a billboard, a bottle label.
4. **A photo placed in the scene:** a print lying on a table, a bed, a towel or the sand, or one held in a hand.
   Use `"print"` so it picks up the light, and keep it flat to the surface's perspective.

Pick the biggest, cleanest, most front-facing spot, then the one with a reason ("last night on the laptop next
morning"). A photo whose only spot is small still goes in: put it near the start, where the shots are fast.

## 3. Build the chain

One photo is the innermost (the opener, the hook: faces, flash, energy). Every other photo needs a host. The last
is the widest, calmest photo.

For each hop, say why the previous photo would really be there: "last night's photo on the laptop at the villa next
morning", "the rooftop session on the TV", "the lawn printed on a tee on another lawn". Order so colors carry
across (palette sheet). Use every photo the person gave you, ~10 to fill the song. A chain of 6 from 9 photos is a 6-second reel: go back
and find hosts for the ones you left out. Write the chain with its reasons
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
- **Music:** you get the video with the song and an `-upload.mp4` without it. Post the silent one and
  add the same sound inside Instagram/TikTok, from the start of the track.

## 6. Check before showing

```bash
ffmpeg -i summer.mp4 -vf "mpdecimate,setpts=N/TB,scale=180:-1,tile=10x6" -frames:v 1 sheet.jpg
```
One tile per distinct frame. Check: every photo sits inside its surface, every pull stays on its surface while it
steps out, nothing reads as a pasted rectangle. Then crop each landed host at full size and look at the edges.
Send it, then ask what's off, and add their corrections to `TASTE.md` (or their own log).
