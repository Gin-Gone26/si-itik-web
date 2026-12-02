import React, { useEffect, useRef, useState } from "react";
import AuthView from "./components/AuthView";
import DashboardView from "./components/DashboardView";
import HistoryView from "./components/HistoryView";
import {
  A2GLogo,
  IconBarn,
  IconDashboard,
  IconHistory,
  IconLogout,
  IconScan,
  IconUser,
} from "./components/Icons";
import ScanView from "./components/ScanView";
import { apiRequest, getToken, setToken } from "./services/api";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", Icon: IconDashboard },
  { id: "scan", label: "Pemeriksaan", Icon: IconScan },
  { id: "history", label: "Riwayat & Rekap", Icon: IconHistory },
];

export function getAvatarStorageKey(u) {
  const ident = u?.id ?? u?.email ?? "default";
  return `a2g_si_itik_avatar_${ident}`;
}

export function readStoredAvatar(u) {
  try {
    const primary = localStorage.getItem(getAvatarStorageKey(u));
    if (primary) return primary;
    if (u?.id !== undefined && u?.id !== null) {
      const byId = localStorage.getItem(`a2g_si_itik_avatar_${u.id}`);
      if (byId) return byId;
    }
    if (u?.email) {
      const byEmail = localStorage.getItem(`a2g_si_itik_avatar_${u.email}`);
      if (byEmail) return byEmail;
    }
    return localStorage.getItem("a2g_si_itik_avatar_default") || "";
  } catch {
    return "";
  }
}

export function writeStoredAvatar(u, dataUrl) {
  try {
    const key = getAvatarStorageKey(u);
    if (dataUrl) {
      localStorage.setItem(key, dataUrl);
      if (u?.id !== undefined && u?.id !== null) {
        localStorage.setItem(`a2g_si_itik_avatar_${u.id}`, dataUrl);
      }
      if (u?.email) {
        localStorage.setItem(`a2g_si_itik_avatar_${u.email}`, dataUrl);
      }
    } else {
      localStorage.removeItem(key);
      if (u?.id !== undefined && u?.id !== null) {
        localStorage.removeItem(`a2g_si_itik_avatar_${u.id}`);
      }
      if (u?.email) {
        localStorage.removeItem(`a2g_si_itik_avatar_${u.email}`);
      }
    }
  } catch {}
}

