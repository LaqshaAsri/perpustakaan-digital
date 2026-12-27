// Helper bersama untuk semua halaman auth-catalog-service
const getUser = () => JSON.parse(localStorage.getItem("user") || "null");
const setUser = (u) => localStorage.setItem("user", JSON.stringify(u));

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function requireLogin() {
  const u = getUser();
  if (!u) location.href = "/login";
  return u;
}

function logout() {
  localStorage.removeItem("user");
  location.href = "/login";
}

// localStorage beda per port, jadi sesi dikirim lewat URL ke loan-service
function loanLink(page) {
  const session = btoa(encodeURIComponent(JSON.stringify(getUser())));
  return `${LOAN_URL}/${page}?session=${encodeURIComponent(session)}`;
}

function showMsg(text, ok) {
  const el = document.getElementById("message");
  el.textContent = text;
  el.className = "msg " + (ok ? "success" : "error");
}

function renderNav() {
  const u = getUser();
  document.getElementById("nav").innerHTML = `<span class="brand">Perpustakaan Digital UAS</span>
     <a href="/">Katalog</a>
     ${u.role === "admin" ? `<a href="${loanLink("admin")}">Rekap Admin</a>` : `<a href="${loanLink("loans")}">Pinjaman Saya</a>`}
     <span>${esc(u.name)}</span>
     <a href="#" id="logout">Keluar</a>`;
  document.getElementById("logout").onclick = (e) => {
    e.preventDefault();
    logout();
  };
}
