// Preview on your own computer: node dev.mjs, then open http://localhost:4321
// Saved numbers go to .dev/, never to the live site. The key for test updates is in .dev/key.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import "./build.mjs";

const ROOT = fileURLToPath(new URL(".", import.meta.url)), DEV = join(ROOT, ".dev"), PORT = Number(process.env.PORT || 4321);
mkdirSync(DEV, { recursive: true });
if (!existsSync(join(DEV, "key"))) writeFileSync(join(DEV, "key"), randomBytes(32).toString("hex"), { mode: 0o600 });
process.env.MEDIAKIT_DEV_DIR = DEV;
process.env.MEDIAKIT_KEY = readFileSync(join(DEV, "key"), "utf8");
const api = { "/api/mediakit": (await import("./api/mediakit.js")).default, "/api/mediakit-pdf": (await import("./api/mediakit-pdf.js")).default };
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2" };

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (api[path]) {
    let body = "";
    for await (const part of req) body += part;
    req.body = body;
    res.status = (n) => ((res.statusCode = n), res);
    res.json = (o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
    res.send = (s) => res.end(s);
    return api[path](req, res).catch((e) => { console.error(e); res.statusCode = 500; res.end("Error"); });
  }
  const base = join(ROOT, "public"), want = normalize(join(base, path === "/" ? "index.html" : path));
  const file = [want, `${want}.html`].find((f) => f.startsWith(base) && extname(f) && existsSync(f));
  if (!file) { res.statusCode = 404; return res.end("Not found"); }
  res.setHeader("Content-Type", TYPES[extname(file).toLowerCase()] || "application/octet-stream");
  res.end(readFileSync(file));
}).listen(PORT, "127.0.0.1", () => console.log(`Preview: http://localhost:${PORT}${JSON.parse(readFileSync(join(ROOT, "kit/profile.json"), "utf8")).path}`));
