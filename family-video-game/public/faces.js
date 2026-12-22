// Turns a photo into game faces. Runs on this computer: no photo is ever uploaded anywhere.
let api = null;
export async function loadFinder() {
  if (api) return api;
  const m = await import('./vendor/face-api.js');
  try { await m.tf.setBackend('webgl'); } catch { /* falls back below */ } await m.tf.ready();
  await m.nets.ssdMobilenetv1.loadFromUri('./vendor/faces'); await m.nets.faceLandmark68Net.loadFromUri('./vendor/faces');
  api = m; return m;
}
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export async function readPhoto(src, max = 2400) {
  let img;
  if (src instanceof Blob) { const url = URL.createObjectURL(src); try { img = await load(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); } } else img = await load(src);
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); const c = canvas(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
}
const load = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That file isn\'t a photo this browser can open. Try a JPG or a screenshot of it.')); i.src = url; });

export async function findFaces(photo) {
  const m = await loadFinder(); const opt = new m.SsdMobilenetv1Options({ minConfidence: 0.4, maxResults: 24 }); const found = [];
  const look = async (c, ox, oy, k) => { for (const d of await m.detectAllFaces(c, opt).withFaceLandmarks()) found.push({ score: d.detection.score, box: { x: d.detection.box.x * k + ox, y: d.detection.box.y * k + oy, w: d.detection.box.width * k, h: d.detection.box.height * k }, pts: d.landmarks.positions.map((p) => ({ x: p.x * k + ox, y: p.y * k + oy })) }); };
  await look(photo, 0, 0, 1);
  // Big group photos have small faces, so look again at closer pieces.
  const W = photo.width, H = photo.height, long = Math.max(W, H);
  const small = !found.length || found.some((f) => f.box.w < long * 0.09);
  if (small) {
    const s = Math.round(Math.min(W, H, long * 0.5)); const xs = steps(W, s), ys = steps(H, s);
    for (const y of ys) for (const x of xs) { const z = Math.max(s, 900), c = canvas(z), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(photo, x, y, s, s, 0, 0, z, z); await look(c, x, y, s / z); }
  }
  found.sort((a, b) => b.score * Math.sqrt(b.box.w) - a.score * Math.sqrt(a.box.w)); const keep = [];
  for (const f of found) { if (f.box.w < 14) continue; if (!keep.some((k) => overlap(k.box, f.box) > 0.3)) keep.push(f); }
  const mid = keep.map((k) => k.box.w).sort((a, b) => a - b)[keep.length >> 1] || 0;
  return keep.filter((k) => k.box.w > mid * 0.33).sort((a, b) => a.box.x - b.box.x);
}
const steps = (n, s) => { if (n <= s) return [0]; const k = Math.ceil((n - s) / (s * 0.65)) + 1; return Array.from({ length: k }, (_, i) => Math.round(((n - s) * i) / (k - 1))); };
const overlap = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (w <= 0 || h <= 0) return 0; return (w * h) / Math.min(a.w * a.h, b.w * b.h); };

