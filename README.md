<p align="center">
  <img src="src/renderer/icon.png" width="96" alt="LanChat" />
</p>

<h1 align="center">LanChat</h1>

<p align="center">
  <b>Aynı ağdaki arkadaşlarınla sesli ve yazılı sohbet.</b><br />
  Hesap yok, internet gerekmiyor, sunucu kurmak yok. Kur, aç, konuş.
</p>

<p align="center">
  <a href="https://github.com/splivie/lanchat/releases/latest/download/LanChat-Kurulum.exe"><img src="https://img.shields.io/badge/Windows_için_indir-LanChat--Kurulum.exe-5865F2?style=for-the-badge&logo=windows&logoColor=white" alt="Windows için indir" /></a>
</p>

<p align="center">
  <a href="https://github.com/splivie/lanchat/releases/latest"><img src="https://img.shields.io/github/v/release/splivie/lanchat?label=s%C3%BCr%C3%BCm&color=23a55a" alt="Son sürüm" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D4" alt="Windows 10 / 11" />
  <img src="https://img.shields.io/badge/lisans-MIT-lightgrey" alt="MIT lisansı" />
</p>

<p align="center">
  <img src="docs/screenshots/chat.png" alt="LanChat sohbet ekranı" width="900" />
</p>

## Neden LanChat?

- **Kur ve konuş.** Aynı Wi-Fi'ye ya da modeme bağlı herkes uygulamayı açınca birbirini kendiliğinden bulur. IP yazmak, sunucu kiralamak, hesap açmak yok.
- **İnternet gerekmez.** Her şey yerel ağında kalır. Sesin, mesajların ve dosyaların dışarı çıkmaz.
- **Sade.** Reklam, abonelik, e-posta doğrulaması yok. Bir isim seç, gir.
- **Oyun için yapıldı.** Oyun içinde çalışan bas-konuş ve kısayollar, ekranın köşesinde kimin konuştuğunu gösteren overlay.

## Özellikler

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🎙️ Sesli sohbet</h3>
      Ses kanalları · gürültü bastırma ve yankı engelleme · kişi bazlı ses seviyesi ve “sadece bende sustur” · bas-konuş ya da ses etkinliği · aynı ağda doğrudan bağlantı, düşük gecikme
    </td>
    <td width="50%" valign="top">
      <h3>🖥️ Ekran paylaşımı</h3>
      Tüm ekran ya da tek pencere · 720p'den 1440p 60 FPS'e kadar · istersen oyunun/videonun sesiyle birlikte
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>💬 Yazılı sohbet</h3>
      Kanallar · emoji ve tepkiler · yanıtla, düzenle, sil · @etiket · resim ve dosya (25 MB'a kadar) · sesli mesaj · <b>kalın</b>, <i>italik</i>, spoiler, kod
    </td>
    <td valign="top">
      <h3>🎮 Oyun içinde</h3>
      Global kısayollar: sustur, sağırlaştır, bas-konuş, overlay · tuş kombinasyonları ve fare yan tuşları · oyunun üstünde konuşanları gösteren overlay
    </td>
  </tr>
</table>

Ayrıca: tepside sessizce çalışır ve sağ tıkla açılan mini panelden kanala katılabilirsin · Windows ile başlatma · Çevrimiçi / Boşta / Rahatsız etmeyin durumu · masaüstü bildirimleri.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/voice.png" alt="Ses kanalı" /></td>
    <td width="50%"><img src="docs/screenshots/keys.png" alt="Tuş atamaları" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Ses kanalı: kim konuşuyor, kim yayında</sub></td>
    <td align="center"><sub>İstediğin tuşu ya da kombinasyonu ata</sub></td>
  </tr>
</table>

## Nasıl kullanılır

1. **İndir ve kur.** [LanChat-Kurulum.exe](https://github.com/splivie/lanchat/releases/latest/download/LanChat-Kurulum.exe) dosyasını çalıştır. Kurulum birkaç saniye sürer ve LanChat kendiliğinden açılır.
2. **Adını yaz.** İstersen bir renk ya da fotoğraf seç.
3. **Arkadaşların da açsın.** Aynı ağdaysanız hepiniz aynı sunucuda buluşursunuz. Bir ses kanalına tıkla ve konuşmaya başla.

> Windows ilk açılışta **“Bilinmeyen yayımcı”** uyarısı verirse *Ek bilgi → Yine de çalıştır* de.
> Güvenlik Duvarı izin sorarsa **Özel ağlar**'a izin ver; yoksa arkadaşların sana bağlanamaz.

## Sık sorulanlar

<details>
<summary><b>Birbirimizi göremiyoruz, “sunucu aranıyor” diyor.</b></summary>

Aynı modeme / Wi-Fi'ye bağlı olduğunuzdan emin olun (misafir ağı ayrı sayılır). Güvenlik Duvarı'nda LanChat'e **Özel ağlar** için izin verin. Olmazsa *Ayarlar → Bağlantı*'da, sunucu olan bilgisayarın IP adresini elle yazabilirsiniz; adres aynı sayfada görünür.
</details>

<details>
<summary><b>Sunucu kim? Mesajlar nerede duruyor?</b></summary>

Ağda LanChat'i ilk açan bilgisayar kendiliğinden sunucu olur, diğerleri ona bağlanır. Mesaj geçmişi ve paylaşılan dosyalar o bilgisayarda saklanır ve ağın dışına çıkmaz.
</details>

<details>
<summary><b>Overlay oyunun üstünde görünmüyor.</b></summary>

Oyunu <i>Pencereli tam ekran / Kenarlıksız</i> modunda çalıştırın. Özel tam ekran (exclusive fullscreen) modunda Windows başka pencereleri oyunun üstüne çizemez.
</details>

<details>
<summary><b>Farklı evlerden, internet üzerinden bağlanabilir miyiz?</b></summary>

LanChat yerel ağ için yapıldı. Hepiniz aynı sanal ağdaysanız (ör. Tailscale, ZeroTier) *Ayarlar → Bağlantı*'ya sunucunun o ağdaki IP'sini yazarak deneyebilirsiniz.
</details>

<details>
<summary><b>Mac ya da Linux sürümü var mı?</b></summary>

Şimdilik yalnızca Windows 10 ve 11.
</details>

---

<p align="center">
  <sub>MIT lisansı · Geliştiriciler için: <a href="docs/GELISTIRME.md">docs/GELISTIRME.md</a></sub>
</p>
