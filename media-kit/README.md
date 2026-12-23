# media-kit

A media kit on your own site, with numbers an agent keeps up to date. You get a page for brands, a matching PDF, and a private address where Muse (or another agent) posts fresh numbers.

Live example: [keeranai.com/mediakit](https://keeranai.com/mediakit)

## Set it up

Paste this into Claude Code:

```text
Set up the media-kit skill from https://github.com/kjagsadvisors/keeran.ai and use it to build my media kit.
```

Or copy this folder to `~/.claude/skills/media-kit` and type `/media-kit`.

You need Claude Code, [Node 22.2 or newer](https://nodejs.org), a Vercel account to publish (its free plan is for non-commercial use only), and an Instagram creator or business account for Insights.

## What's inside

- `SKILL.md`: the steps Claude follows
- `references/`: the design system, number rules, publishing and connecting an agent
- `starter/`: the working site. Try it with `npm install`, `node test.mjs` and, once `kit/profile.json` is filled in, `node dev.mjs`

The code is MIT. The Geist fonts are under the SIL Open Font License (`starter/kit/fonts/OFL.txt`).
