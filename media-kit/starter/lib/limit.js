export const tooBig = (req, max) => Number(req.headers?.["content-length"] || 0) > max;

// Per-IP limit, kept in the function instance. Vercel reuses warm instances, so this stops
// bursts from one address; the Vercel firewall rule is the hard limit across instances.
const hits = new Map();
export function limited(req, res, { name, max, windowMs }) {
  const ip = String(req.headers?.["x-forwarded-for"] || req.headers?.["x-real-ip"] || "unknown").split(",")[0].trim();
  const key = `${name}:${ip}`, now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    res.setHeader("Retry-After", String(Math.ceil((windowMs - (now - recent[0])) / 1000)));
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return false;
}
