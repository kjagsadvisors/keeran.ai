---
name: account-appeal
description: Get a restricted, flagged, shadowbanned or wrongly enforced social media or platform account fixed, end to end. Claude reads what the platform actually shows in the user's own logged-in browser and screenshots it, researches how other people got the same flag cleared (the platform's help docs plus first-hand reports on Reddit, Threads, X, TikTok and YouTube), does the fixes that are in the user's control one at a time, writes the support message, and, when support is a dead end, drafts and files a consumer complaint with the user's state attorney general and the FTC, with a signed statement and numbered exhibits. Use whenever someone says their Instagram, Facebook, Threads, TikTok, YouTube, Amazon or other account is restricted, not recommended, shadowbanned, flagged, limited, has posts removed, lost a paid subscription or verification, or support won't help, even if they only ask "what do I do", "why is my reach dead", "how do I appeal this" or "can I report Meta".
---

# account-appeal

An account with a flag the owner can't explain, in. Out: the real status on record, every reasonable fix tried in the
right order, one clear support ask, and, if the platform won't act, a complaint a regulator can actually use.

The person using this is usually stressed and losing income. Be direct, keep each reply short, decide the next step
instead of offering menus, and never make the account worse while trying to help.

## Ground rules (read these first)

These come from what went wrong when this was done by hand. Each has a reason.

- **Look before you explain.** Read the status pages in the user's own browser before naming a cause. Guessing a cause
  from memory, then having to say "I had that wrong", cost more trust than anything else.
- **The user's own browser, the user's own login.** Use Claude in Chrome (their signed-in Chrome). Never sign in,
  type a password, upload an ID, buy or renew anything, or change account settings for them. Say what to tap; they
  tap it. If they're signed out, tell them and wait.
- **Never close a tab you didn't open, and leave the ones you open.** Their next step is often in that tab.
- **One change at a time, then wait.** Platforms re-check accounts on their own schedule (Instagram link flags have
  cleared in minutes when the right link came out, and in about six days when nothing obvious changed). Stacking
  edits, repeat appeals or username changes can restart the clock or add new flags. Before any change, say what it
  is, why, and how long to wait before judging it.
- **Separate what you saw from what you think.** Every claim about a cause is either "the page says…" (quote it) or
  "my inference…" (say so). Platforms almost never confirm causes.
- **No public posts, no sends, no submissions without the user's explicit go.** That includes complaint emails, FTC
  forms, Reddit posts and support tickets. Draft, show, wait for "send it".
- **Complaints must be exactly true.** Dates, amounts and quotes come from screenshots and payment records, not
  memory. If an earlier filing got something wrong, correct it in a supplement; never rebuild or alter a document the
  user already signed.
- **Respect what the user decided.** If they've said a tool or practice stays (an automation, a posting style), don't
  keep re-recommending they drop it. Report the platform's stated reason plainly and leave the decision with them.
- **Keep their story private.** Research and posts never include their name, handle, email or address unless they
  put them there.

## The flow

Work through these in order. Most cases end at step 4 or 5; go to 6 only when the platform has stopped answering.

### 1. Get their side of the story

The screens show what the platform decided; only the person knows what led up to it, what they've tried, what they
paid, what support told them, and what they won't change. Skipping this is how wrong causes get named and
already-tried steps get recommended again. Read `references/intake.md` and run its interview:

