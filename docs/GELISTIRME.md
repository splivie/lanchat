# LanChat — Geliştirme notları

Electron 44 + Node. Kurulum NSIS (electron-builder), tek tıkla kullanıcı klasörüne (`%LOCALAPPDATA%\Programs\lan-chat`).
Uygulama GitHub Releases üzerinden kendini günceller (electron-updater).

> 1.2.0'ın orijinal proje klasörü kayıptı; kod 2026-12-13'te kurulu uygulamanın `app.asar` paketinden geri çıkarıldı.

## Komutlar

```powershell
npm install        # bağımlılıklar
npm test           # kısayol motoru + sunucu protokol uyumu testleri
npm start          # geliştirme modunda çalıştır
npm run pack       # dist/win-unpacked altına kurulumsuz derleme
npm run dist       # dist/LanChat-Kurulum.exe + latest.yml + blockmap
```

Kurulu LanChat açıkken test kopyası çalıştırmak için ayrı bir ayar klasörü ver (yoksa tek örnek kilidi yüzünden açılmaz):

```powershell
$env:LANCHAT_PROFILE = "$env:TEMP\lanchat-dev"; npm start
```

Geliştirme kopyasında otomatik güncelleme kapalıdır.

## Yeni sürüm çıkarma (herkese otomatik gider)

1. `package.json` içindeki `version`'ı artır (ör. 1.4.1 → 1.4.2). **Artırmazsan kimseye güncelleme gitmez.**
2. `npm test` ve `npm run dist`.
3. Commit + `git push`, sonra yayınla:

```powershell
git tag -a v1.4.2 -m "LanChat 1.4.2"; git push origin v1.4.2
gh release create v1.4.2 dist\LanChat-Kurulum.exe dist\LanChat-Kurulum.exe.blockmap dist\latest.yml --title "LanChat 1.4.2" --notes "..." --latest
```

Üç dosya da gerekli: `latest.yml` (uygulamalar yeni sürümü buradan anlar), `.blockmap` (sadece değişen parçalar iner) ve kurulum dosyası.
Açık olan LanChat'ler açılışta ve 3 saatte bir kontrol eder; indirince sağ üstte yeşil **Güncelle** düğmesi çıkar.
Kısa yol: `$env:GH_TOKEN = gh auth token; npm run release` derleyip release'i kendisi oluşturur ve yükler.

- Kurulum dosyası 100 MB'tan büyük olduğu için repoya değil **Releases** sayfasına yüklenir.
- Güncelleme, repo **public** olduğu için çalışıyor; private yapılırsa uygulamalar yeni sürümü göremez.
- `nsis.guid` 1.2.0 kurulumunun kimliğidir; değiştirilirse yeni kurulum eskisinin üzerine kurulmaz.
- `build/installer.nsh` eski "tüm kullanıcılar" (Program Files) kurulumunu bir kez kaldırır; UTF-8 BOM ile kaydedilmeli.
- Ağ mesaj biçimini (`src/server.js` / `app.js` içindeki `t:` türleri) değiştirmek eski sürümlerle uyumu bozar; geriye uyumlu kal.
  Yeni şeyler yalnızca **ek** olarak gelir, eski taraf bilmediğini yok sayar:
  - `{t:'hb'}` (1.4.2): istemci 5 sn'de bir sorar, sunucu yanıtlar. 15 sn ses yoksa istemci bağlantıyı bırakıp yeniden arar. Eski sunucu yanıtlamazsa denetim kapalı kalır.
  - `signal` içinde `{watch:false|true}` (1.4.2): penceresi gizli olan izleyiciye ekran paylaşımı görüntüsü kodlanmaz (ses sürer).

## Performans notları

- Güncelleme denetimi `electron.net.fetch` ile yapılır. Node'un `fetch`/`https`'i ana süreçte ilk kullanımda ~35 MB tutuyor, ayrıca `electron-updater` her denetimde ayrı oturum açıyor; bu yüzden `electron-updater` yalnızca yeni sürüm bulununca yüklenir.
- Ses motoru (AudioContext + seviye ölçer) yalnızca mikrofon açıkken çalışır, kanal dışında 4 sn sonra uyur.
- `backgroundThrottling: false` olduğu için `document.hidden` hep false; pencere görünürlüğü ana süreçten `win-visible` ile gelir.
- Bellek ölçmek için: `--inspect=9229` ile aç, `app.getAppMetrics()`'e bak (Görev Yöneticisi'ndeki "Bellek" = özel çalışma kümesi).

## Yapı

- `src/main.js` — ana süreç: pencere, tepsi + mini panel, oyun içi overlay, kısayollar, ayar dosyaları, güncelleme, ekran paylaşımı, sunucu bulma/barındırma
- `src/hotkeys.js` — global kısayol motoru (uiohook): kombinasyonlar, fare tuşları, bas-konuş, tuş yakalama
- `src/server.js` — WebSocket sohbet sunucusu (ağda ilk açan bilgisayar sunucu olur, port 47801+; dosyalar `/f/<id>` üzerinden HTTP)
- `src/discovery.js` — UDP yayınıyla LAN'da sunucu keşfi (port 47802)
- `src/preload.js` — arayüze açılan IPC köprüsü
- `src/renderer/` — arayüz (`app.js` ana uygulama, `mini.*` tepsi paneli, `overlay.html`, `twemoji/` emoji SVG'leri)
- `test/` — `npm test`
- Ayarlar: `%APPDATA%\LanChat\config.json` (kısayollar, overlay, bağlantı) ve `settings.json` (ses, profil, efektler); sunucu geçmişi `server-state.json` + `files/`
