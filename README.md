# PocketNode — Mobile Media Server (Termux + Fixed Gist Discovery + Offline LAN)

A zero-dependency private **Media Vault** and **Admin Console** designed to run on an Android phone in **Termux**—streaming movies, photos, and files directly from your phone's storage, with:
- **100% Free Public Access** via a fixed Render/Vercel frontend + **GitHub Gist Auto-Discovery** + Cloudflare Quick Tunnel (`*.trycloudflare.com`) or `localhost.run`
- **100% Offline / No-Internet Support** over `localhost`, local Wi-Fi, or Mobile Hotspot (`http://<phone-ip>:8080`) with an offline PWA shell (`public/sw.js`) and built-in **Offline Admin Guide** (`/admin-guide` and [ADMIN_GUIDE.md](ADMIN_GUIDE.md))

---

## Features

- **Landing Page (`/`)**: Live server status check, quick links to User Vault and Admin Console, and server connect/auto-discovery support
- **Protected Media Vault (`/vault`)**:
  - Cookie & Bearer-token authentication (SQLite user DB `users.db` + primary admin from `.env`)
  - Movie streaming with HTTP `206 Partial Content` byte-range seeking and optional FFmpeg transcoding (`/stream/`)
  - Photo gallery grid & lightbox preview
  - Multi-file chunked streaming uploads directly to phone storage
  - Folder creation, deletion, and phone disk-usage meter
- **Admin Console (`/admin`) & Root Data Manager (`/admin-root`)**:
  - Live 5-second dashboard, Desk Panel (`D` key), account management (promote/demote/delete), and backend URL publishing
  - Full file CRUD across **Mobile Root** (`/storage/emulated/0` on Android) and **Media Root** (`MEDIA_DIR`)
- **Offline Admin Control Guide (`/admin-guide` & [ADMIN_GUIDE.md](ADMIN_GUIDE.md))**:
  - Works with zero internet directly from the phone server or cached PWA shell
- **Auto-Deploy (`supervisor.py`)**:
  - Runs `server.py` + tunnel together, publishes rotating Cloudflare URLs to your public GitHub Gist automatically, and polls `origin/main` every 20 seconds (`AUTO_UPDATE=1`)

---

## Architecture: Fixed Frontend + Rotating Tunnel via Gist Discovery

```text
Phone (Termux)                             GitHub Gist (Fixed ID)            Users (Fixed Frontend)
──────────────                             ──────────────────────            ──────────────────────
./start.sh
  ├─► server.py (:8080)
  └─► cloudflared (*.trycloudflare.com)
        │
        └─► supervisor.py + discovery.py ─► updates pocketnode.json ◄─────── public/api.js reads Gist ID
                                            (DISCOVERY_GIST_ID)              from public/config.js, then
                                                                             connects directly to phone
```

Because free Cloudflare Quick Tunnels (`*.trycloudflare.com`) generate a new domain on every restart, **GitHub Gist Auto-Discovery** lets users always open **one fixed URL** (for example `https://mobile-server-1-rb49.onrender.com`) without sharing new links every time the phone restarts.

---

## Quick Setup

### 1. Deploy the Static Frontend (Render or Vercel)
- **Render**: Create a Static Site using `render.yaml` with **Publish Directory** set to `public`.
- **Vercel**: Deploy with `vercel.json` (`outputDirectory: public`).
- Set your public `DISCOVERY_GIST_ID` in `public/config.js` (safe — public Gist ID only, **never** put tokens in `public/config.js` or Render) or in Render's `DISCOVERY_GIST_ID` environment variable.

### 2. Create Your Public Gist & GitHub Token (One-Time)
1. **Public Gist (`DISCOVERY_GIST_ID`)**:
   - Open `https://gist.github.com` → filename `pocketnode.json` → content `{}` → **Create public gist**.
   - Copy the 32-character hex ID at the end of the Gist URL.
