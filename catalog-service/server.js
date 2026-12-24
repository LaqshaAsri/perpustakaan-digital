const express = require("express");
const crypto = require("crypto");
const path = require("path");
const mysql = require("mysql2/promise");
const client = require("prom-client");

const app = express();
const PORT = process.env.PORT || 3000;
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

const metrics = createMetricsMiddleware("catalog-service");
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

app.use(express.json());

// Logging: method, URL, status code -> stdout
app.use((req, res, next) => {
  res.on("finish", () => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${res.statusCode}`);
  });
  next();
});

app.get("/", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.get("/login", (req, res) => res.sendFile(path.join(__dirname, "public", "login.html")));
app.get("/register", (req, res) => res.sendFile(path.join(__dirname, "public", "register.html")));

const hashPassword = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString("hex");

const SEED_BOOKS = [
  [1, "Laskar Pelangi", "Andrea Hirata", "Novel", 2005],
  [2, "Bumi Manusia", "Pramoedya Ananta Toer", "Novel", 1980],
  [3, "Negeri 5 Menara", "Ahmad Fuadi", "Novel", 2009],
  [4, "Filosofi Teras", "Henry Manampiring", "Pengembangan Diri", 2018],
  [5, "Atomic Habits", "James Clear", "Pengembangan Diri", 2018],
  [6, "Clean Code", "Robert C. Martin", "Teknologi", 2008],
  [7, "Eloquent JavaScript", "Marijn Haverbeke", "Teknologi", 2018],
  [8, "Sapiens", "Yuval Noah Harari", "Sejarah", 2011],
  [9, "Sejarah Indonesia Modern", "M.C. Ricklefs", "Sejarah", 2008],
  [10, "Algoritma dan Struktur Data", "Rinaldi Munir", "Teknologi", 2016],
];

// Buat tabel + seed. Aman dijalankan bersamaan oleh banyak Pod (IF NOT EXISTS / INSERT IGNORE)
async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      username      VARCHAR(50)  NOT NULL PRIMARY KEY,
      name          VARCHAR(100) NOT NULL,
      role          VARCHAR(20)  NOT NULL DEFAULT 'user',
      salt          VARCHAR(32)  NOT NULL,
      password_hash VARCHAR(128) NOT NULL
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS books (
      id       INT          NOT NULL PRIMARY KEY,
      title    VARCHAR(200) NOT NULL,
      author   VARCHAR(150) NOT NULL,
      category VARCHAR(80)  NOT NULL,
      \`year\`   INT          NOT NULL
    )`);

  const adminPw = process.env.ADMIN_PASSWORD || "admin123";
  const salt = crypto.randomBytes(8).toString("hex");
  await pool.query(
    "INSERT IGNORE INTO users (username, name, role, salt, password_hash) VALUES ('admin', 'Administrator', 'admin', ?, ?)",
    [salt, hashPassword(adminPw, salt)],
  );

  for (const b of SEED_BOOKS) {
    await pool.query("INSERT IGNORE INTO books (id, title, author, category, `year`) VALUES (?,?,?,?,?)", b);
  }
}

// DB sering belum siap saat app start -> coba ulang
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

const serverError = (res, err) => {
  console.error(err);
  res.status(500).json({ message: "Terjadi kesalahan server." });
};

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

app.post("/api/register", async (req, res) => {
  const { name, username, password } = req.body || {};
  if (!name || !username || !password) return res.status(400).json({ message: "Semua field wajib diisi." });
  if (username.length < 3) return res.status(400).json({ message: "Username minimal 3 karakter." });
  if (password.length < 6) return res.status(400).json({ message: "Password minimal 6 karakter." });
  try {
    const salt = crypto.randomBytes(8).toString("hex");
    await pool.query("INSERT INTO users (username, name, role, salt, password_hash) VALUES (?,?,'user',?,?)", [
      username,
      name,
      salt,
      hashPassword(password, salt),
    ]);
    res.status(201).json({ message: "Registrasi berhasil. Silakan login." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Username sudah dipakai." });
    serverError(res, err);
  }
});

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body || {};
  try {
    const [rows] = await pool.query("SELECT * FROM users WHERE username = ?", [username || ""]);
    const u = rows[0];
    if (!u || u.password_hash !== hashPassword(password || "", u.salt)) {
      return res.status(401).json({ message: "Username atau password salah." });
    }
    res.json({ user: { name: u.name, username: u.username, role: u.role } });
  } catch (err) {
    serverError(res, err);
  }
});

app.get("/api/books", async (req, res) => {
  const q = `%${req.query.q || ""}%`;
  try {
    const [rows] = await pool.query(
      `SELECT id, title, author, category, \`year\` FROM books
       WHERE title LIKE ? OR author LIKE ? OR category LIKE ?
       ORDER BY id`,
      [q, q, q],
    );
    res.json(rows);
  } catch (err) {
    serverError(res, err);
  }
});

app.get("/api/books/:id", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT id, title, author, category, `year` FROM books WHERE id = ?", [Number(req.params.id)]);
    rows[0] ? res.json(rows[0]) : res.status(404).json({ message: "Buku tidak ditemukan." });
  } catch (err) {
    serverError(res, err);
  }
});

// ===== UI (file statis) =====
app.use(express.static(path.join(__dirname, "public")));

initWithRetry().then(() => {
  app.listen(PORT, () => console.log(`catalog-service jalan di http://localhost:${PORT} (APP_ENV=${APP_ENV})`));
});
