// house-edit stage: one whole reel as a pure function of time (deterministic renders).
// Back to front: #bg (the take, punch-in zoom) · #back (panels, depth words: behind the speaker) · #person (cut-out,
// same zoom as bg) · #front (stickers, logos, stack, list, cta) · #vig · #grain · #hud (big words, captions).
// Beats live in plan.beats: [{type, t, e, ...}]. Times in seconds on the cut timeline. Image coords are image pixels.
const W = 1080, H = 1920;
const $ = (s) => document.querySelector(s);
const bg = $("#bg"), person = $("#person"), back = $("#back"), front = $("#front"), hud = $("#hud");
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, u) => a + (b - a) * u;
const expo = (u) => (u >= 1 ? 1 : 1 - Math.pow(2, -10 * u));
const cubic = (u) => 1 - Math.pow(1 - u, 3);
const inOut = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const backOut = (u, s = 1.6) => { const v = u - 1; return v * v * ((s + 1) * v + s) + 1; };
const el = (tag, css, html) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (html != null) e.innerHTML = html; return e; };
const on = (t, a, b) => t >= a && t < b;
let seed = 7;
const srand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

let S = null, P = null;
const url = (p) => new URL(p, S.base).href;
const head = (t) => { const i = clamp(Math.round(t * S.fps), 0, S.track.length - 1); return { x: S.track[i][0], y: S.track[i][1] }; };
const headAvg = (t, win = 1) => { // head x averaged over ±win s (steady re-centering)
  const n = S.track.length, c = Math.round(t * S.fps), r = Math.round(win * S.fps);
  let sum = 0, k = 0;
  for (let i = Math.max(0, c - r); i <= Math.min(n - 1, c + r); i++) { sum += S.track[i][0]; k++; }
  return k ? sum / k : W / 2;
};
const FONTS = {
  pixel: `500 VAR "Pixelify",monospace`, mono: `500 VAR "JetBrains Mono",monospace`, sans: `700 VAR "Inter Tight",sans-serif`,
  serif: `italic 400 VAR "Instrument Serif",serif`, black: `800 VAR "Inter Tight",sans-serif`, med: `600 VAR "Inter Tight",sans-serif`,
};
const font = (k, px) => FONTS[k].replace("VAR", px + "px");
const ACCENT = () => P.accent || "#C15F3C";
const MARKER = "#FFE14D";
const SHADOW = "0 24px 60px rgba(0,0,0,.35)";
const enter = (t, a, d = 0.2) => expo(seg(t, a, a + d));
const imgLoad = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(i); i.src = src; });

// ---------------------------------------------------------------- grade
function grade(g) {
  const w = g.warm ?? 0;
  const f = `contrast(${g.contrast ?? 1}) saturate(${g.saturate ?? 1}) sepia(${0.18 * w}) brightness(${g.brightness ?? 1})`;
  bg.style.filter = person.style.filter = f;
  $("#vig").style.background = `radial-gradient(120% 80% at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,${g.vignette ?? 0}) 100%)`;
  if (w > 0) $("#vig").style.boxShadow = `inset 0 0 0 2000px rgba(255,150,60,${0.05 * w})`;
}
let rng = 1;
const rand = () => { rng = (rng * 16807) % 2147483647; return rng / 2147483647; };
function drawGrain(i, amt) {
  const c = $("#grain"), x = c.getContext("2d");
  if (!amt) { c.style.display = "none"; return; }
  rng = 1 + (i * 7919) % 2147483646;
  const d = x.createImageData(c.width, c.height);
  for (let k = 0; k < d.data.length; k += 4) { const v = 128 + (rand() - 0.5) * 255; d.data[k] = d.data[k + 1] = d.data[k + 2] = v; d.data[k + 3] = 255; }
  x.putImageData(d, 0, 0);
  c.style.opacity = amt;
}

// ---------------------------------------------------------------- punch-ins (bg + cut-out only; assets don't scale)
function zoomAt(t) {
  let s = 1, from = 1;
  for (const z of P.zooms || []) {
    if (t < z.t) break;
    s = z.push ? lerp(from, z.s, inOut(seg(t, z.t, z.t + z.push))) : z.s;
    from = z.s;
  }
  return s;
}

