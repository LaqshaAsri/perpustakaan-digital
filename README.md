# Perpustakaan Digital

Aplikasi perpustakaan digital berbasis web. Pengguna bisa mendaftar, login, mencari buku, dan meminjam buku. Admin bisa melihat rekap seluruh peminjaman.

Aplikasi terdiri dari **3 container**: dua service Node.js (Express) dan satu database MySQL, dijalankan bersamaan menggunakan Compose.

---

## 1. Gambaran Umum

```
Browser
  │
  ├──► catalog-service  (port 3000) ──┐
  │                                   ├──► MySQL (port 3306)
  └──► loan-service     (port 3001) ──┘        │
                                          volume: mysqldata
                                       (data tetap ada walau
                                        container dihapus)
```

| Komponen | Port | Fungsi |
|---|---|---|
| `catalog-service` | 3000 | Tampilan web, login, register, katalog dan pencarian buku |
| `loan-service` | 3001 | Peminjaman buku, halaman "Pinjaman Saya", rekap admin |
| `db` (MySQL 8.4) | 3306 (internal) | Menyimpan tabel `users`, `books`, `loans` |
| `phpmyadmin` | 8081 | Tampilan tabel secara GUI di phpmyadmin |

**Bagian stateless dan stateful**

- Kedua service Node.js bersifat **stateless**: tidak menyimpan data di memori maupun file, sehingga aman di-restart atau diduplikasi.
- Semua data ada di **MySQL** (stateful) dan disimpan di volume `mysqldata`.

**Endpoint kesehatan** (ada di kedua service, dipakai untuk probe):

| Endpoint | Arti |
|---|---|
| `GET /health` | Aplikasi hidup |
| `GET /ready` | Aplikasi hidup dan database bisa diakses |

---

## 2. Struktur Folder

```
perpustakaan-digital/
├── README.md
├── compose.yaml            ← definisi 3 container
├── .env.example            ← contoh konfigurasi
├── .env                    ← konfigurasi asli (buat sendiri, JANGAN di-commit)
├── .gitignore
├── catalog-service/
│   ├── server.js
│   ├── package.json
│   ├── Containerfile
│   ├── .containerignore
│   └── public/             (index.html, login.html, register.html, css/, js/)
└── loan-service/
    ├── server.js
    ├── package.json
    ├── Containerfile
    ├── .containerignore
    └── public/             (loans.html, admin.html, css/, js/)
```

---

## 3. Yang Perlu Disiapkan

| Kebutuhan | Cek dengan | Keterangan |
|---|---|---|
| Podman | `podman --version` | Untuk menjalankan container |
| podman-compose | `py -m podman_compose --version` | Install: `py -m pip install podman_compose` |
| Node.js 18+ | `node -v` | Hanya untuk membuat `package-lock.json` |

Di Windows, pastikan mesin Podman menyala: `podman machine start`.

---

## 4. Cara Menjalankan

Semua perintah dijalankan dari folder `perpustakaan-digital/` (folder yang berisi `compose.yaml`).

### Langkah 1: Buat file `.env`

```bash
cp .env.example .env
```

Buka `.env`, isi seperti ini (password bebas, **tanpa spasi di sekitar `=`** dan tanpa tanda kutip):

```
DB_ROOT_PASSWORD=rootperpus2026
DB_USER=library
DB_PASSWORD=perpus2026
DB_NAME=library
ADMIN_PASSWORD=admin123
```

| Variable | Fungsi |
|---|---|
| `DB_ROOT_PASSWORD` | Password root MySQL |
| `DB_USER` / `DB_PASSWORD` | Akun yang dipakai aplikasi untuk masuk ke database |
| `DB_NAME` | Nama database |
| `ADMIN_PASSWORD` | Password akun `admin` di aplikasi (opsional, bawaan `admin123`) |

> Ini **bukan** password akun pengguna di web. Ini password koneksi aplikasi ke database. Password pengguna tersimpan (dalam bentuk hash) di tabel `users`.

### Langkah 2: Pasang dependency

Cukup sekali, atau setiap kali `package.json` berubah:

```bash
cd catalog-service && npm install && cd ..
cd loan-service && npm install && cd ..
```

### Langkah 3: Jalankan

```bash
py -m podman_compose up -d --build
```

Tunggu sekitar **30 detik** (MySQL butuh waktu untuk siap), lalu cek:

