const express = require("express");
const path = require("path");
const mysql = require("mysql2/promise");
const crypto = require("crypto");
const client = require("prom-client");

const app = express();
const PORT = process.env.PORT || 3001;
const APP_ENV = process.env.APP_ENV || "development";

function createMetricsMiddleware(serviceName) {
  const register = new client.Registry();
  register.setDefaultLabels({ service: serviceName });
  client.collectDefaultMetrics({ register });

  const httpRequestsTotal = new client.Counter({
    name: "http_requests_total",
    help: "Total permintaan HTTP",
    labelNames: ["service", "method", "route", "status"],
    registers: [register],
  });

  const httpRequestDurationSeconds = new client.Histogram({
    name: "http_request_duration_seconds",
    help: "Durasi respons HTTP dalam detik",
    labelNames: ["service", "method", "route", "status"],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [register],
  });

  function middleware(req, res, next) {
    if (req.path === "/metrics") return next();

    const end = httpRequestDurationSeconds.startTimer();
    res.on("finish", () => {
      const route = req.route?.path || req.path || "unknown";
      const labels = {
        service: serviceName,
        method: req.method,
        route,
        status: String(res.statusCode),
      };
      httpRequestsTotal.inc(labels);
      end(labels);
    });
    next();
  }

  async function handler(req, res) {
    res.set("Content-Type", register.contentType);
    res.end(await register.metrics());
  }

  return { middleware, handler };
}

const metrics = createMetricsMiddleware("loan-service");
app.use(metrics.middleware);
app.get("/metrics", metrics.handler);

// ===== Koneksi database (semua dari environment variable) =====
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "library",
  password: process.env.DB_PASSWORD || "library",
  database: process.env.DB_NAME || "library",
  waitForConnections: true,
  connectionLimit: 10,
  timezone: "Z",
  allowPublicKeyRetrieval: true,
});

// Alias kolom supaya JSON tetap camelCase (frontend tidak perlu diubah)
const LOAN_COLS = `id, book_id AS bookId, title, author, username,
  loan_date AS loanDate, due_date AS dueDate, return_date AS returnDate, status`;

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS loans (
      id          VARCHAR(36)  NOT NULL PRIMARY KEY,
      book_id     INT          NOT NULL,
      title       VARCHAR(200) NOT NULL,
      author      VARCHAR(150) NOT NULL DEFAULT '-',
      username    VARCHAR(50)  NOT NULL,
      loan_date   DATETIME(3)  NOT NULL,
      due_date    DATETIME(3)  NOT NULL,
      return_date DATETIME(3)  NULL,
      status      VARCHAR(20)  NOT NULL DEFAULT 'dipinjam',
      INDEX idx_loans_username (username)
    )`);
}

async function initWithRetry(retries = 30, delayMs = 2000) {
  for (let i = 1; i <= retries; i++) {
    try {
      await initDb();
      console.log("Database siap.");
      return;
    } catch (err) {
      console.log(`Database belum siap (${i}/${retries}): ${err.message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  console.error("Gagal konek database, keluar.");
  process.exit(1);
}

app.use(express.json());