// ---------------------------------------------------------------- cursor (shared svg)
const CURSOR = `<svg width="46" height="58" viewBox="0 0 23 29"><path d="M2 2 L2 23 L7.5 17.8 L11.3 26.5 L14.6 25 L10.9 16.6 L18.5 16.6 Z"
  fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
function cursorAt(t, path, home) {
  // path: [{x,y,t,click?}] in the parent's coordinates; glides 0.45 s to each point, click pulses at arrival
  let pos = home, prev = home, k = 0, click = 0;
  for (const p of path) {
    if (t < p.t - 0.45) break;
    k = inOut(seg(t, p.t - 0.45, p.t));
    pos = { x: lerp(prev.x, p.x, k), y: lerp(prev.y, p.y, k) };
    if (p.click && t >= p.t) click = 1 - seg(t, p.t, p.t + 0.25);
    prev = { x: p.x, y: p.y };
  }
  return { pos, click, vis: path.length && t >= path[0].t - 0.45 };
}

// ---------------------------------------------------------------- components
const C = {};

// panel: the real thing, top ~45% of frame, behind the speaker's head. img (or frames dir for video), scroll, marks, cursor.
C.panel = {
  async init(b) {
    const mode = b.mode || "card";
    const boxW = b.w ?? (mode === "card" ? 900 : W), boxH = b.h ?? (mode === "card" ? 760 : 900);
    const box = el("div", `position:absolute;left:${b.x ?? (W - boxW) / 2}px;top:${b.y ?? (mode === "card" ? 110 : 0)}px;width:${boxW}px;height:${boxH}px;
      overflow:hidden;border-radius:${mode === "card" ? (b.radius ?? 24) : 0}px;box-shadow:${mode === "card" ? SHADOW : "none"};background:${b.bgc || "#fff"}`);
    const layer = el("div", "position:absolute;left:0;top:0;transform-origin:0 0");
    const im = el("img", "display:block;position:absolute;left:0;top:0");
    const first = b.frames ? `${b.frames}/00001.jpg` : b.img;
    const nat = await imgLoad(url(first));
    const nw = b.iw ?? nat.naturalWidth, nh = b.ih ?? nat.naturalHeight;
    const s = boxW / nw;
    im.src = url(first); im.style.width = nw + "px"; im.style.height = nh + "px";
    layer.style.width = nw + "px"; layer.style.height = nh + "px";
    layer.appendChild(im);
    b._marks = (b.marks || []).map((m) => {
      const e = el("div", m.style === "box"
        ? `position:absolute;left:${m.x}px;top:${m.y}px;height:${m.h}px;border:${4 / s}px solid ${m.color || ACCENT()};border-radius:${10 / s}px;box-sizing:border-box`
        : `position:absolute;left:${m.x}px;top:${m.y}px;height:${m.h}px;background:${m.color || MARKER};mix-blend-mode:multiply;border-radius:${4 / s}px`);
      layer.appendChild(e); return { m, e };
    });
    if (b.cursor) {
      b._cur = el("div", `position:absolute;left:0;top:0;transform-origin:4px 4px;width:46px;height:58px`, CURSOR);
      b._ring = el("div", `position:absolute;width:70px;height:70px;border-radius:50%;border:4px solid rgba(255,255,255,.9);box-shadow:0 0 0 2px rgba(0,0,0,.3)`);
      layer.append(b._ring, b._cur);
    }
    box.appendChild(layer);
    if (b.label) box.appendChild(el("div", `position:absolute;left:50%;${b.labelBottom ? "bottom" : "top"}:18px;transform:translateX(-50%);padding:8px 22px;border-radius:6px;
      font:${font("sans", 30)};letter-spacing:3px;white-space:nowrap;background:${b.labelBg || "#111"};color:${b.labelColor || "#fff"}`, b.label));
    (b.front ? front : back).appendChild(box);
    Object.assign(b, { _box: box, _layer: layer, _img: im, _s: s, _nh: nh, _boxH: boxH });
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e);
    b._box.style.display = vis ? "block" : "none";
    if (!vis) return;
    const k = b.in === 0 ? 1 : enter(t, b.t, b.in ?? 0.22); // in:0 = hard cut
    b._box.style.opacity = k;
    b._box.style.transform = `translateY(${lerp(b.from === "none" ? 0 : 26, 0, k)}px) scale(${lerp(0.97, 1, k)})`;
    if (b.frames) { const n = clamp(Math.floor((t - b.t) * S.fps) + 1, 1, b.nframes || 1e6); b._img.src = url(`${b.frames}/${String(n).padStart(5, "0")}.jpg`); }
    // scroll: image px offsets {from, to, t0?, t1?}; default holds at 0
    let off = 0;
    if (b.scroll) off = lerp(b.scroll.from ?? 0, b.scroll.to, inOut(seg(t, b.scroll.t0 ?? b.t + 0.4, b.scroll.t1 ?? b.e - 0.2)));
    const maxOff = Math.max(0, b._nh - b._boxH / b._s);
    off = clamp(off, 0, maxOff);
    // focus zoom inside the panel: {t, s, x, y} (image px)
    let zs = 1, zx = 0, zy = 0;
    if (b.focus) { const u = inOut(seg(t, b.focus.t, b.focus.t + 0.5)); zs = lerp(1, b.focus.s, u); zx = b.focus.x; zy = b.focus.y; }
    b._layer.style.transform = `scale(${b._s * zs}) translate(${-zx * (1 - 1 / zs)}px, ${-off - zy * (1 - 1 / zs)}px)`;
    for (const { m, e } of b._marks) { const u = cubic(seg(t, m.t, m.t + 0.3)); e.style.width = m.w * u + "px"; e.style.opacity = t < m.t ? 0 : 1; }
    if (b._cur) {
      const c = cursorAt(t, b.cursor, b.cursorHome || { x: b._layer.offsetWidth * 0.9, y: b._nh * 0.9 });
      b._cur.style.display = c.vis ? "block" : "none"; b._ring.style.display = c.click > 0 ? "block" : "none";
      const inv = 1 / b._s;
      b._cur.style.transform = `translate(${c.pos.x}px,${c.pos.y}px) scale(${inv * (1 - 0.15 * c.click)})`;
      b._ring.style.transform = `translate(${c.pos.x - 35 * inv}px,${c.pos.y - 35 * inv}px) scale(${inv * lerp(1.4, 0.5, c.click)})`;
      b._ring.style.opacity = c.click;
    }
  },
};

// stack: real photos drop in one by one as white-bordered polaroids, piling up (a strong hook)
C.stack = {
  async init(b) {
    seed = b.seed ?? 11;
    const box = el("div", "position:absolute;inset:0");
    b._items = (b.items || []).map((it, i) => {
      const w = it.w ?? b.size ?? 330, rot = it.r ?? (srand() - 0.5) * 16;
      const x = it.x ?? 60 + srand() * (W - w - 120), y = it.y ?? 60 + srand() * 520;
      const card = el("div", `position:absolute;left:${x}px;top:${y}px;width:${w}px;padding:12px 12px 40px;background:#fff;
        box-shadow:0 18px 40px rgba(0,0,0,.35);box-sizing:border-box`);
      card.appendChild(el("img", `display:block;width:100%;aspect-ratio:${it.aspect ?? 1.25};object-fit:cover`)).src = url(it.src);
      box.appendChild(card);
      return { it, card, rot };
    });
    (b.front ? front : back).appendChild(box); b._box = box;
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e); b._box.style.display = vis ? "block" : "none"; if (!vis) return;
    for (const { it, card, rot } of b._items) {
      const k = backOut(seg(t, it.t, it.t + 0.22), 1.2);
      card.style.opacity = t < it.t ? 0 : 1;
      card.style.transform = `rotate(${rot}deg) scale(${lerp(1.35, 1, k)})`;
    }
  },
};

// logos: icons pop in on the word that names them. layout row (y) or burst (around a point)
C.logos = {
  async init(b) {
    seed = b.seed ?? 5;
    const box = el("div", "position:absolute;inset:0"); const sz = b.size ?? 120;
    b._items = (b.items || []).map((it, i) => {
      let x, y;
      if (b.layout === "burst") { const a = srand() * Math.PI * 2, r = 220 + srand() * 260; x = (b.cx ?? 540) + Math.cos(a) * r - sz / 2; y = (b.cy ?? 420) + Math.sin(a) * r * 0.75 - sz / 2; }
      else { x = (b.x ?? 70) + i * (sz + (b.gap ?? 34)); y = b.y ?? 520; }
      const tile = el("div", `position:absolute;left:${it.x ?? x}px;top:${it.y ?? y}px;width:${sz}px;height:${sz}px;border-radius:${sz * 0.24}px;
        background:${it.bgc || "#fff"};box-shadow:0 12px 30px rgba(0,0,0,.28);display:flex;align-items:center;justify-content:center`);
      tile.appendChild(el("img", `width:${it.pad === 0 ? "100%" : "64%"};height:${it.pad === 0 ? "100%" : "64%"};object-fit:contain;border-radius:${it.pad === 0 ? sz * 0.24 : 0}px`)).src = url(it.src);
      box.appendChild(tile); return { it, tile };
    });
    front.appendChild(box); b._box = box;
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e); b._box.style.display = vis ? "block" : "none"; if (!vis) return;
    for (const { it, tile } of b._items) {
      const k = backOut(seg(t, it.t, it.t + 0.26), 2.2);
      tile.style.opacity = t < it.t ? 0 : 1; tile.style.transform = `scale(${k})`;
    }
  },
};

// word: the 5-6 big words of the reel (hook line, numbers, the key claim). count: {from, to, prefix, suffix, dec}
C.word = {
  async init(b) {
    const box = el("div", `position:absolute;left:40px;right:40px;top:${b.y ?? 980}px;text-align:center;color:${b.color || "#fff"};line-height:.95;
      font:${font(b.style || "black", b.size ?? 128)};letter-spacing:${b.style === "serif" ? -1 : -3}px;
      text-shadow:0 4px 0 rgba(0,0,0,.18),0 8px 40px rgba(0,0,0,.45)`);
    hud.appendChild(box); b._box = box;
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e); b._box.style.display = vis ? "block" : "none"; if (!vis) return;
    if (b.count) {
      const c = b.count, u = cubic(seg(t, c.t ?? b.t, (c.t ?? b.t) + (c.dur ?? 0.8)));
      const v = lerp(c.from, c.to, u);
      b._box.innerHTML = `${c.prefix || ""}${Number(v.toFixed(c.dec ?? 0)).toLocaleString("en-US")}${c.suffix || ""}`;
    } else {
      // text may be lines: [[{w, t, style}]] or a string (all at once)
      if (typeof b.text === "string") b._box.innerHTML = b.text;
      else b._box.innerHTML = b.text.map((line) => line.map((w) => `<span style="opacity:${t >= (w.t ?? b.t) ? 1 : 0};${w.style ? `font:${font(w.style, (b.size ?? 128) * (w.style === "serif" ? 1.15 : 1))}` : ""}">${w.w}</span>`).join(" ")).join("<br>");
    }
    const k = enter(t, b.t, 0.18);
    b._box.style.transform = `scale(${lerp(1.12, 1, k)})`; b._box.style.opacity = k;
  },
};

// sticker: a pixel/emoji pun on a word (hot sauce on "sauce", a gem on "gem", #1 starburst)
C.sticker = {
  async init(b) {
    const s = el("img", `position:absolute;left:${b.x}px;top:${b.y}px;width:${b.size ?? 170}px;filter:drop-shadow(0 10px 18px rgba(0,0,0,.35))`);
    s.src = url(b.src); front.appendChild(s); b._el = s;
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e); b._el.style.display = vis ? "block" : "none"; if (!vis) return;
    const k = backOut(seg(t, b.t, b.t + 0.3), 2.4);
    b._el.style.transform = `scale(${k}) rotate(${Math.sin((t - b.t) * 5) * 5 + lerp(-25, 0, k)}deg)`;
  },
};

// tracker: progress row of avatars for a list reel (current sharp + ringed, rest blurred), stays the whole list
C.tracker = {
  async init(b) {
    const sz = b.size ?? 96, row = el("div", `position:absolute;left:0;right:0;top:${b.y ?? 40}px;display:flex;justify-content:center;gap:${b.gap ?? 18}px`);
    b._av = (b.items || []).map((src) => { const a = el("img", `width:${sz}px;height:${sz}px;border-radius:50%;object-fit:cover;box-sizing:border-box`); a.src = url(src); row.appendChild(a); return a; });
    front.appendChild(row); b._row = row;
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e); b._row.style.display = vis ? "flex" : "none"; if (!vis) return;
    let cur = -1; for (const c of b.current || []) if (t >= c.t) cur = c.i;
    b._av.forEach((a, i) => {
      const done = i <= cur;
      a.style.filter = done ? "none" : "blur(5px) saturate(.4)"; a.style.opacity = done ? 1 : 0.65;
      a.style.border = i === cur ? `5px solid ${b.ring || "#3B82F6"}` : "3px solid rgba(255,255,255,.8)";
      a.style.transform = `scale(${i === cur ? lerp(1.25, 1.08, enter(t, (b.current.find((c) => c.i === i) || {}).t ?? 0, 0.3)) : 1})`;
    });
    b._row.style.opacity = enter(t, b.t, 0.2);
  },
};

// list: ranked rows or pills that appear one per word. items: [{text, sub?, img?, t, n?}]
C.list = {
  async init(b) {
    const box = el("div", `position:absolute;left:${b.x ?? 90}px;right:${b.x ?? 90}px;top:${b.y ?? 140}px;display:flex;
      flex-direction:${b.style === "chips" ? "row" : "column"};flex-wrap:wrap;gap:${b.style === "chips" ? 16 : 22}px`);
    b._rows = (b.items || []).map((it, i) => {
      const r = b.style === "chips"
        ? el("div", `padding:16px 30px;border-radius:999px;background:#fff;font:${font("med", 44)};color:#111;box-shadow:0 10px 26px rgba(0,0,0,.25)`, it.text)
        : el("div", `display:flex;align-items:center;gap:26px;padding:22px 30px;border-radius:22px;background:#fff;box-shadow:0 14px 34px rgba(0,0,0,.28)`,
          `<div style="font:${font("black", 58)};color:#3B82F6;min-width:46px">${it.n ?? i + 1}</div>
           ${it.img ? `<img src="${url(it.img)}" style="width:76px;height:76px;border-radius:50%;object-fit:cover">` : ""}
           <div><div style="font:${font("sans", 46)};color:#111">${it.text || ""}</div>${it.sub ? `<div style="font:${font("med", 30)};color:#888;margin-top:4px">${it.sub}</div>` : ""}</div>`);
      box.appendChild(r); return { it, r };
    });
    (b.front === false ? back : front).appendChild(box); b._box = box;
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e); b._box.style.display = vis ? "flex" : "none"; if (!vis) return;
    for (const { it, r } of b._rows) {
      const k = enter(t, it.t, 0.25);
      r.style.opacity = t < it.t ? (it.ghost ? 0.35 : 0) : k;
      r.style.transform = `translateY(${lerp(30, 0, k)}px)`;
      if (it.ghost && t < it.t) r.style.filter = "blur(2px)"; else r.style.filter = "none";
    }
  },
};

