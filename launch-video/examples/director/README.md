# director example

A 35-second, 16:9 launch reel for this skill, made with this skill in `"look": "director"`. It opens on a 3D hill
rendered in Blender (`engine/worlds/hill.py`): a TV drops onto the crest with a puff of petals, the words float in
the sky, and the camera dives into the TV's screen (Claude Code running the skill) and pulls back onto a desktop.
Then the home composer, a search, an agent streaming the script, the voice panel ticking on each word, the chapter
montage, the condensed slam, and the light comment end card.

Assets (not in the repo; make your own in `assets/`): `opener.mp4` from
`blender -b -P engine/worlds/hill.py -- --screen assets/terminal.png --out render/opener` (then ffmpeg the frames;
it prints the `portal` rect), `terminal.png` and `doc.png` (small HTML files shot with `engine/shoot.mjs`), and
`opener-still*.png` (frames from the render).
