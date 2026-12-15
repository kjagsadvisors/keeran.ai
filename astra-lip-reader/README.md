# Astra Lip Reader

Check what a silent clip can actually support. Follow one speaker, compare a stabilized close-up with the source, and step through the frames behind a possible reading. The player opens paused on **Lip reader at 1×**. Switch to 0.5× or 0.25× without losing your place.

## Try it in ChatGPT

Select **GPT-6.3 Astra or a newer Astra with video access**. Attach a short clip you have permission to analyze. Point out the speaker by position. Save any proposed quote until after the first reading.

> Use https://github.com/kjagsadvisors/keeran.ai/tree/main/astra-lip-reader. Follow SKILL.md. Verify GPT-6.3 Astra or newer and actual video access before reading. If you cannot verify both, stop and tell me what to switch. Read the visible speaker from the silent crop. Mark uncertain words [unclear] and leave obstructions blank. Give me a paused 1× lip-reading replay, source comparison and unverified timed estimate. Ask before a paid API call or separate upload.

[Copy the full prompt](Prompt.txt) for the source search, tracking and comparison protocol. If your session cannot access GitHub, attach this folder as a ZIP. A prompt cannot change your selected model. A single screenshot can help locate footage but cannot establish what was said.

## Install in Codex or Claude Code

Copy this directory into `~/.codex/skills/astra-lip-reader` or `~/.claude/skills/astra-lip-reader`. Ask the agent to use `astra-lip-reader` and follow the [runbook](references/run.md). Local processing requires Python 3.12, FFmpeg, ffprobe and curl.

- A verified native Astra session can inspect the silent crops directly. The script records the operator-reported model.
- Other hosts can prepare the clip and call the [OpenAI video API](https://developers.openai.com/api/docs/guides/tools-video-understanding) with permission. This requires a key and incurs charges. The client checks model access, the returned version, and evidence that frames were read. There is no automatic downgrade.
- The [review protocol](references/protocol.md) covers source checks, moving head guides, occlusions, separate copies and disagreement. The optional local comparison does not qualify as an Astra reading.

## What you get

The private review folder includes an HTML player, normal-speed annotated MP4, silent source, timestamped text, SRT and JSON evidence. Keep the files together. Word boundaries are estimates. Different sounds can look identical. Even unanimous readings can be wrong. Never attribute a quote to someone based on this output alone.

## License and credits

The [MIT license](https://github.com/kjagsadvisors/keeran.ai/blob/main/LICENSE) covers the skill code and instructions. Bring your own authorized footage. No footage, keys, or model weights ship with this skill.

Tracking uses [MediaPipe BlazeFace](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector). The four alignment points come from the [Auto-AVSR mean face](https://github.com/mpc001/auto_avsr/tree/182b62837773ab01052d4ac21ef1d2203ea7d267/preparation/detectors/mediapipe). The optional English [Auto-AVSR checkpoint and vocabulary](https://huggingface.co/eschmechel/auto-avsr-lrs3-vsr-int8-onnx) are restricted to **non-commercial research**. They are separate downloads with their own terms.