```bash
py -m podman_compose ps
py -m podman_compose logs -f
```

Keluar dari tampilan log dengan `Ctrl+C` (container tetap berjalan).

### Langkah 4: Buka aplikasi

Buka browser ke **http://localhost:3000**

**Tanda berhasil:**
- `py -m podman_compose ps` menampilkan 3 container berstatus **Up**.
- `py -m podman_compose config --services` menampilkan nama service
- Di log muncul `Database siap.` dan `catalog-service jalan di http://localhost:3000`.
- Beberapa baris `Database belum siap (x/30)` di awal itu normal.

### Mengaktifkan

```bash
podman start "nama container"             # aktifkan container dan service
py -m podman_compose up -d                # memperbarui container yang ada tanpa membaca ulang compose.yaml, jika tidak ada dibuat ulang
py -m podman_compose up -d --build        # memperbarui container yang ada dengan cara menjalankan/membaca ulang compose.yaml

```
-d (detached mode) = Menjalankan container di latar belakang, tanpa -d terminal akan menampilkan log container yang aktif

### Menghentikan

```bash
py -m podman_compose stop        # hentikan container
py -m podman_compose down        # hapus container, DATA TETAP AMAN
py -m podman_compose down -v     # hapus DAN HAPUS data (volume ikut terhapus)
```

---

## 5. Akun Bawaan

| Username | Password | Peran |
|---|---|---|
| `admin` | nilai `ADMIN_PASSWORD` di `.env` | Admin (bisa lihat rekap peminjaman) |

Akun pengguna lain dibuat lewat halaman **Daftar**. Database, tabel, akun admin, dan 10 buku awal dibuat **otomatis** saat pertama kali dijalankan, jadi tidak perlu menginstal atau menyiapkan MySQL secara manual.

---

## 6. Melihat Isi Database

Masuk ke MySQL di dalam container:

```bash
podman exec -it library-db mysql -ulibrary -pperpus2026 library
```

Ganti `perpus2026` dengan `DB_PASSWORD` di `.env`. Perhatikan ada **spasi** sebelum kata `library` di akhir. Di Git Bash, jika muncul error `not a TTY`, awali dengan `winpty`.

Di prompt `mysql>`, setiap perintah **harus diakhiri `;`**:

```sql
SHOW TABLES;
SELECT username, name, role FROM users;
SELECT id, title, category FROM books;
SELECT username, title, status, loan_date, return_date FROM loans;
```

Query lain yang berguna:

```sql
SELECT username, title FROM loans WHERE status = 'dipinjam';   -- yang sedang dipinjam
SELECT status, COUNT(*) AS jumlah FROM loans GROUP BY status;  -- rekap per status
DESCRIBE loans;                                                -- struktur tabel
```

Keluar dengan mengetik `exit`.

Selain melalui terminal database bisa dilihat melalui phpmyadmin dengan cara melalui **http://localhost:8081**

> Waktu di database disimpan dalam UTC (selisih 7 jam dari WIB). Di web sudah otomatis ditampilkan sesuai zona waktu browser.
---

## 7. Bukti Persistent Storage

Data database disimpan di **volume** `mysqldata`, bukan di dalam container. Karena itu data tetap ada walau container dihapus.

**Uji 1: hapus semua container**

1. Daftar akun baru dan pinjam satu buku lewat web.
2. Hapus dan buat ulang container (**tanpa** `-v`):
   ```bash
   podman-compose down
   podman-compose up -d
   ```
3. Tunggu ±30 detik, login lagi dengan akun tadi. Akun dan data pinjaman **masih ada**.

**Uji 2: hapus container database saja**

```bash
podman rm -f library-db
podman-compose up -d
```

Login lagi, data tetap ada.

**Melihat volume:**

```bash
podman volume ls
podman volume inspect perpustakaan-digital_mysqldata
```

---

## 8. Backup dan Restore

**Backup** (menghasilkan file `backup.sql`):

```bash
podman exec library-db sh -c 'mysqldump -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' > backup.sql
```

**Restore** dari `backup.sql` (perhatikan `-i`, bukan `-it`):

```bash
podman exec -i library-db sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' < backup.sql
```

**Skenario uji lengkap:**

