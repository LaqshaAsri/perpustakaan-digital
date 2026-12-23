// Sesi diterima dari katalog lewat ?session=... lalu disimpan di localStorage port ini
const params = new URLSearchParams(location.search);
if (params.has("session")) {
  try {
    localStorage.setItem("user", decodeURIComponent(atob(params.get("session"))));
  } catch {}
  history.replaceState(null, "", location.pathname);
}

const user = JSON.parse(localStorage.getItem("user") || "null");
if (!user) {
  location.href = `CATALOG_URL/login`;
  throw new Error("Belum login");
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("id-ID") : "-");
const headers = { "Content-Type": "application/json", "x-username": user.username, "x-role": user.role };

function showMsg(text, ok) {
  const el = document.getElementById("message");
  el.textContent = text;
  el.className = "msg " + (ok ? "success" : "error");
}

function renderNav() {
  document.getElementById("nav").innerHTML = `<span class="brand">Perpustakaan Digital</span>
     <a href="${CATALOG_URL}/">Katalog</a>
     
     ${user.role === "admin" ? '<a href="/admin">Rekap Admin</a>' : '<a href="/loans">Pinjaman Saya</a>'}
     <span>${esc(user.name)}</span>
     <a href="#" id="logout">Keluar</a>`;
  document.getElementById("logout").onclick = (e) => {
    e.preventDefault();
    localStorage.removeItem("user");
    location.href = `${CATALOG_URL}/login?logout=1`;
  };
}
