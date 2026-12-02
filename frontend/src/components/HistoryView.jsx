import React, { useEffect, useState } from "react";
import { API_URL, apiRequest, downloadReport } from "../services/api";
import {
  applyQueuedPatchesToScans,
  enqueueScanDelete,
  enqueueScanPatch,
  flushOfflineQueue,
  isNetworkOrServerError,
  readOfflineQueue,
} from "../services/offlineQueue";
import { IconCheckCircle, IconDownload, IconEdit, IconEye, IconPrinter, IconTrash } from "./Icons";

export default function HistoryView({ user }) {
  const [scans, setScans] = useState([]);
  const [labelFilter, setLabelFilter] = useState("");
  const [handledFilter, setHandledFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [infoNotice, setInfoNotice] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editLocation, setEditLocation] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [previewItem, setPreviewItem] = useState(null);
  const [pendingQueue, setPendingQueue] = useState(() => readOfflineQueue(user));
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  async function syncQueueNow(reloadAfter = true) {
    const currentQueue = readOfflineQueue(user);
    setPendingQueue(currentQueue);
    if (!currentQueue.length || !navigator.onLine) return;

    setSyncing(true);
    try {
      const result = await flushOfflineQueue(user);
      setPendingQueue(result.remaining);
      if (result.syncedCount > 0) {
        setInfoNotice(
          `${result.syncedCount} perubahan antrean berhasil disinkronkan ke server.`
        );
        if (reloadAfter) {
          await loadScans({}, { skipFlush: true });
        }
      }
    } finally {
      setSyncing(false);
    }
  }

  async function loadScans(overrides = {}, opts = {}) {
    const nextLabel = overrides.label !== undefined ? overrides.label : labelFilter;
    const nextHandled = overrides.handled !== undefined ? overrides.handled : handledFilter;
    const nextQuery = overrides.q !== undefined ? overrides.q : searchQuery;

    setLoading(true);
    setError("");
    try {
      if (!opts.skipFlush && navigator.onLine && readOfflineQueue(user).length > 0) {
        await flushOfflineQueue(user);
      }

      const params = new URLSearchParams();
      if (nextLabel) params.set("label", nextLabel);
      if (nextHandled !== "") params.set("handled", nextHandled);
      if (nextQuery.trim()) params.set("q", nextQuery.trim());

      const qs = params.toString();
      const data = await apiRequest(`/api/scans${qs ? `?${qs}` : ""}`);
      const merged = applyQueuedPatchesToScans(user, data.scans || []);
      setScans(merged);
      setPendingQueue(readOfflineQueue(user));
    } catch (err) {
      if (isNetworkOrServerError(err)) {
        setScans((prev) => applyQueuedPatchesToScans(user, prev));
        setPendingQueue(readOfflineQueue(user));
        setInfoNotice("Koneksi sedang tidak stabil. Data lokal ditampilkan dan antrean tetap tersimpan.");
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setPendingQueue(readOfflineQueue(user));
    loadScans();
  }, [user?.id, labelFilter, handledFilter]);

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
      syncQueueNow(true);
    }
    function handleOffline() {
      setIsOnline(false);
      setPendingQueue(readOfflineQueue(user));
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!previewItem) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setPreviewItem(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewItem]);

  function handleResetFilters() {
    setLabelFilter("");
    setHandledFilter("");
    setSearchQuery("");
    loadScans({ label: "", handled: "", q: "" });
  }

  function startEdit(item) {
    setEditingId(item.id);
    setEditLocation(item.cage_location);
    setEditNotes(item.notes || "");
  }

  async function saveEdit(scanId) {
    setError("");
    setInfoNotice("");
    const nextPayload = {
      cage_location: editLocation,
      notes: editNotes,
    };

    try {
      await apiRequest(`/api/scans/${scanId}`, {
        method: "PATCH",
        body: JSON.stringify(nextPayload),
      });
      setEditingId(null);
      await loadScans();
    } catch (err) {
      if (isNetworkOrServerError(err)) {
        const nextQueue = enqueueScanPatch(user, scanId, nextPayload);
        setPendingQueue(nextQueue);
        setScans((prev) =>
          prev.map((row) =>
            row.id === scanId ? { ...row, ...nextPayload, _pendingSync: true } : row
          )
        );
        setEditingId(null);
        setInfoNotice("Perubahan lokasi/catatan disimpan ke antrean lokal dan akan otomatis dikirim saat online.");
      } else {
        setError(err.message);
      }
    }
  }

  async function toggleHandled(item) {
    setError("");
    setInfoNotice("");
    const nextHandled = !item.handled;

    try {
      await apiRequest(`/api/scans/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ handled: nextHandled }),
      });
      await loadScans();
    } catch (err) {
      if (isNetworkOrServerError(err)) {
        const nextQueue = enqueueScanPatch(user, item.id, { handled: nextHandled });
        setPendingQueue(nextQueue);
        setScans((prev) =>
          prev.map((row) =>
            row.id === item.id ? { ...row, handled: nextHandled, _pendingSync: true } : row
          )
        );
        setInfoNotice("Status penanganan disimpan ke antrean lokal dan akan disinkronkan saat koneksi kembali.");
      } else {
        setError(err.message);
      }
    }
  }

  async function handleDelete(scanId) {
    setError("");
    setInfoNotice("");
    try {
      await apiRequest(`/api/scans/${scanId}`, { method: "DELETE" });
      if (previewItem?.id === scanId) setPreviewItem(null);
      await loadScans();
    } catch (err) {
      if (isNetworkOrServerError(err)) {
        const nextQueue = enqueueScanDelete(user, scanId);
        setPendingQueue(nextQueue);
        setScans((prev) => prev.filter((row) => row.id !== scanId));
        if (previewItem?.id === scanId) setPreviewItem(null);
        setInfoNotice("Penghapusan data disimpan ke antrean lokal dan akan disinkronkan saat online.");
      } else {
        setError(err.message);
      }
    }
  }

  async function handleExport(format) {
    try {
      const blob = await downloadReport(format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = format === "json" ? "a2g-si-itik-rekap-riwayat.json" : "a2g-si-itik-rekap-riwayat.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  function renderScanTypeLabel(type) {
    if (type === "gejala") return "Gejala Klinis";
    if (type === "gabungan") return "Gabungan";
    return "Foto Feses";
  }

  function inferRiskLevel(item) {
    if (item?.risk_level) return item.risk_level;
    if (item?.label === "healthy") return "Rendah";
    if (item?.label === "ncd") return "Kritis";
    return "Tinggi";
  }

  function getRiskBadgeClass(risk) {
    if (risk === "Kritis") return "bg-rose-100/90 text-rose-800 border-rose-200";
    if (risk === "Tinggi") return "bg-amber-100/90 text-amber-800 border-amber-200";
    return "bg-emerald-100/90 text-emerald-800 border-emerald-200";
  }

  function getCardAccentClass(item, risk) {
    if (!item.handled && risk === "Kritis") return "border-l-4 border-l-rose-500";
    if (!item.handled && risk === "Tinggi") return "border-l-4 border-l-amber-500";
    if (item.handled) return "border-l-4 border-l-teal-600/70";
    return "border-l-4 border-l-emerald-500";
  }

  function formatDateID(isoStr) {
    if (!isoStr) return "-";
    try {
      const normalized = isoStr.endsWith("Z") || isoStr.includes("+") ? isoStr : `${isoStr}Z`;
      const d = new Date(normalized);
      return d.toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return isoStr;
    }
  }

  const printedAt = new Date().toLocaleString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const printedDateOnly = new Date().toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  const totalRecords = scans.length;
  const healthyCount = scans.filter((s) => s.label === "healthy").length;
  const sickCount = totalRecords - healthyCount;
  const handledCount = scans.filter((s) => s.handled).length;
  const unhandledCount = totalRecords - handledCount;
  const blockStats = Object.values(
    scans.reduce((acc, item) => {
      const loc = (item.cage_location || "Tanpa Lokasi").trim();
      if (!acc[loc]) acc[loc] = { location: loc, total: 0, unhandled: 0 };
      acc[loc].total += 1;
      if (!item.handled) acc[loc].unhandled += 1;
      return acc;
    }, {})
  );
  const hasActiveFilter = Boolean(labelFilter || handledFilter !== "" || searchQuery.trim());

  return (
    <>
      <div className="no-print w-full space-y-3.5 sm:space-y-5">
        <div className="w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 surface-sage border border-teal-800/15 rounded-xl sm:rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-xl font-extrabold tracking-tight text-stone-900">
              Riwayat Pemeriksaan &amp; Rekap Data
            </h2>
            <p className="text-xs text-stone-600 mt-0.5">
              Kelola lokasi kandang, tandai status penanganan, hapus riwayat, atau unduh rekap laporan.
            </p>
          </div>

          <div className="flex flex-row flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExport("csv")}
              title="Unduh CSV"
              aria-label="Unduh CSV"
              className="inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:h-auto sm:px-3.5 sm:py-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-800 hover:to-emerald-800 text-white text-xs font-semibold btn-press"
            >
              <IconDownload className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline">Unduh CSV</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport("json")}
              title="Unduh JSON"
              aria-label="Unduh JSON"
              className="inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:h-auto sm:px-3.5 sm:py-2 rounded-xl bg-gradient-to-b from-white to-stone-50 border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold btn-press"
            >
              <IconDownload className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline">Unduh JSON</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              title="Cetak / PDF"
              aria-label="Cetak / PDF"
              className="inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:h-auto sm:px-3.5 sm:py-2 rounded-xl bg-gradient-to-r from-stone-800 to-stone-950 hover:from-stone-900 hover:to-black text-white text-xs font-semibold btn-press"
            >
              <IconPrinter className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline">Cetak / PDF</span>
            </button>
          </div>
        </div>

        {(pendingQueue.length > 0 || !isOnline) && (
          <div className="w-full p-3 rounded-xl bg-amber-50/90 border border-amber-200 text-amber-950 flex flex-wrap items-center justify-between gap-2 text-xs animate-pop-in">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-amber-600" />
              <span>
                {!isOnline ? "Mode offline aktif. " : ""}
                Antrean sinkronisasi lokal:{" "}
                <span className="font-mono font-bold">{pendingQueue.length}</span> perubahan menunggu terkirim.
              </span>
            </div>
            {isOnline && pendingQueue.length > 0 && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => syncQueueNow(true)}
                className="px-3 py-1 rounded-lg bg-amber-800 hover:bg-amber-900 text-white font-semibold disabled:opacity-60 btn-press"
              >
                {syncing ? "Menyinkronkan..." : "Sinkronkan Sekarang"}
              </button>
            )}
          </div>
        )}

        {infoNotice && (
          <div className="p-3 rounded-xl bg-teal-50/90 border border-teal-200 text-teal-900 text-xs font-medium animate-pop-in">
            {infoNotice}
          </div>
        )}

        <div className="w-full surface-warm border border-stone-200/90 rounded-xl sm:rounded-2xl p-3 sm:p-4 space-y-2.5 sm:space-y-3 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadScans()}
              placeholder="Cari lokasi / jenis / diagnosis..."
              className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm"
            />
            <select
              value={labelFilter}
              onChange={(e) => setLabelFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm bg-white"
            >
              <option value="">Semua Kelas (4 Kelas)</option>
              <option value="cocci">Koksidiosis (cocci)</option>
              <option value="healthy">Normal / Sehat (healthy)</option>
              <option value="ncd">Tetelo / NCD (ncd)</option>
              <option value="salmo">Salmonellosis (salmo)</option>
            </select>
            <select
              value={handledFilter}
              onChange={(e) => setHandledFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm bg-white"
            >
              <option value="">Semua Status Penanganan</option>
              <option value="false">Belum Ditangani</option>
              <option value="true">Sudah Ditangani</option>
            </select>
            <button
              type="button"
              onClick={() => loadScans()}
              className="w-full px-4 py-2 rounded-xl bg-gradient-to-r from-stone-800 to-stone-950 hover:from-stone-900 hover:to-black text-white text-sm font-semibold btn-press"
            >
              Terapkan Filter
            </button>
          </div>

          <div className="pt-2 border-t border-stone-200/70 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="font-semibold text-stone-800">
                Menampilkan <span className="font-mono">{totalRecords}</span> catatan
              </span>
              <span>•</span>
              <span>
                Belum ditangani: <span className="font-mono font-bold text-amber-800">{unhandledCount}</span>
              </span>
              <span>•</span>
              <span>
                Sudah ditangani: <span className="font-mono font-bold text-emerald-800">{handledCount}</span>
              </span>
            </div>

          {blockStats.length > 0 && (
            <div className="pt-2 border-t border-stone-200/70 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold text-stone-500 mr-1">Per Blok:</span>
              {blockStats.map((blk) => {
                const isSelected = searchQuery.trim().toLowerCase() === blk.location.toLowerCase();
                return (
                  <button
                    key={blk.location}
                    type="button"
                    onClick={() => {
                      const nextQ = isSelected ? "" : blk.location;
                      setSearchQuery(nextQ);
                      loadScans({ q: nextQ });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition btn-press ${
                      isSelected
                        ? "bg-teal-800 text-white border-teal-800"
                        : "bg-white hover:bg-stone-50 text-stone-700 border-stone-200"
                    }`}
                  >
                    <span>{blk.location}</span>
                    <span className="font-mono opacity-80">({blk.total})</span>
                    {blk.unhandled > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                          isSelected ? "bg-rose-500 text-white" : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {blk.unhandled} aktif
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-semibold text-teal-800 hover:underline btn-press"
              >
                Reset Filter
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm animate-pop-in">
            {error}
          </div>
        )}

        {loading ? (
          <div className="surface-warm border border-stone-200 rounded-2xl p-8 text-center text-sm text-stone-500 animate-pulse">
            Memuat riwayat pemeriksaan...
          </div>
        ) : scans.length === 0 ? (
          <div className="surface-warm border border-stone-200 rounded-2xl p-8 text-center space-y-2.5 text-sm text-stone-500">
            <p>Belum ada data riwayat pemeriksaan yang sesuai filter.</p>
          {blockStats.length > 0 && (
            <div className="pt-2 border-t border-stone-200/70 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold text-stone-500 mr-1">Per Blok:</span>
              {blockStats.map((blk) => {
                const isSelected = searchQuery.trim().toLowerCase() === blk.location.toLowerCase();
                return (
                  <button
                    key={blk.location}
                    type="button"
                    onClick={() => {
                      const nextQ = isSelected ? "" : blk.location;
                      setSearchQuery(nextQ);
                      loadScans({ q: nextQ });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition btn-press ${
                      isSelected
                        ? "bg-teal-800 text-white border-teal-800"
                        : "bg-white hover:bg-stone-50 text-stone-700 border-stone-200"
                    }`}
                  >
                    <span>{blk.location}</span>
                    <span className="font-mono opacity-80">({blk.total})</span>
                    {blk.unhandled > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                          isSelected ? "bg-rose-500 text-white" : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {blk.unhandled} aktif
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center px-3.5 py-1.5 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 btn-press"
              >
                Tampilkan Semua Riwayat
              </button>
            )}
          </div>
        ) : (
          <div className="w-full space-y-2.5 sm:space-y-3">
            {scans.map((item) => {
              const riskLevel = inferRiskLevel(item);
              return (
                <div
                  key={item.id}
                  className={`w-full surface-warm border border-stone-200/90 ${getCardAccentClass(item, riskLevel)} rounded-xl sm:rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row gap-3 sm:gap-4 items-start md:items-center justify-between card-interactive animate-fade-up`}
                >
                  <div className="flex gap-3 sm:gap-4 items-start min-w-0 w-full">
                    {item.image_url ? (
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        title="Lihat pratinjau sampel & detail"
                        className="w-14 h-14 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-stone-200 shrink-0 bg-stone-100 group relative btn-press"
                      >
                        <img
                          src={`${API_URL}${item.image_url}`}
                          alt={item.label_name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        title="Lihat pratinjau detail"
                        className="w-14 h-14 sm:w-20 sm:h-20 rounded-xl border border-stone-200 shrink-0 bg-gradient-to-br from-amber-50 to-stone-100 flex items-center justify-center text-center px-1.5 text-[10px] sm:text-[11px] font-bold text-stone-700 btn-press"
                      >
                        Gejala Klinis
                      </button>
                    )}

                    <div className="space-y-1 sm:space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <h3 className="font-bold text-stone-900 text-sm sm:text-base">{item.label_name}</h3>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200/80 font-semibold">
                          {renderScanTypeLabel(item.scan_type)}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-stone-100 text-stone-800 font-mono font-semibold">
                          {item.confidence}%
                        </span>
                        <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${getRiskBadgeClass(riskLevel)}`}>
                          Risiko: {riskLevel}
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                            item.handled ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {item.handled ? "Sudah Ditangani" : "Belum Ditangani"}
                        </span>
                        {item._pendingSync && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300 font-semibold">
                            Menunggu Sinkron
                          </span>
                        )}
                      </div>

                      {editingId === item.id ? (
                        <div className="flex flex-col sm:flex-row gap-2 pt-1 animate-pop-in">
                          <input
                            type="text"
                            value={editLocation}
                            onChange={(e) => setEditLocation(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-xs"
                            placeholder="Lokasi kandang"
                          />
                          <input
                            type="text"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-xs"
                            placeholder="Catatan"
                          />
                          <button
                            type="button"
                            onClick={() => saveEdit(item.id)}
                            className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold btn-press"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-stone-100 text-stone-700 text-xs btn-press"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <>
                          <p className="text-xs text-stone-600">
                            {item.flock_type ? `${item.flock_type} • ` : ""}
                            Lokasi: <span className="font-semibold text-stone-800">{item.cage_location}</span>
                            {user.role === "admin" && item.farm_name ? ` • Peternakan: ${item.farm_name}` : ""}
                            {" • "}
                            <span className="text-stone-500">{formatDateID(item.created_at)}</span>
                          </p>
                          {(item.symptom_labels?.length > 0 || item.notes) && (
                            <div className="pt-1 border-t border-stone-200/60 space-y-0.5 text-xs text-stone-600">
                              {item.symptom_labels && item.symptom_labels.length > 0 && (
                                <p>
                                  <span className="font-semibold text-stone-700">Gejala:</span> {item.symptom_labels.join("; ")}
                                </p>
                              )}
                              {item.notes && (
                                <p className="text-stone-500">
                                  <span className="font-semibold text-stone-600">Catatan:</span> {item.notes}
                                </p>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 sm:gap-2 self-end md:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      title="Pratinjau"
                      aria-label="Pratinjau"
                      className="inline-flex items-center justify-center gap-1 w-9 h-9 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-xl border border-teal-200 bg-teal-50/60 hover:bg-teal-100/70 text-xs font-semibold text-teal-900 btn-press"
                    >
                      <IconEye className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-teal-700 shrink-0" />
                      <span className="hidden sm:inline">Pratinjau</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleHandled(item)}
                      title={item.handled ? "Kembalikan ke Status Masih Dipantau" : "Tandai Selesai Ditangani"}
                      aria-label={item.handled ? "Tandai Belum Ditangani" : "Tandai Selesai Ditangani"}
                      className="inline-flex items-center justify-center gap-1 w-9 h-9 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-xl border border-stone-300 bg-white/85 hover:bg-stone-50 text-xs font-semibold text-stone-700 btn-press"
                    >
                      <IconCheckCircle className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-teal-700 shrink-0" />
                      <span className="hidden sm:inline">{item.handled ? "Masih Dipantau" : "Selesai Ditangani"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      title="Edit Lokasi"
                      aria-label="Edit Lokasi"
                      className="inline-flex items-center justify-center gap-1 w-9 h-9 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-xl border border-stone-300 bg-white/85 hover:bg-stone-50 text-xs font-semibold text-stone-700 btn-press"
                    >
                      <IconEdit className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-stone-600 shrink-0" />
                      <span className="hidden sm:inline">Edit Lokasi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      title="Hapus"
                      aria-label="Hapus"
                      className="inline-flex items-center justify-center gap-1 w-9 h-9 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-xl border border-rose-200 bg-white/85 hover:bg-rose-50 text-xs font-semibold text-rose-700 btn-press"
                    >
                      <IconTrash className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                      <span className="hidden sm:inline">Hapus</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {previewItem && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 glass-backdrop animate-pop-in"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-full max-w-2xl glass-modal rounded-3xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 glass-header border-b border-white/60 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-stone-900">
                  Pratinjau Pemeriksaan
                </h3>
                <p className="text-xs text-stone-500">
                  {renderScanTypeLabel(previewItem.scan_type)} • {formatDateID(previewItem.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Tutup pratinjau"
                className="w-8 h-8 rounded-xl bg-white hover:bg-stone-100 border border-stone-200/80 text-stone-600 flex items-center justify-center text-sm font-bold btn-press"
              >
                ×
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {previewItem.image_url && (
                <div className="rounded-2xl overflow-hidden border border-white/70 bg-stone-950/90 max-h-72 flex items-center justify-center">
                  <img
                    src={`${API_URL}${previewItem.image_url}`}
                    alt={previewItem.label_name}
                    className="max-h-72 w-full object-contain"
                  />
                </div>
              )}

              <div className="p-4 rounded-2xl glass-subcard space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-200/70">
                  <div>
                    <p className="text-sm sm:text-base font-extrabold text-stone-900">{previewItem.label_name}</p>
                    <p className="text-stone-600 mt-0.5">
                      {previewItem.flock_type ? `${previewItem.flock_type} • ` : ""}
                      Lokasi: <span className="font-semibold text-stone-800">{previewItem.cage_location}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-800 font-mono font-bold">
                      {previewItem.confidence}%
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full border font-semibold ${getRiskBadgeClass(inferRiskLevel(previewItem))}`}>
                      Risiko: {inferRiskLevel(previewItem)}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold ${
                        previewItem.handled ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {previewItem.handled ? "Sudah Ditangani" : "Belum Ditangani"}
                    </span>
                  </div>
                </div>

                {previewItem.symptom_labels && previewItem.symptom_labels.length > 0 && (
                  <div>
                    <p className="font-bold text-stone-800 mb-1">Gejala Klinis Tercatat:</p>
                    <ul className="list-disc list-inside text-stone-700 space-y-0.5">
                      {previewItem.symptom_labels.map((lbl, idx) => (
                        <li key={idx}>{lbl}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {previewItem.notes && (
                  <div>
                    <p className="font-bold text-stone-800">Catatan:</p>
                    <p className="text-stone-700 mt-0.5 leading-relaxed">{previewItem.notes}</p>
                  </div>
                )}

                {previewItem.recommendation && (
                  <div>
                    <p className="font-bold text-stone-800">Rekomendasi Tindakan:</p>
                    <p className="text-stone-700 mt-0.5 leading-relaxed">{previewItem.recommendation}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 glass-footer border-t border-white/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-800 hover:to-emerald-800 text-white text-xs font-semibold btn-press"
              >
                Tutup Pratinjau
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="hidden print-only text-slate-900 font-sans">
        <div className="flex items-start justify-between pb-4 border-b-2 border-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-slate-900 text-white font-mono font-extrabold text-sm flex items-center justify-center">
              A2G
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                A2G • SMART POULTRY HEALTH SYSTEM
              </p>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 uppercase">
                Laporan Rekapitulasi Pemeriksaan Kesehatan Ternak
              </h1>
              <p className="text-[11px] text-slate-600">
                Sistem Deteksi Penyakit &amp; Manajemen Bebek dan Keluarganya (Si-Itik)
              </p>
            </div>
          </div>
          <div className="text-right text-[10px] text-slate-600 leading-relaxed">
            <p className="font-bold text-slate-900">DOKUMEN REKAP RESMI</p>
            <p>Dicetak: {printedAt} WIB</p>
            <p>Total Data: {totalRecords} catatan</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 my-4 text-[11px]">
          <div className="border border-slate-300 rounded-md p-3 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1 mb-1.5">
              Identitas Peternakan &amp; Akun
            </p>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Nama Peternakan:</span>
              <span className="font-bold text-slate-900 text-right">{user.farm_name || "-"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Jenis Ternak:</span>
              <span className="font-semibold text-slate-900 text-right">{user.flock_type || "Bebek & Keluarga"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Penanggung Jawab:</span>
              <span className="font-semibold text-slate-900 text-right">{user.full_name}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Populasi / Karantina:</span>
              <span className="font-semibold text-slate-900 text-right">
                {user.total_population ?? 0} ekor / {user.quarantine_count ?? 0} karantina
              </span>
            </div>
          </div>

          <div className="border border-slate-300 rounded-md p-3 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1 mb-1.5">
              Ringkasan Hasil Rekapitulasi
            </p>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Total Pemeriksaan Tercatat:</span>
              <span className="font-bold text-slate-900">{totalRecords} kasus</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Kondisi Normal / Sehat:</span>
              <span className="font-semibold text-emerald-800">{healthyCount} kasus</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Indikasi Penyakit (Cocci/NCD/Salmo):</span>
              <span className="font-semibold text-rose-800">{sickCount} kasus</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Status Penanganan:</span>
              <span className="font-semibold text-slate-900">
                {handledCount} selesai • {unhandledCount} belum ditangani
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3">
          <table className="w-full border-collapse border border-slate-400 text-[10.5px]">
            <thead>
              <tr className="bg-slate-100 text-slate-900 font-bold text-left">
                <th className="border border-slate-400 px-2 py-2 w-8 text-center">No</th>
                <th className="border border-slate-400 px-2.5 py-2 w-28">Tanggal &amp; Waktu</th>
                <th className="border border-slate-400 px-2.5 py-2 w-28">Lokasi Kandang</th>
                <th className="border border-slate-400 px-2 py-2 w-20">Metode</th>
                <th className="border border-slate-400 px-2.5 py-2">Diagnosis &amp; Risiko</th>
                <th className="border border-slate-400 px-2 py-2 w-16 text-right">Akurasi</th>
                <th className="border border-slate-400 px-2.5 py-2">Gejala / Catatan</th>
                <th className="border border-slate-400 px-2 py-2 w-24 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {scans.length === 0 ? (
                <tr>
                  <td colSpan={8} className="border border-slate-400 px-3 py-6 text-center text-slate-500">
                    Tidak ada data pemeriksaan pada filter yang dipilih.
                  </td>
                </tr>
              ) : (
                scans.map((item, index) => (
                  <tr key={item.id} className={index % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                    <td className="border border-slate-400 px-2 py-2 text-center font-mono">{index + 1}</td>
                    <td className="border border-slate-400 px-2.5 py-2 text-slate-700">
                      {formatDateID(item.created_at)}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-2 font-semibold text-slate-900">
                      {item.cage_location}
                      {item.flock_type ? (
                        <span className="block text-[9.5px] font-normal text-slate-500">{item.flock_type}</span>
                      ) : null}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-slate-700">
                      {renderScanTypeLabel(item.scan_type)}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-2">
                      <span className="font-bold text-slate-900 block">{item.label_name}</span>
                      <span className="text-[9.5px] text-slate-600">Risiko: {inferRiskLevel(item)}</span>
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono font-semibold">
                      {item.confidence}%
                    </td>
                    <td className="border border-slate-400 px-2.5 py-2 text-slate-700 leading-snug">
                      {item.symptom_labels && item.symptom_labels.length > 0 ? (
                        <p className="mb-0.5">
                          <span className="font-semibold">Gejala:</span> {item.symptom_labels.join("; ")}
                        </p>
                      ) : null}
                      {item.notes ? (
                        <p>
                          <span className="font-semibold">Catatan:</span> {item.notes}
                        </p>
                      ) : null}
                      {(!item.symptom_labels || item.symptom_labels.length === 0) && !item.notes ? "-" : null}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-center font-semibold">
                      {item.handled ? "Sudah Ditangani" : "Belum Ditangani"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex items-end justify-between gap-6 text-[10.5px]">
          <div className="max-w-md text-slate-600 leading-relaxed">
            <p className="font-bold text-slate-800">Catatan:</p>
            <p>
              Hasil analisis pada sistem A2G Si-Itik berfungsi sebagai skrining awal pemantauan kesehatan ternak.
              Untuk kasus risiko tinggi/kritis, segera lakukan isolasi dan konsultasi dengan dokter hewan atau penyuluh peternakan setempat.
            </p>
          </div>

          <div className="w-56 text-center shrink-0">
            <p className="text-slate-700">{printedDateOnly}</p>
            <p className="text-slate-700 mt-0.5">Penanggung Jawab Peternakan,</p>
            <div className="h-14 border-b border-slate-800 mt-2 mb-1.5" />
            <p className="font-bold text-slate-900">{user.full_name}</p>
            <p className="text-[9.5px] text-slate-500">{user.farm_name || "Peternak Si-Itik"}</p>
          </div>
        </div>
      </div>
    </>
  );
}



