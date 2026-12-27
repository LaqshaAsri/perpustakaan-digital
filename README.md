# Perpustakaan Digital

Aplikasi perpustakaan berbasis web. Pengguna bisa mendaftar, login, mencari, meminjam, dan mengembalikan buku. Admin bisa melihat rekap seluruh peminjaman.

## 1. Arsitektur

```
Browser
  ├──► catalog-service (3000) ──┐
  └──► loan-service    (3001) ──┼──► MySQL (3306) ──► volume / PVC
  └──► phpMyAdmin      (8081) ──┼
  └──► prometheus      (9090) ──┼──► Dashboard
  └──► grafana         (3002) ──┘
```

Kedua service Node.js bersifat stateless. Semua data tersimpan di MySQL.

| Endpoint (kedua service) | Arti |
|---|---|
| `GET /health` | Aplikasi hidup |
| `GET /ready` | Database bisa diakses |
| `GET /metrics` | Metrik untuk Prometheus |

## 2. Struktur Folder

```
perpustakaan-digital/
├── .github/
│   └── workflows/
│       └── cicd.yml                  # Pipeline otomatis GitHub Actions (Test, Build, & Push ke Docker Hub)
├── catalog-service/                  # Layanan katalog buku & autentikasi pengguna
│   ├── public/                       # Aset antarmuka web (HTML, CSS, JS untuk halaman utama, login, register)
│   ├── .dockerignore                 # Daftar file/folder yang diabaikan saat build image Docker
│   ├── Dockerfile                    # Instruksi build container image untuk catalog-service
│   ├── package.json                  # Daftar dependensi Node.js (express, mysql2, prom-client)
│   ├── package-lock.json             # Pengunci versi dependensi Node.js
│   └── server.js                     # Kode utama backend API katalog & ekspos endpoint /metrics
├── loan-service/                     # Layanan peminjaman, pengembalian, & rekap admin
│   ├── data/                         # Folder penyimpanan data JSON lama (sebelum migrasi ke MySQL)
│   ├── public/                       # Aset antarmuka web (HTML, CSS, JS untuk halaman pinjaman & admin)
│   ├── .dockerignore                 # Daftar file/folder yang diabaikan saat build image Docker
│   ├── Dockerfile                    # Instruksi build container image untuk loan-service
│   ├── package.json                  # Daftar dependensi Node.js (express, mysql2, prom-client)
│   ├── package-lock.json             # Pengunci versi dependensi Node.js
│   └── server.js                     # Kode utama backend API peminjaman & ekspos endpoint /metrics
├── k8s/                              # Kumpulan manifest konfigurasi orkestrasi Kubernetes
│   ├── namespace.yaml                # Isolasi ruang kerja cluster (namespace: perpustakaan)
│   ├── configmap.yaml                # Konfigurasi variabel lingkungan non-sensitif (DB_HOST, DB_PORT, dll.)
│   ├── secret.example.yaml           # Contoh template konfigurasi Secret untuk referensi repositori
│   ├── pv.yaml                       # Definisi PersistentVolume untuk penyimpanan fisik database
│   ├── pvc.yaml                      # Permintaan klaim penyimpanan persisten (PersistentVolumeClaim) MySQL
│   ├── mysql-deployment.yaml         # Konfigurasi Pod database MySQL 8.4 terhubung dengan PVC
│   ├── mysql-service.yaml            # Jaringan internal (ClusterIP) untuk akses database MySQL
│   ├── catalog-deployment.yaml       # Konfigurasi Pod & resource limits untuk catalog-service
│   ├── catalog-service.yaml          # Ekspos jaringan (NodePort) & label monitoring untuk catalog-service
│   ├── loan-deployment.yaml          # Konfigurasi Pod & resource limits untuk loan-service
│   ├── loan-service.yaml             # Ekspos jaringan (NodePort) & label monitoring untuk loan-service
│   ├── phpmyadmin-deployment.yaml    # Konfigurasi Pod antarmuka administrasi database phpMyAdmin
│   ├── phpmyadmin-service.yaml       # Ekspos jaringan (NodePort) untuk akses phpMyAdmin
│   └── servicemonitor.yaml           # Konfigurasi scraping metrik Prometheus dari endpoint /metrics
├── loan-data/                        # Direktori cadangan data JSON lama (arsip sebelum memakai database MySQL)
├── .env.example                      # Template variabel lingkungan sebagai panduan konfigurasi awal
├── .gitignore                        # Daftar file sensitif & folder besar (.env, secret.yaml, node_modules) yang diabaikan Git
├── backup.sql                        # File cadangan (dump) struktur dan data awal database MySQL
├── compose.yaml                      # Orkestrasi multi-container lokal untuk Podman Compose / Docker Compose
└── README.md                         # Dokumentasi lengkap arsitektur, cara instalasi, dan cara pengujian proyek
```