- First pull everything already available: the conversation, attached screenshots and files, any notes or summary
  they paste (verify those against the screens; don't just repeat them).
- Then ask only what's missing, three or four questions at a time, in the order that unblocks the next step: what they
  see and since when, what changed just before, what they've already tried and what support said, whether they pay
  the platform, what it's costing them, what they won't change, and what "fixed" means to them.
- Ask for artifacts over memories: app screenshots, receipts, the support chat, platform emails (offer to search
  their inbox, with permission).

Start `case-log.md` from `templates/case-log.md` in the folder they're working in and fill its "About this case"
section with their answers. Add to the log at every step after this; it becomes the complaint's timeline, so dates and
quotes go in as they happen. At the start of each later step, ask what's changed since last time.

### 2. See what the platform sees

Open the account's status pages in their Chrome and read them as text (screenshots for the record, page text for
accuracy). Platform specifics, URLs and quirks: `references/platforms.md` (Instagram/Facebook/Threads in detail,
others in brief). Read every page that could hold a flag, not just the one they mentioned: reach or recommendation
status, removed content (open each item, the reason text and the post's caption and date matter), feature limits,
payments and subscriptions, and the public profile as a logged-out visitor sees it.

Save screenshots to `evidence/` with dated, descriptive names (`2026-11-28-review-flagged-links-empty.png`).
The app and the web version can disagree for hours; when they do, trust the app, note both.

### 3. Research how others got this cleared

Read `references/research.md` before starting; it has the queries, the context.dev parsers that work, and which
platforms need the user's login to search. Cover, in parallel where you can (one subagent per source works well):

- the platform's own help center and policy pages for the exact wording on the screen;
- Reddit (r/Instagram, r/InstagramMarketing, r/instagramAsk and the platform's equivalents), newest first;
- Threads and Instagram search (login-walled: use the user's Chrome), X, TikTok, YouTube (transcripts);
- trade press for any official statement.

Report only first-hand, dated cases with links, split into "same as yours" and "similar but a real cause was found".
Say plainly how many unresolved cases match theirs; "no fix posted anywhere I could reach" is a useful, honest answer.
Ignore paid "recovery" services; they're scams. Save the write-up as `research.md` next to the case log.

### 4. Fix what's in the user's control

Rank the fixes from the research by evidence, cheapest and most reversible first, and do them one at a time with a
stated wait. Typical order for link or reach flags: remove the flagged thing everywhere it can live (bio, website
field, highlights, story archive, posts' attached links, channels), clean the destination site if they own it
(no redirect chains, no link-farm homepage; see `references/platforms.md`), request the in-app review once, then
leave the account alone. For removed posts, read the stated reason on each removal; it usually names the rule
(for example Meta's "may buy or sell things that aren't for sale, such as engagement" for "comment X and I'll send
it" or "follow me then comment" posts). Tell the user which of their other posts match that pattern and let them
decide.

If the platform offers identity confirmation for a feature limit, that's usually the fastest lift; the user does it.

### 5. One support message

Write one message for the channel they actually have (in-app report, paid support chat, business support). Template:
`templates/support-message.md`. It states the status, what's been removed or tried with dates, asks for the specific
team that owns the restriction, and asks for a case number. If an agent says they can't help, the two asks are:
"please submit this to the team that handles it as a system error" and "please give me the case number". Log it.

### 6. Complaints (when the platform won't act)

Read `references/complaints.md` for the details of each. In short:

- **State attorney general, consumer protection division.** Strongest when the user paid the platform (a subscription,
  ads, verification) and didn't get what was sold, or was charged while blocked. Find their state's current filing
  route (portals go down; some states then take email, and the right address can change, so re-read the page).
  Fill the state's form, write the statement from `templates/statement.md`, number the screenshots as exhibits, and
  build one PDF with `scripts/build_complaint.py`. The user signs it themselves. Send only on their go, then log the
  date and address.
- **FTC** at reportfraud.ftc.gov. Fill it in their browser with them, stop at the Submit button, show them every field,
  submit only on their go, and save the report number immediately (the page won't show it again).
- **When things change** (lifted, re-flagged, refunded, more removals), write a dated supplement, have them sign it,
  and append it to the original with the build script. Don't edit the signed original.
- **Follow-up:** if a complaint only got an auto-reply after a week, check the office's page for a changed address and
  call its consumer hotline to confirm it was logged.

The FCC handles phone, cable and internet providers, not social media accounts; send those complaints to the FTC.

### 7. Keep the case log current

After every step: what was done, when, what the platform showed, any case or report numbers. Close each session with
where things stand and the next date to check, for example "if the flag is still there on Dec 5, follow up with the AG".

## Files

- `references/intake.md` — the interview: what to ask, in what order, and how to keep checking in.
- `references/platforms.md` — where each platform hides its status pages, what the screens mean, known traps.
- `references/research.md` — queries, context.dev parsers, login-walled sources, how to report findings.
- `references/complaints.md` — state AG and FTC filing, exhibits, supplements, what regulators do with it.
- `templates/` — case log, support message, complaint statement, supplement, an anonymous Reddit post.
- `scripts/build_complaint.py` — statement + exhibits → PDF; append a signed supplement to a signed complaint.
