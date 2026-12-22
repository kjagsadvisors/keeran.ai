// The rules of the fight. No graphics in here, so it can be tested on its own.
export const TICK = 1 / 60;
export const STAGES = {
  rooftop: { name: 'Snowy Rooftop', main: { x1: -9.5, x2: 9.5, y: 0 }, plats: [{ x1: -7.6, x2: -3.4, y: 3.4 }, { x1: 3.4, x2: 7.6, y: 3.4 }, { x1: -2.2, x2: 2.2, y: 6.3 }], blast: { l: -18, r: 18, t: 15, b: -8.5 } },
  living: { name: 'By the Tree', main: { x1: -10, x2: 10, y: 0 }, plats: [{ x1: -8.6, x2: -4.8, y: 3.4 }, { x1: -1.9, x2: 1.9, y: 4.8 }, { x1: 4.8, x2: 8.6, y: 3.4 }], blast: { l: -18.5, r: 18.5, t: 15, b: -8.5 } },
};
const POWERS = ['cane', 'star', 'blizzard', 'cocoa'];
const MOVES = {
  jab: { wind: 4, act: 5, rec: 9, dmg: 6, base: 5.2, grow: 0.07, ang: 38, r: 1.0, ox: 1.0, oy: 0.95 },
  up: { wind: 4, act: 7, rec: 12, dmg: 8, base: 7, grow: 0.085, ang: 84, r: 1.15, ox: 0.35, oy: 2.0 },
  sweep: { wind: 6, act: 7, rec: 13, dmg: 8, base: 6, grow: 0.08, ang: 60, r: 1.45, ox: 0, oy: 0.5, both: true },
  air: { wind: 4, act: 12, rec: 8, dmg: 7, base: 5.8, grow: 0.08, ang: 45, r: 1.3, ox: 0.2, oy: 1.0, both: true },
  stomp: { wind: 6, act: 16, rec: 12, dmg: 10, base: 6.5, grow: 0.09, ang: -70, r: 1.05, ox: 0, oy: 0.1 },
  smash: { wind: 3, act: 6, rec: 20, dmg: 13, base: 8.2, grow: 0.125, ang: 40, r: 1.35, ox: 1.3, oy: 1.0 },
};
const HOLD = 11, FULL = 50, W = 0.55;
export const emptyInput = () => ({ x: 0, y: 0, jump: false, hit: false, snow: false, block: false });

export class Sim {
  constructor({ fighters, stage = 'rooftop', lives = 3, minutes = 3, knockback = 1, speed = 1, presentsEvery = 9, seed = 1 }) {
    this.stage = STAGES[stage]; this.stageKey = stage; this.kb = knockback; this.spd = speed; this.presentsEvery = presentsEvery;
    this.t = 0; this.time = Math.round(minutes * 3600); this.events = []; this.over = false; this.winner = null; this.countdown = 180;
    this.seed = seed >>> 0 || 1; this.balls = []; this.presents = []; this.nextPresent = 60 * Math.max(4, presentsEvery * 0.7); this.uid = 1;
    const n = fighters.length, m = this.stage.main, w = m.x2 - m.x1 - 3;
    this.f = fighters.map((c, i) => {
      const x = n === 1 ? 0 : m.x1 + 1.5 + (w * i) / (n - 1);
      return { i, name: c.name, cpu: c.cpu || 0, x, y: m.y, vx: 0, vy: 0, face: x > 0 ? -1 : 1, ground: true, jumps: 2, pct: 0, lives, state: 'idle', st: 0, move: null, charge: 0, hitIds: [],
        stun: 0, stop: 0, inv: 0, shield: 100, broke: 0, snowCd: 0, power: null, pt: 0, drop: 0, last: null, lastT: 0, out: false, dead: 0, kos: 0, falls: 0, dealt: 0, outAt: 0, coyote: 0, moveSmash: 0,
        in: emptyInput(), prev: emptyInput(), buf: { jump: 0, hit: 0, snow: 0 }, flickUp: false, ai: { t: 0, tx: 0, plan: 'go', hold: 0 } };
    });
  }
  rnd() { let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x >>> 0; return this.seed / 4294967296; }
  ev(type, d) { this.events.push({ type, ...d }); }
  setInput(i, inp) { const f = this.f[i]; if (f && !f.cpu) f.in = { ...emptyInput(), ...inp }; }

