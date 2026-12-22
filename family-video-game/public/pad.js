// The phone. It only sends stick and buttons, and shows what the big screen tells it.
const $ = (id) => document.getElementById(id), room = new URLSearchParams(location.search).get('room') || '';
let id; try { id = localStorage.getItem('pad'); if (!id) { id = Math.random().toString(36).slice(2, 12); localStorage.setItem('pad', id); } } catch { id = Math.random().toString(36).slice(2, 12); }
let ws, me = null, view = 'say', lobby = null, tries = 0;
const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const show = (v) => { view = v; for (const k of ['pick', 'pad', 'say']) $(k).hidden = k !== v; reset(); };
function say(a, b, btn) { $('say').textContent = a; if (b) { const s = document.createElement('small'); s.textContent = b; $('say').append(s); } if (btn) { const q = document.createElement('button'); q.className = 'b'; q.textContent = btn[0]; q.onclick = btn[1]; $('say').append(q); } show('say'); }
function connect() {
  if (!room) return say('Scan the code on the TV', 'Point your camera at the square code on the big screen.');
  const s = (ws = new WebSocket(`ws://${location.host}/pad?room=${room}&id=${id}`));
  s.onopen = () => { tries = 0; send({ t: 'hello' }); }; s.onclose = () => { if (ws !== s) return; tries++; if (tries > 1) say('Finding the game…', tries > 3 ? 'Still looking. If the game was restarted, scan the code on the TV again.' : ''); setTimeout(connect, Math.min(3000, 400 * tries)); };
  s.onmessage = (e) => { const m = JSON.parse(e.data);
    if (m.t === 'nohost') say('Waiting for the big screen…'); else if (m.t === 'lobby') { lobby = m; me = m.you; document.documentElement.style.setProperty('--c', '#0f3b2a'); grid(); if (view !== 'pick') show('pick'); }
    else if (m.t === 'fight') { document.documentElement.style.setProperty('--c', m.color); $('top').replaceChildren(Object.assign(new Image(), { src: m.face }), document.createTextNode(m.name)); $('top').dataset.n = m.name; show('pad'); }
    else if (m.t === 'watch') say('You\'re in the next one'); else if (m.t === 'buzz') { if (navigator.vibrate) navigator.vibrate(m.ms); } else if (m.t === 'stat') { const t = $('top').lastChild; if (t) t.textContent = m.out ? 'Out!' : `${m.pct}%  ·  ${'♥'.repeat(m.lives)}`; } else if (m.t === 'over') say(m.won ? 'You won!' : `${m.name} won`, '', ['Play again', () => send({ t: 'again' })]);
    else if (m.t === 'note') { alert(m.text); } };
}
function grid() {
  const taken = new Set(lobby.taken); $('grid').replaceChildren(...lobby.people.map((p) => { const b = document.createElement('button'); b.append(Object.assign(new Image(), { src: p.face, alt: '' }), document.createTextNode(p.name)); if (p.id === me) b.className = 'me'; else if (taken.has(p.id)) { b.className = 'no'; b.disabled = true; } b.onclick = () => send({ t: 'pick', who: p.id }); return b; })); $('start').hidden = !me;
}
$('start').onclick = () => send({ t: 'start' });
$('selfie').onclick = () => $('cam').click();
$('cam').onchange = async () => { const f = $('cam').files[0]; $('cam').value = ''; if (!f) return; const url = URL.createObjectURL(f), i = new Image(); i.onerror = () => alert('That photo didn\'t open. Try another one.'); i.onload = () => { const k = Math.min(1, 1200 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(url); const name = (prompt('What\'s your name?') || '').trim(); send({ t: 'selfie', name, img: c.toDataURL('image/jpeg', 0.85) }); }; i.src = url; };
// ---- controls ----
const st = { x: 0, y: 0, b: 0 }, BIT = { jump: 1, hit: 2, snow: 4, block: 8 }; let last = '', sid = null, ox = 0, oy = 0; const held = new Map();
const push = () => { const k = `${st.x.toFixed(2)},${st.y.toFixed(2)},${st.b}`; if (k !== last) { last = k; send({ t: 'in', x: +st.x.toFixed(2), y: +st.y.toFixed(2), b: st.b }); } };
function home() { const r = $('stick').getBoundingClientRect(); $('base').style.left = `${r.width * 0.5}px`; $('base').style.top = `${r.height * 0.62}px`; }
function reset() { st.x = st.y = st.b = 0; sid = null; held.clear(); $('nub').style.transform = ''; for (const k in BIT) $(k).classList.remove('on'); push(); home(); }
function stick(e) { const R = 56; let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy); if (d > R) { ox += dx * (1 - R / d); oy += dy * (1 - R / d); dx *= R / d; dy *= R / d; $('base').style.left = `${ox}px`; $('base').style.top = `${oy}px`; } $('nub').style.transform = `translate(${dx}px,${dy}px)`; st.x = Math.abs(dx) < 9 ? 0 : dx / R; st.y = Math.abs(dy) < 12 ? 0 : -dy / R; push(); }
$('stick').addEventListener('pointerdown', (e) => { if (sid !== null) return; sid = e.pointerId; $('stick').setPointerCapture(sid); ox = Math.max(70, e.clientX); oy = e.clientY; $('base').style.left = `${ox}px`; $('base').style.top = `${oy}px`; stick(e); });
$('stick').addEventListener('pointermove', (e) => { if (e.pointerId === sid) stick(e); });
for (const n of ['pointerup', 'pointercancel']) $('stick').addEventListener(n, (e) => { if (e.pointerId !== sid) return; sid = null; st.x = st.y = 0; $('nub').style.transform = ''; home(); push(); });
// Thumbs are sloppy: the nearest button counts, and you can slide from one to the next.
const near = (e) => { let best = null, bd = 1e9; for (const k in BIT) { const r = $(k).getBoundingClientRect(), d = Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) / r.width; if (d < bd) { bd = d; best = k; } } return bd < 1.1 ? best : null; };
const sync = () => { st.b = 0; for (const k in BIT) { const on = [...held.values()].includes(k); $(k).classList.toggle('on', on); if (on) st.b |= BIT[k]; } push(); };
$('btns').addEventListener('pointerdown', (e) => { const k = near(e); if (!k) return; $('btns').setPointerCapture(e.pointerId); held.set(e.pointerId, k); if (navigator.vibrate) navigator.vibrate(8); sync(); }); $('btns').addEventListener('pointermove', (e) => { if (!held.has(e.pointerId)) return; const k = near(e); if (k && k !== held.get(e.pointerId)) { held.set(e.pointerId, k); sync(); } }); for (const n of ['pointerup', 'pointercancel']) $('btns').addEventListener(n, (e) => { held.delete(e.pointerId); sync(); });
addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('resize', home); addEventListener('blur', reset); document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); else if (ws && ws.readyState > 1) connect(); }); document.addEventListener('touchmove', (e) => { if (view === 'pad') e.preventDefault(); }, { passive: false });
say('Finding the game…'); connect();
