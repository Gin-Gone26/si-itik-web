import React, { useEffect, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { apiRequest, setToken } from "../services/api";
import { IconBarn, IconCamera, IconCheckCircle, IconPlus, IconShield, IconTrash } from "./Icons";

const CLASS_META = [
  { key: "cocci", label: "Koksidiosis (cocci)", accent: "bg-gradient-to-r from-amber-500 to-orange-500", pill: "bg-amber-50 text-amber-800 border-amber-200" },
  { key: "healthy", label: "Normal / Sehat (healthy)", accent: "bg-gradient-to-r from-emerald-600 to-teal-500", pill: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  { key: "ncd", label: "Tetelo / NCD (ncd)", accent: "bg-gradient-to-r from-rose-600 to-orange-600", pill: "bg-rose-50 text-rose-800 border-rose-200" },
  { key: "salmo", label: "Salmonellosis (salmo)", accent: "bg-gradient-to-r from-sky-600 to-teal-600", pill: "bg-sky-50 text-sky-800 border-sky-200" },
];

const FLOCK_OPTIONS = [
  "Bebek & Keluarga (Bebek, Entok, Hibrida)",
  "Bebek Petelur",
  "Bebek Pedaging",
  "Entok / Serati",
  "Bebek Hibrida / Tikab",
];

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("File gambar tidak valid atau rusak."));
    img.src = src;
  });
}

async function renderFramedAvatar(src, zoom = 1, offsetX = 0, offsetY = 0, outputSize = 280) {
  if (!src) return "";
  const img = await loadImageElement(src);
  const canvas = document.createElement("canvas");
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Gagal memproses gambar profil.");

  ctx.clearRect(0, 0, outputSize, outputSize);
  const baseScale = Math.max(outputSize / img.naturalWidth, outputSize / img.naturalHeight);
  const finalScale = baseScale * Math.max(1, Number(zoom) || 1);
  const drawW = img.naturalWidth * finalScale;
  const drawH = img.naturalHeight * finalScale;

  const dx = (outputSize - drawW) / 2 + (Number(offsetX) || 0) * outputSize;
  const dy = (outputSize - drawH) / 2 + (Number(offsetY) || 0) * outputSize;

  ctx.drawImage(img, dx, dy, drawW, drawH);
  return canvas.toDataURL("image/jpeg", 0.86);
}

