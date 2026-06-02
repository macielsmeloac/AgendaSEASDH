const form = document.querySelector("#profile-form");
const message = document.querySelector("#profile-message");

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir a ação.");
  return data;
}

function fillForm(user) {
  for (const [name, value] of Object.entries({
    firstName: user.firstName,
    lastName: user.lastName,
    department: user.department,
    division: user.division,
    position: user.position,
    email: user.email,
    phone: user.phone,
  })) {
    form.elements[name].value = value || "";
  }
}

api("/api/me")
  .then(({ user }) => {
    if (!user) location.href = "/";
    fillForm(user);
  })
  .catch(() => location.href = "/");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(form).entries());
  try {
    const { user } = await api("/api/profile", { method: "PUT", body: JSON.stringify(payload) });
    fillForm(user);
    message.textContent = "Perfil atualizado com sucesso.";
  } catch (error) {
    message.textContent = error.message;
  }
});
