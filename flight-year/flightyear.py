#!/usr/bin/env python3
"""flight-year: your year of travel as one continuous globe flight.

  python3 flightyear.py setup                       # download the map + airport list (public domain), once
  python3 flightyear.py places <Photos Library.photoslibrary | Takeout folder | photo folder> photos-trips.txt
                                                    # where you were each day, from photo dates + locations -> legs
  python3 flightyear.py frames recording.mov frames/ # a screen recording of Photos > Trips -> stills Claude reads
  python3 flightyear.py stops trips.txt stops.json  # "2026-06-27 DCA ACK" lines -> ordered stops with cities, flags, miles
  python3 flightyear.py render stops.json out.mp4 [--song song.m4a] [--intro photo.jpg --intro-text "..."] [--still 3.2]

The camera follows the plane across a NASA Blue Marble globe (public domain), the route stays drawn behind it,
every stop gets a flag label, a running total of miles counts up at the top and "+N mi" lands with each arrival.
"""
import argparse, csv, json, math, os, subprocess, sys
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.expanduser("~/.cache/flight-year")
MAP_URL = ("https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/"
           "july/world.topo.bathy.200407.3x21600x10800.jpg")
AIRPORTS_URL = "https://davidmegginson.github.io/ourairports-data/airports.csv"
W, H, FPS = 1080, 1920, 30
Q = 1.0                     # globe render scale; --fast draws the map at half size and scales it up
DATA_DIRS = [os.path.join(HERE, "data"), CACHE]


def data_file(*names):
    for d in DATA_DIRS:
        for n in names:
            p = os.path.join(d, n)
            if os.path.exists(p): return p
    return None
R_KM = 6371.0
ROUTE = (255, 170, 80)      # BGR, the light blue trail
EMOJI = "/System/Library/Fonts/Apple Color Emoji.ttc"


