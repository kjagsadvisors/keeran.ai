// node test.mjs  Checks the update rules, saving and the PDF. Works in a temporary copy with made-up numbers, so your kit is not touched.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "media-kit-")), KEY = "test-key-that-is-long-enough-1234";
for (const f of ["api", "lib", "src", "kit", "build.mjs", "package.json"]) cpSync(join(ROOT, f), join(dir, f), { recursive: true });
symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"));
const edit = (name, change) => { const p = join(dir, "kit", name), o = JSON.parse(readFileSync(p, "utf8")); change(o); writeFileSync(p, JSON.stringify(o)); };
const blank = JSON.parse(readFileSync(join(ROOT, "kit/profile.json"), "utf8"));
edit("profile.json", (p) => Object.assign(p, { name: "Test <Person>", tagline: "A test.", email: "test@example.com", about: "About.", offer: "", topics: [], site: "https://example.com", path: "/", timezone: "America/New_York", photo: "", brands: [{ name: "Brand" }],
  reels: [{ code: "AAAAAA", brand: "Brand" }], accounts: { ...p.accounts, instagram: { handle: "test", url: "https://www.instagram.com/test/" }, tiktok: { handle: "", url: "" } } }));
edit("metrics.json", (m) => { m.updated = { ...m.updated, instagram: "2026-01-01" }; m.sources.instagram = "Instagram Insights"; m.reels = {}; m.changes = {};
  for (const k of Object.keys(m.instagram)) m.instagram[k] = null;
  Object.assign(m.instagram, { followers: 1000, reached30d: 5000, engaged30d: 500, views30d: 9000 }); });

const load = (f) => import(pathToFileURL(join(dir, f)));
const { applyUpdate, merge, BASE } = await load("lib/numbers.js"), store = await load("lib/store.js");
const { default: api } = await load("api/mediakit.js"), { mediaKitPdf } = await load("lib/pdf.js");
process.env.MEDIAKIT_KEY = KEY;
const call = async (method, body, key = KEY) => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  await api({ method, headers: { authorization: `Bearer ${key}`, "x-forwarded-for": String(Math.random()) }, body }, res);
  return res;
};
let n = 0;
const t = async (name, run) => { try { await run(); n++; console.log("  ok ", name); } catch (e) { console.error("FAIL ", name); console.error(e); process.exitCode = 1; } };
const day = (d) => new Date(Date.parse("2026-01-01T17:00:00Z") + d * 864e5);

await t("the page builds, and text can't break out of it", () => {
  execFileSync(process.execPath, ["build.mjs"], { cwd: dir });
  const html = readFileSync(join(dir, "public/index.html"), "utf8");
  assert.ok(html.includes("&lt;Person&gt;") && !html.includes("<Person>") && !html.includes("{{"));
  assert.ok(!html.includes("test@example.com\"}"), "the profile data sent to the page has no extra fields");
  assert.ok(existsSync(join(dir, "UPDATE-PROMPT.md")) && !existsSync(join(dir, "public/UPDATE-PROMPT.md")));
});
await t("bad numbers are refused and nothing is saved", () => {
  for (const updates of [{ "instagram.followers": "1,100" }, { "instagram.followers": 100000 }, { "instagram.followers": -1 }, { "instagram.nope": 1 }, { "audience.menPct": 101 }, { "instagram.engaged30d": 6000 }, { "audience.countries": [{ code: "usa", pct: 1 }] }])
    assert.ok(applyUpdate(null, { updates }).errors?.length, JSON.stringify(updates));
  assert.ok(applyUpdate(null, { updates: { "instagram.followers": 1010, "x.y": 1 } }).errors);
  assert.ok(applyUpdate(null, { reels: { ZZZZZZ: { views: 1 } } }).errors);
  assert.equal(applyUpdate(null, { reels: { AAAAAA: { views: 90000, likes: 1 } } }).errors, undefined, "a first number is not a jump");
});
await t("the engagement rate needs both halves from the same save", () => {
  assert.equal(merge(null).engagementRatePct, 10);
  const half = applyUpdate(null, { updates: { "instagram.reached30d": 6000 } }, day(5)).overlay;
  assert.equal(merge(half).engagementRatePct, null);
  assert.equal(merge(half).asOf["instagram.engaged30d"], "2026-01-01", "an old number says how old it is");
  const both = applyUpdate(half, { updates: { "instagram.reached30d": 6000, "instagram.engaged30d": 900 } }, day(6)).overlay;
  assert.equal(merge(both).engagementRatePct, 15);
});
await t("change arrows only compare numbers from the same source", () => {
  const same = applyUpdate(null, { updates: { "instagram.followers": 1100 } }, day(30)).overlay;
  assert.equal(merge(same).changes["instagram.followers"], 10);
  const other = applyUpdate(null, { updates: { "instagram.followers": 1100 }, sources: { instagram: "Instagram API" } }, day(30)).overlay;
  assert.equal(merge(other).changes["instagram.followers"], null);
  assert.equal(merge(other).sources.instagram, "Instagram API");
});
await t("only the key can save", async () => {
  process.env.MEDIAKIT_DEV_DIR = join(dir, "dev");
  const body = { updates: { "instagram.followers": 1001 } };
  assert.equal((await call("POST", body, "wrong")).code, 401);
  assert.equal((await call("POST", { ...body, dryRun: true })).body.saved, false);
  assert.equal((await call("GET")).body.instagram.followers, 1000);
  assert.equal((await call("POST", body)).body.saved, true);
  assert.equal((await call("GET")).body.instagram.followers, 1001);
  delete process.env.MEDIAKIT_DEV_DIR;
});
await t("saving still works once the file is big enough to be compressed", async () => {
  process.env.BLOB_READ_WRITE_TOKEN = "test";
  class BlobPreconditionFailedError extends Error {}
  let file = null, v = 0;
  store.useBlob({
    BlobPreconditionFailedError,
    get: async () => file && { stream: new Response(file).body, blob: { etag: `W/"v${v}"` } },
    head: async () => { if (!file) throw new Error("The requested blob does not exist"); return { etag: `"v${v}"`, size: Buffer.byteLength(file) }; },
    put: async (name, body, o) => { if (name.includes("history")) return; if (file && o.ifMatch !== `"v${v}"`) throw new BlobPreconditionFailedError("mismatch"); file = body; v++; },
  });
  for (let i = 1; i < 4; i++) assert.equal((await call("POST", { updates: { "instagram.followers": 1000 + i } })).code, 200);
  store.useBlob(null);
  delete process.env.BLOB_READ_WRITE_TOKEN;
});
await t("the PDF is made even with most numbers missing", async () => assert.ok((await mediaKitPdf(merge(null))).subarray(0, 5).equals(Buffer.from("%PDF-"))));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${n} passed${blank.name ? "" : " (your own kit/profile.json is still empty)"}`);