// teaser: rapid flashes of what's coming (0.25 s each), blurred, with a number square
C.teaser = {
  async init(b) {
    const box = el("div", `position:absolute;left:0;top:0;width:${W}px;height:${b.h ?? 880}px;overflow:hidden;background:#000`);
    b._ims = (b.items || []).map((src) => { const i = el("img", "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(14px);transform:scale(1.1)"); i.src = url(src); box.appendChild(i); return i; });
    b._n = el("div", `position:absolute;left:36px;bottom:36px;width:84px;height:84px;background:#2F5BFF;color:#fff;font:${font("black", 58)};
      display:flex;align-items:center;justify-content:center;border-radius:8px`);
    box.appendChild(b._n); back.appendChild(box); b._box = box;
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e); b._box.style.display = vis ? "block" : "none"; if (!vis) return;
    const i = clamp(Math.floor((t - b.t) / (b.step ?? 0.28)), 0, b._ims.length - 1);
    b._ims.forEach((im, k) => (im.style.display = k === i ? "block" : "none"));
    b._n.textContent = i + 1;
  },
};

// html: a custom diagram (calendar, folder -> agents, before/after). Elements with data-t="12.4" pop in at that time,
// data-out="14" hides them. Written per reel in assets/*.html (inlined by render.mjs).
C.html = {
  async init(b) {
    const box = el("div", `position:absolute;left:${b.x ?? 0}px;top:${b.y ?? 0}px;width:${b.w ?? W}px;height:${b.h ?? 880}px;overflow:hidden;
      ${b.card ? `border-radius:24px;box-shadow:${SHADOW};` : ""}background:${b.bgc ?? "#fff"}`, b.html);
    (b.front ? front : back).appendChild(box); b._box = box; b._parts = [...box.querySelectorAll("[data-t]")];
    // data-move="t0 t1 y0 y1 [ease]": translateY over time (a feed scrolling, a list sliding). ease: lin | out | io (default)
    b._moves = [...box.querySelectorAll("[data-move]")];
    b._ons = [...box.querySelectorAll("[data-on]:not([data-t])")]; // highlight without a pop
    if (b.cursor) {
      b._cur = el("div", `position:absolute;left:0;top:0;width:46px;height:58px;z-index:9`, CURSOR);
      b._ring = el("div", `position:absolute;width:70px;height:70px;border-radius:50%;border:4px solid rgba(255,255,255,.9);box-shadow:0 0 0 2px rgba(0,0,0,.3);z-index:9`);
      box.append(b._ring, b._cur);
    }
    await Promise.all([...box.querySelectorAll("img")].map((i) => (i.src = url(i.getAttribute("src")), imgLoad(i.src))));
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e); b._box.style.display = vis ? "block" : "none"; if (!vis) return;
    b._box.style.opacity = b.in === 0 ? 1 : enter(t, b.t, b.in ?? 0.2); // in:0 = hard cut, visible on its first frame
    for (const m of b._moves) {
      const v = m.dataset.move.trim().split(/\s+/), t0 = +v[0], t1 = +v[1], u = seg(t, t0, t1);
      const y = lerp(+v[2], +v[3], v[4] === "lin" ? u : v[4] === "out" ? cubic(u) : inOut(u));
      m.style.transform = `translateY(${y}px)`;
    }
    for (const o of b._ons) o.classList.toggle("on", t >= +o.dataset.on);
    for (const p of b._parts) {
      const a = +p.dataset.t, out = p.dataset.out ? +p.dataset.out : 1e9, k = backOut(seg(t, a, a + 0.28), 1.8);
      p.style.opacity = t >= a && t < out ? 1 : 0;
      if (!("nopop" in p.dataset)) p.style.transform = (p.dataset.base || "") + ` scale(${t >= a ? k : 0.6})`; // data-nopop: typed text
      if (p.dataset.on && t >= +p.dataset.on) p.classList.add("on"); else p.classList.remove("on");
    }
    if (b._cur) {
      const c = cursorAt(t, b.cursor, b.cursorHome || { x: (b.w ?? W) * 0.92, y: (b.h ?? 880) * 0.95 });
      b._cur.style.display = c.vis ? "block" : "none"; b._ring.style.display = c.click > 0 ? "block" : "none";
      b._cur.style.transform = `translate(${c.pos.x}px,${c.pos.y}px) scale(${1 - 0.15 * c.click})`;
      b._ring.style.transform = `translate(${c.pos.x - 35}px,${c.pos.y - 35}px) scale(${lerp(1.4, 0.5, c.click)})`;
      b._ring.style.opacity = c.click;
    }
  },
};

