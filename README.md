# PocketNode — Termux + ngrok / Cloudflare Mobile Media Server

A lightweight, zero-dependency landing page and private **Media Vault** designed to run on an Android phone in **Termux**—using your phone's storage to save and stream movies, photos, and files.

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

1. **Grant Termux access to Android shared storage** (run once on the phone and tap **Allow**):
   ```bash
   termux-setup-storage
   ```

2. **Pull latest updates & make `start.sh` executable**:
   ```bash
   cd ~/mobile-server
   git pull
   chmod +x start.sh
   ```

3. **Configure storage path & password**:
   ```bash
   cp .env.example .env
   nano .env
   ```
   Set `MEDIA_PASS` to your own password and `MEDIA_DIR` to where you want movies/photos stored (for example `/data/data/com.termux/files/home/storage/shared/PocketNode` or `/data/data/com.termux/files/home/storage/movies`).

4. **Start the server** (in `tmux`):
   ```bash
   tmux new -s server
   ./start.sh
   ```

5. **Expose via ngrok or Cloudflare Tunnel** (in a second `tmux` window):
   ```bash
   termux-chroot ngrok http --url=<your-domain>.ngrok-free.dev 8080
   ```
   Or using Cloudflare Quick Tunnel (no account required):
   ```bash
   cloudflared tunnel --url http://localhost:8080
   ```
   Paste the resulting `https://...` URL into the **Mobile Backend URL** box on your Render frontend. Once `./start.sh` is running on the phone, Render automatically flips to **Online**.
   *(Optional)* Set `CORS_ORIGINS=https://your-app.onrender.com` in `.env` on your phone to restrict cross-origin access to your Render site only.

> **Tip for big movies:** For full-speed, zero-data-cap streaming at home, open `http://192.168.0.6:8080/vault` on your local Wi-Fi. Free ngrok plans have monthly bandwidth limits.