2. **GitHub Classic Token (`GITHUB_GIST_TOKEN`)**:
   - Open `https://github.com/settings/tokens` → **Generate new token (classic)**.
   - Set Expiration (for example **No expiration**), check **`gist`** *(and optionally `public_repo`/`repo` if you also want Admin Console's "Publish to Users" to update `public/config.js` via GitHub API)*.
   - Copy the `ghp_...` token.

> **Security:** Keep `.env` strictly local on your phone/PC (`.env` is in `.gitignore`). **Never** commit `.env`, `GITHUB_GIST_TOKEN`, `MEDIA_PASS`, or `SESSION_SECRET` to GitHub.

### 3. Setup & Run on Mobile (Termux)

1. **Install packages in Termux** (once):
   ```bash
   pkg update && pkg upgrade -y
   pkg install -y python git tmux cloudflared
   termux-setup-storage
   ```
   *(Optional: `pkg install -y ffmpeg` for MKV/HEVC browser transcoding, or `pkg install -y openssh` if using `TUNNEL_MODE=localhost.run`.)*

2. **Clone or pull latest code**:
   ```bash
   cd ~/mobile-server
   git pull --ff-only origin main
   chmod +x start.sh
   ```

3. **Create `.env` on the phone** (`nano ~/mobile-server/.env`):
   ```env
   HOST=0.0.0.0
   PORT=8080

   MEDIA_USER=admin
   MEDIA_PASS=change-this-password
   ALLOW_REGISTRATION=1

   MEDIA_DIR=/data/data/com.termux/files/home/storage/shared/PocketNode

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
   Verify every `KEY=VALUE` is on its own single line with `cat ~/mobile-server/.env`.

4. **Start inside `tmux`**:
   ```bash
   cd ~/mobile-server
   tmux new -s server
   ./start.sh
   ```
   - Press `Ctrl+B`, then `D` to detach while keeping the server running.
   - Run `tmux attach -t server` anytime to view live logs.
   - Wait for `[Discovery] Published active URL to Gist (...)` in the output, then open your Render URL from any device.

---

## Offline / No-Internet Control & Streaming

PocketNode contains **zero external CDNs, fonts, or scripts**, and `public/api.js` automatically prioritizes the local backend whenever accessed directly on the phone's IP or `localhost`:

- **On the same phone:** `http://127.0.0.1:8080` (Admin Console: `/admin`, Offline Guide: `/admin-guide`)
- **Over Mobile Hotspot or local Wi-Fi (0 internet needed):**
  1. Find the phone's IP in Termux: `ip -4 addr show wlan0 | grep inet` (or `ifconfig`)
  2. Open `http://<phone-ip>:8080` from any laptop, phone, or TV on the same network.
- **Optional pure-offline `.env` flags:** Set `TUNNEL_MODE=off` and `AUTO_UPDATE=0` when running exclusively offline (though even with `auto`, `server.py` stays online locally without internet).

For complete admin controls, `tmux` commands, Root Data Manager usage, and offline instructions, see **[ADMIN_GUIDE.md](ADMIN_GUIDE.md)** or open **`/admin-guide`** in your browser.

---

## Optional: True Fixed Backend Domain (Cloudflare Named Tunnel)

If you own a custom domain on Cloudflare DNS and want a fixed backend domain without `*.trycloudflare.com`:
1. Create a free Tunnel in **Cloudflare Zero Trust → Networks → Tunnels** pointing a hostname (e.g. `media.yourdomain.com`) to `http://127.0.0.1:8080`.
2. Paste the tunnel token into `CLOUDFLARED_TUNNEL_TOKEN=` in `.env`.
3. Set `BACKEND_URL` in `public/config.js` (or Render Environment) to `https://media.yourdomain.com`.

---

## Troubleshooting

- **Gist not updating on startup:** Confirm `DISCOVERY_GIST_ID` and `GITHUB_GIST_TOKEN` are set on the **phone's** `.env`, the Gist is **Public**, and the filename inside it is `pocketnode.json`.
- **Render shows "Server not connected":** Confirm `public/config.js` (or Render Environment) has the exact same `DISCOVERY_GIST_ID` and Render finished redeploying after pushing.
- **`AUTO_PUSH_CONFIG` or `GITHUB_REPO` misbehaving on phone:** Run `cat ~/mobile-server/.env` and verify no two lines were joined together when pasting in `nano`.
- **`git pull` fails on phone:** Run `git checkout -- public/config.js && git pull --ff-only origin main`.
- **Offline LAN page says Offline:** Confirm you opened `http://<phone-ip>:8080` (HTTP, not HTTPS) and `./start.sh` is running.