def font(size, bold=True):
    for p in (os.path.join(HERE, "fonts", "InterTight-ExtraBold.ttf" if bold else "InterTight-Medium.ttf"),
              "/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Helvetica.ttc",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        if os.path.exists(p):
            try: return ImageFont.truetype(p, size)
            except Exception: pass
    return ImageFont.load_default()


# ---------------------------------------------------------------- setup + stops
def song_cmd(url, out):
    """The exact song off a reel or video link (yt-dlp), saved as m4a."""
    base = os.path.splitext(out)[0]
    subprocess.run(["yt-dlp", "-q", "-x", "--audio-format", "m4a", "-o", base + ".%(ext)s", url], check=True)
    print(base + ".m4a")


def setup():
    if data_file("bm21600.jpg", "bm10800.jpg") and data_file("airports.csv", "airports-lite.csv"):
        print("ready (bundled data)"); return
    os.makedirs(CACHE, exist_ok=True)
    for url, name in ((AIRPORTS_URL, "airports.csv"), (MAP_URL, "bm21600.jpg")):
        dst = os.path.join(CACHE, name)
        if not os.path.exists(dst):
            print("downloading", name); subprocess.run(["curl", "-sSL", "-m", "900", "-o", dst, url], check=True)
    print("ready:", CACHE)


# airports whose town isn't the city people say
CITY = {"ATH": "Athens", "IAD": "Washington, DC", "DCA": "Washington, DC", "BWI": "Baltimore", "KRK": "Kraków",
        "CDG": "Paris", "ORY": "Paris", "BVA": "Paris", "MXP": "Milan", "LIN": "Milan", "BGY": "Milan", "FCO": "Rome",
        "CIA": "Rome", "LHR": "London", "LGW": "London", "STN": "London", "LTN": "London", "NRT": "Tokyo",
        "HND": "Tokyo", "ICN": "Seoul", "BKK": "Bangkok", "DMK": "Bangkok", "DPS": "Bali", "EWR": "Newark",
        "JFK": "New York", "LGA": "New York", "IST": "Istanbul", "SAW": "Istanbul", "BER": "Berlin", "MUC": "Munich",
        "ZRH": "Zurich", "AMS": "Amsterdam", "ARN": "Stockholm", "CPH": "Copenhagen", "OSL": "Oslo", "DXB": "Dubai",
        "SIN": "Singapore", "SYD": "Sydney", "MEX": "Mexico City", "GRU": "São Paulo", "GIG": "Rio de Janeiro",
        "YYZ": "Toronto", "YUL": "Montreal", "YVR": "Vancouver", "SFO": "San Francisco", "LAX": "Los Angeles",
        "ORD": "Chicago", "MDW": "Chicago", "DFW": "Dallas", "IAH": "Houston", "MCO": "Orlando", "BCN": "Barcelona",
        "MAD": "Madrid", "IBZ": "Ibiza", "PMI": "Palma de Mallorca", "GVA": "Geneva", "NCE": "Nice", "LIS": "Lisbon",
        "SOF": "Sofia", "TRN": "Turin", "HYA": "Hyannis", "VIE": "Vienna", "PRG": "Prague", "BUD": "Budapest", "WAW": "Warsaw", "DUB": "Dublin"}


def airports():
    out = {}
    with open(data_file("airports.csv", "airports-lite.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            code = r["iata_code"].strip()
            if code and (code not in out or r["type"] == "large_airport"):
                city = (r["municipality"] or r["name"]).split(" (")[0].split(",")[0].strip()
                out[code] = dict(code=code, city=CITY.get(code, city), cc=r["iso_country"],
                                 lat=float(r["latitude_deg"]), lon=float(r["longitude_deg"]))
    return out


def miles(a, b):
    p1, p2 = math.radians(a["lat"]), math.radians(b["lat"]); dl = math.radians(b["lon"] - a["lon"])
    c = math.sin(p1) * math.sin(p2) + math.cos(p1) * math.cos(p2) * math.cos(dl)
    return R_KM * math.acos(max(-1, min(1, c))) * 0.621371


# ---------------------------------------------------------------- places from photos
def photo_points(src, since):
    """(datetime, lat, lon) for every photo with a location taken after `since`.
    src: a Photos library (.photoslibrary, needs Full Disk Access for the terminal), a Google Takeout folder
    (the .json sidecars), or a folder of photos (EXIF GPS)."""
    import datetime as dt, glob, shutil, sqlite3, tempfile
    pts = []
    if src == "mac-photos":     # ask the Photos app itself (no Full Disk Access; slow on big libraries: ~20 min)
        r = subprocess.run(["osascript", os.path.join(HERE, "photos_locations.applescript")], capture_output=True, text=True)
        if r.returncode: sys.exit("Photos said no: " + r.stderr.strip())
        src = os.path.join(CACHE, "photo-locations.csv"); os.makedirs(CACHE, exist_ok=True); open(src, "w").write(r.stdout)
    if src.endswith(".csv"):    # date,lat,lon lines
        for line in open(src):
            p = line.strip().split(",")
            if len(p) != 3: continue
            try:
                t = dt.datetime.strptime(p[0], "%Y-%m-%d"); la, lo = float(p[1]), float(p[2])
            except ValueError: continue
            if t >= since and (la or lo): pts.append((t, la, lo))
        return sorted(pts)
    if src.endswith(".photoslibrary"):
        db = os.path.join(src, "database", "Photos.sqlite")
        tmp = tempfile.mkdtemp(); shutil.copy(db, tmp)          # read a copy, never the live database
        for ext in ("-wal", "-shm"):
            if os.path.exists(db + ext): shutil.copy(db + ext, tmp)
        con = sqlite3.connect(os.path.join(tmp, "Photos.sqlite"))
        epoch = dt.datetime(2001, 1, 1)
        for d, la, lo in con.execute("SELECT ZDATECREATED, ZLATITUDE, ZLONGITUDE FROM ZASSET "
                                     "WHERE ZTRASHEDSTATE = 0 AND ZLATITUDE BETWEEN -90 AND 90 AND ZLATITUDE != 0"):
            if d is None: continue
            t = epoch + dt.timedelta(seconds=d)
            if t >= since: pts.append((t, la, lo))
        shutil.rmtree(tmp)
        return sorted(pts)
    for j in glob.glob(os.path.join(src, "**", "*.json"), recursive=True):    # Google Takeout sidecars
        try:
            m = json.load(open(j)); g = m.get("geoData") or {}
            ts = int(m["photoTakenTime"]["timestamp"]); la, lo = g.get("latitude", 0), g.get("longitude", 0)
            t = dt.datetime.utcfromtimestamp(ts)
            if (la or lo) and t >= since: pts.append((t, la, lo))
        except Exception:
            pass
    if pts: return sorted(pts)
    for p in glob.glob(os.path.join(src, "**", "*"), recursive=True):        # plain photos with EXIF GPS
        try:
            ex = Image.open(p)._getexif() or {}; gps = ex.get(34853); when = ex.get(36867) or ex.get(306)
            if not gps or not when: continue
            def deg(v, ref): d = float(v[0]) + float(v[1]) / 60 + float(v[2]) / 3600; return -d if ref in ("S", "W") else d
            t = dt.datetime.strptime(when, "%Y:%m:%d %H:%M:%S")
            if t >= since: pts.append((t, deg(gps[2], gps[1]), deg(gps[4], gps[3])))
        except Exception:
            pass
    return sorted(pts)


def places_cmd(src, dst, days=365):
    """Photos -> where you were each day -> trips.txt lines marked 'from photos'. No image is opened in a
    Photos library: only each photo's date and coordinates are read."""
    import datetime as dt
    since = dt.datetime.now() - dt.timedelta(days=days)
    pts = photo_points(src, since)
    if not pts: sys.exit("no photos with a location found (check Full Disk Access, or export/Takeout first)")
    ap = []
    with open(data_file("airports.csv", "airports-lite.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):     # airports with scheduled flights: the ones you'd actually fly from
            if r["iata_code"].strip() and r["scheduled_service"] == "yes" and r["type"] in ("large_airport", "medium_airport"):
                ap.append(dict(code=r["iata_code"].strip(), lat=float(r["latitude_deg"]), lon=float(r["longitude_deg"]),
                               big=r["type"] == "large_airport",
                               city=CITY.get(r["iata_code"].strip(), (r["municipality"] or r["name"]).split(" (")[0].split(",")[0].strip()), cc=r["iso_country"]))
    A = np.array([[a["lat"], a["lon"]] for a in ap])
    def nearest(la, lo):
        dl = np.radians(A[:, 1] - lo); p1, p2 = math.radians(la), np.radians(A[:, 0])
        km = R_KM * np.arccos(np.clip(np.sin(p1) * np.sin(p2) + np.cos(p1) * np.cos(p2) * np.cos(dl), -1, 1))
        km = km - np.array([45 if a["big"] else 0 for a in ap])       # prefer the main airport when close
        i = int(np.argmin(km)); return ap[i], float(km[i])
    days_ = {}
    for t, la, lo in pts: days_.setdefault(t.date(), []).append((la, lo))
    timeline = []
    for day in sorted(days_):
        la, lo = np.median(np.array(days_[day]), axis=0)               # the day's centre of gravity
        a, _ = nearest(float(la), float(lo))
        if not timeline or timeline[-1]["code"] != a["code"]:
            timeline.append(dict(a, day=str(day), n=len(days_[day])))
        else:
            timeline[-1]["n"] += len(days_[day])
    out = [f"# from photos ({len(pts)} photos with a location, last {days} days): check every line"]
    for prev, cur in zip(timeline, timeline[1:]):
        mi = miles(prev, cur)
        if mi < 60: continue                                          # same area, not a trip
        out.append(f'{cur["day"]} {prev["code"]} {cur["code"]}{" car" if mi <= 350 else ""}   # from photos: '
                   f'{prev["city"]} -> {cur["city"]}, {round(mi)} mi')
    open(dst, "w").write("\n".join(out) + "\n")
    print("\n".join(out)); print(f"\n{len(out) - 1} legs from photos -> {dst}")


def frames_cmd(video, outdir, every=1.0):
    """A screen recording (e.g. scrolling Photos > Collections > Trips) -> one still per `every` seconds, for Claude to read."""
    os.makedirs(outdir, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-vf", f"fps=1/{every},scale=1280:-1",
                    os.path.join(outdir, "frame_%04d.jpg")], check=True)
    print(len(os.listdir(outdir)), "frames in", outdir)


def stops_cmd(src, dst):
    """trips.txt: one leg per line, 'YYYY-MM-DD FROM TO [car]' (IATA codes), any order. '#' comments.
    Optional 'name CODE City Name' lines rename a stop (e.g. 'name DCA Washington, DC')."""
    ap = airports(); legs = []; names = {}
    for line in open(src):
        line = line.split("#")[0].strip()
        if not line: continue
        p = line.split()
        if p[0] == "name": names[p[1].upper()] = " ".join(p[2:]); continue
        legs.append((p[0], p[1].upper(), p[2].upper(), "car" if len(p) > 3 and p[3] == "car" else "plane"))
    legs.sort(key=lambda x: x[0])
    stops = []
    for date, a, b, mode in legs:
        for c in (a, b):
            if c not in ap: sys.exit(f"unknown airport code {c}: check the email or add it by hand")
        A, B = dict(ap[a]), dict(ap[b])
        for s in (A, B):
            if s["code"] in names: s["city"] = names[s["code"]]
        if not stops or stops[-1]["code"] != a:
            if stops:   # moved between airports with no booking in email: short gaps were drives, long ones flights
                gap = miles(stops[-1], A)
                if gap > 60:   # under 60 mi (home airports: BWI / DCA / IAD) is the same place, not a leg
                    stops.append(dict(A, mode="car" if gap <= 350 else "plane", date=date, note="gap: not in email"))
            else: stops.append(dict(A, mode=None, date=date))
        stops.append(dict(B, mode=mode, date=date))
    total = 0
    for i in range(1, len(stops)):
        d = miles(stops[i - 1], stops[i]); total += d
        stops[i]["mi"] = round(d); stops[i]["total"] = round(total)
    json.dump({"stops": stops}, open(dst, "w"), indent=1)
    for s in stops: print(f'{s["date"]}  {s["code"]}  {s["city"]}, {s["cc"]}  {s.get("mode") or "start"}  +{s.get("mi", 0)} mi' + (f'   <- {s["note"]}' if s.get("note") else ""))
    print(f"{len(stops) - 1} legs, {round(total):,} miles")


# ---------------------------------------------------------------- globe
class Globe:
    def __init__(self):
        p = data_file("bm21600.jpg", "bm10800.jpg")
        src = cv2.imread(p) if p else None
        if src is None: sys.exit("no map: run `flightyear.py setup` (or upload the skill's data/ folder)")
        src = self.grade(src)
        self.levels = [src]
        while self.levels[-1].shape[1] > 2700:
            self.levels.append(cv2.pyrDown(self.levels[-1]))

    @staticmethod
    def grade(img):
        """Deeper navy oceans and a touch more relief, like the reference look."""
        f = img.astype(np.float32) / 255
        b, g, r = f[..., 0], f[..., 1], f[..., 2]
        water = np.clip((b - np.maximum(g, r)) * 3 - 0.05, 0, 1)[..., None]
        lum = (0.3 * r + 0.59 * g + 0.11 * b)[..., None]
        land = np.clip(lum + (f - lum) * 0.6, 0, 1) ** 0.7            # muted, lighter land; relief reads through
        land = np.clip(land * np.array([0.9, 1.0, 1.03], np.float32), 0, 1)   # a little warmer, toward khaki
        sea = np.clip(f * np.array([0.95, 0.72, 0.6], np.float32) * 0.85, 0, 1)
        f = np.clip(land * (1 - water) + sea * water, 0, 1)
        return (f * 255).astype(np.uint8)

    def view(self, lat0, lon0, km_wide, cy=0.56):
        """Orthographic view centred on lat0/lon0; that point sits at (W/2, cy*H)."""
        Wf, Hf = W, H
        W_, H_ = int(W * Q), int(H * Q)
        kmpx = km_wide / W_
        tex = self.levels[0]; lvl = 0
        while lvl + 1 < len(self.levels) and kmpx > 2.2 * (40075 / self.levels[lvl].shape[1]):
            lvl += 1
        tex = self.levels[lvl]; th, tw = tex.shape[:2]
        xs = (np.arange(W_, dtype=np.float32) - W_ / 2) * kmpx / R_KM
        ys = (cy * H_ - np.arange(H_, dtype=np.float32)) * kmpx / R_KM
        x, y = np.meshgrid(xs, ys)
        rho = np.sqrt(x * x + y * y); inside = rho < 1
        c = np.arcsin(np.clip(rho, 0, 1))
        p0, l0 = math.radians(lat0), math.radians(lon0)
        sc, cc = np.sin(c), np.cos(c)
        with np.errstate(invalid="ignore", divide="ignore"):
            lat = np.arcsin(np.clip(cc * math.sin(p0) + np.where(rho > 0, y * sc * math.cos(p0) / rho, 0), -1, 1))
            lon = l0 + np.arctan2(x * sc, rho * cc * math.cos(p0) - y * sc * math.sin(p0))
        mx = ((np.degrees(lon) + 180) % 360) / 360 * tw
        my = (90 - np.degrees(lat)) / 180 * th
        out = cv2.remap(tex, mx.astype(np.float32), my.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
        out[~inside] = (24, 12, 6)
        return out if Q == 1.0 else cv2.resize(out, (Wf, Hf), interpolation=cv2.INTER_LINEAR)

    @staticmethod
    def project(lat, lon, lat0, lon0, km_wide, cy=0.56):
        p, l, p0, l0 = map(math.radians, (lat, lon, lat0, lon0))
        cosc = math.sin(p0) * math.sin(p) + math.cos(p0) * math.cos(p) * math.cos(l - l0)
        x = math.cos(p) * math.sin(l - l0); y = math.cos(p0) * math.sin(p) - math.sin(p0) * math.cos(p) * math.cos(l - l0)
        s = R_KM / (km_wide / W)
        return W / 2 + x * s, cy * H - y * s, cosc > 0


def slerp(a, b, t):
    """Point t (0..1) along the great circle from a to b, as (lat, lon)."""
    p1, l1, p2, l2 = map(math.radians, (a["lat"], a["lon"], b["lat"], b["lon"]))
    v1 = np.array([math.cos(p1) * math.cos(l1), math.cos(p1) * math.sin(l1), math.sin(p1)])
    v2 = np.array([math.cos(p2) * math.cos(l2), math.cos(p2) * math.sin(l2), math.sin(p2)])
    om = math.acos(max(-1, min(1, float(v1 @ v2))))
    v = v1 if om < 1e-9 else (math.sin((1 - t) * om) * v1 + math.sin(t * om) * v2) / math.sin(om)
    return math.degrees(math.asin(max(-1, min(1, v[2])))), math.degrees(math.atan2(v[1], v[0]))


# ---------------------------------------------------------------- drawing
_flags = {}
def flag(cc, h=26):
    if cc in _flags: return _flags[cc]
    ch = "".join(chr(0x1F1E6 + ord(c) - 65) for c in cc.upper()[:2])
    try:
        f = ImageFont.truetype(EMOJI, 160); im = Image.new("RGBA", (200, 200)); ImageDraw.Draw(im).text((0, 0), ch, font=f, embedded_color=True)
        im = im.crop(im.getbbox()); im = im.resize((int(im.width * h / im.height), h), Image.LANCZOS)
    except Exception:
        f = font(int(h * 0.62)); tw = int(ImageDraw.Draw(Image.new("RGB", (1, 1))).textlength(cc.upper(), font=f))
        im = Image.new("RGBA", (tw + 12, h)); d = ImageDraw.Draw(im)
        d.rounded_rectangle((0, 0, tw + 11, h - 1), radius=5, fill=(255, 255, 255, 235))
        d.text((6 + tw / 2, h / 2), cc.upper(), font=f, fill=(20, 24, 32, 255), anchor="mm")
    _flags[cc] = im
    return im


def plane_icon(size=66):
    im = Image.new("RGBA", (size * 4, size * 4)); d = ImageDraw.Draw(im); s = size * 4 / 100
    body = [(50, 4), (55, 12), (55, 38), (94, 58), (94, 66), (55, 56), (55, 80), (68, 90), (68, 96), (50, 91), (32, 96), (32, 90), (45, 80), (45, 56), (6, 66), (6, 58), (45, 38), (45, 12)]
    d.polygon([(x * s, y * s) for x, y in body], fill=(255, 255, 255, 255))
    return im.resize((size, size), Image.LANCZOS)


def car_icon(size=54):
    im = Image.new("RGBA", (size * 4, size * 4)); d = ImageDraw.Draw(im); s = size * 4 / 100
    d.rounded_rectangle((30 * s, 8 * s, 70 * s, 92 * s), radius=14 * s, fill=(255, 255, 255, 255))
    d.rounded_rectangle((36 * s, 26 * s, 64 * s, 40 * s), radius=4 * s, fill=(60, 70, 85, 255))
    d.rounded_rectangle((36 * s, 66 * s, 64 * s, 78 * s), radius=4 * s, fill=(60, 70, 85, 255))
    return im.resize((size, size), Image.LANCZOS)


PLANE, CAR = plane_icon(), car_icon()
F_TOTAL, F_MI, F_LEG, F_LEGMI, F_LABEL = font(64), font(30), font(78), font(34), font(26)


def rot_icon(icon, angle_deg):
    return icon.rotate(-angle_deg, resample=Image.BICUBIC, expand=True)


def shadow_text(d, xy, text, f, fill=(255, 255, 255, 255), anchor="ls"):
    x, y = xy
    for dx, dy in ((0, 3), (2, 3), (-2, 3)):
        d.text((x + dx, y + dy), text, font=f, fill=(0, 0, 0, 110), anchor=anchor)
    d.text((x, y), text, font=f, fill=fill, anchor=anchor)


def label(base, x, y, stop, alpha=1.0):
    if alpha <= 0: return
    fl = flag(stop["cc"]); text = stop["city"]
    tw = int(ImageDraw.Draw(base).textlength(text, font=F_LABEL)); fw = fl.width + 8 if fl else 0
    w, h = tw + fw + 20, 38; x0, y0 = int(x + 14), int(y - h - 8)
    layer = Image.new("RGBA", base.size); d = ImageDraw.Draw(layer)
    d.rounded_rectangle((x0, y0, x0 + w, y0 + h), radius=8, fill=(10, 14, 22, int(170 * alpha)))
    if fl:
        f2 = fl.copy(); f2.putalpha(Image.eval(f2.getchannel("A"), lambda a: int(a * alpha))); layer.alpha_composite(f2, (x0 + 10, y0 + 6))
    d.text((x0 + 10 + fw, y0 + h / 2), text, font=F_LABEL, fill=(255, 255, 255, int(255 * alpha)), anchor="lm")
    base.alpha_composite(layer)


# ---------------------------------------------------------------- timeline
def beats_of(song, bpm=None, length=120.0):
    """Beat times of the song (librosa), or an even grid from --bpm when librosa isn't there."""
    if bpm:
        per = 60.0 / bpm; return [i * per for i in range(int(length / per))]
    if not song: return None
    try:
        import librosa
        y, sr = librosa.load(song, sr=22050, mono=True)
        _, bt = librosa.beat.beat_track(y=y, sr=sr, units="time")
        return [float(b) for b in bt] if len(bt) > 8 else None
    except Exception as e:
        print("no beat grid:", e); return None


PACE = "normal"   # --pace fast: 1 beat per leg, 2 for long hauls (a whole busy year in ~20 s)


def timeline(stops, intro, beats=None):
    """Per leg: start and flight time. On a song, every leg starts on a beat: 2 beats for short hops,
    3 for medium, 4 for long hauls. Without a song, time scales with distance."""
    plan = []
    if beats and PACE == "rapid":   # half-beat grid: a short leg every half beat, long hauls a full beat
        beats = [x for a, b in zip(beats, beats[1:]) for x in (a, (a + b) / 2)] + [beats[-1]]
    if beats:
        k = next((j for j, b in enumerate(beats) if b >= intro - 0.02), 0)
        intro_end = beats[k]
        for i in range(1, len(stops)):
            mi = stops[i]["mi"]
            if PACE in ("fast", "rapid"): n = 1 if mi < 2500 else 2
            else: n = 2 if mi < 3000 or len(stops) > 30 and mi < 5000 else 3
            if k + n >= len(beats):                       # past the song's end: extend the grid
                per = beats[-1] - beats[-2]; beats = beats + [beats[-1] + per * (j + 1) for j in range(8)]
            plan.append(dict(i=i, t0=beats[k], dur=beats[k + n] - beats[k] - 0.1)); k += n
        return plan, beats[k] + 0.9, intro_end
    t = intro
    for i in range(1, len(stops)):
        d = stops[i]["mi"]
        dur = min(1.35, max(0.55, 0.38 + 0.16 * math.log1p(d / 60)))
        plan.append(dict(i=i, t0=t, dur=dur)); t += dur + 0.12
    return plan, t + 0.9, intro


def width_for(mi):
    km = mi * 1.609
    return min(4800, max(1600, km * 0.95)), min(6200, max(2400, km * 1.4))   # capped: the globe edge never shows


def render(stops_path, out, song=None, intro_img=None, intro_text="", still=None, bpm=None):
    stops = json.load(open(stops_path))["stops"]
    intro = 0.95 if intro_img else 0.0
    plan, total_t, intro = timeline(stops, intro, beats_of(song, bpm))
    g = Globe()
    ends = [width_for(stops[p["i"]]["mi"])[0] for p in plan]
    nframes = int(total_t * FPS)
    tmp = out + ".silent.mp4"
    frames = [int(still * FPS)] if still is not None else range(nframes)
    enc = None
    import shutil
    have_ff = shutil.which("ffmpeg") is not None
    if still is None and not have_ff:
        class _CV:
            def __init__(self):     # H.264 when OpenCV has it, else MPEG-4 (still plays and uploads)
                self.w = cv2.VideoWriter(tmp, cv2.VideoWriter_fourcc(*"avc1"), FPS, (W, H))
                if not self.w.isOpened(): self.w = cv2.VideoWriter(tmp, cv2.VideoWriter_fourcc(*"mp4v"), FPS, (W, H))
            def write(self, b): self.w.write(np.frombuffer(b, np.uint8).reshape(H, W, 3))
            def close(self): self.w.release()
        class _E: pass
        enc = _E(); enc.stdin = _CV(); enc.wait = lambda: None
    elif still is None:
        enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                                "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", tmp], stdin=subprocess.PIPE)
    intro_frame = None
    if intro_img:
        im = cv2.imread(intro_img); s = max(W / im.shape[1], H / im.shape[0])
        im = cv2.resize(im, (int(im.shape[1] * s + 1), int(im.shape[0] * s + 1)))
        y0, x0 = (im.shape[0] - H) // 2, (im.shape[1] - W) // 2
        pil = Image.fromarray(cv2.cvtColor(im[y0:y0 + H, x0:x0 + W], cv2.COLOR_BGR2RGB)).convert("RGBA")
        if intro_text:
            d = ImageDraw.Draw(pil); f = font(64); lines = intro_text.split("\\n") if "\\n" in intro_text else [intro_text]
            for k, ln in enumerate(lines):
                shadow_text(d, (W / 2, 470 + k * 76), ln, f, anchor="ms")
        intro_frame = cv2.cvtColor(np.array(pil.convert("RGB")), cv2.COLOR_RGB2BGR)

    for fi in frames:
        t = fi / FPS
        if t < intro and intro_frame is not None:
            enc.stdin.write(intro_frame.tobytes()); continue
        # which leg are we in
        k = 0
        while k + 1 < len(plan) and t >= plan[k + 1]["t0"]: k += 1
        p = plan[k]; A, B = stops[p["i"] - 1], stops[p["i"]]
        u = min(1.0, max(0.0, (t - p["t0"]) / p["dur"]))
        e = u * u * (3 - 2 * u)                                    # ease in and out along the leg
        lat, lon = slerp(A, B, e)
        w_start = ends[k - 1] if k > 0 else ends[0] * 0.9
        w_end, w_mid = ends[k], width_for(B["mi"])[1]
        km = (1 - e) * w_start + e * w_end + math.sin(math.pi * e) * max(0.0, w_mid - max(w_start, w_end)) * 0.8
        frame = g.view(lat, lon, km)
        pil = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)).convert("RGBA")
        lay = Image.new("RGBA", pil.size); d = ImageDraw.Draw(lay)
        # route so far: finished legs + the current leg up to the plane
        for j in range(1, p["i"] + 1):
            a, b = stops[j - 1], stops[j]; upto = 1.0 if j < p["i"] else e
            n = max(2, int(40 * upto) + 2); pts = []
            for s_ in np.linspace(0, upto, n):
                la, lo = slerp(a, b, s_); x, y, vis = Globe.project(la, lo, lat, lon, km)
                if vis: pts.append((x, y))
            if len(pts) > 1:
                d.line(pts, fill=(80, 170, 255, 70), width=9, joint="curve")
                d.line(pts, fill=(110, 185, 255, 255), width=3, joint="curve")
        for j in range(0, p["i"] + (1 if u >= 1 else 0)):
            x, y, vis = Globe.project(stops[j]["lat"], stops[j]["lon"], lat, lon, km)
            if vis and -50 < x < W + 50 and -50 < y < H + 50:
                d.ellipse((x - 5, y - 5, x + 5, y + 5), outline=(255, 255, 255, 230), width=2)
        pil.alpha_composite(lay)
        # labels: where we left from (fading) and where we're going (once close)
        xa, ya, va = Globe.project(A["lat"], A["lon"], lat, lon, km)
        if va: label(pil, xa, ya, A, alpha=max(0.0, 1 - u * 2.2))
        xb, yb, vb = Globe.project(B["lat"], B["lon"], lat, lon, km)
        if vb: label(pil, xb, yb, B, alpha=min(1.0, max(0.0, (u - 0.55) * 3)))
        # vehicle, nose along the route
        la2, lo2 = slerp(A, B, min(1, e + 0.01)); la1, lo1 = slerp(A, B, max(0, e - 0.01))
        x1, y1, _ = Globe.project(la1, lo1, lat, lon, km); x2, y2, _ = Globe.project(la2, lo2, lat, lon, km)
        ang = math.degrees(math.atan2(x2 - x1, -(y2 - y1))) if (x1, y1) != (x2, y2) else 0
        icon = rot_icon(CAR if B.get("mode") == "car" else PLANE, ang)
        pil.alpha_composite(icon, (int(W / 2 - icon.width / 2), int(0.56 * H - icon.height / 2)))
        # running total + this leg's miles
        d = ImageDraw.Draw(pil)
        prev_total = stops[p["i"] - 1].get("total", 0)
        tot = prev_total + (B["total"] - prev_total) * e
        txt = f"{round(tot):,}"; tw = d.textlength(txt, font=F_TOTAL); mw = d.textlength(" mi", font=F_MI)
        x0 = W / 2 - (tw + mw) / 2
        shadow_text(d, (x0, 450), txt, F_TOTAL); shadow_text(d, (x0 + tw + 8, 450), "mi", F_MI)
        legtxt = f"+{B['mi']:,}"; lw = d.textlength(legtxt, font=F_LEG); lmw = d.textlength(" mi", font=F_LEGMI)
        a_leg = min(1.0, max(0.0, (u - 0.6) * 4))
        lx = W / 2 - (lw + lmw) / 2; ly = 0.56 * H + 150
        shadow_text(d, (lx, ly), legtxt, F_LEG, fill=(255, 255, 255, int(255 * a_leg)))
        shadow_text(d, (lx + lw + 8, ly), "mi", F_LEGMI, fill=(255, 255, 255, int(255 * a_leg)))
        frame = cv2.cvtColor(np.array(pil.convert("RGB")), cv2.COLOR_RGB2BGR)
        if still is not None:
            cv2.imwrite(out, frame); print(out); return
        enc.stdin.write(frame.tobytes())
    enc.stdin.close(); enc.wait()
    if song and not have_ff:
        print("no ffmpeg here: the video is silent. Add the song when posting (Instagram/TikTok music picker).")
    if song and have_ff:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-stream_loop", "-1", "-i", song, "-filter_complex",
                        f"[1:a]atrim=0:{total_t},afade=t=out:st={total_t - 0.6}:d=0.6[a]", "-map", "0:v", "-map", "[a]",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out], check=True)
        os.remove(tmp)
    else:
        os.replace(tmp, out)
    print(out, f"{total_t:.1f}s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("setup")
    s = sub.add_parser("stops"); s.add_argument("src"); s.add_argument("dst")
    m = sub.add_parser("song"); m.add_argument("url"); m.add_argument("out")
    pl = sub.add_parser("places"); pl.add_argument("src"); pl.add_argument("dst"); pl.add_argument("--days", type=int, default=365)
    fr = sub.add_parser("frames"); fr.add_argument("video"); fr.add_argument("outdir"); fr.add_argument("--every", type=float, default=1.0)
    r = sub.add_parser("render"); r.add_argument("stops"); r.add_argument("out")
    r.add_argument("--song"); r.add_argument("--intro"); r.add_argument("--intro-text", default=""); r.add_argument("--still", type=float)
    r.add_argument("--bpm", type=float, help="beat grid when librosa isn't available (e.g. 162)")
    r.add_argument("--fast", action="store_true", help="half-size globe, 24 fps: for slow or time-limited sandboxes")
    r.add_argument("--pace", choices=["normal", "fast", "rapid"], default="normal", help="fast: 1 beat per leg, 2 for long hauls; rapid: half that (a whole year in ~10 s)")
    a = ap.parse_args()
    if a.cmd == "setup": setup()
    elif a.cmd == "stops": stops_cmd(a.src, a.dst)
    elif a.cmd == "song": song_cmd(a.url, a.out)
    elif a.cmd == "places": places_cmd(a.src, a.dst, a.days)
    elif a.cmd == "frames": frames_cmd(a.video, a.outdir, a.every)
    else:
        if a.fast:
            Q = 0.5; FPS = 24
        PACE = a.pace
        render(a.stops, a.out, a.song, a.intro, a.intro_text, a.still, a.bpm)
