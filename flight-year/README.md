# flight-year

Your year of travel as one continuous flight across a satellite globe, cut to a song: the camera follows a plane
from city to city, the route stays drawn behind it, every stop gets a flag, a running total of miles counts up at the
top and "+N mi" lands on each arrival. 9:16, ready for Reels and TikTok.

- **It finds your trips.** Connect your email and it searches the last 365 days for every flight you actually took
  (not the cancelled ones, the friend's ticket you were cc'd on, or the "onward ticket" you rented). Your photos fill
  in the trips email missed: every photo stores where and when it was taken. Or screen record Photos → Trips, or just
  say where you went. You check the list before anything renders.
- **On the beat.** Every leg lands on the song: two beats for a short hop, four for a long haul.
- **Free and offline.** The globe is NASA's Blue Marble and the airports come from OurAirports, both public domain
  and bundled here, so it runs with no account and no internet.
- **Works in ChatGPT and Claude.** Full quality in Claude Code or Codex; in ChatGPT it runs in the built-in Python
  sandbox (fast mode, add the song when you post).

## Install

Paste this folder's link into Claude Code, Codex or ChatGPT and say: "set up the flight-year skill and make my year
of flights". Needs Python 3 with numpy, opencv-python and pillow (librosa and ffmpeg optional).

Map: NASA Visible Earth, Blue Marble Next Generation (public domain). Airports: OurAirports (public domain).
Fonts: Inter Tight (SIL Open Font License).
