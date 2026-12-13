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

## Yapı

- `src/main.js` — ana süreç: pencere, tepsi + mini panel, oyun içi overlay, bas-konuş (uiohook), ekran paylaşımı, sunucu bulma/barındırma
- `src/server.js` — WebSocket sohbet sunucusu (ilk açan makine sunucu olur, port 47801+)
- `src/discovery.js` — LAN'da sunucu keşfi
- `src/preload.js` — arayüze açılan IPC köprüsü
- `src/renderer/` — arayüz (`app.js` ana uygulama, `mini.*` tepsi paneli, `overlay.html`, `twemoji/` emoji SVG'leri)
