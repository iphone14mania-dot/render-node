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
//     apiKey di servers.json tetap berlaku.
//
// Jalankan: MCP_KEY=<key> node edge/gate.mjs
// Env lain: PORT (default 8788), UPSTREAM (default http://127.0.0.1:8787/render/mcp)

import http from 'node:http';

const UPSTREAM = process.env.UPSTREAM || 'http://127.0.0.1:8787/render/mcp';
const PORT = Number(process.env.PORT || 8788);
const KEY = process.env.MCP_KEY || '';

// Method JSON-RPC yang boleh lewat tanpa key. Sengaja tidak ada `tools/call`,
// `tools/list`, `resources/*`, `prompts/*`, `logging/*`.
const OPEN_METHODS = new Set(['initialize', 'notifications/initialized', 'ping']);

if (!KEY) {
  console.error('MCP_KEY kosong: gate butuh key, kalau tidak semua request jadi terbuka.');
  process.exit(1);
}

const paths = (req) => {
  const url = new URL(req.url || '/', 'http://gate');
  const query = url.searchParams.get('key');
  const header = String(req.headers['authorization'] || req.headers['x-api-key'] || '');
  const bearer = header.replace(/^Bearer\s+/i, '').trim();
  return [query, header.trim(), bearer];
};

const authed = (req) => paths(req).some((value) => value && value === KEY);

const reply = (res, status, message) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }));
};

http
  .createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', async () => {
      const body = Buffer.concat(chunks);
      let method = '';
      try {
        method = JSON.parse(body.toString('utf8') || '{}')?.method || '';
      } catch {
        method = '';
      }

      if (!authed(req) && !OPEN_METHODS.has(method)) {
        return reply(res, 401, 'Unauthorized: API key hilang atau salah.');
      }

      const forward = {
        authorization: `Bearer ${KEY}`,
        accept: 'application/json, text/event-stream',
        'content-type': req.headers['content-type'] || 'application/json',
        'mcp-session-id': req.headers['mcp-session-id'],
        'mcp-protocol-version': req.headers['mcp-protocol-version'],
      };
      for (const name of Object.keys(forward)) {
        if (!forward[name]) delete forward[name];
      }

      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';

      try {
        const upstream = await fetch(UPSTREAM, {
          method: req.method,
          headers: forward,
          body: hasBody && body.length ? body : undefined,
        });

        const headers = { 'cache-control': 'no-cache' };
        const type = upstream.headers.get('content-type');
        if (type) headers['content-type'] = type;
        const session = upstream.headers.get('mcp-session-id');
        if (session) headers['mcp-session-id'] = session;

        res.writeHead(upstream.status, headers);
        if (upstream.body) {
          for await (const chunk of upstream.body) res.write(Buffer.from(chunk));
        }
        res.end();
      } catch (error) {
        reply(res, 502, `Upstream tidak bisa dihubungi: ${error.message}`);
      }
    });
  })
  .listen(PORT, '127.0.0.1', () => {
    console.log(`gate: http://127.0.0.1:${PORT} -> ${UPSTREAM}`);
  });