  step() {
    if (this.over) { this.t++; for (const f of this.f) if (!f.out && !f.dead) this.move(f, true); return; }
    if (this.countdown > 0) { this.countdown--; if (this.countdown % 60 === 0) this.ev(this.countdown ? 'count' : 'go', { n: this.countdown / 60 }); return; }
    this.t++; this.time--;
    for (const f of this.f) {
      if (f.out) continue;
      if (f.dead) { if (--f.dead === 0) this.respawn(f); continue; }
      if (f.cpu) this.think(f);
      for (const k of ['jump', 'hit', 'snow']) { if (f.in[k] && !f.prev[k]) f.buf[k] = 8; else if (f.buf[k]) f.buf[k]--; }
      if (f.stop > 0) f.stop--; else { this.act(f); this.move(f); }
      f.prev = { ...f.in };
    }
    this.push(); this.hits(); this.snow(); this.gifts();
    for (const f of this.f) if (!f.out && !f.dead) this.edge(f);
    const left = this.f.filter((f) => !f.out);
    if (left.length <= 1 || this.time <= 0) this.finish();
  }

  act(f) {
    const I = f.in; f.st++;
    if (f.inv) f.inv--; if (f.snowCd) f.snowCd--; if (f.drop) f.drop--;
    if (f.power && --f.pt <= 0) f.power = null;
    if (f.state !== 'block' && f.shield < 100) f.shield = Math.min(100, f.shield + 0.22);
    if (f.stun > 0) { f.stun--; f.state = 'hurt'; if (f.stun === 0) this.to(f, 'idle'); return; }
    if (f.broke > 0) { f.broke--; f.state = 'dizzy'; if (!f.broke) this.to(f, 'idle'); this.fric(f); return; }
    if (f.state === 'attack') {
      const m = MOVES[f.move];
      if (f.move !== 'stomp') this.fric(f, f.ground ? 0.82 : 0.985); else f.vy = Math.min(f.vy, -13);
      if (!f.ground && f.move !== 'stomp') f.vx += I.x * 0.25;
      if (f.move === 'jab' && I.hit && f.st >= m.wind - 1 && f.charge === 0 && f.ground && f.canCharge) { this.to(f, 'charge'); return; }
      if (f.st >= m.wind + m.act + m.rec) this.to(f, 'idle');
      return;
    }
    if (f.state === 'charge') {
      this.fric(f, 0.8); if (Math.abs(I.x) > 0.4) f.face = Math.sign(I.x);
      f.charge = Math.min(FULL, f.charge + 1);
      if (!I.hit || f.charge >= FULL) {
        // A quick tap is a punch. Holding the button winds up the big one.
        if (f.charge < HOLD) { this.start(f, 'jab'); f.canCharge = false; } else { const c = f.charge; this.start(f, 'smash'); f.charge = c; f.vx = f.face * 5; this.ev('swing', { i: f.i, big: true }); }
      }
      return;
    }
    if (f.state === 'throw') { this.fric(f, f.ground ? 0.85 : 0.98); if (f.st === 6) this.throwBall(f); if (f.st > 17) this.to(f, 'idle'); return; }
    if (I.block && f.ground && f.shield > 5) {
      if (f.state !== 'block') { this.to(f, 'block'); this.ev('block', { i: f.i }); }
      f.shield -= 0.45; this.fric(f, 0.8); if (f.shield <= 5) this.crack(f); return;
    }
    if (f.state === 'block') this.to(f, 'idle');
    const fast = (f.power === 'star' ? 1.35 : 1) * this.spd;
    const want = Math.abs(I.x) > 0.18 ? I.x * 7.4 * fast : 0;
    f.vx += (want - f.vx) * (f.ground ? 0.24 : 0.085);
    if (Math.abs(I.x) > 0.25) f.face = Math.sign(I.x);
    if (f.ground) { f.jumps = 2; f.coyote = 6; } else if (f.coyote) f.coyote--;
    if (f.buf.jump) {
      if (f.ground || f.coyote) { f.vy = 15.6; f.ground = false; f.coyote = 0; f.buf.jump = 0; this.ev('jump', { i: f.i }); } else if (f.jumps > 0) { f.vy = 13.6; f.jumps--; f.buf.jump = 0; f.flip = 24; this.ev('jump', { i: f.i, air: true }); }
    }
    if (f.flip) f.flip--;
    if (f.ground && I.y < -0.65 && f.on != null && f.on !== 'main') { f.drop = 14; f.ground = false; f.y -= 0.06; }
    if (f.buf.hit) {
      f.buf.hit = 0; f.canCharge = true;
      const mv = f.ground ? (I.y > 0.55 ? 'up' : I.y < -0.55 ? 'sweep' : 'charge') : (I.y > 0.55 ? 'up' : I.y < -0.55 ? 'stomp' : 'air');
      if (mv === 'charge') { this.to(f, 'charge'); f.charge = 0; } else this.start(f, mv);
      return;
    }
    if (f.buf.snow && !f.snowCd) { f.buf.snow = 0; this.to(f, 'throw'); return; }
    f.state = !f.ground ? (f.vy > 0 ? 'jump' : 'fall') : Math.abs(f.vx) > 0.8 ? 'run' : 'idle';
  }
  to(f, s) { f.state = s; f.st = 0; f.move = null; f.charge = s === 'charge' ? f.charge : 0; }
  start(f, mv) { f.state = 'attack'; f.move = mv; f.st = 0; f.charge = 0; f.hitIds = []; if (mv === 'up' && !f.ground) f.vy = Math.max(f.vy, 5); this.ev('swing', { i: f.i }); }
  fric(f, k = 0.86) { if (f.ground) f.vx *= k; else f.vx *= 0.985; }
  crack(f) { f.shield = 45; f.broke = 95; this.to(f, 'dizzy'); this.ev('crack', { i: f.i, x: f.x, y: f.y }); }

