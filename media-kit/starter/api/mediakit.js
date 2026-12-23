// GET  /api/mediakit  the latest media kit numbers (public, they are on the page)
// POST /api/mediakit  change some of them. Needs "Authorization: Bearer <MEDIAKIT_KEY>".
import { createHash, timingSafeEqual } from "node:crypto";
import { limited, tooBig } from "../lib/limit.js";
import { applyUpdate, merge } from "../lib/numbers.js";
import { Conflict, configured, load, loadForSave, save } from "../lib/store.js";

const digest = (s) => createHash("sha256").update(s).digest();
const allowed = (req) => {
  const sent = /^Bearer (.+)$/.exec(String(req.headers?.authorization || ""))?.[1];
  return Boolean(sent) && timingSafeEqual(digest(sent), digest(process.env.MEDIAKIT_KEY));
};

export default async function handler(req, res) {
  if (req.method === "GET") {
    if (!configured()) return res.status(204).end();
    try {
      const { overlay } = await load();
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
      return res.status(200).json(merge(overlay));
    } catch (e) {
      console.error("mediakit read", e.message);
      return res.status(503).json({ ok: false, error: "Numbers are unavailable right now" });
    }
  }

  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Use GET or POST" });
  }
  if (limited(req, res, { name: "mediakit", max: 20, windowMs: 10 * 60_000 })) return res.status(429).json({ ok: false, error: "Too many tries. Wait a few minutes" });
  if ((process.env.MEDIAKIT_KEY || "").length < 24 || !configured()) return res.status(503).json({ ok: false, error: "Updates are not set up yet" });
  if (!allowed(req)) return res.status(401).json({ ok: false, error: "Wrong or missing key" });
  if (tooBig(req, 32_000)) return res.status(413).json({ ok: false, error: "Too much data" });

  let body;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  } catch {
    return res.status(400).json({ ok: false, saved: false, errors: ["That is not valid JSON"] });
  }

  try {
    for (let tries = 1; ; tries++) {
      try {
        const { overlay, version } = await loadForSave();
        const result = applyUpdate(overlay, body);
        if (result.errors) return res.status(400).json({ ok: false, saved: false, errors: result.errors });
        if (body.dryRun) return res.status(200).json({ ok: true, saved: false, dryRun: true, changes: result.changes });
        await save(result.overlay, version);
        return res.status(200).json({ ok: true, saved: true, changes: result.changes });
      } catch (e) {
        if (!(e instanceof Conflict) || tries === 3) throw e;
        await new Promise((r) => setTimeout(r, 250 * tries)); // read the newer version and check the update against it
      }
    }
  } catch (e) {
    if (e instanceof Conflict) {
      console.error("mediakit write: still out of date after 3 tries");
      return res.status(409).json({ ok: false, saved: false, errors: ["Someone else saved at the same moment. Send it again"] });
    }
    console.error("mediakit write", e.message);
    return res.status(503).json({ ok: false, saved: false, errors: ["Could not save. Nothing was changed"] });
  }
}
