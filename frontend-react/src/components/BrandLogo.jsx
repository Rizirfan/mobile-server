import React from "react";

export function CloudLogo({ className = "w-8 h-8" }) {
  return (
    <img
      src="/icons/icon.svg"
      alt="PocketNode"
      className={`${className} rounded-md object-contain shrink-0`}
    />
  );
}

export function MusicLogo({ className = "w-8 h-8" }) {
  return (
    <img
      src="/icons/music.svg"
      alt="PocketNode Music"
      className={`${className} rounded-md object-contain shrink-0`}
    />
  );
}