## 3. Persiapan
- Podman dan podman-compose (`py -m pip install podman_compose`)
- Minikube dan kubectl
- Helm (untuk monitoring)
- Node.js 20 (hanya jika ingin mengubah dependency)
- Perintah dijalankan dari folder `perpustakaan-digital/` memakai **Git Bash**.
- Download folder proyek kemudian install dependency di kedua service (`npm install`)
- Di Windows, nyalakan Podman dulu dengan `podman machine start`. 

## 4. Menjalankan dengan Compose

Buat file `.env`, lalu ganti password di dalamnya (tanpa spasi di sekitar `=`):

```bash
cp .env.example .env
```

| Variabel | Fungsi |
|---|---|
| `DB_ROOT_PASSWORD` | Password root MySQL |
| `DB_USER`, `DB_PASSWORD` | Akun database untuk aplikasi |
| `DB_NAME` | Nama database |
| `ADMIN_PASSWORD` | Password awal akun `admin` di aplikasi (bawaan `admin123`) |

`ADMIN_PASSWORD` hanya dipakai saat akun `admin` pertama kali dibuat.

Jalankan:

```bash
py -m podman_compose up -d --build
py -m podman_compose ps
py -m podman_compose logs -f      # Ctrl+C untuk keluar
```

Tunggu MySQL siap, lalu buka http://localhost:3000. Tanda berhasil: empat container berstatus Up dan log menampilkan `Database siap.`

Jika pakai localhost halaman tidak tampil karena layanan penerus jaringan (port-forwarding otomatis / gvproxy) antara mesin virtual WSL Podman dengan localhost Windows sedang tidak aktif. Pakai IP internal WSL, caranya:
```bash
podman machine ssh "ip -4 addr show eth0 | grep inet"
```
Ambil IP sebelum tanda miring

| Perintah | Fungsi |
|---|---|
| `py -m podman_compose up -d` | Menjalankan di latar belakang |
| `py -m podman_compose up -d --build` | Membangun ulang image lalu menjalankan |
| `py -m podman_compose stop` | Menghentikan container |
| `py -m podman_compose down` | Menghapus container, data tetap ada |
| `py -m podman_compose down -v` | Menghapus container **dan data** |

## 5. Kubernetes (Minikube)
Docker Engine berjalan
Minikube berjalan (bila belum `minikube start`)
```bash
minikube status
```
Kubectl ready
```bash
kubectl get nodes
```

### Build image

```bash
minikube start
minikube image build -t library-catalog:v1.1 ./catalog-service
minikube image build -t library-loan:v1.1 ./loan-service
```
Cek hasil build
```bash
minikube image ls --format table | grep -E "library-catalog|library-loan"
```

Untuk memakai `Containerfile`, tambahkan opsi `-f Containerfile`.

### Secret

Salin contoh, lalu ganti password.

```bash
cp k8s/secret.example.yaml k8s/secret.yaml
```

### Deploy

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secret.yaml
kubectl apply -f k8s/pv.yaml
kubectl apply -f k8s/pvc.yaml
kubectl apply -f k8s/mysql-deployment.yaml
kubectl apply -f k8s/mysql-service.yaml
kubectl apply -f k8s/catalog-deployment.yaml
kubectl apply -f k8s/catalog-service.yaml
kubectl apply -f k8s/loan-deployment.yaml
kubectl apply -f k8s/loan-service.yaml
kubectl apply -f k8s/phpmyadmin-deployment.yaml
kubectl apply -f k8s/phpmyadmin-service.yaml
kubectl apply -f k8s/servicemonitor.yaml
```

Cek Pastikan Semua Ready 1/1 (Tunggu bila perlu)
```bash
kubectl get pods,svc,pvc -n perpustakaan
```

### Akses aplikasi

Jalankan tiap perintah di terminal terpisah:

```bash
kubectl port-forward svc/catalog-service 3000:3000 -n perpustakaan
kubectl port-forward svc/loan-service 3001:3001 -n perpustakaan
kubectl port-forward svc/phpmyadmin-service 8081:80 -n perpustakaan
```

Gunakan `port-forward`, karena link antar service mengarah ke port 3000 dan 3001.

## 6. Monitoring

1. Install helm, tambahkan repository Helm dan instal stack Prometheus + Grafana ke namespace monitoring:
```bash
helm version
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
kubectl create namespace monitoring
helm install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring \
  --set prometheus.prometheusSpec.serviceMonitorSelectorNilUsesHelmValues=false
```

2. Cek status Pod di namespace monitoring:
```bash
kubectl get pods -n monitoring
```

3. Jalankan tiap `port-forward` di terminal terpisah:
```bash
kubectl port-forward -n monitoring svc/monitoring-kube-prometheus-prometheus 9090:9090
kubectl port-forward -n monitoring svc/monitoring-grafana 3002:80
```

4. Prometheus ada di http://localhost:9090 dan Grafana di http://localhost:3002 (user `admin`). Password Grafana:
```bash
kubectl get secret -n monitoring monitoring-grafana -o jsonpath="{.data.admin-password}" | base64 -d
```