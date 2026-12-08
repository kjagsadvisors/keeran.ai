# plan.json reference

```jsonc
{
  "name": "pulse-launch",            // output file name (default: folder name)
  "format": "16:9",                  // 16:9 (1920x1080) | 9:16 (1080x1920) | 1:1 | 4:5. Layouts reflow for portrait.
  "fps": 30,
  "brand": {"name": "Pulse", "mark": "assets/logo.png"},   // mark optional: replaces the glowing orb
  "theme": {"accent": "#0DDD4B", "dark": "#000000", "light": "#FDFDFD", "ink": "#0B0B0C", "paper": "#ECEDF1", "font": "Inter Tight"},
           // "lineHeight" (default 1.2) and "pillHeight" (default 1.08) set the space between wrapped lines, as multiples of the font size.
           // Keep lineHeight at least pillHeight + 0.06, or descenders touch a pill on the line below.
           // a measured style (style-study: `style.py apply styles/<name> launches/<proj>`) adds: "surface", "rule", "radius",
           // "shadow": false (hairlines, no drop shadows), "grain" (0-1), and "motion": {"reveal": 0.2, "ease": [0.25, 0.1, 0.25, 1]
           // (CSS cubic-bezier), "blur": false, "rise": false (fade in place, no lift/drift), "out": "fade"}. bg "surface" = solid panel grey.
  "music": {"synth": true, "bpm": 112, "key": 0, "gain": 0.42, "drop": null, "outro": null},
           // or {"file": "assets/track.mp3", "start": 12.0, "gain": 0.35} | false
  "mix": {"vo": 1.0, "duck": 0.55, "sfx": 0.55},
  "vo": {"lead": 0.3, "pre": 0.12, "post": 0.28, "hold": 1.3, "level": -17, "denoise": true, "denoise_db": 18},
          // timeline defaults (seconds, dBFS); denoise applies to recorded takes only
          // "auphonic": {...} overrides Auphonic algorithm fields, e.g. {"denoisemethod": "speech_isolation", "loudnesstarget": -14}
  "scenes": [ ... ]
}
```

## Every scene

| field | |
|---|---|
| `type` | `text` `hero` `logo` `ui` `cards` `terminal` `chips` `app` `claude` `clip` `iphone` `store`; director: `world` `dm` `search` `prompt` `slam` `compare` `comments` |
| `vo` | the line spoken in this scene, with markup. Its words drive every reveal. Omit for a silent beat (then set `dur`). |
| `text` | what's shown, if different from `vo` (markup allowed). Words are matched to the spoken words; unmatched ones are interpolated. |
| `say` | pronunciation for TTS only ("launch video" for `launch-video`, "skill dot M D"). |
| `bg` | `dark` `light` `dots` (light + dot grid) `glow` (dark + centred accent glow) `glowbottom` `lightglow` (light + accent wash from the bottom) `night` `wash` `beam` (app-ad style, see phone) |
| `out` | exit: `blur` (text default) `zoom` `slide` `fade` `cut` (ui/cards/terminal default) `whip` (director default: smears off left, the next scene smears in). |
| `pre` `post` | silence before / after this line (s) |
| `gain_db` | extra voice level for this line after levelling, e.g. a pickup recorded on another mic that sounds quieter |
| `dur` | minimum scene length (s): give UI scenes room to breathe |
| `join` | `true`: voiced in one breath with the previous scene's line (one TTS request / one take), cut between them at the word gap |
| `hold` | last scene only: how long the end card stays |
| `sfx` | extra cues `[{"name": "boom", "at": 0.4, "gain": 0.6}]`. Kit: `swish riser boom pop click ding key1 key2 key3 enter` |

## Markup (in `vo`, `text`, `tagline`)

| markup | renders |
|---|---|
| `[sent them?]` | accent pill, white text (grows word by word) |
| `*organic content.*` | accent-coloured words |
| `_like mine?_` | serif italic (Instrument Serif) |
| `{11..22}` / `{$29,897}` / `{40%}` | counter pill that counts up when spoken (`{22}` counts from half) |
| `@brand` | inline mark + brand name |
| `\|` | line break |

