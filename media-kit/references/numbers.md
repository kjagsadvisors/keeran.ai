# Keep your numbers honest

A brand can ask for a screenshot. The page should match it.

## The rules

1. **One source per platform, named on the page.** Choose it once and stay with it. If it has to change, say so in `sources`.
2. **Never mix sources or dates,** least of all in a rate. Engagement rate here is accounts engaged divided by accounts reached, so both must come from the same place in the same save. If they don't, the page hides the rate.
3. **An API and the app's own dashboard can disagree about the same "30 days".** They may use different dates, refresh at different times, or count differently.
4. **Only show a change when both periods come from the same source.** The page never compares saved numbers from two sources.
5. **Stop when a number makes no sense.** Interactions falling while views rise is a sign that the source or the dates changed.
6. **Leave out what you can't see, and say so.** Not 0, not a guess, not last month's number with today's date.
7. **Check again after saving.** Read the update address, compare it with the source, then look at the page.

## A real example

These rules came from the first live update of the kit this skill is based on:

- The agent read an Instagram connector. The numbers already on the page came from the Insights page. Both said "last 30 days".
- Views came out about 5% higher and interactions about 10% lower than the Insights page showed.
- The connector had no "accounts engaged" number. The old one stayed next to a new "accounts reached", so the engagement rate mixed two sources.
- The agent then asked the connector for its own last-30-days window. Views still didn't match the Insights page, which doesn't show its exact dates. So don't expect the two to match, and don't name a cause you can't prove.
- Likes and comments on one reel differed depending on where they were read. Pick one place for all reels and keep to it.

## Where to find each number

Menus move, so go by the label.

| Number | Where |
|---|---|
| Views, accounts reached (Viewers), accounts engaged, interactions, profile visits, non-follower share | Instagram on the web, `instagram.com/accounts/insights/?timeframe=30`, or Professional dashboard, Insights, Last 30 days |
| Age, gender, countries, cities | Instagram Insights, audience. The phone app usually shows the most |
| Average and top reel | Every reel posted in the last 30 days on the profile. Leave out trial reels. If you can't see them all, leave these blank |
| Reel views, likes, comments | The reel itself |
| Newsletter | The newsletter tool's own dashboard, last 4 weeks. Use active subscribers |

Total followers adds up the social accounts and leaves newsletter subscribers out.

## What the site refuses

One bad value rejects the whole update and saves nothing: unknown fields, text where a number belongs, percentages over 100, engaged higher than reached, reached higher than views, and jumps that look like a typo (17,411 sent as 174,110). If a real number is refused as too big a jump, put it in `kit/metrics.json` and publish, so a person has looked at it.
