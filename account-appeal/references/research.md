# Research: how other people got the same flag cleared

Goal: dated, first-hand reports of what actually cleared this exact status, plus anything official. Not "10 ways to
beat the shadowban" articles.

## Split it up

Run one subagent per source group in parallel and give each the exact screen wording, the timeframe (the last 3
months, and when the wave started), and this reporting format: handle, date, what they did, how long until it cleared,
URL, and whether their case matches the user's (same screen, nothing left to remove) or only resembles it (a real
cause was found and removed). Tell each subagent to say "found nothing" plainly when that's the result.

## Sources and how to reach them

context.dev does most of this (tools `web-search`, `web-scrape`, `get-news-search`). Load its tools with ToolSearch
first. If the user doesn't have it: free account at https://link.context.dev/keeran-jagadesan (1,000 credits a
month; code KEERAN25OFF takes 25% off if they upgrade; that's Keeran's referral link).

| Source | How | Notes |
|---|---|---|
| Platform help center and policy pages | `web-scrape` markdown | Quote the exact rule. Help pages are often client-rendered; if the scrape is empty, open it in Chrome and read `document.body.innerText`. |
| Reddit post + comments | `web-scrape` with `formats: {"parse": true}` and `parseParams: {"type": "prebuilt", "parser": "reddit-post", "limit": 60}` | `type` and `parser` go *inside* `parseParams`. Use `maxAgeMs: 0` to recheck a thread for new replies. |
| Reddit search | same, parser `reddit-search`, on `https://www.reddit.com/r/<sub>/search/?q=<terms>&restrict_sr=1&sort=new&t=month` | Site-wide search URLs return the front page; search one subreddit at a time. |
| Threads | the user's Chrome: `https://www.threads.com/search?q=<terms>&serp_type=default`, wait 7 s, read innerText, collect `a[href*="/post/"]` | Login-walled; the public web only shows what Google indexed. |
| X | `web-search` with `includeDomains: ["x.com","twitter.com"]`, then `web-scrape` the post | Also check replies to the platform head (@mosseri for Instagram) and the platform's creator accounts. |
| TikTok | `web-scrape` parsers `tiktok-feed` on hashtag URLs (`/tag/<name>`), `tiktok-video`, `tiktok-comments` | TikTok keyword search needs a login and fails; use hashtags and `site:tiktok.com` searches. Comments are full of "recovery hacker" scams. |
| YouTube | `web-search` with `includeDomains: ["youtube.com"]`, then `web-scrape` markdown on the video URL | Markdown returns the transcript. Most results are generic. |
| Trade press | `get-news-search`, plus Social Media Today, The Verge, TechCrunch, Engadget | For official statements. |

Reddit can't be opened in the Chrome extension (blocked), so use the parser.

## Good queries

Use the exact screen text in quotes first, then plain-language versions:
`"<exact screen text>"`, `<platform> <flag name> fixed`, `<platform> <flag name> lifted`, `<flag name> came back`,
`<platform> recommendation eligibility <flag>`, `<flag> support said`, and the subreddit flair "Help" listing sorted by
new.

## Reporting back

- Lead with the answer: is there a known fix for *their* version, yes or no, and how many matching unresolved cases.
- Then what cleared the near-miss cases (usually: a hidden copy of the cause was still there).
- Then any second-hand account of how the platform's system works (support calls relayed by creators), labelled
  second-hand.
- Then what doesn't work (paid recovery services, mass reports, repeated appeals, account-type switching).
- Say which sources you couldn't search (login walls, private groups) so "nothing found" isn't overclaimed.
- Every item gets a date and a link. Save as `research.md`.
