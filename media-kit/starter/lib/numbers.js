// The media kit's numbers: what may change, and the checks every change has to pass.
// kit/metrics.json is the baseline. Updates are kept as a small overlay on top of it,
// so an update can only ever touch the fields listed here, never the page.
import { readFileSync } from "node:fs";

const json = (name) => JSON.parse(readFileSync(new URL(`../kit/${name}`, import.meta.url), "utf8"));
export const PROFILE = json("profile.json");
export const BASE = json("metrics.json");
// Every reel in the profile has a place for its numbers, even before anyone has filled them in.
BASE.reels = Object.fromEntries(PROFILE.reels.map((r) => [r.code, { views: null, likes: null, comments: null, ...BASE.reels?.[r.code] }]));

// kind: count = running total (shouldn't fall or explode), window = last-30-days figure (can swing), pct = 0-100
const count = (max) => ({ kind: "count", max });
const windowed = (max) => ({ kind: "window", max });
const pct = { kind: "pct" };

export const FIELDS = {
  "instagram.followers": count(5e7),
  "instagram.posts": count(1e5),
  "instagram.views30d": windowed(1e9),
  "instagram.nonFollowerViewsPct": pct,
  "instagram.reached30d": windowed(1e9),
  "instagram.engaged30d": windowed(1e8),
  "instagram.interactions30d": windowed(1e8),
  "instagram.profileVisits30d": windowed(1e8),
  "instagram.avgReelViews": windowed(1e8),
  "instagram.avgReelLikes": windowed(1e7),
  "instagram.avgReelComments": windowed(1e7),
  "instagram.topReelViews": windowed(1e9),
  "audience.menPct": pct,
  "audience.womenPct": pct,
  ...Object.fromEntries(Object.keys(BASE.audience.ages).map((a) => [`audience.ages.${a}`, pct])),
  "audience.countries": { kind: "countries" },
  "audience.cities": { kind: "cities" },
  "tiktok.followers": count(5e7),
  "tiktok.likes": count(1e9),
  "youtube.subscribers": count(5e7),
  "youtube.videos": count(1e5),
  "linkedin.followers": count(5e7),
  "x.followers": count(5e7),
  "newsletter.subscribers": count(5e7),
  "newsletter.openRatePct": pct,
  "newsletter.newSubscribers28d": windowed(1e7),
};
// Every one of these has a place for a change arrow: percent against the previous period
// (percentage points for figures that are already a percent).
export const CHANGE_FIELDS = Object.keys(FIELDS).filter((p) => !p.startsWith("audience."));
BASE.changes = { ...Object.fromEntries(CHANGE_FIELDS.map((p) => [p, null])), ...BASE.changes };
const isChange = (v) => typeof v === "number" && Number.isFinite(v) && v >= -100 && v <= 1000;
const REEL_FIELDS = { views: 1e9, likes: 1e8, comments: 1e8 };

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const get = (doc, path) => path.split(".").reduce((o, k) => o?.[k], doc);
const set = (doc, path, value) => {
  const keys = path.split("."), last = keys.pop();
  keys.reduce((o, k) => o[k], doc)[last] = value;
};
const isCount = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const isPct = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const round1 = (n) => Math.round(n * 10) / 10;

/**
 * The change against our own saved number from about 30 days ago, or null if there isn't one.
 * Only a number from the same source counts: an API and an app dashboard can disagree about the same 30 days.
 */
function changeFromLog(path, log, day, now, source) {
  const then = log.filter(([d, v, from]) => { if (v === null || from !== source) return false; const age = daysBetween(d, day); return age >= 26 && age <= 35; })
    .sort((a, b) => Math.abs(daysBetween(a[0], day) - 30) - Math.abs(daysBetween(b[0], day) - 30))[0];
  if (!then) return null;
  const change = FIELDS[path].kind === "pct" ? round1(now - then[1]) : then[1] > 0 ? round1((now / then[1] - 1) * 100) : null;
  return isChange(change) ? change : null;
}