  move(f, calm) {
    if (calm) { f.vx *= 0.8; }
    if (!f.ground) f.vy = Math.max(f.vy - 34 * TICK * (f.stun ? 0.82 : 1), f.in.y < -0.6 && !f.stun ? -19 : -14.5 - (f.move === 'stomp' ? 6 : 0));
    if (f.stun) f.vx *= 0.988;
    const py = f.y; f.x += f.vx * TICK; f.y += f.vy * TICK;
    const S = this.stage, over = (p) => f.x > p.x1 - W * 0.6 && f.x < p.x2 + W * 0.6;
    if (f.ground) { const p = f.on === 'main' ? S.main : S.plats[f.on]; if (!p || !over(p)) { f.ground = false; f.on = null; } else { f.y = p.y; f.vy = 0; } }
    if (!f.ground && f.vy <= 0) {
      const land = (p, id) => {
        if (over(p) && py >= p.y - 0.001 && f.y <= p.y) {
          if (f.stun > 8 && f.vy < -9) { f.y = p.y; f.vy *= -0.55; f.vx *= 0.8; this.ev('bounce', { x: f.x, y: f.y }); return true; }
          f.y = p.y; if (f.vy < -6) this.ev('land', { i: f.i, x: f.x, y: f.y }); f.vy = 0; f.ground = true; f.on = id; f.jumps = 2; f.flip = 0; if (f.state === 'attack' && f.move === 'stomp') { f.st = MOVES.stomp.wind + MOVES.stomp.act; this.ev('land', { i: f.i, x: f.x, y: f.y, big: true }); } return true;
        } return false;
      };
      if (!land(S.main, 'main') && !f.drop) S.plats.some((p, k) => land(p, k));
      // Beginners' help: just missing the edge pops you back up onto it.
      if (!f.ground && !f.stun && f.y < S.main.y && f.y > S.main.y - 1.5) {
        const L = f.x < S.main.x1 && S.main.x1 - f.x < 1.3 && f.in.x > 0.2, R = f.x > S.main.x2 && f.x - S.main.x2 < 1.3 && f.in.x < -0.2;
        if ((L || R) && !f.edgeT) { f.vy = 11.5; f.vx = L ? 4.5 : -4.5; f.edgeT = 50; f.jumps = Math.max(f.jumps, 1); f.inv = Math.max(f.inv, 12); if (f.state === 'attack') this.to(f, 'jump'); this.ev('jump', { i: f.i }); }
      }
    }
    if (f.edgeT) f.edgeT--;
  }
  push() {
    for (const a of this.f) for (const b of this.f) {
      if (b.i <= a.i || a.out || b.out || a.dead || b.dead || !a.ground || !b.ground || Math.abs(a.y - b.y) > 0.8) continue;
      const d = b.x - a.x; if (Math.abs(d) < 1.05) { const s = (d === 0 ? 1 : Math.sign(d)) * 0.05; a.x -= s; b.x += s; }
    }
  }
  hits() {
    for (const a of this.f) {
      if (a.out || a.dead || a.state !== 'attack' || a.stop) continue;
      const m = MOVES[a.move]; if (a.st < m.wind || a.st >= m.wind + m.act) continue;
      const cane = a.power === 'cane', big = a.move === 'smash', ch = big ? 1 + (Math.min(a.charge, FULL) / FULL) * 0.75 : 1;
      const r = m.r * (cane ? 1.55 : 1), hx = a.x + m.ox * a.face * (cane ? 1.4 : 1), hy = a.y + m.oy;
      for (const b of this.f) {
        if (b === a || b.out || b.dead || a.hitIds.includes(b.i)) continue;
        const dx = b.x - hx, dy = Math.max(0, Math.abs(b.y + 0.95 - hy) - 0.7); if (dx * dx + dy * dy > (r + 0.45) ** 2) continue;
        a.hitIds.push(b.i);
        const dir = m.both ? Math.sign(b.x - a.x) || a.face : a.face;
        if (this.hurt(b, { by: a, dmg: m.dmg * ch * (cane ? 1.5 : 1), base: m.base * (big ? 0.8 + ch * 0.3 : 1) * (cane ? 1.2 : 1), grow: m.grow * (big ? 0.85 + ch * 0.2 : 1), ang: a.move === 'stomp' && b.ground ? 60 : m.ang, dir, big: big || cane })) a.stop = big ? 8 : 4;
      }
    }
  }
  hurt(b, h) {
    if (b.inv || b.power === 'star') return false;
    const at = { x: b.x, y: b.y + 1 };
    if (b.state === 'block') { b.shield -= h.dmg * 2.3; b.vx = h.dir * 3.4; b.stop = 3; this.ev('blocked', { i: b.i, ...at }); if (b.shield <= 5) this.crack(b); return true; }
    b.pct = Math.min(999, b.pct + h.dmg); if (h.by) { h.by.dealt += h.dmg; b.last = h.by.i; b.lastT = this.t; }
    const v = (h.base + h.grow * b.pct * 1.35) * this.kb, a = (h.ang * Math.PI) / 180;
    b.vx = Math.cos(a) * v * h.dir * 1.12; b.vy = Math.sin(a) * v; if (b.ground && b.vy > 0) { b.ground = false; b.on = null; }
    b.face = -h.dir || b.face; this.to(b, 'hurt'); b.broke = 0; b.stun = Math.round(9 + v * 1.55); b.stop = Math.min(12, 3 + Math.round(v * 0.35)); b.power = b.power === 'cane' && v > 14 ? null : b.power;
    this.ev('hit', { i: b.i, by: h.by ? h.by.i : -1, dmg: h.dmg, v, big: v > 15, snow: !!h.snow, ...at }); return true;
  }
  throwBall(f) {
    const shots = f.power === 'blizzard' ? [-1.5, 1, 3.8] : [1.5]; f.snowCd = f.power === 'blizzard' ? 16 : 30;
    for (const vy of shots) this.balls.push({ id: this.uid++, by: f.i, x: f.x + f.face * 0.8, y: f.y + 1.25, vx: f.face * (14.5 + Math.abs(f.vx) * 0.25), vy: vy + f.in.y * 6, life: 90, r: f.power === 'blizzard' ? 0.42 : 0.28 });
    this.ev('throw', { i: f.i });
  }
  snow() {
    for (const s of this.balls) {
      const py = s.y; s.life--; s.vy -= 13 * TICK; s.x += s.vx * TICK; s.y += s.vy * TICK;
      for (const b of this.f) {
        if (b.i === s.by || b.out || b.dead || s.life <= 0) continue;
        if (Math.abs(b.x - s.x) < 0.55 + s.r && s.y > b.y - 0.1 && s.y < b.y + 2.1) { const by = this.f[s.by]; if (this.hurt(b, { by, dmg: s.r > 0.3 ? 6 : 4, base: 3.6, grow: 0.035, ang: 32, dir: Math.sign(s.vx), snow: true })) { s.life = 0; this.ev('splat', { x: s.x, y: s.y }); } }
      }
      const m = this.stage.main; if (s.vy < 0 && s.x > m.x1 && s.x < m.x2 && py >= m.y && s.y < m.y + 0.1) { s.life = 0; this.ev('splat', { x: s.x, y: m.y + 0.1 }); }
    }
    this.balls = this.balls.filter((s) => s.life > 0);
  }
  gifts() {
    if (this.presentsEvery > 0 && --this.nextPresent <= 0) {
      this.nextPresent = 60 * this.presentsEvery * (0.75 + this.rnd() * 0.5);
      if (this.presents.length < 3) { const m = this.stage.main; const p = { id: this.uid++, x: m.x1 + 2 + this.rnd() * (m.x2 - m.x1 - 4), y: 12, ground: false, life: 900, kind: POWERS[Math.floor(this.rnd() * POWERS.length)] }; this.presents.push(p); this.ev('present', { x: p.x }); }
    }
    for (const p of this.presents) {
      p.life--; if (!p.ground) { const py = p.y; p.y -= 2.6 * TICK; for (const s of [this.stage.main, ...this.stage.plats]) if (p.x > s.x1 && p.x < s.x2 && py >= s.y && p.y <= s.y) { p.y = s.y; p.ground = true; } }
      for (const f of this.f) if (!f.out && !f.dead && p.life > 0 && !f.stun && Math.abs(f.x - p.x) < 1 && Math.abs(f.y + 0.6 - p.y - 0.4) < 1.3) {
        p.life = 0; if (p.kind === 'cocoa') f.pct = Math.max(0, f.pct - 50); else { f.power = p.kind; f.pt = p.kind === 'star' ? 360 : 540; }
        this.ev('open', { i: f.i, kind: p.kind, x: p.x, y: p.y });
      }
    }
    this.presents = this.presents.filter((p) => p.life > 0);
  }
  edge(f) {
    const b = this.stage.blast; if (f.x > b.l && f.x < b.r && f.y > b.b && (f.y < b.t || !f.stun)) return;
    f.lives--; f.falls++; const by = f.last !== null && this.t - f.lastT < 420 ? this.f[f.last] : null; if (by) by.kos++;
    this.ev('ko', { i: f.i, by: by ? by.i : -1, x: Math.max(b.l, Math.min(b.r, f.x)), y: Math.max(b.b, Math.min(b.t, f.y)), out: f.lives <= 0 });
    f.last = null; f.power = null; f.pct = 0; f.stun = 0; f.stop = 0; f.broke = 0; this.to(f, 'idle');
    if (f.lives <= 0) { f.out = true; f.outAt = this.t; } else f.dead = 80;
  }
  respawn(f) { const m = this.stage.main; f.x = (m.x1 + m.x2) / 2 + (f.i % 2 ? 1 : -1) * (1 + (f.i >> 1) * 1.6); f.y = 8.5; f.vx = 0; f.vy = -1; f.ground = false; f.on = null; f.jumps = 2; f.inv = 130; f.shield = 100; f.buf = { jump: 0, hit: 0, snow: 0 }; this.ev('back', { i: f.i }); }
  finish() {
    const rank = [...this.f].sort((a, b) => (b.lives - a.lives) || (b.outAt - a.outAt) || (b.kos - a.kos) || (a.pct - b.pct));
    this.over = true; this.rank = rank.map((f) => f.i); this.winner = rank[0].i; this.balls = [];
    for (const f of this.f) { f.in = emptyInput(); f.stun = 0; f.stop = 0; f.broke = 0; if (!f.out) this.to(f, f.i === this.winner ? 'win' : 'idle'); } this.ev('over', { i: this.winner });
  }

