// GET /api/mediakit-pdf  the media kit as a PDF download, always with the latest numbers.
import { limited } from "../lib/limit.js";
import { PROFILE, merge } from "../lib/numbers.js";
import { mediaKitPdf } from "../lib/pdf.js";
import { configured, load } from "../lib/store.js";

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Use GET" });
  }
  if (limited(req, res, { name: "mediakit-pdf", max: 20, windowMs: 10 * 60_000 })) return res.status(429).send("Too many downloads. Wait a few minutes");
  // If the saved numbers can't be read, the built-in ones still make a correct (older, dated) PDF.
  const saved = configured() ? await load().catch((e) => (console.error("mediakit pdf", e.message), null)) : null;
  const pdf = await mediaKitPdf(merge(saved?.overlay));
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${PROFILE.name.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "Creator"}-Media-Kit.pdf"`);
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
  res.status(200).end(pdf);
}
