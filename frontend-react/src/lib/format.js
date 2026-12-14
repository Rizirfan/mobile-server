export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export function formatStorageGb(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 GB";
  const gb = bytes / (1024 ** 3);
  return `${gb >= 10 ? Math.round(gb) : gb.toFixed(1)} GB`;
}

export function formatRelativeTime(epochSeconds) {
  if (!epochSeconds) return "—";
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(epochSeconds));
  if (diff < 60) return "Just now";
  if (diff < 3600) {
    const mins = Math.floor(diff / 60);
    return `${mins} min${mins === 1 ? "" : "s"} ago`;
  }
  if (diff < 86400) {
    const hrs = Math.floor(diff / 3600);
    return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  }
  if (diff < 86400 * 30) {
    const days = Math.floor(diff / 86400);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }
  return new Date(Number(epochSeconds) * 1000).toLocaleDateString();
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? "0" : ""}${rem}`;
}

export function formatUptime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function getGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return "Good Morning";
  if (hr < 17) return "Good Afternoon";
  return "Good Evening";
}

const ART_KEYS = [
  "dieForYou",
  "doIWannaKnow",
  "sweaterWeather",
  "getLucky",
  "blindingLights",
];

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function parseTrackMeta(item) {
  const rawName = item.name || (item.path ? item.path.split("/").pop() : "Unknown Track");
  const baseName = rawName.replace(/\.[^.]+$/, "");
  const parts = (item.path || rawName).split("/");
  const parentFolder = parts.length > 1 ? parts[parts.length - 2] : "Library";

  let artist = "Unknown Artist";
  let title = baseName;
  if (baseName.includes(" - ")) {
    const [a, ...rest] = baseName.split(" - ");
    if (a.trim() && rest.join(" - ").trim()) {
      artist = a.trim();
      title = rest.join(" - ").trim();
    }
  } else if (parts.length > 2) {
    artist = parts[parts.length - 3];
  }

  return {
    ...item,
    title,
    artist,
    album: parentFolder,
    artKey: ART_KEYS[hashString(item.path || rawName) % ART_KEYS.length],
  };
}
