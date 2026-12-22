// Builds and animates one family member: photo face, Christmas sweater, santa hat.
import * as T from './vendor/three.js';
const texCache = new Map();
const mat = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.75, ...o });
export function sweater(color, seed = 0) {
  const key = color + seed; if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 512, 512);
  const dot = (x, y, s = 1) => g.fillRect(x * 8, y * 8, 8 * s, 8 * s); g.fillStyle = '#fff6e9';
  const band = (y) => { for (let x = 0; x < 64; x++) { const z = Math.abs((x % 8) - 4); dot(x, y + z); dot(x, y + z + 1); if (x % 8 === 0) dot(x, y + 1); } };
  const flake = (cx, cy) => { for (let i = -4; i <= 4; i++) { dot(cx + i, cy); dot(cx, cy + i); if (Math.abs(i) < 4) { dot(cx + i, cy + i); dot(cx + i, cy - i); } } };
  const tree = (cx, cy) => { for (let r = 0; r < 8; r++) for (let x = -(r >> 1) - (r % 3 === 2 ? 1 : 0); x <= (r >> 1) + (r % 3 === 2 ? 1 : 0); x++) dot(cx + x, cy + r); dot(cx, cy + 8); };
  band(11); band(44); for (let i = 0; i < 4; i++) (seed % 2 ? tree : flake)(8 + i * 16, seed % 2 ? 25 : 30); g.globalAlpha = 0.55; for (let i = 0; i < 16; i++) { dot(i * 4, 20); dot(i * 4 + 2, 40); }
  g.globalAlpha = 0.1; g.fillStyle = '#000'; for (let y = 0; y < 512; y += 4) g.fillRect(0, y, 512, 1.5); g.globalAlpha = 0.07; for (let x = 0; x < 512; x += 8) g.fillRect(x, 0, 2, 512);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; t.repeat.set(1, 1); t.anisotropy = 4; texCache.set(key, t); return t;
}
export function photoTexture(url) { const c = document.createElement('canvas'); c.width = c.height = 512; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const i = new Image(); i.onload = () => { c.getContext('2d').drawImage(i, 0, 0, 512, 512); t.needsUpdate = true; }; i.src = url; return t; }
const fur = () => mat('#ffffff', { roughness: 1, emissive: '#8fa3c8', emissiveIntensity: 0.12 });
function lumpy(geo, amt, n = 9) { const p = geo.attributes.position; const v = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const s = 1 + amt * Math.sin(v.x * n * 3.1 + 1) * Math.sin(v.y * n * 2.7 + 2) * Math.sin(v.z * n * 3.3); p.setXYZ(i, v.x * s, v.y * s, v.z * s); } geo.computeVertexNormals(); return geo; }

