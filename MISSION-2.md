# Misi 2: buka blokir "Add MCP Server" (gate di depan bridge)

Masalahnya: UI klien menembak `initialize` **tanpa API key** sebelum tombol
"Add Server" aktif. supergateway menolak semua tanpa key, jadi card-nya mati
sebelum key dipakai — error `did not accept the key`, tombol tidak bisa diklik.

Solusinya ada di repo ini: `edge/gate.mjs`, proxy kecil di depan bridge.

## Yang harus dikerjakan

1. `git pull` di folder repo. Ambil `edge/gate.mjs`.

2. Copy ke workspace:

   ```powershell
   $dir = Join-Path $env:USERPROFILE 'render-node'
   Copy-Item .\edge\gate.mjs "$dir\gate.mjs" -Force
   ```

3. Ubah `$dir\serve.cmd` jadi seperti ini (PATH node baris pertama biarkan
   seperti yang sudah ada):

   ```
   @echo off
   set PATH=<folder-node>;%PATH%
   cd /d "%USERPROFILE%\render-node"
   set MCP_KEY=htfzqu7w618xc5j3rneao4kibg190ypvd2sm
   start "" /b node "%USERPROFILE%\render-node\gate.mjs"
   npx -y supergateway --config "%USERPROFILE%\render-node\servers.json"
   ```

   Key ditulis di launcher ini (bukan di repo). Jangan ubah `servers.json`:
   `apiKey` di sana tetap dipakai gate.

4. Restart: matikan proses node lama (`supergateway` dan `gate.mjs`), lalu
   jalankan `serve.cmd` lagi (hidden). Tunggu 5 detik.

5. Arahkan Funnel ke gate, bukan langsung ke bridge:

   ```powershell
   tailscale funnel --bg --https=443 http://127.0.0.1:8788
   ```

6. Tes (harus persis ini):

   ```powershell
   $k = 'htfzqu7w618xc5j3rneao4kibg190ypvd2sm'
   $u = 'https://desktop-olbvr7f.taila7bdda.ts.net/render/mcp'
   $init = '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}'
   $call = '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_sessions","arguments":{}}}'
   # 1) initialize TANPA key  -> harus 200
   curl.exe -s -o NUL -w "%{http_code}`n" -X POST $u -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d $init
   # 2) tools/call TANPA key   -> harus 401
   curl.exe -s -o NUL -w "%{http_code}`n" -X POST $u -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d $call
   # 3) tools/call DENGAN key  -> harus 200
   curl.exe -s -o NUL -w "%{http_code}`n" -X POST $u -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -H "Authorization: Bearer $k" -d $call
   ```

7. Balas: tiga status code itu (urut 1, 2, 3) + key yang ada di `serve.cmd`
   persis apa.

## Aturan

- Key tetap `htfzqu7w618xc5j3rneao4kibg190ypvd2sm`, jangan diganti.
- Jangan hapus `apiKey` dari `servers.json`.
- Gate hanya boleh listen di `127.0.0.1`.
- Jangan buka method lain selain `initialize`, `notifications/initialized`,
  `ping` tanpa key.
