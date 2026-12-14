---
name: golf-swing
description: Review a user's golf swing video and produce a standalone interactive slow-motion replay with a visible hand trail, setup, top, impact and finish markers, and a measured frame count from top to impact. Use for swing timing, grip movement, simulator swings or comparing two recorded shots.
---

# Golf Swing

Deliver a replay of the user’s actual shot, a short observation supported by named frames and a drill the golfer can try on the next shot. Include the observation and drill inside the HTML file below the replay. Work from the original file if possible. Frame numbers in a converted preview can differ from the source.

## Choose the shot

Use the golfer and swing requested. For a long session, inspect a low-resolution contact sheet first and check likely strikes with adjacent frames and the sound. Prefer a steady angle with visible hands and ball. If multiple people fit and the user gave no way to distinguish them, ask which to use. If several swings belong to the same golfer, choose the clearest one unless the request calls for comparison.

## Measure it

The included tool needs Python 3.9+, Pillow and FFmpeg on PATH. Run from the skill directory. Choose a short window in seconds beginning before takeaway. Use a fresh working directory per shot.

```sh
python3 scripts/swing.py extract shot.mov frames --start 0 --seconds 4
```

Read the numbered contact sheets in `frames/`. Open the individual JPEGs around each event at full resolution. Each index is zero-based within the extracted window. The timestamps in `frames.json` refer to the source timeline. Extraction uses native timestamps and at most 480 frames. Shorten the window for high-speed footage.

- **Setup** is the last settled address before the club starts back.
- **Top** is when the grip first reaches its highest visible position before reversing. If the grip stays level for several frames, give the plausible interval and say which edge you chose.
- **Impact** is the closest visible frame to contact. Inspect the last stationary ball and the first movement, then cross-check with the strike sound if clear. Disclose the bracket if contact falls between frames.
- **Finish** is a clear follow-through frame after the strike.

If a required event is obscured but can be bracketed, label it as an estimate. If it cannot be located, show the useful frames, explain the missing evidence and request a wider angle instead of inventing an event. For slow-motion exports use playback time unless the true capture rate is known.

## Draw the trail

Mark the centre of the grip between the hands in each visible frame from setup through impact. Read coordinates on the **extracted JPEGs**, origin at top left, x right and y down. For fast motion inspect consecutive crops. Visual tracking or optical flow can help, but check for drift at the top and strike. Omit hidden frames. Only adjacent marks are connected. A hand trail cannot establish the full clubhead path.

Write `marks.json` with integer event indices and grip rows of the form `[frame, x, y]` in ascending order. The numbers below illustrate the format with a shortened trail. Replace them with measurements from the current clip.

```json
{
  "setup": 16,
  "top": 37,
  "impact": 48,
  "finish": 72,
  "grip": [[36, 214, 237], [37, 210, 230], [38, 212, 233]],
  "note": "The grip pauses briefly at the top in frames 37 and 38.",
  "drill": "Film three swings with the same club. Compare the length of the pause on each one."
}
```

If the hands cannot be tracked, supply an empty grip array and mention why. The tool hides the trail control. Keep the note short and specific to this swing. Give one practical drill tied to that observation, including what the golfer should compare. The viewer shows setup and impact side by side and highlights marked grips. Avoid guessing at causes or prescribing a correction from a single view.

```sh
python3 scripts/swing.py build frames marks.json swing-review.html
```

## Check the result

Verify the trail over the image at setup, transition and strike. Test the four jumps, one-frame steps and playback where a browser is available. Report elapsed frames as impact index minus top index. Check seconds by subtracting presentation timestamps. For comparisons use the same definition of the top and compare time across different frame rates.

Return the HTML as a file. All images are embedded. Keep the source, marks and replay out of public repositories. If the full toolchain is unavailable, use the session’s video reader and code environment to construct an equivalent replay, or state what you could measure and which output remains unavailable.
