# Mission: jadikan laptop ini "render node" untuk FreeMilk di iPhone

Kamu (agent yang jalan di laptop Windows ini) yang mengerjakan ini. Manusia di
seberang cuma punya HP, jadi semua kerja teknis ada di sini.

## Tujuan

Nyalakan satu MCP server di laptop ini yang bisa dipanggil dari iPhone lewat
Tailscale (HTTPS, hanya di dalam tailnet). Dengan itu agent di HP bisa:

- menjalankan perintah di laptop ini (npm, node, ffmpeg, git),
- menulis dan membaca file di `%USERPROFILE%\render-node\`,

yang dipakai untuk **render animasi penuh** (ffmpeg / node canvas / Remotion).
HP dipakai untuk menyusun cerita dan scene, laptop yang merender.

## Hasil yang harus dilaporkan

Dua baris, persis:

```
SERVER URL : https://<nama-laptop>.<tailnet>.ts.net/render/mcp
STATUS     : ok
```

Kalau gagal, ganti `ok` dengan penyebab paling tepat yang kamu temukan
(contoh: `HTTPS cert belum aktif`, `winget gagal`, `npx gagal ambil paket`).

## Langkah

1. Jalankan dari folder repo ini:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup.ps1
   ```

   Script idempotent, aman diulang. Yang dilakukannya:
   - install Node LTS (`OpenJS.NodeJS.LTS`) dan ffmpeg (`Gyan.FFmpeg`) lewat
     winget kalau belum ada;
   - bikin `%USERPROFILE%\render-node\` berisi `servers.json`, `serve.cmd`,
     dan folder `out\`;
   - simpan launcher itu juga di folder Startup (autostart saat logon);
   - start bridge `supergateway` (mode streamable HTTP, `processSharing: all`)
     yang membungkus MCP server `@wonderwhy-er/desktop-commander` di
     `127.0.0.1:8787` — jangan pernah bind ke `0.0.0.0`;
   - jalankan `tailscale serve --bg --https=443 http://127.0.0.1:8787` supaya
     port itu keluar sebagai HTTPS di tailnet.

2. Verifikasi dengan:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\verify.ps1
   ```

   Lulus kalau: port 8787 listen, `node -v` dan `ffmpeg` ada, health endpoint
   `https://<node>/healthz` menjawab `ok`, dan `tailscale serve status`
   menunjukkan proxy ke `127.0.0.1:8787`.

3. Kalau `tailscale serve` menolak karena HTTPS certificate belum aktif:
   **berhenti di situ** dan minta manusia satu hal saja —

   > Buka https://login.tailscale.com/admin/dns, aktifkan HTTPS Certificates,
   > lalu bilang "lanjut".

   Itu satu-satunya langkah yang harus dikerjakan pemilik akun Tailscale;
   jangan coba cara lain (Funnel, cert manual, port lain).

4. Kalau `npx` tidak jalan / `node` belum kebaca setelah instalasi: buka
   PowerShell baru, jalankan `verify.ps1` lagi. Kalau masih gagal, kirim
   pesan error apa adanya di laporan.

## Aturan

- Jangan ubah config tailnet, ACL, atau menjalankan `tailscale up --reset`.
- Jangan bind bridge ke selain `127.0.0.1`.
- Jangan install apa pun di luar: Node LTS, ffmpeg, dan paket npm yang disebut
  di script (`supergateway`, `@wonderwhy-er/desktop-commander`).
- Jangan taruh token/API key/password di repo ini atau di config mana pun.
- Jangan restart atau shutdown laptop.
- Jangan pakai Funnel (itu membuka ke internet publik).

## Setelah ini

Kalau URL `ok`, agent di HP akan mendaftarkan
`https://<node>/render/mcp` sebagai integrasi MCP. Urusan render berikutnya
(dependency animation, ffmpeg encode, output `.mp4` di `%USERPROFILE%\render-node\out\`)
dikerjakan dari HP lewat jalur ini.
