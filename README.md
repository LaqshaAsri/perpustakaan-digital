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

## 5. Uji Persistent Storage
1. Lakukan Peminjaman Agar Data Bertambah
2. Hapus Container:
```bash
py -m podman_compose down
```
3. Build Ulang Container
```bash
py -m podman_compose up -d --build
```
4. Pastikan Semua Container Berstatus UP
```bash
py -m podman_compose ps
```
5. Cek Data di Halaman phpmyadmin

## 6. Backup dan Restore

```bash
# Backup
podman exec library-db sh -c 'exec mysqldump --no-tablespaces -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' > backup.sql

# Restore
podman exec -i library-db sh -c 'exec mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' < backup.sql
```

File `backup.sql` berisi data pengguna, jadi jangan di-commit.

## 7. Kubernetes (Minikube)
Docker Desktop berjalan
Minikube berjalan (bila belum`minikube start`)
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

## 8. Pengujian

### Persistent storage

Ambil nama Pod MySQL aktif:
```bash
MYSQL_POD=$(kubectl get pod -n perpustakaan -l app=mysql -o jsonpath="{.items[0].metadata.name}")
```

Catat jumlah data awal
```bash
kubectl exec -n perpustakaan $MYSQL_POD -- sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SHOW TABLES; SELECT COUNT(*) AS total_buku FROM books; SELECT COUNT(*) AS total_peminjaman FROM loans; SELECT COUNT(*) AS total_user FROM users;"'
```

Hapus Pod MySQL, tunggu sampai 1/1 (Ctrl+C untuk keluar)
```bash
kubectl delete pod -n perpustakaan -l app=mysql
kubectl get pods -n perpustakaan -l app=mysql -w
```

Cek Data Sekarang Pastikan PVS Tetap Bound & Data Utuh (Angka dibawah nama table = jumlah data)
```bash
kubectl get pvc -n perpustakaan

NEW_MYSQL_POD=$(kubectl get pod -n perpustakaan -l app=mysql -o jsonpath="{.items[0].metadata.name}")

kubectl exec -n perpustakaan "$NEW_MYSQL_POD" -- sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SELECT COUNT(*) AS total_buku FROM books; SELECT COUNT(*) AS total_peminjaman FROM loans; SELECT COUNT(*) AS total_user FROM users;"'
```

### Self-healing

Aktifkan metrics-server
```bash
minikube addons enable metrics-server
```

Cek Replica Aplikasi
```bash
kubectl get pods -n kube-system -l k8s-app=metrics-server
kubectl get deploy -n perpustakaan
```
Jalankan Minimal 2 Pod Aplikasi
```bash
kubectl scale deployment catalog -n perpustakaan --replicas=2
kubectl get pods -n perpustakaan -l app=catalog -w
```

Uji Self-Healing
```bash
CATALOG_POD=$(kubectl get pod -n perpustakaan -l app=catalog -o jsonpath="{.items[0].metadata.name}")
echo "Menghapus: $CATALOG_POD"
kubectl delete pod -n perpustakaan "$CATALOG_POD"
kubectl get pods -n perpustakaan -l app=catalog -w
```


### Horizontal Pod Autoscaler

1. Pasang HPA (Min 2, Max 6 Pod)
```bash
kubectl autoscale deployment catalog -n perpustakaan --min=2 --max=6 --cpu-percent=50
kubectl get hpa -n perpustakaan -w
```

2. Terminal 1, beri beban (Ctrl+C untuk berhenti):
```bash
MSYS_NO_PATHCONV=1 kubectl run -n perpustakaan load-test --rm -i --tty --image=busybox:1.36 --restart=Never -- /bin/sh -c "while true; do wget -q -O- http://catalog-service:3000/ >/dev/null; done"
```

3. Terminal 2, pantau pod:
```bash
kubectl get pods -n perpustakaan -l app=catalog -w
```

4. Terminal 3, pantau hpa:
```bash
kubectl get hpa -n perpustakaan -w
```
Jumlah Pod naik saat CPU melewati 50% dan turun beberapa menit setelah beban berhenti.

## 9. CI/CD

Workflow `.github/workflows/cicd.yml` berjalan otomatis saat ada push ke `main` (dengan filter path pada layanan, manifest `k8s/`, dan file workflow), mencakup pengujian/dependensi, build & push image ke Docker Hub (`library-catalog` dan `library-loan` dengan tag `sha-<commit>` dan `latest`), lalu deploy ke Minikube melalui self-hosted runner.

