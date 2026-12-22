// The Fight Before Christmas: a tiny server with nothing to install.
// It shows the game on this computer and passes button presses from phones on the same Wi-Fi.
// Photos never leave this computer: they are saved in ./my-family and nowhere else.
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { exec, execFile } = require('child_process');

const PUBLIC = path.join(__dirname, 'public');
const DATA = process.env.FAMILY_DIR || path.join(__dirname, 'my-family');
const SAVE = path.join(DATA, 'family.json');
const FIRST_PORT = Number(process.env.PORT) || 2512;
const PHOTO = /\.(jpe?g|png|webp|heic|heif)$/i;
const MAX_MSG = 6 * 1024 * 1024;
const MAX_SAVE = 40 * 1024 * 1024;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

// Phones need this code, which is inside the QR code. A stranger on the Wi-Fi can't just wander in.
const ROOM = crypto.randomBytes(4).toString('hex');
let port = FIRST_PORT;
let host = null; // the big screen
const pads = new Map(); // id -> socket

const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '');

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.')) continue;
      let score = 0;
      if (a.address.startsWith('192.168.')) score += 3;
      else if (a.address.startsWith('10.')) score += 2;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(a.address)) score += 1;
      if (/^(en|eth|wl|wi-?fi|ethernet)/i.test(name)) score += 4;
      if (/(utun|tun|tap|vpn|docker|vmnet|vbox|virtual|vethernet|bridge|tailscale|zt)/i.test(name)) score -= 8;
      out.push({ address: a.address, score });
    }
  }
  return out.sort((a, b) => b.score - a.score).map((a) => a.address);
}

function readBody(req, limit) {
  return new Promise((ok, no) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { no(new Error('too big')); req.destroy(); } else parts.push(c); });
    req.on('end', () => ok(Buffer.concat(parts)));
    req.on('error', no);
  });
}

const server = http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body); };
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { return send(400, 'bad'); }

  if (url.pathname.startsWith('/api/')) {
    if (!isLocal(req)) return send(403, '{}');
    if (url.pathname === '/api/info') return send(200, JSON.stringify({ app: 'family-video-game', room: ROOM, port, addresses: lanAddresses() }));
    if (url.pathname === '/api/family') {
      if (req.method === 'GET') { try { return send(200, fs.readFileSync(SAVE)); } catch { return send(200, 'null'); } }
      const origin = req.headers.origin;
      if (origin && origin !== `http://${req.headers.host}`) return send(403, '{}');
      if (req.method === 'POST') {
        try {
          const body = await readBody(req, MAX_SAVE);
          JSON.parse(body);
          fs.mkdirSync(DATA, { recursive: true });
          fs.writeFileSync(SAVE + '.tmp', body); fs.renameSync(SAVE + '.tmp', SAVE);
          return send(200, '{"ok":true}');
        } catch (e) { return send(400, JSON.stringify({ error: String(e.message) })); }
      }
      if (req.method === 'DELETE') { try { fs.rmSync(SAVE, { force: true }); } catch {} return send(200, '{"ok":true}'); }
    }
    // Photos put into my-family (Claude does this) are picked up on their own. people.json says who is where in them.
    if (url.pathname === '/api/people') {
      const at = (f) => { try { return fs.statSync(path.join(DATA, f)).mtimeMs; } catch { return 0; } };
      let photos = [], people = []; try { photos = fs.readdirSync(DATA).filter((f) => PHOTO.test(f)).sort((a, b) => at(b) - at(a)); } catch {}
      try { const p = JSON.parse(fs.readFileSync(path.join(DATA, 'people.json'), 'utf8')); if (Array.isArray(p)) people = p; } catch {}
      return send(200, JSON.stringify({ fresh: photos.length > 0 && Math.max(at('people.json'), ...photos.map(at)) > at('family.json'), photos, people }));
    }
    if (url.pathname === '/api/photo') {
      const f = path.join(DATA, path.basename(url.searchParams.get('f') || '')); if (!PHOTO.test(f)) return send(404, '{}');
      if (/hei[cf]$/i.test(f)) return heic(f, send);
      try { return send(200, fs.readFileSync(f), TYPES[path.extname(f).toLowerCase()] || 'image/jpeg'); } catch { return send(404, '{}'); }
    }
    // iPhone photos (HEIC) don't open in every browser, so a Mac converts them here.
    if (url.pathname === '/api/heic' && req.method === 'POST') {
      const origin = req.headers.origin; if (origin && origin !== `http://${req.headers.host}`) return send(403, '{}');
      try { const tmp = path.join(os.tmpdir(), `family-${crypto.randomBytes(6).toString('hex')}.heic`); fs.writeFileSync(tmp, await readBody(req, MAX_SAVE)); return heic(tmp, send, true); } catch { return send(400, '{}'); }
    }
    return send(404, '{}');
  }

  let p = decodeURIComponentSafe(url.pathname);
  if (p === '/') p = isLocal(req) ? '/index.html' : '/pad.html';
  if (p === '/play') p = '/pad.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) return send(404, 'Not found', 'text/plain');
  fs.readFile(file, (err, data) => {
    if (err) return send(404, 'Not found', 'text/plain');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': p.startsWith('/vendor/') ? 'max-age=86400' : 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  });
});
function heic(file, send, remove) {
  const out = path.join(os.tmpdir(), `family-${crypto.randomBytes(6).toString('hex')}.jpg`);
  const done = (err) => { let d = null; try { d = fs.readFileSync(out); } catch {} fs.rmSync(out, { force: true }); if (remove) fs.rmSync(file, { force: true }); if (err || !d) send(415, '{}'); else send(200, d, 'image/jpeg'); };
  if (process.platform !== 'darwin') return done(true);
  execFile('/usr/bin/sips', ['-s', 'format', 'jpeg', file, '--out', out], done);
}
function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch { return '/404'; } }

