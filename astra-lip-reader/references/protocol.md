# Visual speech review protocol

## Source and subject

- For a social clip, use the reference to find the event and camera angle. Search by event, participants and date. Inspect the actual media. Compare several frames, surrounding people, gestures, framing and cut order. Prefer a continuous early upload or broadcaster original over a slow-motion edit, subtitled remix or frame interpolation.
- Use footage you have permission to process. Record the public link, account or publisher, posted time with zone, any trims, the best available source and what could not be checked. A repost may be the earliest copy you can obtain. Reserve “original broadcast” for a verified master. Do not work around access controls. If access fails, request an authorized file.
- Keep the untouched file private. Record its hash and stream metadata. Check variable frame rate, rotation, audio, burned-in captions, zoom and actual speed. Shorten long sources locally first and retain the source offset. Playback at 1× preserves the supplied clip's timing, including any existing slow motion.
- If the source has audio, isolate it from the reading. A later audio transcript, reporting, interviews and captions belong in a separately attributed section only. Audio from another person or the crowd cannot verify lip movement.
- Choose one target by position. If the view is ambiguous, clarify which speaker to follow. Do not infer identity from the face. A still frame does not support lip reading.

## Inspection before inference

- Work on video-only frames. Inspect the full shot without overlay first, then a grayscale stabilized crop. Check the beginning, middle, end and every rapid camera move or obstruction against the source. Verify that the crop follows the same mouth throughout. Never enhance with generated frames or reconstruct hidden lips.
- Use one 1–20 second span per continuous visible interval. Split at cuts, strong profile turns, hands, microphones, heads crossing the frame or tracking errors. Keep skipped intervals on the original timeline. If the face reappears, start a fresh span. Shorten a span or mark it unreadable if the mouth is too small, blurred, static or hidden.
- For a pan, set guide points near the center of the same head, including the first and last visible frames. Add points at changes of direction and scale. The moving square should include the eyes, nose and mouth without clipping the jaw. The detector re-estimates landmarks inside each crop. Guides are search positions, never guessed lip shapes.
- The tracker requires at least 80% direct detections, a median eye separation of at least 24 proxy pixels and no more than ten consecutive missed frames. It interpolates positions for brief misses and smooths alignment over up to six neighboring frames on either side. This does not recover lost visual evidence. Check amber outlines and low-motion regions manually. Split or exclude actual occlusions even if the detector reports a face.

## Blind read

- Review only the silent 352 × 176 mouth clip. Use dense video reads through the entire span, ideally at the proxy's 25 fps. Check adjacent frames and overlapping windows around closures, openings and transitions. Verify which timestamps were returned, including the end of the span. A tool request or metadata lookup alone cannot support a reading. If frames are missing, retry the relevant interval or report the gap.
- Use the neutral prompt generated for that crop. Do not put a claim, names, filenames, subtitles, external commentary or the output of another decoder into the prompt. If the current chat has already seen a suggested phrase, disclose the possibility of priming. Never call such a pass blind. Keep a separate API input free of that context when the user authorizes it.
- Log only visually supported candidates and approximate time ranges. A lip closure alone cannot reliably distinguish sounds such as p, b and m. Mark ambiguous tokens [unclear], omit non-speaking intervals, and allow no clear words. Preserve an awkward first output. Never smooth it into a plausible line.
- After freezing the estimate, compare the claim, if any. Describe specific visible support and conflicts by time, unresolved sounds, and outside evidence separately. Say when the footage cannot decide the question. Never use a speculative reading as proof of what a person said.

## Two-copy comparison and delivery

- A second encoding is useful for a stability check. Verify the same angle, order and playback speed. Align visible events at both ends and the middle on both 25 fps proxies. Adjust the offset per span if needed. If frames drift or an edit intervenes, split, align again, or omit that comparison. Different postings of one camera angle remain dependent.
- With the optional research decoder, retain A normal, A mirrored, B normal and B mirrored exactly as emitted. With one source use two passes. Pool per-frame probabilities per copy before CTC decoding. For each pooled A word count passes containing the same case-insensitive token within ±4 frames (160 ms) of its peak. Never count a pooled result or Astra as another vote. Distinct encodes and mirrored views can all share the same error.
- In the replay, amber outlines indicate interpolated tracking. The bars measure pixel change. Neither signal measures speech certainty. Astra highlights candidate words and marks [unclear] in amber. The separate local replay colors pooled A words by repeatability. All readings remain unverified.
- Review a frame near each boundary. Verify original duration to one proxy frame, no skipped time, no caption over a blocked region and no audio. Confirm Lip reader opens paused at 1×. Speed and view are independent. Check switching in both directions and a one-frame step. Keep the MP4s beside the HTML page and provide the evidence files. Review contains recognizable source frames and may include provenance. Share privately only with the intended recipient.