Secret yang dibutuhkan di GitHub:
| Secret | Isi |
|---|---|
| `DOCKERHUB_USERNAME` | Username Docker Hub |
| `DOCKERHUB_TOKEN` | Access token Docker Hub |
| `KUBECONFIG_B64` | Hasil `kubectl config view --raw --minify --flatten \| base64 -w 0` (disimpan sebagai arsip/referensi; runner self-hosted lokal menggunakan konfigurasi cluster Minikube aktif di mesin host) |

##### Cara Uji CI/CD
1. Setelah Runner berhasil diinstal jalankan Self-hosted runner
```powershell
.\run.cmd
```
2. Lakukan perubahan pada kode kemudian git push
3. Setelah seluruh job hijau
4. Cek apakah tag image di cluster sudah berubah ke SHA commit terbaru
```bash
TAG="sha-$(git rev-parse HEAD)" ; echo $TAG
```
5. Verifikasi Status Deployment
```bash
kubectl get deployment catalog -n perpustakaan -o jsonpath='{.spec.template.spec.containers[0].image}'; echo ""
kubectl get deployment loan -n perpustakaan -o jsonpath='{.spec.template.spec.containers[0].image}'; echo ""

kubectl get pods -n perpustakaan -l 'app in (catalog,loan)' -o wide

kubectl rollout history deployment/catalog -n perpustakaan
kubectl rollout history deployment/loan -n perpustakaan
```
### Rolling update dan rollback

Ubah sedikit tampilan katalog, lalu:
1. `git push` ke `main` dan tunggu pipeline CI/CD (`test-and-build` & `deploy` di self-hosted runner) selesai.
2. Verifikasi rolling update & tag saat ini

##### Uji Rollback
1. Cek history untuk mengetahui posisi versi berada di rev berapa
```bash
kubectl rollout status deployment/catalog -n perpustakaan --timeout=180s
```

2. Rollback
```bash
kubectl rollout undo deployment/catalog -n perpustakaan --to-revision=(no rev)
kubectl rollout status deployment/catalog -n perpustakaan --timeout=180s
```

3. Cek tag setelah rollback & tampilan aplikasi:
```bash
kubectl get deployment catalog -n perpustakaan -o jsonpath='{.spec.template.spec.containers[0].image}'; echo ""
kubectl rollout history deployment/catalog -n perpustakaan
```

4. (Opsional, jika ingin kembali ke versi terbaru setelah uji rollback):
```bash
kubectl rollout undo deployment/catalog -n perpustakaan --to-revision=(no rev)
kubectl rollout status deployment/catalog -n perpustakaan --timeout=180s
```

## 10. Monitoring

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

##### Bukti Prometheus Mengambil Metrik & Jalankan Query PromQL
1. Cek Target Scraping (Pastikan Semua UP)
```bash
kubelet
kube-state-metrics
node-exporter
```

##### Query PromQL
| Query | Fungsi |
|---|---|
| `count(kube_pod_status_phase{namespace="perpustakaan", phase="Running"}) by (pod)` | Status/Jumlah Pod Running |
| `max(rate(container_cpu_usage_seconds_total{namespace="perpustakaan", container!="", container!="POD"}[5m])) by (pod)` | Penggunaan CPU per Pod (core) |
| `max(container_memory_working_set_bytes{namespace="perpustakaan", container!="", container!="POD"}) by (pod)` | Penggunaan Memory per Pod |
| `sum(rate(http_requests_total{namespace="perpustakaan"}[5m])) by (job)` | Request Rate |
| `100 * sum(rate(http_requests_total{namespace="perpustakaan", status=~"4..\|5.."}[5m])) by (job) / clamp_min(sum(rate(http_requests_total{namespace="perpustakaan"}[5m])) by (job), 1e-9)` | Error Rate (% HTTP 4xx & 5xx) |
| `histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket{namespace="perpustakaan"}[5m])) by (le, job))` | Response Time / Latency p95 (detik) |


##### Jalankan Skenario Error Dulu Untuk Cek Error Rate
Perintah ini akan mengakses URL fiktif (/halaman-tidak-ada) di dalam catalog-service sebanyak 20 kali secara beruntun agar server memberikan respons 404 Not Found dan Meningkatkan persentase Error Rate
```bash
kubectl exec -n perpustakaan deploy/catalog -- sh -c 'for i in $(seq 1 20); do wget -qO- http://localhost:3000/halaman-tidak-ada >/dev/null 2>&1; done'
```