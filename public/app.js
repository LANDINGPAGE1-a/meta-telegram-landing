(async function initLanding() {
  const params = new URLSearchParams(window.location.search);
  const source = params.get("source") || params.get("utm_source") || "direct";

  try {
    const settings = await fetch("/api/settings").then((res) => res.json());
    document.title = settings.headline || document.title;
    document.getElementById("headline").textContent = settings.headline;
    document.getElementById("subheadline").textContent = settings.subheadline;
    document.getElementById("joinButton").textContent = settings.buttonText;
  } catch {
    // Page still works with default text if settings cannot load.
  }

  fetch(`/api/visit?source=${encodeURIComponent(source)}`, { method: "POST" }).catch(() => {});
  document.getElementById("joinButton").href = `/go?source=${encodeURIComponent(source)}`;
})();
