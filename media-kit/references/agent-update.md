# Connect the agent that updates the numbers

The update address accepts only the numbers in `kit/metrics.json` and only with the key. It can't change words, photos, brands or the page. Every save keeps a dated copy in the Blob store.

## Muse

Muse's screens may change, so go by the labels.

1. Paste the contents of `UPDATE-PROMPT.md` into Muse. It asks for the key before it can save.
2. On **Secure credentials store, Add custom connector**, check that "Your API key can be sent to" shows only the creator's own domain. The creator pastes the key there, never in the chat, and taps **Add**.
3. Muse asks to share information with the site. **Allow once** covers one request. A scheduled run needs **Always allow this site**. The creator decides.
4. If Muse says "Needs approval", tap **Review**.

Before they connect it, tell the creator what Muse's own screen says: Meta doesn't review custom connectors, and information from the connector is part of their AI interactions, which Meta uses to improve its AI. Everything this address returns is already public on the page.

## Choose the source before the first run

| | Instagram Insights page | Instagram connector |
|---|---|---|
| Matches a screenshot the creator sends | Yes | Not exactly |
| Accounts engaged | Yes | Wasn't available when we tested it |
| Sign-in | May ask the creator to sign in, sometimes with a code | None after setup |
| Good for | Weekly, with the creator around | Daily, on its own |

Either is fine. Mixing them is not. With the connector the engagement rate is hidden, because one half of it is missing. The first time a source is used, its name goes in `sources`, such as `{"instagram": "Instagram API"}`, and the page shows it.

## First run, together

1. Let the agent do the test (`dryRun`) and read the old and new values.
2. Let it save.
3. Open `/api/mediakit?check=1` and compare every number with the source yourself. An agent saying "done" is not a check.
4. Look at the page and the PDF.

## Make it regular

Add a line to the end of the prompt, such as `Do this every Monday at 9am.` Weekly is enough for most kits. Ask the agent to stay quiet unless something fails or looks wrong.

Another agent works too if it can read the sources, send a web request with a secret header, and keep the key out of the chat.

To cut off access, make a new key, replace `MEDIAKIT_KEY` in Vercel and publish again. The old key stops working.
