# Misi 3: beresin 502 di gate

Tes lo udah bener (`200 / 401 / 200`), tapi waktu klien beneran nambah server,
dapat **502 bad gateway**. Dua kali. Artinya `gate.mjs` di laptop berhenti di
tengah jalan (atau upstream-nya putus sesaat), jadi Funnel tidak punya backend.

Yang baru di `edge/gate.mjs`: tidak bisa mati karena request aneh (semua error
di-log, proses lanjut), satu percobaan ulang kalau upstream putus, dan tiap
request dicatat ke log.

## Yang harus dikerjakan

1. `git pull`, lalu copy ulang:

   ```powershell
   $dir = Join-Path $env:USERPROFILE 'render-node'
   Copy-Item .\edge\gate.mjs "$dir\gate.mjs" -Force
   ```

2. Bikin `$dir\gate-loop.cmd` (supaya kalau gate mati, langsung hidup lagi):

   ```
   @echo off
   :gate
   node "%USERPROFILE%\render-node\gate.mjs" >> "%USERPROFILE%\render-node\gate.log" 2>&1
   timeout /t 2 /nobreak >NUL
   goto gate
   ```

3. Di `$dir\serve.cmd`, baris `start "" /b node "%USERPROFILE%\render-node\gate.mjs"`
   diganti jadi:

   ```
   start "" /b "%USERPROFILE%\render-node\gate-loop.cmd"
   ```

   (baris `npx -y supergateway ...` dan `set MCP_KEY=...` biarkan).

4. Restart semua: matikan proses node lama (supergateway + gate), jalankan
   `serve.cmd` (hidden), tunggu 5 detik.

5. Tes cepat (harus `200 / 401 / 200` lagi, sama seperti sebelumnya).

6. Cek `%USERPROFILE%\render-node\gate.log` ada isinya (minimal baris `listen`).

7. Balas: tiga status code tes, lalu **30 baris terakhir `gate.log`** apa adanya.

## Catatan

- Jangan ubah key, jangan hapus `apiKey` di `servers.json`.
- Funnel tetap diarahkan ke `http://127.0.0.1:8788`.
