# Render Node

Membuat laptop Windows jadi render node yang bisa dikendalikan dari agent di
iPhone lewat MCP di atas Tailscale — dipakai untuk render animasi penuh.

## Kirim ini ke agent di laptop (Muse)

```
Clone https://github.com/iphone14mania-dot/render-node (private, pakai akun GitHub gw),
baca MISSION.md dan kerjakan semua langkahnya sampai selesai.
Balas dengan dua baris: SERVER URL dan STATUS.
```

Atau kalau repo sudah ada di laptop: kerjakan `MISSION.md` di folder ini.

## Isi

| File | Gunanya |
| --- | --- |
| `MISSION.md` | Brief lengkap untuk agent yang mengerjakan: langkah, hasil yang dilaporkan, aturan |
| `setup.ps1` | Yang dikerjakan agent: install Node LTS + ffmpeg, bridge MCP `127.0.0.1:8787`, autostart, `tailscale serve` HTTPS |
| `verify.ps1` | Cek hasilnya: port, `node -v`, ffmpeg, `https://<node>/healthz`, `tailscale serve status` |

## Kenapa begini

- iPhone tidak bisa menjalankan shell, laptop bisa. Jadi laptop yang jadi "tangan".
- Tailscale memberi HTTPS valid di dalam tailnet (`*.ts.net`) tanpa membuka port
  ke internet publik — Funnel sengaja tidak dipakai.
- Bridge (`supergateway`) memakai satu proses MCP bersama, jadi proses render
  panjang tetap hidup sementara agent di HP mem-poll hasilnya.
- Bridge hanya listen di `127.0.0.1`; akses dari luar masuk lewat `tailscaled`.

## Matikan / hidupkan lagi

Autostart ada di folder Startup (`render-node.cmd`). Untuk mematikan sementara,
hentikan proses `node` yang menjalankan `supergateway`, atau hapus file itu dari
folder Startup. Untuk menghapus semua: `tailscale serve --https=443 off` lalu
hapus `%USERPROFILE%\render-node\`.