// depth: Shaan's words in the room, behind the speaker (hook or one emotional line; <= 2 per reel)
C.depth = {
  async init(b) {
    const wrap = el("div", `position:absolute;left:0;right:0;top:${b.y ?? 300}px;text-align:center;line-height:.92`);
    b._words = [];
    (b.lines || []).forEach((line) => {
      const row = el("div", "");
      line.forEach((w) => {
        const px = w.size ?? (w.style === "serif" ? 210 : 150);
        const s = el("span", `display:inline-block;margin:0 .12em;font:${font(w.style || "black", px)};color:${w.color || "#fff"};
          letter-spacing:${w.style === "serif" ? -2 : -4}px;text-shadow:0 8px 40px rgba(0,0,0,.35)`, w.w);
        row.appendChild(s); b._words.push({ w, s });
      });
      wrap.appendChild(row);
    });
    (b.front ? front : back).appendChild(wrap); b._wrap = wrap;
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e); b._wrap.style.display = vis ? "block" : "none"; if (!vis) return;
    for (const { w, s } of b._words) {
      const a = w.t ?? b.t, k = expo(seg(t, a, a + 0.28));
      s.style.opacity = t < a ? 0 : k; s.style.filter = `blur(${lerp(14, 0, k)}px)`;
      s.style.transform = `translateY(${lerp(30, 0, k)}px) scale(${lerp(1.08, 1, k)})`;
    }
    b._wrap.style.opacity = 1 - seg(t, b.e - 0.12, b.e);
  },
};

