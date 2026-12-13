---
name: house-edit
description: Edit a raw talking-head take into a finished 9:16 reel in the house style - a natural, information-dense edit (the real thing on screen above the speaker's head every time they name it, highlighter sweeps, cursor clicks, counters, logos popping on the word, breath-free cuts) finished with Shaan's (@viashaan) personal-brand look (warm grade, words behind the head, bassy ducked music bed, gold-chrome comment-word CTA). Every rule is measured from real reels (STYLE.md, PATTERN.md). Use for "edit this reel", "edit my take", "house edit", "house style", "make it look natural, not AI-edited", or any raw phone or camera take that should become a reel.
---

# house-edit

The bar (`PATTERN.md`): **the real thing being named is on screen above the speaker's head the whole time, and it
changes or moves every 1-1.5 s.** Read `PATTERN.md` and `STYLE.md` before planning.
Paths are relative to this skill's folder (`<skill>`). `<proj>` is any folder for this reel.

## Setup (once)

- macOS (the speaker cut-out uses Apple's Vision framework through link-edit).
- The **link-edit** skill in a folder next to this one (`../link-edit`), for the speaker cut-out and head track.
  Optional: **cut-notes** next to it for review, **voice-studio** next to it for Auphonic voice mastering.
- `xcode-select --install`, `brew install ffmpeg node`, Google Chrome installed, then:
  ```bash
  python3 -m pip install faster-whisper numpy pillow opencv-python \
    || python3 -m pip install --user --break-system-packages faster-whisper numpy pillow opencv-python
  cd <skill>/engine && npm install
  ```

## 1. Words and the cut

```bash
python3 <skill>/house_edit.py words raw.mov <proj>     # phrases.md
```
Write `keep.json` (`{"keep": ["P001-P004", "P007"]}`): the last clean take of every line; drop restarts, fillers,
anything off the one idea. Never reword the speaker's lines. Then `cut`, `prep`, `auto` (same folder argument).

Cutting rules that matter:
- Cut aggressively. Joins overlap: `keep.json` `"overlap": 0.12` (audio crossfades into the next take) and
  `"jcut": 0.06` (picture switches after the next line is already heard).
- Trim every take to its real speech edges from a 20 ms energy map (room tone ~-45 dB, speech ~-12 dB, cut at -33 dB
  with 50 ms before / 60 ms after) and split takes at any internal pause over 220 ms. `tighten.py <proj>` turns take
  windows (`windows.json`) into exact spans. Never trust whisper word edges for cuts: it stretches words over pauses
  and invents words in silence. Outdoors the noise floor is ~-33 dB: set `windows.json` `"db": -26`.
- Pick the LAST complete take of every line. When the speaker re-says only part of a line, splice the first read up to
  the restart with the retake. Verify each piece by transcribing it alone, and confirm the first and last words survive.
- Copy raw footage to the internal drive before `cut` if an external drive throws an I/O error mid-read.

### Color
- **iPhone / phone footage:** keep the phone's colour. Only fix the range
  (`"vf": "scale=in_color_matrix=bt709:in_range=pc:out_range=pc"`). In daylight, check the clouds before correcting
  anything: white tees read blue in shade. `wb_iphone.py` exists for real casts.
- **Sony S-Log3 camera footage:** white-balance off something known white (a white tee). Measure its R/G and B/G in
  Rec.709 linear from a raw frame (70-97th percentile of a box on the lit shirt), then
  `python3 <skill>/color/wb_lut.py <R/G> <B/G> <ev> take.cube 1.06 0.93` and put
  `"vf": "scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=gbrp16le,lut3d=take.cube"` in `keep.json`.
  Pick EV from two test frames. Build a LUT per take: never reuse one across shoots (different room, light, shirt).
- Never put a creative look (`color/color.py build --look kodak …`) on skin under a tungsten lamp: it goes orange.
- Every export is tagged Rec.709 limited range (untagged full-range video looks more orange on phones).

### Voice
`python3 <skill>/house_edit.py voice <proj>` masters the cut with Auphonic (needs voice-studio next to this skill and an
Auphonic API key); `mix` uses it when it's there. Optional. Two-person takes on a two-channel wireless mic (e.g. DJI):
each mic is on its own channel. Measure L and R per take, build the voice from each speaker's own mic, level them, and
output dual mono (`pan=stereo|c0=c0|c1=c0`).

### Screen recordings
Record public pages frame by frame with playwright-core (scroll, screenshot, repeat; 30 fps), then ffmpeg to mp4.
Logged-in UIs (Claude, ChatGPT, dashboards) come from Claude in Chrome: type but never send or submit, `zoom` with
`save_to_disk`, crop away names and private lists, clear what you typed.

## 2. beats.md: one asset per thing named (do this before touching edit.json)

Read `cut.words.json` and write `beats.md`, a table: time · words · the real asset · component · its second beat.
Every proper noun, product, person, number, claim and joke gets a row. Then get every asset **before** planning:

| named | asset | how to get it |
|---|---|---|
| a website / tool / company | its real page, scrolled to the line that matters; its logo | a screenshot at viewport 1000x1400; the logo SVG from the site |
| Claude / an app UI doing the thing | the real UI with the real input in it | Claude in Chrome: type into the box (never send), `zoom` with `save_to_disk`, crop out anything private, clear the box |
| a person / account | their real profile (X, IG) | a screenshot |
| a number | a counter that lands on the true number | from the source; check it |
| "every frame", "all of", "hundreds of" | the literal thing: a wall of every frame, the real list scrolling | build it (ffmpeg `tile`) from the real file |
| a video, reel, result | the video itself playing in a panel | the real file |
| a before/after | two panels side by side with tags | real files only |
| a joke / pun | a meme photo or a pixel sticker | ask, or an open-licence emoji (Fluent Emoji, MIT) |
| the speaker's own product / CTA | the real page or cover | their files |

Never mock UI, invent numbers or stand in a different video. If an asset can't be got, say so in the table and ask.

## 3. edit.json beats

All beats are `{"type", "t", "e", ...}` in `plan.beats` (times on the cut timeline, image coords in image pixels).
Panels sit in the top of the frame **above or overlapping the head**: read `work/clip.json` head-track y (median head
top) and keep panel bottoms ≤ head top + 100 px, so nothing important is hidden behind the head. Selfie framing puts
the face at y 560-1500: panels y 40 h 640, zooms ≤ 1.06, big words at y 1660.

| type | what | key fields |
|---|---|---|
| `panel` | a real screenshot or video, card or full-width | `img` or `video`+`vstart`, `w h x y`, `scroll {from,to,t0,t1}`, `marks [{x,y,w,h,t,style}]` (yellow sweep; `style:"box"` on dark UI), `cursor [{x,y,t,click}]`, `focus {t,s,x,y}`, `label`, `labelBg`, `labelBottom` |
| `stack` | photos drop in as polaroids (hook) | `items [{src,t,aspect}]`, `size` |
| `logos` | icons pop on the word naming them | `items [{src,t}]`, `layout row/burst`, `x y size gap` |
| `word` | the 5-6 big words of a reel, or a counter | `text [[{w,t,style}]]` or `count {from,to,t,dur,prefix,suffix}`, `y size` |
| `sticker` | pixel/emoji pun on a word | `src x y size` |
| `tracker` | avatar progress row for list reels | `items`, `current [{t,i}]` |
| `list` | ranked rows or `style:"chips"` | `items [{text,sub,img,t,n,ghost}]` |
| `teaser` | 0.25 s flashes of what's coming, numbered | `items`, `step` |
| `html` | a custom diagram; `[data-t]` elements pop at that time, `data-on` adds `.on` | `src` (file in assets/), `x y w h card`, `cursor`, `tick` |
| `depth` | Shaan's words behind the head (≤ 2 a reel, only with real headroom) | `lines [[{w,t,style,size}]]`, `y` |
| `cta` | Shaan's gold comment word | `word post t wordT postT preT y` (`preT`: when "comment" lands, if not at `t`) |

Second beats are what make it feel alive: every panel gets a highlight sweep, cursor click, scroll, counter or
items ticking in 0.5-1.5 s after it lands. Every panel and card gets a cursor clicking the thing being named. Assets
fade in over ~0.2 s and leave on a hard cut.

`html` cards in one project share one page: give each card's CSS unique class names. `data-move="t0 t1 y0 y1 out"`
scrolls a feed, `data-on` works without `data-t`, `data-nopop` for typed text; `.cap` is taken by stage.html. Crop
full-page screenshots to the content column (sidebars make text unreadable).

**Running captions are off by default** (`captions.off: true`): Instagram and TikTok favor captions added in their own
editors (Edits, CapCut), so add them there after export. Keep big `word` beats clear of the lower third (y 1300-1650)
where those go. Set `captions.off: false` to burn them in instead.

```bash
python3 <skill>/house_edit.py check  <proj>    # bare-face gaps, 2.6 s without change, nouns without assets
python3 <skill>/house_edit.py render <proj> --still 1,3.5,6,9,12.5,15,18
```
Read every still: panels fully readable (not under the head), marks on the right words, cursor on the right button.

## 4. Sound

```bash
python3 <skill>/house_edit.py mix <proj> --music <track> --music-start <s>
```
Voice loudnorm -15 LUFS, bed -21 dB sidechain-ducked and looped, sparse SFX: a real recorded mouse click on every cursor
click, keystrokes when a Claude prompt lands, a tick per list item and up to 4 per `html` beat with `"tick": true`, a hit
on big words, a boom under depth beats and the CTA. Assets land silent: no whooshes, swipes or pops (they sound cheap on
phone speakers and aren't shipped). Music: a warm, bass-forward instrumental the speaker picks, never generated. Warn
once that a commercial song baked in may be muted on Instagram.

Clicks must be heard on a phone. Check audibility, not peaks: band-pass 2-6 kHz, mix minus `mix --no-auto-sfx`, each
click should sit above the voice there. A bright outdoor voice masks clicks: move each click up to 0.25 s into the
nearest gap between words, or raise `plan.click_db` (default -6, outdoors -2).

## 5. Render and watch it

```bash
python3 <skill>/house_edit.py render <proj>
ffmpeg -v error -y -i <proj>/out/edit.mp4 -vf "fps=4,scale=150:-1,tile=12x8" -frames:v 1 <proj>/review4fps.jpg
```
**Watch the 4 fps sheet against the transcript before showing anyone.** A 1 fps sheet hides gaps. For each second ask:
is the thing being said on screen right now? Did something change in the last 1.5 s? Is it readable? Fix, re-render,
re-check.

## 6. Review

If the **cut-notes** skill is installed, put every render in Cut Notes (its SKILL.md has the loop): one review page per
video, notes pinned to frames, and "done" means read every open note, change only that, reply on each note, re-render,
next round. Otherwise send the render and ask for timecoded notes.

## Studying another creator

`python3 <skill>/measure.py reels/*.mp4 --out study/<name>` then `--summary study/<name>` for the numbers. Then a
4 fps sheet per reel with time labels and an asset log like `PATTERN.md`: the numbers say how fast, only the asset log
says what to put on screen.

## Credits

The finish (warm grade, words behind the head, bassy bed, gold-chrome comment word) is modelled on Shaan
([@viashaan](https://instagram.com/viashaan)). Fonts: Inter Tight, Instrument Serif, JetBrains Mono, Pixelify Sans
(SIL Open Font License, in `engine/fonts`).
