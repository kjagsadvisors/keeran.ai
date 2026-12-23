# Publish

The starter runs on Vercel: a static page plus two small functions, with the saved numbers in a private Vercel Blob store. Vercel's free Hobby plan is for [non-commercial use only](https://vercel.com/docs/limits/fair-use-guidelines), and a page that wins sponsorships is commercial, so plan on Vercel Pro. Check the current terms and price with the creator before you publish. Never start a paid plan or trial for them.

## A new site

1. Set `site` and `path` in `kit/profile.json` to the final address. Use `/` when the media kit is the whole site.
2. The creator signs in with `npx vercel login`. Then run `npx vercel link` and confirm the account and project name with them.
3. Create a **private** Blob store for the project (Vercel dashboard, Storage) and connect it to Production. Vercel adds `BLOB_READ_WRITE_TOKEN` itself. Connect a separate store, or none, to Preview, so a test can't change live numbers.
4. Make the update key without showing it. This saves it to a file only the creator can read, then sends it to Vercel:

   ```bash
   (umask 077; openssl rand -hex 32 | tr -d '\n' > ~/.media-kit.key)
   npx vercel env add MEDIAKIT_KEY production --sensitive < ~/.media-kit.key
   ```

   When the creator is ready to paste it into their agent: `pbcopy < ~/.media-kit.key` on a Mac. Never print it, and never put it in chat, a prompt or the project. Once it is saved in the agent, clear the clipboard and ask whether to keep the file.
5. Run the checks (`node test.mjs`), get a clear yes, then `npx vercel --prod`.
6. Open the live page and PDF. Then check the update address: `GET /api/mediakit` returns the numbers, and a POST with a wrong key returns 401.

A custom domain is the creator's to buy and approve. Update `site` and publish again once it works.

## Adding it to a site they already have

- **On Vercel with a repo:** work on a branch. Copy `api/`, `lib/` and `kit/` in, set `path` (for example `/mediakit`), and make their build also produce this page, `/kit/` and its files. Merge the `functions` and header settings into their `vercel.json` without replacing it. Watch for files with the same names, and for a security policy that blocks `frame-src https://www.instagram.com`.
- **Next.js or another framework:** keep `lib/` and `kit/`, wrap the two functions as routes, and rebuild `src/page.html` and `src/app.js` as components.
- **Wix, Squarespace, Beacons and similar:** they can't run the update address. Publish the kit separately, on a subdomain such as `kit.theirsite.com`, and link to it.

## When something fails

| You see | What it means |
|---|---|
| POST says updates are not set up | The key or the Blob store is missing in that environment. Publish again after adding them |
| "Someone else saved at the same moment" every time | The save is using the wrong version tag. It must come from the Blob library's `head()`, not `get()`. The starter does this and tests it |
| Saved, but the page shows old numbers | Wait up to 5 minutes. Check `/api/mediakit?check=1` for what is really stored |
| The PDF fails only when live | `includeFiles` for `kit/**` is missing from `vercel.json`, or a picture isn't really a .jpg or .png |
| A reel won't play | Instagram blocks some reels elsewhere, often because of music. Set `opensOnInstagram` |
