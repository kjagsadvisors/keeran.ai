---
name: media-kit
description: Build a creator's media kit website and keep its numbers current. Makes a one-page site (hero, about, brand partners, stats by platform, audience charts, sponsored reels that play on the page), a matching PDF, and a private update address that Muse or another agent can post fresh numbers to. Uses the creator's own brand or Keeran's design system. Use when someone wants a media kit, a creator or influencer press kit, a page to send to brands or sponsors, a Beacons-style media kit on their own site, or wants an agent such as Muse to update their follower and reach numbers.
---

# Media kit

You are building one page a creator can send to brands, on their own domain, with numbers that stay true. The finished code is in `starter/`. Copy it and fill it in. Don't rewrite it from scratch.

Three rules hold the whole way through:

1. **Real numbers only.** Every number comes from a page or file the creator shows you or lets you open. Never estimate, and never carry a number over from an example. Unknown stays `null` and the page leaves it out.
2. **Ask before anything goes public.** Show the preview first. Deploying, changing a domain and sending the page to anyone each need a clear yes.
3. **Keys never appear in chat, files or commits.** Follow the steps in [publish.md](references/publish.md), which keep them out of sight.

## 1. Find out what they have

Ask in one short message, and only for what you can't find yourself:

- Name, one line on what they do, contact email, and a link to their site if they have one
- Instagram handle, plus any other accounts to show: TikTok, YouTube, LinkedIn, X, newsletter
- One good photo of them, .jpg or .png
- Brands they have worked with, and links to those reels. List only brands the creator confirms
- The look: **their own brand** (from their site, logo or colours) or **Keeran's design** as it comes
- Where it should live: a page on their current site, or a new one

Leave rates off the page unless they ask for them. "Rates are by email" is the default.

If they send a media kit they like, copy its structure and never its photos, words, numbers or logos.

## 2. Set up the project

Copy `starter/` to a folder of theirs, such as `~/media-kit`, and run `npm install` and `node test.mjs` (Node 22.2 or newer). If their site already has a repo, read [publish.md](references/publish.md#adding-it-to-a-site-they-already-have) first.

Then fill in:

- `kit/profile.json`: words, links, brands, reels and colours
- `kit/metrics.json`: numbers, where each group came from (`sources`) and the day you read them (`updated`, as `2026-12-23`)
- `kit/images/`: the photo, square brand logos, and a cover for each reel. Only .jpg and .png work

A brand is `{ "name": "Acme", "logo": "acme.png" }`. A reel is `{ "code": "ABC123", "brand": "Acme", "cover": "ABC123.jpg" }`, where the code comes from `instagram.com/reel/ABC123/`. Add `"opensOnInstagram": true` if Instagram won't play that reel inside other sites (test each one). Use brand logos from the brand's own site or press page.

Design choices are in [design-system.md](references/design-system.md). Read it before changing any styles.

## 3. Collect the numbers

Read [numbers.md](references/numbers.md) first. It explains which source to use and the mistakes that make a media kit wrong. Use the creator's own signed-in browser if they allow it, or screenshots they send. Read only. Don't post, follow or change settings.

## 4. Preview

Run `node dev.mjs` and open the address it prints. Add `?missing=1` to mark every number that has no value yet. Check:

- Phone width (375 and 320) and desktop, with nothing cut off or scrolling sideways
- Every number against its source
- Each tab, the brand filter, a reel playing, Share, and Save as PDF (open the PDF and look at every page)

Show the creator the preview, list what is missing, and ask for changes before asking to publish.

## 5. Publish

After a clear yes, follow [publish.md](references/publish.md). Open the live page and PDF yourself before saying it is done.

## 6. Connect the agent that updates it

Every build writes `UPDATE-PROMPT.md` for this creator's accounts. [agent-update.md](references/agent-update.md) covers connecting Muse or another agent, choosing between an app dashboard and a connector, and what to check after the first run. Always do the first run with the creator and compare the result with the source yourself.

## Finish

Tell the creator the live address, what is missing, which source each group of numbers uses, how often it updates, and how to change words or add a reel. Say plainly what you did not check.
