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

document.getElementById("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = {
    name: document.getElementById("name").value.trim(),
    username: document.getElementById("username").value.trim(),
    password: document.getElementById("password").value,
  };
  try {
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    showMsg(data.message, res.ok);
    if (res.ok) setTimeout(() => (location.href = "/login"), 1200);
  } catch {
    showMsg("Server tidak dapat dihubungi.", false);
  }
});
