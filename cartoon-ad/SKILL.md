---
name: cartoon-ad
description: Make a 30-second 3D animated story ad for any business (a product, a service or an app), the cartoon character ads brands are running on Facebook and Instagram, with Claude and the Higgsfield connector. Claude writes a short story where the business fixes one person's problem, locks the character and the product in two reference pictures, makes two 15-second narrated vertical clips, then joins them with captions and an end card. Use for "make a cartoon ad", "animated story ad for my business", "3D mascot ad", "animate my business" or "make one of those cartoon Meta ads".
---

# Cartoon Ad

One relatable person, one problem, the business that fixes it, told as a stylised 3D animated short with a narrator. 9:16, about 30 seconds plus a 2-second end card.

## Higgsfield first

This runs on the Higgsfield connector in Claude (Settings → Connectors → Higgsfield).

- No Higgsfield account, or no Higgsfield tools in this chat: stop before anything else. Send the person to https://higgsfield.ai/?fpr=keeranai&fp_sid=cartoon to make an account (Keeran's referral link), then walk them through adding the connector in Settings → Connectors, signing in, and turning it on for the chat from the + menu. Then have them send the prompt again.
- No credits: say so and stop. Check the cost with `estimate_image_cost` and `estimate_video_cost` and say it before generating the clips.

## Steps

1. **The business.** It's at the bottom of the prompt after "My business:". If it's empty, ask one question, then go on. Use only what they tell you: no prices, discounts, guarantees or numbers they didn't give.
2. **The story, about 70 spoken words.** Line one: one relatable person with the exact problem the business fixes. About a third of the way in, the business shows up the way a customer really meets it (the van pulls up, the app opens, the shop door). Then a quick before and after ("Day one... Week two... A month later..."). End on the payoff and one short brand line with the business name. Show the script and keep going.
3. **Two reference pictures** with `generate_image`, 9:16: the character, full body, adult proportions unless the story needs a kid; and the product, shop, van or app screen in the same style. Every later generation uses both as references so the character stays the same.
4. **Two clips** with `generate_video`, Seedance 2.5 (or the newest Seedance in the connector), 15 seconds each, 9:16, both reference pictures attached. Each clip carries half the script as built-in narration from a warm male or female narrator, with soft music. Slow camera moves, big readable acting.
5. **Assemble.** Join the clips, add the script as small captions near the bottom (2 to 4 words at a time, synced to the narration) and end on a 2-second card: the product picture with the business name and one short line. Use Higgsfield's editing room if it's available; if you can run code, ffmpeg works too. Hand back the finished ad and the total credits.

## Style rules

- Describe the look as "stylised 3D animated feature film": big expressive eyes, soft rounded shapes, warm cinematic lighting.
- Never write Pixar, Disney or any other studio, film or character name in a generation prompt.
- Never copy an existing cartoon character or make a lookalike. Original characters only.
- Keep the business's real name, colours and product as they gave them. Don't invent a logo they didn't give you.

## Example

Keeran's run, for a made-up mobile dog grooming van called "Bubble Bus": two reference pictures (the owner and the van), two 15-second Seedance 2.5 clips with built-in narration, joined with captions and an end card. 32 seconds, 212 credits.
