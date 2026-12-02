import React, { useEffect, useState } from "react";
import loginBg from "../assets/login-bg.jpg";
import { apiRequest, setToken } from "../services/api";
import { A2GLogo, IconEye, IconKey, IconLock, IconMail, IconShield, IconUser } from "./Icons";

export default function AuthView({ onAuthenticated }) {
  useEffect(() => {
    document.documentElement.classList.add("auth-locked");
    return () => {
      document.documentElement.classList.remove("auth-locked");
    };
  }, []);
  const [mode, setMode] = useState("login"); // login | register | verify | forgot
  const [fullName, setFullName] = useState("");
  const [farmName, setFarmName] = useState("Peternakan Bebek & Keluarga");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [devOtpHint, setDevOtpHint] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
    setInfoMessage("");
    setDevOtpHint("");
    setShowPassword(false);
  }

  function applyDemoOtp(data) {
    const code = data?.demo_otp || data?.dev_otp || "";
    if (code) {
      setDevOtpHint(String(code));
      setOtpCode(String(code));
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    setInfoMessage("");
    setLoading(true);
    try {
      const data = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setToken(data.access_token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setError("");
    setInfoMessage("");
    setDevOtpHint("");
    setLoading(true);
    try {
      const data = await apiRequest("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          farm_name: farmName,
          email,
          password,
        }),
      });
      setInfoMessage(data.message || "Kode OTP telah dikirim ke email Anda.");
      applyDemoOtp(data);
      setMode("verify");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await apiRequest("/api/auth/verify-otp", {
        method: "POST",
        body: JSON.stringify({ email, otp_code: otpCode }),
      });
      setToken(data.access_token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp(purpose = "verify_email") {
    if (!email.trim()) {
      setError("Masukkan alamat email terlebih dahulu untuk mengirim ulang OTP.");
      return;
    }
    setError("");
    setInfoMessage("");
    setDevOtpHint("");
    setLoading(true);
    try {
      const data = await apiRequest("/api/auth/resend-otp", {
        method: "POST",
        body: JSON.stringify({ email, purpose }),
      });
      setInfoMessage(data.message || "Kode OTP baru telah dikirim.");
      applyDemoOtp(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotReset(e) {
    e.preventDefault();
    setError("");
    setInfoMessage("");
    setLoading(true);
    try {
      const data = await apiRequest("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({
          email,
          otp_code: otpCode,
          new_password: newPassword,
        }),
      });
      setInfoMessage(data.message || "Password berhasil direset. Silakan masuk.");
      setOtpCode("");
      setNewPassword("");
      setDevOtpHint("");
      setMode("login");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const isAuthTabMode = mode === "login" || mode === "register";

  return (
    <div className="fixed inset-0 h-dvh w-screen overflow-hidden overscroll-none flex items-center justify-center p-3 sm:p-4 select-none">
      <img
        src={loginBg}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center z-0"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-stone-950/35 via-emerald-950/20 to-amber-950/25 z-0"
      />

      <div className="w-full max-w-md glass-modal rounded-3xl p-5 sm:p-6 space-y-4 relative z-10 max-h-[95vh] overflow-y-auto">
        <div className="text-center space-y-1.5">
          <div className="flex justify-center">
            <A2GLogo size="lg" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.16em] bg-teal-50/90 text-teal-900 border border-teal-200/80">
            <span>A2G Si-Itik • Smart Poultry System</span>
          </div>
          <p className="text-xs text-stone-700 leading-relaxed max-w-sm mx-auto">
            Deteksi 4 kelas (<span className="font-mono font-semibold text-stone-900">cocci, healthy, ncd, salmo</span>),
            skrining gejala klinis, dan catatan kandang dalam satu tempat.
          </p>
        </div>

        {isAuthTabMode && (
          <div className="grid grid-cols-2 gap-1 bg-stone-200/75 p-1 rounded-2xl border border-white/80">
            <button
              type="button"
              onClick={() => switchMode("login")}
              className={`py-2 rounded-xl text-xs font-bold transition-all btn-press ${
                mode === "login"
                  ? "bg-white text-teal-950 shadow-xs ring-1 ring-teal-700/15"
                  : "text-stone-700 hover:text-stone-950"
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => switchMode("register")}
              className={`py-2 rounded-xl text-xs font-bold transition-all btn-press ${
                mode === "register"
                  ? "bg-white text-teal-950 shadow-xs ring-1 ring-teal-700/15"
                  : "text-stone-700 hover:text-stone-950"
              }`}
            >
              Daftar Akun
            </button>
          </div>
        )}

        {infoMessage && (
          <div className="p-3 rounded-2xl bg-emerald-50/95 border border-emerald-200/90 text-emerald-900 text-xs space-y-1.5">
            <p className="font-semibold">{infoMessage}</p>
            {devOtpHint && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-emerald-200/80">
                <span className="text-emerald-900">Kode OTP Simulasi:</span>
                <span className="font-mono text-sm font-bold tracking-widest px-2.5 py-0.5 rounded-lg bg-white text-emerald-950 border border-emerald-300">
                  {devOtpHint}
                </span>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-2xl bg-rose-50/95 border border-rose-200 text-rose-800 text-xs font-medium">
            {error}
          </div>
        )}

        {mode === "login" && (
          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">Email</label>
              <div className="relative">
                <IconMail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">Password</label>
              <div className="relative">
                <IconLock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                  className="text-stone-400 hover:text-stone-700 absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg"
                >
                  <IconEye className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-0.5">
              <button
                type="button"
                onClick={() => switchMode("forgot")}
                className="text-teal-900 hover:text-teal-950 font-semibold hover:underline"
              >
                Lupa password?
              </button>
              <button
                type="button"
                onClick={() => switchMode("verify")}
                className="text-stone-700 hover:text-stone-950 font-medium hover:underline"
              >
                Verifikasi OTP
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 hover:from-teal-800 hover:to-emerald-900 text-white text-sm font-bold shadow-sm shadow-teal-900/20 disabled:opacity-60 transition btn-press"
            >
              {loading ? "Memproses..." : "Masuk ke Aplikasi"}
            </button>
          </form>
        )}

        {mode === "register" && (
          <form onSubmit={handleRegister} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">Nama Lengkap</label>
              <div className="relative">
                <IconUser className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama peternak / penanggung jawab"
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">Nama Peternakan</label>
              <div className="relative">
                <IconShield className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={farmName}
                  onChange={(e) => setFarmName(e.target.value)}
                  placeholder="Contoh: Peternakan Bebek Berkah"
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">Email</label>
              <div className="relative">
                <IconMail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">Password</label>
              <div className="relative">
                <IconLock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full pl-10 pr-10 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                  className="text-stone-400 hover:text-stone-700 absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg"
                >
                  <IconEye className="w-4 h-4" />
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 hover:from-teal-800 hover:to-emerald-900 text-white text-sm font-bold shadow-sm shadow-teal-900/20 disabled:opacity-60 transition btn-press"
            >
              {loading ? "Mengirim OTP..." : "Daftar & Kirim Kode OTP"}
            </button>
          </form>
        )}

        {mode === "verify" && (
          <form onSubmit={handleVerifyOtp} className="space-y-3.5">
            <div className="p-3 rounded-2xl glass-subcard text-xs text-stone-700">
              Masukkan kode OTP 6 digit yang dikirimkan ke email akun Anda untuk mengaktifkan akses.
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full px-3.5 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">Kode OTP (6 digit)</label>
              <div className="relative">
                <IconKey className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm font-mono tracking-widest"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 hover:from-teal-800 hover:to-emerald-900 text-white text-sm font-bold disabled:opacity-60 transition btn-press"
            >
              {loading ? "Memverifikasi..." : "Verifikasi & Masuk"}
            </button>

            <div className="flex items-center justify-between text-xs pt-0.5">
              <button
                type="button"
                onClick={() => handleResendOtp("verify_email")}
                disabled={loading}
                className="text-teal-900 font-semibold hover:underline"
              >
                Kirim Ulang OTP
              </button>
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="text-stone-700 hover:text-stone-950 font-medium"
              >
                Kembali ke Masuk
              </button>
            </div>
          </form>
        )}

        {mode === "forgot" && (
          <form onSubmit={handleForgotReset} className="space-y-3">
            <div className="p-3 rounded-2xl glass-subcard text-xs text-stone-700 flex items-center justify-between gap-2">
              <span>Reset password menggunakan kode OTP email.</span>
              <button
                type="button"
                onClick={() => handleResendOtp("reset_password")}
                disabled={loading}
                className="text-teal-900 font-bold hover:underline shrink-0"
              >
                Kirim OTP
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full px-3.5 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">Kode OTP</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3.5 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm font-mono tracking-widest"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">Password Baru</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min. 6 karakter"
                  className="w-full px-3.5 py-2 rounded-xl bg-white/90 border border-stone-300/90 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 hover:from-teal-800 hover:to-emerald-900 text-white text-sm font-bold disabled:opacity-60 transition btn-press"
            >
              {loading ? "Menyimpan..." : "Reset Password"}
            </button>

            <div className="text-center text-xs pt-0.5">
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="text-stone-700 hover:text-stone-950 font-medium"
              >
                Kembali ke Masuk
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}