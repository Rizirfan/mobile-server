import React, { useEffect, useState } from "react";
import { FileText, Film, Music } from "lucide-react";
import { thumbUrl } from "@/lib/auth";

export function FileTypeIcon({ file, size = "md" }) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [file?.path, file?.modified]);
  const dim = size === "lg" ? "w-10 h-10" : "w-8 h-8";
  const name = (file.name || "").toLowerCase();

  if (file.isDir || file.kind === "folder") {
    return (
      <div className={`${dim} flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 36 30" fill="none" className="w-full h-full">
          <path
            d="M2 5C2 3.34315 3.34315 2 5 2H12.5858C13.1162 2 13.6249 2.21071 14 2.58579L16.4142 5C16.7893 5.37507 17.298 5.58579 17.8284 5.58579H31C32.6569 5.58579 34 6.92893 34 8.58579V25C34 26.6569 32.6569 28 31 28H5C3.34315 28 2 26.6569 2 25V5Z"
            fill="#1A73E8"
          />
          <path
            d="M2 8.5H34V25C34 26.6569 32.6569 28 31 28H5C3.34315 28 2 26.6569 2 25V8.5Z"
            fill="#2185FF"
          />
        </svg>
      </div>
    );
  }

  if (file.kind === "image") {
    if (!imgFailed) {
      return (
        <div className={`${dim} rounded-md overflow-hidden border border-slate-700/20 shrink-0 bg-[#181B22]`}>
          <img
            src={thumbUrl(file.path, 240, file.modified)}
            alt={file.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>
      );
    }
    return (
      <div className={`${dim} rounded-lg bg-sky-50 text-[#0F6CBD] flex items-center justify-center shrink-0 text-[10px] font-bold`}>
        IMG
      </div>
    );
  }

  if (file.kind === "video") {
    return (
      <div className={`${dim} rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0`}>
        <Film className={size === "lg" ? "w-6 h-6" : "w-4 h-4"} />
      </div>
    );
  }

  if (file.kind === "audio") {
    if (!imgFailed && file.path) {
      return (
        <div className={`${dim} rounded-lg overflow-hidden border border-gray-200 shrink-0 bg-blue-50`}>
          <img
            src={thumbUrl(file.path, 240, file.modified)}
            alt={file.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>
      );
    }
    return (
      <div className={`${dim} rounded-lg bg-blue-50 text-[#0F6CBD] flex items-center justify-center shrink-0`}>
        <Music className={size === "lg" ? "w-6 h-6" : "w-4 h-4"} />
      </div>
    );
  }

  if (name.endsWith(".pdf")) {
    return (
      <div className={`${dim} flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 32 36" fill="none" className="w-7 h-8">
          <path
            d="M4 3C4 1.89543 4.89543 1 6 1H20L28 9V33C28 34.1046 27.1046 35 26 35H6C4.89543 35 4 34.1046 4 33V3Z"
            fill="#F8FAFC"
            stroke="#94A3B8"
            strokeWidth="1.8"
          />
          <path d="M20 1V9H28" fill="#E2E8F0" />
          <path d="M20 1L28 9H20V1Z" stroke="#94A3B8" strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="9" y="15" width="14" height="2" rx="1" fill="#64748B" />
          <rect x="9" y="20" width="14" height="2" rx="1" fill="#64748B" />
          <rect x="9" y="25" width="9" height="2" rx="1" fill="#64748B" />
        </svg>
      </div>
    );
  }

  if (name.endsWith(".xlsx") || name.endsWith(".xls") || name.endsWith(".csv")) {
    return (
      <div className={`${dim} flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 32 36" fill="none" className="w-7 h-8">
          <path
            d="M6 2C4.89543 2 4 2.89543 4 4V32C4 33.1046 4.89543 34 6 34H26C27.1046 34 28 33.1046 28 32V10L20 2H6Z"
            fill="#16A34A"
          />
          <path d="M20 2V10H28L20 2Z" fill="#86EFAC" />
          <rect x="2" y="12" width="14" height="13" rx="2" fill="#15803D" stroke="white" strokeWidth="1.2" />
          <text
            x="9"
            y="21.5"
            textAnchor="middle"
            fill="white"
            fontSize="9"
            fontWeight="bold"
            fontFamily="Inter, sans-serif"
          >
            X
          </text>
          <rect x="19" y="15" width="5" height="1.8" rx="0.9" fill="white" fillOpacity="0.85" />
          <rect x="19" y="19" width="5" height="1.8" rx="0.9" fill="white" fillOpacity="0.85" />
          <rect x="19" y="23" width="5" height="1.8" rx="0.9" fill="white" fillOpacity="0.85" />
        </svg>
      </div>
    );
  }

  return (
    <div className={`${dim} rounded-lg bg-blue-50 text-[#0F6CBD] flex items-center justify-center shrink-0`}>
      <FileText className={size === "lg" ? "w-6 h-6" : "w-5 h-5"} />
    </div>
  );
}
