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

Build
```bash
minikube image build -t library-catalog:v1.1 ./catalog-service
minikube image build -t library-loan:v1.1 ./loan-service
pakai opsi -f jika memakai Containerfile
```

Cek hasil Build
```bash
minikube image ls --format table | grep -E "library-catalog|library-loan"
```

Menerapkan Manifest Kubernetes ke Minikube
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
```

Cek Pastikan Semua Ready 1/1 (Tunggu bila perlu)
```bash
kubectl get pods -n perpustakaan
kubectl get svc -n perpustakaan
```

Cek Nama Service
```bash
kubectl get svc -n perpustakaan
```

Jalankan Aplikasi Pakai Port Forwarding Agar Port Tidak Acak (Setiap Perintah Buka Di Terminal Berbeda)
```bash
kubectl port-forward svc/catalog-service 3000:3000 -n perpustakaan
kubectl port-forward svc/loan-service 3001:3001 -n perpustakaan
kubectl port-forward svc/phpmyadmin-service 8081:80 -n perpustakaan
```

Tes Persistent Memory
Pastikan Dulu Manifest Sudah Ter-apply di Namespace Perpustakaan

```bash
kubectl apply -f k8s/mysql-deployment.yaml -f k8s/catalog-deployment.yaml -f k8s/loan-deployment.yaml
```

Cek PV, PVC, dan Pod MySQL

```bash
kubectl get pv = Bound
kubectl get pvc -n perpustakaan = Bound
kubectl get pods -n perpustakaan -l app=mysql -o wide = 1/1
```

Catat Data Awal
Ambil nama Pod MySQL aktif:
```bash
MYSQL_POD=$(kubectl get pod -n perpustakaan -l app=mysql -o jsonpath="{.items[0].metadata.name}")
```

Cek Perubahan Data (Angka dibawah nama table = jumlah data)
```bash
kubectl exec -n perpustakaan $MYSQL_POD -- sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SHOW TABLES; SELECT COUNT(*) AS total_buku FROM books; SELECT COUNT(*) AS total_peminjaman FROM loans; SELECT COUNT(*) AS total_user FROM users;"'
```

```bash
Hapus Pod & Build Ulang (Pastikan 1/1)
kubectl delete pod -n perpustakaan $MYSQL_POD
kubectl get pods -n perpustakaan -l app=mysql -w
```

Pastikan PVS Tetap Bound & Data Utuh (Angka dibawah nama table = jumlah data)
```bash
kubectl get pvc -n perpustakaan
NEW_MYSQL_POD=$(kubectl get pod -n perpustakaan -l app=mysql -o jsonpath="{.items[0].metadata.name}")
kubectl exec -n perpustakaan "$NEW_MYSQL_POD" -- sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SELECT COUNT(*) AS total_buku FROM books; SELECT COUNT(*) AS total_peminjaman FROM loans; SELECT COUNT(*) AS total_user FROM users;"'
```

Self-Healing
Aktifkan metrics-server & Cek Replica Aplikasi
```bash
minikube addons enable metrics-server
kubectl get pods -n kube-system -l k8s-app=metrics-server
kubectl get deploy -n perpustakaan
```

```bash
Jalankan Minimal 2 Pod Aplikasi & Uji Self-Healing
kubectl scale deployment catalog -n perpustakaan --replicas=2
kubectl get pods -n perpustakaan -l app=catalog -w
```

Ambil salah satu Pod lalu hapus untuk membuktikan self-healing:
```bash
CATALOG_POD=$(kubectl get pod -n perpustakaan -l app=catalog -o jsonpath="{.items[0].metadata.name}")
echo "Menghapus: $CATALOG_POD"
kubectl delete pod -n perpustakaan "$CATALOG_POD"
kubectl get pods -n perpustakaan -l app=catalog -w
```

Horizontal Pod Autoscaler (HPA)
Pasang HPA (Min 2, Max 6 Pod)
```bash
kubectl autoscale deployment catalog -n perpustakaan --min=2 --max=6 --cpu-percent=50
kubectl get hpa -n perpustakaan -w
```

Uji Beban CPU & Amati Scale-Out / Scale-In (Buka di Terminal Baru)
```bash
MSYS_NO_PATHCONV=1 kubectl run -n perpustakaan load-test --rm -i --tty --image=busybox:1.36 --restart=Never -- /bin/sh -c "while true; do wget -q -O- http://catalog-service:3000/ >/dev/null; done"
```

Buka 2 Terminal Baru Untuk Pantau Pod dan HPA (Jalankan di 2 Terminal Berbeda)
```bash
kubectl get pods -n perpustakaan -l app=catalog -w (khusus memantau Pod catalog yang bertambah/berkurang)
kubectl get hpa -n perpustakaan -w (cek persentase CPU dan Replika yang bertambah)
```
Ketika selesai Uji Beban CPU, pada terminal Uji Beban matikan proses tersebut CTRL + C, kemudian pantau lagi Pod dan HPA nya (Pemantauan Pod dan HPA memerlukan waktu yang lama untuk menurun kembali, lakukan restart perintah bila dirasa tidak ada perubahan). Pod kembali akan jadi 2 dan HPA menunjukkan persentase CPU dibawah 50% dan Replika berkurang.

CI/CD
Setelah Buat Repo Atur Secrets
Cek KUBECONFIG_B64: kubectl config view --raw --minify --flatten | base64 -w 0
Cek SHA: TAG="sha-$(git rev-parse HEAD)" ; echo $TAG

Tangani Deploy Gagal & Rollout Aktual ke Minikube
```bash
IMAGE="laqsha/library-catalog:sha-74319ff"
docker pull "$IMAGE"
minikube image load "$IMAGE"
kubectl set image deployment/catalog catalog="$IMAGE" -n perpustakaan
kubectl rollout status deployment/catalog -n perpustakaan --timeout=180s
```

Verifikasi Status Deployment
```bash
kubectl get deployment catalog -n perpustakaan -o jsonpath='{.spec.template.spec.containers[0].image}'; echo ""
kubectl get pods -n perpustakaan -l app=catalog -o wide
kubectl rollout history deployment/catalog -n perpustakaan
CHANGE-CAUSE (<none>) karena Kubernetes tidak mengisi catatan perubahan secara otomatis kecuali di-annotate.
```