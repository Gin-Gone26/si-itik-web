# A2G Si-Itik

**A2G Si-Itik** adalah aplikasi web untuk membantu pemeriksaan awal kesehatan bebek dan keluarganya. Aplikasi menggabungkan klasifikasi sampel feses berbasis model, skrining gejala klinis, serta pencatatan populasi, kandang, karantina, dan riwayat pemeriksaan.

## Fitur Utama

- **Pemeriksaan kesehatan:** analisis foto sampel feses, skrining gejala klinis, atau pemeriksaan gabungan. Keluaran diklasifikasikan ke empat kelas: `cocci`, `healthy`, `ncd`, dan `salmo`. Mode gabungan menggabungkan skor foto dan gejala.
- **Manajemen peternakan:** ringkasan populasi dan pemeriksaan, profil peternakan, jenis ternak, fase pertumbuhan, jumlah karantina, dan daftar blok kandang.
- **Riwayat pemeriksaan:** filter kelas dan status penanganan, pencarian termasuk per blok kandang, edit lokasi/catatan, ubah status penanganan, hapus catatan, serta pratinjau detail dan foto sampel. Riwayat dapat diekspor sebagai CSV/JSON atau dicetak/disimpan sebagai PDF melalui dialog cetak browser.
- **Akun dan foto profil:** registrasi, masuk, verifikasi/reset melalui OTP, dan pengaturan informasi akun. Foto profil dapat dipilih dari perangkat atau diambil dengan kamera; pratinjau mendukung zoom dan geser untuk crop. Foto profil disimpan di `localStorage` browser.
- **PWA:** tersedia manifest, service worker, ikon aplikasi, prompt instalasi, dan pemberitahuan pembaruan aplikasi di dalam antarmuka.
- **Antrean perubahan offline:** perubahan riwayat yang tertunda (edit, ubah status, atau hapus) disimpan per pengguna di `localStorage` dan dicoba sinkron kembali ketika koneksi pulih. Antrean ini bukan penyimpanan untuk menjalankan inferensi foto secara offline.

## Arsitektur dan Tech Stack

### Frontend

- React 19 dan Vite 8, menggunakan JavaScript/JSX.
- Tailwind CSS 3, PostCSS, dan `animejs`.
- Aplikasi satu halaman berada di `frontend/src`; komunikasi API ditangani `services/api.js`.
- API memakai `http://127.0.0.1:8000` secara default; URL dapat diubah lewat `VITE_API_URL`.

### Backend dan API

- FastAPI dengan Uvicorn; SQLAlchemy sebagai ORM.
- SQLite digunakan secara default (`backend/si_itik.db`); URL database dapat diganti melalui `DATABASE_URL`.
- Autentikasi memakai JWT dan hash kata sandi bcrypt. Model inferensi menggunakan TensorFlow dan NumPy; pemrosesan gambar memakai Pillow.
- Model klasifikasi foto dibaca dari `backend/models/mobilenet_feses.h5`. Backend menyediakan API autentikasi, data peternakan, pemeriksaan, riwayat, dan ekspor laporan. Berkas unggahan disimpan di `backend/uploads/`.

## Struktur Direktori

```text
.
├── security_smoke.py
├── backend/
│   ├── main.py
│   ├── requirements.txt
│   ├── si_itik.db
│   ├── models/
│   │   └── mobilenet_feses.h5
│   └── uploads/                 # foto sampel/foto yang diunggah
└── frontend/
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── public/
    │   ├── manifest.webmanifest
    │   ├── sw.js
    │   └── ikon aplikasi
    └── src/
        ├── App.jsx
        ├── components/          # autentikasi, dashboard, pemeriksaan, riwayat
        └── services/            # klien API dan antrean offline
```

Database, unggahan, `node_modules`, virtual environment, dan hasil build adalah data/runtime atau keluaran lokal; sebagian dapat dibuat atau berubah saat aplikasi dijalankan.

## Menjalankan Secara Lokal

Pastikan Python, Node.js, dan npm tersedia. Jalankan backend dan frontend di terminal terpisah.

### 1. Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

API akan tersedia di `http://127.0.0.1:8000`. Database SQLite default dibuat/digunakan di direktori backend.

### 2. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Vite akan menampilkan alamat lokal (umumnya `http://localhost:5173`). Untuk mengarahkan frontend ke API lain, buat `frontend/.env`:

```dotenv
VITE_API_URL=http://127.0.0.1:8000
```

### Variabel Lingkungan Backend

Backend membaca `.env` melalui `python-dotenv`. Buat `backend/.env` untuk mengatur konfigurasi. `SECRET_KEY` wajib diisi; backend berhenti saat startup jika nilainya kosong. Variabel lain yang tidak diisi menggunakan default kode.

```dotenv
APP_NAME=Si-Itik
SECRET_KEY=ganti-dengan-secret-acak-yang-kuat
# DATABASE_URL tidak wajib; default-nya SQLite di backend/si_itik.db

# Opsional: konfigurasi email untuk pengiriman OTP
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM_NAME=Si-Itik Smart Poultry

# Opsional: membuat akun admin awal saat startup jika belum ada
ADMIN_EMAIL=
ADMIN_PASSWORD=
```

Jangan gunakan secret pengembangan untuk deployment atau membagikan berkas `.env`.

### Smoke test kontrol akses API

Dengan backend lokal berjalan di `http://127.0.0.1:8000`, jalankan dari root proyek:

```powershell
python security_smoke.py
```

Skrip hanya mengirim request GET ke API lokal: endpoint terproteksi harus menolak token kosong/palsu dengan HTTP 401, sedangkan katalog gejala publik harus merespons HTTP 200. Skrip ini tidak menguji isolasi kepemilikan antar dua akun.

## Build Produksi

Dari direktori `frontend`:

```powershell
npm run build
```

Hasil build dibuat di `frontend/dist`. Untuk melihat build secara lokal, jalankan `npm run preview`. Frontend dan backend tetap perlu disajikan/dijalankan sesuai lingkungan deployment; backend mengizinkan origin CORS lokal pada port 5173 dan 3000, sehingga origin produksi perlu dikonfigurasi di `backend/main.py`.

## Catatan Teknis dan Batasan

- Akses kamera browser umumnya memerlukan **HTTPS**; `localhost` juga diizinkan browser untuk pengembangan. Izin kamera harus diberikan oleh pengguna.
- Service worker didaftarkan pada build produksi. Cache mencakup shell/berkas statis dan fallback halaman navigasi, tetapi **tidak menyimpan respons `/api/`**; fitur yang memerlukan API tetap membutuhkan koneksi.
- Antrean offline membantu menyimpan perubahan riwayat untuk sinkronisasi saat kembali online. Pemeriksaan baru dan inferensi foto memerlukan API/backend yang terhubung; model foto juga harus tersedia di lokasi yang disebutkan di atas.
- Skrining gejala dan hasil model adalah **alat bantu pemeriksaan awal**, bukan diagnosis veteriner. Konfirmasikan dugaan penyakit dan tindakan penanganan kepada dokter hewan atau petugas kesehatan hewan.