1. Daftar akun dan pinjam buku, lalu jalankan perintah **backup**.
2. Hapus semua data: `podman-compose down -v`
3. Nyalakan lagi: `podman-compose up -d`, lalu tunggu ±30 detik. Akun tadi sudah **hilang**.
4. Jalankan perintah **restore**.
5. Login dengan akun tadi. Akun dan data pinjaman **kembali**.

> Jangan commit `backup.sql` ke repository karena berisi hash password pengguna.

---

## 9. Publish Image ke Registry

Compose membuat image dengan nama `library-catalog:v1.1` dan `library-loan:v1.1`.

```bash
podman login docker.io
podman tag library-catalog:v1.1 docker.io/USERNAME/library-catalog:v1.1
podman tag library-loan:v1.1 docker.io/USERNAME/library-loan:v1.1
podman push docker.io/USERNAME/library-catalog:v1.1
podman push docker.io/USERNAME/library-loan:v1.1
```

Ganti `USERNAME` dengan username Docker Hub.

**Bukti image bisa dipakai dari mana saja:**

```bash
podman-compose down
podman rmi library-catalog:v1.1 library-loan:v1.1
podman pull docker.io/USERNAME/library-catalog:v1.1
podman pull docker.io/USERNAME/library-loan:v1.1
```

---

## 10. Perintah Berguna

```bash
podman-compose ps                      # status container
podman-compose logs catalog loan       # log request (method, URL, status)
podman logs library-db                 # log database
podman exec -it catalog-app sh         # masuk ke container aplikasi
podman inspect catalog-app             # detail container
podman image prune -f                  # hapus image <none>
```

---

## 11. Troubleshooting

| Gejala | Penyebab | Solusi |
|---|---|---|
| `looking up compose provider failed` | Program compose belum terpasang | `pip install podman-compose`, lalu pakai `podman-compose` (pakai tanda hubung) |
| `can only create exec sessions on running containers` | Container database mati | `podman ps -a`, lalu `podman logs library-db` untuk melihat penyebabnya |
| Log DB: `Database is uninitialized and password option is not specified` | `.env` belum ada, kosong, atau tidak terbaca | Cek `cat .env`, pastikan ada di folder yang sama dengan `compose.yaml`, lalu `podman-compose down -v` dan `up` lagi |
| `Access denied for user 'library'` saat masuk MySQL | Salah ketik (misalnya kurang spasi sebelum nama database) atau password beda dengan `.env` | Cek perintah dan password. Jika `.env` diganti setelah database dibuat: `podman-compose down -v`, `podman volume rm perpustakaan-digital_mysqldata`, lalu `up` lagi |
| Log aplikasi: `Database belum siap` terus-menerus | Database crash atau password tidak cocok | `podman logs library-db` |
| Error SQL `You have an error in your SQL syntax` | Lupa `;` di akhir perintah | Akhiri setiap perintah dengan `;`. Jika prompt jadi `->`, ketik `\c` untuk membatalkan |
| Tombol "Pinjam": "Loan service tidak dapat dihubungi" | Container `loan-app` mati atau port 3001 bentrok | `podman-compose ps` dan `podman-compose logs loan` |
| `port is already allocated` | Port 3000/3001 dipakai aplikasi lain | Hentikan aplikasi lain atau ubah mapping port di `compose.yaml` |
| Perubahan kode tidak terlihat | Image lama masih dipakai | `podman-compose up -d --build` |

---

## 12. Catatan dan Keterbatasan

- Login dibuat sederhana: sesi disimpan di `localStorage` browser, dan `loan-service` membaca identitas dari header `x-username` dan `x-role`. Cukup untuk keperluan tugas, belum untuk produksi.
- Password pengguna disimpan sebagai hash (scrypt + salt), bukan teks asli.
- `catalog-service` memanggil `loan-service` lewat `hostname:3001` (lihat `public/js/config.js`). Pengaturan ini perlu disesuaikan saat dipindah ke Kubernetes.

---

## 13. Progress Proyek UAS

- [x] Migrasi data ke MySQL
- [x] Aplikasi multi-container dengan Compose
- [x] Persistent storage dengan volume
- [ ] Bukti uji persistensi dan backup/restore (screenshot)
- [ ] Endpoint `/metrics` untuk Prometheus
- [ ] Deployment Kubernetes (Deployment, Service, ConfigMap, Secret, PV/PVC, probe)
- [ ] Self-healing, HPA, rolling update dan rollback
- [ ] CI/CD
- [ ] Monitoring dengan Prometheus dan Grafana
