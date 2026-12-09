# PocketNode — Mobile Media Server Template (Termux + Offline LAN)

A lightweight, zero-dependency private **Media Vault** and **Admin Console** designed to run on an Android phone in **Termux**—using your phone's storage to store and stream movies, photos, and files:
- **Public Access (Free):** Static frontend (Render or Vercel) + your own GitHub Gist Auto-Discovery + Cloudflare Quick Tunnel (`*.trycloudflare.com`) or `localhost.run`
- **100% Offline / No-Internet Mode:** Localhost, Wi-Fi LAN, or Mobile Hotspot (`http://<phone-ip>:8080`) with offline PWA shell (`public/sw.js`) and built-in **Offline Admin Guide** (`/admin-guide` and [ADMIN_GUIDE.md](ADMIN_GUIDE.md))

---

## Features

- **Landing Page (`/`)**: Live status check, button-only portal access to User Vault & Admin Console, and server connect / Gist auto-discovery
- **Protected Media Vault (`/vault`)**:
  - Cookie & Bearer-token authentication (`users.db` + admin credentials configured locally)
  - Video streaming with HTTP `206 Partial Content` seeking and optional FFmpeg transcoding (`/stream/`)
  - Photo gallery grid & lightbox preview, chunked multi-file uploads, folder management, and disk meter
- **Admin Console (`/admin`) & Root Data Manager (`/admin-root`)**:
  - Live 5-second dashboard, Desk Panel (`D` key), account role management, and backend URL publishing
  - Full file CRUD across **Mobile Root** (`/storage/emulated/0` on Android) and **Media Root** (`MEDIA_DIR`)
- **Offline Admin Guide (`/admin-guide` & [ADMIN_GUIDE.md](ADMIN_GUIDE.md))**:
  - Works completely without internet directly from the phone server or cached PWA shell
- **Process Supervisor (`supervisor.py`)**:
  - Manages `server.py` + optional local PocketBase (`127.0.0.1:8090`) + tunnel, publishes rotating tunnel URLs to your own Gist, and auto-pulls updates from your own fork (`AUTO_UPDATE=1`)

---

## Using This Repository as a Template / Fork

> **Important Security Notice:** Do **not** commit `.env`, API tokens, passwords, `SESSION_SECRET`, or your live `DISCOVERY_GIST_ID` into a public repository. Keep all instance configuration strictly inside **Render/Vercel Environment Variables** and your **phone's local `.env`**.

### 1. Fork & Deploy Your Own Static Frontend
1. Fork or use this repository on your own GitHub account.
2. Leave [public/config.js](public/config.js) empty (`BACKEND_URL: ""`, `DISCOVERY_GIST_ID: ""`) in Git so no personal server address is ever committed.
3. Deploy the `public/` folder as a Static Site on **Render** (`render.yaml`) or **Vercel** (`vercel.json`).

### 2. Set Up Your Own Gist Discovery (Optional, for Fixed Public Frontend URL)
1. Create your own **Public Gist** at `https://gist.github.com` named `pocketnode.json` with `{}` inside, and copy its Gist ID.
2. In **Render Dashboard → Environment** for your static site, set `DISCOVERY_GIST_ID` to your Gist ID and redeploy (`render.yaml` injects it during build without committing it to Git).
3. Create a personal **GitHub Classic Token** (`https://github.com/settings/tokens`) with only the **`gist`** scope so your phone can update that Gist automatically.

### 3. Install & Configure on Your Phone (Termux)

1. **Install packages in Termux** (once):
   ```bash
   pkg update && pkg upgrade -y
   pkg install -y python git tmux cloudflared
   termux-setup-storage
   ```
   *(Optional: `pkg install -y ffmpeg` for MKV/HEVC transcoding, or `pkg install -y openssh` for `TUNNEL_MODE=localhost.run`.)*

