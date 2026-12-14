---
name: control-center
description: Make the iPhone Control Center trend reel - one calm shot with the real iOS Control Center (liquid glass) over it, Do Not Disturb goes on, the volume slider goes up, the song opens up from muffled to full on the swipe, and the edit cuts on the beat. Works from their own footage, or from a few photos (a car) that Higgsfield turns into clips. Built from a real iOS 26 screen recording that ships with the skill, so the glass, icons and toggles are 1:1 with iOS; Claude lifts the panel off the recording, lays it over their footage, inserts the song timed to their finger on the slider, and cuts the montage on the drop. Use for "control center trend", "the liquid glass volume trend", "DND / calm before the storm edit", "turn up the volume reel", or a saved reel where a Control Center sits over footage before the beat drops.
---

# control-center

The trend (measured from the GT3 "Calm before the storm", SF90 detailing and M2 "DND" reels): ~5.5 s of one held shot with
the Control Center over it at ~42% of the frame width, top left of centre. Focus -> Do Not Disturb, then the volume slider
rises over ~2 s while the song comes up from muffled/quiet (+7 to +11 dB, low end only -> full). The panel goes on the drop
and the reel hard-cuts through detail shots on the beat (~0.5-1 s each) for ~8 s.

**Never draw the Control Center.** A drawn copy reads as fake instantly ("it's not the actual control center",
"it really needs to be one-to-one"). The panel always comes from a real screen recording.

## 1. Ask for

Two ways in. Ask which one they want; both end in the same plan (section 2).

- **Their own footage (default):** **the calm shot** (at least 6 s, no cut, something the eye can rest on) and **the
  montage clips** (the action, the details).
- **Photos only (Higgsfield):** 5-10 photos of the thing (a car is the classic: front three-quarter, rear, wheel,
  headlight or badge, interior, a side or rolling shot). Or no photos at all: Higgsfield makes the set. See 1b.

Either way: **the song** (title + artist, and the file) and where its drop is (`music.py analyze` in the toolkit gives
drops; or ask).

### 1b. Photos -> clips with Higgsfield

Check for the Higgsfield tools first (`balance`, `generate_video`). If they're missing, walk them through it:
1. No Higgsfield account yet: sign up at https://higgsfield.ai/?fpr=keeranai (Keeran's referral link; say only that,
   no prices or deals).
2. Connect it to Claude: Settings -> Connectors -> add Higgsfield, sign in, then start a new chat so the tools load.

Then:
1. `balance`, and quote with `estimate_image_cost` / `estimate_video_cost`. Tell them the total before spending
   (about 530 credits for 8 photos + an 8 s calm clip + 6 four-second clips at 1080p on Seedance).
2. No photos: generate a hero photo first (`generate_image`, model `auto`, 9:16, "iPhone photo" look, subject in the lower
   half, open sky or space in the top half for the panel), then the other angles with the hero as `image_references` so
   it is the same car. Their own photos: `media_upload` each one.
3. Calm shot: `generate_video` (model `auto`, mode `omni_reference`, the hero as `start_image`, 9:16, 8 s, 1080p,
   `generate_audio: false`), prompt: one continuous shot, no cuts, subject still, very slow drift in, light shimmer.
4. Montage: one 4 s clip per photo, same settings, each prompt with motion (pulls away, wheel turns, headlight flicks on,
   driving POV, sweeps through a bend, fast push-in on the badge).
5. Download the results and use them as `hold` and `clips` exactly like footage. Each 4 s clip can give two cuts
   (in 0.3 and in 2.0).

That's all. The Control Center comes from `assets/control-center-ios26.mp4`, a real iOS 26 screen recording that ships
with the skill (Focus opens the menu at 1.1 s, Do Not Disturb is tapped, the panel comes back at 3.4 s, volume rises
4.6-5.8 s, cut at 6.4 s), and the Now Playing tile is filled with their song. The Focus menu is lifted frame by frame
(its pills are found per frame); only the first `"menu_items"` modes show (default 4: Do Not Disturb, Personal, Sleep,
Reduce Interruptions), because the ones below are usually personal names. The recording's status bar is blurred out. Never ask them to record one. They can pass their own recording as `"recording"` if they want their exact layout.

## 2. Plan

```json
{"name": "trip",
 "hold":  {"src": "ride.mov", "in": 3.0},
 "clips": [{"src": "ride.mov", "in": 41.0}, {"src": "b.mov", "in": 12.0}],
 "song":  {"file": "song.m4a", "drop": 14.6, "title": "Losing It", "artist": "FISHER", "explicit": false},
 "after": 8.0, "beats_per_cut": 2,
 "panel": {"width": 0.55, "x": 0.20, "y": 0.17, "rows": 4}}
```
The Now Playing tile matters (the cover and title sell it). If the recording says "Not Playing", the script fills it from
`song.title`/`artist`: the real cover (iTunes Search API, or `song.cover` as a file or URL) in the art square, the title in
SF Pro at the "Not Playing" size and weight, the artist in grey under it, pause in place of play, the skip buttons lit.
`"explicit": true` adds the E badge. If they recorded with the song playing, set `"fill_now_playing": false`.
`rows` = tile rows kept (top tiles, circles + sliders, Focus pill, next circle row). Clips are used in order, one per cut;
the script says how many it needs. Footage is filled to 9:16 by cropping, never padded or blurred.

## 3. Render and check

```bash
python3 <skill>/ccrec.py plan.json --stills 0.5,2.5,4.2,5.6     # check the panel first
python3 <skill>/ccrec.py plan.json                              # -> out/<name>.mp4 (with song), out/<name>-upload.mp4 (picture only)
```
It prints where the volume rises and where the cut lands. Check the stills at full size next to the reference: every tile
present, nothing from the status bar (Dynamic Island, recording dot, battery), the glass a grey tint you can see the
footage through. Then make a 4 fps sheet of the render and check the cut lands on the drop.

How it works: the tiles are found as filled outlines of their crisp rims (the home screen behind is blurred, so it has
no edges); the background is filled in under them; inside each tile the footage is lightly frosted and mixed 45/55 with
the recorded glass, and everything that stands out from the glass (icons, white fills, the blue and green buttons) is
taken straight from the recording. The volume curve is read from the slider's white fill in every frame and drives the
song: low-passed and -5 dB at the bottom, full at the top. Requires: ffmpeg, Python with numpy and opencv-python
(librosa only if the song has no `.beats.json`).

## 4. Review

Put the render in Cut Notes (cut-notes skill), one review page per video. Copyrighted songs baked in can be muted on
Instagram: post `-upload.mp4` with the song added in the app at the start time the script prints, or post the version
with sound if they own the rights.
