# screen-hop, a Claude Code skill

Your summer as one continuous pull back through your own photos: each photo holds for a beat, then the camera jumps
out in stop-motion and the photo is now on something in the next one: the laptop at the villa, a phone on a tripod,
the TV on the rooftop, a reflection in someone's sunglasses, a gold mirror, a print on a friend's T-shirt. Ten
photos, ten seconds, square MP4.

- **Your photos, placed for real.** Every photo is fitted to the surface's actual shape (lens outlines, screen glass
  inside the bezel, the folds of a shirt), with that surface's glare or shading laid back on top, so it reads as
  being there, not pasted on.
- **You pick, Claude judges.** You upload 10-20 photos from one trip or summer. Claude checks each one (looks good,
  right people, fits the vibe), finds the surfaces that can hold another photo, orders them so the colors carry from
  one to the next, and tells you why each photo sits where it does before rendering.
- **On the beat.** Cut to "vintage vuitton" by earfzilla: 25 frames per hop, five hard jumps then a hold. The
  skill pulls the exact song off the reel by itself.
- **Two looks.** Hard on-camera flash, or light and airy.
- **Ready to post.** You get a preview with your song and an `-upload.mp4` without it, so you add the official
  sound in Instagram or TikTok.

## Install

Works in Claude chat (claude.ai, the desktop and phone apps), Cowork and Claude Code.

**Claude chat or Cowork:** paste this link and say "set up the screen-hop skill and make me a screen-hop with these
photos", with your photos attached:

`https://github.com/kjagsadvisors/keeran.ai/tree/main/screen-hop`

Code execution has to be on (Settings → Capabilities). Claude installs what it needs with pip. The sandbox usually
can't reach Instagram, so the video comes out without the song: add "vintage vuitton" by earfzilla in Instagram's
music picker when you post.

**Claude Code:** paste the same link and say "set up the screen-hop skill". Claude copies the folder into
`~/.claude/skills/` and installs what's missing (ffmpeg, yt-dlp, Python with OpenCV and NumPy). Then drop in your
photos and say "make a screen-hop with these".

Example spec: `examples/spec.json`.
