# LanChat

Yerel ağ için hafif sesli/yazılı sohbet (Electron).

> Bu klasör 2026-12-13'te kurulu uygulamanın `app.asar` paketinden geri çıkarıldı
> (orijinal proje klasörü kayıptı). `src/` paketteki kodun birebir aynısıdır;
> `package.json` içindeki `scripts`, `devDependencies` ve `build` bölümleri yeniden yazıldı.
> Derleme ayarları (NSIS, makine geneli kurulum) kurulu uygulamadan tahmin edildi.

## Komutlar

```powershell
npm install        # bağımlılıklar
npm start          # geliştirme modunda çalıştır (kurulu LanChat açıksa önce onu kapat — tek örnek kilidi)
npm run pack       # dist/win-unpacked altına kurulumsuz derleme
npm run dist       # dist/LanChat-Kurulum.exe kurulum dosyası
```

Kurulu LanChat açıkken test kopyası çalıştırmak için ayrı bir ayar klasörü ver:

```powershell
$env:LANCHAT_PROFILE = "$env:TEMP\lanchat-dev"; npm start
```

## Yeni sürüm çıkarma

1. `package.json` içindeki `version`'ı artır (ör. 1.3.0 → 1.4.0).
2. `npm test` ve `npm run dist`.
3. Commit + `git push`, sonra:

```powershell
git tag -a v1.4.0 -m "LanChat 1.4.0"; git push origin v1.4.0
gh release create v1.4.0 dist\LanChat-Kurulum.exe --title "LanChat 1.4.0" --notes "..."
```

Kurulum dosyası 100 MB'tan büyük olduğu için repoya değil **Releases** sayfasına yüklenir (GitHub dosya sınırı).
`nsis.guid` değeri 1.2.0 kurulumunun kimliğidir; değiştirilirse yeni kurulum eskisinin üzerine kurulmaz.
Ağ mesaj biçimini (`src/server.js` / `app.js` içindeki `t:` türleri) değiştirmek eski sürümlerle uyumu bozar; geriye uyumlu kal.

## Yapı

- `src/main.js` — ana süreç: pencere, tepsi + mini panel, oyun içi overlay, kısayollar, ayar dosyaları, ekran paylaşımı, sunucu bulma/barındırma
- `src/hotkeys.js` — global kısayol motoru (uiohook): kombinasyonlar, fare tuşları, bas-konuş, tuş yakalama
- `test/` — `npm test` (kısayol motoru + sunucu protokol uyumu)
- `src/server.js` — WebSocket sohbet sunucusu (ilk açan makine sunucu olur, port 47801+)
- `src/discovery.js` — LAN'da sunucu keşfi
- `src/preload.js` — arayüze açılan IPC köprüsü
- `src/renderer/` — arayüz (`app.js` ana uygulama, `mini.*` tepsi paneli, `overlay.html`, `twemoji/` emoji SVG'leri)
