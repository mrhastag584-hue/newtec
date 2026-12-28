export default function BrandLogo({ brandId, name, className = 'h-7 w-auto' }) {
  const id = (brandId || name || '').toLowerCase().trim();

  switch (id) {
    case 'apple':
      return (
        <svg viewBox="0 0 100 32" fill="none" className={className} aria-label="Apple" role="img">
          <g className="text-slate-900 dark:text-slate-100" fill="currentColor">
            <path d="M22.2 16.4c0-3.2 2.6-4.7 2.7-4.8-1.5-2.2-3.8-2.5-4.6-2.5-1.9-.2-3.8 1.2-4.8 1.2-1 0-2.6-1.1-4.2-1.1-2.1 0-4.1 1.3-5.2 3.2-2.2 3.9-.6 9.6 1.6 12.7 1.1 1.5 2.3 3.2 4 3.2 1.6-.1 2.2-1 4.1-1 1.9 0 2.5 1 4.2 1 1.7 0 2.8-1.5 3.9-3.1 1.2-1.8 1.7-3.5 1.7-3.6 0 0-3.4-1.3-3.4-5.2zM19.1 7.1c.9-1.1 1.5-2.6 1.3-4.1-1.3.1-2.8.8-3.7 1.9-.8.9-1.5 2.5-1.3 4 1.4.1 2.9-.7 3.7-1.8z" />
            <text x="33" y="22.5" fontFamily="'Plus Jakarta Sans', system-ui, sans-serif" fontSize="16.5" fontWeight="700" letterSpacing="-0.03em">
              Apple
            </text>
          </g>
        </svg>
      );

    case 'samsung':
      return (
        <svg viewBox="0 0 118 32" fill="none" className={className} aria-label="Samsung" role="img">
          <text
            x="59"
            y="22.5"
            textAnchor="middle"
            className="fill-[#1428A0] dark:fill-[#60A5FA]"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="16"
            fontWeight="900"
            letterSpacing="0.06em"
          >
            SAMSUNG
          </text>
        </svg>
      );

    case 'xiaomi':
      return (
        <svg viewBox="0 0 104 32" fill="none" className={className} aria-label="Xiaomi" role="img">
          <rect x="4" y="4" width="24" height="24" rx="7" fill="#FF6900" />
          <path d="M9.5 21v-8.8c0-.5.4-.9.9-.9h5.3c1.9 0 3.2 1.2 3.2 3.1V21h-2.4v-6.2c0-.9-.5-1.4-1.4-1.4h-3.2V21H9.5zm10.8 0v-9.7h2.4V21h-2.4zm-6.7 0v-5.6h2.2V21h-2.2z" fill="#fff" />
          <text
            x="35"
            y="22"
            className="fill-slate-900 dark:fill-slate-100"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="16.5"
            fontWeight="700"
            letterSpacing="-0.02em"
          >
            Xiaomi
          </text>
        </svg>
      );

    case 'oneplus':
      return (
        <svg viewBox="0 0 116 32" fill="none" className={className} aria-label="OnePlus" role="img">
          <path d="M7 8h13v2H9v13h13v-8h2v10H7V8z" fill="#F50514" />
          <path d="M19 6h2v4h4v2h-4v4h-2v-4h-4v-2h4V6z" fill="#F50514" />
          <path d="M13.5 14h2.2v6.5h-2v-4.6l-1.3.8v-1.7l1.1-1z" fill="#F50514" />
          <text
            x="31"
            y="22"
            className="fill-slate-900 dark:fill-slate-100"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="14.5"
            fontWeight="800"
            letterSpacing="0.03em"
          >
            ONEPLUS
          </text>
        </svg>
      );

    case 'google':
      return (
        <svg viewBox="0 0 106 32" fill="none" className={className} aria-label="Google" role="img">
          <g transform="translate(5 5)">
            <path d="M21.5 11.2c0-.7-.1-1.4-.2-2.1H11v4h5.9c-.3 1.4-1 2.5-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-7.9z" fill="#4285F4" />
            <path d="M11 22c3 0 5.5-1 7.3-2.7l-3.5-2.7c-1 .7-2.2 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.6H1.1v2.8C2.9 19.5 6.7 22 11 22z" fill="#34A853" />
            <path d="M4.7 13.1c-.2-.7-.4-1.4-.4-2.1s.1-1.5.4-2.1V6.1H1.1C.4 7.6 0 9.2 0 11s.4 3.4 1.1 4.9l3.6-2.8z" fill="#FBBC05" />
            <path d="M11 4.3c1.6 0 3.1.6 4.2 1.6l3.2-3.2C16.5 1 14 0 11 0 6.7 0 2.9 2.5 1.1 6.1l3.6 2.8C5.6 6.3 8.1 4.3 11 4.3z" fill="#EA4335" />
          </g>
          <text
            x="33"
            y="22"
            className="fill-slate-800 dark:fill-slate-100"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="16"
            fontWeight="700"
            letterSpacing="-0.02em"
          >
            Google
          </text>
        </svg>
      );

    case 'sony':
      return (
        <svg viewBox="0 0 100 32" fill="none" className={className} aria-label="Sony" role="img">
          <text
            x="50"
            y="23"
            textAnchor="middle"
            className="fill-slate-900 dark:fill-slate-100"
            fontFamily="Georgia, 'Times New Roman', serif"
            fontSize="20"
            fontWeight="700"
            letterSpacing="0.14em"
          >
            SONY
          </text>
        </svg>
      );

    case 'anker':
      return (
        <svg viewBox="0 0 106 32" fill="none" className={className} aria-label="Anker" role="img">
          <circle cx="16" cy="16" r="10.5" fill="#00A9E0" />
          <path d="M17.2 8.8l-5 8h3.7l-1.1 6.4 5-8h-3.7l1.1-6.4z" fill="#fff" />
          <text
            x="33"
            y="22"
            className="fill-[#00A9E0] dark:fill-[#38BDF8]"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="16"
            fontWeight="900"
            letterSpacing="0.06em"
          >
            ANKER
          </text>
        </svg>
      );

    case 'asus':
      return (
        <svg viewBox="0 0 100 32" fill="none" className={className} aria-label="ASUS" role="img">
          <text
            x="50"
            y="22.5"
            textAnchor="middle"
            className="fill-[#00539B] dark:fill-[#60A5FA]"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="19"
            fontWeight="900"
            fontStyle="italic"
            letterSpacing="0.08em"
          >
            ASUS
          </text>
        </svg>
      );

    case 'lenovo':
      return (
        <svg viewBox="0 0 104 32" fill="none" className={className} aria-label="Lenovo" role="img">
          <rect x="6" y="4" width="92" height="24" rx="4" fill="#E2231A" />
          <text
            x="52"
            y="21.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="16"
            fontWeight="800"
            letterSpacing="0.01em"
          >
            Lenovo
          </text>
        </svg>
      );

    case 'hp':
      return (
        <svg viewBox="0 0 88 32" fill="none" className={className} aria-label="HP" role="img">
          <circle cx="44" cy="16" r="13.5" fill="#0096D6" />
          <text
            x="43"
            y="22"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="17"
            fontWeight="800"
            fontStyle="italic"
            letterSpacing="-0.04em"
          >
            hp
          </text>
        </svg>
      );

    case 'dell':
      return (
        <svg viewBox="0 0 92 32" fill="none" className={className} aria-label="Dell" role="img">
          <circle cx="46" cy="16" r="14" stroke="#007DB8" strokeWidth="2.4" className="dark:stroke-[#38BDF8]" />
          <text
            x="46"
            y="20.5"
            textAnchor="middle"
            className="fill-[#007DB8] dark:fill-[#38BDF8]"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="10.5"
            fontWeight="900"
            letterSpacing="0.04em"
          >
            DELL
          </text>
        </svg>
      );

    case 'dji':
      return (
        <svg viewBox="0 0 88 32" fill="none" className={className} aria-label="DJI" role="img">
          <g className="fill-slate-900 dark:fill-slate-100" transform="skewX(-14) translate(12 0)">
            <rect x="28" y="6" width="5.5" height="19" rx="1" />
            <path d="M18 12h12v13H21c-3.5 0-5.5-2-5.5-5.5v-2c0-3.5 2-5.5 5.5-5.5zm2 4.2c-.8 0-1.3.5-1.3 1.4v1.8c0 .9.5 1.4 1.3 1.4h4.5v-4.6H20z" />
            <path d="M36 12h5.2v12.5c0 2.5-1.4 4-4.2 4h-2v-3.6h.8c.8 0 1.2-.4 1.2-1.2V12z" />
            <circle cx="48.5" cy="8.2" r="2.6" />
            <rect x="46" y="12" width="5" height="13" rx="1" />
          </g>
        </svg>
      );

    case 'lg':
      return (
        <svg viewBox="0 0 88 32" fill="none" className={className} aria-label="LG" role="img">
          <circle cx="29" cy="16" r="11.5" fill="#A50034" />
          <path d="M29 9.2v9h3.8" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="24.8" cy="12.5" r="1.4" fill="#fff" />
          <path d="M36.3 14.5a7.5 7.5 0 1 1-2.5-4.3" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
          <text
            x="48"
            y="22.5"
            className="fill-slate-800 dark:fill-slate-100"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="18"
            fontWeight="800"
            letterSpacing="0.02em"
          >
            LG
          </text>
        </svg>
      );

    case 'jbl':
      return (
        <svg viewBox="0 0 88 32" fill="none" className={className} aria-label="JBL" role="img">
          <rect x="19" y="4" width="50" height="24" rx="5" fill="#FF3300" />
          <text
            x="44"
            y="22"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="16.5"
            fontWeight="900"
            letterSpacing="0.05em"
          >
            JBL
          </text>
        </svg>
      );

    case 'oppo':
      return (
        <svg viewBox="0 0 96 32" fill="none" className={className} aria-label="OPPO" role="img">
          <text
            x="48"
            y="22"
            textAnchor="middle"
            className="fill-[#046A38] dark:fill-[#34D399]"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="20"
            fontWeight="800"
            letterSpacing="0.06em"
          >
            oppo
          </text>
        </svg>
      );

    case 'vivo':
      return (
        <svg viewBox="0 0 92 32" fill="none" className={className} aria-label="Vivo" role="img">
          <text
            x="46"
            y="22.5"
            textAnchor="middle"
            className="fill-[#415FFF] dark:fill-[#818CF8]"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="21"
            fontWeight="800"
            letterSpacing="0.03em"
          >
            vivo
          </text>
        </svg>
      );

    case 'realme':
      return (
        <svg viewBox="0 0 100 32" fill="none" className={className} aria-label="Realme" role="img">
          <rect x="7" y="4.5" width="86" height="23" rx="6" fill="#FFC915" />
          <text
            x="50"
            y="21"
            textAnchor="middle"
            fill="#0F172A"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="15.5"
            fontWeight="800"
            letterSpacing="0.01em"
          >
            realme
          </text>
        </svg>
      );

    case 'honor':
      return (
        <svg viewBox="0 0 108 32" fill="none" className={className} aria-label="Honor" role="img">
          <text
            x="54"
            y="21.5"
            textAnchor="middle"
            className="fill-slate-900 dark:fill-slate-100"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="16.5"
            fontWeight="800"
            letterSpacing="0.16em"
          >
            HONOR
          </text>
          <rect x="26" y="25" width="56" height="2" rx="1" fill="url(#honorGrad)" />
          <defs>
            <linearGradient id="honorGrad" x1="26" y1="25" x2="82" y2="25" gradientUnits="userSpaceOnUse">
              <stop stopColor="#0EA5E9" />
              <stop offset="1" stopColor="#6366F1" />
            </linearGradient>
          </defs>
        </svg>
      );

    case 'iqoo':
      return (
        <svg viewBox="0 0 96 32" fill="none" className={className} aria-label="iQOO" role="img">
          <text
            x="48"
            y="22.5"
            textAnchor="middle"
            className="fill-[#EAB308] dark:fill-[#FACC15]"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="19.5"
            fontWeight="900"
            letterSpacing="0.04em"
          >
            iQOO
          </text>
        </svg>
      );

    case 'amazfit':
      return (
        <svg viewBox="0 0 112 32" fill="none" className={className} aria-label="Amazfit" role="img">
          <circle cx="14" cy="16" r="6.5" stroke="#FF4B2B" strokeWidth="2.4" />
          <circle cx="14" cy="16" r="2.2" fill="#FF4B2B" />
          <text
            x="27"
            y="21.5"
            className="fill-slate-900 dark:fill-slate-100"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="14"
            fontWeight="900"
            letterSpacing="0.09em"
          >
            AMAZFIT
          </text>
        </svg>
      );

    case 'garmin':
      return (
        <svg viewBox="0 0 108 32" fill="none" className={className} aria-label="Garmin" role="img">
          <polygon points="54,2 62,13 46,13" fill="#007CC3" className="dark:fill-[#38BDF8]" />
          <text
            x="54"
            y="27"
            textAnchor="middle"
            className="fill-slate-900 dark:fill-slate-100"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="13.5"
            fontWeight="900"
            letterSpacing="0.14em"
          >
            GARMIN
          </text>
        </svg>
      );

    case 'ugreen':
      return (
        <svg viewBox="0 0 112 32" fill="none" className={className} aria-label="UGREEN" role="img">
          <rect x="6" y="9" width="6" height="14" rx="3" fill="#00B140" />
          <rect x="14" y="13" width="6" height="10" rx="3" fill="#00B140" opacity="0.65" />
          <text
            x="26"
            y="21.5"
            className="fill-[#009938] dark:fill-[#4ADE80]"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="15"
            fontWeight="900"
            letterSpacing="0.06em"
          >
            UGREEN
          </text>
        </svg>
      );

    case 'baseus':
      return (
        <svg viewBox="0 0 102 32" fill="none" className={className} aria-label="Baseus" role="img">
          <text
            x="51"
            y="20.5"
            textAnchor="middle"
            className="fill-slate-900 dark:fill-slate-100"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="18"
            fontWeight="800"
            letterSpacing="-0.02em"
          >
            Baseus
          </text>
          <rect x="20" y="24" width="62" height="2.4" rx="1.2" fill="#FACC15" />
        </svg>
      );

    case 'bose':
      return (
        <svg viewBox="0 0 96 32" fill="none" className={className} aria-label="Bose" role="img">
          <text
            x="48"
            y="23"
            textAnchor="middle"
            className="fill-slate-900 dark:fill-slate-100"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="20"
            fontWeight="900"
            fontStyle="italic"
            letterSpacing="0.06em"
          >
            BOSE
          </text>
        </svg>
      );

    case 'marshall':
      return (
        <svg viewBox="0 0 112 32" fill="none" className={className} aria-label="Marshall" role="img">
          <text
            x="56"
            y="23"
            textAnchor="middle"
            className="fill-slate-900 dark:fill-slate-100"
            fontFamily="Georgia, 'Times New Roman', serif"
            fontSize="19"
            fontWeight="700"
            fontStyle="italic"
            letterSpacing="0.02em"
          >
            Marshall
          </text>
        </svg>
      );

    case 'philips':
      return (
        <svg viewBox="0 0 108 32" fill="none" className={className} aria-label="Philips" role="img">
          <text
            x="54"
            y="22.5"
            textAnchor="middle"
            className="fill-[#0B5ED7] dark:fill-[#60A5FA]"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="16.5"
            fontWeight="900"
            letterSpacing="0.11em"
          >
            PHILIPS
          </text>
        </svg>
      );

    default:
      return (
        <span
          className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100"
          style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
        >
          {name}
        </span>
      );
  }
}