Punctuation right after markup sticks to it: `[views].`

## text

`mode`: `words` (default: each word blurs and rises in as it's spoken, the line re-centres as it grows), `type`
(typed with a caret, fresh letters flash accent), `letters` (letters resolve in random order; for big headings).
`size`: `xs s m l xl xxl` (44/60/80/100/150/240 px at 1080p) or a number. Long lines wrap into balanced lines, then shrink to fit.
`pos`: `center` `top` `bottom` `left`. `align`, `color`, `weight`, `grow: false` (no re-centring), `sub` (small line underneath, e.g. a URL).

## igcta

Comment-word CTA on the creator's own Instagram profile, in two joined scenes. Follow is tapped on the second spoken word, the
comment sheet slides up on the third, and `word` types in as it's spoken. `"phase": "sent"` on the next scene holds that state and drops a
DM banner on its third word. `profile`: `handle name posts followers following bio link highlights` (labels). `items`: avatar, highlights
strip, grid (real captures). Keep other people out of the crops.

## hero

One huge word in an accent gradient with glow (the "Meet" frame). Default `bg: glow`. A riser leads into it and a boom
lands on it; the synth music drops here.

## logo

Mark (orb, or `brand.mark`) pops in with rings on the brand word, slides left as the name writes on. `tagline`
(markup, `|` breaks) wipes in behind a glowing accent bar as it's spoken. Portrait stacks the tagline underneath.

## ui

Screenshot (`png jpg webp`) or screen recording (`mp4 mov webm`, with `in` = start second and `speed`) in a browser window.

| field | |
|---|---|
| `src` | the image/video |
| `text`, `side` | caption beside (`left` `right`) or above (`top`) the window. Portrait always puts it on top. |
| `frame` | `browser` (default, three dots) or `none`; `title` for the bar; `dark: true` for dark UIs |
| `width` | window width as a fraction of the frame |
| `cam` | `push` (default gentle push-in), `tilt` (3D tilt-up entrance), `pan` (scroll a tall screenshot inside the window), `pushleft`, `still`, or keys `[{"at": 0, "s": 1}, {"at": 2.5, "to": [x, y, w, h], "fill": 0.55}]`: `to` zooms so that rect of the screenshot fills `fill` of the frame; plain keys take `s` scale, `x` `y` (fractions of the window), `rx` `ry` (degrees) |
| `scroll` | 0–1 (scroll by the end) or keys `[{"at": 0.5, "y": 0}, {"at": 2, "y": 0.6}]` |
| `cursor` | `[{"at": 0.4, "x": 0.31, "y": 0.52}, {"at": 1.1, "x": 0.62, "y": 0.4, "click": true}]` (x/y = fractions of the screenshot) |
| `focus` | `[{"at": 1.2, "rect": [x, y, w, h], "s": 1.08}]` lifts that region out as a glowing card and dims the rest |
| `typing` | `[{"at": 0.8, "x": 0.4, "y": 0.3, "text": "Adam Client", "size": 0.013, "cps": 16}]` types into a field |
| `toasts` | `[{"at": 0.6, "title": "Call booked", "body": "Someone booked a call with you?", "icon": "📅"}]` (icon: emoji or image path; `x` = left edge as a fraction of the frame, default centred) |
| `toastY` | where the toast stack starts, fraction of the frame height (default 0.16; push it down under a `top` caption) |
| `badge`, `badgeRight` | static accent pills above the window's top-left / top-right corner ("Step 2 of 5 · Export", "▶▶ 4×") |
| `cont` | `true`: this shot continues the previous ui scene (no entrance, no swish), for one recording cut into several scenes |
| `zoom` | `"content"`: `cam` keys zoom inside the window (it stays put) instead of moving the window; zooms stay within the content |
| `blurBehind` | blur the window while toasts show; `glow: true` fades the accent wash in (`glowAt` s) |

Coordinates are fractions of the screenshot: open it, find the pixel, divide by its width/height.

## cards

`items: [{"src": "assets/a.png", "label": "Portfolios", "at": 0.3}]`, `layout`: `row` `fan` `grid` (`cols`) `coverflow`
(3D: the middle card faces you, the others turn toward it), `stagger` (s between cards), `text` above. Portrait stacks them vertically.

## layers

Exploded 3D view: the screenshot (`src`) tips back like a page on a table, and what was pulled from it rises off it on
dashed beams, each lifting when its `word` is spoken (a ring pulses where it came from).
`items`: `{"kind": "image", "src": "assets/mark.png"}` · `{"kind": "colors", "colors": ["#2563EB", "#FFFFFF"]}` ·
`{"kind": "font", "font": "Rethink Sans", "fontFile": "assets/font.woff2", "sample": "Aa"}`, each with `label`,
`from: [x, y]` (fraction of the screenshot), `word`, `lift` (px), or `at`. Scene: `text` (caption on top), `width`,
`rx` (tilt, 56), `rz` (turn, -26), `scale` (0.9 fits a 16:10 screenshot), `drop`, `tipAt`, `tipDur`. Good after a brand pull (brand.py).

## terminal

`cam: "tilt"` swings the window up out of 3D and keeps it slightly angled.

## phone

A screen recording (or screenshot) inside a 3D iPhone (titanium rim with depth, clean `8:00` status bar over the
recording's own, Dynamic Island, glass glare) that the camera flies around. The app-ad style's main shot.

| field | |
|---|---|
| `src`, `in`, `speed` | the recording (prepare it with `screen.py`), where to start, playback speed |
| `cam` | `rise` (up out of the dark), `hero` (slow 3D orbit, default), `flyover` (close, steep, lens blur), `closeup` (with `to: [x, y, w, h]` of the screen and `fill`), or keys `[{"at", "rx", "ry", "rz", "x", "y", "s", "blur"}]` |
| `flip` | mirror the move (alternate shots) |
| `status` | `"dark"` for dark screens, `false` to keep the recording's own status bar; `time` (default `8:00`) |
| `height` | screen height as a fraction of the frame (0.92) |
| `sparkles` | number of twinkling stars around the phone |
| `text`, `side` | optional caption left/right of the phone |

Backgrounds: solid `accent` (the brand colour), `light`, `dark` read cleanest. Also `night` (soft accent glow), `wash`
(pale accent gradient), `beam` (light cone from below). The phone is laid out at the recording's native size and scaled
by the camera, so close-ups stay sharp: give it a full-resolution recording (`screen.py` keeps it).

Plan-level `"look": "clean"`: no blur anywhere (word reveals, exits, lens blur), hard cuts between scenes, phone
presets at 60% of their angles (`amp` per scene overrides).

## app

The same idea as `terminal`, in the light Claude Code desktop look: traffic lights, a sidebar with the session
highlighted, your message typed into the "Type / for commands" box and sent as a bubble, then the reply.
`lines`: `{"cmd": "/launch-video stripe.com"}` (your message) · `{"out": "Pulled the brand", "tool": true}` (grey tool
row with ›) · `{"out": "✓ done", "accent": true}` · `{"out": "plain reply line"}`. `session` (sidebar + title),
`text` (caption on top), `scale` (UI size; 1.4 reads on a phone filming a laptop), `width`, `aspect` (0.5), `cam: "tilt"`.

## claude

The Claude desktop app (Code tab) as it looks now, drawn to the measurements of a real window: sidebar (New,
Artifacts, Routines, Customize, the session highlighted), title bar, the "⏎ to send" box with Auto / model under it.
Portrait drops the sidebar and makes the UI twice as big so it reads on a phone.
`events` play in order (each can take `at`, `pause`):

| event | shows |
|---|---|
| `{"you": "..."}` | typed into the box (at most ~2 s), sent as a grey bubble |
| `{"say": "..."}` | Claude's reply, streamed. `**bold**` and `` `code` `` work |
| `{"tool": "Behive", "detail": "list_posts", "icon": "plug"}` | grey tool row. icons: `plug` (connector) `globe` (browser) `term` `file` `skill` |
| `{"plan": ["...", "..."], "done": 0}` then `{"check": 0}` | the task list card; `check` ticks a step |
| `{"status": "Checking for private files", "dur": 1.2}` | the orange working row with a seconds counter |
| `{"ask": "Allow Claude to use **Behive**?", "detail": "...", "options": [...], "pick": 1}` | permission card, answered by a cursor click |
| `{"pane": true}` | opens the side panel given by the scene's `pane: {"src", "title", "scroll"}` (portrait: it covers the chat) |

`session` / `title` (sidebar + title bar), `recent` (sidebar rows: strings, or omit for grey placeholders, so no real
chat titles leak), `user`, `plan`, `model`, `effort`, `permission` ("Auto"), `app` (`code` / `cowork`), `badge`,
`badgeRight`, `cont`, `scale`, `width`, `aspect`. `cam`: `"auto"` (in on the box while typing, in on a permission
card) or keys `[{"at": 1, "to": "composer" | "last" | "pane" | "sidebar" | [x, y, w, h], "fill": 0.8, "dur": 0.9}]`,
a key without `to` = the whole window.

## terminal

`lines`: `{"cmd": "/launch-video"}` (typed, `prompt` default `›`, `cps` 26) and `{"out": "✓ done", "accent": true}`
or `"dim": true`. Lines run in order (`pause` after each, or absolute `at`) and are compressed to fit the scene.
`title` (bar), `text` (caption above), `fontSize`, `width`.

## chips

`items: ["2.7K Clicks", "→6.5%", "129 Leads", "→", "16 Customers"]`. First word bright, the rest grey; `→x%` is an
accent arrow tile. Each chip appears when its label is spoken (else evenly); the row scrolls to follow. `at: [..]` to time by hand.

## clip / iphone / store

`clip`: a finished video full frame (`src`, `in`, `speed`, `fit`; optional `text` caption at `pos` top/bottom). Cuts hard.
`iphone`: a real-iPhone shot from the app-launch skill (Apple's model rendered in Blender, the app composited onto the
screen). Authored with `shot`, `at`, `bg`, `from`; that skill's `build.py` writes `src`. See the app-launch SKILL.md.
`store`: the App Store end card: `icon` (default brand.mark), `name`, `tagline`, `badge` (default `assets/badge.svg`).


## match

A shot built for match cuts (a graphic match, or shared-element transition: the thing the viewer looks at stays in the same spot across the cut): every item is placed by where its focus rect sits in the frame, and the
camera by which rect it holds where, so the scenes either side of a cut can name the same spot and size. Cuts hard.
Positions are fractions of the frame (`x`, `y` = centre of the focus rect, `w` = its width as a fraction of the frame width).

| field | |
|---|---|
| `bg` | any background, or a solid `"#rrggbb"` (e.g. `"#ffffff"` to blend with an app's white canvas) |
| `text`, `pos`, `size`, `color` | the caption (default the `vo`; `text: false` for none), `pos` `top` (default) `bottom` `center`; `scrim: "#hex"` fades that colour behind it; `textOut` (s) fades it out early |
| `items` | `[{id, src, focus: [x, y, w, h] (fraction of the image; default all of it), x, y, w, o, keys: [{at, x, y, w, o, ease}]}]`. `chrome: "browser"` frames it in a window; `swap: {src, at, dur}` crossfades to another state of the same screen; `spot: {rect, at, dur}` dims all but that rect until `at`; `brand: true` (instead of `src`) is the mark + name lockup, `glow: true` puts a soft accent glow behind it |
| `from: "pill"` | on an item, with `fly: [t0, t1]` and `morph: [t0, t1]`: the caption's first `[pill]` flies to the item's spot and turns into it |
| `cam` | `[{at, on: itemId, rect: [x, y, w, h] (of that item, default its focus), x, y, w, rx, ry, ease}]`: holds that rect at (x, y) at width w, tilted rx/ry degrees around it |
| `lines` | `[{pts: [[x, y], ...], at, dur, color, width, r}]`: connectors drawn on in world space (they move with the camera) |
| `cursor` | `{on: itemId, keys: [{at, x, y, click, o}]}`, x/y fractions of that item's image; clicks get a click sound |

Plan the shot list first (`background → focus at start → where it moves → focus at end`), give each cut's two sides the
same `x, y, w`, and after the render put the frames either side of every cut next to each other.

## Director scenes

For `"look": "director"` (see [director.md](director.md)). They work in any look, but they're built for this one.
In this look every scene leaves with a whip pan (`out: "whip"`, default) and the next one whips in. Set `out` on a scene to override it.
Typed text (`reply`, `query`, `text` on prompt, `keyword` on comments) is typed as it's said. Each word's letters land
between that word's spoken start and end. A phrase the voiceover doesn't say is typed at a steady pace instead.

### world
A full-frame environment the camera pushes into, with an optional screen floating in it and the line over the top.

| field | |
|---|---|
| `src` | the environment (image or video). Without it, the scene's `bg` shows (`glow` works well) |
| `cam` | `push` (default), `rise` (rises out of a blur), `drift`, or keys `[{at, x, y, s, blur}]` |
| `dof` | opening focus blur in px, pulled to sharp over 0.8 s |
| `screen` | `{src, w (fraction of width, 0.4), x, y, rx, ry, rz, at, in, radius}`: the product, playing in a screen in the world |
| `text`, `pos`, `size` | the caption (default the `vo`, centred); `text: false` for none; `pos` `center` `top` `bottom` |

### dm
A chat thread in 3D. Messages pop in, then a reply is typed in the composer and sent. The caption leaves as the camera pushes in on the reply.

| field | |
|---|---|
| `messages` | `["text", {"text": "...", "me": true, "at": 1.2}]`. A message the voiceover says pops in on its words. Otherwise they're staggered over the first half |
| `reply`, `replyAt` | typed in the composer and sent as your bubble |
| `text` | caption over the thread |
| `color` | your bubbles and the camera button (default the accent) |
| `cam` | keys `[{at, x, y, rx, ry, rz, s, blur}]` (default: tilts in, then pushes onto the reply) |

### search
A search bar the camera sweeps past. The query types as it's said, then results drop in under it.

| field | |
|---|---|
| `query`, `placeholder` | |
| `count` | a grey line over the results (only a real number) |
| `results` | `[{"url": "...", "title": "...", "text": "..."}]` |

### prompt
The prompt box of a dark AI chat app, close up. An optional heading types first, then the prompt, and it's sent.

| field | |
|---|---|
| `heading` | serif line over the box, with an asterisk (`spark: false` hides it) |
| `text`, `placeholder`, `model`, `chips` | the prompt, the empty-box text, a model label, chips under the box |
| `result` | `{src, caption, in}`: the reply card that rises above the box after it's sent (show what a plain prompt gets) |
| `send: false`, `sendDelay`, `color` | never send / pause before sending / the send button colour |

### slam
Huge words that whip in one line at a time.

| field | |
|---|---|
| `lines` | `[{"text": "SAME"}, {"text": "AI,", "color": "accent"}, {"text": "different", "serif": true}, {"text": "DIRECTOR", "color": "accent"}]`. Also `align` (`left` `right` `center`, alternating by default), `size` (fraction of the height), `weight`. Or `text` with `\|` between lines |
| `src`, `blur` | background shot, blurred and darkened (the product's own frames) |

### compare
Two results side by side. The line goes over them and the second line under them, and the picked one lights up on the second line.

| field | |
|---|---|
| `items` | two `{src, label, in}` |
| `text`, `under` | the two halves of the line (`vo` holds both) |
| `pick` | which one wins: `0` or `1` (default) |

### comments
The comment-word end card: a phone's comment sheet. The keyword is typed as it's said and posts, then the brand replies.

| field | |
|---|---|
| `keyword` | the comment word |
| `text` | the line beside the phone (default the `vo`), e.g. `Comment [LAUNCH]\|and I'll send it to you.` |
| `reply`, `handle` | the brand's reply (default "Sent. Check your DMs.") and the commenter's name (default "you"). The brand row uses `brand.handle` or `brand.name` |

### Director transitions and overlays (any scene)

| field | |
|---|---|
| `dir` | whip direction for this scene's exit: `left` (default), `right`, `up`, `down` |
| `portal` | `[x, y, w, h]` (fractions of the frame): exit by **diving** into that rect (a screen, a phone, an image) until it fills the frame. The next scene lands out of a zoom. Implies `out: "dive"` |
| `from` | `[x, y, w, h]`: the scene opens on that rect of itself and **pulls back** to the full frame (`fromAt`, `fromDur` 0.85 s). Use it after a dive: dive into a screen, open on the same screen in the next shot, pull back to show where it is |
| `label` | a small section label top-left ("Code", "Captions") |
| `note` | a small caption top-left with the asterisk, revealed as it's said (it must be in the `vo`) |
| `stamp` | `"SLOP"` or `{text, word \| at, color, rot, x, y, size}`: a rubber stamp slams on (with a boom) |
| `wall` | wallpaper for `world`, `desktop`, `reply`, `watch`: `swirl` `dunes` `aurora` `spotlight` (a lit pedestal in a dark room) or an image/video path |

### world (more)
| field | |
|---|---|
| `lines` | words **placed in the world**: `[{"text": "started as", "x": 0.06, "y": 0.4, "rx": 58, "rz": -4, "size": 56, "color": "accent"}]` (x, y = offset from the centre as fractions; rx 50–65 lays them on a floor or desk). They move with the shot and reveal as they're said; no flat caption then |
| `props` | images on keyframes: `[{"src": "assets/doc.png", "w": 0.11, "keys": [{"at": 0.9, "x": 0.3, "y": -0.9, "r": -30}, {"at": 1.3, "x": 0.3, "y": 0.06, "r": 8, "ease": "in3"}], "burst": {"at": 1.3, "colors": [...]}, "sparkle": true}]`: an object dropping in, a mascot walking past, a file flying in. Transparent PNGs: `node engine/shoot.mjs file:///…/prop.html assets/prop.png --transparent` |

### desktop
Wallpaper, a Dock of plain tiles, app windows floating in 3D. `windows: [{src, w, x, y, z, ry, rz, chrome: "app" | "browser" | "none", title, url, dark, in, at}]`,
`push: {win, rect: [x, y, w, h] of that window, at, fill}` (the camera flies into that part of the window), `text`/`pos` caption, `cam` keys.

### reply
An agent app window on a wallpaper. `intro` line, then `text` streams in (on its words when said), and a `thinking` line pulses with the asterisk under it. The camera ends pushed into the text.

### panel
The product's own UI acted out on the words: `src` preview, `title` + `checks` (each ticks when it's said), `bring` + `slider {label, right, from, to, word | at}` (the cursor drags it), `toggle {options, pick, word | at}` (the cursor clicks it), `prompt` typed and sent, then `caption` shows on the preview (bold once the toggle is clicked).

### chapters
A fast feature montage, one card each with a section label: `items: [{label, src | word | glass {text} | code {kicker, title, lines}, text (typed in condensed caps over it), textColor, fx: "shatter" | "wipe" | "blur", dur}]`. Cards change with a glass shatter, a wipe or a blur (they cycle by default). Give the scene `dur` ≈ 0.9 s per card.

### watch
A video page in a browser on a wallpaper: `src` playing in the player, `title`, `channel`, `subs`, `items` (sidebar thumbnails). The camera pushes in under the player and `line` types into the field as it's said, then the `doc {title, sub}` file card pops in.

### More on dm, prompt, search, slam, compare, comments
- dm: `time` ("SUN 19:12" line over the thread), `avatar: false`, `style: "imessage"` (blue bubbles, no camera button), `attach {src, at, load}` (an image sent after the reply: a spinner, then the image; dive into it with `portal`).
- prompt: `style: "desktop"` (the flat desktop composer with `under` dropdowns), `spinner: true` + `load` (the result card loads first).
- search: `nav` (left column), `logo` (an image beside the bar).
- slam: `font: "condensed"` (Anton), `collage: [srcs]` (a tilted wall of the product's own shots behind the words).
- compare: `frame: "app"` (each result in an app window).
- comments: `light: true` + `bg: "light"` (white end card: a pill types `lead` + the keyword, `promise` under it), `thread [{user, text}]` (real comments; otherwise grey placeholder rows), `keyboard` (on by default with `light`).
