// The prompt a creator gives their agent (Muse, Claude or another) to refresh the numbers. Built from their profile.
import { PROFILE as P } from "./numbers.js";

export function updatePrompt() {
  const api = `${P.site}/api/mediakit`, A = P.accounts, on = (k) => Boolean(A[k]?.url), out = [];
  const add = (...lines) => out.push(...lines);
  add(`Update my media kit numbers at ${api}. Use the saved key for ${new URL(P.site).hostname}, sent as the header "Authorization: Bearer <key>".`, "",
    "RULES",
    "- Only send a number you can see right now in the source you name. Never estimate, round up or reuse an old number.",
    "- One source per account, the same one every time. Never mix a connector or API with the app's own dashboard: they can show different numbers for the same 30 days.",
    "- Can't open a source or see a number? Leave that field out and tell me. Never send 0, null or a guess. Don't switch to another source.",
    "- If a number moves in a way that makes no sense, such as interactions falling while views rise, stop and check the source and dates.",
    "- Only read from my accounts. Don't post, reply, follow or change settings.",
    "- Never write the key in chat.", "",
    `STEP 1. Read what's there now: GET ${api}. "sources" says where each group of numbers came from last time. Use the same source. If you can't, stop and ask me.`, "",
    "STEP 2. Collect the new numbers. Whole numbers without commas (17411, not 17.4K). Percent is a plain number from 0 to 100.");
  if (on("instagram")) add("", `Instagram${A.instagram.handle ? ` @${A.instagram.handle}` : ""}, last 30 days:`,
    "- instagram.followers, instagram.posts: right now",
    "- instagram.views30d: Views",
    "- instagram.nonFollowerViewsPct: percent of views from non-followers",
    "- instagram.reached30d: Accounts reached (also called Viewers)",
    "- instagram.engaged30d: Accounts engaged. Send it together with instagram.reached30d, from the same source, or the page hides the engagement rate",
    "- instagram.interactions30d, instagram.profileVisits30d",
    "- instagram.avgReelViews, instagram.avgReelLikes, instagram.avgReelComments, instagram.topReelViews: from every reel posted in the last 30 days. Can't see them all? Skip these four",
    "Audience: audience.menPct, audience.womenPct, audience.ages.18-24 (also 13-17, 25-34, 35-44, 45-54, 55-64, 65+), audience.countries as [{\"code\":\"US\",\"pct\":19}] and audience.cities as [{\"name\":\"New York\",\"pct\":3.1}], top 5 each. Countries and cities replace the old list.");
  if (on("tiktok")) add("", `TikTok (${A.tiktok.url}): tiktok.followers, tiktok.likes`);
  if (on("youtube")) add("", `YouTube (${A.youtube.url}): youtube.subscribers, youtube.videos`);
  if (on("linkedin")) add("", `LinkedIn (${A.linkedin.url}): linkedin.followers`);
  if (on("x")) add("", `X (${A.x.url}): x.followers`);
  if (on("newsletter")) add("", "Newsletter dashboard, last 4 weeks: newsletter.subscribers (active), newsletter.openRatePct, newsletter.newSubscribers28d. Skip it if you're not signed in");
  if (P.reels.length) add("", 'Sponsored reels: step 1 lists each one by its code. Open https://www.instagram.com/reel/CODE/ and read views, likes and comments from the reel itself.');
  add("", "Change arrows (optional): send the change against the previous period under \"changes\", only when the source shows it or shows both periods. 12.4 means up 12.4%. For a number that is already a percent, send the difference in points. Send drops too. If you leave it out, the site works it out from its own saved numbers after about 30 days.", "",
    "STEP 3. Test it. POST to the same address:",
    JSON.stringify({ dryRun: true, sources: { instagram: "Instagram Insights" }, updates: { "instagram.reached30d": 1000, "instagram.engaged30d": 100 }, changes: {}, reels: {} }),
    "Those values only show the format. Name the source you really used.", "",
    'STEP 4. If the reply lists errors, nothing was accepted. Check those numbers at the source, then fix them or leave them out. If a right number is refused for "changes too much at once", leave it out and tell me.', "",
    'STEP 5. When the test says "ok": true, send it again without "dryRun".', "",
    `STEP 6. Read ${api}?check=1 again and compare it with the source. The page itself can take up to 5 minutes to catch up.`, "",
    "STEP 7. Tell me what changed (old to new), which source and dates you used, and what you left out and why.");
  return `${out.join("\n")}\n`;
}
