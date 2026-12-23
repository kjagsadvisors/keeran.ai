// Draws the media kit as a PDF from the same data as the page: who you are, your numbers, your sponsored reels.
// Pictures come from kit/images and must be .jpg or .png.
import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFString, clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb } from "pdf-lib";
import { PROFILE } from "./numbers.js";

const at = (name) => new URL(`../kit/${name}`, import.meta.url);
// A copy with its own memory: pdf-lib reads from the start of the underlying buffer, which newer Node versions share between files.
const file = (name) => new Uint8Array(readFileSync(at(name)));
const hex = (h) => rgb(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
const [BG, PANEL, INK, SOFT, MID, LINE, GREEN, DARK] = ["bg", "panel", "ink", "soft", "mid", "line", "accent", "onAccent"].map((k) => hex(PROFILE.theme[k]));
const HOME = PROFILE.site + (PROFILE.path === "/" ? "" : PROFILE.path), HOST = HOME.replace(/^https?:\/\//, "");
const W = 612, H = 792, X = 40, IN = W - X * 2;

/** A one-pixel-wide picture that goes from clear to the background colour, so the photo melts into the page. */
function fade(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), rows = 256, raw = Buffer.alloc(rows * 5);
  for (let y = 0; y < rows; y++) raw.set([0, r, g, b, Math.round(255 * Math.min(1, y / (rows * 0.94)) ** 1.2)], y * 5);
  const u32 = (n) => { const x = Buffer.alloc(4); x.writeUInt32BE(n >>> 0); return x; };
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); return Buffer.concat([u32(data.length), body, u32(crc32(body))]); };
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", Buffer.concat([u32(1), u32(rows), Buffer.from([8, 6, 0, 0, 0])])), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

