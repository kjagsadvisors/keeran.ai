# The design system

It comes from [keeranai.com/mediakit](https://keeranai.com/mediakit): a dark page, one bright accent, very large tight headings, thin lines and square corners. You may use all of it. Replace Keeran's name, photo, words, brands and reels with the creator's own.

## Choose a direction

**Keeran's design:** leave `theme` in `kit/profile.json` alone.

**The creator's brand:** look at their real site first and take the colours from it. Then set:

| Name | Used for |
|---|---|
| `bg` | Page background |
| `panel` | Cards |
| `ink`, `soft`, `mid` | Main text, body text, small labels |
| `line` | Dividers and card borders |
| `accent`, `accent2` | Buttons, selected tabs, charts; the second pie slice |
| `onAccent` | Text on the accent colour |

Light and dark both work. Check contrast: `mid` on `bg` and `onAccent` on `accent` need at least 4.5 to 1. To change fonts, put the files in `kit/fonts/`, then edit the three `@font-face` rules in `src/style.css`, the font list in `build.mjs`, and the .ttf names in `lib/pdf.js`. Check that the font's licence allows it.

## Type

| Role | Font | Size |
|---|---|---|
| Name | Geist Black, capitals | Fits the longest word, up to 140px |
| Section heading | Geist Black, capitals | 38 to 68px |
| Big number | Geist Regular | 32px on phones, 48px on desktop |
| Body | Geist Regular | 18px |
| Label, button, tab | Geist Mono, capitals, spaced | 12 to 13px |

## Layout

- Phones: one column, 16px margins, 8px gaps, the contact button fixed at the bottom.
- 900px and wider: headings left, content right, 48px margins. Stats and reels use the full width.
- Every tap target is at least 44px high.

## Components

All in `src/app.js` and `src/style.css`.

| Component | What it does |
|---|---|
| Hero | Photo fading into the background, name, one line, total followers, a tile per account |
| About | Short bio, topics, offer, contact, Save as PDF, Share |
| Brands | Logo tiles |
| Stats | A tab per platform. Shows the source and date |
| Card | Label, number, change arrow, note. Up is the accent colour, down is grey, unknown shows nothing. An older number says "as of" its date |
| Pie and bars | Gender, age, countries, cities. Hover or tap highlights one part |
| Sponsored reels | Covers with views, likes and comments, filtered by brand. Plays on the page |
| PDF | The same look on up to three pages, made fresh for each download |

Empty parts disappear, so a new creator with one account still gets a finished page. Don't fill gaps with placeholder brands or numbers.

## Taste

One accent colour. No gradients behind text, rounded card grids, emoji or drop shadows. Short words. If the name covers the face, move the photo with `photoPosition` (across, then down, such as `70% 30%`).