export default function DashboardView({
  user,
  avatarUrl = "",
  onAvatarChange,
  onUserUpdated,
  onNavigate,
  externalModal,
  onClearExternalModal,
}) {
  const [summary, setSummary] = useState(null);
  const [activeModal, setActiveModal] = useState(null); // "profile_account" | "farm_settings"
  const [photoModalOpen, setPhotoModalOpen] = useState(false);

  const [fullNameInput, setFullNameInput] = useState(user.full_name || "");
  const [draftAvatar, setDraftAvatar] = useState(avatarUrl || "");
  const [cropSource, setCropSource] = useState("");
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [photoModalError, setPhotoModalError] = useState("");

  const [emailInput, setEmailInput] = useState(user.email || "");
  const [showPasswordFields, setShowPasswordFields] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState("");
  const [newPasswordInput, setNewPasswordInput] = useState("");

  const [farmNameInput, setFarmNameInput] = useState(user.farm_name || "");
  const [flockTypeInput, setFlockTypeInput] = useState(
    user.flock_type || "Bebek & Keluarga (Bebek, Entok, Hibrida)"
  );
  const [growthPhaseInput, setGrowthPhaseInput] = useState(user.growth_phase || "Pembesaran / Layer");
  const [totalPopInput, setTotalPopInput] = useState(user.total_population ?? 0);
  const [quarantineInput, setQuarantineInput] = useState(user.quarantine_count ?? 0);
  const [draftBlocks, setDraftBlocks] = useState(user.cage_blocks || []);
  const [newBlockInput, setNewBlockInput] = useState("");

  const [saving, setSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [modalError, setModalError] = useState("");
  const [pageError, setPageError] = useState("");

  const kpiGridRef = useRef(null);
  const avatarInputRef = useRef(null);
  const cropBoxRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const dragStartRef = useRef({ pointerX: 0, pointerY: 0, originX: 0, originY: 0 });

  function stopProfileCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }

  function openPhotoModal() {
    stopProfileCamera();
    setPhotoModalError("");
    setCameraError("");
    setCropSource("");
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
    if (avatarInputRef.current) avatarInputRef.current.value = "";
    setPhotoModalOpen(true);
  }

  function closePhotoModal() {
    stopProfileCamera();
    setCropSource("");
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
    setPhotoModalError("");
    setCameraError("");
    if (avatarInputRef.current) avatarInputRef.current.value = "";
    setPhotoModalOpen(false);
  }

  function closeModal() {
    closePhotoModal();
    setActiveModal(null);
  }

  async function loadSummary() {
    try {
      const data = await apiRequest("/api/farm/summary");
      setSummary(data);
    } catch (err) {
      setPageError(err.message);
    }
  }

  useEffect(() => {
    loadSummary();
  }, [user.id]);

  useEffect(() => {
    if (!summary || !kpiGridRef.current) return;
    const cards = kpiGridRef.current.querySelectorAll("[data-kpi-card]");
    if (!cards.length) return;
    const anim = animate(cards, {
      opacity: [0, 1],
      translateY: [8, 0],
      delay: stagger(55),
      duration: 380,
      ease: "out(3)",
    });
    return () => anim?.pause?.();
  }, [summary]);

  useEffect(() => {
    if (!cameraOpen) return;
    let active = true;
    setCameraError("");

    async function startCamera() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setCameraError("Browser tidak mendukung akses kamera langsung.");
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        setCameraError("Izin kamera ditolak atau perangkat kamera tidak ditemukan.");
      }
    }

    startCamera();
    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [cameraOpen]);

  function normalizeModalSection(section) {
    if (section === "farm_name" || section === "farm_data" || section === "farm_settings") {
      return "farm_settings";
    }
    return "profile_account";
  }

  function openModalSection(section) {
    closePhotoModal();
    const srcUser = summary?.user || user;
    setFullNameInput(srcUser.full_name || "");
    setDraftAvatar(avatarUrl || "");
    setEmailInput(srcUser.email || "");
    setShowPasswordFields(false);
    setCurrentPasswordInput("");
    setNewPasswordInput("");

    setFarmNameInput(srcUser.farm_name || "");
    setFlockTypeInput(srcUser.flock_type || "Bebek & Keluarga (Bebek, Entok, Hibrida)");
    setGrowthPhaseInput(srcUser.growth_phase || "Pembesaran / Layer");
    setTotalPopInput(srcUser.total_population ?? 0);
    setQuarantineInput(srcUser.quarantine_count ?? 0);
    setDraftBlocks(
      Array.isArray(srcUser.cage_blocks) && srcUser.cage_blocks.length > 0
        ? [...srcUser.cage_blocks]
        : ["Kandang Blok A", "Karantina"]
    );
    setNewBlockInput("");
    setModalError("");
    setActiveModal(normalizeModalSection(section));
  }

  useEffect(() => {
    if (externalModal?.section) {
      openModalSection(externalModal.section);
      if (onClearExternalModal) onClearExternalModal();
    }
  }, [externalModal]);

  useEffect(() => {
    if (!activeModal && !photoModalOpen) return;
    function onKeyDown(e) {
      if (e.key === "Escape") {
        if (photoModalOpen) {
          closePhotoModal();
        } else {
          closeModal();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeModal, photoModalOpen]);

  async function handleAvatarFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    stopProfileCamera();
    setPhotoModalError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhotoModalError("Gunakan file gambar JPG, PNG, atau WEBP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoModalError("Ukuran foto maksimal 5 MB.");
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setCropSource(dataUrl);
      setCropZoom(1);
      setCropOffset({ x: 0, y: 0 });
    } catch (err) {
      setPhotoModalError(err.message);
    }
  }

  function handleCaptureProfilePhoto() {
    const video = videoRef.current;
    if (!video) return;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 640;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, w, h);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    stopProfileCamera();
    setPhotoModalError("");
    setCropSource(dataUrl);
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
  }

  function handleCropPointerDown(e) {
    if (!cropSource) return;
    e.preventDefault();
    setIsDraggingCrop(true);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      originX: cropOffset.x,
      originY: cropOffset.y,
    };
  }

  function handleCropPointerMove(e) {
    if (!isDraggingCrop || !cropBoxRef.current) return;
    const rect = cropBoxRef.current.getBoundingClientRect();
    const size = Math.max(1, rect.width);
    const dx = (e.clientX - dragStartRef.current.pointerX) / size;
    const dy = (e.clientY - dragStartRef.current.pointerY) / size;
    const maxPan = Math.max(0.15, (cropZoom - 1) * 0.45 + 0.15);
    setCropOffset({
      x: Math.min(maxPan, Math.max(-maxPan, dragStartRef.current.originX + dx)),
      y: Math.min(maxPan, Math.max(-maxPan, dragStartRef.current.originY + dy)),
    });
  }

  function handleCropPointerUp() {
    setIsDraggingCrop(false);
  }

  async function handleConfirmNewPhoto() {
    if (!cropSource) return;
    setPhotoModalError("");
    try {
      const framed = await renderFramedAvatar(cropSource, cropZoom, cropOffset.x, cropOffset.y, 280);
      setDraftAvatar(framed);
      closePhotoModal();
    } catch (err) {
      setPhotoModalError(err.message);
    }
  }

  async function handleSaveProfileAccount(e) {
    e.preventDefault();
    const srcUser = summary?.user || user;
    setSaving(true);
    setModalError("");
    setToastMessage("");
    try {
      const finalAvatar = draftAvatar || "";
      let currentUserObj = srcUser;

      if (fullNameInput.trim() && fullNameInput.trim() !== srcUser.full_name) {
        const profRes = await apiRequest("/api/auth/profile", {
          method: "PUT",
          body: JSON.stringify({ full_name: fullNameInput.trim() }),
        });
        currentUserObj = profRes.user;
      }

      const wantsEmailChange = emailInput.trim() && emailInput.trim() !== currentUserObj.email;
      const wantsPasswordChange = Boolean(newPasswordInput.trim());

      if (wantsEmailChange || wantsPasswordChange) {
        const accBody = { email: emailInput.trim() };
        if (wantsPasswordChange) {
          accBody.current_password = currentPasswordInput;
          accBody.new_password = newPasswordInput;
        }
        const accRes = await apiRequest("/api/auth/account", {
          method: "PUT",
          body: JSON.stringify(accBody),
        });
        if (accRes.access_token) setToken(accRes.access_token);
        currentUserObj = accRes.user;
      }

      if (onAvatarChange) {
        onAvatarChange(finalAvatar);
      }

      onUserUpdated(currentUserObj);
      setToastMessage("Profil, foto akun, dan pengaturan akun berhasil diperbarui.");
      closeModal();
      await loadSummary();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function handleAddDraftBlock() {
    const trimmed = newBlockInput.trim();
    if (!trimmed) return;
    setModalError("");
    if (draftBlocks.some((b) => b.toLowerCase() === trimmed.toLowerCase())) {
      setModalError("Nama lokasi/blok kandang tersebut sudah ada.");
      return;
    }
    setDraftBlocks((prev) => [...prev, trimmed]);
    setNewBlockInput("");
  }

  function handleRemoveDraftBlock(idxToRemove) {
    setModalError("");
    if (draftBlocks.length <= 1) {
      setModalError("Minimal harus ada 1 lokasi/blok kandang.");
      return;
    }
    setDraftBlocks((prev) => prev.filter((_, i) => i !== idxToRemove));
  }

  async function handleSaveFarmSettings(e) {
    e.preventDefault();
    if (draftBlocks.length === 0) {
      setModalError("Minimal harus ada 1 lokasi/blok kandang.");
      return;
    }
    setSaving(true);
    setModalError("");
    setToastMessage("");
    try {
      const data = await apiRequest("/api/farm/profile", {
        method: "PUT",
        body: JSON.stringify({
          farm_name: farmNameInput.trim() || "Peternakan Bebek & Keluarga",
          flock_type: flockTypeInput,
          total_population: Number(totalPopInput),
          quarantine_count: Number(quarantineInput),
          growth_phase: growthPhaseInput.trim() || "Pembesaran / Layer",
          cage_blocks: draftBlocks,
        }),
      });
      onUserUpdated(data.user);
      setToastMessage("Data peternakan, populasi, dan blok kandang tersimpan.");
      closeModal();
      await loadSummary();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function getInitials(name) {
    const parts = String(name || "U").trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  }

  const activeUser = summary?.user || user;
  const stats = summary?.stats || {
    total_population: activeUser.total_population ?? 0,
    quarantine_count: activeUser.quarantine_count ?? 0,
    total_scans: 0,
    unhandled_alerts: 0,
    class_counts: { cocci: 0, healthy: 0, ncd: 0, salmo: 0 },
  };
  const activeBlocks = activeUser.cage_blocks || [];
  const totalScansSafe = Math.max(1, Number(stats.total_scans || 0));

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 surface-sage border border-teal-800/15 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex items-start gap-3 sm:gap-3.5">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={activeUser.full_name}
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl object-cover border border-stone-200 shadow-2xs shrink-0 bg-white mt-0.5"
            />
          ) : (
            <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-gradient-to-br from-teal-700 via-emerald-700 to-amber-700 text-white text-sm font-extrabold flex items-center justify-center shadow-2xs shrink-0 mt-0.5">
              {getInitials(activeUser.full_name)}
            </span>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-stone-900">
                {activeUser.role === "admin" ? "Ringkasan Pemantauan Admin" : activeUser.farm_name}
              </h2>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  activeUser.is_verified
                    ? "bg-emerald-50/90 text-emerald-800 border-emerald-200"
                    : "bg-amber-50/90 text-amber-800 border-amber-200"
                }`}
              >
                <IconCheckCircle className="w-3 h-3" />
                {activeUser.is_verified ? "Email Terverifikasi" : "Menunggu Verifikasi OTP"}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-stone-600 mt-1">
              Jenis: <span className="font-semibold text-stone-800">{activeUser.flock_type || "Bebek & Keluarga"}</span> • Fase:{" "}
              <span className="font-semibold text-stone-800">{activeUser.growth_phase}</span> • Akun:{" "}
              <span className="font-medium text-stone-700">{activeUser.email}</span>
            </p>
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 mr-1">
                <IconBarn className="w-3.5 h-3.5 text-stone-400" />
                Blok Kandang:
              </span>
              {activeBlocks.map((b) => (
                <span
                  key={b}
                  className="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-gradient-to-b from-white to-stone-100/90 text-stone-700 border border-stone-200/90"
                >
                  {b}
                </span>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("scan")}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 hover:from-teal-800 hover:to-emerald-800 text-white text-sm font-semibold shadow-sm shadow-teal-900/15 shrink-0 btn-press"
        >
          <IconPlus className="w-4 h-4" />
          <span>Pemeriksaan Baru</span>
        </button>
      </div>

      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 text-emerald-900 text-sm animate-pop-in">
          {toastMessage}
        </div>
      )}
      {pageError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm animate-pop-in">
          {pageError}
        </div>
      )}

      <div ref={kpiGridRef} className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div data-kpi-card className="bg-gradient-to-br from-white via-white to-emerald-50/60 border border-stone-200/90 rounded-xl sm:rounded-2xl p-3 sm:p-5 card-interactive relative overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-emerald-600 to-teal-500 absolute top-0 left-0" />
          <p className="text-xs font-medium text-stone-500">Total Populasi Ternak</p>
          <p className="text-xl sm:text-3xl font-extrabold text-stone-900 mt-1 sm:mt-1.5 font-mono tabular-nums">
            {stats.total_population}
          </p>
          <p className="text-[11px] text-stone-400 mt-0.5 sm:mt-1">Ekor tercatat</p>
        </div>

        <div data-kpi-card className="bg-gradient-to-br from-white via-white to-amber-50/60 border border-stone-200/90 rounded-xl sm:rounded-2xl p-3 sm:p-5 card-interactive relative overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-amber-500 to-orange-500 absolute top-0 left-0" />
          <p className="text-xs font-medium text-stone-500">Ternak di Karantina</p>
          <p className="text-xl sm:text-3xl font-extrabold text-amber-800 mt-1 sm:mt-1.5 font-mono tabular-nums">
            {stats.quarantine_count}
          </p>
          <p className="text-[11px] text-stone-400 mt-0.5 sm:mt-1">Pemantauan isolasi</p>
        </div>

        <div data-kpi-card className="bg-gradient-to-br from-white via-white to-sky-50/60 border border-stone-200/90 rounded-xl sm:rounded-2xl p-3 sm:p-5 card-interactive relative overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-sky-600 to-teal-600 absolute top-0 left-0" />
          <p className="text-xs font-medium text-stone-500">Total Pemeriksaan</p>
          <p className="text-xl sm:text-3xl font-extrabold text-stone-900 mt-1 sm:mt-1.5 font-mono tabular-nums">
            {stats.total_scans}
          </p>
          <p className="text-[11px] text-stone-400 mt-0.5 sm:mt-1">Feses, klinis &amp; gabungan</p>
        </div>

        <div data-kpi-card className="bg-gradient-to-br from-white via-white to-rose-50/50 border border-stone-200/90 rounded-xl sm:rounded-2xl p-3 sm:p-5 card-interactive relative overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-rose-600 to-orange-500 absolute top-0 left-0" />
          <p className="text-xs font-medium text-stone-500">Kasus Belum Ditangani</p>
          <p className="text-xl sm:text-3xl font-extrabold text-rose-700 mt-1 sm:mt-1.5 font-mono tabular-nums">
            {stats.unhandled_alerts}
          </p>
          <p className="text-[11px] text-stone-400 mt-0.5 sm:mt-1">Perlu tindak lanjut</p>
        </div>
      </div>


      <div className="surface-warm border border-stone-200/90 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs shadow-xs">
        <div className="text-stone-700 leading-relaxed">
          <span className="font-bold text-stone-900">Catatan kondisi kandang: </span>
          {Number(stats.unhandled_alerts || 0) > 0 ? (
            <>
              Ada <span className="font-mono font-bold text-rose-700">{stats.unhandled_alerts}</span> pemeriksaan yang belum ditangani—cek blok kandang dan pisahkan bila perlu karantina.
            </>
          ) : Number(stats.total_scans || 0) > 0 ? (
            <>
              Semua catatan pemeriksaan sudah ditangani. Tetap pantau nafsu makan, feses, dan kondisi karantina harian.
            </>
          ) : (
            <>
              Belum ada pemeriksaan tercatat hari ini. Mulai cek sampel feses atau gejala klinis saat memantau kandang.
            </>
          )}
        </div>
        {Number(stats.unhandled_alerts || 0) > 0 && (
          <button
            type="button"
            onClick={() => onNavigate("history")}
            className="text-xs font-bold text-teal-800 hover:text-teal-950 underline underline-offset-2 shrink-0 self-start sm:self-center btn-press"
          >
            Buka Riwayat
          </button>
        )}
      </div>
      <div className="surface-warm border border-stone-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3 sm:mb-4">
          <h3 className="text-sm font-bold text-stone-900">Ringkasan Hasil Pemeriksaan (4 Kelas)</h3>
          <span className="text-xs text-stone-500 font-mono">Total: {stats.total_scans}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          {CLASS_META.map((cls) => {
            const count = stats.class_counts?.[cls.key] ?? 0;
            const pct = stats.total_scans > 0 ? Math.round((count / totalScansSafe) * 100) : 0;
            return (
              <div
                key={cls.key}
                className="p-2.5 sm:p-3.5 rounded-xl bg-gradient-to-b from-white to-stone-50/90 border border-stone-200/80 card-interactive space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${cls.pill}`}>
                    {cls.key}
                  </span>
                  <span className="text-lg sm:text-xl font-extrabold text-stone-900 font-mono tabular-nums">{count}</span>
                </div>
                <p className="text-xs font-medium text-stone-700">{cls.label}</p>
                <div className="w-full h-1.5 rounded-full bg-stone-200/80 overflow-hidden">
                  <div
                    className={`h-full ${cls.accent} rounded-full transition-all duration-700 ease-out`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {activeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 glass-backdrop animate-pop-in"
          onClick={closeModal}
        >
          <div
            className="w-full max-w-xl glass-modal rounded-3xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 glass-header border-b border-white/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-700 to-emerald-700 text-white flex items-center justify-center shadow-2xs">
                  {activeModal === "profile_account" ? (
                    <IconShield className="w-4 h-4" />
                  ) : (
                    <IconBarn className="w-4 h-4" />
                  )}
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-stone-900">
                      {activeModal === "profile_account" ? "Profil & Pengaturan Akun" : "Data & Blok Peternakan"}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-teal-50 text-teal-800 border border-teal-200/80">
                      {activeUser.role || "peternak"}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500">
                    {activeModal === "profile_account"
                      ? "Kelola foto profil, identitas, dan keamanan akun."
                      : "Kelola informasi peternakan, populasi, dan blok kandang."}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeModal}
                aria-label="Tutup modal"
                className="w-8 h-8 rounded-xl bg-white hover:bg-stone-100 border border-stone-200/80 text-stone-600 flex items-center justify-center text-sm font-bold btn-press"
              >
                ×
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {modalError}
                </div>
              )}

              {activeModal === "profile_account" && (
                <form id="profile-account-form" onSubmit={handleSaveProfileAccount} className="space-y-4">
                  <div className="p-4 rounded-2xl glass-subcard">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      {draftAvatar ? (
                        <img
                          src={draftAvatar}
                          alt="Foto profil"
                          className="w-20 h-20 rounded-2xl object-cover border border-stone-200 shadow-2xs shrink-0 bg-stone-100"
                        />
                      ) : (
                        <span className="w-20 h-20 rounded-2xl bg-gradient-to-br from-teal-700 via-emerald-700 to-amber-700 text-white text-xl font-extrabold flex items-center justify-center shrink-0">
                          {getInitials(fullNameInput || activeUser.full_name)}
                        </span>
                      )}

                      <div className="flex-1 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Foto Profil</p>
                          <span className="text-[11px] text-stone-400">JPG, PNG, WEBP • Maks 5 MB</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={openPhotoModal}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-800 hover:to-emerald-800 text-white text-xs font-semibold btn-press"
                          >
                            <IconCamera className="w-3.5 h-3.5" />
                            <span>Ganti Foto Profil</span>
                          </button>

                          {draftAvatar && (
                            <button
                              type="button"
                              onClick={() => setDraftAvatar("")}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold btn-press"
                            >
                              <IconTrash className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl glass-subcard grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">Nama Lengkap</label>
                      <input
                        type="text"
                        required
                        value={fullNameInput}
                        onChange={(e) => setFullNameInput(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">Email Akun</label>
                      <input
                        type="email"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm"
                      />
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl glass-subcard space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-stone-800">Keamanan &amp; Password</p>
                        <p className="text-[11px] text-stone-500">Ubah password hanya jika diperlukan.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPasswordFields((prev) => !prev);
                          if (showPasswordFields) {
                            setCurrentPasswordInput("");
                            setNewPasswordInput("");
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl border border-stone-300 bg-stone-50 hover:bg-stone-100 text-xs font-semibold text-stone-700 btn-press"
                      >
                        {showPasswordFields ? "Tutup Form" : "Ganti Password"}
                      </button>
                    </div>

                    {showPasswordFields && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-stone-200/70 animate-fade-up">
                        <div>
                          <label className="block text-xs font-medium text-stone-700 mb-1">Password Saat Ini</label>
                          <input
                            type="password"
                            value={currentPasswordInput}
                            onChange={(e) => setCurrentPasswordInput(e.target.value)}
                            placeholder="Password lama"
                            className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-stone-700 mb-1">Password Baru</label>
                          <input
                            type="password"
                            minLength={6}
                            value={newPasswordInput}
                            onChange={(e) => setNewPasswordInput(e.target.value)}
                            placeholder="Minimal 6 karakter"
                            className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-sm"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </form>
              )}

              {activeModal === "farm_settings" && (
                <form id="farm-settings-form" onSubmit={handleSaveFarmSettings} className="space-y-4">
                  <div className="p-4 rounded-2xl glass-subcard space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">Nama Peternakan</label>
                      <input
                        type="text"
                        required
                        value={farmNameInput}
                        onChange={(e) => setFarmNameInput(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">Jenis Ternak</label>
                        <select
                          value={flockTypeInput}
                          onChange={(e) => setFlockTypeInput(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm bg-white"
                        >
                          {FLOCK_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">Fase Ternak</label>
                        <input
                          type="text"
                          required
                          value={growthPhaseInput}
                          onChange={(e) => setGrowthPhaseInput(e.target.value)}
                          placeholder="DOD / Pembesaran / Layer"
                          className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl glass-subcard grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">Total Populasi (ekor)</label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={totalPopInput}
                        onChange={(e) => setTotalPopInput(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">Jumlah Karantina (ekor)</label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={quarantineInput}
                        onChange={(e) => setQuarantineInput(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl glass-subcard space-y-2.5">
                    <label className="block text-xs font-semibold text-stone-700">Lokasi / Blok Kandang</label>
                    <div className="flex flex-wrap gap-2">
                      {draftBlocks.map((block, idx) => (
                        <span
                          key={`${block}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-50 text-stone-800 border border-stone-200"
                        >
                          <span>{block}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftBlock(idx)}
                            title="Hapus blok"
                            className="text-stone-400 hover:text-rose-600 font-bold leading-none"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newBlockInput}
                        onChange={(e) => setNewBlockInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddDraftBlock();
                          }
                        }}
                        placeholder="Tambah blok (misal: Kandang Blok C)"
                        className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-sm"
                      />
                      <button
                        type="button"
                        onClick={handleAddDraftBlock}
                        className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-stone-200/80 hover:bg-stone-300/80 text-stone-800 text-xs font-semibold btn-press"
                      >
                        <IconPlus className="w-3.5 h-3.5" />
                        <span>Blok</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>

            <div className="px-6 py-3.5 glass-footer border-t border-white/60 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 btn-press"
              >
                Batal
              </button>
              <button
                type="submit"
                form={activeModal === "profile_account" ? "profile-account-form" : "farm-settings-form"}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-800 hover:to-emerald-800 text-white text-xs font-semibold shadow-2xs disabled:opacity-60 btn-press"
              >
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {photoModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 glass-backdrop animate-pop-in"
          onClick={closePhotoModal}
        >
          <div
            className="w-full max-w-md glass-modal rounded-3xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 glass-header border-b border-white/60 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-extrabold tracking-tight text-stone-900">Ganti Foto Profil</h4>
                <p className="text-[11px] text-stone-500">Pilih file atau ambil foto via kamera, lalu atur ukurannya.</p>
              </div>
              <button
                type="button"
                onClick={closePhotoModal}
                aria-label="Tutup modal ganti foto"
                className="w-8 h-8 rounded-xl bg-white hover:bg-stone-100 border border-stone-200/80 text-stone-600 flex items-center justify-center text-sm font-bold btn-press"
              >
                ×
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {photoModalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {photoModalError}
                </div>
              )}

              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarFileChange}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-800 hover:to-emerald-800 text-white text-xs font-semibold btn-press"
                >
                  <IconCamera className="w-4 h-4 shrink-0" />
                  <span>Pilih &amp; Atur</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (cameraOpen) {
                      stopProfileCamera();
                    } else {
                      setPhotoModalError("");
                      setCropSource("");
                      setCameraOpen(true);
                    }
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold btn-press ${
                    cameraOpen
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : "border-teal-200 bg-teal-50/80 hover:bg-teal-100/80 text-teal-900"
                  }`}
                >
                  <IconCamera className="w-4 h-4 shrink-0" />
                  <span>{cameraOpen ? "Tutup Kamera" : "Kamera Langsung"}</span>
                </button>
              </div>

              {cameraOpen && (
                <div className="p-3.5 rounded-2xl glass-subcard space-y-3 animate-fade-up">
                  {cameraError ? (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                      {cameraError}
                    </div>
                  ) : (
                    <>
                      <div className="w-48 h-48 mx-auto rounded-2xl overflow-hidden border-2 border-teal-600/40 bg-stone-950 shadow-inner">
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full h-full object-cover -scale-x-100"
                        />
                      </div>
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={handleCaptureProfilePhoto}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-800 hover:to-emerald-800 text-white text-xs font-semibold btn-press"
                        >
                          <IconCamera className="w-3.5 h-3.5" />
                          <span>Ambil Foto</span>
                        </button>
                        <button
                          type="button"
                          onClick={stopProfileCamera}
                          className="px-3.5 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold btn-press"
                        >
                          Batal
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {cropSource && (
                <div className="p-3.5 rounded-2xl glass-subcard space-y-3 animate-fade-up">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-800">Atur Ukuran &amp; Posisi Foto</span>
                    <span className="text-[11px] text-stone-500">Geser foto atau zoom</span>
                  </div>

                  <div
                    ref={cropBoxRef}
                    onPointerDown={handleCropPointerDown}
                    onPointerMove={handleCropPointerMove}
                    onPointerUp={handleCropPointerUp}
                    onPointerCancel={handleCropPointerUp}
                    onPointerLeave={handleCropPointerUp}
                    className="w-44 h-44 mx-auto rounded-2xl overflow-hidden border-2 border-teal-600/40 bg-stone-900 relative select-none touch-none cursor-grab active:cursor-grabbing shadow-inner"
                  >
                    <img
                      src={cropSource}
                      alt="Pratinjau skala foto"
                      draggable={false}
                      style={{
                        transform: `translate(${cropOffset.x * 100}%, ${cropOffset.y * 100}%) scale(${cropZoom})`,
                      }}
                      className="w-full h-full object-cover origin-center transition-transform duration-75"
                    />
                    <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/25" />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-stone-700">Zoom (Kecil / Besar)</span>
                      <span className="font-mono font-bold text-teal-800">{cropZoom.toFixed(2)}x</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCropZoom((z) => Math.max(1, Number((z - 0.15).toFixed(2))))}
                        className="w-8 h-8 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-sm font-bold text-stone-700 btn-press"
                      >
                        -
                      </button>
                      <input
                        type="range"
                        min="1"
                        max="2.5"
                        step="0.05"
                        value={cropZoom}
                        onChange={(e) => setCropZoom(Number(e.target.value))}
                        className="flex-1 accent-teal-700 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => setCropZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
                        className="w-8 h-8 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-sm font-bold text-stone-700 btn-press"
                      >
                        +
                      </button>
                    </div>
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCropZoom(1);
                          setCropOffset({ x: 0, y: 0 });
                        }}
                        className="px-3 py-1 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-[11px] font-semibold btn-press"
                      >
                        Reset Posisi
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!cameraOpen && !cropSource && (
                <div className="p-4 rounded-2xl glass-subcard text-center text-xs text-stone-500">
                  Pilih <span className="font-semibold text-stone-700">Pilih &amp; Atur</span> untuk mengunggah foto dari perangkat atau{" "}
                  <span className="font-semibold text-stone-700">Kamera Langsung</span> untuk mengambil foto baru.
                </div>
              )}
            </div>

            <div className="px-5 py-3 glass-footer border-t border-white/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closePhotoModal}
                className="px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 btn-press"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!cropSource}
                onClick={handleConfirmNewPhoto}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-800 hover:to-emerald-800 text-white text-xs font-semibold disabled:opacity-50 btn-press"
              >
                Gunakan Foto Ini
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

