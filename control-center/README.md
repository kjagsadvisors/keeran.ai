# control-center, a Claude Code skill

The iPhone Control Center trend, on your own footage: one calm shot with the real iOS 26 Control Center over it,
Focus opens and Do Not Disturb goes on, the volume slider goes up, your song comes up from muffled to full with the
swipe, and on the drop the panel goes and the edit cuts through your clips on the beat. 9:16 MP4.

- **The real Control Center, not a drawing.** The skill ships with a real iOS 26 screen recording. Claude lifts the
  panel off it (the liquid glass, every icon and toggle, the Focus menu) and lays it over your shot, so it looks
  exactly like the phone. You never have to record one.
- **Your song in Now Playing.** The tile shows your song's cover, title and artist, the way it does when it's playing.
- **The volume drives the music.** The song is low and muffled at the bottom of the slider and opens up as it rises.
- **No footage? Just photos.** Drop in a few photos of your car (or anything) and Claude has Higgsfield turn each one into a video clip first, then builds the reel from those. If you're not on Higgsfield yet, the skill walks you through signing up ([higgsfield.ai](https://higgsfield.ai/?fpr=keeranai), my referral link) and connecting it to Claude.
- **Cut on the beat.** After the drop it cuts through your clips on the beat.
- **Ready to post.** You get a preview with your song and an `-upload.mp4` without it, so you can add the official
  sound in Instagram or TikTok at the start time the script prints.

## Install

Paste this link into Claude Code and say "set up the control-center skill":

`https://github.com/kjagsadvisors/keeran.ai/tree/main/control-center`

Claude copies the folder into `~/.claude/skills/` and installs what's missing (ffmpeg, Python with OpenCV and NumPy).
Then give it one calm shot, your clips and your song (or a few photos), and say "make the control center reel".

Example plan: `examples/plan.json`. Made on a Mac (the Now Playing text uses the system SF Pro font).
