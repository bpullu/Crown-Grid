# Crown Grid 👑

Tarayıcıda oynanan bölgesel kraliçe mantık bulmacası ("Star Battle" ailesi).

## Kurallar
- N×N ızgara, N renk bölgesine bölünmüştür.
- Her **satıra**, **sütuna** ve **renk bölgesine** tam bir taç konur.
- İki taç birbirine değemez (çaprazlar dahil).

## Özellikler
- **Günün Bulmacası**: tarihe göre herkes aynı bulmacayı alır (7×7 – 9×9).
- **Serbest mod**: 5×5'ten 10×10'a kadar sınırsız yeni bulmaca.
- Her bulmacanın **tek çözümü** vardır (üretici bunu çözücüyle doğrular).
- Tek hücreli bölge yoktur: her bölge en az 3 hücre (5×5'te en az 2).
- 1 dokunuş ✕, 2 dokunuş taç, 3 dokunuş temizle; sürükleyerek toplu ✕.
- Anlık çakışma gösterimi, otomatik ✕ seçeneği, geri al, temizle, açıklamalı ipucu: tahtayı değiştirmez, ne yapılacağını vurgulayıp nedenini anlatır; bazen tacın yerini, bazen hangi hücrelere ✕ konacağını gösterir (ipuçları arası 15 sn bekleme).
- Bulmaca çözülünce 3 sn sonra otomatik olarak yeni bulmaca açılır.
- Mobilde çift dokunuşla yakınlaştırma kapalı.
- Süre sayacı, boyuta göre en iyi süre, ilerleme kaydı, açık/koyu tema, mobil uyum.

## Çalıştırma
Derleme yok. `index.html` dosyasını tarayıcıda açman yeterli, ya da:

```bash
python3 -m http.server 8000   # http://localhost:8000
```

## Testler
```bash
npm test            # üretici/çözücü testleri (Node)
npm run test:e2e    # tarayıcı testleri (Playwright gerekir)
npm run test:hints  # yalnızca ipuçlarıyla bulmaca çözme testi
```

## Dosyalar
- `index.html`, `style.css` — arayüz
- `js/generator.js` — tohumlu RNG, bulmaca üretici, tek çözüm denetleyen çözücü
- `js/game.js` — oyun mantığı, etkileşim, kayıt

## Yayın
`main` branch'ine her push'ta GitHub Actions testleri çalıştırır ve oyunu GitHub Pages'e yükler:
https://bpullu.github.io/crown-grid/