  // ---- the computer players ----
  think(f) {
    const I = { ...emptyInput() }, S = this.stage, m = S.main, lvl = f.cpu, a = f.ai; a.t--;
    const foes = this.f.filter((o) => o !== f && !o.out && !o.dead); if (!foes.length) { f.in = I; return; }
    const off = f.x < m.x1 - 0.2 || f.x > m.x2 + 0.2;
    if (off || (f.y < m.y && !f.ground)) {
      I.x = f.x < 0 ? 1 : -1; if (f.vy < -2 && (f.y < m.y + 1.2) && !f.prev.jump) I.jump = true; f.in = I; return;
    }
    if (a.t <= 0) {
      a.t = [0, 44, 24, 13][lvl] + Math.floor(this.rnd() * 14); a.r = this.rnd(); a.r2 = this.rnd();
      foes.sort((p, q) => Math.hypot(p.x - f.x, (p.y - f.y) * 1.4) - Math.hypot(q.x - f.x, (q.y - f.y) * 1.4));
      a.foe = (a.r2 < 0.7 ? foes[0] : foes[Math.floor(this.rnd() * foes.length)]).i;
      const g = this.presents.find((p) => p.y < 5 && Math.abs(p.x - f.x) < 9); a.gift = g && a.r < 0.65 ? g.id : 0;
    }
    const foe = this.f[a.foe]; const gift = this.presents.find((p) => p.id === a.gift);
    const tgt = gift || (foe && !foe.out && !foe.dead ? foe : foes[0]); const dx = tgt.x - f.x, dy = tgt.y - f.y, ad = Math.abs(dx);
    if (f.state === 'charge') { I.hit = f.charge < (a.r < 0.5 ? 14 : 34); I.x = Math.sign(dx) * 0.5; f.in = I; return; }
    if (gift) { if (ad > 0.4) I.x = Math.sign(dx); } else {
      if (ad > 1.5) I.x = Math.sign(dx) * (lvl === 1 ? 0.7 : 1);
      const near = ad < 1.9 && Math.abs(dy) < 1.4;
      if (near && a.t % [1, 20, 11, 7][lvl] === 0 && !f.prev.hit) {
        I.hit = true; I.x = Math.sign(dx) * 0.6; if (a.r < 0.2) { I.y = 1; I.x = 0; } else if (a.r < 0.35) { I.y = -1; I.x = 0; } else if (!f.ground && dy < -0.5) I.y = -1;
      } else if (ad < 1.8 && dy > 1.3 && dy < 3 && a.t % 12 === 0 && !f.prev.hit) { I.hit = true; I.y = 1; } else if (ad > 3.5 && ad < 9 && Math.abs(dy) < 1.2 && a.r < 0.45 && a.t % 9 === 0) { I.snow = true; I.x = Math.sign(dx) * 0.4; } else if (near && foe && foe.state === 'charge' && a.r2 < 0.2 * lvl) I.block = true;
    }
    if (dy > 1.6 && ad < 4.5 && !f.prev.jump && (f.ground || f.vy < -1) && a.t % 6 === 0) I.jump = true;
    if (dy < -1.6 && f.ground && f.on !== 'main' && ad < 3) I.y = -1;
    if (f.ground && f.on === 'main' && ((f.x + I.x > m.x2 - 0.3 && I.x > 0) || (f.x + I.x < m.x1 + 0.3 && I.x < 0))) I.x = 0;
    f.in = I;
  }
}
