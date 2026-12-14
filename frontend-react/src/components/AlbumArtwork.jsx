import React, { useEffect, useId, useState } from "react";
import { thumbUrl } from "@/lib/auth";

export function TrackArtwork({
  track,
  fallbackKey = "dieForYou",
  size = 480,
  eager = false,
  className = "w-full h-full object-cover art-card-img",
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [track?.path, track?.modified, size]);

  if (track?.path && !failed) {
    return (
      <img
        src={thumbUrl(track.path, size, track.modified)}
        alt={track.title || track.name || "Album cover"}
        loading={eager ? "eager" : "lazy"}
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  return <AlbumArtwork artKey={track?.artKey || fallbackKey} className={className} />;
}

export function AlbumArtwork({ artKey = "dieForYou", className = "w-full h-full object-cover art-card-img" }) {
  const uid = useId().replace(/:/g, "");

  if (artKey === "doIWannaKnow") {
    return (
      <svg viewBox="0 0 200 200" className={className} xmlns="http://www.w3.org/2000/svg">
        <rect width="200" height="200" fill="#0B0B0D" />
        <path
          d="M0 100 L14 100 L18 92 L22 108 L26 88 L30 112 L34 84 L38 116 L42 80 L46 120 L50 78 L54 122 L58 80 L62 120 L66 85 L70 115 L74 90 L78 110 L82 95 L86 105 L90 92 L95 116 L100 84 L105 116 L110 92 L114 105 L118 95 L122 110 L126 90 L130 115 L134 85 L138 120 L142 80 L146 122 L150 78 L154 120 L158 80 L162 116 L166 84 L170 112 L174 88 L178 108 L182 92 L186 100 L200 100"
          fill="none"
          stroke="#F8FAFC"
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (artKey === "sweaterWeather") {
    const gradId = `beachSky-${uid}`;
    return (
      <svg viewBox="0 0 200 200" className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8FA8BE" />
            <stop offset="45%" stopColor="#D9C3B4" />
            <stop offset="72%" stopColor="#F3C69F" />
            <stop offset="100%" stopColor="#7B8FA6" />
          </linearGradient>
        </defs>
        <rect width="200" height="145" fill={`url(#${gradId})`} />
        <ellipse cx="105" cy="128" rx="45" ry="12" fill="#FFE7C7" opacity="0.75" />
        <rect y="142" width="200" height="58" fill="#64788E" />
        <path d="M0 152 Q50 149 100 153 T200 151" stroke="#CBD5E1" strokeWidth="1.5" fill="none" opacity="0.65" />
        <path d="M0 166 Q60 163 120 167 T200 165" stroke="#E2E8F0" strokeWidth="1.2" fill="none" opacity="0.5" />
        <path d="M0 182 Q70 179 140 183 T200 181" stroke="#F8FAFC" strokeWidth="1.5" fill="none" opacity="0.45" />
      </svg>
    );
  }

  if (artKey === "getLucky") {
    const silverId = `silver-${uid}`;
    const goldId = `gold-${uid}`;
    return (
      <svg viewBox="0 0 200 200" className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={silverId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="50%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <linearGradient id={goldId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="50%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
        </defs>
        <rect width="200" height="200" fill="#090A0F" />
        <path d="M100 32 C64 32 48 60 48 96 C48 134 66 164 100 168 L100 32 Z" fill={`url(#${silverId})`} />
        <path d="M54 84 L100 84 L100 104 L56 104 C53 97 53 90 54 84 Z" fill="#0F172A" />
        <path d="M60 89 L96 89" stroke="#38BDF8" strokeWidth="2" opacity="0.8" />
        <path d="M100 32 C136 32 152 60 152 96 C152 134 134 164 100 168 L100 32 Z" fill={`url(#${goldId})`} />
        <path d="M100 72 C126 72 144 82 146 104 C144 124 126 132 100 132 Z" fill="#090A0F" />
        <path d="M104 92 Q122 92 136 98" stroke="#FBBF24" strokeWidth="2.5" fill="none" />
        <path d="M104 104 Q120 104 133 109" stroke="#F43F5E" strokeWidth="2" fill="none" />
        <line x1="100" y1="28" x2="100" y2="172" stroke="#090A0F" strokeWidth="2" />
      </svg>
    );
  }

  if (artKey === "blindingLights") {
    const radId = `neonCyan-${uid}`;
    return (
      <svg viewBox="0 0 200 200" className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id={radId} cx="50%" cy="45%" r="60%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="55%" stopColor="#0284C7" />
            <stop offset="100%" stopColor="#0C4A6E" />
          </radialGradient>
        </defs>
        <rect width="200" height="200" fill={`url(#${radId})`} />
        <path
          d="M48 200 C50 162 66 150 84 145 L84 128 C74 120 70 106 70 90 C70 68 82 54 100 54 C118 54 130 68 130 90 C130 106 126 120 116 128 L116 145 C134 150 150 162 152 200 Z"
          fill="#07192C"
        />
        <circle cx="82" cy="64" r="14" fill="#07192C" />
        <circle cx="118" cy="64" r="14" fill="#07192C" />
        <circle cx="100" cy="54" r="16" fill="#07192C" />
      </svg>
    );
  }

  if (artKey === "chillVibes") {
    return (
      <svg viewBox="0 0 240 160" className={className} xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="120" height="80" fill="#7C5E48" />
        <polygon points="60,22 36,75 84,75" fill="#291D16" />
        <circle cx="60" cy="24" r="8" fill="#FDE68A" opacity="0.7" />
        <rect x="120" y="0" width="120" height="80" fill="#6488A6" />
        <polygon points="180,26 150,76 210,76" fill="#1E293B" />
        <rect x="0" y="80" width="120" height="80" fill="#D99B66" />
        <path d="M0 132 Q60 120 120 135 L120 160 L0 160 Z" fill="#3F2E21" />
        <rect x="120" y="80" width="120" height="80" fill="#3B4252" />
        <circle cx="180" cy="115" r="22" fill="#EBCB8B" opacity="0.4" />
        <line x1="120" y1="0" x2="120" y2="160" stroke="#FFF" strokeWidth="1.5" opacity="0.4" />
        <line x1="0" y1="80" x2="240" y2="80" stroke="#FFF" strokeWidth="1.5" opacity="0.4" />
      </svg>
    );
  }

  if (artKey === "focus") {
    const focusId = `focusSky-${uid}`;
    return (
      <svg viewBox="0 0 240 160" className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={focusId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#93B0C8" />
            <stop offset="65%" stopColor="#D7E2EC" />
            <stop offset="100%" stopColor="#5B7894" />
          </linearGradient>
        </defs>
        <rect width="240" height="160" fill={`url(#${focusId})`} />
        <polygon points="145,42 82,115 215,115" fill="#2A4359" />
        <polygon points="145,42 128,63 140,61 146,68 154,60 163,64" fill="#F8FAFC" />
        <polygon points="75,78 20,115 130,115" fill="#46637D" />
        <rect y="114" width="240" height="46" fill="#3E5C76" />
        <polygon points="145,152 105,114 185,114" fill="#243B4E" opacity="0.45" />
      </svg>
    );
  }

  if (artKey === "workout") {
    const cityId = `cityNight-${uid}`;
    return (
      <svg viewBox="0 0 240 160" className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={cityId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#090D16" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
        </defs>
        <rect width="240" height="160" fill={`url(#${cityId})`} />
        <rect x="24" y="68" width="20" height="52" fill="#0F172A" />
        <rect x="52" y="48" width="24" height="72" fill="#1E293B" />
        <rect x="84" y="56" width="22" height="64" fill="#0F172A" />
        <rect x="114" y="24" width="24" height="96" fill="#1E293B" />
        <rect x="124" y="10" width="3" height="14" fill="#94A3B8" />
        <rect x="146" y="45" width="26" height="75" fill="#0F172A" />
        <rect x="180" y="62" width="22" height="58" fill="#1E293B" />
        <rect y="120" width="240" height="40" fill="#0B1120" />
      </svg>
    );
  }

  if (artKey === "myFavourites") {
    const pastelId = `pastel-${uid}`;
    return (
      <svg viewBox="0 0 240 160" className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={pastelId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#9EB8D9" />
            <stop offset="50%" stopColor="#D6C7E0" />
            <stop offset="100%" stopColor="#F4C7C3" />
          </linearGradient>
        </defs>
        <rect width="240" height="160" fill={`url(#${pastelId})`} />
        <g fill="#FFF5F5" opacity="0.75">
          <circle cx="70" cy="95" r="34" />
          <circle cx="105" cy="82" r="42" />
          <circle cx="148" cy="90" r="38" />
          <circle cx="182" cy="105" r="30" />
          <circle cx="42" cy="110" r="28" />
        </g>
      </svg>
    );
  }

  // Default: dieForYou
  const duskId = `duskSky-${uid}`;
  return (
    <svg viewBox="0 0 200 200" className={className} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={duskId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1E2942" />
          <stop offset="48%" stopColor="#3E4963" />
          <stop offset="78%" stopColor="#8B6F66" />
          <stop offset="100%" stopColor="#C9886B" />
        </linearGradient>
      </defs>
      <rect width="200" height="200" fill={`url(#${duskId})`} />
      <circle cx="155" cy="40" r="1.2" fill="#FFF" opacity="0.7" />
      <circle cx="42" cy="30" r="1" fill="#FFF" opacity="0.6" />
      <circle cx="95" cy="24" r="1.3" fill="#FFF" opacity="0.5" />
      <path d="M0 168 Q65 162 135 167 T200 165 L200 200 L0 200 Z" fill="#0D111A" />
      <path
        d="M124 170 L124 128 Q112 118 98 112 M124 134 Q138 122 152 115 M124 125 L122 104"
        stroke="#090C12"
        strokeWidth="5"
        strokeLinecap="round"
        fill="none"
      />
      <g fill="#0A0D14">
        <circle cx="122" cy="95" r="24" />
        <circle cx="98" cy="105" r="22" />
        <circle cx="146" cy="104" r="22" />
        <circle cx="84" cy="118" r="16" />
        <circle cx="160" cy="117" r="16" />
        <circle cx="112" cy="112" r="20" />
        <circle cx="134" cy="112" r="20" />
      </g>
    </svg>
  );
}
