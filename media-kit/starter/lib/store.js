// Where the overlay lives. Production: one private file in Vercel Blob, plus a dated copy of every save.
// Local preview and tests: a folder named by MEDIAKIT_DEV_DIR.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const FILE = "mediakit/current.json";
const historyFile = (o) => `mediakit/history/${o.savedAt.replace(/[:.]/g, "-")}.json`;

export class Conflict extends Error {}
export const configured = () => Boolean(process.env.MEDIAKIT_DEV_DIR || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

let client = null;
const blob = async () => client ?? (await import("@vercel/blob"));
/** Tests hand in a stand-in store here. */
export const useBlob = (stand) => { client = stand; };

async function read(get) {
  const hit = await get(FILE, { access: "private", useCache: false });
  return hit && new Response(hit.stream).text();
}

/** The saved overlay, or null when nothing has been saved yet. */
export async function load() {
  if (process.env.MEDIAKIT_DEV_DIR) {
    try {
      return { overlay: JSON.parse(await readFile(join(process.env.MEDIAKIT_DEV_DIR, FILE), "utf8")) };
    } catch (e) {
      if (e.code === "ENOENT") return { overlay: null };
      throw e;
    }
  }
  const text = await read((await blob()).get);
  return { overlay: text ? JSON.parse(text) : null };
}

/**
 * { overlay, version } for a save. The version has to come from head(): get() reads through the CDN, which
 * compresses bigger files and changes their ETag, and the store then refuses every save as out of date.
 */
export async function loadForSave() {
  if (process.env.MEDIAKIT_DEV_DIR) return { ...(await load()), version: null };
  const { get, head } = await blob();
  const info = await head(FILE).catch((e) => { if (/does not exist|not found/i.test(e.message)) return null; throw e; });
  if (!info) return { overlay: null, version: null };
  const text = await read(get);
  if (!text || Buffer.byteLength(text) !== info.size) throw new Conflict(); // the download is behind the store
  return { overlay: JSON.parse(text), version: info.etag };
}

/** Saves only if nobody else saved since `version` was read. */
export async function save(overlay, version) {
  const body = JSON.stringify(overlay, null, 1);
  if (process.env.MEDIAKIT_DEV_DIR) {
    for (const f of [historyFile(overlay), FILE]) {
      const path = join(process.env.MEDIAKIT_DEV_DIR, f);
      await mkdir(join(path, ".."), { recursive: true });
      await writeFile(path, body);
    }
    return;
  }
  const { put, BlobPreconditionFailedError } = await blob();
  const opts = { access: "private", contentType: "application/json" };
  try {
    await put(FILE, body, version ? { ...opts, allowOverwrite: true, ifMatch: version } : opts);
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError || (!version && /already exists/i.test(e.message))) throw new Conflict();
    throw e;
  }
  await put(historyFile(overlay), body, { ...opts, addRandomSuffix: true }).catch((e) => console.error("mediakit history", e.message));
}