// Every face is stored the same way: 512 px, eyes level at (256, EYE), chin at CHIN, skin colour all around.
const S = 512, EYE = 222, CHIN = 452, D = CHIN - EYE;
const avg = (ps) => ({ x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length });
export function cutFace(photo, f) {
  // Blurry or sideways face: the outline can't be trusted, so use a plain oval around it instead.
  if (f.pts && f.box) { const w = Math.hypot(f.pts[16].x - f.pts[0].x, f.pts[16].y - f.pts[0].y), e = avg(f.pts.slice(36, 48)), t = Math.hypot(f.pts[8].x - e.x, f.pts[8].y - e.y); if (w < t * 0.95 || w < f.box.w * 0.6) f = { x: f.box.x + f.box.w / 2, y: f.box.y + f.box.h / 2, r: Math.max(f.box.w, f.box.h) * 0.56 }; }
  const c = canvas(S), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  let a = 0, k, ex, ey, path;
  if (f.pts) {
    const L = avg(f.pts.slice(36, 42)), R = avg(f.pts.slice(42, 48)), e = avg([L, R]), chin = f.pts[8]; a = Math.atan2(R.y - L.y, R.x - L.x);
    k = D / Math.max(8, Math.max(Math.hypot(chin.x - e.x, chin.y - e.y), Math.hypot(R.x - L.x, R.y - L.y) * 1.55)); ex = e.x; ey = e.y;
  } else { k = (S * 0.36) / f.r; ex = f.x; ey = f.y - f.r * 0.12; }
  g.translate(256, EYE); g.rotate(-a); g.scale(k, k); g.translate(-ex, -ey); g.drawImage(photo, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
  const to = (p) => { const x = (p.x - ex) * k, y = (p.y - ey) * k, s = Math.sin(-a), q = Math.cos(-a); return { x: x * q - y * s + 256, y: x * s + y * q + EYE }; };
  const px = (x, y, r = 5) => { const X = Math.max(0, Math.min(S - r * 2, x - r)), Y = Math.max(0, Math.min(S - r * 2, y - r)); const d = g.getImageData(X, Y, r * 2, r * 2).data; let R = 0, G = 0, B = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; } return n ? [R / n, G / n, B / n] : null; };
  const lum = (q) => q[0] * 0.3 + q[1] * 0.59 + q[2] * 0.11, far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const middle = (list) => { const l = list.filter(Boolean).sort((p, q) => lum(p) - lum(q)); return l[l.length >> 1] || [200, 150, 120]; };
  let skin, hair = [60, 42, 30], style = 'short', P;
  if (f.pts) {
    P = f.pts.map(to); const mix = (i, j, t) => ({ x: P[i].x + (P[j].x - P[i].x) * t, y: P[i].y + (P[j].y - P[i].y) * t });
    const o = avg([P[27], P[30]]); // the lit middle of the face: inner cheeks, bridge of the nose, forehead. The sides are often in shadow.
    const lit = [mix(2, 31, 0.68), mix(14, 35, 0.68), mix(1, 30, 0.62), mix(15, 30, 0.62), { x: o.x, y: o.y }, { x: P[21].x, y: P[21].y - D * 0.22 }, { x: P[22].x, y: P[22].y - D * 0.22 }].map((p) => px(p.x, p.y, 9)).filter(Boolean).sort((p, q) => lum(p) - lum(q)); skin = lit.length ? lit[Math.floor(lit.length * 0.6)] : [200, 150, 120];
    const brow = avg(P.slice(17, 27)).y, up = brow - D * 0.62; const tops = [-70, -35, 0, 35, 70].flatMap((dx) => [px(256 + dx, up, 6), px(256 + dx, up - 26, 6)]).filter(Boolean);
    const notSkin = tops.filter((q) => far(q, skin) > 45); if (notSkin.length >= 4) hair = middle(notSkin); else style = 'bald';
    const jaw = (P[16].x - P[0].x) / 2; const sides = [-1, 1].flatMap((s) => [px(256 + s * (jaw + 26), CHIN - 30, 6), px(256 + s * (jaw + 18), CHIN + 10, 6)]).filter(Boolean);
    if (style !== 'bald' && sides.filter((q) => far(q, hair) < 48 && far(q, skin) > 45).length >= 3) style = 'long';
    path = (m) => {
      const cx = 256, top = Math.max(26, brow - D * 0.5); const inn = (p) => ({ x: cx + (p.x - cx) * 0.95, y: p.y - 5 }); const J = P.slice(0, 17).map(inn); m.beginPath(); m.moveTo(J[0].x, J[0].y); for (const p of J) m.lineTo(p.x, p.y);
      const r = J[16], l = J[0]; m.bezierCurveTo(r.x + 4, r.y - D * 0.45, cx + (r.x - cx) * 0.75, top, cx, top); m.bezierCurveTo(cx + (l.x - cx) * 0.75, top, l.x - 4, l.y - D * 0.45, l.x, l.y); m.closePath();
    };
  } else {
    skin = middle([[-60, 60], [60, 60], [0, -70], [-80, 0], [80, 0], [0, 110]].map(([x, y]) => px(256 + x, 250 + y, 12))); hair = middle([px(256, 60, 14), px(130, 120, 10), px(380, 120, 10)]); style = f.pet ? 'ears' : 'short';
    path = (m) => { m.beginPath(); m.ellipse(256, 250, 172, 190, 0, 0, 7); };
  }
  // Soft edge: draw the mask small, then blow it up, so it melts into the skin colour in every browser.
  const small = canvas(80), sg = small.getContext('2d'); sg.scale(80 / S, 80 / S); path(sg); sg.fill(); const soft = canvas(26), fg = soft.getContext('2d'); fg.imageSmoothingQuality = 'high'; fg.drawImage(small, 0, 0, 26, 26);
  const cut = canvas(S), cg = cut.getContext('2d'); cg.imageSmoothingQuality = 'high'; cg.save(); path(cg); cg.fill(); cg.restore(); cg.globalCompositeOperation = 'source-in'; cg.drawImage(soft, 0, 0, S, S);
  cg.globalCompositeOperation = 'source-over'; const mk = cg.getImageData(0, 0, S, S), md = mk.data; for (let i = 3; i < md.length; i += 4) { const v = Math.max(0, Math.min(1, (md[i] / 255 - 0.42) / 0.45)); md[i] = 255 * v * v * (3 - 2 * v); } cg.putImageData(mk, 0, 0); cg.globalCompositeOperation = 'source-in'; cg.drawImage(c, 0, 0);
  const out = canvas(S), o = out.getContext('2d'); o.fillStyle = hex(skin); o.fillRect(0, 0, S, S); o.drawImage(cut, 0, 0);
  return { face: out.toDataURL('image/jpeg', 0.9), skin: hex(skin), hair: hex(hair), style };
}
const hex = (q) => '#' + q.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

