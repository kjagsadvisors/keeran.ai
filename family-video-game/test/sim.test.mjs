import test from 'node:test'; import assert from 'node:assert/strict';
import { Sim, STAGES, emptyInput } from '../public/sim.js';
const two = (o = {}) => { const s = new Sim({ fighters: [{ name: 'A' }, { name: 'B' }], presentsEvery: 0, ...o }); s.countdown = 0; return s; };
const run = (s, n, inp = {}) => { for (let i = 0; i < n; i++) { for (const k in inp) s.setInput(+k, inp[k]); s.step(); } };
const close = (s) => { s.f[0].x = -1; s.f[1].x = 0.4; s.f[0].face = 1; };

test('a tap punches, and damage goes up', () => { const s = two(); close(s); run(s, 2, { 0: { hit: true } }); run(s, 40, { 0: {} }); assert.ok(s.f[1].pct > 0); assert.ok(s.f[1].x > 0.4); });
test('holding hits harder than tapping', () => { const go = (n) => { const s = two(); close(s); run(s, n, { 0: { hit: true } }); run(s, 30, { 0: {} }); return s.f[1].pct; }; assert.ok(go(50) > go(2) * 2); });
test('the same hit sends a hurt player further', () => { const go = (p) => { const s = two(); close(s); s.f[1].pct = p; run(s, 2, { 0: { hit: true } }); let v = 0; for (let i = 0; i < 20; i++) { run(s, 1, { 0: {} }); v = Math.max(v, Math.abs(s.f[1].vx)); } return v; }; assert.ok(go(120) > go(0) * 1.5); });
test('blocking stops damage', () => { const s = two(); close(s); run(s, 3, { 1: { block: true } }); run(s, 2, { 0: { hit: true }, 1: { block: true } }); run(s, 15, { 0: {}, 1: { block: true } }); assert.equal(s.f[1].pct, 0); });
test('walking off and doing nothing loses a life, then you come back', () => { const s = two(); s.f[0].x = -9; let ko = false; for (let i = 0; i < 400 && !ko; i++) { run(s, 1, { 0: { x: -1 } }); ko = s.events.some((e) => e.type === 'ko'); } assert.ok(ko); assert.equal(s.f[0].lives, 2); run(s, 100, { 0: {} }); assert.equal(s.f[0].dead, 0); });
test('three jumps get you back from off stage', () => { const s = two(); const f = s.f[0]; f.x = -14; f.y = 1; f.ground = false; for (let i = 0; i < 200 && !f.ground; i++) run(s, 1, { 0: { x: 1, jump: i % 20 < 4 && f.vy < 0 } }); assert.ok(f.ground); assert.equal(f.lives, 3); });
test('down drops through a platform but not the main floor', () => { const s = two(); const f = s.f[0]; const p = s.stage.plats[0]; Object.assign(f, { x: (p.x1 + p.x2) / 2, y: p.y, on: 0, ground: true }); run(s, 60, { 0: { y: -1 } }); assert.equal(f.y, 0); run(s, 60, { 0: { y: -1 } }); assert.equal(f.y, 0); });
test('losing every life ends the match', () => { const s = two(); s.f[1].lives = 1; s.f[1].x = 30; s.f[1].ground = false; run(s, 2); assert.ok(s.over); assert.equal(s.winner, 0); });
test('time running out ends the match', () => { const s = two({ minutes: 0.05 }); run(s, 200); assert.ok(s.over); });
for (const stage of Object.keys(STAGES)) for (const n of [2, 4, 8]) test(`computer players finish a real match: ${stage}, ${n} players`, () => {
  let kos = 0, hits = 0, self = 0, ticks = 0;
  for (let seed = 1; seed <= 6; seed++) { const s = new Sim({ stage, seed: seed * 977, fighters: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, cpu: 2 })) });
    while (!s.over && ticks < 1e6) { s.step(); ticks++; for (const e of s.events) { if (e.type === 'ko') { kos++; if (e.by < 0) self++; } if (e.type === 'hit') hits++; } s.events.length = 0; for (const f of s.f) assert.ok(Number.isFinite(f.x + f.y + f.vx + f.vy + f.pct)); }
    assert.ok(s.over); }
  console.log(`  ${stage} x${n}: avg ${(ticks / 6 / 60).toFixed(0)}s, ${(kos / 6).toFixed(1)} KOs (${self} fell on their own), ${(hits / 6).toFixed(0)} hits`); assert.ok(kos >= 6); assert.ok(self / kos < 0.3); });
