import { useState } from 'react';
import { getColorHex } from '../../lib/utils.js';

function HardwareVector({ type = 'phone', tint = '#1e293b', brand = '' }) {
  const accent = tint === '#e2e8f0' || tint === '#ebe6db' ? '#cbd5e1' : tint;

  switch (type) {
    case 'charger':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="chgGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={accent} stopOpacity="0.95" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <ellipse cx="100" cy="128" rx="46" ry="7" fill="#0f172a" fillOpacity="0.08" />
          <rect x="66" y="42" width="68" height="76" rx="14" fill="url(#chgGrad)" />
          <rect x="74" y="50" width="52" height="60" rx="10" fill="#ffffff" fillOpacity="0.06" />
          <rect x="86" y="24" width="6" height="18" rx="2" fill="#94a3b8" />
          <rect x="108" y="24" width="6" height="18" rx="2" fill="#94a3b8" />
          <rect x="83" y="96" width="14" height="5" rx="2" fill="#38bdf8" fillOpacity="0.7" />
          <rect x="103" y="96" width="14" height="5" rx="2" fill="#e2e8f0" fillOpacity="0.6" />
          <text x="100" y="76" textAnchor="middle" fill="#ffffff" fillOpacity="0.85" fontSize="11" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
            {brand ? brand.toUpperCase() : 'GaN'}
          </text>
          <text x="100" y="88" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontFamily="IBM Plex Mono, monospace">
            USB-C PD
          </text>
        </svg>
      );
    case 'powerbank':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="130" rx="42" ry="7" fill="#0f172a" fillOpacity="0.08" />
          <rect x="62" y="22" width="76" height="104" rx="12" fill={accent} />
          <rect x="70" y="32" width="60" height="36" rx="6" fill="#0f172a" />
          <text x="100" y="54" textAnchor="middle" fill="#38bdf8" fontSize="14" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
            100%
          </text>
          <rect x="82" y="82" width="36" height="3" rx="1.5" fill="#ffffff" fillOpacity="0.25" />
          <text x="100" y="106" textAnchor="middle" fill="#ffffff" fillOpacity="0.75" fontSize="9" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
            {brand || 'POWER'} · 20K
          </text>
        </svg>
      );
    case 'cable':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="128" rx="52" ry="6" fill="#0f172a" fillOpacity="0.08" />
          <circle cx="100" cy="74" r="38" fill="none" stroke={accent} strokeWidth="9" />
          <circle cx="100" cy="74" r="29" fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="4 4" />
          <rect x="52" y="102" width="22" height="12" rx="3" fill="#475569" />
          <rect x="126" y="102" width="22" height="12" rx="3" fill="#475569" />
          <rect x="44" y="105" width="9" height="6" rx="1" fill="#cbd5e1" />
          <rect x="147" y="105" width="9" height="6" rx="1" fill="#cbd5e1" />
        </svg>
      );
    case 'case':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="132" rx="34" ry="6" fill="#0f172a" fillOpacity="0.08" />
          <rect x="68" y="18" width="64" height="110" rx="14" fill={accent} />
          <rect x="76" y="25" width="24" height="24" rx="7" fill="#0f172a" fillOpacity="0.35" />
          <circle cx="100" cy="76" r="17" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="4" />
          <rect x="98" y="96" width="4" height="13" rx="2" fill="#ffffff" fillOpacity="0.55" />
        </svg>
      );
    case 'tv':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="tvScr" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="55%" stopColor="#1d4ed8" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <ellipse cx="100" cy="128" rx="68" ry="6" fill="#0f172a" fillOpacity="0.08" />
          <rect x="24" y="28" width="152" height="84" rx="4" fill="#0f172a" />
          <rect x="28" y="32" width="144" height="76" rx="2" fill="url(#tvScr)" />
          <path d="M56 108 L100 54 L144 108 Z" fill="#38bdf8" fillOpacity="0.16" />
          <rect x="95" y="112" width="10" height="10" fill="#475569" />
          <rect x="72" y="121" width="56" height="4" rx="2" fill="#334155" />
          <text x="100" y="75" textAnchor="middle" fill="#ffffff" fillOpacity="0.82" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
            4K OLED · 120Hz
          </text>
        </svg>
      );
    case 'tvbox':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="122" rx="54" ry="8" fill="#0f172a" fillOpacity="0.08" />
          <rect x="48" y="66" width="84" height="44" rx="10" fill="#0f172a" />
          <circle cx="120" cy="88" r="2" fill="#e2e8f0" />
          <rect x="142" y="38" width="22" height="72" rx="6" fill="#cbd5e1" />
          <circle cx="153" cy="54" r="6" fill="#1e293b" />
          <rect x="148" y="68" width="4" height="4" rx="2" fill="#64748b" />
          <rect x="154" y="68" width="4" height="4" rx="2" fill="#64748b" />
        </svg>
      );
    case 'monitor':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="monScr" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="60%" stopColor="#0b63ce" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <ellipse cx="100" cy="130" rx="50" ry="6" fill="#0f172a" fillOpacity="0.08" />
          <rect x="30" y="24" width="140" height="78" rx="6" fill="#1e293b" />
          <rect x="34" y="28" width="132" height="70" rx="3" fill="url(#monScr)" />
          <rect x="92" y="102" width="16" height="22" fill="#94a3b8" />
          <rect x="68" y="122" width="64" height="5" rx="2.5" fill="#64748b" />
          <rect x="44" y="38" width="44" height="30" rx="3" fill="#ffffff" fillOpacity="0.14" />
          <rect x="94" y="38" width="60" height="14" rx="3" fill="#ffffff" fillOpacity="0.1" />
          <rect x="94" y="56" width="60" height="30" rx="3" fill="#ffffff" fillOpacity="0.08" />
        </svg>
      );
    case 'drone':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="126" rx="56" ry="7" fill="#0f172a" fillOpacity="0.08" />
          <line x1="40" y1="54" x2="160" y2="96" stroke="#64748b" strokeWidth="5" strokeLinecap="round" />
          <line x1="160" y1="54" x2="40" y2="96" stroke="#64748b" strokeWidth="5" strokeLinecap="round" />
          <ellipse cx="40" cy="52" rx="22" ry="4" fill="#1e293b" fillOpacity="0.45" />
          <ellipse cx="160" cy="52" rx="22" ry="4" fill="#1e293b" fillOpacity="0.45" />
          <ellipse cx="40" cy="96" rx="22" ry="4" fill="#1e293b" fillOpacity="0.45" />
          <ellipse cx="160" cy="96" rx="22" ry="4" fill="#1e293b" fillOpacity="0.45" />
          <rect x="76" y="58" width="48" height="30" rx="12" fill="#cbd5e1" />
          <circle cx="100" cy="86" r="10" fill="#0f172a" />
          <circle cx="100" cy="86" r="5" fill="#38bdf8" fillOpacity="0.7" />
        </svg>
      );
    case 'camera':
    case 'gimbal':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="130" rx="30" ry="6" fill="#0f172a" fillOpacity="0.08" />
          <rect x="86" y="64" width="28" height="62" rx="7" fill="#1e293b" />
          <rect x="84" y="26" width="32" height="32" rx="9" fill="#334155" />
          <circle cx="100" cy="42" r="10" fill="#0f172a" />
          <circle cx="100" cy="42" r="4.5" fill="#38bdf8" fillOpacity="0.8" />
          <rect x="92" y="76" width="16" height="22" rx="3" fill="#0f172a" />
          <circle cx="100" cy="108" r="4" fill="#64748b" />
        </svg>
      );
    case 'mic':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="126" rx="58" ry="7" fill="#0f172a" fillOpacity="0.08" />
          <rect x="46" y="56" width="108" height="62" rx="14" fill="#1e293b" />
          <rect x="58" y="42" width="24" height="34" rx="6" fill="#334155" />
          <rect x="88" y="42" width="24" height="34" rx="6" fill="#334155" />
          <rect x="118" y="42" width="24" height="34" rx="6" fill="#475569" />
          <circle cx="70" cy="96" r="2.5" fill="#22c55e" />
          <circle cx="100" cy="96" r="2.5" fill="#22c55e" />
          <circle cx="130" cy="96" r="2.5" fill="#38bdf8" />
        </svg>
      );
    case 'projector':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="128" rx="34" ry="7" fill="#0f172a" fillOpacity="0.08" />
          <rect x="70" y="26" width="60" height="96" rx="22" fill="#1e293b" />
          <circle cx="100" cy="54" r="14" fill="#0f172a" />
          <circle cx="100" cy="54" r="7" fill="#0b63ce" />
          <rect x="80" y="84" width="40" height="2" fill="#475569" />
          <rect x="80" y="92" width="40" height="2" fill="#475569" />
          <rect x="80" y="100" width="40" height="2" fill="#475569" />
        </svg>
      );
    case 'speaker':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="124" rx="62" ry="8" fill="#0f172a" fillOpacity="0.08" />
          <rect x="38" y="52" width="124" height="62" rx="18" fill={accent} />
          <circle cx="74" cy="83" r="17" fill="#0f172a" fillOpacity="0.32" />
          <circle cx="126" cy="83" r="17" fill="#0f172a" fillOpacity="0.32" />
          <circle cx="74" cy="83" r="7" fill="#cbd5e1" fillOpacity="0.3" />
          <circle cx="126" cy="83" r="7" fill="#cbd5e1" fillOpacity="0.3" />
          <text x="100" y="42" textAnchor="middle" fill="#64748b" fontSize="9" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
            {brand ? brand.toUpperCase() : 'AUDIO'}
          </text>
        </svg>
      );
    case 'soundbar':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="116" rx="76" ry="7" fill="#0f172a" fillOpacity="0.08" />
          <rect x="18" y="68" width="164" height="22" rx="6" fill="#1e293b" />
          <rect x="28" y="75" width="144" height="8" rx="4" fill="#334155" />
          <rect x="148" y="96" width="26" height="20" rx="4" fill="#0f172a" />
        </svg>
      );
    case 'purifier':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="132" rx="34" ry="6" fill="#0f172a" fillOpacity="0.08" />
          <rect x="70" y="20" width="60" height="106" rx="10" fill="#e2e8f0" />
          <circle cx="100" cy="48" r="13" fill="#0f172a" />
          <circle cx="100" cy="48" r="8" fill="#15803d" fillOpacity="0.7" />
          <rect x="79" y="74" width="42" height="4" rx="2" fill="#94a3b8" />
          <rect x="79" y="84" width="42" height="4" rx="2" fill="#94a3b8" />
          <rect x="79" y="94" width="42" height="4" rx="2" fill="#94a3b8" />
          <rect x="79" y="104" width="42" height="4" rx="2" fill="#94a3b8" />
        </svg>
      );
    case 'vacuum':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="120" rx="56" ry="12" fill="#0f172a" fillOpacity="0.1" />
          <ellipse cx="100" cy="86" rx="54" ry="30" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="2" />
          <ellipse cx="100" cy="82" rx="50" ry="26" fill="#e2e8f0" />
          <circle cx="100" cy="76" r="12" fill="#1e293b" />
          <circle cx="100" cy="76" r="4" fill="#38bdf8" />
        </svg>
      );
    case 'lighting':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="128" rx="44" ry="6" fill="#0f172a" fillOpacity="0.08" />
          <circle cx="72" cy="64" r="24" fill="#fef3c7" stroke="#f59e0b" strokeWidth="2" />
          <rect x="64" y="86" width="16" height="18" rx="3" fill="#64748b" />
          <circle cx="128" cy="64" r="24" fill="#dbeafe" stroke="#0b63ce" strokeWidth="2" />
          <rect x="120" y="86" width="16" height="18" rx="3" fill="#64748b" />
        </svg>
      );
    case 'earbuds':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="124" rx="44" ry="7" fill="#0f172a" fillOpacity="0.08" />
          <rect x="62" y="42" width="76" height="72" rx="26" fill={accent === '#1e293b' ? '#1e293b' : '#f1f5f9'} stroke="#cbd5e1" strokeWidth="2" />
          <line x1="62" y1="68" x2="138" y2="68" stroke="#cbd5e1" strokeWidth="2" />
          <circle cx="100" cy="84" r="3" fill="#22c55e" />
        </svg>
      );
    case 'headphone':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="128" rx="48" ry="7" fill="#0f172a" fillOpacity="0.08" />
          <path d="M56 78 C56 30, 144 30, 144 78" fill="none" stroke={accent} strokeWidth="10" strokeLinecap="round" />
          <rect x="44" y="70" width="24" height="44" rx="12" fill={accent} />
          <rect x="132" y="70" width="24" height="44" rx="12" fill={accent} />
        </svg>
      );
    case 'watch':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="132" rx="26" ry="5" fill="#0f172a" fillOpacity="0.08" />
          <rect x="84" y="16" width="32" height="114" rx="8" fill={accent} />
          <rect x="72" y="42" width="56" height="62" rx="15" fill="#334155" />
          <rect x="78" y="48" width="44" height="50" rx="11" fill="#0f172a" />
          <text x="100" y="77" textAnchor="middle" fill="#e2e8f0" fontSize="13" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
            9:41
          </text>
        </svg>
      );
    case 'tablet':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="128" rx="64" ry="6" fill="#0f172a" fillOpacity="0.08" />
          <rect x="36" y="24" width="128" height="94" rx="10" fill={accent} />
          <rect x="43" y="31" width="114" height="80" rx="6" fill="#0f172a" />
        </svg>
      );
    case 'laptop':
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="124" rx="74" ry="6" fill="#0f172a" fillOpacity="0.08" />
          <rect x="42" y="26" width="116" height="76" rx="6" fill={accent} />
          <rect x="47" y="31" width="106" height="66" rx="3" fill="#0f172a" />
          <rect x="26" y="102" width="148" height="10" rx="4" fill="#cbd5e1" />
        </svg>
      );
    case 'phone':
    default:
      return (
        <svg viewBox="0 0 200 150" className="w-full h-full" aria-hidden="true">
          <ellipse cx="100" cy="134" rx="30" ry="5" fill="#0f172a" fillOpacity="0.08" />
          <rect x="70" y="16" width="60" height="114" rx="12" fill={accent} />
          <rect x="77" y="23" width="22" height="24" rx="6" fill="#0f172a" fillOpacity="0.35" />
          <circle cx="83" cy="29" r="3.5" fill="#0f172a" />
          <circle cx="83" cy="40" r="3.5" fill="#0f172a" />
          <circle cx="93" cy="34.5" r="3.5" fill="#0f172a" />
        </svg>
      );
  }
}

export default function ProductVisual({
  product,
  forceVector = false,
  selectedColor = '',
  className = 'w-full h-full',
  eager = false,
}) {
  const [failed, setFailed] = useState(false);
  const tint = getColorHex(selectedColor || product?.colors?.[0] || '');
  const usePhoto = !forceVector && Boolean(product?.image) && !failed;

  if (usePhoto) {
    return (
      <img
        src={product.image}
        alt={product.name}
        loading={eager ? 'eager' : 'lazy'}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} object-contain mix-blend-multiply brightness-[1.02] contrast-[1.02]`}
      />
    );
  }

  return (
    <div className={`${className} flex items-center justify-center p-2`}>
      <HardwareVector type={product?.visualType || product?.category} tint={tint} brand={product?.brand} />
    </div>
  );
}
