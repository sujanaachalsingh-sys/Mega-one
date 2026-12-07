import { useState } from 'react';

interface MegaOneLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

const GENERATED_LOGO_URL = '/src/assets/images/mega_one_logo_1796631399935.jpg';

export function MegaOneLogo({ size = 34, showWordmark = true, className = '' }: MegaOneLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      {!imgFailed ? (
        <img
          src={GENERATED_LOGO_URL}
          alt="MEGA ONE Logo"
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          style={{ width: size, height: size }}
          className="rounded-lg object-cover border border-cyan-400/35 shadow-sm shadow-cyan-500/20 shrink-0 bg-[#060D1A]"
        />
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 44 44"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="MEGA ONE Network Crest"
          className="shrink-0"
        >
          <defs>
            <linearGradient id="megaNodeGrad" x1="4" y1="4" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="55%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#22D3EE" />
            </linearGradient>
          </defs>
          <polygon
            points="22,3 38.5,12.5 38.5,31.5 22,41 5.5,31.5 5.5,12.5"
            fill="rgba(15, 28, 56, 0.9)"
            stroke="url(#megaNodeGrad)"
            strokeWidth="1.6"
          />
          <path
            d="M13 30V15L22 23L31 15V30"
            stroke="#22D3EE"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M13 15L22 10L31 15M13 30L22 34L31 30M22 10V23"
            stroke="#3B82F6"
            strokeOpacity="0.65"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <circle cx="22" cy="10" r="2.3" fill="#38BDF8" />
          <circle cx="13" cy="15" r="2.3" fill="#22D3EE" />
          <circle cx="31" cy="15" r="2.3" fill="#22D3EE" />
          <circle cx="22" cy="23" r="2.8" fill="#FFFFFF" stroke="#22D3EE" strokeWidth="1.5" />
          <circle cx="13" cy="30" r="2.3" fill="#3B82F6" />
          <circle cx="31" cy="30" r="2.3" fill="#3B82F6" />
          <circle cx="22" cy="34" r="2" fill="#38BDF8" />
        </svg>
      )}
      {showWordmark && (
        <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          MEGA ONE
        </span>
      )}
    </div>
  );
}
