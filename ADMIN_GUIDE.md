# PocketNode — Offline Admin Control Guide

This manual explains how to control PocketNode from Termux and the Web Admin Console, including **100% offline / no-internet operation** over localhost, local Wi-Fi, or Mobile Hotspot.

> **Offline Web Version:** When `server.py` is running (or cached by the PWA Service Worker), you can also open this guide in your browser with zero internet at:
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
   - Open `http://<phone-ip>:8080` (for example `http://192.168.43.1:8080` or `http://192.168.1.50:8080`) in any browser.
3. **Same-origin automatic priority:**
   When opened via `http://127.0.0.1:8080` or `http://<phone-ip>:8080`, `public/api.js` detects the local backend automatically and stays in **Same-origin** mode without waiting for GitHub Gist or Cloudflare.
4. **Pure offline `.env` mode (optional):**
   If you want to disable tunnels and git polling completely while offline:
   ```env
   TUNNEL_MODE=off
   AUTO_UPDATE=0
   ```
   *(Even if `TUNNEL_MODE=auto` is left enabled, `server.py` still runs normally on port `8080` when there is no internet.)*

---

## 2. Termux & `tmux` Commands

Run PocketNode inside `tmux` so Android keeps it alive in the background.

```bash
# Start in a new tmux session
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
- Go to **Admin Console → Accounts** to search registered users, promote/demote roles (`Make Admin` / `Make User`), or delete accounts.
- To close public registration, set `ALLOW_REGISTRATION=0` in `.env` and restart `./start.sh`.

---

## 4. Fixed Public URL via GitHub Gist Discovery (When Online)

Because free Cloudflare Quick Tunnels (`*.trycloudflare.com`) generate a new domain on every restart:

1. `public/config.js` stores your public `DISCOVERY_GIST_ID`.
2. On the phone, `.env` stores `DISCOVERY_GIST_ID` and `GITHUB_GIST_TOKEN` (classic GitHub token with `gist` scope).
3. When `cloudflared` starts, `supervisor.py` calls `discovery.py` to update `pocketnode.json` in that public Gist.
4. Users only ever visit your fixed Render URL (for example `https://mobile-server-1-rb49.onrender.com`); `public/api.js` reads the active tunnel URL from the Gist automatically.

> **Security:** Never commit `.env` to GitHub and never put `GITHUB_GIST_TOKEN`, `MEDIA_PASS`, or `SESSION_SECRET` into `public/config.js` or Render. Only `DISCOVERY_GIST_ID` is public.

---

## 5. `.env` Reference (Phone)

```env
HOST=0.0.0.0
PORT=8080

MEDIA_USER=admin
MEDIA_PASS=your-strong-password
ALLOW_REGISTRATION=1

MEDIA_DIR=/data/data/com.termux/files/home/storage/shared/PocketNode
ADMIN_ROOT_DIR=

AUTO_UPDATE=1
AUTO_UPDATE_INTERVAL=20
AUTO_UPDATE_REMOTE=origin
AUTO_UPDATE_BRANCH=main

CORS_ORIGINS=*
MAX_UPLOAD_MB=2048

TUNNEL_MODE=auto
CLOUDFLARED_TUNNEL_TOKEN=
AUTO_PUSH_CONFIG=0
FRONTEND_URL=https://mobile-server-1-rb49.onrender.com

DISCOVERY_GIST_ID=your_public_gist_id
GITHUB_GIST_TOKEN=your_github_classic_gist_token
GITHUB_REPO_TOKEN=
GITHUB_REPO=Rizirfan/mobile-server
GITHUB_BRANCH=main
GITHUB_CONFIG_PATH=public/config.js
```

---

## 6. Troubleshooting

- **Browser says "Offline" on local Wi-Fi / Hotspot:** Use `http://<phone-ip>:8080` (HTTP, not HTTPS) and confirm `./start.sh` is running in Termux.
- **`AUTO_PUSH_CONFIG` or `GITHUB_REPO` misbehaves:** Run `cat ~/mobile-server/.env` and verify no two `KEY=VALUE` pairs were merged onto one line by `nano`.
- **Gist not updating:** Confirm the Gist is **Public**, contains a file named `pocketnode.json`, and `GITHUB_GIST_TOKEN` has the `gist` scope. Look for `[Discovery] Published active URL to Gist` in Termux logs.
- **Render site still shows "Server not connected":** Wait ~1 minute after pushing `public/config.js` for Render to finish deploying, then reload the page.
- **MKV/HEVC video has no audio or fails to play:** Install FFmpeg in Termux (`pkg install -y ffmpeg`).
