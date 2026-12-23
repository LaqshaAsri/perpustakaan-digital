renderNav();
const rows = document.getElementById("rows");

async function load() {
  const res = await fetch("/api/loans", { headers });
  const loans = await res.json();

  loans.sort((a, b) => {
    if (a.status === "dipinjam" && b.status != "dipinjam") {
      return -1;
    }
    if (a.status !== "dipinjam" && b.status === "dipinjam") {
      return 1;
    }
    return 0;
  });

  rows.innerHTML = loans.length
    ? loans
        .map(
          (l) => `
      <tr>
        <td>${esc(l.title)}<br><small>${esc(l.author)}</small></td>
        <td>${fmtDate(l.loanDate)}</td>
        <td>${fmtDate(l.dueDate)}</td>
        <td class="${l.status === "dipinjam" ? "on" : "done"}">${esc(l.status)}</td>
        <td>${l.status === "dipinjam" ? `<button data-id="${l.id}">Kembalikan</button>` : "-"}</td>
      </tr>`,
        )
        .join("")
    : '<tr><td colspan="5">Belum ada peminjaman. Pinjam buku dari katalog.</td></tr>';
}

rows.addEventListener("click", async (e) => {
  const id = e.target.dataset.id;
  if (!id) return;
  const res = await fetch(`/api/loans/${id}/return`, { method: "PUT", headers });
  showMsg(res.ok ? "Buku berhasil dikembalikan." : "Gagal mengembalikan buku.", res.ok);
  load();
});

load();
