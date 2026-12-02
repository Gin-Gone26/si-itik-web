const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export function getToken() {
  return localStorage.getItem("si_itik_token") || "";
}

export function setToken(token) {
  if (token) {
    localStorage.setItem("si_itik_token", token);
  } else {
    localStorage.removeItem("si_itik_token");
  }
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = new Headers(options.headers || {});

  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await res.json() : await res.text();

  if (!res.ok) {
    const message = typeof data === "object" && data?.detail ? data.detail : "Terjadi kesalahan pada server.";
    throw new Error(message);
  }
  return data;
}

export async function downloadReport(format = "csv") {
  const token = getToken();
  const res = await fetch(`${API_URL}/api/reports/export?format=${encodeURIComponent(format)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error("Gagal mengunduh rekap laporan.");
  }
  if (format === "json") {
    const jsonData = await res.json();
    const blob = new Blob([JSON.stringify(jsonData, null, 2)], { type: "application/json" });
    return blob;
  }
  return await res.blob();
}

export { API_URL };
