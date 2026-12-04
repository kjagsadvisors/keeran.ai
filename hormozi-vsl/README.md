# hormozi-vsl, a Claude Code skill

Takes an offer that doesn't have a sales video yet and ends with a finished VSL (video sales letter) you can put on your landing page.

**The structure is the VSL framework Alex Hormozi teaches on a whiteboard:**
1. An intro: promise, pain, proof, plan, and a road map.
2. Your process.
3. Each objection, broken in four moves: what they think, why that's wrong, what's actually right, and proof.
4. One clear call to action.

The frame-by-frame breakdown of his lesson and the research behind it are in this folder.

## How it works

- Claude asks you questions about your offer. Your answers become the lines, in your words.
- Then pick one:
  - **On-screen:** record each line yourself, and every word lands on screen as you say it, with your proof in between.
  - **On camera:** film the whole script on your phone, and it cuts your footage line by line with proof shots in between.
- Either way, it renders a 1080p MP4.

## Install

Paste this link into Claude Code and say "set up the hormozi-vsl skill":

`https://github.com/kjagsadvisors/keeran.ai/tree/main/hormozi-vsl`

Claude copies this skill and [launch-video](../launch-video) (the engine it renders with, in this same repo) into
`~/.claude/skills/`, checks what's missing on your Mac, and asks you once: "Can I install the tools I need?" Say yes
and it installs them. Then say "make a VSL for my offer" (or run `/hormozi-vsl`).

Start from `examples/skeleton/plan.json` to see the structure.

Only real proof: every number, review and before/after in your VSL has to be yours.
