---
name: cut-notes
description: Frame-accurate video review inside Claude, like Frame.io. Claude publishes Cut Notes (cut-notes.html, next to this file) once as the user's own private artifact with a database, loads each render into it, and the user pauses anywhere and types a note that pins to that exact frame. When they say "done", Claude reads the notes, makes each change, replies on every note with what it changed, and loads the next round. Use for "review this render", "let me leave notes on the video", "Cut Notes", "frame.io in Claude", or after any video render the user should review, instead of sending a file path or opening QuickTime.
---

# cut-notes

Cut Notes is one HTML page (`cut-notes.html`, next to this file). Published as an artifact with the `db` capability, it
becomes a shared review room: Claude puts the video in, the user's notes come back to Claude, and Claude's replies show
under each note. Opened on its own (no database), it still works locally: drop a video in, take notes, "Copy for Claude".

## Set it up (once per project or video)

Needs a Claude app that can publish artifacts (Claude Code in the Claude desktop app, or claude.ai). In a plain
terminal with no artifact tools, open `cut-notes.html` in a browser instead and use "Copy for Claude".

1. Publish `cut-notes.html` as a new artifact (title "Cut Notes — <project>"). Then declare its capabilities:
   `{"assets": {}, "db": {}, "user": {}}`. Without `db` the page falls back to local mode.
2. Give the user the link. Reuse the same artifact for every round of the same video.

## Every render

1. Make the review copy with `review-copy.sh <render>` (next to this file). It writes `<render>-cutnotes.mp4`: H.264,
   720p on the short side, bitrate sized for the length so it lands under ~15 MB, and prints the fps. Needs ffmpeg
   (`brew install ffmpeg`, Windows `winget install ffmpeg`). If it says the file is still over 15 MB, skip the upload,
   tell the user the full render's path, and they drop it into the page themselves.
2. Upload it as an asset of the artifact.
3. Write `review/current` = `{src: "<asset url>", name: "<file name>", fps: <frame rate>, round: <previous + 1>}`
   (first round is 1; use `ifVersion` when the doc exists). The page switches to the new video and shows that round's notes.
4. Send the link and say what changed. Never point the user at a file path or QuickTime instead.

## When the user says "done"

1. Read the `notes` collection; take the notes whose `round` is the current round and whose `status` is `open`.
   Each note has `t` (seconds), `tc` (HH:MM:SS:FF), `frame`, `fps` and `text`. `review/status` says `{state:"done"}`.
2. Look at the frame each note is pinned to before changing anything. Make every change.
3. On each note, `update` → `{status: "fixed", reply: "<one line: what you changed>"}`. If you couldn't, leave it
   `open` and put the reason in `reply`.
4. Render, then load the new round (step "Every render"). Old rounds stay in the database.

## Data

| Path | Shape |
|---|---|
| `notes/<id>` | `{t, tc, frame, fps, text, status: "open" \| "resolved" \| "fixed", reply?, round, created}` |
| `review/current` | `{src, name, fps, round}` |
| `review/status` | `{state: "done", round, open, at}` (written by the page's "I'm done reviewing" button) |

Keys on the page: Space/K play, ←/→ one frame, Shift+←/→ one second, N or just type to start a note (it pins to the
frame on screen), Enter saves, Shift+Enter new line, Esc cancels.