// cta: Shaan's gold-chrome comment word
C.cta = {
  async init(b) {
    const box = el("div", `position:absolute;left:0;right:0;top:${b.y ?? 330}px;text-align:center;line-height:1`);
    const pre = el("div", `font:${font("sans", 58)};color:#fff;text-shadow:0 4px 20px rgba(0,0,0,.4)`, b.pre ?? "comment");
    const word = el("div", `font:${font("black", b.size ?? 190)};letter-spacing:-6px;margin-top:4px;
      background:linear-gradient(180deg,#fff6d8 0%,#f0c35c 38%,#9a6418 52%,#f6d27a 70%,#c08a2e 100%);-webkit-background-clip:text;color:transparent;
      filter:drop-shadow(0 6px 0 rgba(60,30,0,.55)) drop-shadow(0 18px 40px rgba(0,0,0,.45))`, b.word);
    const post = el("div", `font:${font("serif", 78)};color:#fff;margin-top:14px;text-shadow:0 4px 24px rgba(0,0,0,.5)`, b.post ?? "");
    box.append(pre, word, post); (b.behind ? back : front).appendChild(box);
    b._box = box; b._parts = [pre, word, post];
  },
  draw(b, t) {
    const vis = on(t, b.t, b.e ?? 1e9); b._box.style.display = vis ? "block" : "none"; if (!vis) return;
    const times = [b.preT ?? b.t, b.wordT ?? b.t + 0.25, b.postT ?? b.t + 0.6];   // preT: "comment" can land after the word (he says the word twice)
    b._parts.forEach((p, i) => {
      const k = expo(seg(t, times[i], times[i] + 0.3));
      p.style.opacity = k; p.style.transform = i === 1 ? `scale(${lerp(1.25, 1, k)})` : `translateY(${lerp(24, 0, k)}px)`;
    });
  },
};

