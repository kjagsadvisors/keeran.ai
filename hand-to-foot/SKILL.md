---
name: hand-to-foot
description: Swap one of your hands for a bare foot in every frame of your own talking video, the viral "hand to foot" hook, with Claude and the Higgsfield connector. Claude picks the hand, makes a foot that matches your skin and light, then runs Higgsfield Genjutsu (object replacement) on the clip. Use for "replace my hand with a foot", "hand to foot video", "foot swap" or "make the foot hook".
---

# Hand to foot

You talk to the camera and gesture, and in every frame one of your hands is a bare foot. Your face, voice, background and timing stay the same.

## Higgsfield first

This runs on the Higgsfield connector in Claude (Settings → Connectors → Higgsfield).

- No Higgsfield account: send the person to https://higgsfield.ai/?fpr=keeranai&fp_sid=foot to make one (Keeran's referral link), then walk them through connecting it. Stop until it's connected.
- No credits: say so and stop. Say what the swap costs with `estimate_video_cost` before running it. Keeran's 6-second clip took 72 credits at 1080p.

## Steps

1. **The clip.** Ask for a vertical clip of them talking to the camera, 4 to 30 seconds, hands moving. Have them upload it with Higgsfield's upload widget (`media_upload_widget`), since Claude's own attachments can't reach the connector. Ask for one screenshot from the clip too: you need it to see the hand and to match the foot.
2. **Pick the hand.** From the screenshot, pick the hand that moves the most and stays in frame. Say which one and why.
3. **Make the foot.** `generate_image` with the screenshot as a reference image, 9:16: a bare foot held up like an open hand, sole to camera, toes spread, same person, same skin tone, same light and the same background. Move any bracelet or watch from that wrist to the ankle. Show it and let them redo it before going on.
4. **Swap it.** `generate_video` with model `hf_mult_replace_object` (Genjutsu), resolution 1080p, the clip as the video reference and the foot image as the image reference. Prompt: replace that hand and forearm with the foot from the reference in every frame, the foot follows the hand's exact motion with toes moving like fingers, and keep the face, mouth, other hand, background, lighting and timing exactly the same.
5. **Check it.** Look at frames across the result. If the hand comes back anywhere, give the timestamps and offer to run it again. Hand back the video link.

The original audio is kept. Don't change the person's face or voice, and only use clips of the person asking or with their OK.
