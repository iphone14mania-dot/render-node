// Gate lokal yang dipasang di depan supergateway.
//
// Kenapa ada: UI klien MCP menembak `initialize` TANPA API key dulu (buat ngetes
// URL-nya), baru menampilkan tombol "Add Server". supergateway menolak semua
// request tanpa key, jadi card-nya mati sebelum key sempat dipakai. Gate ini:
//
//   - meneruskan apa pun ke supergateway dengan header yang benar,
//   - membolehkan `initialize` (dan notifikasi/ping) tanpa key, TANPA membuka
//     jalan buat `tools/*` — itu tetap wajib key,
//   - menerima key dari `Authorization` (pakai atau tanpa "Bearer"),
//     `X-API-Key`, atau `?key=`,
//   - menambahkan `Authorization: Bearer <MCP_KEY>` ke supergateway, jadi
//     apiKey di servers.json tetap berlaku,
//   - tidak pernah mati karena satu request aneh: error di-log ke stdout dan
//     prosesnya lanjut (plus satu percobaan ulang kalau upstream putus).
//
// Jalankan: MCP_KEY=<key> node edge/gate.mjs
// Env lain: PORT (default 8788), UPSTREAM (default http://127.0.0.1:8787/render/mcp)

import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, normalize, sep } from 'node:path';

const UPSTREAM = process.env.UPSTREAM || 'http://127.0.0.1:8787/render/mcp';
const HEALTH = process.env.HEALTH || 'http://127.0.0.1:8787/healthz';
const PORT = Number(process.env.PORT || 8788);
const KEY = (process.env.MCP_KEY || '').trim();

// Hasil render disajikan di /files/<nama> supaya bisa ditarik dari HP.
const OUT = process.env.OUT || join(homedir(), 'render-node', 'out');

// Method JSON-RPC yang boleh lewat tanpa key. Sengaja tidak ada `tools/call`,
// `tools/list`, `resources/*`, `prompts/*`, `logging/*`.
//
// `server/discover` wajib ikut: klien MCP versi baru memanggilnya lebih dulu
// (protokol 2026-07-28), sama seperti `initialize`, sebelum key dipakai.
const OPEN_METHODS = new Set([
  'initialize',
  'notifications/initialized',
  'server/discover',
  'ping',
]);

const log = (...parts) => {
  try {
    console.log(new Date().toISOString(), ...parts);
  } catch {
    // logging tidak boleh pernah menjatuhkan proses
  }
};

process.on('uncaughtException', (error) => log('UNCAUGHT', error?.stack || String(error)));
process.on('unhandledRejection', (error) => log('UNHANDLED', error?.stack || String(error)));

if (!KEY) {
  log('MCP_KEY kosong: gate butuh key, kalau tidak semua request jadi terbuka.');
  process.exit(1);
}

const isAuthed = (req) => {
  const url = new URL(req.url || '/', 'http://gate');
  const header = String(req.headers['authorization'] || req.headers['x-api-key'] || '');
  return [url.searchParams.get('key'), header, header.replace(/^Bearer\s+/i, '').trim()].some(
    (value) => value && value.trim() === KEY,
  );
};

const reply = (res, status, message) => {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }));
};

// Menyajikan satu file hasil render dari OUT, dengan dukungan Range
// (biar bisa di-stream dan di-download dari HP).
const sendFile = (req, res, name) => {
  const file = normalize(join(OUT, name));
  if (!file.startsWith(normalize(OUT) + sep)) return reply(res, 403, 'Forbidden');

  let size = 0;
  try {
    size = statSync(file).size;
  } catch {
    return reply(res, 404, `File tidak ada: ${name}`);
  }

  const type = file.endsWith('.mp4')
    ? 'video/mp4'
    : file.endsWith('.png')
      ? 'image/png'
      : file.endsWith('.jpg') || file.endsWith('.jpeg')
        ? 'image/jpeg'
        : 'application/octet-stream';

  const range = req.headers.range;
  if (range) {
    const [from, to] = String(range).replace('bytes=', '').split('-');
    const start = Number(from || 0);
    const end = to ? Number(to) : size - 1;
    res.writeHead(206, {
      'content-type': type,
      'content-range': `bytes ${start}-${end}/${size}`,
      'accept-ranges': 'bytes',
      'content-length': end - start + 1,
    });
    createReadStream(file, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'content-type': type,
    'content-length': size,
    'accept-ranges': 'bytes',
  });
  createReadStream(file).pipe(res);
};

