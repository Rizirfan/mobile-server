#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

# Keep CPU and Wi-Fi awake in Termux if termux-wake-lock is available.
if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock || true
fi

export HOST="${HOST:-0.0.0.0}"
export PORT="${PORT:-8080}"

exec python3 -u supervisor.py