2. **Clone your fork & prepare local config**:
   ```bash
   git clone https://github.com/<your-username>/<your-repo>.git ~/mobile-server
   cd ~/mobile-server
   chmod +x start.sh
   cp .env.example .env
   nano .env
   ```
   Customize your local `.env` using the template in [`.env.example`](.env.example) (never commit `.env` to Git):
   - Set a strong `MEDIA_PASS` and set `ALLOW_REGISTRATION=0` if you do not want public sign-ups.
   - Set `CORS_ORIGINS` and `FRONTEND_URL` to **your own** Render/Vercel URL.
   - Set **your own** `DISCOVERY_GIST_ID` and `GITHUB_GIST_TOKEN`.

3. **Start inside `tmux`**:
   ```bash
   cd ~/mobile-server
   tmux new -s server
   ./start.sh
   ```
   - Press `Ctrl+B`, then `D` to detach while keeping the server running.
   - Run `tmux attach -t server` anytime to view logs.

---

## Security Best Practices for Your Instance

- **Keep `.env` and `*.db` untracked:** Both are ignored in [`.gitignore`](.gitignore). Never force-add them or paste secrets into documentation.
- **Keep `DISCOVERY_GIST_ID` in Render Environment Variables:** Avoid hardcoding your Gist ID inside [public/config.js](public/config.js) if your repository is public.
- **Lock registration (`ALLOW_REGISTRATION=0`):** Recommended unless you intentionally want visitors to register new accounts.
- **Restrict `CORS_ORIGINS`:** Set `CORS_ORIGINS` to your exact frontend origin instead of `*` once deployed.
- **Scope tokens minimally:** Give `GITHUB_GIST_TOKEN` only the `gist` scope so it cannot modify repositories.
- **Protect `ADMIN_ROOT_DIR`:** By default on Android, `/admin-root` exposes `/storage/emulated/0` to authenticated admins—protect `MEDIA_PASS` with a strong password or set `ADMIN_ROOT_DIR` to a dedicated folder.

---

## Offline / No-Internet Control & Streaming

PocketNode has zero external CDNs or fonts, and `public/api.js` automatically prioritizes the local backend when accessed on `localhost` or your phone's LAN IP:

- **Same phone:** `http://127.0.0.1:8080` (Offline Admin Guide: `http://127.0.0.1:8080/admin-guide`)
- **Local Wi-Fi / Mobile Hotspot (0 internet):**
  1. Find the phone's IP in Termux: `ip -4 addr show wlan0 | grep inet` (or `ifconfig`)
  2. Open `http://<phone-ip>:8080` from any device on the same network.

For full Termux, `tmux`, Admin Console, and offline usage instructions, see **[ADMIN_GUIDE.md](ADMIN_GUIDE.md)** or `/admin-guide`.

---

## Optional: PocketBase Vector Database (Free & Offline-Capable)

By default, PocketNode stores vector search records in local SQLite (`vectors.db`). You can switch `vector_db.py` to **PocketBase** (with automatic SQLite fallback):

1. Download the PocketBase ARM64 Linux release into `~/mobile-server/bin/pocketbase` (or `$PREFIX/bin/pocketbase`) and make it executable (`chmod +x ~/mobile-server/bin/pocketbase`).
2. In your local `.env`, set `POCKETBASE_URL=http://127.0.0.1:8090`, `POCKETBASE_AUTO_START=1`, `POCKETBASE_ADMIN_EMAIL`, and `POCKETBASE_ADMIN_PASSWORD`.
3. Start `./start.sh` — `supervisor.py` keeps PocketBase bound strictly to `127.0.0.1:8090` (never exposed publicly), syncs the superuser, and `vector_db.py` auto-creates the locked `documents` collection.
4. *(Optional)* Migrate existing `vectors.db` records by running `python3 migrate_vectors_to_pb.py`.

---

## Troubleshooting

- **Render shows "Server not connected":** Confirm `DISCOVERY_GIST_ID` is set in Render's Environment Variables (and redeployed), and matches the `DISCOVERY_GIST_ID` in your phone's local `.env`.
- **`git pull` fails on phone:** Run `git checkout -- public/config.js && git pull --ff-only origin main`.
- **Offline LAN page says Offline:** Open `http://<phone-ip>:8080` (HTTP, not HTTPS) and verify `./start.sh` is running.