// Header hop-by-hop tidak boleh diteruskan.
const HOP = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
]);

const forwardHeaders = (req) => {
  const headers = {};
  for (const [name, value] of Object.entries(req.headers)) {
    if (HOP.has(name) || value === undefined) continue;
    headers[name] = value;
  }
  // Semua header `mcp-*` (mcp-method, mcp-name, mcp-session-id,
  // mcp-protocol-version) harus ikut apa adanya: protokol 2026-07-28 memakai
  // `mcp-method`, dan supergateway menolak dengan -32020 kalau hilang/beda.
  headers.authorization = `Bearer ${KEY}`;
  if (!headers.accept) headers.accept = 'application/json, text/event-stream';
  if (!headers['content-type'] && req.method !== 'GET' && req.method !== 'HEAD') {
    headers['content-type'] = 'application/json';
  }
  return headers;
};

const handle = async (req, res, body) => {
  let method = '';
  try {
    method = JSON.parse(body.toString('utf8') || '{}')?.method || '';
  } catch {
    method = '';
  }

  const path = new URL(req.url || '/', 'http://gate').pathname;
  const target = path === '/healthz' ? HEALTH : UPSTREAM;

  const authed = isAuthed(req);
  log(req.method, path, method || '-', authed ? 'key' : 'nokey', `${body.length}B`);

  if (path.startsWith('/files/')) {
    if (!authed) return reply(res, 401, 'Unauthorized: API key hilang atau salah.');
    return sendFile(req, res, decodeURIComponent(path.slice('/files/'.length)));
  }

  if (target === UPSTREAM && !authed && !OPEN_METHODS.has(method)) {
    return reply(res, 401, 'Unauthorized: API key hilang atau salah.');
  }

  const headers = forwardHeaders(req);
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && body.length > 0;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const upstream = await fetch(target, {
        method: req.method,
        headers,
        body: hasBody ? body : undefined,
      });

      const out = { 'cache-control': 'no-cache' };
      for (const [name, value] of upstream.headers) {
        // fetch sudah membuka kompresi, jadi header itu tidak boleh ikut.
        if (name === 'content-length' || name === 'content-encoding' || name === 'transfer-encoding') {
          continue;
        }
        out[name] = value;
      }
      const type = upstream.headers.get('content-type');
      if (type) out['content-type'] = type;
      const session = upstream.headers.get('mcp-session-id');
      if (session) out['mcp-session-id'] = session;

      log('up ->', upstream.status, type || '-');
      res.writeHead(upstream.status, out);

      if (upstream.body) {
        for await (const chunk of upstream.body) {
          if (res.destroyed) break;
          res.write(Buffer.from(chunk));
        }
      }
      res.end();
      return;
    } catch (error) {
      log('upstream error', `attempt ${attempt}`, error?.message || String(error));
      if (res.headersSent || res.destroyed) {
        res.destroy();
        return;
      }
      if (attempt === 2) {
        return reply(res, 502, `Upstream tidak bisa dihubungi: ${error?.message || error}`);
      }
      await new Promise((done) => setTimeout(done, 300));
    }
  }
};

http
  .createServer((req, res) => {
    res.on('error', (error) => log('res error', error?.message || String(error)));

    const chunks = [];
    req.on('error', (error) => log('req error', error?.message || String(error)));
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      handle(req, res, Buffer.concat(chunks)).catch((error) =>
        log('handle error', error?.stack || String(error)),
      );
    });
  })
  .on('error', (error) => log('server error', error?.stack || String(error)))
  .listen(PORT, '127.0.0.1', () => log(`listen http://127.0.0.1:${PORT} -> ${UPSTREAM}`));
