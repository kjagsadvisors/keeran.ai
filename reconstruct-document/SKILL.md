---
name: reconstruct-document
description: Rebuild a torn or shredded paper document from one overhead photo of the pieces. Count and trace every fragment, fit them back together, return the reconstructed page, a transcription with [unclear] marks and Reconstruction.html, an offline replay where each piece moves from the photo to its place. Use for "put this torn page back together", "reconstruct these shreds" or "what did this ripped document say".
---

# Reconstruct Document

## Check the model first

This needs a vision model that can work through a long visual puzzle. In ChatGPT use Work with **GPT-6.3 Astra** or newer. A prompt can't switch the model. If you aren't running on Astra or another model that can inspect the photo at full resolution, say so and stop.

## Rebuild the page

1. Work from the original photo at full resolution. Count every visible fragment, including blank ones and pieces that touch. Trace each fragment's real torn outline as a polygon in photo pixels and number it.
2. Find anchors: titles, rules, margins, columns, printed lines, split words, email addresses, page numbers. Place those first, then the text pieces around them, then the blank pieces by edge shape and paper margins.
3. Check every join. Torn edges should mate and text lines should continue straight across. If two fragments come out one line apart, fix them. Say which placements are approximate (blank margins usually are).
4. Never invent content. Where a word is missing or unreadable, write [unclear]. Don't fill gaps from what you think the document is, even if you recognise it.

## Deliver

- `reconstructed-page.png`: the assembled page.
- `piece-placement-key.png`: the page with every fragment's number on it.
- The transcription in reading order, [unclear] where the pieces can't support a word.
- `Reconstruction.html`: one offline file. Use `scripts/replay.html` as the template: fill the two JSON script tags (`reconstruction-data` with the pieces, `registered-textures` with the photo and cutouts as data URLs), the transcript and the disclosure line. Embed `{"photo": {"w","h"}, "page": {"w","h"}, "pieces": [{"n", "outline": [[x,y],...], "to": {"x","y","rotate","scale"}, "approx": bool}]}` as JSON. It opens paused on the photo. Play moves every piece from its spot in the photo to its place on the page, with a scrubber, a before/after toggle, a numbers switch and the transcript below.

Test the file at phone width before handing it back: it opens paused, Play and the scrubber move the pieces, and numbers line up with the key.

Tell the person how many fragments you found, which placements are approximate and what's missing. The photo stays in the file, so keep it private if the document is.