/** A reason the value is not acceptable, or null. */
function shapeError(spec, v) {
  if (spec.kind === "pct") return isPct(v) ? null : "must be a number from 0 to 100";
  if (spec.kind === "countries" || spec.kind === "cities") {
    const key = spec.kind === "countries" ? "code" : "name";
    const okKey = key === "code" ? /^[A-Z]{2}$/ : /^[\p{L}][\p{L}\p{M} .,'’-]{0,39}$/u;
    if (!Array.isArray(v) || !v.length || v.length > 10) return "must be a list of 1 to 10 places";
    for (const row of v) {
      if (!isObject(row) || Object.keys(row).sort().join() !== [key, "pct"].sort().join()) return `each place needs exactly "${key}" and "pct"`;
      if (typeof row[key] !== "string" || !okKey.test(row[key])) return key === "code" ? "country codes are two capital letters, like US" : "a city name looks wrong";
      if (!isPct(row.pct)) return "each pct must be a number from 0 to 100";
    }
    if (new Set(v.map((r) => r[key])).size !== v.length) return "lists the same place twice";
    if (sum(v.map((r) => r.pct)) > 100.5) return "adds up to more than 100%";
    return null;
  }
  return isCount(v, spec.max) ? null : `must be a whole number from 0 to ${spec.max}`;
}

/** Catches typos and misread figures: 17,411 sent as 174,110 or 1,741. */
function jumpError(spec, was, now) {
  if (typeof was !== "number") return null;
  if (spec.kind === "count" && (now > was * 2 + 1000 || now < was * 0.8 - 20)) return `changes too much at once (${was} to ${now})`;
  if (spec.kind === "window" && was > 0 && (now > was * 10 + 5000 || now < was / 20)) return `changes too much at once (${was} to ${now})`;
  return null;
}

const sum = (list) => list.reduce((a, b) => a + (b ?? 0), 0);

function crossErrors(d) {
  const out = [], i = d.instagram, a = d.audience;
  const over = (x, y) => x !== null && y !== null && x > y;
  if (over(i.engaged30d, i.reached30d)) out.push("instagram.engaged30d: can't be higher than instagram.reached30d");
  if (over(i.reached30d, i.views30d)) out.push("instagram.reached30d: can't be higher than instagram.views30d");
  if (over(i.avgReelViews, i.topReelViews)) out.push("instagram.avgReelViews: can't be higher than instagram.topReelViews");
  if (sum([a.menPct, a.womenPct]) > 100.5) out.push("audience: menPct and womenPct add up to more than 100%");
  if (sum(Object.values(a.ages)) > 100.5) out.push("audience.ages: add up to more than 100%");
  return out;
}

export const emptyOverlay = () => ({ values: {}, changes: {}, log: {}, at: {}, sources: {}, reels: {}, updated: {}, savedAt: null });
const isSource = (v) => typeof v === "string" && /^[\p{L}\p{N} .,'’()&:/-]{2,60}$/u.test(v);

/** Figures worked out from others, plus the day of any number that is older than the rest of its group. */
function derive(doc, at = {}) {
  const i = doc.instagram, e = "instagram.engaged30d", r = "instagram.reached30d";
  // Both halves of the rate must come from the same save. A fresh reach over last week's engagement is not a rate.
  const paired = i.reached30d > 0 && i.engaged30d !== null && at[e] === at[r];
  doc.engagementRatePct = paired ? (i.engaged30d / i.reached30d) * 100 : null;
  const [ce, cr] = [doc.changes[e], doc.changes[r]];
  doc.changes.engagementRatePct = paired && ce !== null && cr !== null && cr > -100 ? ((1 + ce / 100) / (1 + cr / 100) - 1) * 100 : null;
  doc.asOf = {};
  for (const path of CHANGE_FIELDS) {
    const group = path.split(".")[0], day = at[path] ? at[path].slice(0, 10) : BASE.updated[group];
    if (get(doc, path) !== null && day && doc.updated[group] && day < doc.updated[group]) doc.asOf[path] = day;
  }
  return doc;
}

/** Baseline plus overlay. Anything in the overlay that is unknown or malformed is skipped, so a damaged store can't reach the page. */
export function merge(overlay) {
  const doc = structuredClone(BASE);
  if (!isObject(overlay)) return derive(doc);
  for (const [path, v] of Object.entries(overlay.values || {})) if (own(FIELDS, path) && !shapeError(FIELDS[path], v)) set(doc, path, v);
  for (const [path, v] of Object.entries(overlay.changes || {})) if (CHANGE_FIELDS.includes(path) && (v === null || isChange(v))) doc.changes[path] = v;
  for (const [code, stats] of Object.entries(overlay.reels || {})) {
    if (!own(doc.reels, code) || !isObject(stats)) continue;
    for (const [k, v] of Object.entries(stats)) if (own(REEL_FIELDS, k) && isCount(v, REEL_FIELDS[k])) doc.reels[code][k] = v;
  }
  for (const [group, day] of Object.entries(overlay.updated || {})) if (own(doc.updated, group) && /^\d{4}-\d\d-\d\d$/.test(day)) doc.updated[group] = day;
  for (const [group, name] of Object.entries(overlay.sources || {})) if (own(doc.sources, group) && isSource(name)) doc.sources[group] = name;
  const at = Object.fromEntries(Object.entries(overlay.at || {}).filter(([p, t]) => own(overlay.values || {}, p) && typeof t === "string" && /^\d{4}-\d\d-\d\d /.test(t)));
  return derive(doc, at);
}

/**
 * Checks a whole update against the current numbers. All or nothing: one bad value and nothing is saved.
 * Returns { errors } or { overlay, changes }.
 */
export function applyUpdate(overlay, body, now = new Date()) {
  const errors = [], changes = [];
  if (!isObject(body)) return { errors: ["Send a JSON object"] };
  for (const k of Object.keys(body)) if (!["updates", "changes", "reels", "sources", "dryRun"].includes(k)) errors.push(`${k}: not something this endpoint accepts`);
  if (own(body, "dryRun") && typeof body.dryRun !== "boolean") errors.push("dryRun: must be true or false");
  const updates = body.updates ?? {}, reels = body.reels ?? {}, sent = body.changes ?? {}, sources = body.sources ?? {};
  if (![updates, reels, sent, sources].every(isObject)) return { errors: [...errors, "updates, changes, reels and sources must be objects"] };
  if (!Object.keys(updates).length && !Object.keys(reels).length) errors.push("Nothing to update");

  const current = merge(overlay);
  const next = { ...emptyOverlay(), ...structuredClone(overlay ?? {}) };
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: PROFILE.timezone }).format(now);
  const note = (field, from, to) => changes.push({ field, from, to, changed: JSON.stringify(from) !== JSON.stringify(to) });

  const touched = new Set([...Object.keys(updates).map((p) => p.split(".")[0]), ...(Object.keys(reels).length ? ["reels"] : [])]);
  for (const [group, name] of Object.entries(sources)) {
    if (!own(BASE.sources, group)) errors.push(`sources.${group.slice(0, 30)}: unknown group`);
    else if (!isSource(name)) errors.push(`sources.${group}: a short name, like "Instagram Insights"`);
    else if (!touched.has(group)) errors.push(`sources.${group}: send its numbers too`);
    else next.sources[group] = name;
  }
  const stamp = `${day} ${now.toISOString()}`; // the day it was read, then the save it came with

  for (const [path, v] of Object.entries(updates)) {
    if (!own(FIELDS, path)) { errors.push(`${path.slice(0, 60)}: unknown field`); continue; }
    const spec = FIELDS[path], was = get(current, path);
    const problem = shapeError(spec, v) || jumpError(spec, was, v);
    if (problem) { errors.push(`${path}: ${problem}`); continue; }
    note(path, was, v);
    next.values[path] = v;
    next.at[path] = stamp;
    if (CHANGE_FIELDS.includes(path)) {
      // An arrow belongs to the number it came with: take the one sent, else our own history, else clear it.
      const group = path.split(".")[0], source = next.sources[group] ?? BASE.sources[group];
      const log = next.log[path] ?? (BASE.updated[group] ? [[BASE.updated[group], get(BASE, path), BASE.sources[group]]] : []);
      const change = own(sent, path) && isChange(sent[path]) ? round1(sent[path]) : changeFromLog(path, log, day, v, source);
      next.log[path] = [...log.filter(([d]) => d !== day && daysBetween(d, day) <= 45), [day, v, source]];
      note(`changes.${path}`, current.changes[path], change);
      next.changes[path] = change;
    }
    next.updated[path.split(".")[0]] = day;
  }
  for (const [path, v] of Object.entries(sent)) {
    if (!CHANGE_FIELDS.includes(path)) errors.push(`changes.${path.slice(0, 60)}: unknown field`);
    else if (!isChange(v)) errors.push(`changes.${path}: must be a number from -100 to 1000`);
    else if (!own(updates, path)) errors.push(`changes.${path}: send the number itself in updates too`);
  }
  for (const [code, stats] of Object.entries(reels)) {
    if (!own(current.reels, code)) { errors.push(`reels.${code.slice(0, 30)}: not a reel on the page. Add new reels in kit/profile.json`); continue; }
    if (!isObject(stats) || !Object.keys(stats).length) { errors.push(`reels.${code}: needs views, likes or comments`); continue; }
    for (const [k, v] of Object.entries(stats)) {
      const name = `reels.${code}.${k.slice(0, 20)}`;
      if (!own(REEL_FIELDS, k)) { errors.push(`${name}: unknown field`); continue; }
      const was = current.reels[code][k];
      if (!isCount(v, REEL_FIELDS[k])) { errors.push(`${name}: must be a whole number from 0 to ${REEL_FIELDS[k]}`); continue; }
      // Views only go up; Instagram rounds them on the grid (17.6K), hence the small allowance.
      if (was !== null && k === "views" && (v < was * 0.94 - 5 || v > was * 20 + 50000)) { errors.push(`${name}: changes too much at once (${was} to ${v})`); continue; }
      if (was !== null && k !== "views" && v > was * 20 + 5000) { errors.push(`${name}: changes too much at once (${was} to ${v})`); continue; }
      note(name, was, v);
      (next.reels[code] ??= {})[k] = v;
      next.updated.reels = day;
    }
  }
  if (!errors.length) errors.push(...crossErrors(merge(next)));
  if (errors.length) return { errors };
  next.savedAt = now.toISOString();
  return { overlay: next, changes };
}