// ---------------------------------------------------------------- running captions (off by default: Edits app adds them)
function captions(t) {
  const old = hud.querySelector(".cap"); if (old) old.remove();
  const c = P.captions;
  if (!c || c.off !== false) return;
  if (beats().some((b) => (b.type === "word" || b.type === "cta" || b.type === "depth") && on(t, b.t, b.e ?? 1e9))) return;
  const g = (c.groups || []).find((x) => on(t, x.t, x.e)); if (!g) return;
  const px = c.size ?? 46;
  const box = el("div", `top:${(c.y ?? 0.665) * H - px / 2}px;font:${font(c.font || "pixel", px)};
    text-shadow:0 0 2px rgba(0,0,0,.9),0 0 3px rgba(0,0,0,.8),0 2px 16px rgba(0,0,0,.6),0 0 34px rgba(0,0,0,.35)`);
  box.className = "cap"; box.textContent = g.words.map((w) => w.w).join(" "); hud.appendChild(box);
}

const beats = () => P.beats || [];
const BEHIND = new Set(["panel", "stack", "teaser", "html", "depth"]);
const needsPerson = (t) => beats().some((b) => on(t, b.t - 0.05, (b.e ?? 1e9) + 0.05) && (BEHIND.has(b.type) ? !b.front : b.behind));

