// Builds the page from kit/profile.json and kit/metrics.json into public/, and writes UPDATE-PROMPT.md.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PROFILE as P, merge } from "./lib/numbers.js";
import { updatePrompt } from "./lib/prompt.js";

const ROOT = dirname(fileURLToPath(import.meta.url)), OUT = join(ROOT, "public");
const text = (p) => readFileSync(join(ROOT, p), "utf8");
const fail = [];
for (const k of ["name", "tagline", "email", "about", "site"]) if (!P[k]) fail.push(`kit/profile.json: "${k}" is empty`);
if (!/^https?:\/\/[^/]+$/.test(P.site || "")) fail.push('kit/profile.json: "site" must look like https://example.com, with no slash at the end');
if (!/^\/[\w/-]*$/.test(P.path || "")) fail.push('kit/profile.json: "path" must start with /');
for (const [k, v] of Object.entries(P.theme)) if (!/^#[0-9a-f]{6}$/i.test(v)) fail.push(`kit/profile.json: theme.${k} must be a colour like #22c55e`);
for (const [k, a] of Object.entries(P.accounts)) if (a.url && !/^https:\/\//.test(a.url)) fail.push(`kit/profile.json: accounts.${k}.url must start with https://`);
for (const r of P.reels) if (!/^[\w-]{5,30}$/.test(r.code || "") || !r.brand) fail.push(`kit/profile.json: every reel needs its "code" (from instagram.com/reel/CODE/) and a "brand"`);
if (!/^[\w% .-]+$/.test(P.photoPosition)) fail.push('kit/profile.json: "photoPosition" must look like 50% 30%');
for (const f of [P.photo, ...P.brands.map((b) => b.logo), ...P.reels.map((r) => r.cover)]) {
  if (!f) continue;
  if (!/^[\w.-]+\.(jpe?g|png)$/i.test(f)) fail.push(`${f}: pictures must be .jpg or .png, because the PDF can't read other kinds`);
  else if (!existsSync(join(ROOT, "kit/images", f))) fail.push(`kit/images/${f} is missing`);
}
if (fail.length) { console.error("Can't build yet:\n- " + [...new Set(fail)].join("\n- ")); process.exit(1); }

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "kit"), { recursive: true });
cpSync(join(ROOT, "kit/images"), join(OUT, "kit/images"), { recursive: true });
mkdirSync(join(OUT, "kit/fonts"));
for (const f of ["Geist-Black", "Geist-Regular", "GeistMono-Medium"]) cpSync(join(ROOT, `kit/fonts/${f}.woff2`), join(OUT, `kit/fonts/${f}.woff2`));

const asset = (src, name) => {
  const body = text(src), hash = createHash("sha256").update(body).digest("hex").slice(0, 8), file = name.replace(".", `.${hash}.`);
  writeFileSync(join(OUT, "kit", file), body);
  return `/kit/${file}`;
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const data = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const pic = (f) => f && `/kit/images/${f}`;
const T = P.theme;
const values = {
  NAME: esc(P.name), TAGLINE: esc(P.tagline), ABOUT: esc(P.about), OFFER: esc(P.offer || ""), SITE: esc(P.site), URL: esc(P.site + P.path), BG: T.bg,
  NAME_LINES: P.name.split(" ").map((w) => `<span>${esc(w)}</span>`).join(" "),
  TOPICS: P.topics.map((t) => `<li>${esc(t)}</li>`).join(""),
  MAIL: `mailto:${esc(P.email)}?subject=Working%20together`,
  PHOTO: pic(P.photo) || "",
  THEME: `:root{--bg:${T.bg};--panel:${T.panel};--ink:${T.ink};--soft:${T.soft};--mid:${T.mid};--line:${T.line};--accent:${T.accent};--accent2:${T.accent2};--on-accent:${T.onAccent};--photo:${P.photoPosition};--letters:${Math.max(...P.name.split(/[\s-]+/).map((w) => w.length + 1), 6)}}`,
  CSS: asset("src/style.css", "style.css"), JS: asset("src/app.js", "app.js"), ICONS: text("src/icons.svg").trim(),
  PROFILE: data({ accounts: P.accounts, brands: P.brands.map((b) => ({ ...b, logo: pic(b.logo) })), reels: P.reels.map((r) => ({ ...r, cover: pic(r.cover) })) }),
  METRICS: data(merge(null)),
};
const html = text("src/page.html").replace(/\{\{([A-Z_]+)\}\}/g, (_, k) => values[k]);
const page = join(OUT, P.path === "/" ? "index.html" : `${P.path.replace(/^\/|\/$/g, "")}.html`);
mkdirSync(dirname(page), { recursive: true });
writeFileSync(page, html);
writeFileSync(join(ROOT, "UPDATE-PROMPT.md"), updatePrompt());
console.log(`Built ${page.slice(ROOT.length + 1)} and UPDATE-PROMPT.md`);