// Logging: method, URL, status code -> stdout
app.use((req, res, next) => {
  res.on("finish", () => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${res.statusCode}`);
  });
  next();
});

// CORS: katalog (port 3000) memanggil API ini (port 3001)
app.use((req, res, next) => {
  res.set({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, x-username, x-role",
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
  });
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/loans", (req, res) => res.sendFile(path.resolve(__dirname, "public", "loans.html")));
app.get("/admin", (req, res) => res.sendFile(path.resolve(__dirname, "public", "admin.html")));

const onlyAdmin = (req, res, next) => (req.get("x-role") === "admin" ? next() : res.status(403).json({ message: "Khusus admin." }));
const serverError = (res, err) => {
  console.error(err);
  res.status(500).json({ message: "Terjadi kesalahan server." });
};
const getLoan = async (id) => (await pool.query(`SELECT ${LOAN_COLS} FROM loans WHERE id = ?`, [id]))[0][0];

// ===== API =====
app.get("/health", (req, res) => res.json({ status: "ok", env: APP_ENV }));

app.get("/ready", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ready" });
  } catch {
    res.status(503).json({ status: "db-unavailable" });
  }
});

// Buat peminjaman baru
app.post("/api/loans", async (req, res) => {
  const { bookId, title, author, username } = req.body || {};
  if (!bookId || !title || !username) return res.status(400).json({ message: "Data peminjaman tidak lengkap." });
  try {
    const [dup] = await pool.query("SELECT 1 FROM loans WHERE username=? AND book_id=? AND status='dipinjam'", [username, bookId]);
    if (dup.length) return res.status(409).json({ message: "Buku ini masih Anda pinjam." });

    const now = new Date();
    const due = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 hari
    const id = crypto.randomUUID();
    await pool.query(
      `INSERT INTO loans (id, book_id, title, author, username, loan_date, due_date, status)
       VALUES (?,?,?,?,?,?,?,'dipinjam')`,
      [id, bookId, title, author || "-", username, now, due],
    );
    res.status(201).json(await getLoan(id));
  } catch (err) {
    serverError(res, err);
  }
});

// Pinjaman milik user yang sedang login
app.get("/api/loans", async (req, res) => {
  const username = req.get("x-username");
  if (!username) return res.status(401).json({ message: "Belum login." });
  try {
    const [rows] = await pool.query(`SELECT ${LOAN_COLS} FROM loans WHERE username=? ORDER BY loan_date ASC`, [username]);
    res.json(rows);
  } catch (err) {
    serverError(res, err);
  }
});

// Kembalikan buku (pemilik atau admin)
app.put("/api/loans/:id/return", async (req, res) => {
  try {
    const loan = await getLoan(req.params.id);
    if (!loan) return res.status(404).json({ message: "Data tidak ditemukan." });
    if (req.get("x-role") !== "admin" && req.get("x-username") !== loan.username) {
      return res.status(403).json({ message: "Bukan pinjaman Anda." });
    }
    await pool.query("UPDATE loans SET status='dikembalikan', return_date=? WHERE id=?", [new Date(), req.params.id]);
    res.json(await getLoan(req.params.id));
  } catch (err) {
    serverError(res, err);
  }
});

// Rekap admin
app.get("/api/admin/loans", onlyAdmin, async (req, res) => {
  const q = String(req.query.q || "").trim().toLocaleLowerCase("id-ID");

  const dateText = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return [date.toISOString(), date.toLocaleDateString("id-ID"), date.toLocaleDateString("en-CA")].join(" ");
  };

  try {
    const [loans] = await pool.query(`SELECT ${LOAN_COLS} FROM loans ORDER BY loan_date ASC`);
    const filtered = q
      ? loans.filter((l) =>
          [l.username, l.title, dateText(l.loanDate), dateText(l.dueDate), dateText(l.returnDate)]
            .join(" ")
            .toLocaleLowerCase("id-ID")
            .includes(q),
        )
      : loans;
    res.json(filtered);
  } catch (err) {
    serverError(res, err);
  }
});

app.get("/api/admin/stats", onlyAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT COUNT(*) AS total,
             COALESCE(SUM(status='dipinjam'), 0) AS dipinjam,
             COALESCE(SUM(status='dikembalikan'), 0) AS dikembalikan
      FROM loans`);
    const r = rows[0];
    res.json({ total: Number(r.total), dipinjam: Number(r.dipinjam), dikembalikan: Number(r.dikembalikan) });
  } catch (err) {
    serverError(res, err);
  }
});

// ===== UI (file statis) =====
app.use(express.static(path.join(__dirname, "public")));
app.get("/", (req, res) => res.redirect("/loans"));

initWithRetry().then(() => {
  app.listen(PORT, () => console.log(`loan-service jalan di http://localhost:${PORT} (APP_ENV=${APP_ENV})`));
});
