# House style: measured

Two halves, measured frame by frame with `measure.py`: **the edit** from 10 top information-dense talking-head reels
(the creator's 7 most viewed plus 3 latest), and **the finish** from 9 reels by Shaan
([@viashaan](https://instagram.com/viashaan)), whose warm personal-brand look is the model for everything that isn't the edit.
Re-measure any creator yourself: `python3 measure.py <reels> --out study/x && python3 measure.py --summary study/x`.

## What each half brings

**The edit.** It looks like nobody edited it. One locked-off phone shot, daylight, lav mic visible, no grade.
Engagement comes from *information density*, not effects: every few seconds the real thing being named (a website, a
tweet, a product page, a doc) appears on screen while it's said. Breath-free cuts, so the speaker lands ~260 wpm.
`PATTERN.md` is a second-by-second asset log of what that looks like.

**The finish (Shaan).** Warm tungsten rooms (lamps, wood, brown/amber), cinematic. Type that lives *in the room*: bold
sans mixed with an italic serif for the emotional word, words placed behind the head. A heavy, bassy music bed under
everything. A gold-chrome comment word at the end. His talking reels hold 1.0-1.4 s per shot.

**The house = that edit, Shaan's finish.** The edit's grammar for 90% of the runtime, Shaan's moves rationed to the
moments that matter (the hook word, one emotional line, the CTA), plus his warmth and a bassy bed.

## Numbers

| | The edit (10 reels) | Shaan's talking reels (5) | House rule |
|---|---|---|---|
| Length | 57 s median (27-97) | 33-49 s | 30-60 s; one idea |
| First word | 0.0 s | 0.0 s | first word on frame 1, no intro, no logo |
| Speech rate | 262 wpm | ~210 wpm | cut every breath and pause: gap between kept phrases 0.10 s |
| Visual change | 5.6 per 10 s (one every ~1.8 s) | 4-7 per 10 s | something changes every 1.5-3 s |
| ...from screenshot cards | ~21 card on/offs per reel | rare | the main engine: a card every time a real thing is named |
| ...from jump cuts | 6 per reel | 2-16 | natural ones from tightening, not added |
| ...from punch-ins | 1.5 per reel, scale 1.09 median, max 1.41 | 0-1 | 1.18 / 1.28 alternated, every 2.6-4.5 s on face-only stretches, cap 1.4 |
| Median hold | 1.5 s | 1.0-1.4 s | |
| Captions | ~3 words, small, white, no box; big bold words only on 5-6 key phrases | 2-6 words, placed in the scene, sans + italic serif | the render carries only the 5-6 big words, depth beats and the CTA; running captions are optional (see SKILL.md) |
| SFX | on 11% of cuts | ~30% of cuts | cursor clicks, ticks, a hit on big words, a boom under depth beats and the CTA. No whooshes, swipes or pops |
| Music | light or none | heavy bass bed (low end +9 to +18 dB) | always a bed, ducked under voice (-21 dB, sidechain) |
| Speech level | -17 dB RMS | -17 dB RMS | loudnorm -15 LUFS on voice, final ≈ -14 LUFS |
| End | cut right on the last word | 0-2 s tail | end within 0.3 s of the last word |
| CTA | "comment X", spoken, caption only | "Comment WORD and I'll send you…" with a gold-chrome word | Shaan's: gold word, italic-serif promise |

## Do / don't (check every frame against this)

- Do: real screenshots of the exact thing being said, up while it's said (0.8 s minimum, the full sentence usually).
- Do: highlight the exact line with a yellow marker sweep (#FFE14D, 0.3 s left to right); on dark UI a 4 px outline box instead.
- Do: keep an asset on screen ~90% of the runtime, panels above/overlapping the head, never over the face.
- Do: give every asset a second beat 0.5-1.5 s in (highlight sweep, cursor click, scroll, counter, items ticking in).
- Do: depth words only in headroom (above the head). If the take is a tight selfie, keep them short or set `front: true`.
- Don't: transitions, slides, wipes, spinning, particles, emoji confetti, typewriter text, glow on every word, "AI video" gradients.
- Don't: more than two depth beats per reel; more than one badge.
- Don't: hold a full-frame card over 1.5 s. Go back to the face.
- Don't borrow identity: not another creator's room, face, music, series names, handles or words.