// ---- WebSockets, by hand, so there is nothing to install ----
function wrap(sock) {
  const ws = { sock, alive: true, onmessage: null, onclose: null, closed: false };
  let buf = Buffer.alloc(0); let parts = []; let partLen = 0;
  const frame = (op, data) => {
    const n = data.length; let h;
    if (n < 126) h = Buffer.from([0x80 | op, n]);
    else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
    if (!ws.closed && sock.writable) sock.write(Buffer.concat([h, data]));
  };
  ws.send = (s) => frame(1, Buffer.from(s));
  ws.ping = () => frame(9, Buffer.alloc(0));
  ws.close = () => { if (ws.closed) return; ws.closed = true; sock.destroy(); if (ws.onclose) ws.onclose(); };
  sock.on('data', (chunk) => {
    ws.alive = true;
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    while (buf.length >= 2) {
      const fin = buf[0] & 0x80; const op = buf[0] & 15; const masked = buf[1] & 0x80;
      let len = buf[1] & 127; let o = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); o = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); o = 10; }
      if (!masked || len > MAX_MSG) return ws.close();
      if (buf.length < o + 4 + len) return;
      const mask = buf.subarray(o, o + 4); const data = Buffer.from(buf.subarray(o + 4, o + 4 + len));
      for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(o + 4 + len);
      if (op === 8) return ws.close();
      if (op === 9) { frame(10, data); continue; }
      if (op === 10) continue;
      parts.push(data); partLen += len;
      if (partLen > MAX_MSG) return ws.close();
      if (fin) { const msg = Buffer.concat(parts).toString('utf8'); parts = []; partLen = 0; if (ws.onmessage) ws.onmessage(msg); }
    }
  });
  sock.on('close', () => { if (!ws.closed) { ws.closed = true; if (ws.onclose) ws.onclose(); } });
  sock.on('error', () => ws.close());
  return ws;
}

const toHost = (o) => { if (host) host.send(JSON.stringify(o)); };

server.on('upgrade', (req, sock) => {
  let url; try { url = new URL(req.url, 'http://x'); } catch { return sock.destroy(); }
  const origin = req.headers.origin;
  const key = req.headers['sec-websocket-key'];
  if (!key || (origin && origin !== `http://${req.headers.host}`)) return sock.destroy();
  const asHost = url.pathname === '/host';
  if (asHost ? !isLocal(req) : (url.pathname !== '/pad' || url.searchParams.get('room') !== ROOM)) {
    sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return;
  }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sock.setNoDelay(true);
  const ws = wrap(sock);

  if (asHost) {
    if (host) { host.send('{"t":"replaced"}'); const old = host; host = null; setTimeout(() => old.close(), 50); }
    host = ws;
    for (const id of pads.keys()) toHost({ t: 'join', id });
    ws.onmessage = (m) => {
      let o; try { o = JSON.parse(m); } catch { return; }
      if (o.to === '*') for (const p of pads.values()) p.send(JSON.stringify(o.m));
      else if (pads.has(o.to)) pads.get(o.to).send(JSON.stringify(o.m));
    };
    ws.onclose = () => { if (host === ws) { host = null; for (const p of pads.values()) p.send('{"t":"nohost"}'); } };
    return;
  }

  const id = String(url.searchParams.get('id') || '').replace(/[^a-z0-9]/gi, '').slice(0, 24);
  if (!id || (!pads.has(id) && pads.size >= 24)) return ws.close();
  const old = pads.get(id); pads.set(id, ws); if (old) old.close();
  if (host) toHost({ t: 'join', id }); else ws.send('{"t":"nohost"}');
  ws.onmessage = (m) => { let o; try { o = JSON.parse(m); } catch { return; } if (o && typeof o === 'object') { o.id = id; toHost(o); } };
  ws.onclose = () => { if (pads.get(id) === ws) { pads.delete(id); toHost({ t: 'leave', id }); } };
});

setInterval(() => {
  for (const ws of [host, ...pads.values()]) { if (!ws) continue; if (!ws.alive) { ws.close(); continue; } ws.alive = false; ws.ping(); }
}, 8000).unref();

function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  const cmd = process.platform === 'darwin' ? `open "${url}"` : process.platform === 'win32' ? `start "" "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

let tries = 0;
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && tries < 20) {
    // Already running? Then just open it again.
    http.get({ host: 'localhost', port, path: '/api/info', timeout: 800 }, (r) => {
      let s = ''; r.on('data', (d) => { s += d; }); r.on('end', () => {
        if (s.includes('"family-video-game"')) { console.log(`\n  The game is already running. Opening http://localhost:${port}\n`); openBrowser(`http://localhost:${port}`); setTimeout(() => process.exit(0), 600); } else next();
      });
    }).on('error', next).on('timeout', function () { this.destroy(); });
    return;
  }
  console.error(e.message); process.exit(1);
});
let moving = false;
function next() { if (moving) return; moving = true; setTimeout(() => { moving = false; tries += 1; port += 1; server.listen(port); }, 20); }

server.on('listening', () => {
  const url = `http://localhost:${port}`;
  console.log(`\n  THE FIGHT BEFORE CHRISTMAS\n\n  Your game is open at ${url}\n  Leave this window open while you play. Close it to stop.\n`);
  openBrowser(url);
});
server.listen(port);
