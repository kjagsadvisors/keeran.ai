// Launch-video engine: a deterministic motion-graphics player.
//
// render.mjs loads player.html, calls __load(data) once, then __seek(t) for every frame and screenshots the page.
// Nothing animates on its own: every style is a pure function of t, so any frame can be rendered in any order.
//
// data = { plan, timeline|null, base }   base = file:// URL of the project folder (assets resolve against it)
(() => {
  const FORMATS = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080], "4:5": [1080, 1350] };
  const SIZES = { xs: 44, s: 60, m: 80, l: 100, xl: 150, xxl: 240 };
  const WPS = 2.7;               // speaking rate used to estimate a timeline before there is a voiceover
  let REVEAL = 0.34;             // word reveal length (s); theme.motion.reveal overrides
  const LEAD = 0.06;             // words start revealing this much before they are spoken
  let W, H, S, P, BASE, stage, theme, brand, scenes = [], videos = [], stageBg = null;

  // ---------- helpers ----------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const prog = (t, t0, d) => (d <= 0 ? (t >= t0 ? 1 : 0) : clamp((t - t0) / d));
  const lerp = (a, b, k) => a + (b - a) * k;
  const E = {
    lin: (k) => k,
    out3: (k) => 1 - (1 - k) ** 3,
    out5: (k) => 1 - (1 - k) ** 5,
    in3: (k) => k ** 3,
    inout3: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
    back: (k) => { const c = 1.5; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; },
  };
  const el = (tag, cls, parent, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  };
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9%$]/g, "");
  const url = (src) => (/^(https?:|file:|data:)/.test(src) ? src : BASE + src);
  const isVideo = (src) => /\.(mp4|mov|webm|m4v)$/i.test(src || "");
  const hexA = (hex, a) => {
    const n = parseInt(hex.replace("#", ""), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const shade = (hex, f) => {   // f > 0 lightens towards white, f < 0 darkens
    const n = parseInt(hex.replace("#", ""), 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)));
    return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  };
  const tf = (o) => {
    let s = `translate(${(o.x || 0).toFixed(2)}px,${(o.y || 0).toFixed(2)}px)`;
    if (o.persp) s += ` perspective(${o.persp}px)`;
    if (o.rx) s += ` rotateX(${o.rx.toFixed(3)}deg)`;
    if (o.ry) s += ` rotateY(${o.ry.toFixed(3)}deg)`;
    if (o.rz) s += ` rotate(${o.rz.toFixed(3)}deg)`;
    if (o.s != null && o.s !== 1) s += ` scale(${o.s.toFixed(4)})`;
    if (o.sx != null) s += ` scaleX(${o.sx.toFixed(4)})`;
    return s;
  };
  let blurK = 1;   // "look": "clean" sets 0: no reveal/exit/lens blur anywhere, everything stays crisp
  let RISE = 1;    // theme.motion.rise false: words fade in place (no lift, no scale)
  let revealEase = (k) => E.out3(k);   // theme.motion.ease [x1, y1, x2, y2] (a CSS cubic-bezier) replaces it
  const bezier = (x1, y1, x2, y2) => (k) => {   // CSS cubic-bezier timing: solve x(u) = k, return y(u)
    if (k <= 0 || k >= 1) return clamp(k);
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    let u = k;
    for (let i = 0; i < 8; i++) { const x = ((ax * u + bx) * u + cx) * u - k, d = (3 * ax * u + 2 * bx) * u + cx; if (Math.abs(x) < 1e-6 || !d) break; u -= x / d; }
    return ((ay * u + by) * u + cy) * u;
  };
  const setFx = (e, op, blur) => {
    blur *= blurK;
    e.style.opacity = op.toFixed(3);
    e.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
  };
  // keyframes [{at, ...props}] -> props at time t (inout3 between keys)
  function keyAt(keys, t, props) {
    const out = {};
    for (const p of props) {
      const ks = keys.filter((k) => k[p] != null);
      if (!ks.length) continue;
      if (t <= ks[0].at) { out[p] = ks[0][p]; continue; }
      if (t >= ks[ks.length - 1].at) { out[p] = ks[ks.length - 1][p]; continue; }
      for (let i = 0; i < ks.length - 1; i++) {
        if (t >= ks[i].at && t <= ks[i + 1].at) {
          const k = E[ks[i + 1].ease || "inout3"](prog(t, ks[i].at, ks[i + 1].at - ks[i].at));
          out[p] = lerp(ks[i][p], ks[i + 1][p], k);
        }
      }
    }
    return out;
  }

  // ---------- markup ----------
  // [pill words]  *accent*  _serif italic_  {11..22} counter pill  @brand inline logo  | line break
  function parse(str) {
    const lines = [];
    for (const raw of String(str || "").split("|")) {
      const s = raw.trim(), groups = [];
      const plain = (txt, cls) => {
        const parts = txt.split(/(\s+)/);
        let glue = !/^\s/.test(txt) && groups.length && !groups[groups.length - 1].spaced;
        for (const p of parts) {
          if (!p) continue;
          if (/^\s+$/.test(p)) { if (groups.length) groups[groups.length - 1].spaced = true; glue = false; continue; }
          if (glue) { groups[groups.length - 1].after = (groups[groups.length - 1].after || "") + p; glue = false; continue; }
          groups.push({ kind: "word", words: [{ text: p, cls }] });
        }
      };
      let i = 0;
      while (i < s.length) {
        const c = s[i], prevSpace = i === 0 || /\s/.test(s[i - 1]);
        const close = (ch) => s.indexOf(ch, i + 1);
        if (c === "[" && close("]") > 0) {
          const j = close("]");
          groups.push({ kind: "pill", words: s.slice(i + 1, j).split(/\s+/).filter(Boolean).map((text) => ({ text, cls: "inpill" })) });
          i = j + 1; if (i < s.length && /\s/.test(s[i])) groups[groups.length - 1].spaced = true;
        } else if ((c === "*" || c === "_") && prevSpace && close(c) > 0) {
          const j = close(c);
          plain(s.slice(i + 1, j), c === "*" ? "accent" : "serif");
          i = j + 1; if (i < s.length && /\s/.test(s[i])) groups[groups.length - 1].spaced = true;
        } else if (c === "{" && close("}") > 0) {
          const j = close("}"), inner = s.slice(i + 1, j);
          const [a, b] = inner.includes("..") ? inner.split("..") : [null, inner];
          const m = b.match(/^([^\d-]*)(-?[\d,.]+)(.*)$/) || ["", "", "0", ""];
          const to = parseFloat(m[2].replace(/,/g, "")), from = a != null ? parseFloat(a.replace(/[^\d.-]/g, "")) : Math.round(to * 0.5);
          groups.push({ kind: "count", words: [{ text: b, cls: "inpill count" }], from, to, pre: m[1], suf: m[3],
            commas: m[2].includes(","), dec: (m[2].split(".")[1] || "").length });
          i = j + 1; if (i < s.length && /\s/.test(s[i])) groups[groups.length - 1].spaced = true;
        } else if (s.startsWith("@brand", i)) {
          groups.push({ kind: "brand", words: brand.name.split(/\s+/).map((text) => ({ text, cls: "" })) });
          i += 6; if (i < s.length && /\s/.test(s[i])) groups[groups.length - 1].spaced = true;
        } else {
          let j = i + 1;
          while (j < s.length && !(s[j] === "[" || s[j] === "{" || s.startsWith("@brand", j) ||
            ((s[j] === "*" || s[j] === "_") && /\s/.test(s[j - 1])))) j++;
          plain(s.slice(i, j));
          i = j;
        }
      }
      lines.push(groups);
    }
    return lines;
  }
  const spoken = (str) => parse(str).flat().flatMap((g) => g.words.map((w) => w.text));

  // display tokens -> {s, e} spoken times (scene-local). Exact sequential matches first, gaps interpolated.
  function mapTimes(tokens, words, t0, t1) {
    const N = tokens.length, M = words.length, out = new Array(N).fill(null);
    let j = 0;
    for (let k = 0; k < N; k++) {
      const a = norm(tokens[k]);
      for (let q = j; q < Math.min(M, j + 4); q++) {
        const b = norm(words[q].w);
        if (a && b && (a === b || (a.length > 3 && b.startsWith(a)) || (b.length > 3 && a.startsWith(b)))) { out[k] = words[q]; j = q + 1; break; }
      }
    }
    for (let k = 0; k < N; k++) {
      if (out[k]) continue;
      let p = k - 1; while (p >= 0 && !out[p]) p--;
      let n = k + 1; while (n < N && !out[n]) n++;
      const ps = p >= 0 ? out[p].e : (M ? words[0].s : t0), pi = p;
      const ns = n < N ? out[n].s : (M ? words[M - 1].e : t1), ni = n;
      const f = (k - pi) / (ni - pi);
      const s = lerp(ps, ns, f - 0.5 / (ni - pi)), e = lerp(ps, ns, f + 0.5 / (ni - pi));
      out[k] = { s: Math.max(t0, s), e: Math.max(s + 0.05, e), guess: true };
    }
    return out;
  }

  // ---------- text block ----------
  // A block of kinetic lines laid out absolutely so a centred line can re-centre as each word grows in.
  function TextBlock(parent, str, o) {
    const fs0 = (SIZES[o.size] || o.size || SIZES.l) * S;
    const lines = parse(str);
    const root = el("div", "abs", parent);
    root.style.color = o.color;
    root.style.setProperty("--track", o.track ?? theme.track ?? "-0.045em");
    const weight = o.weight || theme.weight || 500;
    const toks = [], pills = [], groupsAll = [], carets = [];
    const meas = el("span", "abs tok", root);
    meas.style.visibility = "hidden";
    const measure = (text, cls, fs, w) => {
      meas.className = "abs tok " + (cls || "");
      meas.style.fontSize = fs + "px"; meas.style.fontWeight = w;
      meas.textContent = text; return meas.getBoundingClientRect().width;
    };
    // fit: shrink the font until the longest line fits the region
    const lineWidth = (groups, fs) => {
      let w = 0;
      groups.forEach((g, gi) => {
        const inner = g.kind === "pill" || g.kind === "count";
        const f = inner ? fs * 0.9 : fs;
        g.words.forEach((wd, wi) => { w += measure(wd.text, wd.cls, f, inner ? 600 : weight); if (wi < g.words.length - 1) w += measure(" ", "", f, weight); });
        if (inner) w += fs * 0.4;
        if (g.kind === "brand") w += fs * 1.0;
        if (g.after) w += measure(g.after, "", fs, weight);
        if (gi < groups.length - 1) w += measure(" ", "", fs, weight) * (inner ? 1.4 : 1);
      });
      return w;
    };
    let fs = fs0;
    if (o.wrap !== false) {   // too long for one line: break into balanced lines
      for (let li = lines.length - 1; li >= 0; li--) {
        const T = lineWidth(lines[li], fs0);
        if (T <= o.region.w * 1.25 || lines[li].length < 2) continue;
        const k = Math.ceil(T / (o.region.w * 0.92)), target = T / k;
        const parts = [[]]; let acc = 0;
        for (const g of lines[li]) {
          const gw = lineWidth([g], fs0) + measure(" ", "", fs0, weight);
          if (acc > 0 && acc + gw / 2 > target && parts.length < k) { parts.push([]); acc = 0; }
          parts[parts.length - 1].push(g); acc += gw;
        }
        lines.splice(li, 1, ...parts);
      }
    }
    const widest = Math.max(...lines.map((g) => lineWidth(g, fs0)));
    if (widest > o.region.w) fs = Math.max(fs0 * 0.45, fs0 * (o.region.w / widest));
    const lh = fs * (o.lineHeight || theme.lineHeight || 1.2), sp = measure(" ", "", fs, weight);

    lines.forEach((groups, li) => {
      groups.forEach((g, gi) => {
        const inner = g.kind === "pill" || g.kind === "count";
        const f = inner ? fs * 0.9 : fs;
        const gr = { kind: g.kind, toks: [], g, li, padL: 0, padR: 0, gapAfter: 0 };
        if (inner) {
          gr.padL = gr.padR = fs * 0.2;
          gr.bg = el("div", "abs pill", root);
          gr.bg.style.height = fs * (theme.pillHeight || 1.08) + "px";
          if (theme.pillRadius) gr.bg.style.fontSize = fs + "px";   // a brand's em radius is relative to the line
          pills.push(gr);
        }
        if (g.kind === "brand") {
          gr.padL = fs * 1.0;
          if (brand.mark) {   // the brand's own mark inline, like the logo scene
            gr.orb = el("img", "abs", root); gr.orb.src = url(brand.mark); gr.orb.style.objectFit = "contain";
          } else {
            gr.orb = el("div", "abs orb", root);
            gr.orb.style.boxShadow = `0 0 ${fs * 0.5}px ${hexA(theme.accent, 0.55)}`;
          }
          gr.orb.style.width = gr.orb.style.height = fs * 0.78 + "px";
        }
        g.words.forEach((wd, wi) => {
          const e = el("span", "abs tok " + (wd.cls || ""), root);
          e.style.fontSize = f + "px"; e.style.fontWeight = inner ? 600 : weight;
          e.style.lineHeight = lh + "px";
          e.textContent = wd.text;
          const tk = { e, text: wd.text, w: measure(wd.text, wd.cls, f, inner ? 600 : weight), li, gr, i: toks.length,
            gap: wi < g.words.length - 1 ? measure(" ", "", f, weight) : 0 };
          if (o.mode === "type") {
            e.textContent = "";
            tk.chars = [...wd.text].map((ch) => { const c = el("span", "", e); c.textContent = ch; return c; });
            tk.prefix = [0]; let acc = "";
            for (const ch of wd.text) { acc += ch; tk.prefix.push(measure(acc, wd.cls, f, inner ? 600 : weight)); }
          }
          if (o.mode === "letters") {
            e.textContent = "";
            tk.chars = [...wd.text].map((ch) => { const c = el("span", "", e); c.style.display = "inline-block"; c.textContent = ch; return c; });
          }
          if (g.kind === "count") tk.count = g;
          gr.toks.push(tk); toks.push(tk);
        });
        if (g.after) {
          gr.afterEl = el("span", "abs tok", root);
          gr.afterEl.style.fontSize = fs + "px"; gr.afterEl.style.lineHeight = lh + "px"; gr.afterEl.style.fontWeight = weight;
          gr.afterEl.textContent = g.after; gr.afterW = measure(g.after, "", fs, weight);
        }
        gr.gapAfter = gi < groups.length - 1 ? sp * (inner ? 1.35 : 1) : 0;
        groupsAll.push(gr);
      });
    });
    const fullW = Math.max(...lines.map((g) => lineWidth(g, fs)));
    meas.remove();
    if (o.mode === "type") {
      const c = el("div", "abs caret", root);
      c.style.width = Math.max(2, fs * 0.055) + "px"; c.style.height = fs * 1.0 + "px";
      carets.push(c);
    }
    const nLines = lines.length, blockH = nLines * lh;
    const top0 = o.vpos === "top" ? o.region.y : o.vpos === "bottom" ? o.region.y + o.region.h - blockH : o.region.y + (o.region.h - blockH) / 2;
    const rnd = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

    function update(lt, times, exitK = 0) {
      // per-token reveal 0..1
      const rev = toks.map((tk) => {
        if (o.mode === "letters" || o.static) return 1;
        const tm = times[tk.i] || { s: 0, e: 0.3 };
        if (o.mode === "type") return prog(lt, tm.s, Math.max(0.08, tm.e - tm.s));
        return revealEase(prog(lt, tm.s - LEAD, REVEAL));
      });
      const grow = o.grow !== false && o.mode !== "letters";
      let caretX = null, caretY = 0, typing = false;
      for (let li = 0; li < nLines; li++) {
        const grs = groupsAll.filter((g) => g.li === li);
        // pass 1: widths at this instant
        const xs = []; let x = 0;
        for (const gr of grs) {
          const first = rev[gr.toks[0].i], last = rev[gr.toks[gr.toks.length - 1].i];
          const a = grow ? first : 1;
          gr.x0 = x; x += gr.padL * (grow ? E.out3(Math.min(1, first * 1.6)) : 1);
          for (const tk of gr.toks) {
            const r = rev[tk.i];
            const w = o.mode === "type" ? tk.prefix[Math.round(r * tk.chars.length)] : tk.w;
            xs[tk.i] = x; x += (grow ? (o.mode === "type" ? w + (r >= 1 ? tk.gap : 0) : (tk.w + tk.gap) * r) : tk.w + tk.gap);
            tk.cw = w;
          }
          if (gr.afterEl) { gr.afterX = x; x += gr.afterW * (grow ? last : 1); }
          x += gr.padR * (grow ? E.out3(Math.min(1, first * 1.6)) : 1);
          gr.x1 = x;
          x += gr.gapAfter * (grow ? (o.mode === "type" ? (last >= 1 ? 1 : 0) : last) : 1);
          gr.a = a;
        }
        const lineW = x - (grs.length ? grs[grs.length - 1].gapAfter * (grow ? rev[grs[grs.length - 1].toks.slice(-1)[0].i] : 1) : 0);
        const left = o.align === "left" ? o.region.x : o.align === "right" ? o.region.x + o.region.w - lineW : o.region.x + (o.region.w - lineW) / 2;
        const y = top0 + li * lh;
        // pass 2: place
        for (const gr of grs) {
          if (gr.bg) {
            const k = E.back(Math.min(1, rev[gr.toks[0].i] * 1.4));
            gr.bg.style.width = Math.max(0, gr.x1 - gr.x0) + "px";
            gr.bg.style.transform = tf({ x: left + gr.x0, y: y + (lh - fs * (theme.pillHeight || 1.08)) / 2, s: lerp(0.6, 1, k) });
            gr.bg.style.opacity = clamp(rev[gr.toks[0].i] * 2).toFixed(3);
          }
          if (gr.orb) {
            const k = E.back(rev[gr.toks[0].i]);
            gr.orb.style.transform = tf({ x: left + gr.x0 + fs * 0.05, y: y + (lh - fs * 0.78) / 2, s: k });
          }
          for (const tk of gr.toks) {
            const r = rev[tk.i];
            const inner = gr.kind === "pill" || gr.kind === "count";
            const yy = y + (inner ? fs * 0.02 : 0);
            if (o.mode === "type") {
              const n = Math.round(r * tk.chars.length);
              tk.chars.forEach((c, ci) => {
                c.style.display = ci < n ? "inline" : "none";
                const age = lt - ((times[tk.i] || { s: 0 }).s + (ci / tk.chars.length) * ((times[tk.i] || { e: 0.3 }).e - (times[tk.i] || { s: 0 }).s));
                c.style.color = !inner && age < 0.28 ? theme.accent : "";
              });
              tk.e.style.transform = tf({ x: left + xs[tk.i], y: yy });
              if (r > 0 && r < 1) typing = true;
              if (r > 0) { caretX = left + xs[tk.i] + tk.cw + fs * 0.06; caretY = y; }
            } else if (o.mode === "letters") {
              tk.e.style.transform = tf({ x: left + xs[tk.i], y: yy });
              const t0 = (times[0] || { s: 0 }).s;
              tk.chars.forEach((c, ci) => {
                const k = E.out3(prog(lt, t0 - 0.1 + rnd(tk.i * 31 + ci) * 0.55, 0.45));
                c.style.transform = `translateY(${((1 - k) * fs * 0.18).toFixed(2)}px)`;
                setFx(c, k, (1 - k) * 16 * S);
              });
            } else {
              const k = r;
              tk.e.style.transform = tf({ x: left + xs[tk.i], y: yy + (1 - k) * fs * 0.22 * RISE, s: lerp(1 - 0.04 * RISE, 1, k) });
              setFx(tk.e, RISE ? clamp(k * 1.25) : k, (1 - k) * 14 * S);
            }
            if (tk.count) {
              const g = tk.count, tm = times[tk.i] || { s: 0 };
              const k = E.out5(prog(lt, tm.s - LEAD, 0.9));
              let v = lerp(g.from, g.to, k);
              v = g.dec ? v.toFixed(g.dec) : Math.round(v).toString();
              if (g.commas) v = Number(v).toLocaleString("en-US", { minimumFractionDigits: g.dec, maximumFractionDigits: g.dec });
              tk.e.textContent = g.pre + v + g.suf;
              tk.e.style.width = tk.w + "px";
            }
          }
          if (gr.afterEl) {
            const r = rev[gr.toks[gr.toks.length - 1].i];
            gr.afterEl.style.transform = tf({ x: left + gr.afterX, y });
            setFx(gr.afterEl, o.mode === "type" ? (r >= 1 ? 1 : 0) : clamp(r * 1.25), o.mode === "type" ? 0 : (1 - r) * 14 * S);
          }
        }
      }
      for (const c of carets) {
        const on = typing || Math.floor(lt * 2.2) % 2 === 0;
        c.style.opacity = caretX == null || exitK > 0 ? 0 : on ? 1 : 0;
        if (caretX != null) c.style.transform = tf({ x: caretX, y: caretY + (lh - fs) / 2 });
      }
      setFx(root, 1 - exitK, exitK * 14 * S);
    }
    return { root, toks, update, fs, lh, height: blockH, top: top0, width: fullW, count: toks.length, pills,
      // pills and counters pop, typed characters tick
      cues(times) {
        const c = [];
        for (const gr of pills) c.push({ t: (times[gr.toks[0].i] || { s: 0 }).s - 0.02, name: "pop", gain: 0.5 });
        if (o.mode === "type") toks.forEach((tk) => {
          const tm = times[tk.i] || { s: 0, e: 0.3 };
          tk.text.split("").forEach((_, ci) => c.push({ t: tm.s + (ci / tk.text.length) * (tm.e - tm.s), name: "key" + (1 + ((tk.i + ci) % 3)), gain: 0.22 }));
        });
        return c;
      } };
  }

  // ---------- backgrounds ----------
  function paintBg(bg, kind) {
    const a = theme.accent;
    const k = kind || "dark";
    bg.style.background = k.startsWith("light") || k === "dots" ? theme.light : theme.dark;
    if (k === "dots") bg.style.backgroundImage = `radial-gradient(circle, ${theme.dotColor} ${1.4 * S}px, transparent ${1.8 * S}px)`, bg.style.backgroundSize = `${30 * S}px ${30 * S}px`;
    const glow = el("div", "layer", bg);
    if (k === "glow") glow.style.background = `radial-gradient(ellipse 65% 55% at 50% 50%, ${hexA(a, 0.42)}, transparent 70%)`;
    else if (k === "glowbottom") glow.style.background = `radial-gradient(ellipse 80% 55% at 50% 115%, ${hexA(a, 0.6)}, transparent 70%)`;
    else if (k === "lightglow") glow.style.background = `linear-gradient(to top, ${hexA(a, 0.42)} 0%, ${hexA(a, 0.12)} 28%, transparent 55%)`;
    else if (k === "beam") glow.style.background = `radial-gradient(ellipse 16% 80% at 50% 108%, ${hexA(shade(a, 0.35), 0.85)}, transparent 70%), radial-gradient(ellipse 55% 55% at 50% 112%, ${hexA(a, 0.45)}, transparent 72%)`;
    else if (k === "night") glow.style.background = `radial-gradient(ellipse 60% 55% at 50% 58%, ${hexA(a, 0.2)}, transparent 72%)`;
    else if (k === "wash") { bg.style.background = `linear-gradient(to bottom, ${shade(a, 0.55)} 0%, ${shade(a, 0.82)} 55%, #ffffff 100%)`; glow.style.display = "none"; }
    else if (k === "accent") { bg.style.background = a; glow.style.display = "none"; }   // solid brand colour
    else if (k.startsWith("#")) { bg.style.background = k; glow.style.display = "none"; }   // any solid colour
    else if (k === "surface") { bg.style.background = theme.surface || theme.paper; glow.style.display = "none"; }   // a style's panel grey (style-study)
    else glow.style.display = "none";
    return glow;
  }
  const isLight = (k) => (k || "dark").startsWith("light") || k === "dots" || k === "wash" || (k === "surface" && luma(theme.surface || theme.paper) > 0.5) || (String(k).startsWith("#") && luma(k) > 0.5);
  const luma = (hex) => { const n = parseInt(String(hex).replace("#", ""), 16); return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };

  // ---------- scene builders ----------
  // each returns { update(lt, dur), cues(dur), tokens? } ; ctx = { root (layer), sc (plan scene), words (local) }
  const B = {};

  B.text = (ctx) => {
    const sc = ctx.sc, light = isLight(sc.bg);
    const color = sc.color || (light ? theme.ink : theme.paper);
    const portrait = H > W;
    const region = sc.pos === "top" ? { x: W * 0.07, y: H * 0.1, w: W * 0.86, h: H * 0.2 }
      : sc.pos === "bottom" ? { x: W * 0.07, y: H * 0.7, w: W * 0.86, h: H * 0.2 }
      : sc.pos === "left" ? { x: W * 0.08, y: 0, w: W * (portrait ? 0.84 : 0.5), h: H }
      : { x: W * 0.07, y: 0, w: W * 0.86, h: H };
    const tb = TextBlock(ctx.root, sc.text ?? sc.vo, { size: sc.size || "l", color, mode: sc.mode, align: sc.align || (sc.pos === "left" ? "left" : "center"),
      vpos: sc.pos === "top" ? "top" : sc.pos === "bottom" ? "bottom" : "center", region, weight: sc.weight, grow: sc.grow });
    let sub = null;
    if (sc.sub) sub = TextBlock(ctx.root, sc.sub, { size: sc.subSize || "xs", color: light ? "#7a7b80" : "#8d8e94", align: "center", static: true,
      region: { x: region.x, y: tb.top + tb.height + 26 * S, w: region.w, h: 80 * S }, vpos: "top", weight: 500, track: "-0.02em" });
    const times = ctx.times(tb.toks.map((t) => t.text));
    return {
      update(lt, dur, exitK) {
        tb.update(lt, times, exitK);
        if (sub) { const last = times[times.length - 1] || { e: 0 }; const k = E.out3(prog(lt, last.e, 0.4)); sub.update(lt, [], exitK); setFx(sub.root, k * (1 - exitK), (1 - k) * 8 * S); }
      },
      cues: () => tb.cues(times),
    };
  };

  B.hero = (ctx) => {
    const sc = ctx.sc, word = sc.text ?? sc.vo;
    const g = el("div", "layer", ctx.root);
    const glow = el("div", "abs", g), main = el("div", "abs", g);
    const fs = (SIZES[sc.size] || 300) * S * (H > W ? 0.8 : 1);
    for (const d of [glow, main]) {
      d.style.fontSize = fs + "px"; d.style.fontWeight = 600; d.style.letterSpacing = "-0.055em"; d.style.whiteSpace = "pre";
      d.style.lineHeight = "1";
    }
    const letters = [...word.replace(/[.!?]$/, "")];
    const mk = (parent, glowy) => letters.map((ch) => {
      const s = el("span", "", parent); s.textContent = ch; s.style.display = "inline-block";
      if (glowy) s.style.color = theme.accent;
      else {
        s.style.backgroundImage = `linear-gradient(180deg, ${shade(theme.accent, 0.55)} 0%, ${theme.accent} 45%, ${shade(theme.accent, -0.45)} 100%)`;
        s.style.webkitBackgroundClip = "text"; s.style.backgroundClip = "text"; s.style.color = "transparent";
      }
      return s;
    });
    const L = mk(main), G = mk(glow, true);
    glow.style.filter = `blur(${46 * S}px)`; glow.style.opacity = 0.75;
    let bw = 0, bh = 0;
    const times = ctx.times([word]);
    return {
      update(lt, dur, exitK) {
        if (!bw) { bw = main.offsetWidth; bh = main.offsetHeight; }
        const t0 = times[0].s - 0.12;
        const s = lerp(1.0, 1.05, prog(lt, t0, dur));
        for (const d of [main, glow]) d.style.transform = tf({ x: (W - bw) / 2, y: (H - bh) / 2 - fs * 0.04, s });
        L.forEach((c, i) => {
          const k = E.out3(prog(lt, t0 + i * 0.055, 0.5));
          c.style.transform = `translateY(${((1 - k) * fs * 0.16).toFixed(1)}px)`;
          setFx(c, k, (1 - k) * 24 * S);
          G[i].style.transform = c.style.transform; G[i].style.opacity = k;
        });
        setFx(g, 1 - exitK, exitK * 20 * S);
        ctx.glow.style.opacity = E.out3(prog(lt, t0, 0.8)).toFixed(3);
      },
      cues: () => [{ t: times[0].s - 1.0, name: "riser", gain: 0.55 }, { t: times[0].s - 0.08, name: "boom", gain: 0.8 }],
    };
  };

  B.logo = (ctx) => {
    const sc = ctx.sc, portrait = H > W;
    let fs = (SIZES[sc.size] || 150) * S * (portrait ? 0.75 : 1);
    const g = el("div", "layer", ctx.root);
    const rings = [0, 1, 2].map(() => { const r = el("div", "abs ring", g); return r; });
    const orbD = 260 * S;
    let mark;
    if (brand.mark) { mark = el("img", "abs", g); mark.src = url(brand.mark); mark.style.objectFit = "contain"; }
    else { mark = el("div", "abs orb", g); mark.style.boxShadow = `0 0 ${80 * S}px ${hexA(theme.accent, 0.6)}`; }
    mark.style.width = mark.style.height = orbD + "px";
    for (const r of rings) {
      r.style.width = r.style.height = orbD + "px";
      r.style.background = `radial-gradient(circle, transparent 46%, ${hexA(theme.accent, 0.3)} 60%, ${hexA(theme.accent, 0.1)} 66%, transparent 70%)`;
    }
    const lightBg = isLight(sc.bg);
    const name = el("div", "abs", g);
    name.style.fontSize = fs + "px"; name.style.fontWeight = 600; name.style.letterSpacing = "-0.05em"; name.style.color = lightBg ? theme.ink : theme.paper;
    name.style.whiteSpace = "pre"; name.style.lineHeight = "1";
    const letters = [...brand.name].map((ch) => { const s = el("span", "", name); s.textContent = ch; s.style.display = "inline-block"; return s; });
    {   // shrink the lockup (mark + name) to fit
      const maxW = W * (portrait || !sc.tagline ? 0.84 : 0.5), lw = fs * 1.12 + name.offsetWidth;
      if (lw > maxW) { fs *= maxW / lw; name.style.fontSize = fs + "px"; }
    }
    const nWords = brand.name.split(/\s+/).length;
    let tag = null, bar = null, trail = null;
    const tagStr = sc.tagline || "";
    const spokenAll = spoken(sc.vo || brand.name);
    if (tagStr) {
      tag = TextBlock(g, tagStr, { size: sc.tagSize || 46, color: lightBg ? "#6B6F76" : theme.paper, align: "left", vpos: "top", weight: 500, track: "-0.025em",
        region: { x: 0, y: 0, w: W * 0.36, h: 200 * S } });
      bar = el("div", "abs", g); trail = el("div", "abs", g);
      bar.style.background = theme.accent; bar.style.boxShadow = `0 0 ${24 * S}px ${theme.accent}, 0 0 ${60 * S}px ${hexA(theme.accent, 0.7)}`;
    }
    const times = ctx.times(spokenAll);
    const tb = times[0].s;                               // brand is spoken here
    const tagTimes = tag ? ctx.times(tag.toks.map((t) => t.text), nWords) : [];
    let nameW = 0;
    return {
      update(lt, dur, exitK) {
        if (!nameW) nameW = name.offsetWidth;
        const appear = E.back(prog(lt, tb - 0.3, 0.5));
        const lock = E.inout3(prog(lt, tb + 0.35, 0.6));
        const small = fs * 0.82;
        const gap = fs * 0.3;
        const lockW = small + gap + nameW;
        const tagW = tag ? tag.width : 0;
        const tagK = tag ? E.inout3(prog(lt, (tagTimes[0] || { s: dur }).s - 0.35, 0.55)) : 0;
        const stack = portrait && tag;
        const total = lockW + (tag && !stack ? (gap * 1.6 + tagW) * tagK : 0);
        const lx = (W - total) / 2, cy = H / 2 - (stack ? fs * 0.45 * tagK : 0);
        // mark: centre -> left of the lockup
        const d = lerp(orbD, small, lock);
        const mx = lerp(W / 2, lx + small / 2, lock), my = cy;
        mark.style.width = mark.style.height = d + "px";
        mark.style.transform = tf({ x: mx - d / 2, y: my - d / 2, s: appear });
        mark.style.opacity = clamp(appear * 2).toFixed(3);
        rings.forEach((r, i) => {
          const k = prog(lt, tb - 0.25 + i * 0.16, 1.5);
          r.style.transform = tf({ x: W / 2 - orbD / 2, y: cy - orbD / 2, s: lerp(0.6, 4.2, E.out3(k)) });
          r.style.opacity = (k > 0 && k < 1 ? (1 - k) * (1 - lock * 0.6) : 0).toFixed(3);
        });
        // name letters reveal as the mark slides left
        const nx = lx + small + gap;
        name.style.transform = tf({ x: nx, y: cy - fs * 0.52 });
        letters.forEach((c, i) => {
          const k = E.out3(prog(lt, tb + 0.5 + i * 0.035, 0.4));
          c.style.transform = `translateX(${((1 - k) * -fs * 0.25).toFixed(1)}px)`;
          setFx(c, k, (1 - k) * 12 * S);
        });
        if (tag) {
          const bx = lx + lockW + gap * 0.8;
          const bh = fs * 0.95;
          const sweep = E.inout3(prog(lt, (tagTimes[0] || { s: dur }).s - 0.15, 0.7));
          bar.style.width = Math.max(3, 6 * S) + "px"; bar.style.height = bh + "px";
          bar.style.transform = tf({ x: bx, y: cy - bh / 2 });
          bar.style.opacity = stack ? 0 : tagK.toFixed(3);
          trail.style.height = bh + "px";
          trail.style.width = (tagW * 0.9 * sweep) + "px";
          trail.style.background = `linear-gradient(90deg, ${hexA(theme.accent, 0.55)}, ${hexA(theme.accent, 0.12)} 55%, transparent)`;
          trail.style.filter = `blur(${10 * S}px)`;
          trail.style.transform = tf({ x: bx, y: cy - bh / 2 });
          trail.style.opacity = stack ? 0 : (tagK * lerp(1, 0.55, prog(lt, (tagTimes[0] || { s: dur }).s + 0.6, 1))).toFixed(3);
          tag.root.style.left = "0px";
          const tagRegion = stack ? { x: (W - tagW) / 2, y: cy + fs * 0.75 } : { x: bx + gap * 0.9, y: cy - tag.height / 2 };
          tag.root.style.transform = tf({ x: tagRegion.x, y: tagRegion.y - tag.top });
          tag.update(lt, tagTimes.length ? tagTimes : tag.toks.map(() => ({ s: dur, e: dur })), 0);
          tag.root.style.opacity = (tagK * (1 - exitK)).toFixed(3);
        }
        setFx(g, 1 - exitK, exitK * 14 * S);
      },
      cues: () => [{ t: tb - 0.32, name: "boom", gain: 0.6 }, { t: tb + 0.33, name: "swish", gain: 0.45 },
        ...(tag && tagTimes[0] ? [{ t: tagTimes[0].s - 0.2, name: "swish", gain: 0.5 }] : [])],
    };
  };

  // screenshot or screen recording in a window, with camera, cursor, focus, typing and toasts
  B.ui = (ctx) => {
    const sc = ctx.sc, light = isLight(sc.bg), portrait = H > W;
    const media = ctx.media(sc.src);
    const iw = media.w, ih = media.h;
    const side = sc.text ? (portrait ? "top" : sc.side || "left") : "none";
    let ww, wx, wy, region;
    const frame = sc.frame || "browser";
    const barH = frame === "browser" ? 44 * S : 0;
    if (side === "left") { ww = W * (sc.width || 0.6); wx = W * 0.43; region = { x: W * 0.07, y: 0, w: W * 0.32, h: H }; }
    else if (side === "right") { ww = W * (sc.width || 0.6); wx = W - W * 0.43 - ww; region = { x: W * 0.61, y: 0, w: W * 0.32, h: H }; }
    else if (side === "top") { ww = W * (sc.width || (portrait ? 0.92 : 0.7)); wx = (W - ww) / 2; region = { x: W * 0.07, y: H * (portrait ? 0.1 : 0.07), w: W * 0.86, h: H * (portrait ? 0.16 : 0.15) }; }
    else { ww = W * (sc.width || (portrait ? 0.92 : 0.78)); wx = (W - ww) / 2; }
    const ch = ww * (ih / iw);                       // full screenshot height at window width
    let viewH = ch;                                    // visible part (tall screenshots scroll inside the window)
    if (side === "top") { wy = region.y + region.h + H * 0.03; viewH = Math.min(ch, H * 0.95 - wy - barH); }
    else if (ch + barH > H * 0.86) { wy = H * 0.07; viewH = H * 0.86 - barH; }
    else wy = (H - ch - barH) / 2;
    const wh = viewH + barH, scrollMax = ch - viewH;
    // badges: static pills above the window ("Step 2 of 6 · Export the report" left, "4×" right)
    for (const [txt, right] of [[sc.badge, false], [sc.badgeRight, true]]) {
      if (!txt) continue;
      const b = el("div", "abs pill", ctx.root, esc(txt));
      Object.assign(b.style, { fontSize: 26 * S + "px", fontWeight: 600, color: "#fff", padding: `${8 * S}px ${18 * S}px`, whiteSpace: "nowrap",
        borderRadius: 999 + "px", letterSpacing: "-0.01em" });
      const bh = 26 * S * 1.2 + 16 * S;
      b.style.top = Math.max(12 * S, wy - bh - 14 * S) + "px";
      if (right) { b.style.left = "auto"; b.style.right = W - (wx + ww) + "px"; } else b.style.left = wx + "px";
    }

    const wrap = el("div", "abs", ctx.root);
    wrap.style.width = ww + "px"; wrap.style.height = wh + "px";
    const win = el("div", "win" + (sc.dark ? " dark" : "") + (frame === "none" ? " none" : ""), wrap);
    win.style.width = ww + "px"; win.style.height = wh + "px";
    if (frame === "browser") {
      const bar = el("div", "bar", win); bar.style.height = barH + "px";
      [0, 1, 2].forEach((i) => { const d = el("div", "dot", bar); d.style.width = d.style.height = 12 * S + "px"; d.style.left = (20 + i * 20) * S + "px"; d.style.top = (barH - 12 * S) / 2 + "px"; });
      if (sc.title) { const t = el("div", "title", bar, esc(sc.title)); t.style.fontSize = 15 * S + "px"; t.style.lineHeight = barH + "px"; }
    }
    const content = el("div", "content", win);
    content.style.top = barH + "px"; content.style.width = ww + "px"; content.style.height = viewH + "px";
    const scroller = el("div", "abs", content);       // everything in screenshot coordinates moves with the scroll
    scroller.style.width = ww + "px"; scroller.style.height = ch + "px";
    const m = media.make(scroller); m.style.width = ww + "px"; m.style.height = ch + "px";

    // focus: lift a region of the screenshot out as a floating card
    const veil = el("div", "veil", scroller); veil.style.opacity = 0;
    if (sc.dark) veil.style.background = "#000";
    const focus = (sc.focus || []).map((f) => {
      const [fx, fy, fw, fh] = f.rect;
      const d = el("div", "focus", scroller);
      Object.assign(d.style, { left: fx * ww + "px", top: fy * ch + "px", width: fw * ww + "px", height: fh * ch + "px",
        backgroundImage: `url("${url(sc.src)}")`, backgroundSize: `${ww}px ${ch}px`, backgroundPosition: `${-fx * ww}px ${-fy * ch}px` });
      d.style.opacity = 0;
      return { d, f };
    });
    // typing into fields
    const typing = (sc.typing || []).map((ty) => {
      const d = el("div", "abs tok", scroller);
      d.style.fontSize = (ty.size || 0.012) * ww + "px"; d.style.color = ty.color || (sc.dark ? "#fff" : "#111");
      d.style.fontWeight = 500; d.style.letterSpacing = "-0.01em";
      d.style.transform = tf({ x: ty.x * ww, y: ty.y * ch });
      return { d, ty };
    });
    // cursor
    let cur = null, ripple = null;
    const path = sc.cursor || [];
    if (path.length) {
      cur = el("div", "cursor", scroller);
      const cs = (sc.cursorSize || 0.026) * ww;
      cur.innerHTML = `<svg width="${cs}" height="${cs * 1.3}" viewBox="0 0 20 26"><path d="M1.5 1.5 L1.5 20.5 L6.4 16 L9.6 23.6 L13 22.1 L9.9 14.7 L16.6 14.7 Z" fill="#0b0b0c" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
      ripple = el("div", "ripple", scroller);
    }
    // text beside / above
    let tb = null;
    if (side !== "none") tb = TextBlock(ctx.root, sc.text, { size: sc.size || (side === "top" ? "m" : "m"), color: light ? theme.ink : theme.paper,
      align: side === "top" ? "center" : "left", vpos: "center", region, mode: sc.mode });
    const times = tb ? ctx.times(tb.toks.map((t) => t.text)) : [];

    // toasts float above everything
    const toasts = (sc.toasts || []).map((t) => {
      const d = el("div", "toast", ctx.root);
      const tw = (portrait ? 0.86 : 0.36) * W;
      d.style.width = tw + "px"; d.style.padding = `${22 * S}px ${26 * S}px`;
      const ic = el("div", "ic", d); ic.style.width = ic.style.height = 64 * S + "px";
      ic.style.background = t.iconBg || hexA(theme.accent, 0.15); ic.style.fontSize = 34 * S + "px";
      if (t.icon && /\.(png|jpe?g|svg|webp)$/i.test(t.icon)) { const im = el("img", "", ic); im.src = url(t.icon); } else ic.textContent = t.icon || "●";
      if (!t.icon) ic.style.color = theme.accent;
      const tx = el("div", "tx", d);
      const tt = el("div", "tt", tx, esc(t.title || "")); tt.style.fontSize = 28 * S + "px";
      const tbb = el("div", "tb", tx, esc(t.body || "")); tbb.style.fontSize = 25 * S + "px";
      const tm = el("div", "tm", d, esc(t.time || "now")); tm.style.fontSize = 22 * S + "px";
      return { d, t, tw };
    });

    // camera keys (window-relative; x/y as fractions of the window, s scale, rx/ry degrees)
    const viewCX = side === "left" ? wx + Math.min(ww, W - wx) / 2 : side === "right" ? Math.max(0, wx) + Math.min(ww, wx + ww) / 2 : W / 2;
    const viewCY = side === "top" ? wy + Math.min(wh, H - wy) / 2 : H / 2;
    const zoomInside = sc.zoom === "content";
    const zoomKeys = (sc.cam && Array.isArray(sc.cam) && zoomInside) ? sc.cam.map((k) => {
      if (!k.to) return { at: k.at, s: k.s ?? 1, x: 0, y: 0 };
      const [rx, ry, rw, rh] = k.to;
      const s = Math.min(ww / (rw * ww), viewH / (rh * ch)) * (k.fill || 0.85);
      const zx = ww / 2 - s * (rx + rw / 2) * ww, zy = viewH / 2 - s * (ry + rh / 2) * ch;
      // keep the zoomed content covering the window (a rect at the edge of the screen must not pull in blank space)
      return { at: k.at, s, x: Math.min(0, Math.max(ww - s * ww, zx)), y: Math.min(0, Math.max(viewH - s * ch, zy)), ease: k.ease };
    }) : null;
    const camKeys = (() => {
      const c = zoomInside ? "still" : sc.cam, d = ctx.dur;
      if (Array.isArray(c)) return c.map((k) => {
        if (k.to) {   // zoom to a rect of the screenshot
          const [rx, ry, rw, rh] = k.to;
          const s = Math.min((W * (k.fill || 0.55)) / (rw * ww), (H * (k.fill || 0.55)) / (rh * ch));
          const dx = (rx + rw / 2) * ww - ww / 2, dy = barH + (ry + rh / 2) * ch - wh / 2;
          return { at: k.at, s, x: (viewCX - (wx + ww / 2) - s * dx) / ww, y: (viewCY - (wy + wh / 2) - s * dy) / wh, rx: k.rx || 0, ry: k.ry || 0, ease: k.ease };
        }
        return k;
      });
      if (c === "tilt") return [{ at: 0, s: 0.9, rx: 24, y: 0.1 }, { at: 1.0, s: 1, rx: 0, y: 0 }, { at: d, s: 1.05 }];
      if (c === "pan") return [{ at: 0, s: 1 }, { at: d, s: 1.03 }];
      if (c === "still") return [{ at: 0, s: 1 }];
      if (c === "pushleft") return [{ at: 0, s: 1, x: 0.02 }, { at: d, s: 1.08, x: -0.04 }];
      return [{ at: 0, s: 1, ry: side === "left" ? -4 : side === "right" ? 4 : 0 }, { at: d, s: 1.07, ry: 0 }];
    })();

    return {
      update(lt, dur, exitK) {
        const enter = sc.cont ? 1 : E.out5(prog(lt, 0, 0.6));
        const cam = keyAt(camKeys, lt, ["s", "x", "y", "rx", "ry"]);
        const sk = sc.scroll != null ? keyAt(Array.isArray(sc.scroll) ? sc.scroll : [{ at: 0, y: 0 }, { at: dur, y: sc.scroll }], lt, ["y"]).y
          : sc.cam === "pan" ? E.inout3(prog(lt, 0.45, dur - 0.6)) : 0;
        if (zoomKeys) {
          const z = keyAt(zoomKeys, lt, ["s", "x", "y"]), zs = z.s ?? 1;
          scroller.style.transformOrigin = "0 0";
          scroller.style.transform = `translate(${((z.x ?? 0) * (zs === 1 && !z.x ? 0 : 1)).toFixed(2)}px, ${((z.y ?? 0) - clamp(sk) * scrollMax).toFixed(2)}px) scale(${zs.toFixed(4)})`;
        } else scroller.style.transform = `translateY(${(-clamp(sk) * scrollMax).toFixed(2)}px)`;
        const tiltIn = sc.cam === "tilt";
        wrap.style.transformOrigin = "50% 50%";
        wrap.style.transform = tf({ x: wx + (cam.x || 0) * ww, y: wy + (cam.y || 0) * wh + (tiltIn ? 0 : (1 - enter) * H * 0.06),
          persp: 2400, rx: cam.rx || 0, ry: cam.ry || 0, s: (cam.s || 1) * (tiltIn ? 1 : lerp(0.97, 1, enter)) });
        setFx(wrap, clamp(enter * 1.5) * (1 - exitK), (1 - enter) * 12 * S + exitK * 12 * S);
        // toast blur-behind
        const tk = toasts.length ? Math.max(...toasts.map((t) => E.out3(prog(lt, t.t.at || 0, 0.4)))) : 0;
        if (sc.blurBehind && tk > 0) win.style.filter = `blur(${(tk * 7 * S).toFixed(2)}px)`;
        if (ctx.glow && sc.glow != null) ctx.glow.style.opacity = (sc.glow ? E.out3(prog(lt, sc.glowAt || 0.2, 0.9)) : 0).toFixed(3);
        // focus cards
        let veilK = 0;
        for (const { d, f } of focus) {
          const k = E.back(prog(lt, f.at, 0.5)), k0 = prog(lt, f.at, 0.3);
          veilK = Math.max(veilK, k0);
          d.style.opacity = k0 > 0 ? 1 : 0;
          d.style.transform = `scale(${lerp(1, f.s || 1.08, k).toFixed(4)})`;
          d.style.boxShadow = `0 0 0 ${2 * S}px ${hexA(theme.accent, 0.6 * k0)}, 0 ${24 * S}px ${70 * S}px rgba(0,0,0,${0.2 * k0}), 0 0 ${90 * S}px ${hexA(theme.accent, 0.35 * k0)}`;
        }
        veil.style.opacity = (veilK * (sc.veil ?? (sc.dark ? 0.45 : 0.55))).toFixed(3);
        for (const { d, ty } of typing) {
          const n = Math.floor(prog(lt, ty.at, ty.text.length / (ty.cps || 16)) * ty.text.length);
          d.textContent = ty.text.slice(0, n);
        }
        if (cur) {
          const p = keyAt(path, lt, ["x", "y"]);
          const first = path[0].at;
          let press = 0, rip = -1;
          for (const k of path) if (k.click) {
            const c = lt - k.at;
            if (c > -0.08 && c < 0.16) press = Math.max(press, 1 - Math.abs(c - 0.04) / 0.12);
            if (c >= 0 && c < 0.5) rip = c / 0.5;
          }
          const cs = (sc.cursorSize || 0.026) * ww;
          cur.style.transform = tf({ x: p.x * ww - cs * 0.08, y: p.y * ch - cs * 0.06, s: 1 - 0.18 * clamp(press) });
          cur.style.opacity = clamp((lt - first + 0.25) / 0.25).toFixed(3);
          if (rip >= 0) {
            const rr = cs * lerp(0.4, 2.2, E.out3(rip));
            Object.assign(ripple.style, { width: rr + "px", height: rr + "px", left: p.x * ww - rr / 2 + "px", top: p.y * ch - rr / 2 + "px", opacity: (1 - rip).toFixed(3) });
          } else ripple.style.opacity = 0;
        }
        // toasts stack from the top
        let ty = H * (sc.toastY ?? (portrait ? 0.32 : 0.16));
        toasts.forEach(({ d, t, tw }) => {
          const k = E.back(prog(lt, t.at || 0, 0.55)), k0 = prog(lt, t.at || 0, 0.25);
          const hh = d.offsetHeight;
          d.style.transform = tf({ x: (t.x != null ? t.x * W : (W - tw) / 2), y: ty + (1 - k) * -40 * S, s: lerp(0.9, 1, k) });
          setFx(d, k0 * (1 - exitK), (1 - k0) * 10 * S);
          if (k0 > 0) ty += (hh + 18 * S) * E.out3(k0);
        });
        if (tb) tb.update(lt, times, exitK);
      },
      cues() {
        const c = sc.cont ? [] : [{ t: 0.02, name: "swish", gain: 0.3 }];   // cont: same shot as the scene before
        for (const k of path) if (k.click) c.push({ t: k.at, name: "click", gain: 0.7 });
        for (const t of sc.toasts || []) c.push({ t: t.at || 0, name: "ding", gain: 0.55 });
        for (const ty of sc.typing || []) for (let i = 0; i < ty.text.length; i++) c.push({ t: ty.at + i / (ty.cps || 16), name: "key" + (1 + (i % 3)), gain: 0.18 });
        for (const f of sc.focus || []) c.push({ t: f.at, name: "pop", gain: 0.4 });
        if (tb) c.push(...tb.cues(times));
        return c;
      },
      videos: media.video ? [{ v: media.video, clipIn: sc.in || 0, speed: sc.speed || 1 }] : [],
    };
  };

  // floating cards: screenshots, outputs, phone screens
  B.cards = (ctx) => {
    const sc = ctx.sc, light = isLight(sc.bg), portrait = H > W;
    const items = sc.items || [];
    let tb = null, top = 0;
    if (sc.text) {
      tb = TextBlock(ctx.root, sc.text, { size: sc.size || "m", color: light ? theme.ink : theme.paper, align: "center", vpos: "center",
        region: { x: W * 0.07, y: H * (portrait ? 0.08 : 0.06), w: W * 0.86, h: H * (portrait ? 0.16 : 0.18) }, mode: sc.mode });
      top = H * (portrait ? 0.26 : 0.25);
    }
    const n = items.length, layout = sc.layout || "row";
    const availW = W * (portrait ? 0.9 : 0.86), availH = H - top - H * 0.1;
    const cards = items.map((it, i) => {
      const media = ctx.media(it.src);
      const d = el("div", "card", ctx.root);
      const im = media.make(d); im.style.width = "100%"; im.style.height = "100%";
      let lab = null;
      if (it.label) { lab = TextBlock(ctx.root, `[${it.label}]`, { size: sc.labelSize || 34, color: "#fff", align: "center", static: true, region: { x: 0, y: 0, w: 600 * S, h: 60 * S }, vpos: "top" }); }
      return { d, media, it, lab, ar: media.w / media.h, video: media.video };
    });
    // layout
    const gap = W * 0.025;
    let rowW = 0;
    if (layout === "grid") {
      const cols = sc.cols || (portrait ? 2 : Math.min(3, n)), rows = Math.ceil(n / cols);
      const cw = Math.min((availW - gap * (cols - 1)) / cols, ((availH - gap * (rows - 1)) / rows) * cards[0].ar);
      cards.forEach((c, i) => { c.w = cw; c.h = cw / c.ar; const r = Math.floor(i / cols), k = i % cols;
        const rowN = Math.min(cols, n - r * cols); const rw = rowN * cw + (rowN - 1) * gap;
        c.x = (W - rw) / 2 + k * (cw + gap); c.y = top + (availH - (rows * c.h + (rows - 1) * gap)) / 2 + r * (c.h + gap); c.rz = 0; });
    } else if (portrait) {
      const cw = W * 0.8;
      cards.forEach((c) => { c.w = cw; c.h = cw / c.ar; });
      const tot = cards.reduce((a, c) => a + c.h, 0);
      const g2 = n > 1 ? Math.min(gap, (availH - tot) / (n - 1)) : 0;
      let y = top + Math.max(0, (availH - (tot + g2 * (n - 1))) / 2);
      cards.forEach((c, i) => { c.x = (W - cw) / 2 + (layout === "fan" ? (i % 2 ? 1 : -1) * W * 0.03 : 0); c.y = y; y += c.h + g2;
        c.rz = layout === "fan" ? (i % 2 ? 2.5 : -2.5) : 0; });
    } else if (layout === "coverflow") {   // 3D: the middle card faces you, the others turn toward it
      const hh = Math.min(availH * 0.82, (availW * 0.52) / cards[0].ar);
      cards.forEach((c, i) => {
        const o = i - (n - 1) / 2, a = Math.min(1, Math.abs(o));
        c.h = hh; c.w = hh * c.ar; c.x = W / 2 - c.w / 2 + o * c.w * 0.66; c.y = top + (availH - c.h) / 2;
        c.rz = 0; c.ry = -Math.sign(o) * a * 42; c.sc = 1 - 0.14 * a; c.d.style.zIndex = String(10 - Math.round(Math.abs(o) * 2));
      });
    } else {
      const hMax = availH * (layout === "fan" ? 0.8 : 0.85);
      let hs = cards.map((c) => Math.min(hMax, (availW / n - gap) / c.ar));
      const hh = Math.min(...hs);
      cards.forEach((c) => { c.h = hh; c.w = hh * c.ar; });
      rowW = cards.reduce((a, c) => a + c.w, 0) + gap * (n - 1) * (layout === "fan" ? -0.6 : 1);
      let x = (W - rowW) / 2;
      cards.forEach((c, i) => {
        c.x = x; c.y = top + (availH - c.h) / 2; x += c.w + (layout === "fan" ? -gap * 0.6 : gap);
        c.rz = layout === "fan" ? (i - (n - 1) / 2) * 5 : 0;
        if (layout === "fan") c.y += Math.abs(i - (n - 1) / 2) * H * 0.02;
      });
    }
    const times = tb ? ctx.times(tb.toks.map((t) => t.text)) : [];
    const at = cards.map((c, i) => c.it.at ?? (sc.stagger != null ? 0.15 + i * sc.stagger : 0.15 + (i / Math.max(1, n)) * Math.min(ctx.dur * 0.55, 0.35 * n)));
    return {
      update(lt, dur, exitK) {
        const drift = lerp(0, -W * 0.015, prog(lt, 0, dur)) * RISE;   // theme.motion.rise false: cards fade in place, no drift or float
        cards.forEach((c, i) => {
          const k = RISE ? E.out5(prog(lt, at[i], 0.7)) : revealEase(prog(lt, at[i], REVEAL));
          const fl = Math.sin(lt * 1.3 + i * 1.7) * 6 * S * RISE;
          c.d.style.width = c.w + "px"; c.d.style.height = c.h + "px";
          const ry = c.ry ? c.ry * lerp(1.4, 1, k) + Math.sin(lt * 0.8) * 4 : 0;   // coverflow: swing in, then breathe
          c.d.style.transform = tf({ x: c.x + drift, y: c.y + (1 - k) * H * 0.12 * RISE + fl, persp: 1800, rx: (1 - k) * 28 * RISE, ry, rz: c.rz, s: lerp(1 - 0.1 * RISE, 1, k) * (c.sc || 1) });
          setFx(c.d, (RISE ? clamp(k * 1.4) : k) * (1 - exitK), (1 - k) * 16 * S + exitK * 12 * S);
          if (c.lab) {
            const lk = E.back(prog(lt, at[i] + 0.35, 0.45));
            c.lab.root.style.transform = tf({ x: c.x + drift + c.w / 2 - 300 * S, y: c.y + c.h - 90 * S + fl, s: lerp(0.7, 1, lk) });
            c.lab.update(lt, [], 0);
            c.lab.root.style.opacity = (clamp(lk * 2) * (1 - exitK)).toFixed(3);
          }
        });
        if (tb) tb.update(lt, times, exitK);
      },
      cues() { const c = at.map((t) => ({ t, name: "swish", gain: 0.25 })); if (tb) c.push(...tb.cues(times)); return c; },
      videos: cards.filter((c) => c.video).map((c) => ({ v: c.video, clipIn: c.it.in || 0, speed: c.it.speed || 1, offset: at[cards.indexOf(c)] })),
    };
  };

  // terminal: typed commands and their output
  B.terminal = (ctx) => {
    const sc = ctx.sc, portrait = H > W, light = isLight(sc.bg);
    let tb = null, top = H * 0.12;
    if (sc.text) {
      tb = TextBlock(ctx.root, sc.text, { size: sc.size || "m", color: light ? theme.ink : theme.paper, align: "center", vpos: "center",
        region: { x: W * 0.07, y: H * 0.06, w: W * 0.86, h: H * 0.16 }, mode: sc.mode });
      top = H * 0.27;
    }
    const ww = W * (sc.width || (portrait ? 0.92 : 0.72));
    let fs = (sc.fontSize || 40) * S * (portrait ? 0.8 : 1), lh = fs * 1.7;
    const lines = sc.lines || [];
    {
      const longest = Math.max(1, ...lines.map((l) => (l.cmd != null ? (l.prompt ?? "›").length + 1 + l.cmd.length : String(l.out).length)));
      fs = Math.min(fs, (ww - 76 * S) / (longest * 0.6)); lh = fs * 1.7;
    }
    const wh = Math.min(H - top - H * 0.07, Math.max(H * 0.34, 44 * S + 52 * S + lh * (lines.length + 0.6)));
    top = sc.text ? top : (H - wh) / 2;
    const wrap = el("div", "abs", ctx.root);
    const win = el("div", "win dark term", wrap);
    win.style.width = ww + "px"; win.style.height = wh + "px";
    if (!light) win.style.boxShadow = `0 0 0 1px rgba(255,255,255,.16), 0 ${30 * S}px ${90 * S}px rgba(0,0,0,.6), 0 0 ${120 * S}px ${hexA(theme.accent, 0.18)}`;
    const bar = el("div", "bar", win); bar.style.height = 44 * S + "px";
    [0, 1, 2].forEach((i) => { const d = el("div", "dot", bar); d.style.width = d.style.height = 12 * S + "px"; d.style.left = (20 + i * 20) * S + "px"; d.style.top = 16 * S + "px"; });
    const tt = el("div", "title", bar, esc(sc.title || "claude")); tt.style.fontSize = 15 * S + "px"; tt.style.lineHeight = 44 * S + "px";
    const body = el("div", "abs", win);
    body.style.transform = tf({ x: 34 * S, y: 44 * S + 26 * S });
    body.style.fontSize = fs + "px";
    // schedule
    let t = sc.startAt ?? 0.35;
    const rows = lines.map((ln) => {
      const r = { ln, e: el("div", "ln", body) };
      r.e.style.top = 0;
      if (ln.cmd != null) { r.start = ln.at ?? t; r.end = r.start + ln.cmd.length / (ln.cps || 26); t = r.end + (ln.pause ?? 0.35); }
      else { r.start = ln.at ?? t; r.end = r.start; t = r.start + (ln.pause ?? 0.22); }
      return r;
    });
    const span = t, fitTo = ctx.dur * 0.88;
    if (sc.fit !== false && span > fitTo) for (const r of rows) { if (r.ln.at == null) { r.start *= fitTo / span; r.end *= fitTo / span; } }
    const caret = el("div", "abs caret", body); caret.style.width = fs * 0.55 + "px"; caret.style.height = fs * 1.15 + "px"; caret.style.color = "#e6e6e9";
    const times = tb ? ctx.times(tb.toks.map((t) => t.text)) : [];
    const wx = (W - ww) / 2;
    return {
      update(lt, dur, exitK) {
        const enter = E.out5(prog(lt, 0, 0.6));
        const tilt = sc.cam === "tilt", tk = E.out3(prog(lt, 0, 1.1)), tp = prog(lt, 0, dur);   // tilt: swings up out of 3D and stays slightly angled
        wrap.style.transform = tf({ x: wx, y: top + (1 - enter) * H * 0.05, s: lerp(0.97, 1, enter) * lerp(1, 1.03, tp),
          persp: tilt ? 2000 : 0, rx: tilt ? lerp(28, 9, tk) : 0, ry: tilt ? lerp(-8, 6, E.inout3(tp)) : 0 });
        setFx(wrap, clamp(enter * 1.5) * (1 - exitK), (1 - enter) * 12 * S + exitK * 12 * S);
        let y = 0, cx = 0, cy = 0, typingNow = false;
        const visible = rows.filter((r) => lt >= r.start);
        const maxRows = Math.floor((wh - 80 * S) / lh);
        const scroll = Math.max(0, visible.length - maxRows);
        rows.forEach((r, i) => {
          const shown = lt >= r.start;
          r.e.style.display = shown && i >= scroll ? "block" : "none";
          if (!shown || i < scroll) return;
          r.e.style.top = y + "px";
          if (r.ln.cmd != null) {
            const n = Math.floor(prog(lt, r.start, r.end - r.start) * r.ln.cmd.length);
            r.e.innerHTML = `<span class="pr">${esc(r.ln.prompt ?? "›")} </span>${esc(r.ln.cmd.slice(0, n))}`;
            if (lt < r.end + 0.05) typingNow = true;
            cx = ((r.ln.prompt ?? "›").length + 1 + n) * fs * 0.6; cy = y;
          } else {
            const k = E.out3(prog(lt, r.start, 0.25));
            r.e.innerHTML = `<span class="${r.ln.accent ? "acc" : r.ln.dim ? "mut" : ""}">${esc(r.ln.out)}</span>`;
            r.e.style.opacity = k;
            cx = 0; cy = y + lh;
          }
          y += lh;
        });
        const blink = typingNow || Math.floor(lt * 2.2) % 2 === 0;
        caret.style.opacity = blink && exitK === 0 ? 0.9 : 0;
        caret.style.transform = tf({ x: cx, y: cy + (lh - fs * 1.15) / 2 - fs * 0.12 });
        if (tb) tb.update(lt, times, exitK);
      },
      cues() {
        const c = [{ t: 0.02, name: "swish", gain: 0.3 }];
        for (const r of rows) if (r.ln.cmd != null) {
          const n = r.ln.cmd.length;
          for (let i = 0; i < n; i += 1) c.push({ t: r.start + (i / n) * (r.end - r.start), name: "key" + (1 + (i % 3)), gain: 0.2 });
          c.push({ t: r.end + 0.12, name: "enter", gain: 0.35 });
        }
        if (tb) c.push(...tb.cues(times));
        return c;
      },
    };
  };

  // desktop chat app (the Claude Code desktop look): light window, sidebar, your message typed into the box and sent,
  // then the reply. lines: {cmd} = your message, {out} = a reply line, {out, tool: true} = a grey tool row (›)
  B.app = (ctx) => {
    const sc = ctx.sc, portrait = H > W, light = isLight(sc.bg);
    let tb = null, top = H * 0.12;
    if (sc.text) {
      tb = TextBlock(ctx.root, sc.text, { size: sc.size || "m", color: light ? theme.ink : theme.paper, align: "center", vpos: "center",
        region: { x: W * 0.07, y: H * 0.05, w: W * 0.86, h: H * 0.16 }, mode: sc.mode });
      top = H * 0.24;
    }
    const ww = W * (sc.width || (portrait ? 0.94 : 0.76)), wh = Math.min(H - top - H * 0.09, ww * (sc.aspect || 0.5));
    if (!sc.text) top = (H - wh) / 2;
    const wx = (W - ww) / 2;
    const wrap = el("div", "abs", ctx.root);
    const win = el("div", "app", wrap);
    win.style.width = ww + "px"; win.style.height = wh + "px"; win.style.borderRadius = (theme.radius ?? 16) * S + "px";
    const f = (px) => px * S * (sc.scale || 1);
    // sidebar
    const sw = portrait ? 0 : ww * 0.2;
    const side = el("div", "app-side", win); side.style.width = sw + "px";
    [["#FF5F57", 0], ["#FEBC2E", 1], ["#28C840", 2]].forEach(([c, i]) => {
      const d = el("div", "abs", side); Object.assign(d.style, { width: f(13) + "px", height: f(13) + "px", borderRadius: "50%", background: c, transform: tf({ x: f(20 + i * 21), y: f(20) }) });
    });
    const row = (y, label, o = {}) => {
      const r = el("div", "app-row" + (o.on ? " on" : ""), side, esc(label));
      Object.assign(r.style, { left: f(12) + "px", right: f(12) + "px", top: y + "px", height: f(34) + "px", lineHeight: f(34) + "px", fontSize: f(15) + "px", padding: `0 ${f(10)}px`, borderRadius: f(8) + "px" });
      return r;
    };
    if (sw) {
      row(f(56), "+  New session");
      const lab = el("div", "app-lab", side, "Today"); Object.assign(lab.style, { left: f(22) + "px", top: f(112) + "px", fontSize: f(13) + "px" });
      row(f(136), sc.session || "Launch video", { on: true });
      [0.62, 0.48, 0.7, 0.55].forEach((wf, i) => {
        const b = el("div", "app-skel", side);
        Object.assign(b.style, { left: f(22) + "px", top: f(186 + i * 36) + "px", width: (sw - f(44)) * wf + "px", height: f(11) + "px", borderRadius: f(4) + "px" });
      });
    }
    // main column
    const main = el("div", "app-main", win); main.style.left = sw + "px"; main.style.width = ww - sw + "px";
    const title = el("div", "app-title", main, esc(sc.title || sc.session || "Launch video") + ` <span style="opacity:.5">&#x2304;</span>`);
    // with no sidebar (portrait) the traffic lights sit over the main column, so the title starts after them
    Object.assign(title.style, { left: (sw ? f(22) : f(84)) + "px", top: f(16) + "px", fontSize: f(17) + "px" });
    const colW = (ww - sw) * 0.8, colX = ((ww - sw) - colW) / 2;
    const inH = f(66), inY = wh - inH - f(22);
    const box = el("div", "app-input", main);
    Object.assign(box.style, { left: colX + "px", top: inY + "px", width: colW + "px", height: inH + "px", borderRadius: f(16) + "px" });
    const plus = el("div", "app-ph", box, "+"); Object.assign(plus.style, { left: f(18) + "px", top: 0, lineHeight: inH + "px", fontSize: f(24) + "px" });
    const field = el("div", "app-field", box); Object.assign(field.style, { left: f(50) + "px", top: 0, lineHeight: inH + "px", fontSize: f(19) + "px" });
    const caret = el("div", "abs", box); Object.assign(caret.style, { width: f(2) + "px", height: f(24) + "px", background: "#1F1E1D" });
    const feed = el("div", "abs", main); feed.style.left = colX + "px"; feed.style.width = colW + "px";
    const feedTop = f(70), feedH = inY - feedTop - f(16);
    // schedule: type into the box, send, then the reply line by line
    let t = sc.startAt ?? 0.3;
    const rows = (sc.lines || []).map((ln) => {
      const r = { ln };
      if (ln.cmd != null) { r.start = ln.at ?? t; r.end = r.start + ln.cmd.length / (ln.cps || 24); t = r.end + (ln.pause ?? 0.3); }
      else { r.start = ln.at ?? t; r.end = r.start; t = r.start + (ln.pause ?? (ln.tool ? 0.32 : 0.24)); }
      r.e = el("div", ln.cmd != null ? "app-you" : ln.tool ? "app-tool" : "app-say" + (ln.accent ? " acc" : ""), feed);
      r.e.textContent = ln.cmd != null ? ln.cmd : ln.out + (ln.tool ? "  ›" : "");
      if (ln.cmd != null) Object.assign(r.e.style, { fontSize: f(21) + "px", padding: `${f(11)}px ${f(18)}px`, borderRadius: f(18) + "px" });
      else r.e.style.fontSize = (ln.tool ? f(19) : f(21)) + "px";
      return r;
    });
    const span = t, fitTo = ctx.dur * 0.88;
    if (sc.fit !== false && span > fitTo) for (const r of rows) if (r.ln.at == null) { r.start *= fitTo / span; r.end *= fitTo / span; }
    const gap = f(14);
    const times = tb ? ctx.times(tb.toks.map((x) => x.text)) : [];
    let sized = false;
    return {
      update(lt, dur, exitK) {
        if (!sized) { for (const r of rows) { r.w = r.e.offsetWidth; r.h = r.e.offsetHeight; } sized = true; }
        const enter = E.out5(prog(lt, 0, 0.6));
        const tilt = sc.cam === "tilt", tk = E.out3(prog(lt, 0, 1.1)), tp = prog(lt, 0, dur);
        wrap.style.transform = tf({ x: wx, y: top + (1 - enter) * H * 0.05, s: lerp(0.97, 1, enter) * lerp(1, 1.03, tp),
          persp: tilt ? 2000 : 0, rx: tilt ? lerp(24, 8, tk) : 0, ry: tilt ? lerp(-4, 4, E.inout3(tp)) : 0 });
        setFx(wrap, clamp(enter * 1.5) * (1 - exitK), (1 - enter) * 12 * S + exitK * 12 * S);
        // the input box: whatever is being typed now (cleared once it's sent)
        const typing = rows.find((r) => r.ln.cmd != null && lt >= r.start && lt < r.end + 0.15);
        const n = typing ? Math.floor(prog(lt, typing.start, typing.end - typing.start) * typing.ln.cmd.length) : 0;
        field.textContent = typing ? typing.ln.cmd.slice(0, n) : "Type / for commands";
        field.classList.toggle("ph", !typing);
        const blink = typing || Math.floor(lt * 2.2) % 2 === 0;
        caret.style.opacity = blink && exitK === 0 ? 0.85 : 0;
        caret.style.transform = tf({ x: f(50) + (typing ? field.offsetWidth : 0) + f(2), y: (inH - f(24)) / 2 });
        // the feed: sent messages and reply lines, newest at the bottom once it fills
        let y = 0; const shown = [];
        for (const r of rows) {
          const at = r.ln.cmd != null ? r.end + 0.15 : r.start;
          if (lt < at) { r.e.style.opacity = 0; continue; }
          shown.push({ r, at, y }); y += r.h + gap;
        }
        const over = Math.max(0, y - gap - feedH);
        feed.style.top = feedTop - over + "px";
        for (const { r, at, y: ry } of shown) {
          const k = E.out3(prog(lt, at, 0.3));
          r.e.style.opacity = k.toFixed(3);
          const x = r.ln.cmd != null ? colW - r.w : 0;
          r.e.style.transform = tf({ x, y: ry + (1 - k) * f(12) });
        }
        if (tb) tb.update(lt, times, exitK);
      },
      cues() {
        const c = [{ t: 0.02, name: "swish", gain: 0.3 }];
        for (const r of rows) if (r.ln.cmd != null) {
          const n = r.ln.cmd.length;
          for (let i = 0; i < n; i += 1) c.push({ t: r.start + (i / n) * (r.end - r.start), name: "key" + (1 + (i % 3)), gain: 0.18 });
          c.push({ t: r.end + 0.12, name: "enter", gain: 0.35 });
        } else c.push({ t: r.start, name: r.ln.tool ? "click" : "pop", gain: 0.12 });
        if (tb) c.push(...tb.cues(times));
        return c;
      },
    };
  };

  // claude: the Claude desktop app (Code tab, current look), drawn to the measurements of a real window capture
  // (1440×900 pt reference). `events` play in order: {you} typed into the box and sent · {say} streamed reply ·
  // {tool, detail, icon} grey tool row · {plan: [...], done: n} task card, {check: i} ticks step i · {status} working
  // row · {ask, options, pick} permission card answered by a click · {pane: {src, title}} opens the side panel.
  // cam keys zoom on named parts: {"at": 1, "to": "composer" | "last" | "pane" | "sidebar" | [x, y, w, h], "fill": 0.8}
  B.claude = (ctx) => {
    const sc = ctx.sc, portrait = H > W, light = isLight(sc.bg);
    const C = { ink: "#191919", mute: "#737373", ph: "#878787", lab: "#656565", line: "#e3e3e3", soft: "#ebebeb",
      bubble: "#f3f3f3", side: "#fdfdfd", sel: "#e9e9e9", bar: "#fafafa", orange: "#d97757", green: "#2e7d4f" };
    // the window
    let tb = null, top;
    // portrait (phone): no sidebar, a tall window and bigger UI so the chat reads on a phone without zooming
    const ww = W * (sc.width || (portrait ? 0.96 : 0.84)), k = ww / 1440 * (sc.scale || (portrait ? 2 : 1)), f = (px) => px * k;
    let wh = Math.min(ww * (sc.aspect || (portrait ? 1.5 : 0.625)), H * (portrait ? 0.8 : 0.86));
    if (sc.text) {
      tb = TextBlock(ctx.root, sc.text, { size: sc.size || "m", color: light ? theme.ink : theme.paper, align: "center", vpos: "center",
        region: { x: W * 0.07, y: H * (portrait ? 0.08 : 0.04), w: W * 0.86, h: H * (portrait ? 0.16 : 0.12) }, mode: sc.mode });
      top = H * (portrait ? 0.27 : 0.17); wh = Math.min(wh, H * 0.95 - top);
    } else top = (H - wh) / 2;
    const wx = (W - ww) / 2;
    const wrap = el("div", "abs", ctx.root);
    const win = el("div", "abs", wrap);
    Object.assign(win.style, { width: ww + "px", height: wh + "px", background: "#fff", color: C.ink, overflow: "hidden", borderRadius: f(12) + "px",
      fontFamily: '-apple-system, "SF Pro Text", "Inter", system-ui, sans-serif', fontSize: f(15) + "px", lineHeight: 1.45,
      boxShadow: light ? `0 0 0 1px rgba(0,0,0,.08), 0 ${f(24)}px ${f(70)}px rgba(0,0,0,.16)` : `0 0 0 1px rgba(255,255,255,.12), 0 ${f(30)}px ${f(90)}px rgba(0,0,0,.6)` });
    const box = (parent, x, y, w, h, st = {}) => { const e = el("div", "abs", parent); Object.assign(e.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" }, st); return e; };
    const txt = (parent, x, y, s, st = {}) => { const e = el("div", "abs", parent, s); Object.assign(e.style, { left: x + "px", top: y + "px", whiteSpace: "nowrap" }, st); return e; };
    const ico = (d, size, color = C.ink, sw = 1.5) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const I = {
      plus: '<path d="M12 5v14M5 12h14"/>', art: '<rect x="4" y="7" width="9" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4"/>',
      clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', bag: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M8.5 7.5V5.5h7v2"/>',
      side: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M9 5v14"/>', back: '<path d="M14.5 6 8.5 12l6 6"/>', fwd: '<path d="m9.5 6 6 6-6 6"/>',
      chat: '<path d="M5 17.5V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H8z"/><circle cx="16.5" cy="16.5" r="3"/>', code: '<path d="m9 8-4 4 4 4M15 8l4 4-4 4M13 6l-2 12"/>',
      list: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M7.5 9.5h.01M10.5 9.5h6M7.5 14.5h.01M10.5 14.5h6"/>', term: '<path d="m5 8 4 4-4 4M12 17h7"/>',
      diff: '<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M12 7v6M9 10h6M9 16.5h6"/>', globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.8 2.5 14.2 0 17M12 3.5c-2.5 2.8-2.5 14.2 0 17"/>',
      folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>', dots: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.6"/>',
      mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>', search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
      plug: '<path d="M9 3.5v4M15 3.5v4M7 7.5h10v3a5 5 0 0 1-10 0zM12 15.5v5"/>', file: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5"/>',
      share: '<path d="M12 15V4M8 7.5 12 3.5l4 4M5 12v6.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V12"/>', check: '<path d="m6 12.5 4 4 8-9"/>',
      skill: '<path d="M12 3.5 14.4 9l5.6.5-4.3 3.7 1.3 5.6L12 15.9l-5 2.9 1.3-5.6L4 9.5 9.6 9z"/>',
    };
    // sidebar
    const sw = portrait || sc.sidebar === false ? 0 : f(253);
    const side = box(win, 0, 0, sw, wh, { background: C.side, borderRight: sw ? `1px solid ${C.line}` : "none" });
    if (sw) {
      [[I.side, 98], [I.back, 126], [I.fwd, 153]].forEach(([d, x]) => txt(side, f(x - 9), f(12), ico(d, f(18), "#4a4a4a")));
      const seg = box(side, f(176), f(7), f(70), f(29), { background: "#f0f0f0", borderRadius: f(8) + "px" });
      const on = sc.app === "cowork" ? 0 : 1;
      [[I.chat, 0], [I.code, 1]].forEach(([d, i]) => { const b = box(seg, f(2 + i * 34), f(2), f(33), f(25), { borderRadius: f(6) + "px", background: i === on ? "#fff" : "transparent", boxShadow: i === on ? "0 1px 2px rgba(0,0,0,.08)" : "none" }); txt(b, f(8), f(3), ico(d, f(17), "#3a3a3a")); });
      [[I.plus, "New"], [I.art, "Artifacts"], [I.clock, "Routines"], [I.bag, "Customize"]].forEach(([d, s], i) => {
        txt(side, f(18), f(55 + i * 34), ico(d, f(18), "#2a2a2a")); txt(side, f(44), f(53 + i * 34), esc(s), { fontSize: f(15) + "px" });
      });
      txt(side, f(18), f(210), "Today ▾", { fontSize: f(13) + "px", color: C.lab });
      const r = box(side, f(8), f(236), sw - f(16), f(32), { background: C.sel, borderRadius: f(8) + "px" });
      txt(r, f(10), f(5), esc(sc.session || sc.title || "New session"), { fontSize: f(15) + "px", width: sw - f(40) + "px", overflow: "hidden", textOverflow: "ellipsis" });
      (sc.recent || [0.7, 0.55, 0.78, 0.5, 0.64, 0.58]).forEach((v, i) => {
        if (typeof v === "string") txt(side, f(18), f(280 + i * 34), esc(v), { fontSize: f(15) + "px", color: "#2a2a2a", width: sw - f(36) + "px", overflow: "hidden", textOverflow: "ellipsis" });
        else box(side, f(18), f(289 + i * 34), (sw - f(36)) * v, f(10), { background: "#ececec", borderRadius: f(4) + "px" });
      });
      const av = box(side, f(16), wh - f(36), f(22), f(22), { borderRadius: "50%", background: "#e8e8e8", textAlign: "center", fontSize: f(11) + "px", lineHeight: f(22) + "px", fontWeight: 600 });
      av.textContent = (sc.user || "You")[0].toUpperCase();
      txt(side, f(46), wh - f(36), `${esc(sc.user || "You")} <span style="color:${C.mute}">· ${esc(sc.plan || "Max")}</span>`, { fontSize: f(14) + "px" });
      txt(side, sw - f(32), wh - f(35), ico(I.search, f(18), "#3a3a3a"));
    }
    // panes: chat on the left, the side panel (artifact / browser / file) slides in on the right
    // portrait: the panel slides over the whole chat instead of splitting a narrow window
    const pane = sc.pane, paneW = pane ? (ww - sw) * (pane.width || (portrait ? 1 : 0.52)) : 0;
    const mainW = ww - sw;
    const bar = box(win, sw, 0, mainW, f(44), { background: C.bar, borderBottom: `1px solid ${C.soft}` });
    txt(bar, sw ? f(20) : f(92), f(11), `${esc(sc.title || sc.session || "New session")} <span style="color:${C.mute};font-size:.8em">&nbsp;⌄</span>`, { fontSize: f(15) + "px", fontWeight: 500 });
    ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => box(win, f(18 + i * 23), f(15), f(13), f(13), { borderRadius: "50%", background: c }));
    const icons = el("div", "abs", bar); icons.style.top = f(11) + "px";
    if (!portrait) [I.list, I.term, I.diff, I.globe, I.folder, I.dots].forEach((d, i) => txt(icons, i * f(32), 0, ico(d, f(19), "#4a4a4a")));
    const panel = box(win, ww, 0, paneW, wh, { background: "#fff", borderLeft: `1px solid ${C.line}`, zIndex: 5 });
    let shot = null;
    if (pane) {
      const ph = box(panel, 0, 0, paneW, f(44), { background: C.bar, borderBottom: `1px solid ${C.soft}` });
      txt(ph, f(18), f(11), `${esc(pane.title || "")} <span style="color:${C.mute};font-size:.8em">&nbsp;⌄</span>`, { fontSize: f(14) + "px", fontWeight: 500 });
      txt(ph, paneW - f(110), f(11), `${ico(I.share, f(16), "#3a3a3a")}<span style="font-size:${f(14)}px;vertical-align:${f(3)}px">&nbsp;Share</span>`);
      if (pane.src) {
        const m = ctx.media(pane.src);
        const holder = box(panel, 0, f(45), paneW, wh - f(45), { overflow: "hidden", background: pane.bg || "#fff" });
        shot = el("img", "abs", holder); shot.src = url(pane.src);
        Object.assign(shot.style, { width: paneW + "px", height: paneW * m.h / m.w + "px", left: 0, top: 0 });
        shot._h = paneW * m.h / m.w; shot._view = wh - f(45);
        // a screenshot shorter than the panel sits in the middle on grey (the window, not a crop of it)
        if (shot._h < shot._view) { holder.style.background = pane.bg || "#f3f3f3"; shot.style.top = (shot._view - shot._h) / 2 + "px"; shot.style.boxShadow = `0 ${f(4)}px ${f(24)}px rgba(0,0,0,.12)`; }
      }
    }
    // chat column, composer
    const colWFull = (cw) => Math.min(f(sc.colWidth || 520), cw - f(56));
    const composer = box(win, 0, 0, 0, f(48), { background: "#fff", border: `1px solid #dcdcdc`, borderRadius: f(14) + "px", boxShadow: `0 ${f(2)}px ${f(10)}px rgba(0,0,0,.05)` });
    txt(composer, f(14), f(11), ico(I.plus, f(22), "#2a2a2a"));
    const field = txt(composer, f(48), f(12), "", { fontSize: f(15) + "px" });
    const caret = box(composer, 0, f(13), f(1.6), f(21), { background: C.ink });
    const stopB = box(composer, 0, f(15), f(17), f(17), { background: "#1a1a1a", borderRadius: f(4) + "px" });
    const micB = txt(composer, 0, f(12), ico(I.mic, f(22), "#2a2a2a"));
    const under = box(win, 0, 0, 0, f(20), { fontSize: f(13) + "px" });
    txt(under, f(12), 0, esc(sc.permission || "Auto"));
    const modelL = txt(under, 0, 0, `${esc(sc.model || "Opus 5.5")} <span style="color:${C.mute}">&nbsp;${esc(sc.effort || "Medium")}</span>`);
    const feed = el("div", "abs", win);
    // events -> rows with times
    let t = sc.startAt ?? 0.3;
    const evs = sc.events || [];
    const planRow = { r: null };
    const rows = [];
    for (const ev of evs) {
      const r = { ev, kind: ev.you != null ? "you" : ev.say != null ? "say" : ev.tool ? "tool" : ev.plan ? "plan" : ev.check != null ? "check" : ev.ask ? "ask" : ev.status ? "status" : ev.pane ? "pane" : "x" };
      r.start = ev.at ?? t;
      // a prompt types in at most ~2 s (long ones type faster)
      if (r.kind === "you") { r.end = r.start + Math.min(ev.you.length / (ev.cps || 40), ev.typeMax ?? 2.2); r.show = r.end + 0.18; t = r.show + (ev.pause ?? 0.45); }
      else if (r.kind === "say") { r.end = r.start + ev.say.length / (ev.cps || 70); r.show = r.start; t = r.end + (ev.pause ?? 0.3); }
      else if (r.kind === "ask") { r.show = r.start; r.end = r.start + (ev.wait ?? 1.4); t = r.end + (ev.pause ?? 0.35); }
      else if (r.kind === "status") { r.show = r.start; r.end = r.start + (ev.dur ?? 1.2); t = r.end; }
      else { r.show = r.end = r.start; t = r.start + (ev.pause ?? (r.kind === "tool" ? 0.4 : r.kind === "check" ? 0.45 : 0.5)); }
      if (r.kind === "check") { r.target = planRow.r; }
      if (r.kind === "plan") planRow.r = r;
      rows.push(r);
    }
    const span = t, fitTo = ctx.dur * 0.9;
    if (sc.fit !== false && span > fitTo) for (const r of rows) if (r.ev.at == null) { const q = fitTo / span; r.start *= q; r.end *= q; r.show *= q; }
    const paneAt = (rows.find((r) => r.kind === "pane") || {}).start ?? (pane ? (pane.at ?? (pane.open ? -1 : null)) : null);
    // row elements
    const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, `<code style="font-family:ui-monospace,Menlo,monospace;font-size:.86em;background:#f2f2f2;padding:0 ${f(4)}px;border-radius:${f(4)}px">$1</code>`);
    for (const r of rows) {
      const ev = r.ev;
      if (r.kind === "you") { r.e = el("div", "abs", feed, md(ev.you)); Object.assign(r.e.style, { background: C.bubble, borderRadius: f(14) + "px", padding: `${f(13)}px ${f(16)}px`, whiteSpace: "pre-wrap" }); }
      else if (r.kind === "say") { r.e = el("div", "abs", feed); r.e.style.whiteSpace = "pre-wrap"; r.full = ev.say; }
      else if (r.kind === "tool") {
        const icon = I[ev.icon || (ev.browser ? "globe" : "plug")] || I.plug;
        r.e = el("div", "abs", feed, `${ico(icon, f(15), C.mute)}<span style="margin-left:${f(8)}px">${esc(ev.tool)}${ev.detail ? ` <span style="color:#a3a3a3">·</span> ${esc(ev.detail)}` : ""}</span> <span style="color:#a3a3a3">›</span>`);
        Object.assign(r.e.style, { color: C.mute, fontSize: f(14) + "px", whiteSpace: "nowrap" });
      } else if (r.kind === "plan") {
        r.e = el("div", "abs", feed); Object.assign(r.e.style, { border: `1px solid ${C.soft}`, borderRadius: f(12) + "px", padding: `${f(10)}px ${f(16)}px` });
        r.items = ev.plan.map((s) => { const it = el("div", "", r.e); Object.assign(it.style, { display: "flex", gap: f(10) + "px", alignItems: "center", fontSize: f(14.5) + "px", padding: `${f(4)}px 0` });
          it.innerHTML = `<span class="mk"></span><span>${esc(s)}</span>`; return it; });
        r.done0 = ev.done || 0;
      } else if (r.kind === "ask") {
        r.e = el("div", "abs", feed); Object.assign(r.e.style, { border: `1px solid #d6d6d6`, borderRadius: f(12) + "px", padding: `${f(14)}px ${f(16)}px`, background: "#fff", boxShadow: `0 ${f(2)}px ${f(12)}px rgba(0,0,0,.06)` });
        el("div", "", r.e, `<b style="font-weight:600">${md(ev.ask)}</b>`);
        if (ev.detail) { const d = el("div", "", r.e, md(ev.detail)); Object.assign(d.style, { color: C.mute, fontSize: f(13.5) + "px", marginTop: f(4) + "px" }); }
        const opts = el("div", "", r.e); Object.assign(opts.style, { display: "flex", gap: f(8) + "px", marginTop: f(12) + "px", flexWrap: "wrap" });
        r.btns = (ev.options || ["Allow once", "Always allow", "Deny"]).map((o) => { const b = el("div", "", opts, esc(o)); Object.assign(b.style, { border: `1px solid #d6d6d6`, borderRadius: f(8) + "px", padding: `${f(5)}px ${f(12)}px`, fontSize: f(14) + "px" }); return b; });
      } else if (r.kind === "status") {
        r.e = el("div", "abs", feed, `<span class="dots" style="display:inline-block;width:${f(14)}px"></span><span style="margin-left:${f(10)}px">${esc(ev.status)}</span> <span class="sec" style="color:${C.mute}"></span>`);
        Object.assign(r.e.style, { color: "#5a5a5a", fontSize: f(14.5) + "px", whiteSpace: "nowrap" });
      }
    }
    const mark = (state) => state === "done" ? `<span style="display:inline-grid;place-items:center;width:${f(16)}px;height:${f(16)}px;border-radius:50%;background:${C.ink}">${ico(I.check, f(11), "#fff", 2.6)}</span>`
      : state === "now" ? `<span style="display:inline-block;width:${f(14)}px;height:${f(14)}px;border-radius:50%;border:${f(1.6)}px solid #c9c9c9;border-top-color:${C.ink}"></span>`
      : `<span style="display:inline-block;width:${f(14)}px;height:${f(14)}px;border-radius:50%;border:${f(1.4)}px dashed #b5b5b5"></span>`;
    // cursor for permission clicks
    const cur = el("div", "cursor", win);
    cur.innerHTML = `<svg width="${f(20)}" height="${f(26)}" viewBox="0 0 20 26"><path d="M1.5 1.5 L1.5 20.5 L6.4 16 L9.6 23.6 L13 22.1 L9.9 14.7 L16.6 14.7 Z" fill="#0b0b0c" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    cur.style.opacity = 0;
    // badges above the window (they fade while the camera is zoomed in)
    const badges = [];
    for (const [txtB, right] of [[sc.badge, false], [sc.badgeRight, true]]) {
      if (!txtB) continue;
      const b = el("div", "abs pill", ctx.root, esc(txtB)); badges.push(b);
      Object.assign(b.style, { fontSize: 26 * S + "px", fontWeight: 600, color: "#fff", padding: `${8 * S}px ${18 * S}px`, whiteSpace: "nowrap", borderRadius: "999px", letterSpacing: "-0.01em" });
      const bh = 26 * S * 1.2 + 16 * S;
      b.style.top = Math.max(12 * S, top - bh - 14 * S) + "px";
      if (right) { b.style.left = "auto"; b.style.right = W - (wx + ww) + "px"; } else b.style.left = wx + "px";
    }
    const times = tb ? ctx.times(tb.toks.map((x) => x.text)) : [];
    // cam "auto": push in on the box while the prompt is typed, back out when it's sent, in on a permission card
    let camKeys = Array.isArray(sc.cam) ? sc.cam : null;
    if (sc.cam === "auto") {
      camKeys = [{ at: 0 }];
      const you = rows.find((r) => r.kind === "you");
      if (you) camKeys.push({ at: you.start + 0.7, to: "composer", fill: portrait ? 0.95 : 0.7, dur: 0.7 }, { at: you.show + 0.55, dur: 0.6 });
      const ask = rows.find((r) => r.kind === "ask");
      if (ask) camKeys.push({ at: ask.show + 0.6, to: "last", fill: portrait ? 0.95 : 0.6, dur: 0.6 }, { at: ask.end + 0.7, dur: 0.6 });
      camKeys.sort((a, b) => a.at - b.at);
    }
    let layoutW = -1;
    const rects = {};
    function layout(pw) {   // place composer/feed for a given open-pane width
      const cw = mainW - pw, colW = colWFull(cw), colX = sw + (cw - colW) / 2;
      const cy = wh - f(48) - f(40);
      Object.assign(composer.style, { left: colX + "px", top: cy + "px", width: colW + "px" });
      Object.assign(under.style, { left: colX + "px", top: cy + f(56) + "px", width: colW + "px" });
      modelL.style.left = "auto"; modelL.style.right = f(12) + "px";
      stopB.style.left = colW - f(70) + "px"; micB.style.left = colW - f(38) + "px";
      feed.style.left = colX + "px"; feed.style.width = colW + "px";
      for (const r of rows) if (r.e) { r.e.style.maxWidth = (r.kind === "you" ? colW * 0.82 : colW) + "px"; if (r.kind !== "you" && r.kind !== "tool" && r.kind !== "status") r.e.style.width = colW + "px"; }
      icons.style.left = cw - f(32 * 6) - f(6) + "px";
      rects.composer = [colX / ww, cy / wh, colW / ww, f(76) / wh];
      rects.sidebar = [0, 0, sw / ww, 1];
      rects.pane = [(ww - pw) / ww, 0, pw / ww, 1];
      return { colW, colX, cy };
    }
    let L = layout(0);
    return {
      update(lt, dur, exitK) {
        // pane slide
        const pk = paneAt == null ? 0 : paneAt < 0 ? 1 : E.inout3(prog(lt, paneAt, 0.55));
        const pw = paneW * pk;
        const lw = pw >= mainW - 1 ? 0 : pw;
        if (Math.abs(lw - layoutW) > 0.5) { L = layout(lw); layoutW = lw; }
        panel.style.transform = tf({ x: -pw });
        if (shot && pane.scroll) { const sk = E.inout3(prog(lt, pane.scrollAt ?? (paneAt + 1), pane.scrollDur ?? 2.5)); shot.style.transform = tf({ y: -Math.max(0, shot._h - shot._view) * pane.scroll * sk }); }
        // composer: typing
        const typing = rows.find((r) => r.kind === "you" && lt >= r.start && lt < r.show);
        const busy = rows.some((r) => r.kind !== "you" && lt >= r.start) && !rows.every((r) => lt >= (r.end ?? r.start) + 0.6) && !typing;
        const n = typing ? Math.floor(prog(lt, typing.start, typing.end - typing.start) * typing.ev.you.length) : 0;
        field.textContent = typing ? typing.ev.you.slice(0, n) : (sc.placeholder || "⏎ to send, ⌘⏎ to queue for later");
        field.style.color = typing ? C.ink : C.ph;
        field.style.maxWidth = L.colW - f(130) + "px"; field.style.overflow = "hidden"; field.style.direction = typing && field.scrollWidth > L.colW - f(130) ? "rtl" : "ltr";
        caret.style.left = f(48) + (typing ? Math.min(field.offsetWidth, L.colW - f(130)) : 0) + f(1) + "px";
        caret.style.opacity = exitK === 0 && (typing || Math.floor(lt * 2.2) % 2 === 0) ? 1 : 0;
        stopB.style.opacity = busy ? 1 : 0;
        // feed
        const gap = f(16);
        let y = 0; const shown = [];
        for (const r of rows) {
          if (!r.e) continue;
          if (lt < r.show) { r.e.style.opacity = 0; continue; }
          if (r.kind === "status" && lt > r.end + 0.3) { r.e.style.opacity = 0; continue; }
          if (r.kind === "say") { const nn = Math.floor(prog(lt, r.start, r.end - r.start) * r.full.length); const cut = r.full.slice(0, nn).replace(/\S*$/, (m) => (nn >= r.full.length ? m : "")); r.e.innerHTML = md(cut) || "&nbsp;"; }
          if (r.kind === "plan") r.doneN = r.done0;
          if (r.kind === "status") { const sec = r.e.querySelector(".sec"); sec.textContent = Math.max(1, Math.round((lt - r.start) * (r.ev.speed || 6))) + "s ▸";
            r.e.querySelector(".dots").innerHTML = [0, 1, 2, 3].map((i) => `<span style="display:inline-block;width:${f(4)}px;height:${f(4)}px;margin:${f(1)}px;border-radius:50%;background:${C.orange};opacity:${0.35 + 0.65 * ((Math.floor(lt * 6) + i) % 4 === 0)}"></span>`).join(""); }
          shown.push(r);
        }
        for (const r of rows) if (r.kind === "check" && lt >= r.start && r.target && lt >= r.target.show) r.target.doneN = Math.max(r.target.doneN || 0, r.ev.check + 1);
        for (const r of rows) if (r.kind === "plan" && r.items) r.items.forEach((it, i) => { const nDone = r.doneN || 0; it.children[0].innerHTML = mark(i < nDone ? "done" : i === nDone ? "now" : "todo"); it.children[1].style.color = i < nDone ? C.mute : C.ink; });
        for (const r of shown) { r.h = r.e.offsetHeight; r.w = r.e.offsetWidth; r.y = y; y += r.h + gap; }
        const feedTop = f(44) + f(28), feedH = L.cy - f(20) - feedTop;
        const over = Math.max(0, y - gap - feedH);
        feed.style.top = feedTop - over + "px";
        for (const r of shown) {
          const kk = E.out3(prog(lt, r.show, 0.3));
          r.e.style.opacity = kk.toFixed(3);
          r.e.style.transform = tf({ x: r.kind === "you" ? L.colW - r.w : 0, y: r.y + (1 - kk) * f(10) });
          if (r.kind === "ask") {
            const pick = r.ev.pick ?? 0, b = r.btns[pick], ck = prog(lt, r.end - 0.15, 0.2);
            r.btns.forEach((bb, i) => { const on = i === pick && lt >= r.end - 0.1; bb.style.background = on ? C.ink : "#fff"; bb.style.color = on ? "#fff" : C.ink; bb.style.borderColor = on ? C.ink : "#d6d6d6"; });
            if (lt >= r.show && lt < r.end + 0.5) {
              const bx = L.colX + b.offsetLeft + b.offsetWidth * 0.55, by = feedTop - over + r.y + b.offsetTop + b.offsetHeight * 0.6;
              const mk = E.inout3(prog(lt, r.show + 0.25, r.end - r.show - 0.4));
              cur.style.opacity = 1; cur.style.transform = tf({ x: lerp(bx + f(140), bx, mk), y: lerp(by + f(90), by, mk), s: 1 - 0.12 * Math.sin(Math.PI * ck) });
            } else if (lt >= r.end + 0.5 && lt < r.end + 0.8) cur.style.opacity = 0;
          }
        }
        if (!rows.some((r) => r.kind === "ask" && lt >= r.show && lt < r.end + 0.5)) cur.style.opacity = 0;
        if (shown.length) { const lr = shown[shown.length - 1]; rects.last = [L.colX / ww, (feedTop - over + lr.y) / wh, L.colW / ww, lr.h / wh]; }
        // camera: window entrance, then zoom keys on named parts. A key resolves to the window's scale and top-left;
        // a key with `to` puts that part's centre mid-frame at the scale where it fills `fill` of the frame.
        const enter = sc.cont ? 1 : E.out5(prog(lt, 0, 0.6));
        const at = (key) => {
          // "last" is frozen the first time it's used, so rows arriving later don't move the shot
          const rr = !key || key.to == null ? null : key.to === "last" ? (key._r = key._r || (rects.last && rects.last.slice())) : typeof key.to === "string" ? rects[key.to] : key.to;
          if (!rr) return { s: 1, x: wx, y: top };
          const fill = key.fill ?? 0.8, z = clamp(Math.min(fill * W / (rr[2] * ww), fill * H / (rr[3] * wh)), 1, key.max ?? 2.6);
          let x = W / 2 - z * (rr[0] + rr[2] / 2) * ww, y = H / 2 - z * (rr[1] + rr[3] / 2) * wh;
          // once the zoomed window is wider/taller than the frame, keep it covering the frame (no background at the edges)
          if (z * ww >= W) x = clamp(x, W - z * ww, 0);
          if (z * wh >= H) y = clamp(y, H - z * wh, 0);
          return { s: z, x, y };
        };
        let cam = at(null);
        if (camKeys && camKeys.length) {
          let i = camKeys.findIndex((kq) => kq.at > lt);
          if (i < 0) cam = at(camKeys[camKeys.length - 1]);
          else {
            const b = camKeys[i], a = i > 0 ? camKeys[i - 1] : null, d = b.dur ?? 0.9;
            const A = at(a), Bk = at(b), q = E.inout3(prog(lt, b.at - d, d));
            cam = lt < b.at - d ? A : { s: lerp(A.s, Bk.s, q), x: lerp(A.x, Bk.x, q), y: lerp(A.y, Bk.y, q) };
          }
        }
        wrap.style.transformOrigin = "0 0";
        wrap.style.transform = tf({ x: cam.x, y: cam.y + (1 - enter) * H * 0.05, s: cam.s * lerp(0.97, 1, enter) });
        for (const b of badges) b.style.opacity = clamp(1 - (cam.s - 1.15) * 4).toFixed(3);
        setFx(wrap, clamp(enter * 1.5) * (1 - exitK), (1 - enter) * 12 * S + exitK * 12 * S);
        if (tb) tb.update(lt, times, exitK);
      },
      cues() {
        const c = sc.cont ? [] : [{ t: 0.02, name: "swish", gain: 0.3 }];
        for (const r of rows) {
          if (r.kind === "you") { const n = r.ev.you.length; for (let i = 0; i < n; i += 2) c.push({ t: r.start + (i / n) * (r.end - r.start), name: "key" + (1 + (i % 3)), gain: 0.16 }); c.push({ t: r.end + 0.1, name: "enter", gain: 0.32 }); }
          else if (r.kind === "ask") c.push({ t: r.end - 0.08, name: "click", gain: 0.4 });
          else if (r.kind === "tool" || r.kind === "check") c.push({ t: r.start, name: "click", gain: 0.1 });
          else if (r.kind === "pane") c.push({ t: r.start, name: "swish", gain: 0.2 });
        }
        if (tb) c.push(...tb.cues(times));
        return c;
      },
    };
  };

  // flow chips: 2.7K Clicks -> 6.5% -> 129 Leads ...
  B.chips = (ctx) => {
    const sc = ctx.sc, light = isLight(sc.bg);
    let fs = (sc.fontSize || 64) * S * (H > W ? 0.8 : 1);
    if (!sc.fontSize) {   // few short chips: grow them to fill ~80% of the width (up to 2x)
      const est = (sc.items || []).reduce((a, it) => a + (/^(→|->)/.test(it) ? 1.67 : it.length * 0.52 + 0.92) * fs, 0);
      if (est < W * 0.8) fs *= Math.min(1.9, (W * 0.8) / est);
    }
    const row = el("div", "abs", ctx.root);
    const chips = (sc.items || []).map((it) => {
      const arrow = it.startsWith("→") || it.startsWith("->");
      const d = el("div", "chip " + (arrow ? "arrow" : "box"), row);
      d.style.fontSize = fs + "px"; d.style.fontWeight = 500;
      if (!light && !arrow) { d.style.background = "#151518"; d.style.boxShadow = "0 0 0 1px rgba(255,255,255,.08)"; }
      if (arrow) {
        const pct = it.replace(/^(→|->)\s*/, "");
        d.style.width = fs * 1.55 + "px"; d.style.height = fs * 2.1 + "px"; d.style.borderRadius = fs * 0.3 + "px";
        el("div", "", d, "→").style.fontSize = fs * 0.9 + "px";
        if (pct) { const p = el("div", "pct", d, esc(pct)); p.style.fontSize = fs * 0.62 + "px"; p.style.padding = `${fs * 0.06}px ${fs * 0.22}px`; p.style.marginTop = fs * 0.12 + "px"; }
      } else {
        const m = it.match(/^(\S+)\s+(.*)$/) || [null, it, ""];
        d.innerHTML = `<span>${esc(m[1])}</span>${m[2] ? `<span class="lbl">&nbsp;${esc(m[2])}</span>` : ""}`;
        d.style.height = fs * 1.5 + "px"; d.style.padding = `0 ${fs * 0.4}px`; d.style.borderRadius = fs * 0.22 + "px";
      }
      return { d, arrow };
    });
    const gap = fs * 0.12;
    let widths = null;
    const n = chips.length;
    const at = chips.map((_, i) => (sc.at && sc.at[i] != null ? sc.at[i] : 0.2 + (i / Math.max(1, n - 1)) * Math.min(ctx.dur * 0.75, n * 0.45)));
    if (!sc.at && ctx.words.length) {   // a chip appears when its label is spoken (voice ~ "voices"); arrows just before
      let j = 0, prev = 0.1;
      chips.forEach((c, i) => {
        if (c.arrow) return;
        const key = norm(sc.items[i].split(/\s+/).pop()).slice(0, 4);
        const q = ctx.words.findIndex((w, k) => k >= j && key && norm(w.w).startsWith(key));
        at[i] = q >= 0 ? Math.max(prev, ctx.words[q].s - 0.06) : (i === 0 ? 0.1 : prev + 0.3);
        if (q >= 0) j = q + 1;
        prev = at[i];
      });
      chips.forEach((c, i) => { if (c.arrow) at[i] = Math.max(0.05, (at[i + 1] ?? at[i - 1] + 0.3) - 0.18); });
    }
    return {
      update(lt, dur, exitK) {
        if (!widths) widths = chips.map((c) => c.d.offsetWidth);
        let x = 0; const xs = [];
        chips.forEach((c, i) => { xs.push(x); x += widths[i] + gap; });
        // camera follows the newest chip
        let focusX = 0;
        chips.forEach((c, i) => { const k = E.out3(prog(lt, at[i], 0.5)); if (k > 0) focusX = lerp(focusX, xs[i] + widths[i] / 2, k); });
        const total = x - gap;
        const offset = total < W * 0.84 ? (W - total) / 2 : Math.min(W * 0.08, W * 0.62 - focusX);
        chips.forEach((c, i) => {
          const k = E.back(prog(lt, at[i], 0.45)), k0 = prog(lt, at[i], 0.2);
          const hgt = c.arrow ? fs * 2.1 : fs * 1.5;
          c.d.style.transform = tf({ x: offset + xs[i], y: H / 2 - hgt / 2, s: lerp(0.8, 1, k) });
          setFx(c.d, k0, (1 - k0) * 10 * S);
        });
        setFx(row, 1 - exitK, exitK * 14 * S);
      },
      cues: () => at.map((t, i) => ({ t, name: chips[i].arrow ? "swish" : "pop", gain: chips[i].arrow ? 0.25 : 0.4 })),
    };
  };


  // floating tag chips around a centred line (the seo.party hero look). items: "Claude Code", "# Link building", "seo-audit ✓"
  B.tags = (ctx) => {
    const sc = ctx.sc, light = isLight(sc.bg), portrait = H > W;
    const tb = TextBlock(ctx.root, sc.text ?? sc.vo, { size: sc.size || "l", color: light ? theme.ink : theme.paper, align: "center", vpos: "center",
      region: portrait ? { x: W * 0.07, y: H * 0.4, w: W * 0.86, h: H * 0.2 } : { x: W * 0.28, y: 0, w: W * 0.44, h: H }, mode: sc.mode, weight: sc.weight || 600 });
    const times = ctx.times(tb.toks.map((t) => t.text));
    const fs = (sc.fontSize || 34) * S * (portrait ? 0.9 : 1);
    const rnd = (k) => { const x = Math.sin(k * 91.7 + 13.1) * 43758.5453; return x - Math.floor(x); };
    const items = sc.items || [];
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", W); svg.setAttribute("height", H); svg.style.position = "absolute"; svg.style.left = 0; svg.style.top = 0;
    ctx.root.appendChild(svg);
    const tags = items.map((it, i) => {
      const d = el("div", "tag" + (it.dark ? " tag-dark" : ""), ctx.root);
      const label = (typeof it === "string" ? it : it.label);
      const hash = label.startsWith("# "), check = label.endsWith(" ✓");
      const text = label.replace(/^# /, "").replace(/ ✓$/, "");
      d.style.fontSize = fs + "px"; d.style.padding = `${fs * 0.42}px ${fs * 0.62}px`;
      d.innerHTML = (hash ? `<span class="hash">#</span>` : "") + `<span>${esc(text)}</span>` +
        (check ? `<span class="check" style="width:${fs * 0.72}px;height:${fs * 0.72}px;font-size:${fs * 0.45}px">✓</span>` : "");
      // two columns either side of the text (landscape) or bands above/below (portrait)
      const side = i % 2, row = Math.floor(i / 2), rows = Math.ceil(items.length / 2);
      const f = rows > 1 ? row / (rows - 1) : 0.5;
      let x, y;
      if (portrait) { x = W * (0.08 + rnd(i) * 0.5); y = side ? H * (0.66 + f * 0.24) : H * (0.08 + f * 0.24); }
      else { x = side ? W * (0.71 + rnd(i) * 0.12) : W * (0.03 + rnd(i) * 0.12); y = H * (0.14 + f * 0.68) + (rnd(i + 7) - 0.5) * H * 0.06; }
      const at = typeof it === "object" && it.at != null ? it.at : 0.1 + i * (sc.stagger ?? 0.12);
      return { d, x, y, rz: (rnd(i + 3) - 0.5) * 9, side, at };
    });
    const lines = [];
    tags.forEach((t, i) => { const n = tags[i + 2]; if (n) { const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
      l.setAttribute("stroke", light ? "#E1E2E5" : "#333438"); l.setAttribute("stroke-width", 1.5 * S); l.setAttribute("stroke-dasharray", `${4 * S} ${5 * S}`);
      svg.appendChild(l); lines.push({ l, a: t, b: n }); } });
    let sized = false;
    return {
      update(lt, dur, exitK) {
        if (!sized) {   // keep chips inside the frame and off the centred line
          const tl = tb.width ? (W - tb.width) / 2 - W * 0.02 : W * 0.28, tr = tb.width ? (W + tb.width) / 2 + W * 0.02 : W * 0.72;
          tags.forEach((t) => {
            t.w = t.d.offsetWidth; t.h = t.d.offsetHeight;
            if (!portrait) { if (t.side) t.x = Math.min(Math.max(t.x, tr), W * 0.97 - t.w); else t.x = Math.max(W * 0.03, Math.min(t.x, tl - t.w)); }
            else t.x = Math.min(t.x, W * 0.95 - t.w);
          });
          sized = true;
        }
        for (const t of tags) {
          const k = E.out5(prog(lt, t.at, 0.7));
          const fx = Math.sin(lt * 0.7 + t.rz) * 6 * S, fy = Math.cos(lt * 0.9 + t.rz) * 5 * S;
          t.cx = t.x + t.w / 2 + fx; t.cy = t.y + t.h / 2 + fy + (1 - k) * 30 * S;
          t.d.style.transform = tf({ x: t.x + fx, y: t.y + fy + (1 - k) * 30 * S, rz: t.rz, s: lerp(0.9, 1, k) });
          setFx(t.d, clamp(k * 1.3) * (1 - exitK), (1 - k) * 10 * S + exitK * 10 * S);
          t.k = k;
        }
        for (const { l, a, b } of lines) {
          l.setAttribute("x1", a.cx); l.setAttribute("y1", a.cy); l.setAttribute("x2", b.cx); l.setAttribute("y2", b.cy);
          l.style.opacity = (Math.min(a.k, b.k) * 0.9 * (1 - exitK)).toFixed(3);
        }
        tb.update(lt, times, exitK);
      },
      cues() { return [...tags.map((t) => ({ t: t.at, name: "pop", gain: 0.18 })), ...tb.cues(times)]; },
    };
  };

  // instagram CTA on the creator's own profile: Follow is tapped on the second spoken word, the comment sheet slides up,
  // the comment word types in as it's spoken and posts. phase "sent" holds that state and drops a DM banner on the third word.
  // profile: handle, name, posts, followers, following, bio, link, highlights (labels). items: avatar, highlights strip, grid.
  B.igcta = (ctx) => {
    const sc = ctx.sc, p = sc.profile, portrait = H > W, sent = sc.phase === "sent", word = sc.word || "VSL";
    const region = portrait ? { x: W * 0.07, y: H * 0.075, w: W * 0.86, h: H * 0.19 } : { x: W * 0.05, y: 0, w: W * 0.48, h: H };
    const tb = TextBlock(ctx.root, sc.text ?? sc.vo, { size: sc.size || "l", color: theme.paper, align: "center", vpos: "center", region, mode: sc.mode, weight: sc.weight });
    const times = ctx.times(tb.toks.map((t) => t.text));
    const ww = portrait ? W * 0.84 : W * 0.36, k = ww / 390, f = (px) => px * k;
    const wx = portrait ? (W - ww) / 2 : W * 0.58, wy = portrait ? H * 0.3 : H * 0.07, vis = (H - wy) / k;
    const wrap = el("div", "abs", ctx.root);
    Object.assign(wrap.style, { left: wx + "px", top: wy + "px", width: ww + "px", height: H - wy + f(40) + "px", background: "#fff", color: "#000", overflow: "hidden",
      borderRadius: f(38) + "px", boxShadow: `0 ${24 * S}px ${110 * S}px rgba(0,0,0,0.55)`, fontFamily: '-apple-system, "SF Pro Text", "Inter", system-ui, sans-serif' });
    const put = (parent, x, y, html, style = {}) => {
      const d = el("div", "abs", parent, html);
      Object.assign(d.style, { left: f(x) + "px", top: f(y) + "px", fontSize: f(14) + "px", lineHeight: 1.25, whiteSpace: "pre" }, style);
      return d;
    };
    const center = (cx, w) => ({ left: f(cx - w / 2) + "px", width: f(w) + "px", textAlign: "center" });
    const img = (src, parent, x, y, w, h, style = {}) => {
      const m = ctx.media(src).make(parent);
      Object.assign(m.style, { position: "absolute", left: f(x) + "px", top: f(y) + "px", width: f(w) + "px", height: f(h) + "px", objectFit: "cover" }, style);
      return m;
    };
    const badge = `<svg viewBox="0 0 24 24" width="${f(19)}" height="${f(19)}" style="vertical-align:${-f(3)}px;margin-left:${f(5)}px"><path fill="#0095F6" d="M12 1l2.6 2.2 3.4-.4 1 3.3 3 1.6-1.2 3.3 1.2 3.2-3 1.6-1 3.3-3.4-.4L12 22l-2.6-2.2-3.4.4-1-3.3-3-1.6L3.2 12 2 8.7l3-1.6 1-3.3 3.4.4z"/><path d="M8 12.2l2.7 2.7L16.2 9.4" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const you = (parent, x, y, d) => put(parent, x, y, `<svg viewBox="0 0 24 24" width="${f(d * 0.62)}" height="${f(d * 0.62)}"><circle cx="12" cy="8" r="5" fill="#fff"/><path d="M2 24c1-7 5-10 10-10s9 3 10 10z" fill="#fff"/></svg>`,
      { width: f(d) + "px", height: f(d) + "px", borderRadius: "50%", background: "#c7c7cc", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" });

    put(wrap, 16, 16, `${esc(p.handle)}${badge}`, { fontSize: f(21), fontWeight: 700 });
    img(sc.items[0].src, wrap, 16, 60, 88, 88, { borderRadius: "50%" });
    const stat = (cx, n, label) => { const d = put(wrap, 0, 80, esc(n), { ...center(cx, 80), fontSize: f(18), fontWeight: 700 }); put(wrap, 0, 104, label, center(cx, 80)); return d; };
    stat(158, p.posts, "posts");
    const fol = stat(246, p.followers, "followers");
    stat(334, p.following, "following");
    put(wrap, 16, 158, esc(p.name), { fontWeight: 700 });
    put(wrap, 16, 177, esc(p.bio));
    put(wrap, 16, 196, esc(p.link), { color: "#00376B", fontWeight: 500 });
    const btn = put(wrap, 16, 228, "Follow", { ...{ width: f(176) + "px", height: f(36) + "px", lineHeight: f(36) + "px" }, textAlign: "center", borderRadius: f(9) + "px", fontWeight: 600, fontSize: f(15), background: "#0095F6", color: "#fff" });
    put(wrap, 198, 228, "Message", { width: f(176) + "px", height: f(36) + "px", lineHeight: f(36) + "px", textAlign: "center", borderRadius: f(9) + "px", fontWeight: 600, fontSize: f(15), background: "#EFEFEF" });
    const col = 78, hx = 12;
    img(sc.items[1].src, wrap, hx, 278, col * 4, col * 4 * 202 / 752);
    (p.highlights || []).forEach((t, i) => put(wrap, 0, 362, esc(t), { ...center(hx + col * (i + 0.5), col), fontSize: f(12) }));
    put(wrap, 0, 388, "", { width: "100%", height: "1px", background: "#dbdbdb" });
    img(sc.items[2].src, wrap, 0, 392, 390, 390 * 506 / 1175);

    const dim = put(wrap, 0, 0, "", { width: "100%", height: "100%", background: "#000", opacity: 0 });
    const sheetY = 276, sh = vis - sheetY;
    const sheet = put(wrap, 0, sheetY, "", { width: "100%", height: f(sh + 40) + "px", background: "#fff", borderRadius: `${f(18)}px ${f(18)}px 0 0`, boxShadow: `0 ${-f(4)}px ${f(24)}px rgba(0,0,0,0.18)` });
    put(sheet, 0, 8, "", { left: f(177) + "px", width: f(36) + "px", height: f(4) + "px", borderRadius: f(2) + "px", background: "#c7c7cc" });
    put(sheet, 0, 20, "Comments", { ...center(195, 200), fontSize: f(16), fontWeight: 700 });
    put(sheet, 0, 48, "", { width: "100%", height: "1px", background: "#efefef" });
    const row = put(sheet, 0, 0, "", { width: "100%", height: f(56) + "px", top: f(60) + "px" });
    you(row, 16, 4, 40);
    put(row, 68, 3, `<b>you</b> <span style="color:#8e8e8e">now</span>`, { fontSize: f(14) });
    put(row, 68, 22, esc(word), { fontSize: f(22), fontWeight: 600 });
    const inY = sh - 64;
    you(sheet, 16, inY, 40);
    const field = put(sheet, 66, inY, "", { width: f(308) + "px", height: f(40) + "px", borderRadius: f(20) + "px", border: "1px solid #dbdbdb" });
    const ph = put(field, 16, 0, `Add a comment for ${esc(p.handle)}...`, { lineHeight: f(40) + "px", color: "#8e8e8e", fontSize: f(15) });
    const typed = put(field, 16, 0, "", { lineHeight: f(40) + "px", fontSize: f(22), fontWeight: 600 });
    const post = put(field, 250, 0, "Post", { lineHeight: f(40) + "px", color: "#0095F6", fontWeight: 600, fontSize: f(15), opacity: 0 });

    const dm = put(wrap, 12, 12, "", { width: f(366) + "px", height: f(72) + "px", borderRadius: f(20) + "px", background: "#f5f5f7", boxShadow: `0 ${f(6)}px ${f(26)}px rgba(0,0,0,0.28)`, opacity: 0 });
    img(sc.items[0].src, dm, 12, 12, 48, 48, { borderRadius: "50%" });
    put(dm, 72, 14, `<b>${esc(p.handle)}</b>`, { fontSize: f(16) });
    put(dm, 72, 37, "sent you a message", { fontSize: f(15), color: "#444" });
    put(dm, 322, 15, "now", { fontSize: f(13), color: "#8e8e8e" });

    const dot = put(wrap, 0, 0, "", { width: f(40) + "px", height: f(40) + "px", borderRadius: "50%", background: "rgba(0,0,0,0.28)", border: `${f(2.5)}px solid rgba(255,255,255,0.95)`, boxSizing: "border-box", opacity: 0 });
    const w = ctx.words, at = (i, d) => (w[i] ? w[i].s : d);
    const follow = at(0, 0.1), tap = at(1, 0.4), then = at(2, 0.55), comment = at(3, 0.7), said = at(4, 1.0), sendT = at(2, 0.4), posted = said + 0.3;
    const btnPt = [104, 246], inPt = [190, sheetY + inY + 20], from = [250, 330];
    const count = String(p.followers), bumped = (Number(count.replace(/,/g, "")) + 1).toLocaleString("en-US");
    return {
      update(lt, dur, exitK = 0) {
        tb.update(lt, times, exitK);
        const rise = sent ? 1 : E.out3(prog(lt, 0, 0.2));
        wrap.style.transform = `translateY(${((1 - rise) * f(70)).toFixed(1)}px)`;
        wrap.style.opacity = rise.toFixed(3);
        const on = sent || lt >= tap + 0.03;
        btn.textContent = on ? "Following" : "Follow";
        btn.style.background = on ? "#EFEFEF" : "#0095F6"; btn.style.color = on ? "#000" : "#fff";
        const press = sent ? 0 : Math.max(0, 1 - Math.abs(lt - tap) / 0.09);
        btn.style.transform = `scale(${(1 - press * 0.05).toFixed(4)})`;
        fol.textContent = on ? bumped : count;
        const up = sent ? 1 : E.out3(prog(lt, then - 0.02, 0.16));
        sheet.style.transform = `translateY(${((1 - up) * f(sh + 50)).toFixed(1)}px)`;
        dim.style.opacity = (up * 0.18).toFixed(3);
        const isPosted = sent || lt >= posted, n = sent ? 0 : isPosted ? 0 : Math.round(prog(lt, said, 0.14) * word.length);
        typed.textContent = word.slice(0, n); ph.style.opacity = n ? 0 : 1; post.style.opacity = n ? 1 : 0;
        row.style.opacity = isPosted ? 1 : 0;
        const pop = sent ? 1 : E.out3(prog(lt, posted, 0.14));
        row.style.transform = `translateY(${((1 - pop) * f(14)).toFixed(1)}px)`;
        if (sent) {
          const d = E.out3(prog(lt, sendT - 0.05, 0.22));
          dm.style.opacity = d.toFixed(3); dm.style.transform = `translateY(${((d - 1) * f(96)).toFixed(1)}px)`;
          dot.style.opacity = 0;
        } else {
          const toBtn = E.inout3(prog(lt, follow - 0.02, Math.max(0.1, tap - follow - 0.02)));
          const toIn = E.out3(prog(lt, then + 0.02, Math.max(0.1, comment - then)));
          const x = lerp(lerp(from[0], btnPt[0], toBtn), inPt[0], toIn), y = lerp(lerp(from[1], btnPt[1], toBtn), inPt[1], toIn);
          const fade = prog(lt, 0.02, 0.1) * (1 - prog(lt, said + 0.02, 0.12));
          dot.style.opacity = fade.toFixed(3);
          const s = 1 - 0.28 * Math.max(press, Math.max(0, 1 - Math.abs(lt - (comment + 0.08)) / 0.09));
          dot.style.transform = `translate(${f(x - 20).toFixed(1)}px,${f(y - 20).toFixed(1)}px) scale(${s.toFixed(3)})`;
        }
      },
      cues() {
        const c = tb.cues(times);
        if (sent) c.push({ t: sendT - 0.03, name: "ding", gain: 0.45 });
        else {
          c.push({ t: tap, name: "click", gain: 0.6 }, { t: comment + 0.08, name: "click", gain: 0.35 });
          [...word].forEach((_, i) => c.push({ t: said + i * 0.045, name: "key" + (1 + (i % 3)), gain: 0.3 }));
          c.push({ t: posted, name: "pop", gain: 0.3 });
        }
        return c;
      },
    };
  };

  // twinkling four-point stars around the frame (the app-ad style); kept off the middle where the subject is
  function sparkles(root, n, seed = 1) {
    const rnd = (k) => { const x = Math.sin(k * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); };
    const stars = [];
    for (let i = 0; i < n; i++) {
      let x = rnd(i * 3 + 1), y = rnd(i * 3 + 2);
      if (Math.abs(x - 0.5) < 0.22 && Math.abs(y - 0.5) < 0.3) x = x < 0.5 ? x - 0.22 : x + 0.22;
      const d = el("div", "abs", root), sz = (10 + rnd(i * 3 + 3) * 22) * S;
      d.innerHTML = `<svg width="${sz}" height="${sz}" viewBox="0 0 20 20"><path d="M10 0 C11 7 13 9 20 10 C13 11 11 13 10 20 C9 13 7 11 0 10 C7 9 9 7 10 0Z" fill="#fff"/></svg>`;
      d.style.transform = tf({ x: clamp(x, 0.03, 0.97) * W, y: clamp(y, 0.05, 0.95) * H });
      stars.push({ d, ph: rnd(i + 9) * 6.28, sp: 1.2 + rnd(i + 5) * 2.2 });
    }
    return (lt, k = 1) => { for (const s of stars) { const tw = (Math.sin(lt * s.sp + s.ph) + 1) / 2; s.d.style.opacity = (k * (0.25 + 0.75 * tw * tw)).toFixed(3); } };
  }

  // 3D phone (the app-ad style): a screen recording or screenshot inside an iPhone that a 3D camera flies around.
  // cam: "rise" | "hero" | "flyover" | "closeup" (with `to`) | keys [{at, rx, ry, rz, x, y, s, blur}] (x/y: fractions of the frame)
  B.phone = (ctx) => {
    const sc = ctx.sc, light = isLight(sc.bg), portrait = H > W;
    const media = ctx.media(sc.src);
    let tb = null, cx0 = 0;
    if (sc.text) {
      const side = sc.side || "left";
      const region = side === "right" ? { x: W * 0.56, y: 0, w: W * 0.38, h: H } : { x: W * 0.06, y: 0, w: W * 0.38, h: H };
      tb = TextBlock(ctx.root, sc.text, { size: sc.size || "m", color: light ? theme.ink : theme.paper, align: "left", vpos: "center", region, mode: sc.mode, weight: sc.weight });
      cx0 = (side === "right" ? -0.2 : 0.2) * W;
    }
    const times = tb ? ctx.times(tb.toks.map((x) => x.text)) : [];
    const stars = sc.sparkles ? sparkles(ctx.root, sc.sparkles, sc.seed || 3) : null;
    const view = el("div", "layer", ctx.root);
    view.style.perspective = (sc.persp || 1900) * S + "px";
    const world = el("div", "l3", view);
    // the phone is laid out at the recording's own pixel size and scaled down by the camera, so close-ups stay sharp
    // (Chrome rasterises a video at its layout size before the 3D transform scales it)
    const target = H * (sc.height || (portrait ? 0.66 : 0.92)), L = Math.max(1, media.h / target);
    const sh = target * L, swd = sh * (media.w / media.h);          // screen size (layout px)
    const bz = swd * 0.035, bw = swd + bz * 2, bh = sh + bz * 2, r = bw * 0.155;
    const slab = (z, col) => { const d = el("div", "l3 phone-slab", world); Object.assign(d.style, { width: bw + "px", height: bh + "px", borderRadius: r + "px", background: col, transform: `translate3d(${-bw / 2}px, ${-bh / 2}px, ${z}px)` }); return d; };
    const depth = bw * 0.075;
    for (let i = 7; i >= 1; i--) slab(-depth * (i / 7), i === 7 ? "#1a1b20" : `linear-gradient(135deg, #8d9099, #3b3d44 45%, #a7aab2 70%, #34363c)`);
    const body = slab(0, "linear-gradient(135deg, #b9bcc4, #50535b 40%, #c9ccd3 65%, #45474e)");
    body.classList.add("phone-body");
    const bezel = el("div", "abs phone-bezel", body); Object.assign(bezel.style, { left: bz * 0.25 + "px", top: bz * 0.25 + "px", width: bw - bz * 0.5 + "px", height: bh - bz * 0.5 + "px", borderRadius: r * 0.96 + "px" });
    const screen = el("div", "abs phone-screen", body); Object.assign(screen.style, { left: bz + "px", top: bz + "px", width: swd + "px", height: sh + "px", borderRadius: r * 0.84 + "px" });
    const m = media.make(screen); m.style.width = "100%"; m.style.height = "100%"; m.style.objectFit = "cover";
    if (sc.status !== false) {   // a clean status bar over the recording's own (8:00, island, signal, battery)
      const dark = sc.status === "dark";
      const bar = el("div", "abs", screen); Object.assign(bar.style, { left: 0, top: 0, width: swd + "px", height: sh * 0.056 + "px", background: dark ? "#000" : "#fff" });
      const fg = dark ? "#fff" : "#000", fs = sh * 0.02;
      // time and icons sit centred in the "ears" either side of the island, clear of the rounded corners (like iOS)
      const tm = el("div", "abs", bar, esc(sc.time || "8:00")); Object.assign(tm.style, { left: swd * 0.06 + "px", width: swd * 0.26 + "px", textAlign: "center", top: sh * 0.019 + "px", fontSize: fs + "px", fontWeight: 600, color: fg, letterSpacing: "-0.01em", fontFamily: "Inter, system-ui, sans-serif" });
      const rt = el("div", "abs", bar); Object.assign(rt.style, { left: "auto", right: swd * 0.09 + "px", top: sh * 0.024 + "px", display: "flex", gap: fs * 0.3 + "px", alignItems: "flex-end" });
      [0.35, 0.55, 0.75, 0.95].forEach((hh) => { const b = el("div", "", rt); Object.assign(b.style, { width: fs * 0.18 + "px", height: fs * 0.62 * hh + "px", background: fg, borderRadius: fs * 0.05 + "px" }); });
      const bat = el("div", "", rt); Object.assign(bat.style, { width: fs * 1.25 + "px", height: fs * 0.6 + "px", border: `${fs * 0.07}px solid ${fg}`, borderRadius: fs * 0.18 + "px", marginLeft: fs * 0.25 + "px", boxSizing: "border-box", padding: fs * 0.06 + "px" });
      el("div", "", bat).style.cssText = `width:80%;height:100%;background:${fg};border-radius:${fs * 0.08}px`;
    }
    const island = el("div", "abs", screen); Object.assign(island.style, { left: swd * 0.357 + "px", top: sh * 0.012 + "px", width: swd * 0.286 + "px", height: sh * 0.038 + "px", borderRadius: sh + "px", background: "#000" });
    const glare = el("div", "abs phone-glare", screen); Object.assign(glare.style, { left: 0, top: 0, width: swd + "px", height: sh + "px" });
    const fit = sc.fill || 0.7;
    const zoomTo = (rect, k) => {            // camera centred on a rect of the screen, the rect filling `fill` of the frame height
      const [rx, ry, rw, rh] = rect, s = Math.min((H * fit) / (rh * sh), (W * fit) / (rw * swd));
      return { ...k, s, x: -(((rx + rw / 2) - 0.5) * swd * s) / W, y: -(((ry + rh / 2) - 0.5) * sh * s) / H, _layout: true };
    };
    const d = ctx.dur, c = sc.cam || "hero";
    const keys = Array.isArray(c) ? c.map((k) => (k.to ? zoomTo(k.to, k) : k))
      : c === "rise" ? [{ at: 0, rx: 58, ry: 0, rz: 0, s: 0.78, y: 0.42, blur: 14 }, { at: Math.min(1.1, d * 0.5), rx: 14, ry: -10, rz: 3, s: 1, y: 0.02, blur: 0, ease: "out5" }, { at: d, rx: 14, ry: 16, rz: -4, s: 1.05, y: 0 }]
      : c === "flyover" ? [{ at: 0, rx: 42, ry: 26, rz: -32, s: 2.1, x: 0.24, y: 0.34, blur: 8 }, { at: d, rx: 30, ry: 14, rz: -24, s: 1.55, x: -0.02, y: 0.08, blur: 0, ease: "out3" }]
      : c === "closeup" ? [zoomTo(sc.to || [0, 0.6, 1, 0.4], { at: 0, rx: 36, ry: -6, rz: 0, blur: 6 }), zoomTo(sc.to || [0, 0.6, 1, 0.4], { at: d, rx: 22, ry: 4, rz: 0, blur: 0, ease: "out3" })]
      : [{ at: 0, rx: 26, ry: -40, rz: 11, s: 0.86, y: 0.06, blur: 7 }, { at: Math.min(0.9, d * 0.45), rx: 16, ry: -24, rz: 7, s: 1, y: 0, blur: 0, ease: "out5" }, { at: d, rx: 12, ry: -14, rz: 5, s: 1.06, y: 0 }];
    for (const q of keys) if (!q._layout) q.s = (q.s ?? 1) / L;   // preset/plan scales are relative to the on-screen size
    if (sc.flip) for (const q of keys) { if (q.ry != null) q.ry = -q.ry; if (q.rz != null) q.rz = -q.rz; if (q.x != null) q.x = -q.x; }   // mirror the move
    const amp = sc.amp ?? (P.look === "clean" && !Array.isArray(c) ? 0.6 : 1);   // calmer angles for the clean look
    if (amp !== 1) for (const q of keys) for (const a of ["rx", "ry", "rz"]) if (q[a] != null) q[a] *= amp;
    body.style.boxShadow = light ? `0 ${24 * S * L}px ${70 * S * L}px rgba(0,0,0,.16)`   // a soft shadow on white, not a smudge
      : `0 ${40 * S * L}px ${120 * S * L}px rgba(0,0,0,.45)`;
    return {
      update(lt, dur, exitK) {
        const k = keyAt(keys, lt, ["rx", "ry", "rz", "x", "y", "s", "blur"]);
        const enter = E.out3(prog(lt, 0, 0.35));
        world.style.transform = `translate(${W / 2 + cx0 + (k.x || 0) * W}px, ${H / 2 + (k.y || 0) * H}px) rotateX(${(k.rx || 0).toFixed(3)}deg) rotateY(${(k.ry || 0).toFixed(3)}deg) rotateZ(${(k.rz || 0).toFixed(3)}deg) scale(${(k.s ?? 1).toFixed(4)})`;
        glare.style.backgroundPosition = `${(50 + (k.ry || 0) * 2.2).toFixed(1)}% 0`;
        setFx(view, enter * (1 - exitK), (k.blur || 0) * S + exitK * 14 * S);
        if (stars) stars(lt, enter * (1 - exitK));
        if (tb) tb.update(lt, times, exitK);
      },
      cues() { const cc = []; if (tb) cc.push(...tb.cues(times)); return cc; },
      videos: media.video ? [{ v: media.video, clipIn: sc.in || 0, speed: sc.speed || 1 }] : [],
    };
  };

  // a finished shot played full frame: the app-launch skill's real-iPhone renders (or any clip). Cuts hard by default.
  // fields: src, in, speed, fit ("cover"), text (caption), pos ("top" | "bottom"), size, color
  B.clip = (ctx) => {
    const sc = ctx.sc, media = ctx.media(sc.src);
    const m = media.make(ctx.root);
    Object.assign(m.style, { position: "absolute", left: 0, top: 0, width: W + "px", height: H + "px", objectFit: sc.fit || "cover" });
    let tb = null;
    if (sc.text) {
      const bottom = sc.pos === "bottom";
      tb = TextBlock(ctx.root, sc.text, { size: sc.size || "m", color: sc.color || theme.paper, align: "center", vpos: bottom ? "bottom" : "top",
        region: { x: W * 0.07, y: H * (bottom ? 0.76 : 0.075), w: W * 0.86, h: H * 0.16 }, mode: sc.mode, weight: sc.weight });
    }
    const times = tb ? ctx.times(tb.toks.map((t) => t.text)) : [];
    return {
      update(lt, dur, exitK) { if (tb) tb.update(lt, times, exitK); },
      cues() { return tb ? tb.cues(times) : []; },
      videos: media.video ? [{ v: media.video, clipIn: sc.in || 0, speed: sc.speed || 1 }] : [],
    };
  };

  // a real-iPhone shot from the app-launch skill: its build.py composites the app into Apple's model and writes `src`.
  // (`at`/`speed` there are the recording's; here only `from` = offset into the 2.5 s move)
  B.iphone = (ctx) => {
    if (!ctx.sc.src) throw new Error(`iphone scene has no src: run app-launch's build.py on this project first`);
    const inst = B.clip({ ...ctx, sc: { ...ctx.sc, in: ctx.sc.from || 0, speed: 1 } });
    return inst;
  };

  // the App Store end card: app icon, name, a line, and Apple's "Download on the App Store" badge.
  // fields: icon (image), name (default brand.name), tagline, badge (svg path), bg
  B.store = (ctx) => {
    const sc = ctx.sc, light = isLight(sc.bg), portrait = H > W;
    const g = el("div", "layer", ctx.root);
    const iconD = (portrait ? 400 : 260) * S;
    const icon = el("img", "abs", g); icon.src = url(sc.icon || brand.mark);
    Object.assign(icon.style, { width: iconD + "px", height: iconD + "px", borderRadius: iconD * 0.2237 + "px", objectFit: "cover",
      boxShadow: light ? `0 ${18 * S}px ${50 * S}px rgba(0,0,0,.18)` : `0 0 ${90 * S}px ${hexA(theme.accent, 0.45)}` });
    const name = el("div", "abs", g, esc(sc.name || brand.name));
    Object.assign(name.style, { fontSize: (portrait ? 112 : 88) * S + "px", fontWeight: 600, letterSpacing: "-0.04em", color: light ? theme.ink : theme.paper, whiteSpace: "pre", lineHeight: 1 });
    const tag = sc.tagline ? el("div", "abs", g, esc(sc.tagline)) : null;
    if (tag) Object.assign(tag.style, { fontSize: (portrait ? 52 : 42) * S + "px", fontWeight: 500, letterSpacing: "-0.02em", color: light ? "#6B6F76" : "#a9abb2", whiteSpace: "pre", lineHeight: 1.2, textAlign: "center" });
    const badge = el("img", "abs", g); badge.src = url(sc.badge || "assets/badge.svg");
    const bh = (portrait ? 150 : 110) * S; badge.style.height = bh + "px";
    let lay = null;
    return {
      update(lt, dur, exitK) {
        if (!lay) {
          const nw = name.offsetWidth, nh = name.offsetHeight, tw = tag ? tag.offsetWidth : 0, th = tag ? tag.offsetHeight : 0;
          const bm = ctx.media(sc.badge || "assets/badge.svg"), bw = bh * bm.w / bm.h;
          const gap = 44 * S, total = iconD + gap + nh + (tag ? gap * 0.45 + th : 0) + gap * 1.3 + bh;
          const y0 = (H - total) / 2;
          lay = { icon: [W / 2 - iconD / 2, y0], name: [W / 2 - nw / 2, y0 + iconD + gap], tag: [W / 2 - tw / 2, y0 + iconD + gap + nh + gap * 0.45],
            badge: [W / 2 - bw / 2, y0 + total - bh] };
        }
        const pop = E.back(prog(lt, 0.05, 0.55)), k1 = E.out3(prog(lt, 0.3, 0.5)), k2 = E.out3(prog(lt, 0.5, 0.5)), k3 = E.out3(prog(lt, 0.75, 0.5));
        icon.style.transform = tf({ x: lay.icon[0], y: lay.icon[1], s: lerp(0.6, 1, pop) }); icon.style.opacity = clamp(pop * 1.4).toFixed(3);
        name.style.transform = tf({ x: lay.name[0], y: lay.name[1] + (1 - k1) * 30 * S }); setFx(name, k1, (1 - k1) * 10 * S);
        if (tag) { tag.style.transform = tf({ x: lay.tag[0], y: lay.tag[1] + (1 - k2) * 24 * S }); setFx(tag, k2, (1 - k2) * 8 * S); }
        badge.style.transform = tf({ x: lay.badge[0], y: lay.badge[1] + (1 - k3) * 24 * S }); badge.style.opacity = k3.toFixed(3);
        setFx(g, 1 - exitK, exitK * 12 * S);
      },
      cues: () => [{ t: 0.05, name: "pop", gain: 0.5 }],
    };
  };

  // exploded 3D view: the screenshot tips back like a page on a table and what was pulled from it rises off it.
  // items: {kind: "image", src} | {kind: "colors", colors: ["#2563EB", ...]} | {kind: "font", font, sample: "Aa"}
  //        each with label, from: [x, y] (where on the screenshot it came from), word (spoken word that lifts it), lift (px)
  B.layers = (ctx) => {
    const sc = ctx.sc, light = isLight(sc.bg), portrait = H > W;
    const media = ctx.media(sc.src);
    let tb = null;
    if (sc.text) tb = TextBlock(ctx.root, sc.text, { size: sc.size || "m", color: light ? theme.ink : theme.paper, align: "center", vpos: "center",
      region: { x: W * 0.07, y: H * (portrait ? 0.08 : 0.05), w: W * 0.86, h: H * (portrait ? 0.14 : 0.15) }, mode: sc.mode });
    const times = tb ? ctx.times(tb.toks.map((t) => t.text)) : [];
    const view = el("div", "layer", ctx.root);
    view.style.perspective = (sc.persp || 2200) * S + "px"; view.style.perspectiveOrigin = "50% 30%";
    const world = el("div", "l3", view);
    const pw = W * (sc.width || (portrait ? 0.86 : 0.54)), ph = pw * (media.h / media.w);
    const base = el("div", "l3 l3base", world);
    Object.assign(base.style, { width: pw + "px", height: ph + "px", transform: `translate3d(${-pw / 2}px, ${-ph / 2}px, 0)` });
    const bm = media.make(base); bm.style.width = "100%"; bm.style.height = "100%";
    const items = (sc.items || []).map((it, i) => {
      const card = el("div", "l3 l3card", world);
      card.style.padding = `${24 * S}px ${30 * S}px`; card.style.borderRadius = 22 * S + "px"; card.style.gap = 14 * S + "px";
      if (it.kind === "image") {
        const im = el("img", "", card); im.src = url(it.src);
        Object.assign(im.style, { width: (it.size || 116) * S + "px", height: (it.size || 116) * S + "px", objectFit: "contain", borderRadius: 18 * S + "px" });
      } else if (it.kind === "colors") {
        const row = el("div", "l3row", card); row.style.gap = 12 * S + "px";
        for (const c of it.colors || []) el("div", "l3sw", row).style.cssText =
          `width:${86 * S}px;height:${86 * S}px;border-radius:${20 * S}px;background:${c};box-shadow:inset 0 0 0 ${1.5 * S}px rgba(0,0,0,.1)`;
      } else if (it.kind === "font") {
        const a = el("div", "", card, esc(it.sample || "Aa"));
        a.style.cssText = `font-family:"${it.font}";font-size:${(it.size || 120) * S}px;line-height:1;letter-spacing:-0.03em;color:${theme.ink}`;
      }
      if (it.label) { const lab = el("div", "l3lab", card, esc(it.label)); lab.style.fontSize = 24 * S + "px"; }
      const [fx, fy] = it.from || [0.2 + 0.3 * i, 0.5];
      const shadow = el("div", "l3", world), beam = el("div", "l3 l3beam", world), ring = el("div", "l3 l3ring", world);
      beam.style.width = 3 * S + "px";
      beam.style.background = `repeating-linear-gradient(to bottom, ${theme.accent} 0 ${8 * S}px, transparent ${8 * S}px ${15 * S}px)`;
      ring.style.borderColor = theme.accent; ring.style.borderWidth = 3 * S + "px";
      let at = it.at;
      if (at == null) {   // lift when its word is spoken ("logo", "colors", "font")
        const key = norm(it.word || "").slice(0, 4);
        const q = key ? ctx.words.findIndex((w) => norm(w.w).startsWith(key)) : -1;
        at = q >= 0 ? ctx.words[q].s - 0.12 : 0.9 + i * 0.5;
      }
      return { it, card, shadow, beam, ring, x: (fx - 0.5) * pw, y: (fy - 0.5) * ph, lift: (it.lift || 230 + i * 50) * S, at };
    });
    const RX = sc.rx ?? 56, RZ = sc.rz ?? -26, tipAt = sc.tipAt ?? 0.1, tipDur = sc.tipDur ?? 1.0;
    let sized = false;
    return {
      update(lt, dur, exitK) {
        if (!sized) { for (const c of items) { c.w = c.card.offsetWidth; c.h = c.card.offsetHeight; } sized = true; }
        const enter = E.out5(prog(lt, 0, 0.6)), tip = E.inout3(prog(lt, tipAt, tipDur));
        const rx = lerp(0, RX, tip), rz = lerp(0, RZ, tip) + 7 * prog(lt, tipAt, dur) * tip;   // tip back, then a slow orbit
        const s = lerp(0.96, 1, enter) * lerp(1, sc.scale ?? 1.12, tip);
        const cy = H * (sc.text ? (portrait ? 0.58 : 0.6) : 0.5) + lerp(0, H * (sc.drop ?? 0.02), tip);
        world.style.transform = `translate(${W / 2}px, ${cy}px) rotateX(${rx.toFixed(3)}deg) rotateZ(${rz.toFixed(3)}deg) scale(${s.toFixed(4)})`;
        for (const c of items) {
          const k = E.out5(prog(lt, c.at, 0.85)), kb = E.back(prog(lt, c.at, 0.7)), z = c.lift * k;
          c.card.style.transform = `translate3d(${c.x - c.w / 2}px, ${c.y - c.h / 2}px, ${z.toFixed(2)}px) rotateZ(${-rz}deg) rotateX(${-rx}deg) scale(${lerp(0.6, 1, kb).toFixed(4)})`;
          c.card.style.opacity = clamp(k * 2.2).toFixed(3);
          Object.assign(c.beam.style, { height: Math.max(0, z - c.h * 0.35) + "px", transformOrigin: "50% 0",
            transform: `translate3d(${c.x - 1.5 * S}px, ${c.y}px, 0) rotateX(90deg)`, opacity: (clamp(k * 3) * 0.9).toFixed(3) });
          const sw = c.w * 0.9, sh = c.h * 0.7;
          Object.assign(c.shadow.style, { width: sw + "px", height: sh + "px", borderRadius: "50%", transform: `translate3d(${c.x - sw / 2}px, ${c.y - sh / 2}px, 1px)`,
            background: "radial-gradient(closest-side, rgba(0,0,0,.28), transparent)", opacity: (k * 0.9).toFixed(3) });
          const rk = prog(lt, c.at, 0.9), rr = lerp(30, 260, E.out3(rk)) * S;
          Object.assign(c.ring.style, { width: rr + "px", height: rr + "px", transform: `translate3d(${c.x - rr / 2}px, ${c.y - rr / 2}px, 2px)`,
            opacity: (rk > 0 && rk < 1 ? (1 - rk) * 0.9 : 0).toFixed(3) });
        }
        setFx(view, clamp(enter * 1.5) * (1 - exitK), (1 - enter) * 10 * S + exitK * 12 * S);
        if (tb) tb.update(lt, times, exitK);
      },
      cues() {
        const c = [{ t: 0.05, name: "swish", gain: 0.3 }];
        for (const it of items) c.push({ t: it.at, name: "pop", gain: 0.4 }, { t: it.at + 0.05, name: "swish", gain: 0.2 });
        if (tb) c.push(...tb.cues(times));
        return c;
      },
    };
  };

  // ---------- media ----------
  const mediaCache = {};
  // ---------- director look ----------
  // The cinematic 3D launch reel (reference/director.md): real UI floats in a moving 3D camera (DMs, a search bar, the
  // prompt box, a phone's comments), environments fill the frame, words slam in huge, two results sit side by side,
  // and every cut is a whip pan. Typed text is typed as it's said: each word's letters land between that word's
  // spoken start and end, so the voice and the keyboard never disagree.
  let fxId = 0;
  function hblur(parent) {   // a directional (motion) blur: CSS blur() is round, a whip pan smears sideways
    const id = "hb" + (++fxId);
    const box = el("div", "", parent); box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    box.innerHTML = `<svg width="0" height="0"><filter id="${id}" x="-60%" y="-20%" width="220%" height="140%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="0 0"/></filter></svg>`;
    const g = box.querySelector("feGaussianBlur");
    return (e, bx, by = 0) => {
      bx *= blurK; by *= blurK;
      if (bx < 0.3 && by < 0.3) { e.style.filter = "none"; return; }
      g.setAttribute("stdDeviation", `${bx.toFixed(1)} ${by.toFixed(1)}`);
      e.style.filter = `url(#${id})`;
    };
  }
  function voIndex(sc, ctx) {   // the scene's spoken tokens and times; part() finds a phrase in them, in order
    const toks = spoken(sc.vo || ""), a = toks.map(norm), times = ctx.times(toks);
    let from = 0;
    return {
      part(str, fallback = 0.15, cps = 16) {
        const p = String(str || "").split(/\s+/).filter(Boolean), pn = p.map(norm);
        for (let i = from; pn.length && i <= a.length - pn.length; i++) {
          let ok = true;
          for (let k = 0; k < pn.length; k++) if (pn[k] && a[i + k] !== pn[k]) { ok = false; break; }
          if (ok) { from = i + pn.length; return { words: p, times: times.slice(i, i + p.length), said: true }; }
        }
        let t = fallback;   // not in the voiceover: typed at a steady pace from `fallback`
        return { words: p, said: false, times: p.map((w) => { const s = t, e = t + Math.max(0.12, w.length / cps); t = e + 0.05; return { s, e }; }) };
      },
    };
  }
  const pStart = (pt) => (pt && pt.times.length ? pt.times[0].s : 0);
  const pEnd = (pt) => (pt && pt.times.length ? pt.times[pt.times.length - 1].e : 0);
  const typedAt = (pt, lt) => {
    let out = "";
    for (let k = 0; k < pt.words.length; k++) {
      const tm = pt.times[k]; if (!tm || lt < tm.s) break;
      const w = pt.words[k], n = Math.ceil(w.length * clamp((lt - tm.s) / Math.max(0.1, tm.e - tm.s)));
      out += (k ? " " : "") + w.slice(0, n);
      if (n < w.length) break;
    }
    return out;
  };
  const typeCues = (pt) => (pt ? pt.times.flatMap((tm, k) => pt.words[k].split("").map((_, ci) => ({ t: tm.s + (ci / pt.words[k].length) * (tm.e - tm.s), name: "key" + (1 + ((k + ci) % 3)), gain: 0.16 }))) : []);
  function dirCaption(ctx, str, o = {}) {   // big white words over the shot, revealed as they're said
    const portrait = H > W;
    const region = o.region || (o.pos === "bottom" ? { x: W * 0.06, y: H * 0.74, w: W * 0.88, h: H * 0.2 }
      : o.pos === "center" ? { x: W * 0.07, y: 0, w: W * 0.86, h: H }
      : o.pos === "left" ? { x: W * 0.07, y: 0, w: W * (portrait ? 0.86 : 0.44), h: H }
      : { x: W * 0.06, y: H * (portrait ? 0.07 : 0.05), w: W * 0.88, h: H * 0.22 });
    const tb = TextBlock(ctx.root, str, { size: o.size || "xl", color: o.color || "#fff", align: o.align || (o.pos === "left" ? "left" : "center"),
      vpos: o.pos === "bottom" ? "bottom" : o.pos === "center" || o.pos === "left" ? "center" : "top", region, weight: o.weight || 600, mode: o.mode });
    tb.root.style.zIndex = 20;
    tb.root.style.textShadow = `0 ${4 * S}px ${40 * S}px rgba(0,0,0,.5)`;
    return tb;
  }
  function dirCam(ctx, persp) {
    const view = el("div", "layer", ctx.root);
    view.style.perspective = (persp || 1700) * S + "px";
    return { view, world: el("div", "l3", view) };
  }
  const camTf = (k) => `translate(${(W / 2 + (k.x || 0) * W).toFixed(1)}px, ${(H / 2 + (k.y || 0) * H).toFixed(1)}px) rotateX(${(k.rx || 0).toFixed(3)}deg) rotateY(${(k.ry || 0).toFixed(3)}deg) rotateZ(${(k.rz || 0).toFixed(3)}deg) scale(${(k.s ?? 1).toFixed(4)})`;
  const CAM = ["x", "y", "rx", "ry", "rz", "s", "blur"];
  const caretEl = (parent, h) => { const c = el("div", "abs", parent); Object.assign(c.style, { width: Math.max(2, 2.6 * S) + "px", height: h + "px", background: "#fff", borderRadius: "2px" }); return c; };
  const ICON = {
    search: `<svg viewBox="0 0 24 24" width="100%" height="100%"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
    camera: `<svg viewBox="0 0 24 24" width="100%" height="100%"><path fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.4" fill="none" stroke="#fff" stroke-width="2"/></svg>`,
    mic: `<svg viewBox="0 0 24 24" width="100%" height="100%"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    image: `<svg viewBox="0 0 24 24" width="100%" height="100%"><rect x="3.5" y="4.5" width="17" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="10" r="1.8" fill="currentColor"/><path d="m4.5 18 5-5 4 4 2.5-2.5 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`,
    plus: `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    sliders: `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/></svg>`,
    up: `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 19V6M6.5 11.5 12 6l5.5 5.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    spark: `<svg viewBox="0 0 24 24" width="100%" height="100%"><g stroke="#D97757" stroke-width="2.6" stroke-linecap="round"><path d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3 5.3 18.7"/></g></svg>`,
    heart: `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`,
  };
  const icon = (parent, name, size, color, x, y) => { const d = el("div", "abs", parent, ICON[name]); Object.assign(d.style, { width: size + "px", height: size + "px", color, transform: `translate(${x}px, ${y}px)` }); return d; };

  // world: a full-frame environment (a 3D render, a generated shot, real footage) the camera pushes into, with an
  // optional screen floating in it and the line over the top.
  // fields: src, in, speed, cam ("push" | "rise" | "drift" | keys), dof (opening focus blur, px), screen {src, w, x, y, rx, ry, rz, at, in},
  //         text (false = no caption), pos ("center" | "top" | "bottom"), size
  B.world = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, vids = [];
    let bgm = null;
    if (sc.src) {
      const media = ctx.media(sc.src); bgm = media.make(ctx.root);
      Object.assign(bgm.style, { position: "absolute", left: 0, top: 0, width: W + "px", height: H + "px", objectFit: "cover", transformOrigin: "50% 50%" });
      if (media.video) vids.push({ v: media.video, clipIn: sc.in || 0, speed: sc.speed || 1 });
    }
    if (!sc.src && sc.wall) wallpaper(ctx.root, sc.wall, ctx);
    const vig = el("div", "layer", ctx.root);
    vig.style.background = "radial-gradient(ellipse 85% 75% at 50% 45%, transparent 45%, rgba(0,0,0,.5) 100%)";
    let scr = null;
    if (sc.screen && sc.screen.src) {
      const o = sc.screen, { view, world } = dirCam(ctx, 1800), media = ctx.media(o.src);
      const w = W * (o.w || 0.4), h = w * (media.h / media.w);
      const box = el("div", "l3 dir-screen", world);
      Object.assign(box.style, { width: w + "px", height: h + "px", borderRadius: (o.radius ?? 14) * S + "px", transform: `translate3d(${-w / 2}px, ${-h / 2}px, 0)` });
      const m = media.make(box); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" });
      if (media.video) vids.push({ v: media.video, clipIn: o.in || 0, speed: o.speed || 1 });
      scr = { o, view, world };
    }
    // words placed in the world: each phrase at its own spot and angle, moving with the shot
    const wl = el("div", "layer", ctx.root); wl.style.perspective = 1400 * S + "px"; wl.style.zIndex = 15;
    const ww = el("div", "l3", wl);
    const placed = (sc.lines || []).map((o) => {
      const e = el("div", "l3 wline", ww), words = spoken(o.text);
      Object.assign(e.style, { fontSize: (o.size || 70) * S + "px", fontWeight: o.weight || 600, color: o.color === "accent" ? theme.accent : o.color || "#fff", whiteSpace: "pre",
        transform: `translate3d(${((o.x || 0) * W).toFixed(1)}px, ${((o.y || 0) * H).toFixed(1)}px, ${(o.z || 0) * S}px) rotateX(${o.rx || 0}deg) rotateY(${o.ry || 0}deg) rotateZ(${o.rz || 0}deg) translate(-50%, -50%)` });
      const spans = words.map((w, i) => { const sp = el("span", "", e, esc(w) + (i < words.length - 1 ? " " : "")); sp.style.display = "inline-block"; sp.style.whiteSpace = "pre"; return sp; });
      return { e, spans };
    });
    const ptimes = placed.length ? ctx.times(placed.flatMap((p) => p.spans.map((sp) => sp.textContent.trim()))) : [];
    // props: images moved on keyframes (an object dropping in, a mascot walking past, a file flying in), with a burst on landing
    const props = (sc.props || []).map((o, i) => {
      const md = ctx.media(o.src), e = el("div", "abs", ctx.root), w = (o.w || 0.2) * W, h = w * (md.h / md.w);
      const m = md.make(e); Object.assign(m.style, { width: w + "px", height: h + "px", display: "block", filter: o.shadow === false ? "" : `drop-shadow(0 ${16 * S}px ${24 * S}px rgba(0,0,0,.45))` });
      if (md.video) vids.push({ v: md.video, clipIn: o.in || 0, speed: o.speed || 1 });
      e.style.zIndex = 12;
      const bz = o.burst ? burstFx(ctx.root, o.burst.n || 36, o.burst.colors || ["#cfe8a8", "#f4f1e6", "#8bc34a", "#ffd166"], 11 + i * 17) : null;
      const st = o.sparkle ? [0, 1, 2, 3, 4, 5].map((j) => { const sp = el("div", "abs", ctx.root, `<svg viewBox="0 0 20 20" width="100%" height="100%"><path d="M10 0C11 7 13 9 20 10C13 11 11 13 10 20C9 13 7 11 0 10C7 9 9 7 10 0Z" fill="#fff"/></svg>`); const z = (10 + rnd(j + i) * 14) * S; Object.assign(sp.style, { width: z + "px", height: z + "px", zIndex: 13 }); return { sp, a: j * 1.05, r: 0.55 + rnd(j * 3 + i) * 0.4 }; }) : null;
      return { o, e, w, h, bz, st };
    });
    const cap = sc.text === false || sc.lines ? null : sc.text || sc.vo;
    const tb = cap ? dirCaption(ctx, cap, { pos: sc.pos || "center", size: sc.size || "xl", weight: sc.weight || 500 }) : null;
    const times = tb ? ctx.times(tb.toks.map((t) => t.text)) : [];
    const c = sc.cam || "push";
    const keys = Array.isArray(c) ? c
      : c === "rise" ? [{ at: 0, s: 1.2, y: 0.05, blur: sc.dof ?? 10 }, { at: Math.min(1.2, d * 0.6), s: 1.07, y: 0, blur: 0, ease: "out5" }, { at: d, s: 1.03, y: -0.01 }]
      : c === "drift" ? [{ at: 0, s: 1.08, x: 0.02, blur: sc.dof ?? 0 }, { at: Math.min(0.8, d * 0.4), blur: 0, ease: "out3" }, { at: d, s: 1.1, x: -0.02, ease: "lin" }]
      : [{ at: 0, s: 1.0, y: 0.01, blur: sc.dof ?? 0 }, { at: Math.min(0.8, d * 0.4), blur: 0, ease: "out3" }, { at: d, s: 1.12, y: -0.015, ease: "lin" }];
    return {
      update(lt, dur, exitK) {
        const k = keyAt(keys, lt, ["x", "y", "s", "blur"]);
        if (bgm) { bgm.style.transform = `translate(${((k.x || 0) * W).toFixed(1)}px, ${((k.y || 0) * H).toFixed(1)}px) scale(${(k.s ?? 1).toFixed(4)})`; setFx(bgm, 1, (k.blur || 0) * S); }
        if (scr) {
          const o = scr.o, ek = E.out5(prog(lt, o.at ?? 0.1, 0.9));
          scr.world.style.transform = camTf({ x: (o.x || 0) + (k.x || 0) * 0.6, y: (o.y || 0) + (1 - ek) * 0.08 + Math.sin(lt * 1.1) * 0.006,
            rx: (o.rx ?? 4) + (1 - ek) * 16, ry: (o.ry ?? -8) + Math.sin(lt * 0.6) * 2, rz: o.rz || 0, s: lerp(0.86, 1, ek) * (k.s ?? 1) });
          setFx(scr.view, clamp(ek * 1.6), (1 - ek) * 12 * S);
        }
        if (placed.length) {
          ww.style.transform = `translate(${(W / 2 + (k.x || 0) * W).toFixed(1)}px, ${(H / 2 + (k.y || 0) * H).toFixed(1)}px) scale(${(k.s ?? 1).toFixed(4)})`;
          let n = 0;
          placed.forEach((p) => p.spans.forEach((sp) => { const tm = ptimes[n++] || { s: 0 }, kk = E.out3(prog(lt, tm.s - 0.05, 0.3));
            sp.style.opacity = (kk * (1 - exitK)).toFixed(3); sp.style.transform = `translateY(${((1 - kk) * 30 * S).toFixed(1)}px)`; sp.style.filter = kk < 0.98 ? `blur(${((1 - kk) * 12 * S).toFixed(1)}px)` : "none"; }));
        }
        props.forEach((p) => {
          const q = keyAt(p.o.keys || [{ at: 0 }], lt, ["x", "y", "s", "r", "o"]), px = W / 2 + (q.x || 0) * W - p.w / 2, py = H / 2 + (q.y || 0) * H - p.h / 2;
          p.e.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) rotate(${(q.r || 0).toFixed(2)}deg) scale(${(q.s ?? 1).toFixed(4)})`;
          p.e.style.opacity = (q.o ?? 1).toFixed(3);
          if (p.bz) p.bz(lt - p.o.burst.at, W / 2 + (q.x || 0) * W, H / 2 + (q.y || 0) * H + p.h * 0.4);
          if (p.st) p.st.forEach((s2) => { const a = s2.a + lt * 0.8, tw = (Math.sin(lt * 5 + s2.a * 3) + 1) / 2; s2.sp.style.opacity = ((q.o ?? 1) * (0.3 + 0.7 * tw)).toFixed(3);
            s2.sp.style.transform = `translate(${(px + p.w / 2 + Math.cos(a) * p.w * s2.r).toFixed(1)}px, ${(py + p.h / 2 + Math.sin(a) * p.h * s2.r).toFixed(1)}px) scale(${(0.6 + 0.4 * tw).toFixed(3)})`; });
        });
        if (tb) tb.update(lt, times, exitK);
      },
      cues() { return [...(tb ? tb.cues(times) : []), ...props.filter((p) => p.o.burst).map((p) => ({ t: p.o.burst.at, name: "boom", gain: 0.4 })), ...(placed.length ? [] : [])]; },
      videos: vids,
    };
  };

  // dm: a chat thread floating in 3D. Messages pop in (on their words when the voice says them), then a reply is typed
  // in the composer as it's said and sent.
  // fields: messages [text | {text, me, at}], reply, replyAt, text (caption over it), color (your bubbles), cam
  B.dm = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, portrait = H > W;
    const tb = sc.text ? dirCaption(ctx, sc.text, { size: sc.size || "l" }) : null;
    const ctimes = tb ? ctx.times(tb.toks.map((t) => t.text)) : [];
    const vi = voIndex(sc, ctx);
    const { view, world } = dirCam(ctx, 1600);
    const colW = W * (portrait ? 0.86 : 0.52), fs = (portrait ? 44 : 48) * S, gap = fs * 0.45;
    const imsg = sc.style === "imessage", accent = sc.color || (imsg ? "#1f8bff" : theme.accent), onAccent = luma(accent) > 0.62 ? "#0b0b0c" : "#fff";
    const bubble = (text, me) => {
      const b = el("div", "l3 dm-b", world, esc(text));
      Object.assign(b.style, { fontSize: fs + "px", padding: `${fs * 0.5}px ${fs * 0.8}px`, borderRadius: fs * 1.05 + "px", maxWidth: colW * 0.8 + "px", width: "max-content",
        background: me ? accent : imsg ? "#3a3a3d" : "#26272c", color: me ? onAccent : "#ececef", transformOrigin: me ? "100% 100%" : "0 100%", opacity: 0 });
      return { b, w: b.offsetWidth, h: b.offsetHeight, me };
    };
    const avOff = imsg || sc.avatar === false ? 0 : fs * 1.5;
    const msgs = (sc.messages || []).map((m, i, all) => {
      const it = typeof m === "string" ? { text: m } : m, pt = vi.part(it.text);
      const at = it.at ?? (pt.said ? Math.max(0, pStart(pt) - 0.1) : 0.12 + i * Math.min(0.5, (d * 0.42) / Math.max(1, all.length)));
      return { ...bubble(it.text, !!it.me), at };
    });
    const rp = sc.reply ? vi.part(sc.reply, sc.replyAt ?? Math.max(0.4, d * 0.45)) : null;
    const sendAt = rp ? pEnd(rp) + 0.12 : Infinity;
    const all = rp ? [...msgs, { ...bubble(sc.reply, true), at: sendAt }] : msgs;
    if (sc.time) {   // the timestamp line over the thread
      const tl = el("div", "l3 dm-time", world, esc(sc.time)); Object.assign(tl.style, { fontSize: fs * 0.62 + "px" });
      all.unshift({ b: tl, w: tl.offsetWidth, h: tl.offsetHeight + fs * 0.3, me: null, at: 0 });
    }
    let attach = null;
    if (sc.attach && sc.attach.src) {   // an image sent after the reply: a spinner, then the image
      const md = ctx.media(sc.attach.src), aw = colW * 0.62, ah = aw * (md.h / md.w);
      const b = el("div", "l3 dm-att", world); Object.assign(b.style, { width: aw + "px", height: ah + "px", borderRadius: fs * 0.7 + "px", transformOrigin: "100% 100%", opacity: 0 });
      const m = md.make(b); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" });
      const sp = el("div", "abs dm-spin", b); Object.assign(sp.style, { width: fs * 1.3 + "px", height: fs * 1.3 + "px", left: aw / 2 - fs * 0.65 + "px", top: ah / 2 - fs * 0.65 + "px", borderWidth: 3 * S + "px" });
      const at = sc.attach.at ?? (isFinite(sendAt) ? sendAt + 0.45 : d * 0.5);
      attach = { b, m, sp, at, load: at + (sc.attach.load ?? 0.45) };
      all.push({ b, w: aw, h: ah, me: true, at });
    }
    const av = avOff ? el("div", "l3 dm-av", world, `<svg viewBox="0 0 24 24" width="100%" height="100%"><circle cx="12" cy="9" r="4" fill="#9a9ba2"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="#9a9ba2"/></svg>`) : null;
    if (av) Object.assign(av.style, { width: fs * 1.15 + "px", height: fs * 1.15 + "px" });
    const ch = fs * 2.3, compY = H * (tb ? 0.22 : 0.18);
    const comp = el("div", "l3 dm-comp", world);
    Object.assign(comp.style, { width: colW + "px", height: ch + "px", borderRadius: ch / 2 + "px", fontSize: fs + "px", transform: `translate3d(${-colW / 2}px, ${compY}px, 0)` });
    const cam = el("div", "abs", comp, ICON.camera); if (imsg) cam.style.display = "none";
    Object.assign(cam.style, { width: ch * 0.74 + "px", height: ch * 0.74 + "px", borderRadius: "50%", background: accent, padding: ch * 0.16 + "px", boxSizing: "border-box", transform: `translate(${ch * 0.13}px, ${ch * 0.13}px)` });
    const field = el("div", "abs", comp); Object.assign(field.style, { height: ch + "px", lineHeight: ch + "px", whiteSpace: "pre", transform: `translate(${ch * 1.08}px, 0)` });
    const caret = caretEl(comp, fs * 1.15);
    ["mic", "image", "plus"].forEach((n, i) => icon(comp, n, fs * 1.05, "#9a9ba2", colW - ch * 0.55 - (2 - i) * fs * 1.7 - fs * 0.5, (ch - fs * 1.05) / 2));
    const c = sc.cam;
    const keys = Array.isArray(c) ? c : [
      { at: 0, rx: 24, ry: -18, rz: 4, s: 0.92, y: 0.04, blur: 8 },
      { at: Math.min(0.7, d * 0.35), rx: 12, ry: -10, rz: 2, s: 1, y: 0, blur: 0, ease: "out5" },
      ...(rp ? [{ at: Math.max(Math.min(0.75, d * 0.36), pStart(rp) - 0.2), rx: 10, ry: -8, rz: 1.5, s: 1.04, y: 0 }, { at: Math.min(d, sendAt + 0.5), rx: 6, ry: -4, rz: 1, s: 1.22, y: -0.1, ease: "out3" }] : []),
      { at: d, rx: 6, ry: -3, rz: 1, s: rp ? 1.26 : 1.08, y: rp ? -0.11 : 0 },
    ];
    return {
      update(lt, dur, exitK) {
        const k = keyAt(keys, lt, CAM);
        world.style.transform = camTf(k);
        const typing = rp && lt >= pStart(rp) && lt < sendAt;
        const txt = typing ? typedAt(rp, lt) : "";
        field.textContent = txt || (imsg ? "iMessage" : "Message...");
        field.style.color = txt ? "#f2f2f4" : "#8b8c93";
        caret.style.opacity = typing && (txt || Math.floor(lt * 2.2) % 2 === 0) ? 1 : 0;
        caret.style.transform = `translate(${ch * 1.08 + (txt ? field.offsetWidth + 3 * S : 0)}px, ${(ch - fs * 1.15) / 2}px)`;
        let y = compY - gap * 1.6, avY = null;
        for (let i = all.length - 1; i >= 0; i--) {
          const m = all[i], kk = E.out3(prog(lt, m.at, 0.3));
          if (kk <= 0) { m.b.style.opacity = 0; continue; }
          y -= m.h * kk;
          if (m.me === false && avY == null) avY = y + m.h - fs * 1.15;
          const pop = E.back(prog(lt, m.at, 0.38)), x = m.me ? colW / 2 - m.w : m.me === null ? -m.w / 2 : -colW / 2 + avOff;
          m.b.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${lerp(0.55, 1, pop).toFixed(4)})`;
          m.b.style.opacity = (clamp(kk * 1.6) * clamp((y + H * 0.62) / (H * 0.18))).toFixed(3);
          y -= gap * kk;
        }
        if (av) { av.style.opacity = avY == null ? 0 : 1; if (avY != null) av.style.transform = `translate3d(${-colW / 2}px, ${avY.toFixed(1)}px, 0)`; }
        if (attach) { const ld = lt >= attach.load; attach.m.style.opacity = ld ? 1 : 0; attach.sp.style.opacity = ld ? 0 : 1; attach.sp.style.transform = `rotate(${(lt * 400) % 360}deg)`; attach.b.style.background = "#2a2b30"; }
        setFx(view, E.out3(prog(lt, 0, 0.25)) * (1 - exitK), (k.blur || 0) * S + exitK * 10 * S);
        if (tb) tb.update(lt, ctimes, Math.max(exitK, rp ? E.in3(prog(lt, pStart(rp) - 0.35, 0.3)) : 0));   // the camera pushes in on the reply: the caption gets out of the way
      },
      cues() {
        const cc = all.filter((m) => m.at < d).map((m) => ({ t: m.at, name: m.me ? "swish" : "pop", gain: m.me ? 0.4 : 0.32 }));
        if (tb) cc.push(...tb.cues(ctimes));
        return cc.concat(typeCues(rp));
      },
    };
  };

  // search: a search bar the camera sweeps past, the query typed as it's said, then results drop in under it.
  // fields: query, placeholder, count ("About 15,400 results"), results [{url, title, text}], cam
  B.search = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, portrait = H > W, vi = voIndex(sc, ctx);
    const q = vi.part(sc.query || "", 0.2);
    const { view, world } = dirCam(ctx, 1500);
    const bw = W * (portrait ? 0.88 : 0.7), fs = (portrait ? 48 : 60) * S, bh = fs * 2.3, y0 = -H * 0.14;
    const bar = el("div", "l3 srch-bar", world);
    Object.assign(bar.style, { width: bw + "px", height: bh + "px", borderRadius: bh / 2 + "px", fontSize: fs + "px", transform: `translate3d(${-bw / 2}px, ${y0 - bh / 2}px, 0)` });
    icon(bar, "search", fs * 1.05, sc.iconColor || "#8ab4f8", bh * 0.42, (bh - fs * 1.05) / 2);
    const field = el("div", "abs", bar); Object.assign(field.style, { height: bh + "px", lineHeight: bh + "px", whiteSpace: "pre", transform: `translate(${bh * 0.42 + fs * 1.6}px, 0)` });
    const caret = caretEl(bar, fs * 1.15);
    const rows = [];
    let ry = y0 + bh / 2 + fs * 1.1;
    const rx = -bw / 2 + bh * 0.42;
    if (sc.count) { const r = el("div", "l3 srch-meta", world, esc(sc.count)); Object.assign(r.style, { fontSize: fs * 0.62 + "px", transform: `translate3d(${rx}px, ${ry}px, 0)` }); rows.push(r); ry += fs * 1.4; }
    for (const it of sc.results || []) {
      const r = el("div", "l3 srch-res", world);
      r.innerHTML = `<div class="u">${esc(it.url || "")}</div><div class="t">${esc(it.title || "")}</div>${it.text ? `<div class="x">${esc(it.text)}</div>` : ""}`;
      Object.assign(r.style, { width: bw * 0.92 + "px", fontSize: fs * 0.62 + "px", transform: `translate3d(${rx}px, ${ry}px, 0)` });
      rows.push(r); ry += r.offsetHeight + fs * 0.9;
    }
    const resAt = pEnd(q) + 0.15;
    if (sc.nav) sc.nav.forEach((t, i) => { const n = el("div", "l3 srch-meta", world, esc(t)); Object.assign(n.style, { fontSize: fs * 0.5 + "px", transform: `translate3d(${-bw / 2 - fs * 2.4}px, ${y0 + bh / 2 + fs * (1.3 + i * 1.2)}px, 0)` }); rows.push(n); });
    if (sc.logo) { const lg = el("div", "l3", world), m = ctx.media(sc.logo).make(lg); Object.assign(m.style, { height: bh * 0.9 + "px", display: "block" }); lg.style.transform = `translate3d(${-bw / 2 - bh * 1.4}px, ${y0 - bh * 0.45}px, 0)`; }
    const c = sc.cam;
    const keys = Array.isArray(c) ? c : [
      { at: 0, rx: 16, ry: 30, rz: -3, s: 1.18, x: 0.14, y: 0.06, blur: 7 },
      { at: Math.min(0.55, d * 0.3), blur: 0, ease: "out3" },
      { at: d, rx: 10, ry: 9, rz: -1, s: 1.0, x: -0.02, y: 0.05, ease: "out3" },
    ];
    return {
      update(lt, dur, exitK) {
        const k = keyAt(keys, lt, CAM);
        world.style.transform = camTf(k);
        const txt = typedAt(q, lt), typing = lt < resAt;
        field.textContent = txt || sc.placeholder || "Search";
        field.style.color = txt ? "#f1f2f4" : "#7d7e85";
        caret.style.opacity = typing && (txt || Math.floor(lt * 2.2) % 2 === 0) ? 1 : 0;
        caret.style.transform = `translate(${bh * 0.42 + fs * 1.6 + (txt ? field.offsetWidth + 3 * S : 0)}px, ${(bh - fs * 1.15) / 2}px)`;
        rows.forEach((r, i) => { const kk = E.out3(prog(lt, resAt + i * 0.1, 0.35)); r.style.opacity = kk.toFixed(3); r.style.marginTop = ((1 - kk) * 30 * S).toFixed(1) + "px"; });
        setFx(view, E.out3(prog(lt, 0, 0.22)) * (1 - exitK), (k.blur || 0) * S + exitK * 10 * S);
      },
      cues() { return typeCues(q).concat((sc.results || []).length ? [{ t: resAt, name: "swish", gain: 0.25 }] : []); },
    };
  };

  // prompt: the prompt box in a dark AI chat app, close up in 3D. An optional heading types first ("They type,"), then
  // the prompt types as it's said and is sent; with `result`, the reply card rises above it.
  // fields: heading, text, placeholder, model, chips [..], spark (false hides the asterisk), color (send button),
  //         result {src, caption}, send (false = never sent), cam
  B.prompt = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, portrait = H > W, vi = voIndex(sc, ctx), vids = [];
    const hd = sc.heading ? vi.part(sc.heading, 0.1) : null;
    const tx = vi.part(sc.text || "", hd ? pEnd(hd) + 0.12 : 0.15);
    const sendAt = sc.send === false ? Infinity : pEnd(tx) + (sc.sendDelay ?? 0.2);
    const { view, world } = dirCam(ctx, 1500);
    const desk = sc.style === "desktop";
    const bw = W * (portrait ? 0.9 : 0.66), fs = (portrait ? 40 : 44) * S, bh = desk ? fs * 2.1 : fs * 4.4, pad = fs * 0.9;
    const grp = el("div", "l3", world);
    const box = el("div", "abs pr-box", grp);
    Object.assign(box.style, { width: bw + "px", height: bh + "px", borderRadius: fs * 0.8 + "px", fontSize: fs + "px", transform: `translate(${-bw / 2}px, ${-bh / 2}px)` });
    const fx0 = desk ? pad + fs * 1.4 : pad, fy0 = desk ? (bh - fs * 1.3) / 2 : pad;
    const field = el("div", "abs", box); Object.assign(field.style, { whiteSpace: "pre", lineHeight: fs * 1.3 + "px", transform: `translate(${fx0}px, ${fy0}px)` });
    const caret = caretEl(box, fs * 1.2);
    if (desk) {
      icon(box, "plus", fs * 0.9, "#8f8d87", pad * 0.6, (bh - fs * 0.9) / 2);
      box.style.background = "#222224";
      (sc.under || ["This computer", "Choose folder"]).forEach((t, i) => { const u = el("div", "abs pr-under", grp, esc(t) + " ▾"); Object.assign(u.style, { fontSize: fs * 0.55 + "px", transform: `translate(${-bw / 2 + pad * 0.6 + i * fs * 6}px, ${bh / 2 + fs * 0.6}px)` }); });
    } else {
    icon(box, "plus", fs * 1.1, "#a8a6a0", pad * 0.9, bh - pad - fs * 1.1);
    icon(box, "sliders", fs * 1.1, "#a8a6a0", pad * 0.9 + fs * 1.8, bh - pad - fs * 1.1);
    }
    if (sc.model) { const m = el("div", "abs", box, esc(sc.model)); Object.assign(m.style, { color: "#a8a6a0", fontSize: fs * 0.72 + "px", whiteSpace: "pre", right: pad + fs * 2.2 + "px", left: "auto", top: bh - pad - fs * 0.95 + "px" }); }
    const send = el("div", "abs", box, ICON.up); if (desk) send.style.display = "none";
    Object.assign(send.style, { width: fs * 1.55 + "px", height: fs * 1.55 + "px", borderRadius: fs * 0.4 + "px", background: sc.color || "#C6613F", padding: fs * 0.25 + "px", boxSizing: "border-box",
      transform: `translate(${bw - pad * 0.8 - fs * 1.55}px, ${bh - pad * 0.8 - fs * 1.55}px)` });
    let head = null, headT = null;
    if (hd) {
      head = el("div", "abs", grp); Object.assign(head.style, { whiteSpace: "pre", display: "flex", alignItems: "center", gap: fs * 0.5 + "px", fontSize: fs * 2 + "px", color: "#ece9e3",
        fontFamily: `"Instrument Serif", Georgia, serif`, top: -bh / 2 - fs * 3.1 + "px", left: 0, width: "max-content" });
      if (sc.spark !== false) { const s = el("div", "", head, ICON.spark); Object.assign(s.style, { width: fs * 1.5 + "px", height: fs * 1.5 + "px", flex: "none" }); }
      headT = el("div", "", head);
    }
    const chips = (sc.chips || []).map((t, i, a) => { const p = el("div", "abs pr-chip", grp, esc(t)); Object.assign(p.style, { fontSize: fs * 0.66 + "px", padding: `${fs * 0.32}px ${fs * 0.7}px`, borderRadius: fs + "px" }); return p; });
    let cx = 0; const cw = chips.map((p) => p.offsetWidth), ctot = cw.reduce((a, b) => a + b, 0) + fs * 0.5 * Math.max(0, chips.length - 1);
    chips.forEach((p, i) => { p.style.transform = `translate(${-ctot / 2 + cx}px, ${bh / 2 + fs * 0.9}px)`; cx += cw[i] + fs * 0.5; });
    let res = null;
    if (sc.result && sc.result.src) {
      const media = ctx.media(sc.result.src), rw = bw * 0.78, rh = rw * (media.h / media.w);
      const card = el("div", "abs pr-res", grp);
      Object.assign(card.style, { width: rw + fs * 1.2 + "px", padding: fs * 0.6 + "px", borderRadius: fs * 0.8 + "px", boxSizing: "border-box" });
      if (sc.result.caption) { const t = el("div", "", card); t.innerHTML = `<span style="display:inline-block;width:${fs * 0.8}px;height:${fs * 0.8}px;vertical-align:-0.1em;margin-right:${fs * 0.35}px">${ICON.spark}</span>${esc(sc.result.caption)}`; Object.assign(t.style, { fontSize: fs * 0.72 + "px", color: "#d6d3cc", marginBottom: fs * 0.5 + "px" }); }
      const mw = el("div", "", card); Object.assign(mw.style, { width: rw + "px", height: rh + "px", borderRadius: fs * 0.4 + "px", overflow: "hidden" });
      const m = media.make(mw); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" });
      if (media.video) vids.push({ v: media.video, clipIn: sc.result.in || 0, speed: sc.result.speed || 1, offset: sendAt });
      let spin = null;
      if (sc.spinner) { spin = el("div", "abs dm-spin", mw); Object.assign(spin.style, { width: fs * 1.2 + "px", height: fs * 1.2 + "px", left: rw / 2 - fs * 0.6 + "px", top: rh / 2 - fs * 0.6 + "px", borderWidth: 3 * S + "px" }); }
      res = { card, w: rw + fs * 1.2, h: card.offsetHeight, m, spin, mw };
    }
    const c = sc.cam, se = Math.min(d, sendAt);
    const keys = Array.isArray(c) ? c : [
      { at: 0, rx: 18, ry: -16, rz: 2, s: 1.3, y: 0.06, x: 0.04, blur: 6 },
      { at: Math.min(0.6, d * 0.3), blur: 0, ease: "out3" },
      { at: Math.max(Math.min(0.6, d * 0.3) + 0.01, se), rx: 9, ry: -7, rz: 1, s: 1.16, y: 0.02, x: 0 },
      { at: d, rx: 6, ry: -3, rz: 0.5, s: res ? 0.92 : 1.2, y: res ? 0.1 : 0.02, x: 0, ease: "out3" },
    ];
    return {
      update(lt, dur, exitK) {
        const k = keyAt(keys, lt, CAM);
        world.style.transform = camTf(k);
        const sent = lt >= sendAt, typing = lt >= pStart(tx) && !sent;
        const txt = sent ? "" : typedAt(tx, lt);
        field.textContent = txt || (sent && desk ? "Reply…" : sc.placeholder || (desk ? "Describe a task or ask a question" : "How can I help you today?"));
        field.style.color = txt ? "#f2f0eb" : "#8f8d87";
        caret.style.opacity = typing && (txt || Math.floor(lt * 2.2) % 2 === 0) ? 1 : 0;
            caret.style.transform = `translate(${fx0 + (txt ? field.offsetWidth + 3 * S : 0)}px, ${fy0 + fs * 0.05}px)`;
        send.style.opacity = txt || sent ? 1 : 0.45;
        if (headT) { headT.textContent = typedAt(hd, lt); head.style.transform = `translateX(${(-head.offsetWidth / 2).toFixed(1)}px)`; head.style.opacity = sent && res ? clamp(1 - (lt - sendAt) * 4) : 1; }
        chips.forEach((p) => { p.style.opacity = sent && res ? clamp(1 - (lt - sendAt) * 4) : 1; });
        if (res) {
          const kk = E.out5(prog(lt, sendAt + 0.15, 0.7));
          grp.style.transform = `translate3d(0, ${(kk * res.h * 0.55).toFixed(1)}px, 0)`;
          res.card.style.transform = `translate(${-res.w / 2}px, ${(-bh / 2 - fs * 0.8 - res.h + (1 - kk) * 60 * S).toFixed(1)}px)`;
          res.card.style.opacity = kk.toFixed(3);
          if (res.spin) { const ld = lt >= sendAt + 0.15 + (sc.load ?? 0.7); res.m.style.opacity = ld ? 1 : 0; res.mw.style.background = "#151516"; res.spin.style.opacity = ld ? 0 : 1; res.spin.style.transform = `rotate(${(lt * 400) % 360}deg)`; }
        }
        setFx(view, E.out3(prog(lt, 0, 0.22)) * (1 - exitK), (k.blur || 0) * S + exitK * 10 * S);
      },
      cues() { return typeCues(hd).concat(typeCues(tx), sendAt < d ? [{ t: sendAt, name: "click", gain: 0.45 }, { t: sendAt + 0.15, name: "swish", gain: 0.3 }] : []); },
      videos: vids,
    };
  };

  // slam: huge words that whip in one line at a time over a dark or blurred shot ("SAME | AI, | different | DIRECTOR").
  // fields: lines [{text, color ("accent" | hex), align ("left" | "right" | "center"), size (fraction of H), weight, serif}]
  //         or text with | between lines; src (background, blurred and darkened), blur (px)
  B.slam = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, vids = [];
    if (sc.src) {
      const media = ctx.media(sc.src), m = media.make(ctx.root);
      Object.assign(m.style, { position: "absolute", left: 0, top: 0, width: W + "px", height: H + "px", objectFit: "cover", transform: "scale(1.15)" });
      m.style.filter = `blur(${(sc.blur ?? 22) * S}px) brightness(.45) saturate(.9)`;
      if (media.video) vids.push({ v: media.video, clipIn: sc.in || 0, speed: sc.speed || 1 });
    }
    if (sc.collage) {   // a wall of the product's own shots behind the words
      const cg = el("div", "layer", ctx.root), cols = 6, tw = W / (cols - 0.6), th = tw * 9 / 16;
      Object.assign(cg.style, { filter: `blur(${(sc.blur ?? 4) * S}px) brightness(.42)`, transform: "rotate(-4deg) scale(1.15)" });
      for (let i = 0; i < cols * 5; i++) { const t = el("div", "abs", cg), it = sc.collage[i % sc.collage.length]; Object.assign(t.style, { width: tw * 0.94 + "px", height: th * 0.94 + "px", borderRadius: 8 * S + "px", overflow: "hidden", transform: `translate(${(i % cols) * tw - tw * 0.3}px, ${Math.floor(i / cols) * th - th * 0.4}px)` });
        const m = ctx.media(it).make(t); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover" }); }
    }
    const src = sc.lines || String(sc.text || sc.vo || "").split("|").map((t) => ({ text: t.trim() }));
    const n = src.length, fit = W * 0.86;
    const lines = src.map((ln, i) => {
      const o = typeof ln === "string" ? { text: ln } : ln;
      const align = o.align || (n === 1 ? "center" : i % 2 ? "right" : "left");
      const e = el("div", "abs slam", ctx.root, esc(o.text));
      const serif = !!o.serif;
      Object.assign(e.style, { color: o.color === "accent" ? theme.accent : o.color || "#fff", fontWeight: serif ? 400 : o.weight || 700,
        fontFamily: serif ? `"Instrument Serif", serif` : sc.font === "condensed" ? ANTON : "", fontStyle: serif ? "italic" : "", letterSpacing: serif ? "-0.01em" : sc.font === "condensed" ? "0" : "-0.055em", whiteSpace: "pre", lineHeight: 1 });
      if (sc.font === "condensed" && !serif) e.style.fontWeight = 400;
      let fs = (o.size || Math.min(0.34, 0.92 / n)) * H;
      e.style.fontSize = fs + "px";
      if (e.offsetWidth > fit) { fs *= fit / e.offsetWidth; e.style.fontSize = fs + "px"; }
      return { e, o, align, fs, w: e.offsetWidth, h: fs * 0.92, blur: hblur(ctx.root), words: spoken(o.text) };
    });
    const tot = lines.reduce((a, l) => a + l.h, 0);
    let y = (H - tot) / 2;
    lines.forEach((l) => { l.y = y - l.fs * 0.06; y += l.h; l.x = l.align === "left" ? W * 0.07 : l.align === "right" ? W * 0.93 - l.w : (W - l.w) / 2; });
    const times = ctx.times(lines.flatMap((l) => l.words));
    let idx = 0;
    lines.forEach((l, i) => { l.at = (times[idx] || { s: 0.1 + i * 0.3 }).s - 0.04; idx += l.words.length; });
    return {
      update(lt, dur, exitK) {
        const push = lerp(1, 1.06, prog(lt, 0, dur));
        lines.forEach((l) => {
          const k = prog(lt, l.at, 0.17), ke = E.out3(k), dir = l.align === "right" ? 1 : -1;
          const after = Math.max(0, lt - l.at - 0.17), shake = after < 0.12 ? Math.sin(after * 90) * (0.12 - after) * 40 * S : 0;
          l.e.style.transform = `translate(${(l.x + dir * (1 - ke) * W * 0.45 + shake).toFixed(1)}px, ${l.y.toFixed(1)}px) scale(${(lerp(1.25, 1, ke) * push).toFixed(4)})`;
          l.e.style.transformOrigin = `${l.align === "right" ? "100%" : l.align === "left" ? "0" : "50%"} 60%`;
          l.e.style.opacity = (lt < l.at ? 0 : 1 - exitK).toFixed(3);
          l.blur(l.e, (1 - ke) * 70 * S);
        });
      },
      cues() { return lines.length ? [{ t: lines[lines.length - 1].at, name: "boom", gain: 0.45 }] : []; },
      videos: vids,
    };
  };

  // compare: two results side by side, the line over them, the second line under them; the picked one lights up on
  // the second line ("Same Claude." / "Different director.").
  // fields: items [{src, label, in}] (two), text (over), under (below), pick (0 | 1, default 1), color
  B.compare = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, portrait = H > W, vids = [];
    const top = sc.text ? dirCaption(ctx, sc.text, { size: sc.size || "l", region: { x: W * 0.06, y: H * (portrait ? 0.05 : 0.045), w: W * 0.88, h: H * 0.15 } }) : null;
    const bot = sc.under ? dirCaption(ctx, sc.under, { size: sc.size || "l", pos: "bottom", region: { x: W * 0.06, y: H * (portrait ? 0.8 : 0.79), w: W * 0.88, h: H * 0.16 } }) : null;
    const tt = top ? top.toks.map((t) => t.text) : [], bt = bot ? bot.toks.map((t) => t.text) : [];
    const times = ctx.times([...tt, ...bt]), ttimes = times.slice(0, tt.length), btimes = times.slice(tt.length);
    const pickAt = btimes.length ? btimes[0].s : d * 0.5, pick = sc.pick ?? 1, accent = sc.color || theme.accent;
    const { view, world } = dirCam(ctx, 1700);
    const items = (sc.items || []).slice(0, 2).map((it, i) => {
      let card, w = portrait ? W * 0.8 : W * 0.42, h;
      if (sc.frame === "app") { const win = appWindow(world, { src: it.src, chrome: "app", in: it.in, speed: it.speed }, ctx, w); card = win.box; h = win.h; if (win.video) vids.push(win.video); }
      else {
        const media = ctx.media(it.src); h = w * (media.h / media.w);
        card = el("div", "l3 dir-screen", world);
        Object.assign(card.style, { width: w + "px", height: h + "px", borderRadius: 14 * S + "px" });
        const m = media.make(card); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" });
        if (media.video) vids.push({ v: media.video, clipIn: it.in || 0, speed: it.speed || 1 });
      }
      let lab = null;
      if (it.label) { lab = el("div", "l3 cmp-lab", world, esc(it.label)); Object.assign(lab.style, { fontSize: 26 * S + "px" }); }
      return { card, lab, w, h, i };
    });
    const gapX = W * 0.035;
    return {
      update(lt, dur, exitK) {
        world.style.transform = camTf({ s: lerp(0.98, 1.04, prog(lt, 0, dur)), y: portrait ? 0 : 0.01 });
        items.forEach((c) => {
          const k = E.out5(prog(lt, 0.08 + c.i * 0.14, 0.7)), side = c.i ? 1 : -1;
          const lit = E.out3(prog(lt, pickAt, 0.35)), me = c.i === pick;
          const x = portrait ? -c.w / 2 : side * (c.w / 2 + gapX / 2) - c.w / 2, y = portrait ? (c.i ? gapX / 2 : -c.h - gapX / 2) : -c.h / 2;
          c.card.style.transform = `translate3d(${x.toFixed(1)}px, ${(y + (1 - k) * 90 * S).toFixed(1)}px, ${(me ? lit * 40 * S : 0).toFixed(1)}px) rotateY(${portrait ? 0 : (-side * 9 * (1 - lit * 0.6)).toFixed(2)}deg) rotateX(${((1 - k) * 20).toFixed(2)}deg)`;
          c.card.style.opacity = (clamp(k * 1.5) * (me ? 1 : lerp(1, 0.45, lit))).toFixed(3);
          c.card.style.boxShadow = me && lit > 0 ? `0 0 0 ${(3 * S * lit).toFixed(1)}px ${accent}, 0 ${30 * S}px ${120 * S}px ${hexA(accent, 0.35 * lit)}` : "";
          if (c.lab) { c.lab.style.transform = `translate3d(${(x + c.w / 2 - c.lab.offsetWidth / 2).toFixed(1)}px, ${(y + c.h + 18 * S).toFixed(1)}px, 0)`; c.lab.style.opacity = c.card.style.opacity; }
        });
        if (top) top.update(lt, ttimes, exitK);
        if (bot) bot.update(lt, btimes, exitK);
        view.style.opacity = (1 - exitK).toFixed(3);
      },
      cues() { return [{ t: 0.08, name: "swish", gain: 0.25 }, { t: pickAt, name: "ding", gain: 0.3 }, ...(top ? top.cues(ttimes) : []), ...(bot ? bot.cues(btimes) : [])]; },
      videos: vids,
    };
  };

  // comments: the comment-word end card. A phone's comment sheet: the keyword is typed in the comment box as it's said,
  // posts, and the brand replies under it; the line sits beside the phone.
  // fields: keyword, text (the line, default the vo), reply ("Sent. Check your DMs."), handle ("you"), side ("right")
  B.comments = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, portrait = H > W, vi = voIndex(sc, ctx);
    const word = sc.keyword || "WORD";
    const light = !!sc.light;
    let tb = null, ctimes = [], pill = null;
    const kw = vi.part(word, Math.min(0.6, d * 0.3), 8);
    if (light) {   // the reference's light end card: a white pill that types the word, the promise line under it
      const pfs = (portrait ? 56 : 58) * S;
      pill = el("div", "abs cm-pill", ctx.root); Object.assign(pill.style, { fontSize: pfs + "px", padding: `${pfs * 0.42}px ${pfs * 0.7}px`, borderRadius: pfs + "px", zIndex: 20 });
      pill.innerHTML = `<span class="l">${esc(sc.lead || "Comment")}</span> <span class="w"></span>`;
      pill._w = pill.querySelector(".w");
      const prom = sc.promise ? TextBlock(ctx.root, sc.promise, { size: pfs * 0.6 / S, color: "#55565c", align: "left", vpos: "top", weight: 500, region: { x: W * 0.07 + pfs * 0.7, y: H * 0.5 + pfs * 1.3, w: W * 0.42, h: pfs * 2 } }) : null;
      if (prom) { tb = prom; ctimes = ctx.times(prom.toks.map((t) => t.text)); }
    } else {
      tb = dirCaption(ctx, sc.text || sc.vo || `Comment [${word}]`, portrait ? { size: sc.size || "l" } : { pos: "left", size: sc.size || "xl" });
      ctimes = ctx.times(tb.toks.map((t) => t.text));
    }
    const postAt = pEnd(kw) + 0.25, replyAt = postAt + (sc.replyDelay ?? 0.7);
    const { view, world } = dirCam(ctx, 1800);
    const ph = H * (portrait ? 0.56 : 0.88), pw = ph * 0.49, fs = ph * 0.034;
    const phone = el("div", "l3 cm-phone", world);
    Object.assign(phone.style, { width: pw + "px", height: ph + "px", borderRadius: pw * 0.13 + "px", border: `${pw * 0.025}px solid #2a2b30`, transform: `translate3d(${-pw / 2}px, ${-ph / 2}px, 0)` });
    const hd = el("div", "abs", phone, "Comments"); Object.assign(hd.style, { width: "100%", textAlign: "center", top: ph * 0.06 + "px", fontSize: fs * 1.05 + "px", fontWeight: 600, color: "#f2f2f4" });
    const rowY = (i) => ph * 0.12 + i * fs * 3.6;
    const skel = (parent, y, w1, w2) => {
      const r = el("div", "abs", parent); r.style.transform = `translate(${pw * 0.06}px, ${y}px)`;
      const av = el("div", "abs", r); Object.assign(av.style, { width: fs * 2 + "px", height: fs * 2 + "px", borderRadius: "50%", background: "#2c2d33" });
      [w1, w2].forEach((w, j) => { const b = el("div", "abs", r); Object.assign(b.style, { width: pw * w + "px", height: fs * 0.62 + "px", borderRadius: fs + "px", background: j ? "#26272c" : "#33343a", transform: `translate(${fs * 2.6}px, ${fs * (0.2 + j * 1.1)}px)` }); });
      return r;
    };
    const thread = (sc.thread || []).map((c, i) => { const r = el("div", "abs", phone), cc = typeof c === "string" ? { text: c } : c;
      const a = el("div", "abs", r); Object.assign(a.style, { width: fs * 2 + "px", height: fs * 2 + "px", borderRadius: "50%", background: `hsl(${(i * 83 + 20) % 360} 45% 55%)` });
      const t = el("div", "abs", r); t.innerHTML = `<div style="font-size:${fs * 0.8}px;color:#9a9ba2;font-weight:600">${esc(cc.user || "")}</div><div style="font-size:${fs}px;color:#f2f2f4;margin-top:${fs * 0.15}px">${esc(cc.text)}</div>`;
      Object.assign(t.style, { transform: `translate(${fs * 2.6}px, ${-fs * 0.1}px)`, whiteSpace: "nowrap" }); return r; });
    const skels = thread.length ? thread : [[0.3, 0.55], [0.22, 0.42], [0.34, 0.5], [0.26, 0.38]].map(([a, b], i) => skel(phone, rowY(i), a, b));
    let kb = null;
    if (sc.keyboard !== false && light) {   // a phone keyboard that pops each key as it's typed
      kb = el("div", "abs cm-kb", phone); const kh = ph * 0.3; Object.assign(kb.style, { width: pw + "px", height: kh + "px", top: ph - kh + "px" });
      const rowsK = ["qwertyuiop", "asdfghjkl", "zxcvbnm"], kw2 = pw / 10.6, keys = {};
      rowsK.forEach((r, ri) => r.split("").forEach((c, ci) => { const k2 = el("div", "abs cm-key", kb, c); Object.assign(k2.style, { width: kw2 * 0.86 + "px", height: kh * 0.2 + "px", lineHeight: kh * 0.2 + "px", fontSize: fs * 0.85 + "px", borderRadius: fs * 0.25 + "px",
        transform: `translate(${pw * 0.03 + (ri === 1 ? kw2 * 0.5 : ri === 2 ? kw2 * 1.5 : 0) + ci * kw2}px, ${kh * (0.08 + ri * 0.25)}px)` }); keys[c] = k2; }));
      kb._keys = keys; kb._h = kh;
    }
    const row = (avBg, name, text, indent) => {
      const r = el("div", "abs", phone);
      const av = el("div", "abs" + (avBg === "orb" ? " orb" : ""), r); Object.assign(av.style, { width: fs * 2 + "px", height: fs * 2 + "px", borderRadius: "50%", background: avBg === "orb" ? "" : avBg });
      const t = el("div", "abs", r); t.innerHTML = `<div style="font-size:${fs * 0.8}px;color:#9a9ba2;font-weight:600">${esc(name)}</div><div style="font-size:${fs}px;color:#f2f2f4;margin-top:${fs * 0.15}px">${esc(text)}</div>`;
      Object.assign(t.style, { transform: `translate(${fs * 2.6}px, ${-fs * 0.1}px)`, width: pw * 0.7 - indent + "px", whiteSpace: "normal", lineHeight: 1.25 });
      r.style.transform = `translate(${pw * 0.06 + indent}px, 0)`;
      return r;
    };
    const mine = row("#4b4d55", sc.handle || "you", word, 0), theirs = row("orb", brand.handle || brand.name, sc.reply || "Sent. Check your DMs.", fs * 2.6);
    const cb = el("div", "abs cm-box", phone); const cbh = fs * 2.4, cbY = (open) => (kb && open ? ph - kb._h - cbh - fs * 0.5 : ph - cbh - ph * 0.05);
    Object.assign(cb.style, { width: pw * 0.88 + "px", height: cbh + "px", borderRadius: cbh / 2 + "px", transform: `translate(${pw * 0.06}px, ${cbY(false)}px)` });
    const field = el("div", "abs", cb); Object.assign(field.style, { fontSize: fs + "px", lineHeight: cbh + "px", whiteSpace: "pre", transform: `translate(${fs}px, 0)` });
    const caret = caretEl(cb, fs * 1.2);
    const side = portrait ? 0 : light ? 0.12 : 0.2;
    return {
      update(lt, dur, exitK) {
        const ek = E.out5(prog(lt, 0, 0.9));
        world.style.transform = camTf({ x: side, y: portrait ? 0.18 + (1 - ek) * 0.1 : (1 - ek) * 0.12 + Math.sin(lt * 1.2) * 0.005, rx: 6 + (1 - ek) * 18, ry: portrait ? -6 : -16 + Math.sin(lt * 0.7) * 2, rz: portrait ? 0 : 2, s: lerp(0.9, 1, ek) });
        const posted = lt >= postAt, typing = lt >= pStart(kw) - 0.05 && !posted;
        const txt = posted ? "" : typedAt(kw, lt);
        field.textContent = txt || "Add a comment...";
        field.style.color = txt ? "#f2f2f4" : "#7d7e85";
        caret.style.opacity = typing && (txt || Math.floor(lt * 2.2) % 2 === 0) ? 1 : 0;
        caret.style.transform = `translate(${fs + (txt ? field.offsetWidth + 2 * S : 0)}px, ${(cbh - fs * 1.2) / 2}px)`;
        if (kb) {
          const open = lt >= pStart(kw) - 0.5 && lt < postAt + 0.2, ko = E.out3(open ? prog(lt, pStart(kw) - 0.5, 0.3) : 1 - prog(lt, postAt + 0.2, 0.3));
          kb.style.transform = `translateY(${((1 - ko) * kb._h).toFixed(1)}px)`;
          cb.style.transform = `translate(${pw * 0.06}px, ${lerp(cbY(false), cbY(true), ko).toFixed(1)}px)`;
          const ch2 = (txt.slice(-1) || "").toLowerCase();
          for (const [c, k2] of Object.entries(kb._keys)) k2.style.background = typing && c === ch2 ? "#6b6c73" : "#3a3b40";
        }
        if (pill) {
          const pk = E.out3(prog(lt, 0, 0.4)); pill._w.textContent = posted ? word : txt;
          pill.style.opacity = pk.toFixed(3);
          pill.style.transform = `translate(${W * 0.07}px, ${(H * 0.5 - pill.offsetHeight / 2).toFixed(1)}px)`;
        }
        const pk = E.out3(prog(lt, postAt, 0.35)), rk = E.out3(prog(lt, replyAt, 0.35));
        const shift = (pk + rk) * fs * 3.6;
        skels.forEach((s, i) => { s.style.transform = `translate(${pw * 0.06}px, ${(rowY(i) + shift).toFixed(1)}px)`; s.style.opacity = clamp((ph * 0.8 - rowY(i) - shift) / (fs * 3)); });
        mine.style.opacity = pk.toFixed(3); mine.style.transform = `translate(${pw * 0.06}px, ${(rowY(0) - (1 - pk) * fs * 1.5).toFixed(1)}px)`;
        theirs.style.opacity = rk.toFixed(3); theirs.style.transform = `translate(${pw * 0.06 + fs * 2.6}px, ${(rowY(0) + fs * 3.6 * pk - (1 - rk) * fs * 1.5).toFixed(1)}px)`;
        setFx(view, clamp(ek * 1.5) * (1 - exitK), (1 - ek) * 10 * S);
        if (tb) tb.update(lt, ctimes, exitK);
      },
      cues() { return [...(tb ? tb.cues(ctimes) : []), ...typeCues(kw), { t: postAt, name: "pop", gain: 0.4 }, { t: replyAt, name: "ding", gain: 0.35 }]; },
    };
  };

  // ---------- director, part 2: the rest of the reference's toolkit ----------
  // (reference/director.md, shot list) desktops with windows, the product UI acted out on the words, a chaptered
  // feature montage with a glass shatter, a video page with the line typed under it, world-placed words, props,
  // particle bursts, stamps, section labels and the note chip.
  const ANTON = `"Anton", "Inter Tight", sans-serif`;
  const rnd = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  function wallpaper(parent, kind, ctx) {   // generic wallpapers drawn in CSS (no OS artwork); or an image/video `src`
    const d = el("div", "layer", parent);
    if (kind && /\.(png|jpe?g|webp|mp4|mov|webm)$/i.test(kind)) {
      const m = ctx.media(kind).make(d); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" });
      return d;
    }
    const px = (v) => (v * S).toFixed(0) + "px";
    if (kind === "dunes") d.style.background = `radial-gradient(ellipse 75% 26% at 28% 88%, rgba(110,62,40,.6), transparent 72%), radial-gradient(ellipse 60% 22% at 82% 80%, rgba(250,212,180,.55), transparent 70%), radial-gradient(ellipse 90% 30% at 60% 100%, rgba(150,88,58,.7), transparent 70%), linear-gradient(180deg, #7f8db0 0%, #b9a9c2 28%, #e8c4a6 52%, #d79f78 72%, #a06a4d 100%)`;
    else if (kind === "aurora") d.style.background = `radial-gradient(ellipse 60% 55% at 18% 25%, rgba(122,92,255,.9), transparent 70%), radial-gradient(ellipse 65% 60% at 85% 75%, rgba(32,108,255,.9), transparent 70%), linear-gradient(135deg, #1b1447, #0a1b4d)`;
    else if (kind === "spotlight") {
      d.style.background = `radial-gradient(ellipse 45% 20% at 50% 84%, rgba(255,196,140,.32), transparent 70%), radial-gradient(ellipse 80% 70% at 50% 40%, #3a2416 0%, #1a100b 55%, #080605 100%)`;
      const cone = el("div", "layer", d);
      cone.style.background = `linear-gradient(180deg, rgba(255,214,170,.38), rgba(255,214,170,.05) 85%)`;
      cone.style.clipPath = "polygon(43% 0, 57% 0, 80% 100%, 20% 100%)"; cone.style.filter = `blur(${(18 * S).toFixed(0)}px)`;
    } else {   // a soft blue swirl: a few wide bands, blurred
      d.style.background = `radial-gradient(ellipse 55% 45% at 88% 12%, rgba(225,238,255,.6), transparent 70%), radial-gradient(circle at 118% 130%, #0a1530 0 ${px(380)}, #1846b0 ${px(470)}, #b9d3ff ${px(520)}, #2457cc ${px(570)}, #0b1838 ${px(700)}, #1a4cc0 ${px(800)}, #8fb6ff ${px(845)}, #1d4fb8 ${px(890)}, #08122a ${px(1100)})`;
      d.style.filter = `blur(${px(6)})`; d.style.transform = "scale(1.05)";
    }
    return d;
  }
  function dockBar(parent, wPx) {   // a Dock of plain rounded tiles (no real app icons)
    const n = 15, sz = wPx / (n * 1.18), d = el("div", "abs dock", parent);
    Object.assign(d.style, { width: n * sz * 1.18 + sz * 0.5 + "px", height: sz * 1.36 + "px", borderRadius: sz * 0.42 + "px" });
    const pal = ["#3b82f6", "#22c55e", "#f59e0b", "#ef4444", "#a855f7", "#0ea5e9", "#f97316", "#14b8a6", "#e11d48", "#64748b", "#eab308", "#8b5cf6", "#10b981", "#f43f5e", "#94a3b8"];
    for (let i = 0; i < n; i++) { const t = el("div", "abs", d); Object.assign(t.style, { width: sz + "px", height: sz + "px", borderRadius: sz * 0.24 + "px", background: `linear-gradient(160deg, ${shade(pal[i], 0.25)}, ${pal[i]})`, transform: `translate(${sz * 0.25 + i * sz * 1.18}px, ${sz * 0.18}px)` }); }
    return { d, w: n * sz * 1.18 + sz * 0.5, h: sz * 1.36 };
  }
  function appWindow(parent, o, ctx, wPx) {   // {src, title, chrome: "app" | "browser" | "none", url, dark, in, speed}
    const media = o.src ? ctx.media(o.src) : null, dark = o.dark !== false, bh = o.chrome === "none" ? 0 : wPx * 0.028;
    const side = o.chrome === "app" ? wPx * 0.16 : 0;
    const ch = media ? (wPx - side) * (media.h / media.w) : wPx * 0.56;
    const box = el("div", "l3 dwin" + (dark ? " dark" : ""), parent);
    Object.assign(box.style, { width: wPx + "px", height: bh + ch + "px", borderRadius: wPx * 0.012 + "px" });
    if (bh) {
      const bar = el("div", "abs dwin-bar", box); Object.assign(bar.style, { width: wPx + "px", height: bh + "px" });
      ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => { const dt = el("div", "abs", bar); Object.assign(dt.style, { width: bh * 0.3 + "px", height: bh * 0.3 + "px", borderRadius: "50%", background: c, transform: `translate(${bh * (0.45 + i * 0.45)}px, ${bh * 0.35}px)` }); });
      if (o.chrome === "browser" || o.url) { const u = el("div", "abs dwin-url", bar, esc(o.url || "")); Object.assign(u.style, { width: wPx * 0.4 + "px", height: bh * 0.62 + "px", lineHeight: bh * 0.62 + "px", fontSize: bh * 0.36 + "px", borderRadius: bh + "px", transform: `translate(${wPx * 0.3}px, ${bh * 0.19}px)` }); }
      else if (o.title) { const tt = el("div", "abs dwin-title", bar, esc(o.title)); Object.assign(tt.style, { width: wPx + "px", textAlign: "center", lineHeight: bh + "px", fontSize: bh * 0.38 + "px" }); }
    }
    if (side) { const sb = el("div", "abs dwin-side", box); Object.assign(sb.style, { width: side + "px", height: ch + "px", transform: `translate(0, ${bh}px)` });
      for (let i = 0; i < 7; i++) { const r = el("div", "abs", sb); Object.assign(r.style, { width: side * (0.45 + rnd(i) * 0.35) + "px", height: bh * 0.22 + "px", borderRadius: bh + "px", background: "rgba(255,255,255,.12)", transform: `translate(${side * 0.12}px, ${bh * (0.8 + i * 0.75)}px)` }); } }
    const content = el("div", "abs", box); Object.assign(content.style, { width: wPx - side + "px", height: ch + "px", overflow: "hidden", transform: `translate(${side}px, ${bh}px)` });
    let video = null;
    if (media) { const m = media.make(content); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" }); if (media.video) video = { v: media.video, clipIn: o.in || 0, speed: o.speed || 1, offset: o.at || 0 }; }
    return { box, w: wPx, h: bh + ch, content, bh, side, ch, video };
  }
  // camera keys that end with `rect` (fractions of a window) filling `fill` of the frame width
  function pushTo(win, wx, wy, rect, fill) {
    const [rx, ry, rw, rh] = rect, s = (fill * W) / (rw * win.w);
    const px = wx - win.w / 2 + (rx + rw / 2) * win.w, py = wy - win.h / 2 + (ry + rh / 2) * win.h;
    return { s, x: (-px * s) / W, y: (-py * s) / H, rx: 0, ry: 0, rz: 0 };
  }
  function burstFx(parent, n, colors, seed) {   // a puff of particles: they fly out, fall and fade
    const ps = [];
    for (let i = 0; i < n; i++) {
      const d = el("div", "abs", parent), sz = (4 + rnd(seed + i * 3) * 9) * S;
      Object.assign(d.style, { width: sz + "px", height: sz * (0.6 + rnd(seed + i) * 0.8) + "px", borderRadius: "40%", background: colors[i % colors.length], opacity: 0 });
      const a = -Math.PI * (0.1 + rnd(seed + i * 7) * 0.8), v = (260 + rnd(seed + i * 11) * 700) * S;
      ps.push({ d, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(seed + i * 5) * 720 });
    }
    return (t, x, y) => { for (const p of ps) { if (t < 0 || t > 1.1) { p.d.style.opacity = 0; continue; }
      p.d.style.opacity = (1 - t / 1.1).toFixed(3);
      p.d.style.transform = `translate(${(x + p.vx * t).toFixed(1)}px, ${(y + p.vy * t + 900 * S * t * t).toFixed(1)}px) rotate(${(p.r * t).toFixed(0)}deg)`; } };
  }
  // per-scene overlays any scene can carry: label (section label), note (spark + chip caption that reveals with the
  // voice), stamp {text, at | word, color, rot, x, y, size} (a rubber stamp that slams on)
  function dirOverlays(ctx) {
    const sc = ctx.sc, out = { update() {}, cues: () => [] }, parts = [];
    if (sc.label) {
      const l = el("div", "abs dir-label", ctx.root, esc(sc.label)); Object.assign(l.style, { fontSize: 26 * S + "px", transform: `translate(${W * 0.045}px, ${H * 0.05}px)`, zIndex: 30 });
      parts.push({ update(lt) { l.style.opacity = E.out3(prog(lt, 0.05, 0.25)).toFixed(3); } });
    }
    if (sc.note) {
      const fs = 30 * S, box = el("div", "abs", ctx.root); box.style.zIndex = 30;
      const sp = el("div", "abs", box, ICON.spark); Object.assign(sp.style, { width: fs * 1.1 + "px", height: fs * 1.1 + "px", transform: `translate(${W * 0.045}px, ${H * 0.055}px)` });
      const tb = TextBlock(box, sc.note, { size: fs / S, color: "#f2f2f4", align: "left", vpos: "top", weight: 500, region: { x: W * 0.045 + fs * 1.6, y: H * 0.05, w: W * 0.6, h: fs * 2 } });
      const times = ctx.times(tb.toks.map((t) => t.text));
      parts.push({ update(lt, d, e) { tb.update(lt, times, e); sp.style.opacity = E.out3(prog(lt, (times[0] || { s: 0 }).s - 0.2, 0.25)).toFixed(3); } });
    }
    if (sc.stamp) {
      const o = typeof sc.stamp === "string" ? { text: sc.stamp } : sc.stamp, col = o.color || "#e5383b";
      let at = o.at; if (at == null && o.word) { const pt = voIndex(sc, ctx).part(o.word); at = pt.said ? pStart(pt) : ctx.dur * 0.5; } if (at == null) at = ctx.dur * 0.5;
      const fs = (o.size || 130) * S, s = el("div", "abs dir-stamp", ctx.root, esc(o.text));
      Object.assign(s.style, { fontSize: fs + "px", color: col, borderColor: col, padding: `${fs * 0.06}px ${fs * 0.22}px`, borderWidth: fs * 0.07 + "px", borderRadius: fs * 0.12 + "px", zIndex: 31, fontFamily: ANTON });
      const sw = s.offsetWidth, sh = s.offsetHeight;
      parts.push({ update(lt) {
        const k = prog(lt, at, 0.16), ke = E.in3(k), after = Math.max(0, lt - at - 0.16), sh2 = after < 0.15 ? Math.sin(after * 80) * (0.15 - after) * 30 * S : 0;
        s.style.opacity = lt < at ? 0 : 0.94;
        s.style.transform = `translate(${(W * (0.5 + (o.x || 0)) - sw / 2 + sh2).toFixed(1)}px, ${(H * (0.5 + (o.y || 0)) - sh / 2).toFixed(1)}px) rotate(${o.rot ?? -9}deg) scale(${lerp(2.4, 1, ke).toFixed(3)})`;
      }, cues: () => [{ t: at + 0.14, name: "boom", gain: 0.55 }] });
    }
    if (!parts.length) return out;
    return { update(lt, d, e) { for (const p of parts) p.update(lt, d, e); }, cues: () => parts.flatMap((p) => (p.cues ? p.cues() : [])) };
  }

  // desktop: a wallpaper, a Dock, and app windows floating in 3D; the camera can push into one window.
  // fields: wall ("swirl" | "dunes" | "aurora" | image path), dock (false hides), windows [{src, w, x, y, z, ry, rz, chrome, title, url, dark, in, at}],
  //         push {win, rect [x, y, w, h] of that window, at, fill}, cam (keys), text/pos (caption)
  B.desktop = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, vids = [];
    const wall = wallpaper(ctx.root, sc.wall || "swirl", ctx);
    let dk = null; if (sc.dock !== false) { dk = dockBar(ctx.root, W * 0.5); dk.d.style.zIndex = 4; }
    const { view, world } = dirCam(ctx, 1700);
    const wins = (sc.windows || []).map((o, i) => {
      const win = appWindow(world, o, ctx, W * (o.w || 0.6));
      const x = (o.x || 0) * W, y = (o.y ?? -0.02) * H;
      win.box.style.transform = `translate3d(${x - win.w / 2}px, ${y - win.h / 2}px, ${(o.z || 0) * S}px) rotateY(${o.ry || 0}deg) rotateZ(${o.rz || 0}deg)`;
      if (win.video) vids.push(win.video);
      return { ...win, x, y, at: o.at ?? 0.05 + i * 0.12 };
    });
    const c = sc.cam, p = sc.push;
    let keys = Array.isArray(c) ? c : [{ at: 0, rx: 10, ry: -16, rz: 2, s: 0.9, y: 0.03, blur: 6 }, { at: Math.min(0.6, d * 0.3), blur: 0, ease: "out3" }, { at: d, rx: 5, ry: -6, rz: 1, s: 1.0, y: 0 }];
    if (p && wins[p.win || 0]) {
      const w0 = wins[p.win || 0], end = pushTo(w0, w0.x, w0.y, p.rect || [0, 0, 1, 1], p.fill || 0.8), at = p.at ?? d * 0.45;
      keys = keys.filter((k) => k.at < at).concat([{ at, ...keyAt(keys, at, CAM) }, { at: Math.min(d, at + (p.dur || 0.9)), ...end, ease: "inout3" }, { at: d + 0.01, ...end }]);
    }
    const cap = sc.text || null, tb = cap ? dirCaption(ctx, cap, { pos: sc.pos || "top", size: sc.size || "l" }) : null;
    const times = tb ? ctx.times(tb.toks.map((t) => t.text)) : [];
    return {
      update(lt, dur, exitK) {
        const k = keyAt(keys, lt, CAM);
        world.style.transform = camTf(k);
        wall.style.transform = `scale(${(1.04 + (k.s - 1) * 0.15).toFixed(4)}) translate(${((k.ry || 0) * 2 * S).toFixed(1)}px, 0)`;
        if (dk) { dk.d.style.transform = `translate(${(W - dk.w) / 2}px, ${H - dk.h - H * 0.015 + Math.max(0, (k.s - 1) * H * 0.4)}px)`; dk.d.style.opacity = clamp(1.6 - k.s).toFixed(3); }
        wins.forEach((w) => { const kk = E.out5(prog(lt, w.at, 0.6)); w.box.style.opacity = clamp(kk * 1.5).toFixed(3); });
        setFx(view, 1 - exitK, (k.blur || 0) * S);
        if (tb) tb.update(lt, times, exitK);
      },
      cues() { return [{ t: 0.05, name: "swish", gain: 0.25 }, ...(tb ? tb.cues(times) : [])]; },
      videos: vids,
    };
  };

  // reply: an agent app window; the reply streams in (on the words if it's said), a thinking line pulses under it.
  // fields: intro ("Here's the script for your video:"), text (streamed), thinking ("Writing…"), wall, title, cam
  B.reply = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, vi = voIndex(sc, ctx);
    const wall = wallpaper(ctx.root, sc.wall || "swirl", ctx);
    const { view, world } = dirCam(ctx, 1600);
    const win = appWindow(world, { chrome: "app", title: sc.title || "", dark: true }, ctx, W * 0.66);
    win.box.style.transform = `translate3d(${-win.w / 2}px, ${-win.h / 2}px, 0)`;
    const fs = 30 * S, x0 = win.w * 0.12;
    const intro = el("div", "abs", win.content, esc(sc.intro || "")); Object.assign(intro.style, { fontSize: fs * 0.8 + "px", color: "#cfcfd4", transform: `translate(${x0}px, ${win.ch * 0.22}px)`, whiteSpace: "pre" });
    const body = el("div", "abs", win.content); Object.assign(body.style, { fontSize: fs * 1.05 + "px", fontWeight: 600, color: "#f4f4f6", transform: `translate(${x0}px, ${win.ch * 0.22 + fs * 1.6}px)`, width: win.w * 0.6 + "px", whiteSpace: "normal", lineHeight: 1.3 });
    const think = el("div", "abs", win.content); think.innerHTML = `<span style="display:inline-block;width:${fs * 0.8}px;height:${fs * 0.8}px;vertical-align:-0.12em;margin-right:${fs * 0.3}px">${ICON.spark}</span>${esc(sc.thinking || "Writing…")}`;
    Object.assign(think.style, { fontSize: fs * 0.75 + "px", color: "#D97757", whiteSpace: "pre" });
    const pt = vi.part(sc.text || "", 0.3, 9);
    const keys = Array.isArray(sc.cam) ? sc.cam : [{ at: 0, rx: 12, ry: 18, rz: -2, s: 0.82, x: 0.03, blur: 6 }, { at: Math.min(0.5, d * 0.25), blur: 0, ease: "out3" },
      { at: Math.max(Math.min(0.5, d * 0.25) + 0.01, pStart(pt) - 0.1), rx: 6, ry: 10, rz: -1, s: 0.9, x: 0.01 },
      { at: d, ...pushTo(win, 0, 0, [0.1, 0.18, 0.62, 0.3], 0.72), ease: "inout3" }];
    return {
      update(lt, dur, exitK) {
        const k = keyAt(keys, lt, CAM); world.style.transform = camTf(k);
        body.textContent = typedAt(pt, lt);
        think.style.transform = `translate(${x0}px, ${win.ch * 0.22 + fs * 1.6 + body.offsetHeight + fs * 0.7}px)`;
        think.style.opacity = (0.55 + 0.45 * Math.sin(lt * 6) ** 2).toFixed(3);
        setFx(view, 1 - exitK, (k.blur || 0) * S);
      },
      cues() { return [{ t: 0.05, name: "swish", gain: 0.25 }]; },
    };
  };

  // panel: the product's own UI acted out on the words. A preview on the left; on the right a checklist that ticks
  // as each item is said, a slider the cursor drags, a toggle it clicks; an idea typed below and sent, then the
  // caption shows on the preview.
  // fields: src (preview), title ("WHAT IT DOES"), checks [..], bring ("YOU BRING"), slider {label, right, from, to, word | at},
  //         toggle {options [a, b], pick, word | at}, prompt (typed), placeholder, caption (on the preview after sending), color
  B.panel = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, vi = voIndex(sc, ctx), acc = sc.color || theme.accent, vids = [];
    const { view, world } = dirCam(ctx, 1700);
    const PW = W * 0.9, fs = 34 * S, gap = fs;
    const root = el("div", "l3 pnl", world);
    const media = ctx.media(sc.src), mw = PW * 0.64, mh = mw * (media.h / media.w);
    const prevBox = el("div", "abs pnl-prev", root); Object.assign(prevBox.style, { width: mw + "px", height: mh + "px", borderRadius: fs * 0.5 + "px", transform: `translate(${gap}px, ${gap}px)` });
    const m = media.make(prevBox); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" });
    if (media.video) vids.push({ v: media.video, clipIn: sc.in || 0, speed: sc.speed || 1 });
    const capEl = el("div", "abs", prevBox, esc(sc.caption || "")); Object.assign(capEl.style, { width: "100%", textAlign: "center", bottom: mh * 0.12 + "px", top: "auto", fontSize: fs * 1.4 + "px", color: "#fff", textShadow: "0 2px 18px rgba(0,0,0,.6)", opacity: 0 });
    const prog0 = el("div", "abs", prevBox); Object.assign(prog0.style, { height: 3 * S + "px", top: mh - 3 * S + "px", background: acc, width: 0 });
    const cx = gap * 2 + mw, cw = PW - cx - gap;
    const col = el("div", "abs", root); col.style.transform = `translate(${cx}px, ${gap}px)`;
    const small = (t, y) => { const e = el("div", "abs pnl-small", col, esc(t)); Object.assign(e.style, { fontSize: fs * 0.62 + "px", transform: `translate(0, ${y}px)` }); return e; };
    small(sc.title || "WHAT IT DOES", 0);
    const checks = (sc.checks || []).map((t, i) => {
      const r = el("div", "abs", col); r.style.transform = `translate(0, ${fs * (1.3 + i * 1.35)}px)`;
      const dot = el("div", "abs", r); Object.assign(dot.style, { width: fs * 0.8 + "px", height: fs * 0.8 + "px", borderRadius: "50%", boxShadow: `inset 0 0 0 ${1.5 * S}px #55565c` });
      const tk = el("div", "abs", dot, `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M6 12.5l4 4 8-9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`); tk.style.cssText += ";width:100%;height:100%;opacity:0";
      const lb = el("div", "abs", r, esc(t)); Object.assign(lb.style, { fontSize: fs * 0.8 + "px", color: "#d4d4d8", whiteSpace: "nowrap", transform: `translate(${fs * 1.2}px, ${-fs * 0.05}px)` });
      const pt = vi.part(t), at = pt.said ? pStart(pt) : 0.3 + i * 0.35;
      return { dot, tk, at };
    });
    let y = fs * (1.6 + checks.length * 1.35);
    if (sc.bring !== "" && (sc.bring || sc.slider || sc.toggle)) { small(sc.bring || "YOU BRING", y); y += fs * 1.3; }
    let slider = null;
    if (sc.slider) {
      const o = sc.slider, sl = el("div", "abs", col); sl.style.transform = `translate(0, ${y}px)`;
      el("div", "abs pnl-lab", sl, esc(o.label || "")).style.fontSize = fs * 0.75 + "px";
      if (o.right) { const rr = el("div", "abs pnl-small", sl, esc(o.right)); Object.assign(rr.style, { fontSize: fs * 0.62 + "px", left: "auto", right: -cw + "px" }); }
      const tr = el("div", "abs", sl); Object.assign(tr.style, { width: cw + "px", height: 4 * S + "px", borderRadius: 4 * S + "px", background: "#3a3b40", transform: `translate(0, ${fs * 1.25}px)` });
      const fill = el("div", "abs", sl); Object.assign(fill.style, { height: 4 * S + "px", borderRadius: 4 * S + "px", background: acc, transform: `translate(0, ${fs * 1.25}px)` });
      const kn = el("div", "abs", sl); Object.assign(kn.style, { width: fs * 0.8 + "px", height: fs * 0.8 + "px", borderRadius: "50%", background: "#fff", boxShadow: "0 2px 8px rgba(0,0,0,.4)" });
      const pt = o.word ? vi.part(o.word) : null, at = o.at ?? (pt && pt.said ? pStart(pt) : d * 0.6);
      slider = { kn, fill, at, from: o.from ?? 0.15, to: o.to ?? 0.92, y: y + fs * 1.25, w: cw };
      y += fs * 2.2;
    }
    let toggle = null;
    if (sc.toggle) {
      const o = sc.toggle, opts = (o.options || ["Regular", "Bold"]).map((t, i) => {
        const b = el("div", "abs pnl-tog", col, esc(t)); Object.assign(b.style, { fontSize: fs * 0.66 + "px", padding: `${fs * 0.3}px ${fs * 0.7}px`, borderRadius: fs * 0.3 + "px", fontWeight: i ? 700 : 500 });
        return b; });
      let xx = 0; opts.forEach((b) => { b.style.transform = `translate(${xx}px, ${y}px)`; b._x = xx; xx += b.offsetWidth + fs * 0.5; });
      const pt = o.word ? vi.part(o.word) : null, at = o.at ?? (pt && pt.said ? pStart(pt) : d * 0.75);
      toggle = { opts, at, pick: o.pick ?? 1, y };
      y += fs * 2;
    }
    const PH = Math.max(mh, y) + gap * 2;
    const pr = vi.part(sc.prompt || "", 0.4);
    const sendAt = sc.prompt ? pEnd(pr) + 0.2 : Infinity;
    const bar = el("div", "abs pnl-bar", root); const bh = fs * 2;
    Object.assign(bar.style, { width: PW + "px", height: bh + "px", borderRadius: fs * 0.5 + "px", transform: `translate(0, ${PH + fs * 0.6}px)` });
    const field = el("div", "abs", bar); Object.assign(field.style, { fontSize: fs * 0.8 + "px", lineHeight: bh + "px", whiteSpace: "pre", transform: `translate(${fs}px, 0)` });
    const caret = caretEl(bar, fs);
    const snd = el("div", "abs", bar, ICON.up); Object.assign(snd.style, { width: fs * 1.1 + "px", height: fs * 1.1 + "px", borderRadius: "50%", background: acc, padding: fs * 0.2 + "px", boxSizing: "border-box", transform: `translate(${PW - fs * 1.6}px, ${(bh - fs * 1.1) / 2}px)` });
    Object.assign(root.style, { width: PW + "px", height: PH + "px", borderRadius: fs * 0.7 + "px" });
    const TH = PH + fs * 0.6 + bh;
    root.style.transform = `translate3d(${-PW / 2}px, ${-TH / 2}px, 0)`;
    const cur = el("div", "abs cursor", ctx.root, `<svg width="${34 * S}" height="${34 * S}" viewBox="0 0 24 24"><path d="M4 2l15 10-7 1.4L8.6 21z" fill="#fff" stroke="#000" stroke-width="1.4"/></svg>`); cur.style.zIndex = 25;
    const keys = Array.isArray(sc.cam) ? sc.cam : [{ at: 0, rx: 14, ry: -10, s: 0.9, y: 0.04, blur: 8 }, { at: Math.min(0.6, d * 0.3), rx: 6, ry: -4, s: 1, y: 0, blur: 0, ease: "out5" }, { at: d, rx: 3, ry: -2, s: 1.04, y: 0 }];
    return {
      update(lt, dur, exitK) {
        const k = keyAt(keys, lt, CAM); world.style.transform = camTf(k);
        checks.forEach((c) => { const kk = E.back(prog(lt, c.at, 0.3)); c.dot.style.background = lt >= c.at ? acc : "transparent"; c.dot.style.boxShadow = lt >= c.at ? "none" : `inset 0 0 0 ${1.5 * S}px #55565c`; c.tk.style.opacity = clamp(kk).toFixed(3); c.dot.style.transform = `scale(${lt >= c.at ? lerp(0.6, 1, kk).toFixed(3) : 1})`; });
        let cx2 = null, cy2 = null, click = false;
        // the cursor's screen position is approximate (the panel sits nearly flat to the camera at that point)
        const toScreen = (lx, ly) => [W / 2 + (k.x || 0) * W + (lx - PW / 2) * (k.s ?? 1), H / 2 + (k.y || 0) * H + (ly - TH / 2) * (k.s ?? 1)];
        if (slider) {
          const kk = E.inout3(prog(lt, slider.at, 0.7)), v = lerp(slider.from, slider.to, kk);
          slider.kn.style.transform = `translate(${v * slider.w - 0.4 * fs}px, ${fs * 1.25 - 0.4 * fs + 2 * S}px)`;
          slider.fill.style.width = v * slider.w + "px";
          if (lt > slider.at - 0.5 && lt < slider.at + 1.0) [cx2, cy2] = toScreen(cx + v * slider.w, gap + slider.y);
        }
        if (toggle) {
          const on = lt >= toggle.at;
          toggle.opts.forEach((b, i) => { const sel = on ? i === toggle.pick : i !== toggle.pick; b.style.background = sel ? acc : "transparent"; b.style.color = sel ? "#fff" : "#bdbdc3"; });
          if (lt > toggle.at - 0.5 && lt < toggle.at + 0.6) { const b = toggle.opts[toggle.pick]; [cx2, cy2] = toScreen(cx + b._x + b.offsetWidth / 2, gap + toggle.y + fs * 0.7); click = Math.abs(lt - toggle.at) < 0.12; }
          capEl.style.fontWeight = on ? 800 : 500;
        }
        if (cx2 != null) { cur.style.opacity = 1; cur.style.transform = `translate(${cx2.toFixed(1)}px, ${cy2.toFixed(1)}px) scale(${click ? 0.85 : 1})`; } else cur.style.opacity = 0;
        const sent = lt >= sendAt, txt = sent ? "" : typedAt(pr, lt), typing = lt >= pStart(pr) && !sent;
        field.textContent = txt || (sent ? "Reply…" : sc.placeholder || "Describe your idea…");
        field.style.color = txt ? "#f2f2f4" : "#7d7e85";
        caret.style.opacity = typing && (txt || Math.floor(lt * 2.2) % 2 === 0) ? 1 : 0;
        caret.style.transform = `translate(${fs + (txt ? field.offsetWidth + 2 * S : 0)}px, ${fs * 0.5}px)`;
        capEl.style.opacity = E.out3(prog(lt, sendAt + 0.3, 0.4)).toFixed(3);
        prog0.style.width = (clamp(lt / dur) * mw).toFixed(1) + "px";
        setFx(view, 1 - exitK, (k.blur || 0) * S);
      },
      cues() { return [...checks.map((c) => ({ t: c.at, name: "click", gain: 0.3 })), ...(toggle ? [{ t: toggle.at, name: "click", gain: 0.5 }] : []), ...typeCues(sc.prompt ? pr : null), ...(sendAt < d ? [{ t: sendAt, name: "pop", gain: 0.4 }] : [])]; },
      videos: vids,
    };
  };

  // chapters: a fast feature montage. One card per item with a section label; cards change with a glass shatter,
  // a wipe or a blur. items [{label, src, text (typed big over the card), word (a big word that reveals letter by letter),
  //   glass {text, slider} (a frosted card), code {kicker, title, lines}, fx ("shatter" | "wipe" | "blur"), dur}]
  B.chapters = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, vids = [], items = sc.items || [];
    const CW = W * 0.62, CH = CW * 9 / 16, X = (W - CW) / 2, Y = (H - CH) / 2 + H * 0.03;
    const total = items.reduce((a, it) => a + (it.dur || 1), 0);
    let t0 = 0;
    const cards = items.map((it, i) => {
      const at = t0, du = ((it.dur || 1) / total) * d; t0 += du;
      const card = el("div", "abs chp-card", ctx.root);
      Object.assign(card.style, { width: CW + "px", height: CH + "px", borderRadius: 18 * S + "px", transform: `translate(${X}px, ${Y}px)` });
      const fill = (inner) => { Object.assign(inner.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" }); };
      if (it.src) { const md = ctx.media(it.src), m = md.make(card); fill(m); if (md.video) vids.push({ v: md.video, clipIn: it.in || 0, speed: it.speed || 1, offset: at }); }
      let typer = null;
      if (it.code) {
        card.style.background = "linear-gradient(135deg, #17161a, #0e0d10)";
        const c = it.code, fs = CH * 0.052;
        const k = el("div", "abs", card, esc(c.kicker || "")); Object.assign(k.style, { fontSize: fs * 0.7 + "px", color: "#cfcfd4", transform: `translate(${CW * 0.06}px, ${CH * 0.12}px)` });
        const tt = el("div", "abs", card, esc(c.title || "")); Object.assign(tt.style, { fontSize: fs * 2.3 + "px", fontFamily: ANTON, color: "#f0715a", transform: `translate(${CW * 0.06}px, ${CH * 0.17}px)`, whiteSpace: "pre" });
        const kw = /\b(const|let|return|function|await|new|for|if)\b/g;
        (c.lines || []).forEach((ln, j) => { const e = el("div", "abs chp-code", card); e.innerHTML = esc(ln).replace(/(&quot;|")(.*?)\1/g, '<i class="s">"$2"</i>').replace(kw, '<i class="k">$1</i>').replace(/\.(\w+)\(/g, '.<i class="f">$1</i>(');
          Object.assign(e.style, { fontSize: fs * 1.05 + "px", transform: `translate(${CW * 0.06 + (j && j < c.lines.length - 1 ? fs * 1.6 : 0)}px, ${CH * (0.42 + j * 0.115)}px)` }); });
        const streak = el("div", "abs", card); Object.assign(streak.style, { width: CW * 1.4 + "px", height: CH * 0.08 + "px", background: "linear-gradient(90deg, transparent, rgba(240,113,90,.35), transparent)", transform: `translate(${-CW * 0.2}px, ${CH * 0.72}px) rotate(-8deg)`, filter: `blur(${6 * S}px)` });
      }
      if (it.glass) {
        const g = el("div", "layer", card); g.style.background = "radial-gradient(ellipse 60% 55% at 20% 25%, #7a5cff, transparent 70%), radial-gradient(ellipse 65% 60% at 85% 75%, #2070ff, transparent 70%), linear-gradient(135deg, #1b1447, #0a1b4d)";
        const gc = el("div", "abs chp-glass", card); Object.assign(gc.style, { width: CW * 0.56 + "px", height: CH * 0.44 + "px", borderRadius: 18 * S + "px", transform: `translate(${CW * 0.22}px, ${CH * 0.26}px)` });
        const tx = el("div", "abs", gc); Object.assign(tx.style, { fontSize: CH * 0.07 + "px", color: "#111", fontWeight: 600, transform: `translate(${CW * 0.03}px, ${CH * 0.08}px)`, whiteSpace: "pre" });
        const trk = el("div", "abs", gc); Object.assign(trk.style, { width: CW * 0.44 + "px", height: 6 * S + "px", borderRadius: 6 * S + "px", background: "linear-gradient(90deg,#2f6bff,#5aa0ff)", transform: `translate(${CW * 0.03}px, ${CH * 0.27}px)` });
        const kn = el("div", "abs", gc); Object.assign(kn.style, { width: 26 * S + "px", height: 26 * S + "px", borderRadius: "50%", background: "#fff", boxShadow: "0 2px 10px rgba(0,0,0,.25)" });
        typer = (lt) => { const kk = clamp((lt - at - 0.1) / Math.max(0.2, du * 0.7)); tx.textContent = it.glass.text.slice(0, Math.ceil(it.glass.text.length * kk)); kn.style.transform = `translate(${CW * 0.03 + CW * 0.44 * lerp(0.55, 0.92, E.inout3(kk)) - 13 * S}px, ${CH * 0.27 - 10 * S}px)`; };
      }
      if (it.word) {
        if (!it.src && !it.glass) card.style.background = "radial-gradient(ellipse 70% 60% at 20% 20%, #6d5cff, transparent 70%), linear-gradient(135deg, #2a1f7a, #0f2a8a)";
        const w = el("div", "abs", card); Object.assign(w.style, { fontSize: CH * 0.2 + "px", fontWeight: 700, color: "#fff", letterSpacing: "-0.03em", whiteSpace: "pre", transform: `translate(${CW * 0.08}px, ${CH * 0.26}px)` });
        const spans = it.word.split("").map((ch) => { const s = el("span", "", w, esc(ch)); s.style.display = "inline-block"; return s; });
        typer = (lt) => spans.forEach((s, j) => { const kk = E.out3(prog(lt, at + 0.08 + j * Math.min(0.07, du * 0.6 / spans.length), 0.25)); s.style.opacity = kk.toFixed(3); s.style.transform = `translateY(${((1 - kk) * 20 * S).toFixed(1)}px)`; s.style.filter = kk < 0.98 ? `blur(${((1 - kk) * 10 * S).toFixed(1)}px)` : "none"; });
      }
      if (it.text) {
        const tx = el("div", "abs", card); Object.assign(tx.style, { fontSize: CH * 0.13 + "px", fontFamily: ANTON, color: it.textColor || "#111", whiteSpace: "pre", bottom: CH * 0.06 + "px", top: "auto", left: CW * 0.05 + "px" });
        const prev = typer; typer = (lt) => { if (prev) prev(lt); tx.textContent = it.text.slice(0, Math.ceil(it.text.length * clamp((lt - at - 0.15) / Math.max(0.2, du * 0.55)))); };
      }
      const lab = el("div", "abs dir-label", ctx.root, esc(it.label || "")); Object.assign(lab.style, { fontSize: 24 * S + "px", transform: `translate(${X}px, ${Y - 40 * S}px)` });
      return { card, lab, at, du, it, typer, fx: it.fx || ["shatter", "wipe", "blur"][i % 3] };
    });
    // glass shatter: the outgoing card is cut into triangles (copies of it, each clipped) that fly apart in 3D
    cards.forEach((c, i) => {
      if (c.fx !== "shatter" || i === cards.length - 1) return;
      c.shards = [];
      const gx = 4, gy = 3;
      for (let a = 0; a < gx; a++) for (let b = 0; b < gy; b++) for (let tri = 0; tri < 2; tri++) {
        const x0 = (a / gx) * 100, x1 = ((a + 1) / gx) * 100, y0 = (b / gy) * 100, y1 = ((b + 1) / gy) * 100;
        const j1 = (rnd(a * 9 + b) - 0.5) * 8, poly = tri ? `${x0}% ${y0}%, ${x1}% ${y0 + j1}%, ${x0}% ${y1}%` : `${x1}% ${y0 + j1}%, ${x1}% ${y1}%, ${x0}% ${y1}%`;
        const sh = c.card.cloneNode(true); ctx.root.appendChild(sh);
        sh.style.clipPath = `polygon(${poly})`; sh.style.opacity = 0;
        const cxp = ((a + 0.5) / gx - 0.5), cyp = ((b + 0.5) / gy - 0.5), q = a * 7 + b * 3 + tri;
        c.shards.push({ sh, vx: cxp * W * (0.6 + rnd(q) * 0.6), vy: cyp * H * (0.6 + rnd(q + 1) * 0.6) + H * 0.15, rz: (rnd(q + 2) - 0.5) * 120, rx: (rnd(q + 3) - 0.5) * 140 });
      }
    });
    const T = 0.3;
    return {
      update(lt, dur, exitK) {
        cards.forEach((c, i) => {
          const end = c.at + c.du, next = cards[i + 1];
          const prev = cards[i - 1], early = prev ? T : 0, on = lt >= c.at - early && lt < end + (next ? 0 : 99);
          let op = on ? 1 : 0, tfm = `translate(${X}px, ${Y}px)`, filt = "none";
          if (prev && prev.fx === "blur" && lt < c.at) op *= prog(lt, c.at - T, T);   // a blur change cross-fades
          if (i === 0) { const k = E.out5(prog(lt, 0, 0.5)); op *= k; tfm = `translate(${X}px, ${Y + (1 - k) * 60 * S}px) scale(${lerp(0.94, 1, k)})`; }
          if (next && lt >= end - T && lt < end) {   // the change to the next card
            const k = prog(lt, end - T, T);
            if (c.fx === "wipe") { c.card.style.clipPath = `inset(0 0 0 ${(k * 100).toFixed(1)}%)`; next.card.style.display = "block"; }
            else if (c.fx === "blur") { filt = `blur(${(k * 24 * S).toFixed(1)}px)`; op *= 1 - k; tfm += ` scale(${lerp(1, 1.08, k)})`; }
            else if (c.fx === "shatter") op = 0;
          } else c.card.style.clipPath = "none";
          c.card.style.opacity = op.toFixed(3); c.card.style.transform = tfm; c.card.style.filter = filt;
          c.card.style.zIndex = lt < c.at ? 1 : 2;   // the next card waits underneath during a change
          if (c.shards) c.shards.forEach((s) => {
            const k = prog(lt, end - T, T + 0.25);
            if (lt < end - T || k >= 1) { s.sh.style.opacity = 0; return; }
            const e = E.out3(k);
            s.sh.style.opacity = (1 - k * k).toFixed(3); s.sh.style.zIndex = 4;
            s.sh.style.transform = `translate(${(X + s.vx * e).toFixed(1)}px, ${(Y + s.vy * e).toFixed(1)}px) perspective(${1200 * S}px) rotateX(${(s.rx * e).toFixed(1)}deg) rotateZ(${(s.rz * e).toFixed(1)}deg) scale(${lerp(1, 1.1, e).toFixed(3)})`;
          });
          const lk = lt >= c.at && lt < end ? 1 : 0; c.lab.style.opacity = lk;
          if (c.typer && lt >= c.at - T - 0.05 && lt < end) c.typer(lt);
        });
      },
      cues() { return cards.slice(0, -1).filter((c) => c.fx === "shatter").map((c) => ({ t: c.at + c.du - T, name: "boom", gain: 0.35 })); },
      videos: vids,
    };
  };

  // watch: a video page in a browser on a wallpaper. The camera pushes in under the player and the line types into
  // the comment field as it's said; a file card pops in beside it.
  // fields: src (the video), title, channel, subs, line (typed), doc {title, sub} (the card that pops), wall, items [srcs] (sidebar thumbs), url
  // ---------- match: a shot built for match cuts ----------
  // Items are placed by where their focus rect sits in the frame, and the camera by which rect it holds where and how
  // wide, so the scenes on either side of a cut can name the same spot and size. Fields: reference/plan.md#match
  B.match = (ctx) => {
    const sc = ctx.sc, light = isLight(sc.bg);
    const tilt = el("div", "layer", ctx.root);   // the 3D tilt turns around the camera's screen point; nothing is CSS-scaled, so images stay crisp
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    Object.assign(svg.style, { position: "absolute", left: 0, top: 0, overflow: "visible" }); svg.setAttribute("width", W); svg.setAttribute("height", H);
    tilt.appendChild(svg);
    const lines = (sc.lines || []).map((ln) => {
      const p = document.createElementNS(NS, "path");
      for (const [k, v] of Object.entries({ fill: "none", stroke: ln.color || "#c7c7cc", "stroke-linecap": "round", "stroke-linejoin": "round", pathLength: 1, "stroke-dasharray": "1 1" })) p.setAttribute(k, v);
      svg.appendChild(p); return { ln, p };
    });
    const items = (sc.items || []).map((it) => {
      const o = { it, keys: [{ at: 0, x: it.x ?? 0.5, y: it.y ?? 0.5, w: it.w ?? 0.3, o: it.o ?? 1 }, ...(it.keys || [])] };
      o.px = (r) => o.mw ? [r[0] * o.mw, o.barH + r[1] * o.mh, r[2] * o.mw, r[3] * o.mh] : [r[0] * o.nw, r[1] * o.nh, r[2] * o.nw, r[3] * o.nh];   // item fractions -> box px
      if (it.glow) { o.glow = el("div", "abs", tilt); o.glow.style.background = `radial-gradient(closest-side, ${hexA(theme.accent, 0.32)}, transparent)`; }
      const box = o.box = el("div", "abs", tilt);
      if (it.brand) {   // the brand lockup: mark + name, laid out at 100px and scaled by font size
        Object.assign(box.style, { display: "flex", alignItems: "center", gap: "0.28em", fontSize: "100px", fontWeight: 600, letterSpacing: "-0.04em", whiteSpace: "nowrap", color: light ? theme.ink : "#fff" });
        if (brand.mark) { const m = el("img", "", box); m.src = url(brand.mark); Object.assign(m.style, { height: "1em", width: "1em", objectFit: "contain" }); }   // fixed size: it may not be decoded when measured
        el("span", "", box, esc(brand.name));
        o.nw = box.offsetWidth; o.nh = box.offsetHeight; o.font = true;
        o.focus = o.px(it.focus || [0, 0, 1, 1]);
        return o;
      }
      const m = media(it.src), barH = it.chrome === "browser" ? m.w * 0.026 : 0;
      o.nw = m.w; o.nh = m.h + barH; o.barH = barH; o.mw = m.w; o.mh = m.h;
      if (barH) {
        Object.assign(box.style, { background: "#fff", overflow: "hidden", borderRadius: "1em", boxShadow: `0 0 0 1px rgba(0,0,0,.07), 0 ${30 * S}px ${90 * S}px rgba(0,0,0,.35)` });
        const bar = el("div", "abs", box); Object.assign(bar.style, { width: "100%", height: (barH / o.nh) * 100 + "%", borderBottom: "1px solid rgba(0,0,0,.06)" });
        [0, 1, 2].forEach((i) => { const d = el("div", "abs", bar); Object.assign(d.style, { width: "0.75em", height: "0.75em", borderRadius: "50%", background: "#d9d9dc", left: 1.3 + i * 1.15 + "em", top: "50%", marginTop: "-0.375em" }); });
        o.font = true;
      }
      const layer = (src) => { const im = media(src).make(box); Object.assign(im.style, { position: "absolute", left: 0, top: (barH / o.nh) * 100 + "%", width: "100%", height: (m.h / o.nh) * 100 + "%" }); return im; };
      layer(it.src);
      if (it.swap) o.swap = layer(it.swap.src);   // crossfades to another state of the same screen
      if (it.spot) {   // spot {rect, at, dur}: everything but that rect starts dimmed, and lifts from `at`
        const r = it.spot.rect, sp = o.spot = el("div", "abs", box); o.font = true; box.style.overflow = "hidden";
        Object.assign(sp.style, { left: r[0] * 100 + "%", top: ((barH + r[1] * m.h) / o.nh) * 100 + "%", width: r[2] * 100 + "%", height: ((r[3] * m.h) / o.nh) * 100 + "%",
          borderRadius: (it.spot.radius ?? 1.1) + "em", boxShadow: `0 0 0 ${4 * W}px ${hexA(theme.dark, 0.9)}` });
      }
      o.focus = o.px(it.focus || [0, 0, 1, 1]);
      return o;
    });
    const byId = (id) => items.find((o) => o.it.id === id) || items[0];
    const place = (o, t) => {   // the item's box in world px (world = the frame at camera rest)
      const v = keyAt(o.keys, t, ["x", "y", "w", "o"]), f = o.focus, k = (v.w * W) / f[2];
      return { k, o: v.o, x: v.x * W - (f[0] + f[2] / 2) * k, y: v.y * H - (f[1] + f[3] / 2) * k };
    };
    const camKeys = (sc.cam || []).map((c) => {
      const o = byId(c.on), p = place(o, c.at || 0), r = c.rect ? o.px(c.rect) : o.focus;
      const w = r[2] * p.k;
      return { at: c.at || 0, ease: c.ease, cx: (c.x ?? 0.5) * W, cy: (c.y ?? 0.5) * H, px: p.x + (r[0] + r[2] / 2) * p.k, py: p.y + (r[1] + r[3] / 2) * p.k, ls: Math.log(((c.w ?? 0.3) * W) / w), rx: c.rx || 0, ry: c.ry || 0 };
    });
    const camAt = (t) => camKeys.length ? keyAt(camKeys, t, ["cx", "cy", "px", "py", "ls", "rx", "ry"]) : { cx: W / 2, cy: H / 2, px: W / 2, py: H / 2, ls: 0, rx: 0, ry: 0 };
    const roundPath = (P, r) => {
      let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
      for (let i = 1; i < P.length - 1; i++) {
        const [a, b, c] = [P[i - 1], P[i], P[i + 1]], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, rr = Math.min(r, l1 / 2, l2 / 2);
        d += ` L${(b[0] + ((a[0] - b[0]) * rr) / l1).toFixed(1)},${(b[1] + ((a[1] - b[1]) * rr) / l1).toFixed(1)} Q${b[0].toFixed(1)},${b[1].toFixed(1)} ${(b[0] + ((c[0] - b[0]) * rr) / l2).toFixed(1)},${(b[1] + ((c[1] - b[1]) * rr) / l2).toFixed(1)}`;
      }
      const e = P[P.length - 1]; return d + ` L${e[0].toFixed(1)},${e[1].toFixed(1)}`;
    };
    // caption: the line as it's said, fixed on screen above the shot
    let tb = null, times = [], scrim = null;
    if (sc.text !== false && (sc.text ?? sc.vo)) {
      const pos = sc.pos || "top";
      const region = pos === "top" ? { x: W * 0.07, y: H * 0.07, w: W * 0.86, h: H * 0.2 } : pos === "bottom" ? { x: W * 0.07, y: H * 0.73, w: W * 0.86, h: H * 0.2 } : { x: W * 0.07, y: 0, w: W * 0.86, h: H };
      if (sc.scrim) scrim = el("div", "abs", ctx.root);
      tb = TextBlock(ctx.root, sc.text ?? sc.vo, { size: sc.size || "m", color: sc.color || (light ? theme.ink : sc.bg === "accent" ? "#fff" : theme.paper), align: "center", vpos: pos, region, weight: sc.weight });
      if (sc.bg === "accent") { tb.root.style.setProperty("--pill-bg", "#fff"); tb.root.style.setProperty("--pill-fg", theme.accent); }   // a green pill on green would vanish
      times = ctx.times(tb.toks.map((t) => t.text));
      if (scrim) { const y0 = pos === "top" ? 0 : tb.top - 60 * S, y1 = pos === "top" ? tb.top + tb.height + 60 * S : H;
        Object.assign(scrim.style, { width: W + "px", height: y1 - y0 + "px", transform: `translateY(${y0}px)`, background: `linear-gradient(${pos === "top" ? "to bottom" : "to top"}, ${sc.scrim} 55%, ${hexA(sc.scrim, 0)})` }); }
    }
    // from: "pill" — the caption's pill flies to the item's spot (fly [t0, t1]) and turns into it (morph [t0, t1])
    const pillItem = items.find((o) => o.it.from === "pill"), gr = tb && tb.pills[0];
    let clone = null, pill0 = null;
    if (pillItem && gr) {
      const [f0] = pillItem.it.fly || [0.5, 1];
      tb.update(f0, times, 0);
      const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(gr.bg.style.transform);
      if (!m) throw new Error("match: cannot read the caption pill position " + gr.bg.style.transform);
      pill0 = { x: +m[1], y: +m[2], w: parseFloat(gr.bg.style.width), h: parseFloat(gr.bg.style.height) };
      clone = el("div", "abs pill", ctx.root);
      Object.assign(clone.style, { display: "flex", alignItems: "center", justifyContent: "center", fontSize: tb.fs * 0.9 + "px", fontWeight: 600, color: "var(--pill-fg, #fff)", letterSpacing: "-0.03em", whiteSpace: "nowrap" });
      clone.textContent = gr.toks.map((t) => t.text).join(" ");
    }
    let cur = null;
    const curKeys = sc.cursor ? (sc.cursor.keys || []) : [];
    if (sc.cursor) {
      cur = el("div", "cursor", tilt);
      cur.innerHTML = `<svg width="${34 * S}" height="${44 * S}" viewBox="0 0 20 26"><path d="M1.5 1.5 L1.5 20.5 L6.4 16 L9.6 23.6 L13 22.1 L9.9 14.7 L16.6 14.7 Z" fill="#0b0b0c" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    }
    return {
      update(lt, dur, exitK) {
        const c = camAt(lt), s = Math.exp(c.ls);
        const map = (x, y) => [c.cx + s * (x - c.px), c.cy + s * (y - c.py)];
        tilt.style.transformOrigin = `${c.cx.toFixed(1)}px ${c.cy.toFixed(1)}px`;
        tilt.style.transform = c.rx || c.ry ? `perspective(${2200 * S}px) rotateX(${c.rx.toFixed(3)}deg) rotateY(${c.ry.toFixed(3)}deg)` : "";
        for (const { ln, p } of lines) {
          p.setAttribute("d", roundPath(ln.pts.map(([x, y]) => map(x * W, y * H)), (ln.r ?? 16) * S * s));
          p.setAttribute("stroke-width", ((ln.width ?? 3) * S * s).toFixed(2));
          p.setAttribute("stroke-dashoffset", (1 - E.out3(prog(lt, ln.at || 0, ln.dur ?? 0.5))).toFixed(4));
        }
        for (const o of items) {
          const p = place(o, lt), [x, y] = map(p.x, p.y), w = o.nw * p.k * s, h = o.nh * p.k * s;
          let op = p.o;
          if (o === pillItem) { const [m0, m1] = pillItem.it.morph || [1, 1.4]; op *= E.inout3(prog(lt, m0 + 0.2 * (m1 - m0), 0.6 * (m1 - m0))); }   // the card fades in over the morphing pill
          Object.assign(o.box.style, { transform: `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`, width: w.toFixed(2) + "px", height: h.toFixed(2) + "px", opacity: op.toFixed(3) });
          if (o.font) o.box.style.fontSize = (o.it.brand ? (100 * w) / o.nw : w / 100).toFixed(3) + "px";
          if (o.spot) o.spot.style.opacity = (1 - E.inout3(prog(lt, o.it.spot.at, o.it.spot.dur ?? 0.8))).toFixed(3);
          if (o.swap) o.swap.style.opacity = E.inout3(prog(lt, o.it.swap.at, o.it.swap.dur ?? 0.2)).toFixed(3);
          if (o.glow) { const g = w * 1.9; Object.assign(o.glow.style, { width: g + "px", height: g + "px", transform: `translate(${(x + w / 2 - g / 2).toFixed(1)}px,${(y + h / 2 - g / 2).toFixed(1)}px)`, opacity: (op * E.out3(prog(lt, o.it.glowAt ?? 0.3, 0.8))).toFixed(3) }); }
        }
        if (cur) {
          const o = byId(sc.cursor.on), p = place(o, lt), v = keyAt(curKeys, lt, ["x", "y"]), f = o.px([v.x, v.y, 0, 0]);
          const [x, y] = map(p.x + f[0] * p.k, p.y + f[1] * p.k);
          const press = curKeys.filter((k) => k.click).reduce((a, k) => Math.max(a, 1 - Math.abs(lt - k.at) / 0.12), 0);
          cur.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${(1 - 0.14 * clamp(press)).toFixed(3)})`;
          cur.style.opacity = (clamp(prog(lt, curKeys.length ? curKeys[0].at - 0.15 : 0, 0.2)) * (keyAt(curKeys, lt, ["o"]).o ?? 1)).toFixed(3);
        }
        if (tb) tb.update(lt, times, Math.max(exitK, sc.textOut != null ? E.out3(prog(lt, sc.textOut, 0.3)) : 0));   // textOut: fade the caption before the shot covers it
        if (clone) {
          const [f0, f1] = pillItem.it.fly || [0.5, 1], [m0, m1] = pillItem.it.morph || [1, 1.4];
          const away = lt >= f0;
          gr.bg.style.visibility = away ? "hidden" : ""; gr.toks.forEach((t) => (t.e.style.visibility = away ? "hidden" : ""));
          const kf = E.inout3(prog(lt, f0, f1 - f0)), km = E.inout3(prog(lt, m0, m1 - m0));
          const p = place(pillItem, lt), f = pillItem.focus, tx = c.cx + s * (p.x + (f[0] + f[2] / 2) * p.k - c.px), ty = c.cy + s * (p.y + (f[1] + f[3] / 2) * p.k - c.py);
          const tw = f[2] * p.k * s, th = f[3] * p.k * s;
          const w = lerp(pill0.w, tw, km), h = lerp(pill0.h, th, km);
          const cx = lerp(pill0.x + pill0.w / 2, tx, kf), cy = lerp(pill0.y + pill0.h / 2, ty, kf);
          Object.assign(clone.style, { width: w + "px", height: h + "px", transform: `translate(${(cx - w / 2).toFixed(2)}px,${(cy - h / 2).toFixed(2)}px)`,
            opacity: away ? (1 - E.inout3(prog(lt, m0 + 0.3 * (m1 - m0), 0.6 * (m1 - m0)))).toFixed(3) : 0, borderRadius: lerp(pill0.h * 0.16, th * 0.2, km) + "px", color: `rgba(255,255,255,${clamp(1 - km * 2.5).toFixed(3)})` });
        }
      },
      cues: () => [...(tb ? tb.cues(times) : []), ...curKeys.filter((k) => k.click).map((k) => ({ t: k.at, name: "click", gain: 0.7 }))],
    };
  };

  B.watch = (ctx) => {
    const sc = ctx.sc, d = ctx.dur, vi = voIndex(sc, ctx), vids = [];
    const wall = wallpaper(ctx.root, sc.wall || "dunes", ctx);
    const dk = dockBar(ctx.root, W * 0.46);
    const { view, world } = dirCam(ctx, 1700);
    const BW = W * 0.78, bh = BW * 0.028, PWd = BW * 0.66, PHt = PWd * 9 / 16, pad = BW * 0.025, fs = BW * 0.016;
    const page = el("div", "l3 wpage", world);
    const BH = bh + pad + PHt + fs * 10;
    Object.assign(page.style, { width: BW + "px", height: BH + "px", borderRadius: BW * 0.01 + "px" });
    const bar = el("div", "abs wpage-bar", page); Object.assign(bar.style, { width: BW + "px", height: bh + "px" });
    ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => { const dt = el("div", "abs", bar); Object.assign(dt.style, { width: bh * 0.3 + "px", height: bh * 0.3 + "px", borderRadius: "50%", background: c, transform: `translate(${bh * (0.45 + i * 0.45)}px, ${bh * 0.35}px)` }); });
    const url = el("div", "abs wpage-url", bar, esc(sc.url || "")); Object.assign(url.style, { width: BW * 0.4 + "px", height: bh * 0.62 + "px", lineHeight: bh * 0.62 + "px", fontSize: bh * 0.36 + "px", borderRadius: bh + "px", transform: `translate(${BW * 0.3}px, ${bh * 0.19}px)` });
    const pl = el("div", "abs", page); Object.assign(pl.style, { width: PWd + "px", height: PHt + "px", borderRadius: fs * 0.7 + "px", overflow: "hidden", background: "#000", transform: `translate(${pad}px, ${bh + pad}px)` });
    if (sc.src) { const md = ctx.media(sc.src), m = md.make(pl); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" }); if (md.video) vids.push({ v: md.video, clipIn: sc.in || 0, speed: sc.speed || 1 }); }
    const prg = el("div", "abs", pl); Object.assign(prg.style, { height: 4 * S + "px", top: PHt - 4 * S + "px", background: "#e5383b" });
    const sideX = pad * 2 + PWd, sideW = BW - sideX - pad;
    (sc.items || [0, 1, 2, 3, 4]).forEach((it, i) => {
      const th = el("div", "abs", page); const tw = sideW * 0.45, thh = tw * 9 / 16;
      Object.assign(th.style, { width: tw + "px", height: thh + "px", borderRadius: fs * 0.4 + "px", overflow: "hidden", background: `hsl(${(i * 47) % 360} 25% 82%)`, transform: `translate(${sideX}px, ${bh + pad + i * (thh + fs * 0.8)}px)` });
      if (typeof it === "string") { const m = ctx.media(it).make(th); Object.assign(m.style, { width: "100%", height: "100%", objectFit: "cover" }); }
      [0.9, 0.6].forEach((wf, j) => { const ln = el("div", "abs", page); Object.assign(ln.style, { width: (sideW - tw - fs) * wf + "px", height: fs * 0.5 + "px", borderRadius: fs + "px", background: "#d8d8dc", transform: `translate(${sideX + tw + fs * 0.6}px, ${bh + pad + i * (thh + fs * 0.8) + fs * (0.3 + j * 0.9)}px)` }); });
    });
    const y1 = bh + pad + PHt + fs * 0.9;
    const title = el("div", "abs", page, esc(sc.title || "")); Object.assign(title.style, { fontSize: fs * 1.25 + "px", fontWeight: 700, color: "#0f0f10", transform: `translate(${pad}px, ${y1}px)`, whiteSpace: "pre" });
    const ch = el("div", "abs", page); ch.style.transform = `translate(${pad}px, ${y1 + fs * 2.2}px)`;
    const av = el("div", "abs orb", ch); Object.assign(av.style, { width: fs * 2.2 + "px", height: fs * 2.2 + "px", borderRadius: "50%" });
    const nm = el("div", "abs", ch); nm.innerHTML = `<div style="font-weight:700;color:#0f0f10;font-size:${fs}px">${esc(sc.channel || brand.name)}</div><div style="color:#606066;font-size:${fs * 0.8}px;margin-top:${fs * 0.2}px">${esc(sc.subs || "")}</div>`; nm.style.transform = `translate(${fs * 2.8}px, ${fs * 0.1}px)`; nm.style.whiteSpace = "pre";
    const sub = el("div", "abs", ch, "Subscribe"); Object.assign(sub.style, { background: "#0f0f10", color: "#fff", fontWeight: 600, fontSize: fs * 0.85 + "px", padding: `${fs * 0.5}px ${fs * 1.1}px`, borderRadius: fs * 2 + "px", transform: `translate(${fs * 11}px, ${fs * 0.15}px)` });
    const lineY = y1 + fs * 5.4;
    const field = el("div", "abs", page); Object.assign(field.style, { fontSize: fs * 1.6 + "px", fontWeight: 600, color: "#0f0f10", whiteSpace: "pre", transform: `translate(${pad}px, ${lineY}px)` });
    const caret = caretEl(page, fs * 1.8); caret.style.background = "#0f0f10";
    const ln = vi.part(sc.line || "", d * 0.4, 12);
    let doc = null;
    if (sc.doc) { doc = el("div", "abs wdoc", page); doc.innerHTML = `<div class="t">${esc(sc.doc.title || "SKILL.md")}</div><div class="n">${esc(sc.doc.sub || "")}</div><div class="r"></div><div class="r"></div><div class="r s"></div>`; Object.assign(doc.style, { width: fs * 4.4 + "px", height: fs * 5.6 + "px", fontSize: fs * 0.55 + "px" }); }
    page.style.transform = `translate3d(${-BW / 2}px, ${-BH / 2 - H * 0.03}px, 0)`;
    const pageWin = { w: BW, h: BH };
    const pushAt = Math.max(0.6, pStart(ln) - 0.7);
    const end = pushTo(pageWin, 0, -H * 0.03, [0, (lineY - fs * 2) / BH, 0.5, fs * 6 / BH], 0.62);
    const keys = Array.isArray(sc.cam) ? sc.cam : [{ at: 0, rx: 6, ry: -8, s: 0.94, blur: 6 }, { at: Math.min(0.5, d * 0.2), blur: 0, ease: "out3" }, { at: pushAt, rx: 3, ry: -4, s: 0.98 }, { at: Math.min(d, pushAt + 0.9), ...end, rx: 4, ry: -6, ease: "inout3" }, { at: d + 0.01, ...end, rx: 4, ry: -6 }];
    const docAt = pEnd(ln) + 0.15;
    return {
      update(lt, dur, exitK) {
        const k = keyAt(keys, lt, CAM); world.style.transform = camTf(k);
        dk.d.style.transform = `translate(${(W - dk.w) / 2}px, ${H - dk.h - H * 0.015}px)`; dk.d.style.opacity = clamp(1.8 - k.s * 1.1).toFixed(3);
        wall.style.transform = `scale(${(1.04 + (k.s - 1) * 0.1).toFixed(4)})`;
        prg.style.width = (PWd * clamp(0.75 + lt / 60)).toFixed(1) + "px";
        const txt = typedAt(ln, lt); field.textContent = txt;
        caret.style.opacity = lt < docAt && (txt || Math.floor(lt * 2.2) % 2 === 0) ? 1 : 0;
        caret.style.transform = `translate(${pad + field.offsetWidth + 3 * S}px, ${lineY + fs * 0.1}px)`;
        if (doc) { const kk = E.back(prog(lt, docAt, 0.4)); doc.style.opacity = clamp(kk * 2).toFixed(3); doc.style.transform = `translate(${pad + field.offsetWidth + fs * 1.5}px, ${lineY - fs * 1.8}px) rotate(${lerp(-14, 6, clamp(kk))}deg) scale(${lerp(0.4, 1, kk).toFixed(3)})`; }
        setFx(view, 1 - exitK, (k.blur || 0) * S);
      },
      cues() { return [...typeCues(ln), ...(doc ? [{ t: docAt, name: "pop", gain: 0.5 }] : [])]; },
      videos: vids,
    };
  };
  async function preload(src) {
    if (!src || mediaCache[src]) return;
    if (isVideo(src)) {
      const v = document.createElement("video");
      v.muted = true; v.preload = "auto"; v.playsInline = true; v.src = url(src);
      await new Promise((ok, bad) => { v.onloadeddata = ok; v.onerror = () => bad(new Error("cannot load " + src)); });
      mediaCache[src] = { w: v.videoWidth, h: v.videoHeight, src, video: true };
    } else {
      const im = new Image(); im.src = url(src);
      await im.decode().catch(() => { throw new Error("cannot load " + src); });
      mediaCache[src] = { w: im.naturalWidth, h: im.naturalHeight, src };
    }
  }
  function media(src) {
    const m = mediaCache[src];
    if (!m) throw new Error("missing media " + src);
    const out = { w: m.w, h: m.h, video: null };
    out.make = (parent) => {
      if (m.video) { const v = el("video", "", parent); v.muted = true; v.preload = "auto"; v.src = url(src); out.video = v; videos.push(v); return v; }
      const im = el("img", "", parent); im.src = url(src); im.draggable = false; return im;
    };
    return out;
  }

  // ---------- timeline ----------
  function estimate(plan) {
    let t = 0.25; const out = [];
    for (const sc of plan.scenes) {
      const words = spoken(sc.vo || "");
      const start = t, vs = t + (sc.pre ?? 0.1);
      const ws = words.map((w, i) => ({ w, s: vs + i / WPS, e: vs + (i + 0.85) / WPS }));
      const ve = words.length ? vs + words.length / WPS : vs;
      t = Math.max(start + (sc.dur || 0), ve + (sc.post ?? (words.length ? 0.3 : 0)));
      if (!words.length && !sc.dur) t = start + 1.2;
      out.push({ start, end: t, vo_start: vs, vo_end: ve, words: ws });
    }
    const last = plan.scenes[plan.scenes.length - 1];
    out[out.length - 1].end += last ? (last.hold ?? 1.0) : 0;
    return { duration: out[out.length - 1].end, scenes: out, estimated: true };
  }

  // ---------- load / seek ----------
  window.__load = async (data) => {
    P = data.plan; BASE = data.base.endsWith("/") ? data.base : data.base + "/";
    [W, H] = FORMATS[P.format || "16:9"];
    S = Math.min(W, H) / 1080;
    theme = Object.assign({ accent: "#0DDD4B", dark: P.look === "director" ? "#0a0a0c" : "#000000", light: "#FDFDFD", ink: "#0B0B0C", paper: "#ECEDF1", dotColor: "#E4E4E7" }, P.theme || {});
    brand = Object.assign({ name: "Product" }, P.brand || {});
    blurK = P.look === "clean" ? 0 : 1;
    const mo = theme.motion || {};   // a measured style's motion (style-study): reveal length, easing, blur, lift, exits
    if (mo.reveal) REVEAL = mo.reveal;
    if (Array.isArray(mo.ease)) revealEase = bezier(...mo.ease);
    if (mo.blur === false) blurK = 0;
    if (mo.rise === false) RISE = 0;
    if (mo.out) OUT.fade = mo.reveal || OUT.fade;
    stage = document.getElementById("stage");
    stage.style.width = W + "px"; stage.style.height = H + "px";
    const root = document.documentElement.style;
    root.setProperty("--s", S); root.setProperty("--accent", theme.accent);
    root.setProperty("--accent-hi", shade(theme.accent, 0.6)); root.setProperty("--accent-lo", shade(theme.accent, -0.45));
    root.setProperty("--ink", theme.ink);
    if (theme.pill === "soft") { root.setProperty("--pill-bg", theme.pillBg || hexA(theme.accent, 0.13)); root.setProperty("--pill-fg", theme.accent); }
    if (theme.pillRadius) root.setProperty("--pill-radius", theme.pillRadius);
    if (theme.font) root.setProperty("--font", `"${theme.font}"`);
    if (theme.radius != null) root.setProperty("--radius", theme.radius);
    if (theme.rule) root.setProperty("--rule", theme.rule);
    stage.classList.toggle("flat", theme.shadow === false);
    for (const [w, file] of Object.entries(theme.fontFiles || {})) {   // the brand's own font files (brand.py)
      try { const ff = new FontFace(theme.font, `url("${url(file)}")`, { weight: String(w) }); document.fonts.add(ff); await ff.load(); }
      catch (e) { console.warn("font failed", file, e && e.message); }
    }
    for (const sc of P.scenes) for (const it of sc.items || []) if (it.font && it.fontFile) {   // a font shown as a specimen (layers)
      try { const ff = new FontFace(it.font, `url("${url(it.fontFile)}")`, { weight: "100 900" }); document.fonts.add(ff); await ff.load(); }
      catch (e) { console.warn("font failed", it.fontFile, e && e.message); }
    }
    await Promise.all(["400", "500", "600", "700"].map((w) => document.fonts.load(`${w} 100px "${theme.font || "Inter Tight"}"`)));
    await document.fonts.load(`italic 400 100px "Instrument Serif"`);
    await document.fonts.load(`400 100px "JetBrains Mono"`);
    await document.fonts.load(`400 100px "Anton"`).catch(() => {});
    await document.fonts.ready;
    const srcs = new Set();
    for (const sc of P.scenes) { if (sc.src) srcs.add(sc.src); if (sc.type === "store") { srcs.add(sc.icon || (P.brand || {}).mark); srcs.add(sc.badge || "assets/badge.svg"); } if (sc.pane && sc.pane.src) srcs.add(sc.pane.src); if (sc.screen && sc.screen.src) srcs.add(sc.screen.src); if (sc.result && sc.result.src) srcs.add(sc.result.src);
      for (const o of [...(sc.props || []), ...(sc.windows || [])]) if (o.src) srcs.add(o.src);
      for (const x of [...(sc.collage || []), ...(sc.type === "watch" ? (sc.items || []).filter((x) => typeof x === "string") : [])]) srcs.add(x);
      if (sc.attach && sc.attach.src) srcs.add(sc.attach.src); if (sc.logo) srcs.add(sc.logo);
      if (sc.wall && /\.(png|jpe?g|webp|mp4|mov|webm)$/i.test(sc.wall)) srcs.add(sc.wall); for (const it of sc.items || []) { if (it.src) srcs.add(it.src); if (it.swap && it.swap.src) srcs.add(it.swap.src); } }
    await Promise.all([...srcs].map(preload));
    const TL = data.timeline && data.timeline.scenes && data.timeline.scenes.length === P.scenes.length ? data.timeline : estimate(P);
    if (data.timeline && TL !== data.timeline) console.warn("timeline does not match the plan's scenes; using an estimate");
    scenes = P.scenes.map((sc, i) => {
      const tl = TL.scenes[i];
      const node = el("div", "scene", stage);
      node.style.display = "block"; node.style.visibility = "hidden";
      const bg = el("div", "bg", node);
      const glow = paintBg(bg, sc.bg || (sc.type === "hero" || sc.type === "logo" ? (sc.type === "hero" ? "glow" : "dark") : "dark"));
      const layer = el("div", "layer", node);
      const dur = tl.end - tl.start;
      const localWords = (tl.words || []).map((w) => ({ w: w.w, s: w.s - tl.start, e: w.e - tl.start }));
      const ctx = { sc, root: layer, glow, dur, media, words: localWords,
        times: (tokens, skip = 0) => {
          const ws = localWords.slice(skip);
          if (!ws.length) {   // nothing spoken: reveal over the opening of the scene
            const n = tokens.length, t1 = Math.min(dur * 0.55, 0.12 + n * 0.22);
            return tokens.map((_, k) => ({ s: lerp(0.12, t1, n > 1 ? k / (n - 1) : 0), e: lerp(0.12, t1, n > 1 ? k / (n - 1) : 0) + 0.2 }));
          }
          return mapTimes(tokens, ws, (tl.vo_start ?? tl.start) - tl.start, (tl.vo_end ?? tl.end) - tl.start);
        } };
      if (!B[sc.type]) throw new Error(`scene ${i}: unknown type "${sc.type}"`);
      const inst0 = B[sc.type](ctx), ov = dirOverlays(ctx);
      const inst = { ...inst0, update(lt, d2, e) { inst0.update(lt, d2, e); ov.update(lt, d2, e); }, cues(d2) { return [...(inst0.cues ? inst0.cues(d2) : []), ...ov.cues()]; } };
      return { i, sc, node, layer, glow, start: tl.start, end: tl.end, dur, inst, whip: hblur(node) };
    });
    await Promise.all(videos.map((v) => (v.readyState >= 2 ? 0 : new Promise((ok) => { v.onloadeddata = ok; v.onerror = ok; }))));
    // first paint of every scene (measures widths), then hide
    for (const s of scenes) { s.inst.update(0, s.dur, 0); s.node.style.display = "none"; s.node.style.visibility = "visible"; }
    {   // what shows through before the first scene and after the last one fades: their own background colours
      const col = (sc) => (isLight((sc || {}).bg) ? theme.light : theme.dark);
      stageBg = [col(P.scenes[0]), col(P.scenes[P.scenes.length - 1])];
      stage.style.background = stageBg[1];
    }
    if (theme.grain > 0) {   // film/print grain: a seeded noise tile, moved to a new spot every frame
      const c = document.createElement("canvas"); c.width = c.height = 256;
      const g = c.getContext("2d"), img = g.createImageData(256, 256);
      let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < img.data.length; i += 4) { const v = 128 + (r() + r() + r() - 1.5) * 170; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
      g.putImageData(img, 0, 0);
      grainEl = el("div", "grain", stage);
      Object.assign(grainEl.style, { backgroundImage: `url(${c.toDataURL()})`, backgroundSize: `${256 * Math.max(1, S)}px`, opacity: Math.min(1, theme.grain).toFixed(3) });
    }
    window.__duration = TL.duration;
    window.__timeline = TL;
    return { W, H, duration: TL.duration, estimated: !!TL.estimated, scenes: scenes.map((s) => ({ type: s.sc.type, start: s.start, end: s.end })) };
  };

  const OUT = { blur: 0.24, zoom: 0.3, slide: 0.3, fade: 0.3, cut: 0, whip: 0, dive: 0 };
  const DIVE = 0.34, FROM = 0.85;
  const WHIP = 0.2;   // a whip pan: the outgoing shot smears off left over its last 0.2 s, the next smears in over its first
  const outOf = (s) => s.sc.out || (s.sc.portal ? "dive" : P.look === "director" ? "whip" : P.look === "clean" || ["ui", "cards", "terminal", "claude", "clip", "iphone", "match"].includes(s.sc.type) ? "cut" : (theme.motion && theme.motion.out) || "blur");
  let grainEl = null;
  window.__seek = async (t) => {
    const pend = [];
    if (stageBg && scenes.length) stage.style.background = t < scenes[0].start ? stageBg[0] : stageBg[1];
    if (grainEl) { const f = Math.floor(t * (P.fps || 30)); grainEl.style.backgroundPosition = `${(f * 97) % 256}px ${(f * 61) % 256}px`; }
    for (const s of scenes) {
      const on = t >= s.start && (t < s.end || (s === scenes[scenes.length - 1] && t <= s.end + 1));
      s.node.style.display = on ? "block" : "none";
      if (!on) continue;
      const lt = t - s.start;
      const out = outOf(s);
      const od = OUT[out] ?? 0.24;
      const last = s === scenes[scenes.length - 1];
      const exitK = od && (!last || s.sc.out) ? E.in3(prog(lt, s.dur - od, od)) : last ? E.in3(prog(lt, s.dur - 0.6, 0.6)) : 0;
      s.layer.style.transform = out === "zoom" ? `scale(${lerp(1, 1.18, exitK).toFixed(4)})` : out === "slide" ? `translateX(${(-exitK * W * 0.08).toFixed(1)}px)` : "";
      const prevOut = s.i > 0 ? outOf(scenes[s.i - 1]) : null;
      if (out === "whip" || out === "dive" || prevOut === "whip" || prevOut === "dive" || s.sc.from) {
        // whip: smear off in `dir` (left default; right, up, down) and the next scene smears in from the other side.
        // dive: the camera flies into `portal` [x, y, w, h] (fractions of the frame) until it fills the frame; the next
        // scene lands out of a zoom. from [x, y, w, h]: the scene opens on that rect of itself and pulls back.
        let wx = 0, wy = 0, wbx = 0, wby = 0, sc2 = 1, ox = 50, oy = 50, tx = 0, ty = 0, zb = 0;
        const dirOf = (q) => q.sc.dir || "left", vec = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
        if (out === "whip" && !last) { const k = E.in3(prog(lt, s.dur - WHIP, WHIP)), [vx, vy] = vec[dirOf(s)] || vec.left; wx += vx * k * W * 0.5; wy += vy * k * H * 0.5; wbx += Math.abs(vx) * k * 90 * S; wby += Math.abs(vy) * k * 90 * S; }
        if (prevOut === "whip") { const k = 1 - E.out3(prog(lt, 0, WHIP)), [vx, vy] = vec[dirOf(scenes[s.i - 1])] || vec.left; wx -= vx * k * W * 0.5; wy -= vy * k * H * 0.5; wbx += Math.abs(vx) * k * 90 * S; wby += Math.abs(vy) * k * 90 * S; }
        if (out === "dive" && !last) {
          const r = s.sc.portal || [0.35, 0.3, 0.3, 0.3], k = E.in3(prog(lt, s.dur - DIVE, DIVE)), S1 = 1 / Math.max(0.05, r[2]);
          ox = (r[0] + r[2] / 2) * 100; oy = (r[1] + r[3] / 2) * 100; sc2 *= Math.pow(S1, k); tx = (0.5 - ox / 100) * W * k; ty = (0.5 - oy / 100) * H * k; zb = k * k * 26 * S;
        }
        if (prevOut === "dive") { const k = 1 - E.out3(prog(lt, 0, 0.4)); sc2 *= 1 + k * 0.35; zb += k * 22 * S; }
        if (s.sc.from) {
          const r = s.sc.from, k = 1 - E.inout3(prog(lt, s.sc.fromAt || 0, s.sc.fromDur || FROM)), S1 = 1 / Math.max(0.05, r[2]);
          if (k > 0) { ox = (r[0] + r[2] / 2) * 100; oy = (r[1] + r[3] / 2) * 100; sc2 *= Math.pow(S1, k); tx = (0.5 - ox / 100) * W * k; ty = (0.5 - oy / 100) * H * k; }
        }
        s.layer.style.transformOrigin = `${ox.toFixed(2)}% ${oy.toFixed(2)}%`;
        s.layer.style.transform = (wx || wy || tx || ty || sc2 !== 1) ? `translate(${(wx + tx).toFixed(1)}px, ${(wy + ty).toFixed(1)}px) scale(${sc2.toFixed(4)})` : "";
        if (zb > 0.3 && wbx < 0.3 && wby < 0.3) s.layer.style.filter = `blur(${(zb * blurK).toFixed(1)}px)`; else s.whip(s.layer, wbx, wby);
      }
      s.node.style.opacity = last && !s.sc.out ? (1 - exitK).toFixed(3) : 1;
      s.inst.update(lt, s.dur, out === "fade" || out === "cut" ? 0 : (last && !s.sc.out ? 0 : exitK));
      if (out === "fade") s.layer.style.opacity = (1 - exitK).toFixed(3);
      for (const v of s.inst.videos || []) {
        const target = Math.max(0, Math.min(v.v.duration - 0.05, v.clipIn + (lt - (v.offset || 0)) * v.speed));
        if (Math.abs(v.v.currentTime - target) > 0.001) pend.push(new Promise((ok) => { v.v.onseeked = ok; v.v.currentTime = target; setTimeout(ok, 15000); }));
      }
    }
    await Promise.all(pend);
  };

  window.__cues = () => {
    const out = [];
    scenes.forEach((s, i) => {
      for (const c of (s.inst.cues ? s.inst.cues(s.dur) : [])) out.push({ t: +(s.start + c.t).toFixed(3), name: c.name, gain: c.gain ?? 0.5 });
      const o = s.sc.out;
      if (outOf(s) === "dive" && i < scenes.length - 1) out.push({ t: +(s.end - DIVE).toFixed(3), name: "riser", gain: 0.25 });
      for (const c of s.sc.sfx || []) out.push({ t: +(s.start + (c.at || 0)).toFixed(3), name: c.name, gain: c.gain ?? 0.6 });
    });
    return out.filter((c) => c.t >= 0).sort((a, b) => a.t - b.t);
  };
})();