export class Avatar {
  constructor(person, color, seed = 0, opts = {}) {
    this.person = person; this.group = new T.Group(); this.turn = new T.Group(); this.root = new T.Group(); this.group.add(this.turn); this.turn.add(this.root); this.t = Math.random() * 9; this.size = person.small ? 0.84 : 1; this.p = {};
    const skin = mat(person.skin, { roughness: 0.62, emissive: person.skin, emissiveIntensity: 0.5 }), knit = mat('#ffffff', { map: sweater(color, seed), roughness: 0.95 }), plain = mat(color, { roughness: 0.95 }), pants = mat(seed % 2 ? '#33415f' : '#3c3a42', { roughness: 0.9 }), boot = mat('#2a1c18', { roughness: 0.45 }), white = fur();
    const add = (geo, m, parent, x = 0, y = 0, z = 0) => { const q = new T.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = true; q.receiveShadow = true; parent.add(q); return q; };
    this.body = new T.Group(); this.body.position.y = 0.42; this.root.add(this.body);
    const torso = add(new T.CapsuleGeometry(0.33, 0.3, 8, 28), knit, this.body, 0, 0.3, 0); torso.scale.set(1.06, 1, 0.92); torso.rotation.y = -Math.PI / 2;
    add(new T.TorusGeometry(0.31, 0.065, 10, 28), plain, this.body, 0, 0.04, 0).rotation.x = Math.PI / 2; add(new T.TorusGeometry(0.2, 0.07, 10, 24), plain, this.body, 0, 0.62, 0).rotation.x = Math.PI / 2;
    const leg = (s) => { const h = new T.Group(); h.position.set(s * 0.17, 0.46, 0); this.root.add(h); add(new T.CapsuleGeometry(0.135, 0.14, 6, 14), pants, h, 0, -0.14, 0); const b = add(new T.SphereGeometry(0.17, 18, 14), boot, h, 0, -0.33, 0.06); b.scale.set(0.95, 0.75, 1.35); add(new T.TorusGeometry(0.13, 0.05, 8, 18), white, h, 0, -0.23, 0).rotation.x = Math.PI / 2; return h; };
    this.legL = leg(-1); this.legR = leg(1);
    const arm = (s) => { const h = new T.Group(); h.position.set(s * 0.33, 0.5, 0); this.body.add(h); add(new T.CapsuleGeometry(0.115, 0.26, 6, 14), plain, h, 0, -0.17, 0); add(new T.TorusGeometry(0.1, 0.045, 8, 16), white, h, 0, -0.33, 0).rotation.x = Math.PI / 2; const m = add(new T.SphereGeometry(0.155, 18, 14), mat('#fff3e2', { roughness: 0.95 }), h, 0, -0.45, 0); add(new T.SphereGeometry(0.07, 10, 8), m.material, h, -s * 0.12, -0.4, 0.05); h.hand = m; return h; };
    this.armL = arm(-1); this.armR = arm(1);
    // Head: the photo is projected straight on from the front, and the rest of the head is the same skin colour.
    const H = (this.head = new T.Group()); H.position.y = 1.2; this.body.add(H); const R = 0.6; const hg = new T.SphereGeometry(R, 56, 40), pos = hg.attributes.position, uv = hg.attributes.uv;
    for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i); let u = pos.getX(i) / (2 * R) + 0.5, v = pos.getY(i) / (2 * R) + 0.5; if (z < -0.02) { u = u < 0.5 ? 0.004 : 0.996; v = 0.5; } uv.setXY(i, u, v); }
    this.faceTex = photoTexture(person.face); const fm = new T.MeshStandardMaterial({ map: this.faceTex, roughness: 0.68, emissive: '#ffffff', emissiveMap: this.faceTex, emissiveIntensity: 0.5 }); const skull = add(hg, fm, H); skull.scale.set(0.94, 1.04, 0.92);
    const hair = mat(person.hair, { roughness: 0.6 }), style = person.style || 'short';
    if (style !== 'ears') for (const s of [-1, 1]) add(new T.SphereGeometry(0.12, 14, 12), skin, H, s * 0.56, -0.03, -0.02).scale.set(0.55, 1, 0.8);
    else for (const s of [-1, 1]) { const e = add(new T.SphereGeometry(0.2, 16, 12), hair, H, s * 0.58, 0.02, 0); e.scale.set(0.5, 1.5, 0.75); e.rotation.z = s * 0.35; }
    if (style === 'short' || style === 'long') {
      const cap = add(lumpy(new T.SphereGeometry(R * 1.05, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.62), 0.02), hair, H, 0, 0.015, -0.075); cap.scale.set(0.97, 1.03, 0.94); cap.rotation.x = -0.42;
      if (style === 'long') for (const s of [-1, 1]) { const l = add(lumpy(new T.CapsuleGeometry(0.17, 0.5, 8, 18), 0.05), hair, H, s * 0.5, -0.33, -0.12); l.rotation.z = s * 0.14; l.scale.z = 1.15; }
      if (style === 'long') add(lumpy(new T.SphereGeometry(0.5, 24, 18), 0.03), hair, H, 0, -0.32, -0.26).scale.set(1.02, 0.95, 0.62);
    }
    if (opts.hat !== false) this.hat(H, R, add, white);
    this.cane = this.makeCane(add, white); this.cane.visible = false; this.armR.add(this.cane);
    this.bubble = new T.Mesh(new T.SphereGeometry(1.18, 32, 24), new T.MeshStandardMaterial({ color: '#9fdcff', transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.1, emissive: '#4fb4ff', emissiveIntensity: 0.35, depthWrite: false })); this.bubble.position.y = 1.02; this.bubble.visible = false; this.group.add(this.bubble);
    this.ball = add(new T.SphereGeometry(0.2, 14, 12), white, this.armR, 0, -0.62, 0.05); this.ball.visible = false;
    this.mats = []; this.group.traverse((o) => { if (o.isMesh && o !== this.bubble) this.mats.push(o.material); }); this.mats = [...new Set(this.mats)]; for (const m of this.mats) { m.userData.e = m.emissive.clone(); m.userData.i = m.emissiveIntensity; }
    this.group.scale.setScalar(this.size); this.face = 1; this.turn.rotation.y = 0;
  }
  hat(H, R, add, white) {
    const h = new T.Group(); h.position.set(0, 0.33, -0.05); h.rotation.set(-0.2, 0, 0.05); H.add(h); const red = mat('#d3121f', { roughness: 0.85 });
    const brim = add(lumpy(new T.TorusGeometry(0.5, 0.125, 16, 52), 0.05, 7), white, h); brim.rotation.x = Math.PI / 2; brim.scale.set(1.03, 1.03, 1.1);
    const crown = add(new T.SphereGeometry(0.52, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), red, h, 0, 0.02, 0); crown.scale.y = 0.62; this.tail = []; let parent = h, y = 0.2, r = 0.42;
    for (let i = 0; i < 5; i++) { const j = new T.Group(); j.position.set(0, y, 0); parent.add(j); add(new T.SphereGeometry(r, 22, 16), red, j).scale.set(1, 0.92, 1); this.tail.push(j); parent = j; y = r * 0.68; r *= 0.77; }
    add(lumpy(new T.SphereGeometry(0.17, 18, 14), 0.06, 14), white, parent, 0, 0.17, 0);
  }
  makeCane(add) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 256); g.strokeStyle = '#d8121f'; g.lineWidth = 15; for (let y = -64; y < 320; y += 32) { g.beginPath(); g.moveTo(-8, y); g.lineTo(72, y + 32); g.stroke(); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 1); t.rotation = Math.PI / 2; const pts = [[0, 0], [0, 0.6], [0, 1.2], [0.06, 1.48], [0.28, 1.62], [0.5, 1.5], [0.56, 1.28]].map(([x, y]) => new T.Vector3(x, y, 0)); const G = new T.Group(); add(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 48, 0.095, 12), mat('#fff', { map: t, roughness: 0.25 }), G); G.position.set(0, -0.5, 0); G.rotation.set(Math.PI / 2, 0, 0); G.scale.setScalar(1.15); return G;
  }
  // s: the fighter from sim.js, or {pose:'idle'|'cheer'|'wave'} on menus
  update(dt, s) {
    this.t += dt; const t = this.t, P = { aL: [0.1, 0, -0.28], aR: [0.1, 0, 0.28], lL: 0, lR: 0, lean: 0, y: 0, sq: 1, spin: 0, roll: 0, hx: 0, hz: 0, turn: null, k: 16 }; const st = s.pose || s.state, b = Math.sin(t * 3);
    P.sq = 1 + b * 0.014; P.hz = Math.sin(t * 1.5) * 0.05;
    if (st === 'run') { const w = Math.sin(t * 17); P.lL = w * 1.05; P.lR = -w * 1.05; P.aL = [-w * 1.1, 0, -0.35]; P.aR = [w * 1.1, 0, 0.35]; P.lean = 0.24; P.y = Math.abs(Math.cos(t * 17)) * 0.09; P.k = 30; }
    else if (st === 'jump') { P.aL = [-2.6, 0, -0.5]; P.aR = [-2.6, 0, 0.5]; P.lL = -0.9; P.lR = 0.35; P.sq = 1.08; if (s.flip) P.roll = (1 - s.flip / 24) * Math.PI * 2; }
    else if (st === 'fall') { const w = Math.sin(t * 20) * 0.35; P.aL = [-0.4 + w, 0, -2]; P.aR = [-0.4 - w, 0, 2]; P.lL = 0.4; P.lR = -0.4; }
    else if (st === 'hurt') { P.aL = [-2.2, 0, -1]; P.aR = [-2.2, 0, 1]; P.lL = -0.8; P.lR = 0.6; P.lean = -0.5; P.hx = -0.4; const v = Math.hypot(s.vx, s.vy); if (v > 11) P.roll = t * 13; P.k = 40; }
    else if (st === 'dizzy') { P.lean = Math.sin(t * 6) * 0.2; P.hz = Math.sin(t * 7) * 0.5; P.aL = [0.3, 0, -0.1]; P.aR = [0.3, 0, 0.1]; }
    else if (st === 'block') { P.aL = [-1.9, 0.5, 0.2]; P.aR = [-1.9, -0.5, -0.2]; P.sq = 0.88; P.hx = 0.25; }
    else if (st === 'charge') { P.aR = [1.5, 0, 0.9]; P.aL = [-0.8, 0, -0.3]; P.lean = -0.2; P.sq = 0.9; P.lL = -0.35; P.lR = 0.35; if (s.charge > 14) P.y = Math.sin(t * 80) * 0.02; P.turn = 0.35; }
    else if (st === 'throw') { const k = s.st < 6 ? 0 : 1; P.aR = k ? [-1.2, 0, 0.1] : [-3.4, 0, 0.5]; P.lean = k ? 0.35 : -0.2; P.k = 34; }
    else if (st === 'attack') {
      P.k = 45; const m = s.move, a = s.st;
      if (m === 'jab') { P.aR = [-1.75, 0, 0]; P.lean = 0.3; P.lL = -0.4; P.lR = 0.4; }
      else if (m === 'smash') { P.aR = a < 9 ? [-1.75, 0, 0] : [-0.6, 0, -0.3]; P.lean = 0.45; P.lL = -0.7; P.lR = 0.7; P.spin = Math.min(1, a / 9) * Math.PI * 2; }
      else if (m === 'up') { P.aR = [-3.1, 0, 0.1]; P.aL = [0.4, 0, -0.5]; P.sq = 1.14; P.spin = Math.min(1, a / 14) * Math.PI * 2; }
      else if (m === 'sweep') { P.sq = 0.72; P.lR = -1.5; P.aL = [0, 0, -1.4]; P.aR = [0, 0, 1.4]; P.spin = Math.min(1, a / 16) * Math.PI * 2; }
      else if (m === 'stomp') { P.lL = 0.1; P.lR = -0.1; P.aL = [0, 0, -2.6]; P.aR = [0, 0, 2.6]; P.sq = 1.12; }
      else { P.aL = [0, 0, -1.6]; P.aR = [0, 0, 1.6]; P.spin = Math.min(1, a / 16) * Math.PI * 4; }
    } else if (st === 'win' || st === 'cheer') { const j = Math.abs(Math.sin(t * 5)); P.y = j * 0.42; P.aL = [-2.9, 0, -0.35 - j * 0.3]; P.aR = [-2.9, 0, 0.35 + j * 0.3]; P.lL = -j * 0.4; P.lR = j * 0.3; P.turn = 0; P.sq = 0.94 + j * 0.1; }
    else if (st === 'wave') { P.aR = [-2.7, 0, 0.45 + Math.sin(t * 9) * 0.35]; P.hz = 0.12; } else if (st === 'clap') { const w = Math.sin(t * 13) * 0.25; P.aL = [-1.4, 0.55 + w, 0]; P.aR = [-1.4, -0.55 - w, 0]; }
    const k = 1 - Math.exp(-P.k * dt), L = (n, v) => (this.p[n] = this.p[n] === undefined ? v : this.p[n] + (v - this.p[n]) * k);
    this.armL.rotation.set(L('a0', P.aL[0]), L('a1', P.aL[1]), L('a2', P.aL[2])); this.armR.rotation.set(L('b0', P.aR[0]), L('b1', P.aR[1]), L('b2', P.aR[2])); this.legL.rotation.x = L('lL', P.lL); this.legR.rotation.x = L('lR', P.lR);
    this.body.rotation.x = L('lean', P.lean); this.head.rotation.x = L('hx', P.hx) - this.body.rotation.x * 0.6; this.head.rotation.z = L('hz', P.hz); const sq = L('sq', P.sq); this.root.scale.set(2 - sq, sq, 2 - sq); this.root.position.y = L('y', P.y);
    const f = s.pose ? s.face || 0 : s.face; const want = P.turn !== null ? P.turn * (f || 1) : f * 0.7; this.turn.rotation.y = L('turn', want) + P.spin * (f || 1);
    // Tumble around the middle, not the feet.
    const r = -P.roll * (f || 1); this.group.rotation.z = r; const mid = 1.05 * this.size; this.off = r ? { x: Math.sin(r) * mid, y: mid - Math.cos(r) * mid } : { x: 0, y: 0 };
    if (this.tail) { const lag = Math.max(-1, Math.min(1, ((s.vx || 0) * -(f || 1)) / 9)); this.hl = (this.hl || 0) + ((lag * 0.35) - (this.hl || 0)) * (1 - Math.exp(-7 * dt)); const u = Math.max(-0.5, Math.min(0.4, (s.vy || 0) * -0.025)); this.tail.forEach((j, i) => { j.rotation.x = this.hl * 0.7 - 0.1 - u * 0.3; j.rotation.z = (i ? -0.36 : -0.12) + Math.sin(t * 2.6 - i * 0.6) * 0.045 - u * 0.3; }); }
    this.cane.visible = s.power === 'cane'; this.ball.visible = st === 'throw' && s.st < 6; this.bubble.visible = st === 'block'; if (this.bubble.visible) this.bubble.scale.setScalar(0.62 + (s.shield / 100) * 0.42);
    const flash = s.stop > 0 && st === 'hurt' ? 0.32 : 0, star = s.power === 'star', charge = st === 'charge' && s.charge > 12 ? s.charge / 50 : 0;
    for (const m of this.mats) { if (flash) { m.emissive.set('#ffffff'); m.emissiveIntensity = m.emissiveMap ? 0.55 : flash; } else if (star && !m.emissiveMap) { m.emissive.setHSL((t * 1.4) % 1, 1, 0.5); m.emissiveIntensity = 0.55; } else if (charge && !m.emissiveMap) { m.emissive.set('#ff7a1a'); m.emissiveIntensity = charge * (0.25 + 0.2 * Math.sin(t * 40)); } else { m.emissive.copy(m.userData.e); m.emissiveIntensity = m.userData.i; } }
    this.group.visible = !(s.inv > 0 && s.inv < 125 && Math.floor(t * 14) % 2 && !s.pose);
  }
  dispose() { this.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material !== undefined && !o.material.map) o.material.dispose(); } }); this.faceTex.dispose(); this.group.removeFromParent(); }
}
