# Warung Cerdas Backend

Backend Node.js + Express + SQLite untuk stok global Warung Cerdas.

## Fitur

- Stok tersimpan di database server, bukan localStorage pelanggan.
- Reset stok otomatis setiap hari pukul 00.00 WIB.
- Pengurangan stok dilakukan saat pesanan berhasil dibuat.
- Pemeriksaan stok dan pengurangan stok dilakukan dalam transaksi database.
- Harga dihitung dari data server, bukan mempercayai harga dari browser.
- Endpoint admin untuk melihat pesanan dan mengubah stok.

## 1. Persiapan

Gunakan Node.js 20 atau lebih baru.

Buka terminal di folder backend, lalu jalankan:

```bash
npm install
```

Salin `.env.example` menjadi `.env`.

Windows CMD:

```cmd
copy .env.example .env
```

PowerShell:

```powershell
Copy-Item .env.example .env
```

Buka `.env`, lalu ganti `ADMIN_KEY` dengan kunci rahasia yang panjang. Jangan pernah memasukkan kunci admin ke JavaScript frontend atau mengunggah `.env` ke GitHub.

## 2. Jalankan server

```bash
npm run dev
```

Atau:

```bash
npm start
```

Tes melalui browser:

- http://localhost:3000/
- http://localhost:3000/api/health
- http://localhost:3000/api/products
- http://localhost:3000/api/stock

Database dibuat otomatis di folder `data/`.

## 3. API yang tersedia

### Ambil produk dan stok

`GET /api/products`

### Ambil stok

`GET /api/stock`

### Buat pesanan

`POST /api/orders`

Contoh JSON:

```json
{
  "customerName": "Pelanggan",
  "phone": "08xxxxxxxxxx",
  "items": [
    { "id": 1, "qty": 2 },
    { "id": 6, "qty": 1, "variant": "Apel" }
  ]
}
```

Server akan memeriksa stok, menghitung harga dari katalog server, membuat pesanan berstatus `pending`, lalu mengurangi stok.

### Lihat pesanan (admin)

`GET /api/admin/orders`

Header:

`x-admin-key: ISI_DENGAN_ADMIN_KEY`

### Ubah stok (admin)

`PUT /api/admin/stock/1`

Header:

`x-admin-key: ISI_DENGAN_ADMIN_KEY`

Body:

```json
{
  "quantity": 45
}
```

## 4. Catatan penting

- Reset stok terjadi otomatis berdasarkan tanggal Asia/Jakarta. Jika server mati tepat tengah malam, reset dijalankan ketika server hidup kembali atau menerima request berikutnya.
- Database SQLite cocok untuk satu server/backend dengan penyimpanan disk persisten. Jangan gunakan penyimpanan sementara/ephemeral untuk produksi.
- Endpoint pesanan saat ini membuat pesanan `pending`; belum memverifikasi pembayaran QRIS. Jangan menandai pesanan lunas hanya karena pelanggan mengirim pesan WhatsApp.
- Untuk website publik, deploy backend pada layanan HTTPS dan pastikan folder database tersimpan permanen.
- Atur `FRONTEND_ORIGIN` sesuai domain frontend. Jangan gunakan `*` untuk produksi.
- File `.env` dan folder `data/` jangan diunggah ke repository publik.
