# Run the review

Use CPython 3.12, FFmpeg with libx264, ffprobe and curl. Run these commands from the installed skill folder. Choose a new private directory outside the repository for each source. The workspace holds recognizable footage. Use only a workspace you created locally.

## Set up

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/assets.py
python scripts/lipread.py --help
```

On Windows activate with `.venv\Scripts\Activate.ps1`. The base downloader fetches the MediaPipe face detector only. It verifies the file against SHA-256. The cache defaults to `~/.cache/astra-lip-reader`. Set `ASTRA_MODELS` to use another cache. The local player needs a browser with H.264 support.

## Prepare and track

These example frame ranges assume a five-second clip with an obstruction in the middle. Adjust them after inspecting your actual source. Proxy frame zero is the start of the selected clip. Divide frames by 25 for seconds. End frames are exclusive.

```sh
python scripts/lipread.py prepare /path/to/clip.mp4 /path/to/run
python scripts/lipread.py track /path/to/run 0 50 --at 0.47 0.36
python scripts/lipread.py track /path/to/run 75 125 --anchor 75 0.49 0.36 --anchor 124 0.62 0.38 --radius 0.24
```

- Local MP4, MOV, WebM and AVI inputs must be 1–120 seconds and at most 512 MiB. Inspect `source.json` for source streams, SHA-256 hashes and proxy frame count. Optional `--url` and `--posted` record public provenance. Remove access tokens, signed query strings and private identifiers first. Keep a separate source log for publisher, offsets and visual matches.
- `source.mp4` is silent H.264, at most 1280 pixels on the long edge. FFmpeg keeps one video stream, drops audio and subtitles and removes source metadata. Keep the input separately.
- `--at X Y` selects the head on the first frame. Coordinates run from zero at the top left to one at the bottom right of the displayed proxy. For guided tracking, use repeated `--anchor FRAME X Y` instead. The square's half-width is `--radius` times the shorter image dimension (0.05–0.5). Use two or more anchors for a moving target. A single anchor holds the search box still.
- Each non-overlapping span lives under `spans/` followed by its six-digit first frame. Inspect `mouth.mp4`, the row-major `mouth.jpg` contact sheet (10 columns) and `track.json`. Follow the [review protocol](protocol.md). Preserve the first run when adjusting a track. Use a fresh run or move the affected span outside the workspace before retrying.

## Choose one Astra route per span

**Native session.** First verify the selected model and native video capability in the host. Inspect the entire silent `mouth.mp4` there using its adjacent `prompt.txt`. Save the resulting JSON outside the skill. A candidate such as `{"start": 2, "end": 10, "text": "[unclear]"}` covers frames 2 through 9 of this crop. Each entry uses a single candidate word or [unclear], integer crop-relative start and exclusive end within the span, and no overlap. Include a short note tied to what is visible. An example of a valid empty result follows.

```json
{"words": [], "note": "The lips move, but the view is too soft to resolve words."}
```

Log only actual results. Use the actual version selected by the host. The confirmation flag records the operator's verification of the model and video review. The script cannot query another app's model picker.

```sh
python scripts/lipread.py native /path/to/run 0 /path/to/first.json --model gpt-6.3-astra --verified-session-video
python scripts/lipread.py native /path/to/run 75 /path/to/second.json --model gpt-6.3-astra --verified-session-video
```

**OpenAI API.** Confirm the user permits each paid upload, ensure `OPENAI_API_KEY` is set securely in the environment, and inspect each crop before submission. Never paste credentials into the prompt or save them in a workspace. Only run the following commands if choosing the API route.

```sh
python scripts/lipread.py api /path/to/run 0 --allow-upload
python scripts/lipread.py api /path/to/run 75 --allow-upload
```

The client defaults to `gpt-6.3-astra`. For a newer Astra, use `--model` with an official video-capable ID. The client checks the numeric version, exact family and model access before upload. It sends only the silent crop named `mouth.mp4` with a neutral request to the [Responses API](https://developers.openai.com/api/docs/guides/tools-video-understanding), using `store: false`. It checks the responding ID, accepts a matching dated snapshot, and pairs completed video calls with returned frame timestamps. Missing results, a gap greater than four frames between samples or invalid word times stop the read. Review any failure before authorizing a retry. A failed read may still incur charges.

The client requests Files API deletion even on failure when a file ID was returned. Surface cleanup warnings to the user. Check OpenAI Files if deletion is unconfirmed. Service data policies still apply. Avoid uploading private or unauthorized footage.

## Optional research comparison

Only for non-commercial research under the [checkpoint terms](https://huggingface.co/eschmechel/auto-avsr-lrs3-vsr-int8-onnx). The default install excludes these weights. Confirm eligibility before downloading. Freeze Astra's first result before inspecting comparisons.

```sh
python -m pip install "onnxruntime>=1.20,<2"
python scripts/assets.py --research
python scripts/lipread.py control /path/to/run 0
python scripts/lipread.py control /path/to/run 75
```

For a second copy, prepare and track the matching spans in a separate run. Instead of the single-copy control command, use e.g. `python scripts/lipread.py control /path/to/run 0 --compare /path/to/copy 8` if the matching 50 frames start at frame 8 there. Ensure the shots actually align. The script checks distinct hashes and equal lengths. It cannot validate the event alignment for you. The model consumes 88 × 88 grayscale crops, normal and horizontally mirrored. See [matching rules](protocol.md#two-copy-comparison-and-delivery).

## Export and check

```sh
python scripts/lipread.py export /path/to/run --gap 50 75 "Mouth obscured"
```

Repeat `--gap` for other excluded intervals. Unassigned frames remain on the timeline as outside reviewed spans. The default export requires an Astra result for each tracked span. Only when the user separately requests a local-only research replay, use `export ... --control-only` after running every control. That creates a separate `comparison/` folder labeled Auto-AVSR only.

The `review/` folder contains `index.html`, `review.mp4` at 1920 × 1080 and 25 fps, the matching silent `source.mp4`, `readings.json`, `readings.txt` and `unverified.srt`. Keep the folder together. Open the HTML locally. Its replay is paused by default. The normal export uses Astra's candidate timings. Local results are kept separately in the evidence. SRT times follow the proxy, with no speed adjustment. A reading without words produces an empty SRT.

Working folders persist until removed. The player needs only the export folder. Retain intermediate files only as long as needed. For offline regression tests run `python -m unittest discover -s tests -v`. These tests use synthetic media and mock API calls.
