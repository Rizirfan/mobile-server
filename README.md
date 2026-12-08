# PocketNode — Termux + Free Cloudflare / SSH Mobile Media Server

A lightweight, zero-dependency landing page and private **Media Vault** designed to run on an Android phone in **Termux**—using your phone's storage to save and stream movies, photos, and files, with **100% free** resources (Render Static Site + Cloudflare Quick Tunnel or `localhost.run`, no ngrok or credit card needed).

## Features

- **Landing Page (`/`)**: Live uptime, architecture, build commit, and free storage readout
- **Auto-Deploy from Git (`supervisor.py`)**: Checks `origin/main` every 20 seconds, pulls new commits automatically (`git pull --ff-only`), and restarts the server cleanly without losing your `tmux` session or `.env`
- **Protected Media Vault (`/vault`)**:
  - Cookie-authenticated login (auto-generates `.env` credentials on first run if missing)
  - Movie streaming with HTTP `206 Partial Content` byte-range seeking
  - Photo gallery grid & lightbox preview
  - Chunked streaming file uploads directly to phone storage (low RAM usage)
  - Folder creation, deletion, and phone disk-usage meter

## Architecture: Render Frontend + Mobile Backend

You can host the static UI (`public/`) on **Render** and run the Python backend (`server.py`) on your **Android phone in Termux**:

### 1. Deploy the Frontend on Render
- Push this repo to GitHub and create a **Static Site** (or Blueprint using `render.yaml`) on Render with **Publish Directory** set to `public` (no build command needed unless you want to prefill `BACKEND_URL`).
- Optional: set `BACKEND_URL` in Render's environment variables (e.g. `https://your-phone.ngrok-free.dev`) if you have a fixed tunnel domain, **or** leave it blank and paste your mobile backend URL right on the Render home page (or open `https://your-app.onrender.com/?backend=https://your-tunnel-url`).

### 2. Start the Backend on Mobile (Termux)

1. **Install free packages in Termux** (once):
   ```bash
   pkg update && pkg upgrade -y
   pkg install -y python git tmux cloudflared
   termux-setup-storage
   ```
   *(Optional: `pkg install -y ffmpeg` for browser transcoding of MKV/HEVC, or `pkg install -y openssh` if you prefer `TUNNEL_MODE=localhost.run` instead of `cloudflared`.)*

2. **Pull latest updates & make `start.sh` executable**:
   ```bash
   cd ~/mobile-server
   git pull
   chmod +x start.sh
   ```

3. **Configure storage path, password, and optional Render URL**:
   ```bash
   cp .env.example .env
   nano .env
   ```
   Set `MEDIA_PASS` to your own password, `MEDIA_DIR` to where you want movies/photos stored (for example `/data/data/com.termux/files/home/storage/shared/PocketNode`), and optionally `FRONTEND_URL=https://your-app.onrender.com`.

4. **Start backend + free HTTPS tunnel in one command** (inside `tmux`):
   ```bash
   tmux new -s server
   ./start.sh
   ```
   `supervisor.py` automatically launches `server.py` **and** a free Cloudflare Quick Tunnel (`*.trycloudflare.com` — no account, no bandwidth cap) and prints your live Backend URL and Render link right in Termux.

   *(Alternative free SSH tunnel with zero Cloudflare binary: set `TUNNEL_MODE=localhost.run` in `.env` and run `./start.sh`, or run `ssh -R 80:localhost:8080 nokey@localhost.run` in a second `tmux` window.)*

> **Tip for big movies:** For maximum LAN speed at home, open `http://<phone-wifi-ip>:8080/vault.html` on your local Wi-Fi.
