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

/**
 * Fallback cover art for tracks/playlists without real artwork.
 * Photographic-style generated covers (rich gradients, light glow,
 * bokeh, film grain, vignette) so the player looks like real album
 * art instead of flat cartoon illustration. All use slice-fit so
 * they fill both square and 16/10 containers like a photo would.
 */
export function AlbumArtwork({ artKey = "dieForYou", className = "w-full h-full object-cover art-card-img" }) {
  const uid = useId().replace(/:/g, "");
  const grainId = `grain-${uid}`;
  const vigId = `vig-${uid}`;
  const blurId = `blur-${uid}`;
  const softId = `blurs-${uid}`;

  const grain = (
    <>
      <filter id={grainId} x="0%" y="0%" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <filter id={blurId} x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="10" />
      </filter>
      <filter id={softId} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="2.5" />
      </filter>
      <radialGradient id={vigId} cx="50%" cy="42%" r="78%">
        <stop offset="62%" stop-color="#000000" stop-opacity="0" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.38" />
      </radialGradient>
    </>
  );

  const finish = (
    <>
      <rect width="400" height="400" filter={`url(#${grainId})`} opacity="0.14" />
      <rect width="400" height="400" fill={`url(#${vigId})`} />
    </>
  );

  const slice = "xMidYMid slice";

  if (artKey === "doIWannaKnow") {
    // Studio waveform on near-black, like a voice-memo / DAW capture.
    const bars = [26, 44, 62, 38, 78, 118, 92, 150, 108, 66, 128, 172, 96, 58, 140, 184, 122, 74, 104, 54, 88, 42, 64, 30];
    const waveId = `wave-${uid}`;
    return (
      <svg viewBox="0 0 400 400" preserveAspectRatio={slice} className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          {grain}
          <linearGradient id={waveId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#FFFFFF" />
            <stop offset="100%" stop-color="#9A9AA3" />
          </linearGradient>
        </defs>
        <rect width="400" height="400" fill="#0A0A0C" />
        {[80, 140, 200, 260, 320].map((y) => (
          <line key={y} x1="0" y1={y} x2="400" y2={y} stroke="#FFFFFF" stroke-opacity="0.05" strokeWidth="1" />
        ))}
        <g fill={`url(#${waveId})`} opacity="0.55" filter={`url(#${blurId})`}>
          {bars.map((h, i) => (
            <rect key={i} x={22 + i * 15.5} y={200 - h / 2} width="7" height={h} rx="3.5" />
          ))}
        </g>
        <g fill={`url(#${waveId})`}>
          {bars.map((h, i) => (
            <rect key={i} x={22 + i * 15.5} y={200 - h / 2} width="7" height={h} rx="3.5" />
          ))}
        </g>
        {finish}
      </svg>
    );
  }

  if (artKey === "sweaterWeather") {
    // Beach sunset: warm sky, low sun glow, light shimmering on the sea.
    const skyId = `beach-${uid}`;
    const sunId = `beachSun-${uid}`;
    return (
      <svg viewBox="0 0 400 400" preserveAspectRatio={slice} className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          {grain}
          <linearGradient id={skyId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#7FA8C9" />
            <stop offset="42%" stop-color="#E8B48C" />
            <stop offset="58%" stop-color="#DB9268" />
            <stop offset="64%" stop-color="#A96A58" />
            <stop offset="72%" stop-color="#66798A" />
            <stop offset="100%" stop-color="#42586B" />
          </linearGradient>
          <radialGradient id={sunId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#FFF3D6" stop-opacity="0.95" />
            <stop offset="35%" stop-color="#FFD9A0" stop-opacity="0.55" />
            <stop offset="100%" stop-color="#FFD9A0" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="400" fill={`url(#${skyId})`} />
        <circle cx="200" cy="252" r="120" fill={`url(#${sunId})`} />
        <circle cx="200" cy="252" r="24" fill="#FFF6E0" opacity="0.95" />
        <g stroke="#FFE9C4" stroke-linecap="round" filter={`url(#${softId})`}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <line
              key={i}
              x1={168 + (i % 3) * 14}
              y1={272 + i * 15}
              x2={232 - (i % 2) * 18}
              y2={272 + i * 15}
              strokeWidth="5"
              opacity={0.65 - i * 0.06}
            />
          ))}
        </g>
        {finish}
      </svg>
    );
  }

  if (artKey === "getLucky") {
    // Top-down vinyl record: grooves, gold label, soft sheen.
    const labelId = `vinylLabel-${uid}`;
    const sheenId = `vinylSheen-${uid}`;
    return (
      <svg viewBox="0 0 400 400" preserveAspectRatio={slice} className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          {grain}
          <radialGradient id={labelId} cx="38%" cy="32%" r="80%">
            <stop offset="0%" stop-color="#F6C453" />
            <stop offset="70%" stop-color="#D99A26" />
            <stop offset="100%" stop-color="#B57A14" />
          </radialGradient>
          <linearGradient id={sheenId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.14" />
            <stop offset="45%" stop-color="#FFFFFF" stop-opacity="0" />
            <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.10" />
          </linearGradient>
        </defs>
        <rect width="400" height="400" fill="#141114" />
        <circle cx="200" cy="200" r="172" fill="#0B0B0D" />
        {[158, 146, 134, 122, 110, 98, 88].map((r) => (
          <circle key={r} cx="200" cy="200" r={r} fill="none" stroke="#FFFFFF" strokeOpacity="0.09" strokeWidth="1.5" />
        ))}
        <circle cx="200" cy="200" r="172" fill={`url(#${sheenId})`} />
        <circle cx="200" cy="200" r="56" fill={`url(#${labelId})`} />
        <circle cx="200" cy="200" r="56" fill="none" stroke="#8A5E0E" strokeOpacity="0.45" strokeWidth="1.5" />
        <circle cx="200" cy="200" r="9" fill="#141114" />
        <circle cx="200" cy="200" r="9" fill="none" stroke="#5C4A22" strokeWidth="1.5" />
        {finish}
      </svg>
    );
  }

  if (artKey === "blindingLights") {
    // Neon night bokeh: blurred pink/cyan city lights, no figures.
    const bgId = `neonBg-${uid}`;
    const glowId = `neonGlow-${uid}`;
    const bokeh = [
      [70, 90, 34, "#FF2D78"], [330, 70, 26, "#22D3EE"], [280, 150, 44, "#FF5C8A"],
      [110, 210, 22, "#7DD3FC"], [350, 250, 30, "#FF2D78"], [60, 300, 40, "#22D3EE"],
      [190, 60, 18, "#FFFFFF"], [300, 330, 24, "#F472B6"], [140, 340, 16, "#22D3EE"],
      [230, 230, 14, "#FFFFFF"],
    ];
    return (
      <svg viewBox="0 0 400 400" preserveAspectRatio={slice} className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          {grain}
          <linearGradient id={bgId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#0A0E2A" />
            <stop offset="70%" stop-color="#101736" />
            <stop offset="100%" stop-color="#05060F" />
          </linearGradient>
          <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#FF2D78" stop-opacity="0.5" />
            <stop offset="100%" stop-color="#FF2D78" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="400" fill={`url(#${bgId})`} />
        <circle cx="200" cy="190" r="180" fill={`url(#${glowId})`} />
        <g filter={`url(#${blurId})`}>
          {bokeh.map(([cx, cy, r, fill], i) => (
            <circle key={i} cx={cx} cy={cy} r={r} fill={fill} opacity="0.55" />
          ))}
        </g>
        <rect y="330" width="400" height="70" fill="#000000" opacity="0.45" filter={`url(#${blurId})`} />
        {finish}
      </svg>
    );
  }

  if (artKey === "chillVibes") {
    // Warm sunset over layered hills, photographic duotone.
    const skyId = `chillSky-${uid}`;
    const sunId = `chillSun-${uid}`;
    return (
      <svg viewBox="0 0 400 400" preserveAspectRatio={slice} className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          {grain}
          <linearGradient id={skyId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#7C4A63" />
            <stop offset="45%" stop-color="#D96C57" />
            <stop offset="72%" stop-color="#F2A65A" />
            <stop offset="100%" stop-color="#F7C873" />
          </linearGradient>
          <radialGradient id={sunId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#FFF1CF" stop-opacity="0.95" />
            <stop offset="100%" stop-color="#FFF1CF" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="400" fill={`url(#${skyId})`} />
        <circle cx="200" cy="262" r="130" fill={`url(#${sunId})`} />
        <path d="M0 252 Q120 218 240 244 T400 236 V400 H0 Z" fill="#6E3B4E" opacity="0.75" filter={`url(#${softId})`} />
        <path d="M0 296 Q140 264 260 288 T400 282 V400 H0 Z" fill="#3E2438" opacity="0.92" filter={`url(#${softId})`} />
        <path d="M0 340 Q160 314 400 338 V400 H0 Z" fill="#1D1220" />
        {finish}
      </svg>
    );
  }

  if (artKey === "focus") {
    // Calm dawn over water: teal sky, soft mountain layers, shimmer.
    const skyId = `focusSky-${uid}`;
    return (
      <svg viewBox="0 0 400 400" preserveAspectRatio={slice} className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          {grain}
          <linearGradient id={skyId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#C9E6EC" />
            <stop offset="55%" stop-color="#7FB0C4" />
            <stop offset="64%" stop-color="#4E7E99" />
            <stop offset="100%" stop-color="#1E4159" />
          </linearGradient>
        </defs>
        <rect width="400" height="400" fill={`url(#${skyId})`} />
        <circle cx="292" cy="118" r="52" fill="#FFFFFF" opacity="0.35" filter={`url(#${blurId})`} />
        <path d="M0 236 L110 150 L210 226 L290 168 L400 240 V262 H0 Z" fill="#33566B" opacity="0.8" filter={`url(#${softId})`} />
        <path d="M0 252 L150 196 L260 244 L400 210 V270 H0 Z" fill="#223E53" opacity="0.9" filter={`url(#${softId})`} />
        <g stroke="#EAF6FA" stroke-linecap="round" filter={`url(#${blurId})`}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <line key={i} x1={120 + ((i * 47) % 160)} y1={282 + i * 18} x2={200 + ((i * 61) % 140)} y2={282 + i * 18} strokeWidth="3" opacity={0.35 - i * 0.04} />
          ))}
        </g>
        {finish}
      </svg>
    );
  }

  if (artKey === "workout") {
    // Night city energy: dark towers, lit windows, cyan moon glow.
    const bgId = `cityBg-${uid}`;
    const windows = [];
    const towers = [
      { x: 24, w: 62, top: 150 }, { x: 96, w: 52, top: 196 }, { x: 158, w: 70, top: 118 },
      { x: 238, w: 54, top: 176 }, { x: 302, w: 74, top: 142 },
    ];
    towers.forEach((t, ti) => {
      for (let row = 0; row < 9; row++) {
        for (let col = 0; col < 3; col++) {
          if ((row * 3 + col + ti) % 3 === 0) continue;
          windows.push(
            <rect
              key={`${ti}-${row}-${col}`}
              x={t.x + 8 + col * ((t.w - 16) / 3)}
              y={t.top + 12 + row * ((400 - t.top - 16) / 9)}
              width="9"
              height="6"
              fill={(row + col + ti) % 4 === 0 ? "#7DD3FC" : "#FBBF24"}
              opacity={0.5 + ((row * 7 + col * 3 + ti) % 5) * 0.1}
            />
          );
        }
      }
    });
    return (
      <svg viewBox="0 0 400 400" preserveAspectRatio={slice} className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          {grain}
          <linearGradient id={bgId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#0B1226" />
            <stop offset="100%" stop-color="#04060D" />
          </linearGradient>
        </defs>
        <rect width="400" height="400" fill={`url(#${bgId})`} />
        <circle cx="318" cy="72" r="34" fill="#BAE6FD" opacity="0.55" filter={`url(#${blurId})`} />
        <circle cx="318" cy="72" r="15" fill="#E0F2FE" opacity="0.85" filter={`url(#${blurId})`} />
        {towers.map((t, i) => (
          <rect key={i} x={t.x} y={t.top} width={t.w} height={400 - t.top} fill={i % 2 ? "#0D1526" : "#111A2E"} />
        ))}
        {windows}
        {finish}
      </svg>
    );
  }

  if (artKey === "myFavourites") {
    // Soft pastel bokeh wash.
    const bgId = `pastelBg-${uid}`;
    const blobs = [
      [90, 110, 120, "#F8BBD0"], [300, 90, 100, "#BBDEFB"], [210, 230, 140, "#E1BEE7"],
      [80, 310, 90, "#FFE0B2"], [320, 320, 110, "#F8BBD0"],
    ];
    return (
      <svg viewBox="0 0 400 400" preserveAspectRatio={slice} className={className} xmlns="http://www.w3.org/2000/svg">
        <defs>
          {grain}
          <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#F6DCea" />
            <stop offset="55%" stop-color="#E3E7F5" />
            <stop offset="100%" stop-color="#D8E6F2" />
          </linearGradient>
        </defs>
        <rect width="400" height="400" fill={`url(#${bgId})`} />
        <g filter={`url(#${blurId})`}>
          {blobs.map(([cx, cy, r, fill], i) => (
            <circle key={i} cx={cx} cy={cy} r={r} fill={fill} opacity="0.75" />
          ))}
        </g>
        <rect width="400" height="400" fill={`url(#${vigId})`} opacity="0.5" />
        <rect width="400" height="400" filter={`url(#${grainId})`} opacity="0.08" />
      </svg>
    );
  }

  // Default: dieForYou — dusk horizon with a low sun and dark ground.
  const skyId = `duskSky-${uid}`;
  const sunId = `duskSun-${uid}`;
  return (
    <svg viewBox="0 0 400 400" preserveAspectRatio={slice} className={className} xmlns="http://www.w3.org/2000/svg">
      <defs>
        {grain}
        <linearGradient id={skyId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#0B1026" />
          <stop offset="42%" stop-color="#2B2A4A" />
          <stop offset="66%" stop-color="#B85C38" />
          <stop offset="78%" stop-color="#E8A35C" />
          <stop offset="82%" stop-color="#3A241C" />
          <stop offset="100%" stop-color="#120D12" />
        </linearGradient>
        <radialGradient id={sunId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#FFE9BF" stop-opacity="0.95" />
          <stop offset="100%" stop-color="#FFE9BF" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="400" fill={`url(#${skyId})`} />
      <circle cx="200" cy="300" r="130" fill={`url(#${sunId})`} />
      <circle cx="200" cy="300" r="24" fill="#FFF3D9" opacity="0.95" />
      <path d="M0 318 Q140 296 260 312 T400 306 V400 H0 Z" fill="#170E14" opacity="0.95" filter={`url(#${softId})`} />
      <path d="M0 350 Q180 332 400 348 V400 H0 Z" fill="#0C080D" />
      {finish}
    </svg>
  );
}