// Cartoon people, for playing before you add a photo.
export function drawFace(o) {
  const c = canvas(S), g = c.getContext('2d'); g.fillStyle = o.skin; g.fillRect(0, 0, S, S); const oval = (x, y, rx, ry, col, a = 1) => { g.globalAlpha = a; g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); g.globalAlpha = 1; };
  oval(146, 318, 44, 32, '#ff5a4e', 0.28); oval(366, 318, 44, 32, '#ff5a4e', 0.28);
  if (o.beard) { g.fillStyle = o.beard; g.beginPath(); g.moveTo(74, 262); g.bezierCurveTo(130, 330, 190, 312, 256, 318); g.bezierCurveTo(322, 312, 382, 330, 438, 262); g.lineTo(470, 512); g.lineTo(42, 512); g.closePath(); g.fill(); }
  for (const x of [178, 334]) { oval(x, 236, 33, 40, '#fff'); oval(x + 3, 241, 21, 26, o.eyes || '#3a2417'); oval(x + 3, 241, 12, 15, '#120b08'); oval(x + 11, 230, 7, 8, '#fff'); }
  g.lineCap = 'round'; g.strokeStyle = o.brow || o.hair; g.lineWidth = 15; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 48, 176); g.quadraticCurveTo(256 + s * 82, 154, 256 + s * 118, 178); g.stroke(); }
  oval(256, 296, 25, 19, o.nose || '#0002'); if (o.nose) oval(248, 289, 7, 5, '#fff', 0.5);
  g.fillStyle = '#6b1522'; g.beginPath(); g.moveTo(190, 346); g.quadraticCurveTo(256, 362, 322, 346); g.quadraticCurveTo(312, 420, 256, 422); g.quadraticCurveTo(200, 420, 190, 346); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(198, 349); g.quadraticCurveTo(256, 364, 314, 349); g.lineTo(308, 368); g.quadraticCurveTo(256, 380, 204, 368); g.fill(); oval(256, 408, 28, 12, '#e8606a');
  if (o.mustache) { g.fillStyle = o.mustache; g.beginPath(); g.moveTo(256, 318); g.bezierCurveTo(200, 300, 160, 330, 140, 350); g.bezierCurveTo(190, 366, 230, 352, 256, 338); g.bezierCurveTo(282, 352, 322, 366, 372, 350); g.bezierCurveTo(352, 330, 312, 300, 256, 318); g.fill(); }
  if (o.glasses) { g.strokeStyle = o.glasses; g.lineWidth = 10; for (const x of [178, 334]) { g.beginPath(); g.ellipse(x, 238, 56, 52, 0, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(234, 232); g.quadraticCurveTo(256, 220, 278, 232); g.stroke(); }
  if (o.freckles) for (const [x, y] of [[140, 300], [160, 312], [178, 298], [334, 298], [352, 312], [372, 300]]) oval(x, y, 5, 5, '#a8552d', 0.6);
  return { face: c.toDataURL('image/jpeg', 0.92), skin: o.skin, hair: o.hair, style: o.style || 'short' };
}
export const demoFamily = () => [
  { name: 'Dad', ...drawFace({ skin: '#e3a57e', hair: '#4a2d1c', mustache: '#4a2d1c' }) },
  { name: 'Mom', ...drawFace({ skin: '#c98a62', hair: '#2b1a14', style: 'long', eyes: '#5a7a3a' }) },
  { name: 'Teddy', small: true, ...drawFace({ skin: '#f0bd98', hair: '#c4622a', freckles: true, eyes: '#3d7ab0' }) },
  { name: 'Grandma', ...drawFace({ skin: '#eec0a2', hair: '#d9d6d8', glasses: '#8a2f4c', brow: '#a9a4a8', style: 'long' }) },
].map((p, i) => ({ id: 'demo' + i, demo: true, ...p }));
export const helpers = () => [
  { id: 'santa', name: 'Santa', demo: true, ...drawFace({ skin: '#f2b898', hair: '#fbfbfb', beard: '#fbfbfb', mustache: '#ffffff', brow: '#fff', nose: '#e8705e', eyes: '#3d7ab0' }) },
  { id: 'elf', name: 'Elf', demo: true, small: true, ...drawFace({ skin: '#f3c39d', hair: '#e8b53a', freckles: true, eyes: '#2c8a4a' }) },
];
