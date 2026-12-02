import React from "react";

export function IllustrationGoodPhoto() {
  return (
    <svg
      viewBox="0 0 200 120"
      className="w-full h-auto max-w-sm mx-auto animate-fade-in"
      aria-label="Ilustrasi cara mengambil foto sampel feses yang baik"
    >
      <defs>
        <linearGradient id="gradTeal" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0f766e" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
      </defs>
      {/* Background Card */}
      <rect x="10" y="10" width="180" height="100" rx="12" fill="#faf8f2" stroke="#e0e7e2" strokeWidth="1" />
      
      {/* Cahaya/Matahari */}
      <circle cx="165" cy="35" r="15" fill="#fef3c7" stroke="#fcd34d" strokeWidth="1" />
      <line x1="165" y1="15" x2="165" y2="20" stroke="#fcd34d" strokeWidth="2" strokeLinecap="round" />
      <line x1="165" y1="50" x2="165" y2="55" stroke="#fcd34d" strokeWidth="2" strokeLinecap="round" />
      <line x1="185" y1="35" x2="180" y2="35" stroke="#fcd34d" strokeWidth="2" strokeLinecap="round" />
      <line x1="150" y1="35" x2="145" y2="35" stroke="#fcd34d" strokeWidth="2" strokeLinecap="round" />

      {/* Sampel Feses */}
      <ellipse cx="50" cy="80" rx="30" ry="15" fill="#a16207" opacity="0.6" />
      <ellipse cx="50" cy="75" rx="25" ry="12" fill="#b45309" />
      <ellipse cx="50" cy="70" rx="15" ry="8" fill="#ca8a04" />

      {/* Kamera */}
      <rect x="110" y="60" width="60" height="40" rx="6" fill="#44403c" />
      <circle cx="140" cy="80" r="14" fill="#78716c" />
      <circle cx="140" cy="80" r="8" fill="#292524" />
      <circle cx="160" cy="68" r="3" fill="#f8fafc" />

      {/* Panah Arah Kamera */}
      <path d="M 115 70 L 85 70" stroke="#047857" strokeWidth="2.5" fill="none" markerEnd="url(#arrowhead)" />
      <defs>
        <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
          <polygon points="0 0, 10 3.5, 0 7" fill="#047857" />
        </marker>
      </defs>
      <text x="20" y="30" fontSize="10" fontWeight="bold" fill="#0f766e">1. Pastikan Cahaya Cukup &amp; Fokus</text>
    </svg>
  );
}

export function IllustrationClinicalSigns() {
  return (
    <svg
      viewBox="0 0 200 120"
      className="w-full h-auto max-w-sm mx-auto animate-fade-in"
      aria-label="Ilustrasi pengamatan gejala klinis pada itik"
      style={{ animationDelay: "0.3s" }}
    >
      <defs>
        <linearGradient id="gradTeal2" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#0d9488" />
        </linearGradient>
      </defs>
      {/* Background Card */}
      <rect x="10" y="10" width="180" height="100" rx="12" fill="#faf8f2" stroke="#e0e7e2" strokeWidth="1" />

      {/* Bebek/Itik */}
      <path d="M 60 90 L 60 50 C 60 30, 80 30, 90 40 C 100 30, 120 30, 120 50 L 120 90 Z" fill="#f59e0b" />
      <circle cx="115" cy="45" r="5" fill="#fef3c7" />
      <circle cx="116" cy="44" r="2" fill="#1c1917" />
      <polygon points="125 40, 135 45, 125 50" fill="#b45309" />
      <path d="M 65 90 L 70 105 M 115 90 L 110 105" stroke="#b45309" strokeWidth="3" strokeLinecap="round" />

      {/* Kaca Pembesar */}
      <circle cx="90" cy="60" r="25" fill="none" stroke="url(#gradTeal2)" strokeWidth="4" />
      <line x1="108" y1="78" x2="130" y2="100" stroke="#0d9488" strokeWidth="4" strokeLinecap="round" />
      <rect x="120" y="90" width="20" height="8" rx="2" transform="rotate(45 130 94)" fill="#57534e" />

      {/* Tanda Tanya/Seru */}
      <text x="30" y="30" fontSize="10" fontWeight="bold" fill="#0f766e">2. Amati Perilaku &amp; Gejala Fisik</text>
      <text x="155" y="65" fontSize="24" fontWeight="bold" fill="#b91c1c">?</text>
      <text x="168" y="65" fontSize="24" fontWeight="bold" fill="#b91c1c">!</text>
    </svg>
  );
}

export function ScanOptionsPrompt() {
    return (
        <div className="flex flex-col md:flex-row items-center gap-4 p-4 rounded-2xl surface-warm border border-teal-800/15 shadow-inner">
            <div className="flex-1 space-y-3 text-sm text-stone-700 leading-relaxed">
                <p className="font-extrabold text-stone-900 tracking-tight text-base">Mulai Pemeriksaan Baru</p>
                <p>Pilih metode di bawah ini. Pastikan pengambilan sampel atau pengamatan gejala dilakukan dengan benar untuk hasil analisis yang akurat.</p>
            </div>
            <div className="flex-none w-full md:w-1/2 grid grid-cols-2 gap-2">
                <IllustrationGoodPhoto />
                <IllustrationClinicalSigns />
            </div>
        </div>
    )
}
