# The bar: what a 78 s list reel puts on screen

An asset log of a top-performing "six accounts to follow" talking-head reel, read at 4 fps against the word timings.
This is the density every house edit is checked against. Names are left out; the pattern is what matters.

## The layout that never changes

- The speaker sits back in a chair, framed wide: knees to well above the head. Warm lamp light, golden hour from a window.
- **Split frame.** The asset lives in the top ~45% (y 0 to ~860 px of 1920). The head sits at y ~700-900, so the
  cut-out of head and shoulders overlaps the bottom edge of every asset. That overlap is what makes it look like one
  shot instead of "graphics on a video".
- The asset area is almost never empty. Face-only time is ~6 s of 78 s.
- Something moves or changes every 0.5-1.5 s, inside one asset as much as between assets.

## Asset log

| t (s) | what's said | on screen | component |
|---|---|---|---|
| 0.0-3.4 | the credibility line | 6 real photos of the speaker with well-known people drop in one by one as white-bordered polaroids, slightly rotated, piling up | `stack` |
| 0.0-3.4 | (hook) | big two-line white caption of the hook | `word` |
| 3.5-5.6 | the setup | real b-roll of the speaker, top half | `panel` video |
| 7.0-7.8 | "keep up" | "KEEP UP" big, then ~15 AI app logos burst out around it | `word` + `logos` burst |
| 9.2-11.0 | "these six accounts" | 6 profile flashes, 0.25 s each, blurred, numbered 1-6 | `teaser` |
| 11.2-21.5 | account #1 | a progress row of 6 avatars appears at the top (current sharp, rest blurred) and stays for the whole list; the account's real profile card fades in; yellow highlighter sweeps their bio line | `tracker` + `panel` + mark |
| 14.0-17.0 | a number about them | real photo + a counter climbing to the true number | `panel` + `word` count |
| 17.2-21.5 | "writes articles" | scrolling screenshot of their real articles; highlighter on a heading | `panel` scroll + mark |
| 21.7-24.5 | account #2 | profile; cursor clicks Follow → Following; highlight on the key word | `panel` + `cursor` |
| 24.7-26.8 | "packages it up" | 3 of their real posts fan in, one playing a video | `panel` stack |
| 27.0-31.0 | how their thing works | a white diagram: folder → 3 agent icons, check marks tick in one by one | `html` |
| 31.2-35.5 | account #3 | profile + cursor follow + highlight bio | `panel` |
| 35.7-36.4 | a throwaway joke | a meme photo | `panel` (reaction) |
| 36.5-41.4 | "new tools every day" | their post with a playing video; tool names appear as pills one per word, cursor clicks one | `panel` + `list` chips |
| 41.5-50.0 | account #4 | profile + a pixel sticker on the pun word; a post with video; a dollar counter | `panel` + `sticker` + `word` count |
| 50.2-54.7 | account #5, a newsletter | site screenshot; ranked list where the speaker's own newsletter lands at #1 as a joke | `list` + `sticker` |
| 54.7-58.0 | "two emails a week" | calendar row M-S, the two send days light up | `html` |
| 58.2-61.0 | "tools worth trying" | long list screenshot, highlights on tool names | `panel` + marks |
| 61.5-64.8 | account #6, "underrated" | profile + "UNDERRATED" big + pixel diamond sticker | `panel` + `word` + `sticker` |
| 66.2-69.5 | big companies named | each logo pops on its name; one gets dragged away by a cursor | `logos` |
| 69.7-75.0 | "takes on new models" | their posts, a chart that fills in, highlights | `panel` |
| 75.0-78.0 | "linked in my bio" | the speaker's own landing page, a starburst, "BIO" big | `panel` + `sticker` + `word` |

## What it adds up to

- **Every proper noun gets its real asset, the moment it's said.** People = their real profile. Numbers = a counter.
  Companies = their logo. Claims = the post or article that proves it. Jokes = a meme or pixel sticker.
- **Assets have a second beat.** Nearly every one does something 0.5-1.5 s after it lands: highlighter sweep, cursor
  click, scroll, counter, icons ticking in. That keeps the eye moving without cutting.
- **Small fades in, cuts out.** Assets fade in over ~0.15-0.25 s and leave on a hard cut to the next one.
- **Big words only on the key 5-6 phrases.** Running captions, if any, are small and plain.
- **Self-promo rides inside the content**, and the CTA is a real page, not a graphic.
