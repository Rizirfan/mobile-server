# PocketNode — Offline Admin Control Guide

This manual explains how to control PocketNode from Termux and the Web Admin Console, including **100% offline / no-internet operation** over localhost, local Wi-Fi, or Mobile Hotspot.

> **Offline Web Version:** When `server.py` is running (or cached by the PWA Service Worker), open this guide in your browser with zero internet at:
> - On the phone: `http://127.0.0.1:8080/admin-guide`
> - Over Wi-Fi / Hotspot: `http://<phone-ip>:8080/admin-guide`

---

## 1. Control & Stream Without Any Internet

PocketNode uses zero external CDNs or fonts. Every HTML, CSS, and JS asset is served directly from `public/` by `server.py` and cached offline by `public/sw.js`.

1. **On the same phone:**
   Open `http://127.0.0.1:8080` (Admin Console: `http://127.0.0.1:8080/admin`).
2. **On another device (Phone Hotspot or local Wi-Fi — 0 internet required):**
   - Enable **Mobile Hotspot** on the server phone (or connect both devices to the same Wi-Fi router).
   - Find your phone's IP address in Termux:
     ```bash
     ip -4 addr show wlan0 | grep inet
     # or
     ifconfig | grep "inet "
     ```
   - Open `http://<phone-ip>:8080` in any browser.
3. **Same-origin automatic priority:**
   When opened via `http://127.0.0.1:8080` or `http://<phone-ip>:8080`, `public/api.js` detects the local backend automatically and stays in **Same-origin** mode without waiting for GitHub Gist or Cloudflare.
4. **Pure offline mode (optional):**
   Set `TUNNEL_MODE=off` and `AUTO_UPDATE=0` in your phone's local `.env` to disable tunnels and git polling completely while offline.

---

## 2. Termux & `tmux` Commands

Run PocketNode inside `tmux` so Android keeps it alive in the background.

```bash
cd ~/mobile-server
tmux new -s server
./start.sh
```

| Action | Command / Shortcut |
| --- | --- |
| Detach and leave running | Press `Ctrl+B`, release, then press `D` |
| Re-attach to view logs | `tmux attach -t server` |
| Stop server + tunnel cleanly | Press `Ctrl+C` inside the tmux session |
| Pull latest code manually | `cd ~/mobile-server && git pull --ff-only origin main` |
| Reset `public/config.js` before pull | `git checkout -- public/config.js && git pull --ff-only origin main` |
| Inspect `.env` without `nano` wrapping | `cat ~/mobile-server/.env` |

### What `./start.sh` and `supervisor.py` do
- `start.sh` runs `termux-wake-lock` (if installed), terminates stale `server.py` / `supervisor.py` processes, and executes `python3 -u supervisor.py`.
- `supervisor.py` launches `server.py` (port `8080`), launches the tunnel (`cloudflared` by default), restarts either process if it exits, and checks `origin/main` every `AUTO_UPDATE_INTERVAL` seconds when `AUTO_UPDATE=1`.

---

## 3. Web Admin Panels

| Page | Path | Purpose |
| --- | --- | --- |
| **Admin Sign In** | `/admin-login` | Log in with `MEDIA_USER` / `MEDIA_PASS` from `.env` (or any promoted `admin` user). |
| **Admin Console** | `/admin` | Live 5s server monitor, uptime, storage ring, **Desk Panel** (`D` shortcut + fullscreen), user accounts, and backend URL publishing. |
| **Root Data Manager** | `/admin-root` | Browse and manage files across **Mobile Root** (`/storage/emulated/0` on Android, or `ADMIN_ROOT_DIR`) and **Media Root** (`MEDIA_DIR`): upload, mkdir, create/edit text & config files (up to 1 MB), rename, download, delete. |
| **User Vault** | `/vault` | Media library, video streaming (`206 Partial Content` + `/stream/` FFmpeg transcoding), photo lightbox, uploads. |
| **Offline Admin Guide** | `/admin-guide` | This control handbook inside the web UI (works offline). |
| **Status JSON** | `/api/status` | Unauthenticated health check (`status`, `version`, `allow_registration`, user count). |

### Managing Accounts
- Go to **Admin Console → Accounts** to search users, promote/demote roles (`Make Admin` / `Make User`), or delete accounts.
- To close public registration, set `ALLOW_REGISTRATION=0` in your phone's `.env` and restart `./start.sh`.

---

## 4. Fixed Public URL via Your Own GitHub Gist

1. Create your own **Public Gist** containing `pocketnode.json`.
2. Add your Gist ID to your **Render/Vercel Environment Variables** (`DISCOVERY_GIST_ID`) so it stays out of public Git commits.
3. Add `DISCOVERY_GIST_ID` and a `gist`-scoped `GITHUB_GIST_TOKEN` to your **phone's local `.env`**.
4. Whenever `cloudflared` assigns a new URL, `supervisor.py` updates your Gist and your Render/Vercel frontend connects automatically.

> **Security:** Never commit `.env` to GitHub and never put `GITHUB_GIST_TOKEN`, `MEDIA_PASS`, or `SESSION_SECRET` into `public/config.js` or hosting environment variables.

---

## 5. Configuration Keys (see `.env.example`)

Copy `.env.example` to `.env` on your device (`cp .env.example .env`) and keep `.env` strictly local:

| Key | Purpose |
| --- | --- |
| `HOST` / `PORT` | Bind address and HTTP port (default `0.0.0.0:8080`). |
| `MEDIA_USER` / `MEDIA_PASS` | Primary admin login credentials (use a strong password). |
| `ALLOW_REGISTRATION` | `0` disables public sign-ups (recommended); `1` allows sign-ups. |
| `MEDIA_DIR` | Folder where User Vault media and uploads are stored. |
| `ADMIN_ROOT_DIR` | Base directory for Mobile Root in `/admin-root`. |
| `CORS_ORIGINS` | Allowed frontend origin (recommended: your exact frontend URL). |
| `TUNNEL_MODE` | `auto`, `cloudflared`, `localhost.run`, or `off` (offline/LAN only). |
| `CLOUDFLARED_TUNNEL_TOKEN` | Optional Cloudflare Named Tunnel token for a custom domain. |
| `DISCOVERY_GIST_ID` | Your own public Gist ID (also set in Render Environment Variables). |
| `GITHUB_GIST_TOKEN` | Your own `gist`-scoped GitHub token on the phone only. |
| `AUTO_PUSH_CONFIG` | Keep `0` when using Gist discovery so Git stays clean. |
| `AUTO_UPDATE` | `1` auto-pulls `origin/main`; `0` disables auto-update. |

---

## 6. Troubleshooting

- **Browser says "Offline" on local Wi-Fi / Hotspot:** Use `http://<phone-ip>:8080` (HTTP, not HTTPS) and confirm `./start.sh` is running in Termux.
- **`AUTO_PUSH_CONFIG` or `GITHUB_REPO` misbehaves:** Run `cat ~/mobile-server/.env` and verify no two `KEY=VALUE` pairs were merged onto one line by `nano`.
- **Gist not updating:** Confirm the Gist is **Public**, contains a file named `pocketnode.json`, and `GITHUB_GIST_TOKEN` has the `gist` scope.
- **Render site still shows "Server not connected":** Confirm `DISCOVERY_GIST_ID` is set in Render's Environment Variables and Render finished deploying.
- **MKV/HEVC video has no audio or fails to play:** Install FFmpeg in Termux (`pkg install -y ffmpeg`).
