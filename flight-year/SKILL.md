---
name: flight-year
description: Your year of travel as one continuous flight across a satellite globe, cut to a song. Claude searches the user's email (Gmail, Outlook or any connected inbox) across the last 365 days for every flight they actually took, puts the legs in order, then renders a 9:16 video where the camera follows a plane from city to city with the route drawn behind it, flag labels on every stop, a running miles total at the top and "+N mi" on each arrival, every leg landing on the beat. Optional opening photo with a line of text. Use for "where did I fly this year", "my year in travel", "flight map video", "travel recap reel", "map of all my trips", or when someone shares a reel like it and wants their own.
---

# flight-year

Two halves: **find the trips** (Claude, in the user's inbox) and **render the flight** (`flightyear.py`, next to this file).
The map is NASA's Blue Marble (public domain) and airports come from OurAirports (public domain), so nothing is paid.

## Works in ChatGPT and Claude

The skill is plain files: this SKILL.md, `flightyear.py`, `fonts/` and `data/` (the map and airport list, both
public domain), so it runs with no internet. In **ChatGPT**, add the skill (or upload the folder as a zip), connect
Gmail in ChatGPT's connectors, and the code runs in ChatGPT's own Python sandbox:
- Email search (1d) uses ChatGPT's Gmail connector the same way.
- Photos (1a/1b): the user uploads a Google Photos Takeout, a folder of photos, or a screen recording of
  Photos → Trips. ChatGPT can't read a Mac's Photos library directly.
- Render with `--fast` (half-size globe, 24 fps) to stay inside the sandbox's time limit, and `--bpm 160` (or the
  song's tempo) because librosa may not be installed. If there's no ffmpeg the video comes back silent: add the song
  in Instagram's or TikTok's music picker when posting, which is how most reels get their sound anyway.
- `song` needs internet (yt-dlp), so in ChatGPT the user uploads the audio file or picks the song when posting.
- Flags fall back to a small country-code tag where there's no emoji font.

In **Claude Code** (or Codex) on a computer, everything runs at full size with the exact song and real flag emoji.

## 0. Setup (once)

```bash
python3 flightyear.py setup      # downloads the map (~27 MB) and the airport list into ~/.cache/flight-year
```
Needs Python 3 with numpy, opencv-python, pillow and librosa, plus ffmpeg and yt-dlp.

## 1. Where did they go? Four sources, use what they have

Email gives exact flights; photos find the trips email misses (a personal inbox, a trip booked by a friend, a drive);
a screen recording works for people who won't connect anything; telling Claude fills whatever is left. Ask which they
want, use every one they agree to, and merge everything into one `trips.txt` (step 1e) before rendering.

### 1a. Their photos (finds trips nobody mentions)

Every phone photo stores when and where it was taken. `places` reads only that date and location, groups the year
by day, snaps each place to the nearest airport with scheduled flights, and writes a leg for every move of 60+ miles
(a drive under 350 mi, a flight above):
```bash
python3 flightyear.py places "$HOME/Pictures/Photos Library.photoslibrary" photos-trips.txt   # Mac Photos
python3 flightyear.py places ~/Downloads/Takeout/"Google Photos" photos-trips.txt              # Google Photos Takeout
python3 flightyear.py places ~/Desktop/trip-photos photos-trips.txt                           # any folder of photos
```
- Mac: macOS blocks the Photos library until the terminal app has **Full Disk Access** (System Settings → Privacy &
  Security → Full Disk Access). Only the user can switch it on; tell them where, then run it. It reads a copy of the
  database, never edits the library, and never opens an image.
- Google Photos: takeout.google.com → Google Photos → export; the `.json` file beside each photo holds date and place.
- Every line is marked `# from photos`. Photos can't see flight numbers or connections (Sofia → Rome shows as direct)
  or a city with no photos, so email lines win where both have the same trip.

### 1b. A screen recording (no connecting anything)

For someone who won't connect email or photos: have them open **Photos → Collections → Trips** (iPhone or Mac),
start a screen recording, scroll slowly through the whole list, then open each trip from the last year and scroll
through it too. Photos already groups the library into trips with a place name and dates on every card. Turn the
recording into stills and read them:
```bash
python3 flightyear.py frames recording.mov frames/
```
Read every frame: trip name + date range per card, and the place names inside each trip. Write those as legs.

### 1c. Just ask

"Where did you go this year, roughly when?" Write their answer as legs and mark them `# from them`.

### 1d. Their email (exact flights)

The user connects their email (the Gmail or Outlook connector in Claude). Then search, in this order, and page through
every result. Work out the date window from today: `after:` one year ago.

1. Airline senders: `from:(aa.com OR delta.com OR united.com OR southwest.com OR jetblue.com OR alaskaair.com OR
   airfrance OR klm OR lufthansa OR austrian.com OR swiss.com OR britishairways.com OR iberia OR ryanair.com OR
   wizzair.com OR easyjet.com OR emirates OR qatarairways OR turkishairlines OR thaiairways OR airasia OR singaporeair
   OR aircanada OR westjet OR copaair OR avianca OR aeromexico OR qantas OR jal OR ana OR koreanair OR evaair)`
2. Booking sites and card travel portals: `from:(expedia OR booking.com OR kayak OR priceline OR hopper OR kiwi.com OR
   trip.com OR google OR americanexpress OR chase OR capitalone)` with `subject:(trip OR flight OR itinerary OR confirmed)`
3. Catch-all: `subject:(boarding pass OR "check in" OR itinerary OR e-ticket OR "trip confirmation" OR "flight")`
   and `"confirmation code" OR "record locator" OR "booking reference"`. Skip promotions and newsletters.

Read the bodies of confirmations, check-in mails, boarding passes and "how was your flight" surveys (those prove a
flight happened). Then, per booking:
- **One line per flight segment.** A connection JFK → LHR → ATH is two legs. Use the local departure date.
- **Changed bookings:** use the last version. **Cancelled, refunded, or never ticketed** (holds, "purchase deadline"):
  leave out. **Onward-ticket rentals** (onwardticket, onwardvisaticket, "proof of onward travel"): leave out.
- **Future flights** after today: leave out.
- **Check the passenger name.** Friends forward their tickets, and card portals (Amex Travel) send confirmations for
  people you booked for. A ticket in someone else's name is not a leg, even when it shares flights with yours.
- **Rebookings after a schedule change** replace the original segment (a broken LHR → ATH connection rebooked via
  Rome becomes LHR → FCO → ATH). Read the latest ticket, not the first confirmation.
- **Hotels in the same portal** ("your trip to Lisbon" can be a hotel) are not flights. Look for a flight number.
- **Proof a flight happened:** check-in mail, boarding pass, delay notice, seat change on the day, or a "how was
  your flight" survey. A confirmation alone for a far-off date can still be cancelled later.
- **Ask which inboxes they book travel from before searching.** Work and personal mail split trips: if no ride,
  stay or airline senders (Uber, Airbnb, any airline) ever appear in an inbox, their bookings go somewhere else.
  Search every connected inbox, and when a trip they remember isn't found, ask for that account or the dates and
  cities rather than guessing legs.
- **Big gaps** (left Tokyo, next seen in Chicago) usually mean a booking went to another inbox. Receipts with
  a place and date (an airport store, a lounge) help pin the day. Ask the user; the renderer draws gaps over 350 mi as
  flights and shorter ones as drives.
- **Gaps:** if a leg starts somewhere other than where the last one ended (landed PHL, next flight from IAD), the
  renderer fills it as a drive. Ask the user whether they drove, took a train, or a flight is missing from email.

Write `trips.txt`, one segment per line, oldest first, with a note saying where each came from:
```
2026-03-14 JFK LHR   # BA 178, ABC123
2026-03-14 LHR ATH   # BA 632, ABC123
2026-03-22 ATH JFK   # DL 69, XYZ789
name JFK New York
```
`name CODE City` renames a stop's label. Add `car` after the codes for a leg they drove.

### 1e. Merge and confirm

Put email, photo, recording and spoken legs into one `trips.txt`. Where two sources describe the same trip, keep the
email legs (exact airports, connections) and drop the photo legs for those days. Then build the stops and
**show the user the list before rendering**:
```bash
python3 flightyear.py stops trips.txt stops.json
```
It prints every stop with city, country and miles, and the year's total. Fix anything they correct, then render.

## 2. Music

Use the song they want, or pull the exact one off a reel they sent:
```bash
python3 flightyear.py song "<reel or video link>" song.m4a
```
Every leg starts on a beat: 2 beats for short hops, 3 for medium, 4 for long hauls.

## 3. Render

```bash
python3 flightyear.py render stops.json flight-year.mp4 --song song.m4a \
  --intro photo.jpg --intro-text "when can I see you again?!"
```
- `--intro` (optional): a photo of them, shown full screen for the first beat, with `--intro-text` over it.
- `--still 3.2`: render one frame at 3.2 s to check the look before the full render.
- `--pace fast` (1 beat a leg) or `--pace rapid` (half a beat): a busy year of 40 legs plays in ~20 s or ~10 s.
- 1080×1920, 30 fps. Text sits below Instagram's top tabs and 100 px in from the sides.

## 4. Review

Put the render in front of the user to watch (Cut Notes if they use it), not a file path. Common fixes: a city label
they'd call something else (`name` line), a missing leg, a leg that was a drive.
