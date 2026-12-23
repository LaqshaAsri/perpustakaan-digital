if (user.role !== "admin") {
  alert("Halaman ini khusus admin.");
  location.href = "loans.html";
}

renderNav();
const rows = document.getElementById("rows");
const search = document.getElementById("search");

async function loadStats() {
  const res = await fetch("/api/admin/stats", { headers });

  if (!res.ok) {
    throw new Error("Gagal memuat statistik.");
  }

  const s = await res.json();
  document.getElementById("s-total").textContent = s.total;
  document.getElementById("s-on").textContent = s.dipinjam;
  document.getElementById("s-done").textContent = s.dikembalikan;
}

function fmtTime(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

async function load(q = "") {
  try {
    const res = await fetch(`/api/admin/loans?q=${encodeURIComponent(q)}`, { headers });

    if (!res.ok) {
      throw new Error("Gagal memuat rekap peminjaman.");
    }

    const loans = await res.json();

    rows.innerHTML = loans.length
      ? loans
          .slice()
          .reverse()
          .map(
            (x) => `
      <tr>
        <td>${esc(x.username)}</td>
        <td>${esc(x.title)}</td>
        <td>${fmtDate(x.loanDate)}</td>
        <td>${fmtTime(x.loanDate)}</td>
        <td>${fmtDate(x.dueDate)}</td>
        <td>${x.returnDate ? fmtDate(x.returnDate) : "-"}</td>
        <td>${x.returnDate ? fmtTime(x.returnDate) : "-"}</td>
        <td class="${x.status === "dipinjam" ? "on" : "done"}">
          ${esc(x.status)}
        </td>
        <td>
          ${x.status === "dipinjam" ? `<button data-id="${esc(x.id)}">Tandai kembali</button>` : "-"}
        </td>
      </tr>
    `,
          )
          .join("")
      : '<tr><td colspan="7">Data peminjaman tidak ditemukan.</td></tr>';
  } catch (err) {
    console.error("[Admin] Gagal memuat rekap:", err);
    rows.innerHTML = '<tr><td colspan="7">Gagal memuat data. Silakan coba lagi.</td></tr>';
  }
}

let searchTimer;

search.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => load(search.value.trim()), 300);
});

rows.addEventListener("click", async (e) => {
  const button = e.target.closest("button[data-id]");
  if (!button) return;

  try {
    const res = await fetch(`/api/loans/${encodeURIComponent(button.dataset.id)}/return`, { method: "PUT", headers });

    const data = await res.json().catch(() => ({}));

    showMsg(res.ok ? "Status diperbarui." : data.message || "Gagal memperbarui status.", res.ok);

    if (res.ok) {
      await Promise.all([load(search.value.trim()), loadStats()]);
    }
  } catch (err) {
    console.error("[Admin] Gagal memperbarui status:", err);
    showMsg("Loan service tidak dapat dihubungi.", false);
  }
});

Promise.all([loadStats(), load()]).catch((err) => {
  console.error("[Admin] Gagal memuat halaman:", err);
});
