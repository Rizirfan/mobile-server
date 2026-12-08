#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

# Keep CPU and Wi-Fi awake in Termux if termux-wake-lock is available.
if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock || true
fi

export HOST="${HOST:-0.0.0.0}"
export PORT="${PORT:-8080}"

# Stop any stale server/supervisor instances holding the port from an earlier session.
for pid in $(pgrep -f "python.*(server|supervisor)\.py" 2>/dev/null || true); do
  if [ "$pid" != "$$" ]; then
    kill -TERM "$pid" 2>/dev/null || true
  fi
done
sleep 1
for pid in $(pgrep -f "python.*(server|supervisor)\.py" 2>/dev/null || true); do
  if [ "$pid" != "$$" ]; then
    kill -KILL "$pid" 2>/dev/null || true
  fi
done

exec python3 -u supervisor.py
