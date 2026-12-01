# Platforms: where the status lives and what it means

## Instagram (most detail, since it's the most common case)

### Status pages (web, signed in as the account)

| Page | URL |
|---|---|
| Account Status home | https://www.instagram.com/settings/help/account_status/ |
| Limits to your reach (recommendations) | https://www.instagram.com/settings/help/account_status/limits_to_your_reach/ |
| Removed content | https://www.instagram.com/settings/help/account_status/removed_content/ |
| Features you can't use | https://www.instagram.com/settings/help/account_status/feature_limits/ |
| Payments and subscriptions activity | https://www.instagram.com/accounts/subscriptions/ |
| Accounts Center subscriptions | https://accountscenter.instagram.com/subscriptions/ |

Reading them: navigate, wait about 6 seconds, then read `document.body.innerText` with a JavaScript call and slice
from the page heading. `get_page_text` often returns nothing on these pages. The web pages show *that* a limit
exists but often not *which* item; the app shows details (which features, the flagged item, review buttons), so ask
the user for app screenshots of anything the web won't open.

The web and the app can disagree for hours. The web page has flipped first (a lift showed on the web an hour before
the app) and also lagged (a lifted messaging limit still showed on the web). Trust the app, record both.

### Screens and what they mean

- **"People who don't follow you: your account and content aren't recommended"** — a recommendation restriction. The
  flagged category is listed under Recommendation eligibility in the app (Links, a specific post, the profile,
  unoriginal content).
- **"Review flagged links" with no links listed** ("We can't display all the links affecting your recommendation
  eligibility" / "Some affected links in your profile aren't available here"). The system remembers a link it can't
  show. Known places a link hides: bio links, the website field, story highlights (link stickers), the **story
  archive**, links attached to posts or reels (some paid plans allow this), broadcast channel messages, and the
  website the account used to link (Meta may keep scanning it). One variant of the screen says the hidden links are
  "in your story highlights"; that one has a known fix (remove the highlight sticker).
- **Removed content items** — open each one. The reason text names the rule. "The post may buy or sell things that
  aren't for sale, such as engagement" is Meta's spam rule on engagement-for-reward: captions like "comment X and I'll
  send it to you", "follow me then comment", follow-gated freebies. Removals can arrive in batches weeks after posting
  and target older posts first. Each has a "Request review" button for 179 days.
- **"Features you can't use"** — messaging, comments, live, links. The page offers "confirm your identity or disagree
  with our decision". ID confirmation (the user uploads it) has lifted a messaging limit within the hour.
- **"Review this account before following"** — an anti-scam prompt shown to people about to follow. It cites account
  age, former usernames and country. It isn't an enforcement; no appeal exists. Avoid further username changes.
- **Request verification denied** — notability (press) based; reapply after 30 days. Not an ID check.

### Paid subscriptions (Meta One, Meta Verified)

- Paid support chats can't remove recommendation restrictions; agents say so in writing. Their written summary is
  good evidence; save the chat.
- Meta revokes subscriptions for "policy violation" among other reasons (help page "About revoked subscriptions from
  Meta"). A revoked subscription ends immediately, is often refunded, and the option to buy may disappear. Revocation
  plus refund the same day a restriction lifts is worth recording.

### The account's website

If the account ever linked a site the user controls, make it boring to a link scanner:
- no redirect links on the site (`/go/...` affiliate redirects, link shorteners): link destinations directly with
  `rel="sponsored"`;
- a homepage that's about the person, not a wall of outbound links;
- verify the domain in Meta Business Settings → Brand safety → Domains (meta tag in the homepage `<head>`);
- after deploying, open the Sharing Debugger (developers.facebook.com/tools/debug), paste the URL, click Scrape Again.
  A 206 response code is normal (Meta asks for the first 512 KB). A missing `fb:app_id` warning is cosmetic.

Keep the site off the profile until the flag has been clear for a week.

### Other routes

- In-app Report a problem: once, with screenshots. More reports don't help.
- Meta Business Support (business.facebook.com/business/help) can reach a person when the account's business
  portfolio has ad accounts.
- The in-app support assistant is a bot.

## Facebook

Account status: https://www.facebook.com/account_status (shows the profile and each Page). Same rules as Instagram
for spam and recommendations.

## Threads

Threads profiles are tied to the Instagram account; enforcement can follow. Search is login-walled.

## TikTok

Settings → Account → Account status (app). Web: tiktok.com/setting. Appeals are per video in the app's inbox.

## YouTube

YouTube Studio → Content (restrictions per video) and Studio → Settings → Channel → Feature eligibility. Appeals are
per strike in Studio.

## Others

For any other platform, find the account health or status page first (search "<platform> account health page"),
then follow the same flow. Marketplaces (Amazon Seller Central "Account Health", Etsy, eBay) have formal appeal
forms; the evidence-first approach is the same.
