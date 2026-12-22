// All sound is made here in the browser: bells, thumps and three very old carols nobody owns.
let ac, out, bus, timer, nextT = 0, step = 0, song = null, on = true;
const N = (n) => 440 * 2 ** ((n - 69) / 12), P = { c: 60, d: 62, e: 64, f: 65, g: 67, a: 69, b: 71, C: 72, D: 74, E: 76, F: 77, G: 79, '#': 66, S: 78 };
const parse = (s) => s.trim().split(/\s+/).flatMap((w) => { const len = +w.slice(1) || 1; return [{ n: P[w[0]] ?? null }, ...Array(len - 1).fill(null)]; });
const SONGS = [
  { bpm: 196, tune: parse('E1 E1 E2 E1 E1 E2 E1 G1 C1 D1 E4 F1 F1 F1 F1 F1 E1 E2 E1 D1 D1 E1 D2 G2 E1 E1 E2 E1 E1 E2 E1 G1 C1 D1 E4 F1 F1 F1 F1 F1 E1 E2 G1 G1 F1 D1 C4'), bass: 'C C C C F C D G C C C C F C G C' },
  { bpm: 208, tune: parse('G2 -1 F1 E2 D2 C2 D2 E2 C2 D1 E1 F1 D1 E2 -1 D1 C2 b2 C4 G2 -1 F1 E2 D2 C2 D2 E2 C2 D1 E1 F1 D1 E2 -1 D1 C2 b2 C4').map((x) => x), bass: 'C C C C G C G C C C C C G C G C' },
];
const ROOT = { C: 48, F: 53, G: 55, D: 50 };
export function wake() { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createDynamicsCompressor(); out.connect(ac.destination); bus = ac.createGain(); bus.gain.value = 0.2; bus.connect(out); } if (ac.state === 'suspended') ac.resume(); }
function tone(f, t, d, { type = 'sine', v = 0.3, to = f, dest = out, a = 0.004 } = {}) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(dest); o.start(t); o.stop(t + d + 0.05); }
let nb; function noise(t, d, { v = 0.3, f = 1500, q = 0.8, type = 'bandpass', dest = out } = {}) { if (!nb) { nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const x = nb.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1; } const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nb; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(b).connect(g).connect(dest); s.start(t, Math.random() * 0.5, d + 0.05); }
const bell = (n, t, v = 0.3, dest = bus) => { const f = N(n); tone(f, t, 0.9, { v, dest }); tone(f * 2, t, 0.5, { v: v * 0.35, dest }); tone(f * 4.07, t, 0.18, { v: v * 0.2, dest }); };
export function music(i) { stopMusic(); if (!ac || !on || i === null) return; song = SONGS[i % SONGS.length]; step = 0; nextT = ac.currentTime + 0.1; timer = setInterval(() => { while (nextT < ac.currentTime + 0.25) { const s = song, q = 60 / s.bpm, n = s.tune[step % s.tune.length], bar = Math.floor(step / 4), roots = s.bass.split(' '), r = ROOT[roots[bar % roots.length]]; if (n && n.n) { bell(n.n + 12, nextT, 0.3); tone(N(n.n), nextT, q * 1.4, { type: 'triangle', v: 0.13, dest: bus }); } if (step % 2 === 0) tone(N(step % 4 ? r - 5 : r) / 2, nextT, q * 1.3, { type: 'triangle', v: 0.5, dest: bus }); else for (const k of [0, 4, 7]) tone(N(r + 12 + k), nextT, q * 0.6, { type: 'square', v: 0.028, dest: bus }); noise(nextT, 0.07, { v: step % 2 ? 0.09 : 0.18, f: 7800, q: 3, dest: bus }); nextT += q; step++; } }, 60); }
export function stopMusic() { clearInterval(timer); timer = null; }
export function setMusic(v) { on = v; if (!v) stopMusic(); }
export function play(name, k = 1) {
  if (!ac || ac.state !== 'running') return; const t = ac.currentTime;
  if (name === 'hit') { const v = Math.min(0.75, 0.28 + k * 0.025); tone(190 - Math.min(80, k * 3), t, 0.16 + k * 0.006, { to: 45, v }); noise(t, 0.07 + k * 0.004, { v: v * 0.8, f: 1900 }); if (k > 15) { tone(75, t, 0.5, { to: 28, v: 0.7 }); noise(t, 0.25, { v: 0.35, f: 700 }); } }
  else if (name === 'splat') noise(t, 0.13, { v: 0.4, f: 900, type: 'lowpass' }); else if (name === 'jump') tone(k > 1 ? 430 : 300, t, 0.13, { to: k > 1 ? 820 : 600, v: 0.1, type: 'triangle' });
  else if (name === 'block') tone(720, t, 0.12, { to: 500, v: 0.16, type: 'triangle' }); else if (name === 'crack') { [900, 700, 520, 400].forEach((f, i) => tone(f, t + i * 0.05, 0.16, { v: 0.2, type: 'square' })); }
  else if (name === 'ko') { tone(120, t, 0.8, { to: 26, v: 0.8 }); noise(t, 0.6, { v: 0.5, f: 420, type: 'lowpass' }); [88, 84, 79, 76].forEach((n, i) => bell(n, t + 0.08 + i * 0.07, 0.22, out)); }
  else if (name === 'open') [76, 79, 84, 88].forEach((n, i) => bell(n, t + i * 0.06, 0.2, out)); else if (name === 'count') bell(72, t, 0.4, out); else if (name === 'go') [72, 76, 79, 84].forEach((n) => bell(n, t, 0.24, out)); else if (name === 'pick') { bell(79, t, 0.2, out); bell(84, t + 0.08, 0.2, out); }
  else if (name === 'win') [72, 76, 79, 84, 79, 84, 88].forEach((n, i) => bell(n, t + i * 0.12, 0.28, out)); else if (name === 'land') noise(t, 0.06, { v: 0.08, f: 500, type: 'lowpass' });
}
