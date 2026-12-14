import React from "react";

export function CloudLogo({ className = "w-9 h-9" }) {
  return (
    <img
      src="/icons/icon.svg"
      alt="PocketNode"
      className={`${className} rounded-xl object-contain shrink-0 shadow-xs`}
    />
  );
}

export function MusicLogo({ className = "w-9 h-9" }) {
  return (
    <img
      src="/icons/icon.svg"
      alt="PocketNode Music"
      className={`${className} rounded-xl object-contain shrink-0 shadow-xs`}
    />
  );
}
