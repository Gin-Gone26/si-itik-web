import React, { useEffect, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { apiRequest } from "../services/api";
import { enqueueScanCreate, isNetworkOrServerError } from "../services/offlineQueue";
import { ScanOptionsPrompt } from "./ScanIllustration";
import { IconAlert, IconCamera, IconCheckCircle, IconChecklist, IconLayers, IconSliders, IconUpload } from "./Icons";

const CLASS_ORDER = [
  { key: "cocci", label: "Koksidiosis (cocci)", bar: "bg-gradient-to-r from-amber-500 to-orange-500" },
  { key: "healthy", label: "Normal / Sehat (healthy)", bar: "bg-gradient-to-r from-emerald-600 to-teal-500" },
  { key: "ncd", label: "Newcastle Disease / Tetelo (ncd)", bar: "bg-gradient-to-r from-rose-600 to-orange-600" },
  { key: "salmo", label: "Salmonellosis / Kolera (salmo)", bar: "bg-gradient-to-r from-sky-600 to-teal-600" },
];

const FLOCK_OPTIONS = [
  "Bebek & Keluarga (Bebek, Entok, Hibrida)",
  "Bebek Petelur",
  "Bebek Pedaging",
  "Entok / Serati",
  "Bebek Hibrida / Tikab",
];

const FALLBACK_SYMPTOMS = [
  { key: "leher_terpuntir", label: "Leher terpuntir (tortikolis) / gemetar" },
  { key: "gangguan_napas", label: "Sesak napas, ngorok, atau keluar lendir dari hidung/paruh" },
  { key: "lumpuh_sayap_kaki", label: "Kelumpuhan sayap/kaki atau sempoyongan" },
  { key: "kematian_mendadak", label: "Kematian mendadak lebih dari 1 ekor dalam 24 jam" },
  { key: "diare_hijau_putih", label: "Diare encer kehijauan atau keputihan menempel di kloaka" },
  { key: "feses_darah_lendir", label: "Feses bercampur darah segar/kecokelatan atau lendir pekat" },
  { key: "lesu_bulu_kusam", label: "Ternak lesu, menyendiri, sayap terkulai, dan bulu kusam" },
  { key: "nafsu_makan_turun", label: "Nafsu makan turun drastis namun minum berlebihan" },
  { key: "kandang_basah_lembap", label: "Alas kandang basah/lembap berlebih" },
  { key: "aktif_normal", label: "Ternak aktif bergerak, responsif, dan nafsu makan normal" },
];

const ACTION_CHECKLIST = [
  { id: "isolasi", text: "Pisahkan ternak bergejala ke zona/blok karantina terpisah" },
  { id: "pakan_air", text: "Pisahkan & bersihkan tempat pakan serta air minum agar tidak menular" },
  { id: "sanitasi", text: "Keringkan/ganti alas kandang lembap dan lakukan sanitasi/disinfeksi" },
  { id: "akses_rujuk", text: "Batasi keluar-masuk orang/alat dan hubungi penyuluh/dokter hewan bila memburuk" },
];

export default function ScanView({ user, onScanCreated, onOpenFarmDataModal }) {
  const [livePopulation, setLivePopulation] = useState(Number(user?.total_population ?? 0));
  const [liveBlocks, setLiveBlocks] = useState(
    user?.cage_blocks && user.cage_blocks.length > 0 ? user.cage_blocks : ["Kandang Blok A", "Karantina"]
  );
  const [popChecked, setPopChecked] = useState(false);

  const population = Number(livePopulation ?? 0);
  const hasPopulation = population > 0;
  const blocks = liveBlocks;

  const [flockType, setFlockType] = useState(
    user?.flock_type || "Bebek & Keluarga (Bebek, Entok, Hibrida)"
  );
  const [scanType, setScanType] = useState("feses");
  const [symptomOptions, setSymptomOptions] = useState(FALLBACK_SYMPTOMS);
  const [selectedSymptoms, setSelectedSymptoms] = useState([]);

  const [inputMode, setInputMode] = useState("upload");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [facingMode, setFacingMode] = useState("environment");

  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [cageLocation, setCageLocation] = useState(blocks[0]);
  const [notes, setNotes] = useState("");
  const [checkedActions, setCheckedActions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const resultBoxRef = useRef(null);

  useEffect(() => {
    if (!result || !resultBoxRef.current) return;
    const animations = [];

    const sections = resultBoxRef.current.querySelectorAll("[data-result-section]");
    if (sections.length > 0) {
      animations.push(
        animate(sections, {
          opacity: [0, 1],
          translateY: [8, 0],
          delay: stagger(65),
          duration: 400,
          ease: "out(3)",
        })
      );
    }

    resultBoxRef.current.querySelectorAll("[data-prob-bar]").forEach((el) => {
      const targetWidth = el.getAttribute("data-target-width") || "0%";
      animations.push(
        animate(el, {
          width: ["0%", targetWidth],
          duration: 550,
          ease: "out(3)",
        })
      );
    });

    return () => {
      animations.forEach((anim) => anim?.pause?.());
    };
  }, [result]);

  useEffect(() => {
    if (user?.flock_type) {
      setFlockType(user.flock_type);
    }
  }, [user?.flock_type]);

  useEffect(() => {
    let active = true;
    apiRequest("/api/farm/summary")
      .then((data) => {
        if (!active) return;
        const pop = Number(data?.stats?.total_population ?? data?.user?.total_population ?? 0);
        setLivePopulation(Number.isFinite(pop) ? pop : 0);
        if (data?.user?.flock_type) {
          setFlockType(data.user.flock_type);
        }
        const nextBlocks = data?.user?.cage_blocks;
        if (Array.isArray(nextBlocks) && nextBlocks.length > 0) {
          setLiveBlocks(nextBlocks);
          setCageLocation((prev) => (nextBlocks.includes(prev) ? prev : nextBlocks[0]));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setPopChecked(true);
      });

    apiRequest("/api/scan/symptoms")
      .then((data) => {
        if (active && Array.isArray(data?.symptoms) && data.symptoms.length > 0) {
          setSymptomOptions(data.symptoms);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [user?.id, user?.total_population]);

  function stopCameraStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }

  async function startCamera(targetFacing = facingMode) {
    setError("");
    if (!hasPopulation) {
      setError("Populasi ternak masih 0 ekor. Isi data populasi terlebih dahulu sebelum menggunakan kamera.");
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError("Browser ini tidak mendukung akses kamera langsung. Gunakan mode Unggah File.");
      return;
    }

    stopCameraStream();
    setCameraLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: targetFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraActive(false);
      setError("Tidak dapat mengakses kamera. Periksa izin kamera di browser atau pastikan kamera tersedia.");
    } finally {
      setCameraLoading(false);
    }
  }

  const needsImage = scanType === "feses" || scanType === "gabungan";
  const needsSymptoms = scanType === "gejala" || scanType === "gabungan";

  useEffect(() => {
    if (hasPopulation && needsImage && inputMode === "camera") {
      startCamera(facingMode);
    } else {
      stopCameraStream();
    }
    return () => {
      stopCameraStream();
    };
  }, [hasPopulation, needsImage, inputMode, facingMode]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function setSelectedFile(nextFile) {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setFile(nextFile);
    setPreviewUrl(nextFile ? URL.createObjectURL(nextFile) : "");
  }

  function handleFileChange(e) {
    const selected = e.target.files?.[0] || null;
    setError("");
    setResult(null);
    setSelectedFile(selected);
  }

  function handleCapturePhoto() {
    setError("");
    setResult(null);
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !cameraActive) {
      setError("Kamera belum aktif. Aktifkan kamera terlebih dahulu.");
      return;
    }

    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    if (width === 0 || height === 0) {
      setError("Frame kamera belum siap. Tunggu sebentar lalu coba ambil foto lagi.");
      return;
    }

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("Gagal memproses tangkapan kamera.");
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("Gagal membuat file gambar dari kamera.");
          return;
        }
        const capturedFile = new File([blob], `kamera-a2g-si-itik-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        setSelectedFile(capturedFile);
        stopCameraStream();
      },
      "image/jpeg",
      0.92
    );
  }

  function toggleSymptom(key) {
    setError("");
    setResult(null);
    setSelectedSymptoms((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  }

  function toggleActionCheck(id) {
    setCheckedActions((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!hasPopulation) {
      setError("Tidak dapat menjalankan pemeriksaan karena populasi ternak tercatat 0 ekor. Silakan isi data populasi terlebih dahulu.");
      return;
    }
    if (needsImage && !file) {
      setError("Pilih file foto sampel feses atau ambil dari kamera terlebih dahulu.");
      return;
    }
    if (needsSymptoms && selectedSymptoms.length === 0) {
      setError("Pilih minimal satu gejala klinis atau kondisi kandang.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);
    setCheckedActions([]);

    try {
      const formData = new FormData();
      formData.append("scan_type", scanType);
      formData.append("flock_type", flockType);
      formData.append("symptoms", JSON.stringify(selectedSymptoms));
      if (needsImage && file) {
        formData.append("image", file);
      }
      formData.append("cage_location", cageLocation);
      formData.append("notes", notes);

      const data = await apiRequest("/api/scan/predict", {
        method: "POST",
        body: formData,
      });
      setResult(data.scan);
      if (onScanCreated) onScanCreated(data.scan);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function getRiskBadgeClass(risk) {
    if (risk === "Kritis") return "bg-rose-100 text-rose-800 border-rose-200";
    if (risk === "Tinggi") return "bg-amber-100 text-amber-800 border-amber-200";
    return "bg-emerald-100 text-emerald-800 border-emerald-200";
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        className="surface-warm border border-stone-200/90 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-stone-900">Pemeriksaan Kesehatan Ternak</h2>
          <p className="text-xs text-stone-600 mt-1">
            Populasi aktif tercatat:{" "}
            <span className="font-mono font-bold text-stone-900">
              {popChecked ? `${population} ekor` : "Memeriksa..."}
            </span>{" "}
            • Pilih blok, jenis ternak, lalu cek lewat foto feses atau gejala.
          </p>
        </div>

        {popChecked && !hasPopulation && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50/70 border border-amber-200 text-amber-950 space-y-2.5 animate-pop-in">
            <div className="flex items-start gap-2.5">
              <IconAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-bold text-amber-900">Populasi Ternak Masih 0 Ekor</p>
                <p className="mt-0.5 text-amber-800">
                  Pemeriksaan tidak dapat dilakukan saat belum ada populasi ternak yang tercatat. Lengkapi dulu jumlah populasi pada data peternakan.
                </p>
              </div>
            </div>
            {onOpenFarmDataModal && (
              <button
                type="button"
                onClick={onOpenFarmDataModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-700 to-orange-700 hover:from-amber-800 hover:to-orange-800 text-white text-xs font-semibold btn-press"
              >
                <IconSliders className="w-3.5 h-3.5" />
                <span>Isi Data Populasi Sekarang</span>
              </button>
            )}
          </div>
        )}

        <fieldset
          disabled={!popChecked || !hasPopulation}
          className={`space-y-4 ${!popChecked || !hasPopulation ? "opacity-55 pointer-events-none" : ""}`}
        >
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600 mb-1.5">
              Jenis / Kelompok Ternak
            </label>
            <select
              value={flockType}
              onChange={(e) => setFlockType(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm bg-white"
            >
              {FLOCK_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600 mb-1.5">
              Metode Pemeriksaan
            </label>
            <div className="grid grid-cols-3 gap-1.5 bg-stone-200/60 p-1 rounded-xl border border-stone-300/40">
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setResult(null);
                  setScanType("feses");
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg transition-all duration-200 btn-press ${
                  scanType === "feses" ? "bg-gradient-to-b from-white to-teal-50/50 text-teal-900 shadow-xs" : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <IconCamera className="w-3.5 h-3.5" />
                <span>Foto Feses</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setResult(null);
                  setScanType("gejala");
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg transition-all duration-200 btn-press ${
                  scanType === "gejala" ? "bg-gradient-to-b from-white to-teal-50/50 text-teal-900 shadow-xs" : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <IconChecklist className="w-3.5 h-3.5" />
                <span>Gejala Klinis</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setResult(null);
                  setScanType("gabungan");
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg transition-all duration-200 btn-press ${
                  scanType === "gabungan" ? "bg-gradient-to-b from-white to-teal-50/50 text-teal-900 shadow-xs" : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <IconLayers className="w-3.5 h-3.5" />
                <span>Gabungan</span>
              </button>
            </div>
          </div>

          {needsImage && (
            <div key={`img-${scanType}`} className="space-y-3 pt-1 animate-fade-up">
              <div className="grid grid-cols-2 gap-1.5 bg-stone-200/60 p-1 rounded-xl border border-stone-300/40">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setInputMode("upload");
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg transition btn-press ${
                    inputMode === "upload" ? "bg-white text-stone-900 shadow-xs" : "text-stone-600"
                  }`}
                >
                  <IconUpload className="w-3.5 h-3.5" />
                  <span>Unggah File Foto</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setInputMode("camera");
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg transition btn-press ${
                    inputMode === "camera" ? "bg-white text-stone-900 shadow-xs" : "text-stone-600"
                  }`}
                >
                  <IconCamera className="w-3.5 h-3.5" />
                  <span>Kamera Langsung</span>
                </button>
              </div>

              {inputMode === "upload" ? (
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">Foto Sampel Feses</label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="block w-full text-sm text-stone-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-teal-50 file:text-teal-800 hover:file:bg-teal-100 transition"
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="rounded-xl overflow-hidden border border-stone-200 bg-gradient-to-br from-stone-900 to-stone-950 aspect-video flex items-center justify-center relative">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${cameraActive ? "block" : "hidden"}`}
                    />
                    {cameraActive && (
                      <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 text-white text-[11px] font-medium backdrop-blur-xs">
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                        Kamera Aktif
                      </span>
                    )}
                    {!cameraActive && (
                      <div className="p-4 text-center text-xs text-stone-300">
                        {cameraLoading
                          ? "Menyalakan kamera..."
                          : "Kamera dijeda. Klik 'Ambil Ulang Foto' untuk menyalakan kembali."}
                      </div>
                    )}
                  </div>
                  <canvas ref={canvasRef} className="hidden" />

                  <div className="flex flex-wrap gap-2">
                    {cameraActive ? (
                      <button
                        type="button"
                        onClick={handleCapturePhoto}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-stone-800 to-stone-950 text-white text-xs font-semibold btn-press"
                      >
                        <IconCamera className="w-3.5 h-3.5" />
                        <span>Ambil Foto</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startCamera(facingMode)}
                        disabled={cameraLoading}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-stone-800 to-stone-950 text-white text-xs font-semibold disabled:opacity-60 btn-press"
                      >
                        <IconCamera className="w-3.5 h-3.5" />
                        <span>{cameraLoading ? "Menyiapkan..." : file ? "Ambil Ulang Foto" : "Aktifkan Kamera"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setFacingMode((prev) => (prev === "environment" ? "user" : "environment"))}
                      className="px-3 py-2 rounded-xl border border-stone-300 bg-white/80 hover:bg-stone-50 text-xs font-medium text-stone-700 btn-press"
                    >
                      Ganti Kamera ({facingMode === "environment" ? "Belakang" : "Depan"})
                    </button>
                  </div>
                </div>
              )}

              {previewUrl && (
                <div className="rounded-xl overflow-hidden border border-stone-200 bg-stone-100 max-h-56 flex items-center justify-center animate-pop-in">
                  <img src={previewUrl} alt="Pratinjau sampel" className="max-h-56 w-full object-contain" />
                </div>
              )}
            </div>
          )}

          {needsSymptoms && (
            <div key={`sym-${scanType}`} className="space-y-2 pt-1 animate-fade-up">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-stone-700">
                  Pilih Gejala Klinis Ternak / Kondisi Kandang
                </label>
                <span className="text-[11px] font-mono font-semibold text-teal-800">
                  {selectedSymptoms.length} dipilih
                </span>
              </div>
              <div className="max-h-56 overflow-y-auto border border-stone-200 rounded-xl p-2.5 space-y-1.5 bg-gradient-to-b from-stone-50/90 to-white">
                {symptomOptions.map((sym) => {
                  const checked = selectedSymptoms.includes(sym.key);
                  return (
                    <label
                      key={sym.key}
                      className={`flex items-start gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-all duration-150 ${
                        checked
                          ? "bg-gradient-to-r from-emerald-50 to-teal-50/70 border-teal-400/70 text-teal-950 font-semibold shadow-2xs"
                          : "bg-white border-stone-200/80 text-stone-700 hover:bg-stone-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSymptom(sym.key)}
                        className="mt-0.5 rounded border-stone-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span>{sym.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">Lokasi / Blok Kandang</label>
            <input
              type="text"
              list="cage-block-suggestions"
              required
              value={cageLocation}
              onChange={(e) => setCageLocation(e.target.value)}
              placeholder="Pilih atau ketik lokasi kandang"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm"
            />
            <datalist id="cage-block-suggestions">
              {blocks.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">Catatan Tambahan (Opsional)</label>
            <textarea rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: 3 ekor entok/bebek tampak lesu sejak pagi"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm"
            />
          </div>
        </fieldset>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm animate-pop-in">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={!popChecked || !hasPopulation || loading}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 hover:from-teal-800 hover:to-emerald-800 text-white font-semibold text-sm shadow-sm shadow-teal-900/20 disabled:opacity-50 disabled:cursor-not-allowed btn-press"
        >
          {!popChecked
            ? "Memeriksa data populasi..."
            : !hasPopulation
            ? "Isi Populasi Ternak Dulu untuk Memulai"
            : loading
            ? "Menganalisis & menyimpan..."
            : "Jalankan Analisis & Simpan"}
        </button>
      </form>

      <div className="surface-sage border border-stone-200/90 rounded-2xl p-5 sm:p-6 shadow-xs lg:sticky lg:top-20">
        <h3 className="text-lg font-extrabold tracking-tight text-stone-900 mb-3">Hasil Analisis</h3>
        {!result ? (
          <div className="h-64 flex flex-col items-center justify-center text-center text-sm text-stone-500 border border-dashed border-stone-300/80 rounded-2xl p-5 bg-gradient-to-b from-white/70 to-stone-50/60">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-teal-100 to-amber-100 text-teal-800 font-mono font-extrabold text-xs flex items-center justify-center mb-2.5 animate-float-soft">
              A2G
            </span>
            <p className="max-w-xs text-xs leading-relaxed">
              Hasil klasifikasi 4 kelas, tingkat kecocokan, status risiko, dan rekomendasi tindakan untuk ternak anda akan tampil di sini.
            </p>
          </div>
        ) : (
          <div ref={resultBoxRef} key={result.id || result.label} className="space-y-4">
            <div data-result-section className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-stone-200/70">
              <div>
                <p className="text-xs font-medium text-stone-500">
                  {result.flock_type || "Bebek & Keluarga"} •{" "}
                  {result.scan_type === "gejala" ? "Gejala Klinis" : result.scan_type === "gabungan" ? "Gabungan" : "Foto Feses"}
                </p>
                <h4 className="text-xl font-extrabold text-stone-900 mt-0.5">{result.label_name}</h4>
                <p className="text-xs text-stone-600 mt-1">
                  Lokasi: <span className="font-semibold text-stone-800">{result.cage_location}</span> • Kecocokan:{" "}
                  <span className="font-mono font-bold text-stone-900">{result.confidence}%</span>
                </p>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-bold border ${getRiskBadgeClass(result.risk_level)}`}>
                Risiko: {result.risk_level}
              </span>
            </div>

            {result.symptom_labels && result.symptom_labels.length > 0 && (
              <div data-result-section className="p-3 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50/70 border border-amber-200/80 text-xs">
                <p className="font-bold text-amber-950 mb-1">Gejala Klinis Tercatat:</p>
                <ul className="list-disc list-inside text-amber-900 space-y-0.5">
                  {result.symptom_labels.map((lbl, idx) => (
                    <li key={idx}>{lbl}</li>
                  ))}
                </ul>
              </div>
            )}

            <div data-result-section>
              <p className="text-xs font-bold text-stone-700 mb-2.5">Distribusi Skor 4 Kelas</p>
              <div className="space-y-2.5">
                {CLASS_ORDER.map((item) => {
                  const pct = result.probabilities?.[item.key] ?? 0;
                  const clamped = `${Math.min(100, Math.max(0, pct))}%`;
                  return (
                    <div key={item.key}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-stone-700 font-medium">{item.label}</span>
                        <span className="font-mono font-bold text-stone-900">{pct}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-stone-200/70 overflow-hidden">
                        <div
                          data-prob-bar
                          data-target-width={clamped}
                          className={`h-full ${item.bar} rounded-full`}
                          style={{ width: clamped }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div data-result-section className="p-3.5 rounded-xl bg-gradient-to-br from-white to-stone-50/90 border border-stone-200/90 space-y-2.5 text-xs">
              <div>
                <p className="font-bold text-stone-800">Deskripsi Kondisi:</p>
                <p className="text-stone-600 mt-0.5 leading-relaxed">{result.description}</p>
              </div>
              <div>
                <p className="font-bold text-stone-800">Rekomendasi Tindakan:</p>
                <p className="text-stone-600 mt-0.5 leading-relaxed">{result.recommendation}</p>
              </div>
            </div>

            <div data-result-section className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-50/80 to-teal-50/80 border border-teal-200/80 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-bold text-teal-950">
                  <IconCheckCircle className="w-4 h-4 text-teal-700" />
                  <span>Checklist Tindakan Segera</span>
                </span>
                <span className="font-mono font-semibold text-teal-800">
                  {checkedActions.length}/{ACTION_CHECKLIST.length}
                </span>
              </div>
              <div className="space-y-1.5">
                {ACTION_CHECKLIST.map((act) => {
                  const done = checkedActions.includes(act.id);
                  return (
                    <label
                      key={act.id}
                      className="flex items-start gap-2 cursor-pointer text-stone-700 hover:text-stone-900"
                    >
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={() => toggleActionCheck(act.id)}
                        className="mt-0.5 rounded border-stone-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span className={done ? "line-through text-stone-400" : ""}>{act.text}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}









