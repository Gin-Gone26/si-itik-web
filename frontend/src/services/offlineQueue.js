import { apiRequest } from "./api";

const STORAGE_PREFIX = "a2g_si_itik_offline_queue_v1_";

function getQueueKey(user) {
  const ident = user?.id ?? user?.email ?? "default";
  return `${STORAGE_PREFIX}${ident}`;
}

export function isNetworkOrServerError(err) {
  const status = Number(err?.status || 0);
  if (status === 401 || status === 403) return false;
  if (!navigator.onLine) return true;
  if (status === 0 || status >= 500) return true;
  const msg = String(err?.message || "").toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network") ||
    msg.includes("load failed") ||
    msg.includes("fetch")
  );
}

export function readOfflineQueue(user) {
  try {
    const raw = localStorage.getItem(getQueueKey(user));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeOfflineQueue(user, items) {
  try {
    const key = getQueueKey(user);
    if (!items || items.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(items));
    }
  } catch {}
}

export function enqueueScanCreate(user, payload, previewMeta = {}) {
  const current = readOfflineQueue(user);
  const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();

  current.push({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: "create_scan",
    tempId,
    payload,
    previewMeta: {
      label: previewMeta.label || "gejala",
      label_name: previewMeta.label_name || "Skrining Gejala Klinis",
      confidence: previewMeta.confidence ?? 0,
      risk_level: previewMeta.risk_level || "Tinggi",
      recommendation: previewMeta.recommendation || "",
      created_at: nowIso,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  writeOfflineQueue(user, current);
  return current;
}

export function enqueueScanPatch(user, scanId, payload) {
  const current = readOfflineQueue(user);
  if (current.some((e) => String(e.scanId) === String(scanId) && e.type === "delete_scan")) {
    return current;
  }

  const existingIdx = current.findIndex(
    (entry) => String(entry.scanId) === String(scanId) && entry.type === "patch_scan"
  );

  if (existingIdx >= 0) {
    current[existingIdx] = {
      ...current[existingIdx],
      payload: { ...current[existingIdx].payload, ...payload },
      updatedAt: new Date().toISOString(),
    };
  } else {
    current.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      type: "patch_scan",
      scanId,
      payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  writeOfflineQueue(user, current);
  return current;
}

export function enqueueScanDelete(user, scanId) {
  const filtered = readOfflineQueue(user).filter(
    (entry) => !(String(entry.scanId) === String(scanId) && entry.type === "patch_scan")
  );

  if (!filtered.some((e) => String(e.scanId) === String(scanId) && e.type === "delete_scan")) {
    filtered.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      type: "delete_scan",
      scanId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  writeOfflineQueue(user, filtered);
  return filtered;
}

export function applyQueuedPatchesToScans(user, scans = []) {
  const queue = readOfflineQueue(user);
  if (!queue.length && !Array.isArray(scans)) return [];

  const deletedIds = new Set(
    queue.filter((item) => item.type === "delete_scan").map((item) => String(item.scanId))
  );

  const patchMap = new Map();
  for (const item of queue) {
    if (item.type === "patch_scan") {
      const prev = patchMap.get(String(item.scanId)) || {};
      patchMap.set(String(item.scanId), { ...prev, ...item.payload });
    }
  }

  const serverRows = (Array.isArray(scans) ? scans : [])
    .filter((scan) => !deletedIds.has(String(scan.id)))
    .map((scan) => {
      const patch = patchMap.get(String(scan.id));
      if (!patch) return { ...scan, _pendingSync: false };
      return {
        ...scan,
        ...patch,
        _pendingSync: true,
      };
    });

  const queuedCreates = queue
    .filter((item) => item.type === "create_scan")
    .map((item) => ({
      id: item.tempId || item.id,
      scan_type: item.payload?.scan_type || "gejala",
      flock_type: item.payload?.flock_type || "",
      cage_location: item.payload?.cage_location || "",
      label: item.previewMeta?.label || "gejala",
      label_name: item.previewMeta?.label_name || "Skrining Gejala Klinis",
      confidence: item.previewMeta?.confidence ?? 0,
      risk_level: item.previewMeta?.risk_level || "Tinggi",
      symptom_labels: item.payload?.symptom_labels || [],
      notes: item.payload?.notes || "",
      recommendation: item.previewMeta?.recommendation || "",
      handled: false,
      image_url: "",
      created_at: item.previewMeta?.created_at || item.createdAt,
      _pendingSync: true,
    }));

  return [...queuedCreates, ...serverRows];
}

export async function flushOfflineQueue(user) {
  const queue = readOfflineQueue(user);
  if (!queue.length) {
    return { syncedCount: 0, remaining: [] };
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { syncedCount: 0, remaining: queue };
  }

  const remaining = [];
  let syncedCount = 0;

  for (let i = 0; i < queue.length; i++) {
    const entry = queue[i];
    try {
      if (entry.type === "create_scan") {
        await apiRequest("/api/scans", {
          method: "POST",
          body: JSON.stringify(entry.payload),
        });
        syncedCount += 1;
      } else if (entry.type === "patch_scan") {
        await apiRequest(`/api/scans/${entry.scanId}`, {
          method: "PATCH",
          body: JSON.stringify(entry.payload),
        });
        syncedCount += 1;
      } else if (entry.type === "delete_scan") {
        await apiRequest(`/api/scans/${entry.scanId}`, {
          method: "DELETE",
        });
        syncedCount += 1;
      }
    } catch (err) {
      if (isNetworkOrServerError(err)) {
        remaining.push(entry);
        remaining.push(...queue.slice(i + 1));
        break;
      }
    }
  }

  writeOfflineQueue(user, remaining);
  return { syncedCount, remaining };
}
