# Kitap Okuma Dünyam ⚽📚

Okudukça futbol kariyeri yükselen, okunan her 10 sayfayla stadyumu blok blok büyüyen bir okuma takip uygulaması.

## Neler var?

- **Saha:** Günün skor tabelası (bugünkü sayfa, seri, haftalık gol), blok stadyum, okunan kitaplara tek dokunuşla +1/+5/+10 sayfa.
- **Kitaplar:** Okunanlar ve bitirilenler rafı; kapak, puan, not, gün gün okuma kayıtları, aynı kitabı tekrar okuma.
- **Kur'an:** Günlük ayet sayacı, hedef, seri ve son 14 günün grafiği.
- **Görevler:** Diş fırçalama, oda toplama gibi günlük alışkanlıklar ve haftalık görünüm.
- **Kariyer:** Mahalle maçından Efsane'ye 11 seviye, 21 rozet, istatistikler.
- **Odak antrenmanı:** 5–30 dakikalık okuma sayacı; bitince okunan sayfalar eklenir.
- Bitirilen her kitap bir **GOL!** kutlaması, her seviye atlama bir **TRANSFER!** kutlamasıdır.

Uygulama telefona ana ekrana eklenebilir (PWA) ve internet yokken de açılır.

## Veriler nerede?

Varsayılan olarak tarayıcının içinde (bu cihazda) tutulur. **Ayarlar > Yedek** bölümünden yedek indirilip yüklenebilir. Eski "Kitap Galaksim" yedekleri de doğrudan yüklenebilir.

## Bulut senkronu kurulumu (Supabase, ücretsiz)

Telefon ve tablet aynı verileri görsün istersen:

1. [supabase.com](https://supabase.com) üzerinden ücretsiz bir proje aç.
2. **SQL Editor**'e `supabase.sql` dosyasının içeriğini yapıştırıp **Run**'a bas.
3. **Authentication > Sign In / Providers > Email** bölümünde istersen **Confirm email** seçeneğini kapat (kapatmazsan hesap oluşturduktan sonra e-postadaki bağlantıya tıklaman gerekir).
4. **Project Settings > API** sayfasından **Project URL** ve **anon public** anahtarını kopyala.
5. Uygulamada **Ayarlar > Bulut senkronu** bölümüne bu iki bilgiyi yapıştır, sonra **Hesap oluştur** ile tek bir aile hesabı aç.
6. Öteki cihazda aynı iki bilgiyi gir ve aynı e-posta/şifreyle **Giriş yap**.

> İki bilgiyi her cihaza tek tek girmek istemezsen `js/config.js` dosyasına yazabilirsin. `anon public` anahtarının herkese açık olmasında sakınca yok; verileri `supabase.sql` içindeki satır güvenliği kuralları korur, herkes yalnızca kendi hesabının verisini görür.

İki cihazda aynı anda değişiklik yapılırsa kayıtlar tek tek birleştirilir (her kitap, okuma günü, ayet ve görev için en son değişiklik geçerli olur), böylece hiçbir cihaz ötekinin kaydını silmez.

## Geliştirme

Derleme adımı yok; düz HTML, CSS ve JavaScript modülleri.

```bash
python3 -m http.server 8080
# http://localhost:8080
```

| Dosya | Görevi |
| --- | --- |
| `js/store.js` | Veri modeli, kaydetme, birleştirme, eski yedekten aktarma |
| `js/stats.js` | Sayfa toplamları, seriler, kariyer seviyeleri, rozetler |
| `js/stadium.js` | Blok stadyum planı ve çizimi |
| `js/sync.js` | Supabase girişi ve eşitleme |
| `js/app.js` | Ekranlar ve etkileşimler |
