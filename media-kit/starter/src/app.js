// Draws the media kit. Copy comes from #profile, every number from #metrics, then from /api/mediakit
// if that has newer ones. If the API is down or sends something odd, the built-in numbers stay.
(() => {
  const read = (id) => JSON.parse(document.getElementById(id).textContent);
  const P = read("profile");
  let M = read("metrics");
  const root = document.getElementById("kit");
  const showGaps = new URLSearchParams(location.search).has("missing"); // ?missing=1 marks what has no number yet
  const has = (group) => Object.values(M[group]).some((v) => known(v));
  const state = { tab: null, brand: "All", all: false };

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...kids.flat().filter((k) => k != null && k !== false));
    return el;
  }
  const icon = (name) => {
    const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), u = document.createElementNS(NS, "use");
    s.setAttribute("class", "i");
    s.setAttribute("aria-hidden", "true");
    u.setAttribute("href", `#i-${name}`);
    s.append(u);
    return s;
  };
  const num = (n) => n.toLocaleString("en-US");
  const trim = (n) => String(Math.round(n * 10) / 10);
  const short = (n) => (n >= 999_950 ? `${trim(n / 1e6)}M` : n >= 10_000 ? `${trim(n / 1000)}K` : num(n));
  const pct = (n) => `${trim(n)}%`;
  const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const known = (v) => v !== null && v !== undefined;
  const link = (href, ...kids) => h("a", { href, target: "_blank", rel: "noopener" }, ...kids);

  // Everything below shows only what is filled in, so an account you don't have never appears.
  const NETS = [["instagram", "followers"], ["linkedin", "followers"], ["newsletter", "subscribers"], ["youtube", "subscribers"], ["tiktok", "followers"], ["x", "followers"]];
  function totals() {
    const nets = NETS.map(([k, f]) => [k, M[k][f]]).filter(([k, n]) => known(n) && P.accounts[k]?.url);
    const total = nets.reduce((sum, [k, n]) => (k === "newsletter" ? sum : sum + n), 0); // subscribers aren't followers
    if (!nets.length) return showGaps ? [h("p", { class: "m lab" }, "Total followers: missing")] : [];
    return [total > 0 && h("p", { class: "m lab" }, "Total followers"), total > 0 && h("p", { class: "total" }, num(total)),
      h("div", { class: "nets" }, nets.map(([k, n]) => h("a", { href: P.accounts[k].url, target: "_blank", rel: "noopener", title: k === "newsletter" ? "Newsletter subscribers" : null, "aria-label": `${k}: ${num(n)}` }, icon(k), short(n), k === "newsletter" && h("small", {}, "subs"))))].filter(Boolean);
  }

  const brands = () => P.brands.length > 0 && h("section", { class: "block" }, h("h2", {}, "Brands"),
    h("ul", { class: "brands m" }, P.brands.map((b) => h("li", {}, b.logo && h("img", { src: b.logo, alt: "", width: 60, height: 60, loading: "lazy" }), b.name))));

  // Change against the previous period. Up is green, down is grey, unknown shows nothing (or a marked gap with ?missing=1).
  function arrow(change, { points, since = "30 days" } = {}) {
    if (!known(change)) return showGaps && h("em", { class: "none" }, "Change: missing");
    if (Math.abs(change) < 0.05) return h("em", { class: "flat" }, "No change");
    const up = change > 0, size = points ? `${trim(Math.abs(change))} pts` : pct(Math.abs(change));
    return h("em", { class: up ? "up" : "down", title: `Compared with the previous ${since}`, "aria-label": `${up ? "Up" : "Down"} ${size}` }, icon("up"), size);
  }

  function card(label, value, { change, sub, format = short, points, since, asOf } = {}) {
    if (!known(value)) return showGaps ? h("div", { class: "card gap" }, h("p", { class: "m lab" }, label), h("strong", {}, "Missing")) : null;
    return h("div", { class: "card" }, h("p", { class: "m lab" }, label), h("div", { class: "val" }, h("strong", {}, format(value)), arrow(change, { points, since })), sub && h("small", {}, sub), asOf && h("small", { class: "of" }, `as of ${day(asOf)}`));
  }
  /** A card for one stored number, with its arrow. */
  const stat = (label, path, opts) => {
    const [group, key] = path.split(".");
    return card(label, M[group][key], { change: M.changes?.[path], asOf: M.asOf?.[path], ...opts });
  };
  const cards = (...list) => {
    const shown = list.filter(Boolean);
    return h("div", { class: shown.length === 4 ? "cards four" : "cards" }, shown);
  };

  const PLATFORMS = {
    instagram: {
      name: "Instagram", window: "Data from last 30 days",
      body() {
        return [
          h("h3", {}, "Summary"),
          cards(
            stat("Followers", "instagram.followers", { format: num }),
            card("Engagement rate", M.engagementRatePct, { format: pct, sub: "engaged ÷ reached", change: M.changes.engagementRatePct }),
            stat("Views", "instagram.views30d"),
            stat("Accounts reached", "instagram.reached30d"),
            stat("Accounts engaged", "instagram.engaged30d"),
            stat("Views from non-followers", "instagram.nonFollowerViewsPct", { format: pct, points: true }),
            stat("Interactions", "instagram.interactions30d"),
            stat("Profile visits", "instagram.profileVisits30d"),
            stat("Total posts", "instagram.posts")),
          ...(["avgReelViews", "avgReelLikes", "avgReelComments", "topReelViews"].some((k) => known(M.instagram[k])) || showGaps ? [h("h3", {}, "All reels"), cards(
            stat("Avg views", "instagram.avgReelViews", { sub: "per reel" }),
            stat("Avg likes", "instagram.avgReelLikes", { sub: "per reel" }),
            stat("Avg comments", "instagram.avgReelComments", { sub: "per reel" }),
            stat("Top reel", "instagram.topReelViews", { sub: "views, last 30 days" }))] : []),
          ...audience(),
        ];
      },
    },
    newsletter: {
      name: "Newsletter", window: "Data from last 4 weeks",
      body: () => [h("h3", {}, "Summary"), cards(
        stat("Subscribers", "newsletter.subscribers", { format: num, since: "4 weeks" }),
        stat("Open rate", "newsletter.openRatePct", { format: pct, points: true, since: "4 weeks" }),
        stat("New subscribers", "newsletter.newSubscribers28d", { format: num, since: "4 weeks" }))],
    },
    tiktok: {
      name: "TikTok",
      body: () => [h("h3", {}, "Summary"), cards(stat("Followers", "tiktok.followers"), stat("Likes", "tiktok.likes"))],
    },
    youtube: {
      name: "YouTube",
      body: () => [h("h3", {}, "Summary"), cards(stat("Subscribers", "youtube.subscribers"), stat("Videos", "youtube.videos"))],
    },
  };

  // Hover, tap or tab to a slice or its label and the other parts fade.
  function pie(parts) {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "-54 -54 108 108");
    svg.setAttribute("aria-hidden", "true");
    const pt = (p) => `${50 * Math.sin(p * 0.02 * Math.PI)} ${-50 * Math.cos(p * 0.02 * Math.PI)}`;
    let at = 0;
    const slices = parts.map(([, v, c]) => {
      const el = document.createElementNS(NS, "path"), size = Math.min(v, 99.99);
      el.setAttribute("d", `M0 0L${pt(at)}A50 50 0 ${size > 50 ? 1 : 0} 1 ${pt(at + size)}Z`);
      el.setAttribute("fill", c);
      at += v;
      svg.append(el);
      return el;
    });
    const rows = parts.map(([n, v, c]) => h("li", { style: `--c:${c}`, tabindex: 0 }, n, h("b", {}, pct(v))));
    const wrap = h("div", { class: "pie" }, svg, h("ul", {}, rows));
    const light = (n) => {
      wrap.classList.toggle("lit", n !== null);
      [slices, rows].forEach((set) => set.forEach((el, k) => el.classList.toggle("on", k === n)));
    };
    [slices, rows].forEach((set) => set.forEach((el, n) => {
      for (const e of ["pointerenter", "focus", "click"]) el.addEventListener(e, () => light(n));
      el.addEventListener("blur", () => light(null));
      el.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && light(null));
    }));
    return wrap;
  }

  function audience() {
    const a = M.audience, boxes = [];
    const box = (title, ...kids) => h("div", { class: "card" }, h("h4", { class: "m" }, title), ...kids);
    const gap = (title) => showGaps && h("div", { class: "card gap" }, h("p", { class: "m lab" }, title), h("strong", {}, "Missing"));
    const bars = (rows) => {
      const max = rows.length === 1 ? 100 : Math.max(...rows.map((r) => r[1]), 1); // one bar alone is shown out of 100%
      return h("ul", { class: "bars" }, rows.map(([name, v]) => h("li", {}, name, h("u", { style: `--w:${(v / max) * 100}%` }), h("b", {}, pct(v)))));
    };
    if (known(a.menPct) || known(a.womenPct)) {
      const parts = [["Men", a.menPct, "var(--accent)"], ["Women", a.womenPct, "var(--accent2)"]].filter((p) => known(p[1]));
      const rest = 100 - parts.reduce((s, p) => s + p[1], 0);
      // With only one side known, the remainder is everyone else, and is labelled that way.
      if (rest > 0.5) parts.push([parts.length === 2 ? "Not specified" : known(a.menPct) ? "Women and not specified" : "Men and not specified", rest, "var(--rule)"]);
      boxes.push(box("Gender", pie(parts)));
    } else boxes.push(gap("Gender"));
    const ages = Object.entries(a.ages).filter(([, v]) => known(v));
    const top = ages.length === 1 ? "Largest age group" : "Age";
    boxes.push(ages.length ? box(top, bars(ages)) : gap("Age"));
    if (showGaps && ages.length && ages.length < 7) boxes.push(gap("Other age groups"));
    const regions = window.Intl?.DisplayNames ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
    const flag = (c) => String.fromCodePoint(...[...c].map((x) => 127397 + x.charCodeAt(0)));
    const countries = a.countries.map((c) => [`${flag(c.code)}\u2002${regions?.of(c.code) || c.code}`, c.pct]);
    boxes.push(countries.length ? box("Top countries", bars(countries)) : gap("Top countries"));
    boxes.push(a.cities.length ? box("Top cities", bars(a.cities.map((c) => [c.name, c.pct]))) : gap("Top cities"));
    const shown = boxes.filter(Boolean);
    return shown.length ? [h("h3", {}, "Audience Demographics", M.updated.audience && h("small", {}, `as of ${day(M.updated.audience)}`)), h("div", { class: "demo" }, shown)] : [];
  }

  function platforms() {
    const keys = Object.keys(PLATFORMS).filter((k) => P.accounts[k]?.url && (has(k) || showGaps));
    if (!keys.length) return null;
    if (!keys.includes(state.tab)) state.tab = keys[0];
    const p = PLATFORMS[state.tab], on = M.updated[state.tab];
    const pick = (k) => { state.tab = k; draw(); root.querySelector(`#tab-${k}`).focus(); };
    return h("section", { class: "block" }, h("h2", {}, "Stats"),
      h("div", {}, h("div", { class: "tabs m", role: "tablist", "aria-label": "Platforms" }, keys.map((k, n) => h("button", {
        id: `tab-${k}`, role: "tab", type: "button", "aria-selected": String(k === state.tab), "aria-label": PLATFORMS[k].name, "aria-controls": "panel", tabindex: k === state.tab ? 0 : -1,
        onclick: () => pick(k),
        onkeydown: (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) pick(keys[(n + d + keys.length) % keys.length]); },
      }, icon(k), h("span", {}, k === "newsletter" || !P.accounts[k].handle ? PLATFORMS[k].name : `@${P.accounts[k].handle}`)))),
        h("p", { class: "m sync" }, `${M.sources[state.tab]}${on ? `, updated ${day(on)}` : ""}`, p.window && h("br"), p.window)),
      h("div", { id: "panel", class: "wide", role: "tabpanel", "aria-labelledby": `tab-${state.tab}` }, p.body()));
  }

  function posts() {
    if (!P.reels.length) return null;
    const list = P.reels.map((r) => ({ ...r, ...M.reels[r.code] })).sort((a, b) => (b.views || 0) - (a.views || 0));
    const shown = state.brand === "All" ? list : list.filter((r) => r.brand === state.brand);
    const cut = state.all ? shown : shown.slice(0, 10);
    const count = (name, n, what) => known(n) && n > 0 && h("span", { "aria-label": `${num(n)} ${what}` }, icon(name), short(n));
    const inside = (r) => [
      r.cover && h("img", { src: r.cover, alt: "", width: 420, height: 747, loading: "lazy" }), icon("play"), h("span", { class: "who m" }, r.brand),
      h("div", {}, count("play", r.views, "views"), count("heart", r.likes, "likes"), count("comment", r.comments, "comments"))];
    const url = (r) => `https://www.instagram.com/reel/${r.code}/`;
    return h("section", { class: "block", id: "sponsored" }, h("h2", {}, "Sponsored reels"),
      h("div", {}, M.updated.reels && h("p", { class: "m sync" }, `Updated ${day(M.updated.reels)}`), h("div", { class: "pills m" }, ["All", ...new Set(P.reels.map((r) => r.brand))].map((b) => h("button", {
        type: "button", "aria-pressed": String(b === state.brand), onclick: () => { state.brand = b; state.all = false; draw(); },
      }, b)))),
      h("div", { class: "clips wide" }, cut.map((r) => r.opensOnInstagram
        ? h("a", { class: "clip", href: url(r), target: "_blank", rel: "noopener", "aria-label": `Watch ${r.brand} reel on Instagram` }, inside(r))
        : h("button", { class: "clip", type: "button", "aria-label": `Play ${r.brand} reel`, onclick: () => play(r, url(r)) }, inside(r)))),
      shown.length > cut.length && h("button", { class: "btn alt more wide", type: "button", onclick: () => { state.all = true; draw(); } }, `Show all ${shown.length}`, h("i", {}, "→")));
  }

  function play(r, url) {
    const box = h("dialog", { "aria-label": `${r.brand} reel` },
      h("p", { class: "m" }, link(url, "Open on Instagram ↗"), h("button", { type: "button", class: "m", onclick: () => box.close() }, "Close")),
      h("iframe", { src: `${url}embed/`, title: `${r.brand} reel`, allow: "autoplay; encrypted-media; fullscreen; picture-in-picture" }));
    box.addEventListener("click", (e) => e.target === box && box.close());
    box.addEventListener("close", () => box.remove());
    document.body.append(box);
    box.showModal();
  }

  document.getElementById("share").addEventListener("click", async (e) => {
    const url = location.origin + location.pathname, btn = e.currentTarget, was = [...btn.childNodes];
    try {
      if (navigator.share) return await navigator.share({ title: document.title, url });
      await navigator.clipboard.writeText(url);
      btn.replaceChildren("Link copied");
      setTimeout(() => btn.replaceChildren(...was), 1500);
    } catch {}
  });

  function draw() {
    const hero = totals(), view = [brands(), platforms(), posts()].filter(Boolean);
    document.getElementById("totals").replaceChildren(...hero); // only swapped in once everything has drawn
    root.replaceChildren(...view);
  }

  draw();
  fetch("/api/mediakit").then((r) => (r.status === 200 ? r.json() : null)).then((next) => {
    if (!next || JSON.stringify(next) === JSON.stringify(M)) return;
    const before = M;
    try { M = next; draw(); } catch { M = before; draw(); }
  }).catch(() => {});
})();
