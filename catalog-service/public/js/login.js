const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");

const eyeIcon = togglePassword.querySelector(".icon-eye");
const eyeOffIcon = togglePassword.querySelector(".icon-eye-off");

togglePassword.addEventListener("click", () => {
  const isHidden = passwordInput.type === "password";

  passwordInput.type = isHidden ? "text" : "password";

  togglePassword.classList.toggle("active", isHidden);

  const label = isHidden ? "Sembunyikan password" : "Tampilkan password";

  togglePassword.setAttribute("aria-label", label);
  togglePassword.title = label;
});

// Dibuka dari tombol "Keluar" di loan-service -> hapus sesi
if (location.search.includes("logout")) localStorage.removeItem("user");

document.getElementById("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = {
    username: document.getElementById("username").value.trim(),
    password: document.getElementById("password").value,
  };
  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) return showMsg(data.message, false);
    setUser(data.user);
    location.href = "/";
  } catch {
    showMsg("Server tidak dapat dihubungi.", false);
  }
});
