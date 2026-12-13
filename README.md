# LanChat

Yerel ağ için hafif sesli/yazılı sohbet (Electron).

> Bu klasör 2026-12-13'te kurulu uygulamanın `app.asar` paketinden geri çıkarıldı
> (orijinal proje klasörü kayıptı). `src/` paketteki kodun birebir aynısıdır;
> `package.json` içindeki `scripts`, `devDependencies` ve `build` bölümleri yeniden yazıldı.
> 1.4.0'dan itibaren kullanıcı klasörüne (`%LOCALAPPDATA%\Programs\lan-chat`) tek tıkla kurulur
> ve uygulama içinden kendini günceller.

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

## Yeni sürüm çıkarma (herkese otomatik gider)

1. `package.json` içindeki `version`'ı artır (ör. 1.4.1 → 1.4.2). **Artırmazsan kimseye güncelleme gitmez.**
2. `npm test` ve `npm run dist`.
3. Commit + `git push`, sonra yayınla:

```powershell
git tag -a v1.4.2 -m "LanChat 1.4.2"; git push origin v1.4.2
gh release create v1.4.2 dist\LanChat-Kurulum.exe dist\LanChat-Kurulum.exe.blockmap dist\latest.yml --title "LanChat 1.4.2" --notes "..." --latest
```

Üç dosya da gerekli: `latest.yml` (uygulamalar yeni sürümü buradan anlar), `.blockmap` (sadece değişen parçalar iner) ve kurulum dosyası.
Açık olan LanChat'ler en geç 3 saat içinde (ya da bir sonraki açılışta) güncellemeyi indirir ve sağ üstte yeşil **Güncelle** düğmesi çıkar.
Kısa yol: `$env:GH_TOKEN = gh auth token; npm run release` derleyip v-sürüm release'ini kendisi oluşturur ve yükler.

Kurulum dosyası 100 MB'tan büyük olduğu için repoya değil **Releases** sayfasına yüklenir (GitHub dosya sınırı).
Güncelleme, repo **public** olduğu için çalışıyor; private yapılırsa uygulamalar yeni sürümü göremez.
`nsis.guid` değeri 1.2.0 kurulumunun kimliğidir; değiştirilirse yeni kurulum eskisinin üzerine kurulmaz.
`build/installer.nsh` eski "tüm kullanıcılar" (Program Files) kurulumunu bir kez kaldırır; UTF-8 BOM ile kaydedilmeli.
Ağ mesaj biçimini (`src/server.js` / `app.js` içindeki `t:` türleri) değiştirmek eski sürümlerle uyumu bozar; geriye uyumlu kal.

## Yapı

- `src/main.js` — ana süreç: pencere, tepsi + mini panel, oyun içi overlay, kısayollar, ayar dosyaları, ekran paylaşımı, sunucu bulma/barındırma
- `src/hotkeys.js` — global kısayol motoru (uiohook): kombinasyonlar, fare tuşları, bas-konuş, tuş yakalama
- `test/` — `npm test` (kısayol motoru + sunucu protokol uyumu)
- `src/server.js` — WebSocket sohbet sunucusu (ilk açan makine sunucu olur, port 47801+)
- `src/discovery.js` — LAN'da sunucu keşfi
- `src/preload.js` — arayüze açılan IPC köprüsü
- `src/renderer/` — arayüz (`app.js` ana uygulama, `mini.*` tepsi paneli, `overlay.html`, `twemoji/` emoji SVG'leri)
