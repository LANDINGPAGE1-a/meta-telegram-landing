const state = {
  password: localStorage.getItem("adminPassword") || "",
};

const loginCard = document.getElementById("loginCard");
const dashboard = document.getElementById("dashboard");
const logoutButton = document.getElementById("logoutButton");
const saveMessage = document.getElementById("saveMessage");
const passwordMessage = document.getElementById("passwordMessage");

function authHeaders() {
  return {
    Authorization: `Bearer ${state.password}`,
    "Content-Type": "application/json",
  };
}

function sum(values) {
  return Object.values(values || {}).reduce((total, value) => total + Number(value || 0), 0);
}

function showDashboard(show) {
  loginCard.classList.toggle("hidden", show);
  dashboard.classList.toggle("hidden", !show);
  logoutButton.classList.toggle("hidden", !show);
}

async function adminFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { ...authHeaders(), ...(options.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed");
  return body;
}

function renderStats(data) {
  document.getElementById("totalVisits").textContent = sum(data.stats.visits);
  document.getElementById("totalClicks").textContent = sum(data.stats.clicks);

  const sources = new Set([...Object.keys(data.stats.visits || {}), ...Object.keys(data.stats.clicks || {})]);
  document.getElementById("sourceTable").innerHTML = [...sources].sort().map((source) => `
    <tr>
      <td>${source}</td>
      <td>${data.stats.visits[source] || 0}</td>
      <td>${data.stats.clicks[source] || 0}</td>
    </tr>
  `).join("") || `<tr><td colspan="3">No traffic yet</td></tr>`;

  document.getElementById("recentList").innerHTML = (data.stats.recent || []).slice(0, 20).map((item) => `
    <div class="recent-item">
      <strong>${item.type}</strong>
      <span>${item.source}</span>
      <time>${new Date(item.at).toLocaleString()}</time>
    </div>
  `).join("") || `<p class="help">No recent activity yet.</p>`;
}

function fillSettings(settings) {
  document.getElementById("telegramLink").value = settings.telegramLink || "";
  document.getElementById("headlineInput").value = settings.headline || "";
  document.getElementById("subheadlineInput").value = settings.subheadline || "";
  document.getElementById("buttonTextInput").value = settings.buttonText || "";
}

async function loadAdmin() {
  const data = await adminFetch("/api/admin/stats");
  fillSettings(data.settings);
  renderStats(data);
  showDashboard(true);
}

document.getElementById("loginButton").addEventListener("click", async () => {
  state.password = document.getElementById("passwordInput").value.trim();
  localStorage.setItem("adminPassword", state.password);
  try {
    await loadAdmin();
  } catch (error) {
    localStorage.removeItem("adminPassword");
    alert(error.message);
  }
});

document.getElementById("settingsForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  saveMessage.textContent = "Saving...";
  try {
    const settings = await adminFetch("/api/admin/settings", {
      method: "POST",
      body: JSON.stringify({
        telegramLink: document.getElementById("telegramLink").value,
        headline: document.getElementById("headlineInput").value,
        subheadline: document.getElementById("subheadlineInput").value,
        buttonText: document.getElementById("buttonTextInput").value,
      }),
    });
    fillSettings(settings);
    saveMessage.textContent = "Saved successfully.";
  } catch (error) {
    saveMessage.textContent = error.message;
  }
});

document.getElementById("refreshButton").addEventListener("click", loadAdmin);

document.getElementById("resetButton").addEventListener("click", async () => {
  if (!confirm("Reset all traffic and click stats?")) return;
  await adminFetch("/api/admin/reset-stats", { method: "POST", body: "{}" });
  await loadAdmin();
});

document.getElementById("passwordForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const oldPassword = document.getElementById("oldPasswordInput").value;
  const newPassword = document.getElementById("newPasswordInput").value;
  const confirmPassword = document.getElementById("confirmPasswordInput").value;

  passwordMessage.textContent = "Changing password...";
  try {
    await adminFetch("/api/admin/change-password", {
      method: "POST",
      body: JSON.stringify({ oldPassword, newPassword, confirmPassword }),
    });
    state.password = newPassword;
    localStorage.setItem("adminPassword", newPassword);
    document.getElementById("passwordForm").reset();
    passwordMessage.textContent = "Password changed successfully.";
  } catch (error) {
    passwordMessage.textContent = error.message;
  }
});

logoutButton.addEventListener("click", () => {
  localStorage.removeItem("adminPassword");
  state.password = "";
  showDashboard(false);
});

if (state.password) {
  loadAdmin().catch(() => {
    localStorage.removeItem("adminPassword");
    showDashboard(false);
  });
}
