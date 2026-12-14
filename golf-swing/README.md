# Golf Swing

Upload one swing and get an interactive replay with a hand trail, downswing timing, side-by-side setup and impact frames, feedback on your shot and a drill to try next.

## Try it in ChatGPT

Attach a video of one swing in Work with Astra. Paste this prompt.

> Use the golf-swing skill at https://github.com/kjagsadvisors/keeran.ai/tree/main/golf-swing. Read SKILL.md and use the scripts in that folder. Slow down my swing, trace my hands and count the frames from the top to impact. Give me a standalone HTML replay I can open on my phone. Point out one thing I can check on my next shot.

If your chat can't open GitHub, attach the skill folder as a ZIP along with the video. Use a session that can read video and run Python with FFmpeg.

## Use it in Claude Code or Codex

Give your agent this folder’s URL and ask it to install the golf-swing skill. Attach your clip and ask for a swing replay. The tool uses Python 3, Pillow and FFmpeg. It runs locally wherever your agent executes the code.

## How to film

Keep the camera still. Leave room above your head for the club and keep the ball in view. A few seconds before and after the strike help. Use the original recording when you can.

## What you get

Open the HTML file in a browser. Jump to setup, top, impact or finish. Press Play for quarter speed, use the slider or step one frame at a time. Toggle Trail to see the untouched frames underneath. The arc fills from the top of your backswing to impact. Scroll down for feedback and your next drill. Tap Overlay and drag the slider to compare your setup with impact. Tap Side by side to put both frames back on screen. Dashed lines mark grip height when the hands are visible.

The count starts at zero at the top. Seconds come from the clip’s timestamps. If you filmed in slow motion, tell your agent the capture and playback rates. A single view can show what the hands did in the image. It can’t reliably give you club speed, face angle or a 3D swing path.

The replay embeds frames of your own video. Keep it private unless you mean to share it.