export default function App() {
  const [user, setUser] = useState(null);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [page, setPage] = useState("dashboard");
  const [booting, setBooting] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);
  const waitingWorkerRef = useRef(null);
  const [burgerOpen, setBurgerOpen] = useState(false);
  const [settingsModal, setSettingsModal] = useState(null);

  const menuRef = useRef(null);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    setIsStandalone(standalone);

    function handleBeforeInstall(e) {
      e.preventDefault();
      setInstallPrompt(e);
    }
    function handleAppInstalled() {
      setInstallPrompt(null);
      setIsStandalone(true);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    let refreshing = false;
    function handleControllerChange() {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    }

    if ("serviceWorker" in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        if (reg.waiting) {
          waitingWorkerRef.current = reg.waiting;
          setSwUpdateAvailable(true);
        }
        reg.addEventListener("updatefound", () => {
          const installingWorker = reg.installing;
          if (!installingWorker) return;
          installingWorker.addEventListener("statechange", () => {
            if (
              installingWorker.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              waitingWorkerRef.current = installingWorker;
              setSwUpdateAvailable(true);
            }
          });
        });
      }).catch(() => {});
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
      }
    };
  }, []);

  function handleApplySwUpdate() {
    const worker = waitingWorkerRef.current;
    if (worker) {
      worker.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  }

  async function handleInstallApp() {
    if (!installPrompt) return;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice?.outcome === "accepted") {
      setInstallPrompt(null);
    }
  }
  const burgerRef = useRef(null);

  useEffect(() => {
    async function restoreSession() {
      const token = getToken();
      if (!token) {
        setBooting(false);
        return;
      }
      try {
        const data = await apiRequest("/api/auth/me");
        setUser(data.user);
        setAvatarUrl(readStoredAvatar(data.user));
      } catch {
        setToken("");
        setUser(null);
        setAvatarUrl("");
      } finally {
        setBooting(false);
      }
    }
    restoreSession();
  }, []);

  useEffect(() => {
    if (user) {
      setAvatarUrl((prev) => prev || readStoredAvatar(user));
    } else {
      setAvatarUrl("");
    }
  }, [user?.id, user?.email]);

  useEffect(() => {
    if (!menuOpen && !burgerOpen) return;
    function handleClickOutside(e) {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
      if (burgerOpen && burgerRef.current && !burgerRef.current.contains(e.target)) {
        setBurgerOpen(false);
      }
    }
    function handleEsc(e) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setBurgerOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen, burgerOpen]);

  function handleAuthenticated(nextUser) {
    setUser(nextUser);
    setAvatarUrl(readStoredAvatar(nextUser));
  }

  function handleAvatarChange(nextDataUrl) {
    setAvatarUrl(nextDataUrl || "");
    if (user) {
      writeStoredAvatar(user, nextDataUrl || "");
    }
  }

  function handleLogout() {
    setMenuOpen(false);
    setBurgerOpen(false);
    setSettingsModal(null);
    setToken("");
    setUser(null);
    setAvatarUrl("");
    setPage("dashboard");
  }

  function openMenuAction(section) {
    setMenuOpen(false);
    setBurgerOpen(false);
    setPage("dashboard");
    setSettingsModal({ section, nonce: Date.now() });
  }

  function navigateTo(nextPage) {
    setBurgerOpen(false);
    setMenuOpen(false);
    setPage(nextPage);
  }

  function getInitials(name) {
    const parts = String(name || "U").trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  }

  function renderAvatar(sizeClass = "w-8 h-8", textClass = "text-xs") {
    if (avatarUrl) {
      return (
        <img
          src={avatarUrl}
          alt={user?.full_name || "Foto profil"}
          className={`${sizeClass} rounded-xl object-cover border border-stone-200 shadow-2xs shrink-0 bg-stone-100`}
        />
      );
    }
    return (
      <span
        className={`${sizeClass} rounded-xl bg-gradient-to-br from-teal-700 via-emerald-700 to-amber-700 text-white ${textClass} font-extrabold flex items-center justify-center shadow-2xs shrink-0`}
      >
        {getInitials(user?.full_name)}
      </span>
    );
  }

  if (booting) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-sm text-stone-600">
        <A2GLogo size="lg" />
        <p className="font-medium animate-pulse">Menyiapkan ruang kerja A2G Si-Itik...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="animate-fade-up">
        <AuthView onAuthenticated={handleAuthenticated} />
      </div>
    );
  }

  const currentYear = new Date().getFullYear();

  return (
    <div className="min-h-screen text-stone-900 flex flex-col">
      <header className="no-print bg-gradient-to-r from-[#faf8f2]/95 via-white/90 to-[#edf7f4]/95 backdrop-blur-md border-b border-stone-200/90 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-5 min-w-0">
            <button
              type="button"
              onClick={() => navigateTo("dashboard")}
              className="text-left group btn-press min-w-0"
            >
              <A2GLogo size="sm" showSubtext />
            </button>

            <nav className="hidden lg:flex items-center gap-1 bg-stone-200/60 p-1 rounded-xl border border-stone-300/50">
              {NAV_ITEMS.map((item) => {
                const active = page === item.id;
                const NavIcon = item.Icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-all duration-200 btn-press ${
                      active
                        ? "bg-gradient-to-b from-white to-emerald-50/60 text-teal-900 shadow-xs ring-1 ring-teal-700/15"
                        : "text-stone-600 hover:text-stone-900 hover:bg-white/50"
                    }`}
                  >
                    <NavIcon className={`w-4 h-4 ${active ? "text-teal-700" : "text-stone-500"}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="relative lg:hidden shrink-0" ref={burgerRef}>
            <button
              type="button"
              onClick={() => setBurgerOpen((prev) => !prev)}
              aria-expanded={burgerOpen}
              aria-label="Buka menu navigasi"
              className="w-10 h-10 rounded-xl bg-gradient-to-b from-white to-stone-50 hover:to-teal-50/60 border border-stone-200/90 text-stone-800 flex items-center justify-center shadow-2xs transition btn-press"
            >
              {burgerOpen ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>

            {burgerOpen && (
              <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] surface-warm border border-stone-200/90 rounded-2xl shadow-xl py-2 z-40 animate-pop-in">
                <div className="px-3.5 py-2.5 border-b border-stone-200/70 flex items-center gap-2.5">
                  {renderAvatar("w-9 h-9", "text-xs")}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-stone-900 truncate">{user.full_name}</p>
                    <p className="text-[11px] text-stone-500 truncate">{user.email}</p>
                  </div>
                </div>

                <div className="py-1.5 px-2 space-y-0.5 border-b border-stone-200/70">
                  {NAV_ITEMS.map((item) => {
                    const active = page === item.id;
                    const NavIcon = item.Icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        className={`w-full px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center gap-2.5 transition ${
                          active
                            ? "bg-teal-50 text-teal-900 ring-1 ring-teal-700/15"
                            : "text-stone-700 hover:bg-white/70 hover:text-stone-950"
                        }`}
                      >
                        <NavIcon className={`w-4 h-4 ${active ? "text-teal-700" : "text-stone-500"}`} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => openMenuAction("profile_account")}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-teal-50/80 hover:text-teal-900 flex items-center gap-2.5 transition"
                  >
                    <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center">
                      <IconUser className="w-3.5 h-3.5" />
                    </span>
                    <span>Profil &amp; Foto Akun</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openMenuAction("farm_settings")}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-teal-50/80 hover:text-teal-900 flex items-center gap-2.5 transition"
                  >
                    <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center">
                      <IconBarn className="w-3.5 h-3.5" />
                    </span>
                    <span>Data Peternakan</span>
                  </button>
                </div>

                <div className="border-t border-stone-200/70 pt-1">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50/80 flex items-center gap-2.5 transition"
                  >
                    <span className="w-6 h-6 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center">
                      <IconLogout className="w-3.5 h-3.5" />
                    </span>
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="relative hidden lg:block shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label="Menu profil dan pengaturan"
              className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-2xl bg-gradient-to-r from-stone-50 to-teal-50/60 hover:to-teal-100/60 border border-stone-200/90 transition btn-press"
            >
              {renderAvatar("w-8 h-8", "text-xs")}
              <div className="text-left leading-tight">
                <p className="text-xs font-bold text-stone-800 max-w-[140px] truncate">{user.full_name}</p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-800">{user.role}</p>
              </div>
              <svg
                className={`w-4 h-4 text-stone-500 transition-transform duration-200 ${menuOpen ? "rotate-180" : ""}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-60 surface-warm border border-stone-200/90 rounded-2xl shadow-xl py-1.5 z-40 animate-pop-in">
                <div className="px-3.5 py-2.5 border-b border-stone-200/70 flex items-center gap-2.5">
                  {renderAvatar("w-9 h-9", "text-xs")}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-stone-900 truncate">{user.full_name}</p>
                    <p className="text-[11px] text-stone-500 truncate">{user.email}</p>
                  </div>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => openMenuAction("profile_account")}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-teal-50/80 hover:text-teal-900 flex items-center gap-2.5 transition"
                  >
                    <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center">
                      <IconUser className="w-3.5 h-3.5" />
                    </span>
                    <span>Profil &amp; Foto Akun</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openMenuAction("farm_settings")}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-teal-50/80 hover:text-teal-900 flex items-center gap-2.5 transition"
                  >
                    <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center">
                      <IconBarn className="w-3.5 h-3.5" />
                    </span>
                    <span>Data Peternakan</span>
                  </button>
                </div>

                <div className="border-t border-stone-200/70 pt-1">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50/80 flex items-center gap-2.5 transition"
                  >
                    <span className="w-6 h-6 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center">
                      <IconLogout className="w-3.5 h-3.5" />
                    </span>
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="print-main flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-4 py-5 sm:py-6">
        {swUpdateAvailable && (
          <div className="no-print mb-4 p-3 rounded-xl bg-teal-900 text-white flex items-center justify-between gap-3 text-xs shadow-sm animate-pop-in">
            <span className="font-medium">Versi baru aplikasi A2G Si-Itik tersedia.</span>
            <button
              type="button"
              onClick={handleApplySwUpdate}
              className="px-3 py-1 rounded-lg bg-white text-teal-950 font-bold hover:bg-teal-50 shrink-0 btn-press"
            >
              Muat Ulang
            </button>
          </div>
        )}
        <div key={page} className="animate-fade-up">
          {page === "dashboard" && (
            <DashboardView
              user={user}
              avatarUrl={avatarUrl}
              onAvatarChange={handleAvatarChange}
              onUserUpdated={(u) => setUser(u)}
              onNavigate={(p) => setPage(p)}
              externalModal={settingsModal}
              onClearExternalModal={() => setSettingsModal(null)}
            />
          )}
          {page === "scan" && (
            <ScanView
              user={user}
              onScanCreated={() => {}}
              onOpenFarmDataModal={() => openMenuAction("farm_settings")}
            />
          )}
          {page === "history" && <HistoryView user={user} />}
        </div>
      </main>

      <footer className="no-print border-t border-stone-200/80 bg-gradient-to-r from-[#faf8f2]/80 via-white/70 to-[#eef6f3]/80 py-3 px-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-1.5 text-center sm:text-left text-[11px] text-stone-500">
          <span>A2G Si-Itik — Pemantauan Kesehatan &amp; Manajemen Bebek dan Keluarganya</span>
          <div className="flex items-center gap-3">
            {!isStandalone && installPrompt && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold transition btn-press"
              >
                Install Aplikasi
              </button>
            )}
            <span>© {currentYear} A2G</span>
          </div>
        </div>
      </footer>
    </div>
  );
}