window.__load = async (spec) => {
  S = spec; P = spec.plan;
  grade(P.grade || {});
  // legacy fields -> beats
  P.beats = [...(P.beats || []), ...(P.depth || []).map((d) => ({ type: "depth", ...d })), ...(P.cta ? [{ type: "cta", ...P.cta }] : [])];
  for (const b of P.beats) { if (!C[b.type]) throw new Error("unknown beat type " + b.type); await C[b.type].init(b); }
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => (i.src ? i.decode().catch(() => {}) : null)));
  return true;
};

const pad = (n) => String(n).padStart(5, "0");
const setImg = (img, src) => new Promise((ok) => { img.onload = () => ok(); img.onerror = () => ok(); img.src = src; });

window.__seek = async (i) => {
  const t = i / S.fps, n = clamp(i + 1, 1, S.frames);
  const usePerson = needsPerson(t);
  person.style.display = usePerson ? "block" : "none";
  await Promise.all([setImg(bg, `${S.work}/frames/${pad(n)}.jpg`), usePerson ? setImg(person, `${S.work}/person/${pad(n)}.webp`) : null]);
  const h = head(t), s = zoomAt(t);
  // center:true slides him toward the middle, using his head x averaged over ±1 s so the frame doesn't chase every lean.
  // Bare face: only as far as the punch-in leaves frame to spare (scaling around h.x leaves h.x*(s-1) px on the left,
  // (W-h.x)*(s-1) on the right). Full-screen beats: all the way (see below).
  const hx = P.center ? headAvg(t) : h.x;
  const cdx = P.center ? clamp(W / 2 - hx, -(W - h.x) * (s - 1), h.x * (s - 1)) : 0;
  for (const e of [bg, person]) { e.style.transformOrigin = `${h.x}px ${h.y + 160}px`; e.style.transform = `translate(${cdx}px,0) scale(${s})`; }
  // green screen: a beat with full:true fills the frame behind him; he shrinks to me {s, x, y} anchored bottom-centre.
  // cont:true = carries on from the previous full beat (no ease-in).
  const fb = beats().find((b) => b.full && on(t, b.t, b.e));
  person.style.filter = bg.style.filter.replace(/ drop-shadow.*$/, "");
  if (fb && fb.me && fb.me.hide) person.style.display = "none"; // full-screen asset, no face
  else if (fb) {
    const m = fb.me || {}, k = fb.cont ? 1 : expo(seg(t, fb.t, fb.t + 0.22));
    const ms = lerp(s, m.s ?? 0.62, k), my = lerp(0, m.y ?? 0, k);
    // at full size the take's side edges sit on the frame edges: only slide as far as the extra scale hides them
    const ms1 = m.s ?? 0.62, room = ms1 >= 1 ? (ms1 - 1) * W / 2 : Infinity;
    const mx = lerp(cdx, (m.x ?? 0) + (P.center ? clamp((W / 2 - hx) * ms1, -room, room) : 0), k);
    person.style.transformOrigin = `${W / 2}px ${H}px`;
    person.style.transform = `translate(${mx}px,${my}px) scale(${ms})`;
  }
  // half screen: an html beat with split {dy} sits in the top half (x/y/w/h); the take (and his cut-out) slide down dy px
  // so the bottom half is him on camera with his real background. Hard cut in and out.
  const sb = !fb && beats().find((b) => b.split && on(t, b.t, b.e));
  // no punch-in on a split (it pushes the chin off the bottom); scale sb.split.s (>=1) about the top-centre, then slide down dy
  if (sb) for (const e of [bg, person]) { e.style.transformOrigin = `${W / 2}px 0px`;
    e.style.transform = `translate(0px,${sb.split.dy ?? 820}px) scale(${sb.split.s ?? 1})`; }
  for (const b of beats()) C[b.type].draw(b, t);
  captions(t);
  drawGrain(i, (P.grade || {}).grain ?? 0);
  const waits = [bg.decode().catch(() => {})];
  if (usePerson) waits.push(person.decode().catch(() => {}));
  for (const b of beats()) if (b.frames && b._img && b._box.style.display !== "none") waits.push(b._img.decode().catch(() => {}));
  await Promise.all(waits);
};
