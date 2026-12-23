const user = requireLogin();
renderNav();

const grid = document.getElementById('grid');

async function loadBooks(q = '') {
  const res = await fetch('/api/books?q=' + encodeURIComponent(q));
  const books = await res.json();
  if (!books.length) {
    grid.innerHTML = '<p>Buku tidak ditemukan.</p>';
    return;
  }
  grid.innerHTML = books.map(b => `
    <div class="card">
      <h3>${esc(b.title)}</h3>
      <p>${esc(b.author)} (${b.year})</p>
      <span class="tag">${esc(b.category)}</span>
      <p><button data-id="${b.id}">Pinjam</button></p>
    </div>`).join('');
  grid.querySelectorAll('button').forEach(btn => {
    btn.onclick = () => borrow(books.find(b => b.id === Number(btn.dataset.id)));
  });
}

async function borrow(book) {
  try {
    const res = await fetch(LOAN_URL + '/api/loans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId: book.id, title: book.title, author: book.author, username: user.username })
    });
    const data = await res.json();
    showMsg(res.ok
      ? `Berhasil meminjam "${book.title}". Batas kembali: ${new Date(data.dueDate).toLocaleDateString('id-ID')}.`
      : data.message, res.ok);
  } catch {
    showMsg('Loan service tidak dapat dihubungi (port 3001).', false);
  }
}

document.getElementById('search').addEventListener('input', (e) => loadBooks(e.target.value));
loadBooks();