const known = (v) => v !== null && v !== undefined;
const trim = (n) => String(Math.round(n * 10) / 10);
const num = (n) => n.toLocaleString("en-US");
const short = (n) => (n >= 999_950 ? `${trim(n / 1e6)}M` : n >= 10_000 ? `${trim(n / 1000)}K` : num(n));
const pct = (n) => `${trim(n)}%`;
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export async function mediaKitPdf(M) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${PROFILE.name} | Media Kit`);
  doc.setAuthor(PROFILE.name);
  const font = (n) => doc.embedFont(file(`fonts/${n}.ttf`), { subset: true });
  const [black, sans, mono] = [await font("Geist-Black"), await font("Geist-Regular"), await font("GeistMono-Medium")];
  const mail = `mailto:${PROFILE.email}?subject=Working%20together`;
  let page;

  // All y values count down from the top of the page.
  const text = (s, x, y, { f = sans, size = 11, color = INK } = {}) => page.drawText(s, { x, y: H - y, size, font: f, color });
  const label = (s, x, y, o) => text(s.toUpperCase(), x, y, { f: mono, size: 7.5, color: MID, ...o });
  const rect = (x, y, w, h, color = PANEL, borderColor = LINE) => page.drawRectangle({ x, y: H - y - h, width: w, height: h, color, ...(borderColor && { borderColor, borderWidth: 0.7 }) });
  const picture = async (name) => { const data = file(`images/${name}`); return data[0] === 0xff ? doc.embedJpg(data) : doc.embedPng(data); };
  // Fills the box and crops what doesn't fit. px and py say which part of the picture to keep, 0 to 1.
  const image = (img, x, y, w, h, px = 0.5, py = 0.5) => {
    const k = Math.max(w / img.width, h / img.height), iw = img.width * k, ih = img.height * k;
    page.pushOperators(pushGraphicsState(), rectangle(x, H - y - h, w, h), clip(), endPath());
    page.drawImage(img, { x: x - (iw - w) * px, y: H - y - h - (ih - h) * (1 - py), width: iw, height: ih });
    page.pushOperators(popGraphicsState());
  };
  const link = (x, y, w, h, url) => page.node.addAnnot(doc.context.register(doc.context.obj({
    Type: "Annot", Subtype: "Link", Rect: [x, H - y - h, x + w, H - y], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(url) } })));
  const fit = (s, f, size, max) => { while (f.widthOfTextAtSize(s, size) > max) size -= 0.25; return size; };
  const para = (s, x, y, max, { size = 11.5, lead = 16.5, color = INK } = {}) => {
    let line = "";
    for (const word of s.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (sans.widthOfTextAtSize(next, size) > max) { text(line, x, y, { size, color }); y += lead; line = word; } else line = next;
    }
    text(line, x, y, { size, color });
    return y + lead;
  };
  const start = (heading) => {
    page = doc.addPage([W, H]);
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: BG });
    if (heading) text(heading, X, 66, { f: black, size: 30 });
    label(HOST, X, H - 24);
    link(X, H - 36, 160, 18, HOME);
    label(PROFILE.email, W - X - mono.widthOfTextAtSize(PROFILE.email.toUpperCase(), 7.5), H - 24);
    link(W - X - 160, H - 36, 160, 18, mail);
  };

  // 1. Who
  start();
  if (PROFILE.photo) {
    const [px, py] = PROFILE.photoPosition.split(" ").map((v) => (parseFloat(v) >= 0 ? parseFloat(v) / 100 : 0.5));
    image(await picture(PROFILE.photo), 0, 0, W, 445, px, py ?? 0.5);
    page.drawImage(await doc.embedPng(fade(PROFILE.theme.bg)), { x: 0, y: H - 446, width: W, height: 300 });
  }
  label("Media kit", X, 302, { color: GREEN });
  const [first, ...rest] = PROFILE.name.toUpperCase().split(" "), nameW = 330, tall = 78;
  const big = (s, y) => { if (!s) return y; const size = Math.min((nameW / black.widthOfTextAtSize(s, 100)) * 100, tall); text(s, X, y + size * 0.71, { f: black, size }); return y + size * 0.71; };
  let y = big(rest.join(" "), big(first, 314) + 12) + 26;
  text(PROFILE.tagline, X, y, { size: fit(PROFILE.tagline, sans, 14, IN) });
  const nets = [["Instagram", M.instagram.followers, "instagram"], ["LinkedIn", M.linkedin.followers, "linkedin"], ["Newsletter", M.newsletter.subscribers, "newsletter"],
    ["YouTube", M.youtube.subscribers, "youtube"], ["TikTok", M.tiktok.followers, "tiktok"], ["X", M.x.followers, "x"]].filter(([, n, k]) => known(n) && PROFILE.accounts[k]?.url);
  const total = nets.reduce((s, [, n, k]) => (k === "newsletter" ? s : s + n), 0);
  if (total > 0) {
    y += 28;
    label("Total followers", X, y);
    text(num(total), X, y + 36, { size: 38 });
    y += 24;
  }
  y += 28;
  const nw = Math.min((IN - (nets.length - 1) * 6) / nets.length, 130);
  nets.forEach(([name, n, k], i) => {
    const x = X + i * (nw + 6);
    rect(x, y, nw, 42);
    label(k === "newsletter" ? "Email subs" : name, x + 9, y + 15, { size: 6.5 });
    text(short(n), x + 9, y + 33, { size: 14 });
    link(x, y, nw, 42, PROFILE.accounts[k].url);
  });
  if (!nets.length) y -= 42;
  y = para(PROFILE.about, X, y + 70, IN);
  if (PROFILE.offer) y = para(PROFILE.offer, X, y + 4, IN, { color: SOFT });
  const bw = (IN - 3 * 6) / 4;
  const partners = PROFILE.brands.slice(0, 8);
  for (const [i, b] of partners.entries()) {
    const x = X + (i % 4) * (bw + 6), top = y + Math.floor(i / 4) * 46;
    rect(x, top, bw, 40);
    if (b.logo) image(await picture(b.logo), x + 9, top + 9, 22, 22);
    label(b.name, x + (b.logo ? 40 : 12), top + 23, { color: INK, size: fit(b.name.toUpperCase(), mono, 7.5, bw - 46) });
  }
  y += Math.ceil(partners.length / 4) * 46 + 2;
  rect(X, y, IN, 34, GREEN, null);
  label("Work with me", X + 14, y + 20, { color: DARK, size: 9 });
  label(PROFILE.email, W - X - 14 - mono.widthOfTextAtSize(PROFILE.email.toUpperCase(), 9), y + 20, { color: DARK, size: 9 });
  link(X, y, IN, 34, mail);

  // 2. Numbers
  start("STATS");
  const cell = (name, value, change, x, top, w, points) => {
    rect(x, top, w, 52);
    label(name, x + 10, top + 17, { size: fit(name.toUpperCase(), mono, 7, w - 18) });
    text(value, x + 10, top + 40, { size: 20 });
    if (!known(change) || Math.abs(change) < 0.05) return;
    const up = change > 0, color = up ? GREEN : MID, ax = x + 20 + sans.widthOfTextAtSize(value, 20), ay = H - top - 40;
    page.drawSvgPath(up ? "M0 0L4 -7L8 0Z" : "M0 -7L4 0L8 -7Z", { x: ax, y: ay, color });
    text(points ? `${trim(Math.abs(change))} pts` : pct(Math.abs(change)), ax + 11, top + 40, { size: 10, color });
  };
  const grid = (items, cols, top) => {
    const shown = items.filter(([, v]) => known(v)), w = (IN - (cols - 1) * 6) / cols;
    shown.forEach(([name, v, change, points], i) => cell(name, v, change, X + (i % cols) * (w + 6), top + Math.floor(i / cols) * 58, w, points));
    return top + Math.ceil(shown.length / cols) * 58;
  };
  const C = M.changes || {};
  const row = (name, path, format = short) => { const [g, k] = path.split("."); return [name, known(M[g][k]) ? format(M[g][k]) : null, C[path], k.endsWith("Pct")]; };
  y = 92;
  /** A heading and its boxes, or nothing at all when none of the numbers are known. */
  const section = (heading, items, cols, top, first) => {
    if (!items.some(([, v]) => known(v))) return top;
    label(heading, X, top + (first ? 0 : 14));
    return grid(items, cols, top + (first ? 10 : 24));
  };
  const when = (group) => (M.updated[group] ? `, updated ${day(M.updated[group])}` : "");
  const at30 = PROFILE.accounts.instagram?.handle ? ` @${PROFILE.accounts.instagram.handle}` : "";
  y = section(`Instagram${at30}, last 30 days${when("instagram")}`, [row("Followers", "instagram.followers", num),
    ["Engagement rate", known(M.engagementRatePct) ? pct(M.engagementRatePct) : null, C.engagementRatePct],
    row("Views", "instagram.views30d"), row("Accounts reached", "instagram.reached30d"), row("Accounts engaged", "instagram.engaged30d"),
    row("Views from non-followers", "instagram.nonFollowerViewsPct", pct), row("Interactions", "instagram.interactions30d"), row("Profile visits", "instagram.profileVisits30d"), row("Total posts", "instagram.posts")], 3, y, true);
  y = section("All reels, last 30 days", [row("Avg views", "instagram.avgReelViews"), row("Avg likes", "instagram.avgReelLikes"), row("Avg comments", "instagram.avgReelComments"), row("Top reel views", "instagram.topReelViews")], 4, y);
  y = section(`Newsletter, last 4 weeks${when("newsletter")}`, [row("Subscribers", "newsletter.subscribers", num), row("Open rate", "newsletter.openRatePct", pct), row("New subscribers", "newsletter.newSubscribers28d", num)], 3, y);

  const A = M.audience, half = (IN - 6) / 2;
  const gender = [["Men", A.menPct], ["Women", A.womenPct]].filter(([, v]) => known(v));
  const left = 100 - gender.reduce((s, [, v]) => s + v, 0);
  if (gender.length && left > 0.5) gender.push([gender.length === 2 ? "Not specified" : known(A.menPct) ? "Women, not specified" : "Men, not specified", left]);
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const ages = Object.entries(A.ages).filter(([, v]) => known(v));
  const lists = [["Gender", gender], [ages.length === 1 ? "Largest age group" : "Age", ages],
    ["Top countries", A.countries.map((c) => [names.of(c.code), c.pct])], ["Top cities", A.cities.map((c) => [c.name, c.pct])]].filter(([, l]) => l.length);
  if (lists.length) label(`Audience${M.updated.audience ? `, as of ${day(M.updated.audience)}` : ""}`, X, y + 14);
  y += 24;
  for (let i = 0; i < lists.length; i += 2) {
    const pair = lists.slice(i, i + 2).map(([name, l]) => [name, l.slice(0, 7)]), h = 30 + Math.max(...pair.map(([, l]) => l.length)) * 14;
    pair.forEach(([name, l], k) => {
      const x = X + k * (half + 6), w = pair.length === 1 ? IN : half, max = l.length === 1 ? 100 : Math.max(...l.map(([, v]) => v), 1), bar = w - 20 - 100 - 40;
      rect(x, y, w, h);
      label(name, x + 10, y + 16, { size: 7 });
      l.forEach(([n, v], j) => {
        const ly = y + 33 + j * 14;
        text(n, x + 10, ly, { size: fit(n, sans, 9, 94), color: SOFT });
        rect(x + 110, ly - 6, bar, 5, LINE, null);
        rect(x + 110, ly - 6, (v / max) * bar, 5, GREEN, null);
        text(pct(v), x + w - 36, ly, { size: 9 });
      });
    });
    y += h + 6;
  }

  // 3. Work
  if (!PROFILE.reels.length) return Buffer.from(await doc.save());
  start("SPONSORED REELS");
  const reels = PROFILE.reels.map((p) => ({ ...p, ...M.reels[p.code] })).sort((a, b) => (b.views || 0) - (a.views || 0));
  label(`${reels.length > 10 ? `Top 10 of ${reels.length} by views` : "By views"}${when("reels")}. Click one to watch it`, X, 92);
  const cw = (IN - 4 * 8) / 5, ch = (cw * 16) / 9;
  for (const [i, p] of reels.slice(0, 10).entries()) {
    const x = X + (i % 5) * (cw + 8), top = 110 + Math.floor(i / 5) * (ch + 56);
    rect(x, top, cw, ch);
    if (p.cover) image(await picture(p.cover), x, top, cw, ch);
    label(p.brand, x, top + ch + 14, { color: INK });
    if (known(p.views)) text(`${short(p.views)} views`, x, top + ch + 27, { size: 10, color: GREEN });
    if (known(p.likes) && known(p.comments)) text(`${short(p.likes)} likes, ${short(p.comments)} comments`, x, top + ch + 39, { size: 7.5, color: MID });
    link(x, top, cw, ch + 42, `https://www.instagram.com/reel/${p.code}/`);
  }
  y = 110 + Math.ceil(Math.min(reels.length, 10) / 5) * (ch + 56) + 12;
  rect(X, y, IN, 40, BG);
  label(`See ${reels.length > 10 ? `all ${reels.length}` : "the live version"} at ${HOST}`, X + 14, y + 23, { color: INK, size: 9 });
  link(X, y, IN, 40, `${HOME}#sponsored`);

  return Buffer.from(await doc.save());
}
