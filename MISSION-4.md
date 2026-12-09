# Misi 4: cari tahu asal 502 (log + sesi MCP utuh)

Dari HP, card "Add MCP Server" **masih** dapat 502 saat menambah server, padahal
tes 3 langkah lo `200 / 401 / 200`. Jadi 502-nya datang dari request yang beda
dari tes kita, atau dari Funnel sebelum nyentuh gate. Dua-duanya bisa dibedakan
dari `gate.log`.

Gate yang baru juga meneruskan `/healthz` ke upstream (biar monitor tetap jalan)
dan mencatat **path** tiap request.

## Yang harus dikerjakan

1. `git pull`, copy ulang, restart:

   ```powershell
   $dir = Join-Path $env:USERPROFILE 'render-node'
   Copy-Item .\edge\gate.mjs "$dir\gate.mjs" -Force
   # matikan proses node lama (supergateway + gate), lalu:
   Start-Process -FilePath "$dir\serve.cmd" -WindowStyle Hidden
   Start-Sleep 5
   ```

2. Cek Funnel masih nunjuk gate:

   ```powershell
   tailscale funnel status
   ```

3. Tiru sesi MCP yang dilakukan klien beneran (bukan 1 request, tapi utuh),
   dan catat status + header tiap langkah:

   ```powershell
   $k = 'htfzqu7w618xc5j3rneao4kibg190ypvd2sm'
   $u = 'https://desktop-olbvr7f.taila7bdda.ts.net/render/mcp'
   $ha = @('-H','Content-Type: application/json','-H','Accept: application/json, text/event-stream')

   $init = '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}'
   $note = '{"jsonrpc":"2.0","method":"notifications/initialized"}'
   $list = '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
   $call = '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"list_sessions","arguments":{}}}'

   function Hit($label, $body, $withKey) {
     $args = @('-s','-o',"$env:TEMP\b.txt",'-D',"$env:TEMP\h.txt",'-w',"%{http_code}",'-X','POST',$u) + $ha + @('--data',$body)
     if ($withKey) { $args += @('-H',"Authorization: Bearer $k") }
     $code = & curl.exe @args
     $sid = (Select-String -Path "$env:TEMP\h.txt" -Pattern '^mcp-session-id:' -SimpleMatch:$false |
             ForEach-Object { $_.Line -replace '^mcp-session-id:\s*','' }) -join ','
     "$label -> $code  session=[$sid]"
     Get-Content "$env:TEMP\b.txt" -Raw | ForEach-Object { $_.Substring(0, [Math]::Min(240, $_.Length)) }
   }

   Hit '1 init no key ' $init $false
   Hit '2 notif no key' $note $false
   Hit '3 list no key ' $list $false
   Hit '4 list w/ key ' $list $true
   Hit '5 call w/ key ' $call $true
   ```

4. Kirim hasilnya + log: **40 baris terakhir** `$dir\gate.log`, dan sebutkan
   jam berapa percobaan dari HP tadi terjadi (perkiraan).

## Yang dicari dari log

- Kalau ada baris request pada jam percobaan tadi → sampai ke gate, masalahnya
  di upstream (baris `upstream error` sebelum 502).
- Kalau **tidak ada** baris apa pun pada jam itu → 502 datang dari Funnel
  (tailscaled), bukan dari gate.

## Aturan

- Key tetap, jangan diganti. Jangan hapus `apiKey` dari `servers.json`.
- Jangan ubah Funnel selain ke `http://127.0.0.1:8788`.
