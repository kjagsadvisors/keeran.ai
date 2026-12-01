# account-appeal

Your account got restricted, flagged, shadowbanned or had posts pulled, and support says there's nothing they can do.
Give it to Claude. It starts by getting your side of the story, then reads what the platform actually shows in your own logged-in browser and screenshots it, finds
everyone online who had the same flag and what cleared it, makes the fixes that are in your control one at a time,
writes your support message, and, if the platform still won't act, drafts your complaint to your state attorney general
and the FTC with a signed statement and numbered exhibits.

Built for Instagram, Facebook and Threads first (it knows where Meta hides each status page and what the screens
mean), and it works the same way for TikTok, YouTube and marketplaces.

## Set it up in one paste

1. **Make a free context.dev account:** https://link.context.dev/keeran-jagadesan. It does the research (Reddit,
   X, TikTok, YouTube transcripts, help pages). The free plan gives you 1,000 credits a month. If you upgrade later,
   code `KEERAN25OFF` takes 25% off your first 6 months. (That's my referral link: I may earn a commission.)
2. **Install Claude in Chrome** (the Claude browser extension) and stay signed in to the account in Chrome. Claude
   reads your status pages there; it never signs in or types a password for you.
3. **Paste this into Claude Code** (the Code tab in the Claude desktop app works):

   ```
   Set up the account-appeal skill from https://github.com/kjagsadvisors/keeran.ai for me.

   1. Download the repo to a temporary folder and copy its account-appeal folder to ~/.claude/skills/account-appeal.
   2. Run: pip install reportlab pypdf pillow
   3. Check that context.dev and Claude in Chrome are connected, and walk me through whichever isn't.
   4. Then ask me which account has the problem and what I'm seeing.
   ```

After the first time, this is all you type:

```
/account-appeal my instagram says my account can't be recommended and support won't help
```

## What it does

| Step | What happens |
|---|---|
| Your side first | Asks what happened, what changed just before, what you've tried, what support said, what you pay and what you won't change, a few questions at a time, and asks for screenshots and receipts instead of memories |
| See it | Reads every status page (reach, removed posts, feature limits, payments) in your browser, opens each removal for its stated reason, screenshots everything with dates |
| Research | Searches the platform's help center plus Reddit, Threads, X, TikTok and YouTube for people with the same screen, and tells you straight whether anyone has a real fix |
| Fix | The fixes in your control, cheapest first, one at a time with a wait, so nothing restarts the clock |
| Support | One message for the channel you actually have, and the two things to ask a human agent for |
| Complaints | Finds your state AG's current filing route, writes the statement, numbers the exhibits, builds one PDF for you to sign; fills the FTC report with you and stops before Submit |
| Case log | Every date, quote and case number in one file, so the next step and the complaint write themselves |

Nothing gets sent, posted or submitted without your say-so, and you sign everything yourself.

## Honest expectations

Platforms rarely explain automated flags, and a complaint isn't a magic button: state offices mediate in the order
complaints arrive, and the FTC uses reports for patterns rather than single cases. What this gets you is the best
shot at the fix, a clean record of what happened, and complaints that a regulator can actually act on.
