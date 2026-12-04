# launch-video, a Claude Code skill

Makes product launch videos in code, rendered to MP4 in about 20-45 seconds. Two styles:

- **Kinetic** (the original): words land on the voiceover, keyword pills, counters, a glowing logo reveal, your
  product UI with camera moves, cursor clicks and notification toasts.
- **App ad** (new): for a mobile app. Your real screen recording plays inside a 3D iPhone the camera moves around,
  with short text cards on the beat, solid brand colours and a wordmark end card. Mostly music; a voiced hook and
  outro if you want them.

Also in this version:
- **Brand from a link:** give it your website and it pulls the logo, colours and fonts with context.dev
  (`brand.py`; an API key or the context.dev MCP).
- **Voiceover:** record yourself line by line (teleprompter), or use Fish Audio / ElevenLabs voices; optional
  Auphonic mastering. It transcribes your takes, so the captions follow what you actually said.
- **A real song:** set it as the music and it lines the drop up with the reveal and snaps cuts to the beat. You also
  get an `-upload.mp4` without the song, to post with the platform's licensed sound.
- **Desktop chat look:** the terminal beats can look like the Claude Code desktop app.

## Install

Paste this link into Claude Code and say "set up the launch-video skill":

`https://github.com/kjagsadvisors/keeran.ai/tree/main/launch-video`

Claude copies it into `~/.claude/skills/`, checks what's missing on your Mac, and asks you once: "Can I install the
tools I need?" Say yes and it installs them. Then say "make a launch video for my product", or for a phone app, "make
an app launch video from this screen recording" (or run `/launch-video`).

Fish Audio, ElevenLabs, Auphonic and context.dev are optional; Claude only asks for a key if you pick one of them.

Examples: `examples/launch-skill` (the video that announced this skill) and `examples/app-ad` (an app ad; add your
own screen recording, see its README).
