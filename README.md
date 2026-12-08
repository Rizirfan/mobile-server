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
- Push this repo to GitHub and create a **Static Site** (or Blueprint using `render.yaml`) on Render with **Publish Directory** set to `public`. The default build writes `config.js` only when `BACKEND_URL` / `DISCOVERY_GIST_ID` env vars are set.
- This Render deployment is **static only** — `/api/*` returns `404`. The browser talks directly to the Python backend on your phone, so the admin console still works from the Render URL.
- Leave `BACKEND_URL` blank when you want the admin console to manage the address. Add `DISCOVERY_GIST_ID` in Render only if you use Gist discovery (see step 3).
- Quick setup: open `https://mobile-server-1-rb49.onrender.com/?backend=https://your-tunnel-url` to connect one browser immediately.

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
   Set `MEDIA_PASS` to your own password, `MEDIA_DIR` to where you want movies/photos stored (for example `/data/data/com.termux/files/home/storage/shared/PocketNode`), and `FRONTEND_URL=https://mobile-server-1-rb49.onrender.com`. For strict CORS lock-down, also set `CORS_ORIGINS=https://mobile-server-1-rb49.onrender.com`.

4. **Start backend + free HTTPS tunnel in one command** (inside `tmux`):
   ```bash
   tmux new -s server
   ./start.sh
   ```
   `supervisor.py` automatically launches `server.py` **and** a free Cloudflare Quick Tunnel (`*.trycloudflare.com` — no account, no bandwidth cap) and prints your live Backend URL and Render link right in Termux.

   *(Alternative free SSH tunnel with zero Cloudflare binary: set `TUNNEL_MODE=localhost.run` in `.env` and run `./start.sh`, or run `ssh -R 80:localhost:8080 nokey@localhost.run` in a second `tmux` window.)*

### 3. Connect public users from the Admin Console

1. Open `https://mobile-server-1-rb49.onrender.com/admin-login.html` on any device.
2. If the page asks for a **Mobile Backend URL**, paste the current `https://*.trycloudflare.com` address printed by `./start.sh`, then sign in as admin.
3. In **Admin Console → Mobile Server Address**, paste the same URL and click **Publish to Users**.

**Publish tries, in order:**

| Channel | Setup | Result |
| --- | --- | --- |
| **GitHub Gist** | `DISCOVERY_GIST_ID` + `GITHUB_GIST_TOKEN` on the phone, and the same Gist ID in Render `config.js` / env | URL changes reach users instantly, no redeploy |
| **GitHub repo API** | `GITHUB_REPO_TOKEN` (classic token with `repo` scope) on the phone | Updates `public/config.js` in GitHub; Render redeploys automatically |
| **Git push** | A push-capable git remote on the phone (`AUTO_PUSH_CONFIG=1`) | Commits `public/config.js`; Render redeploys automatically |
| **Direct link** | No setup | **Copy User Link** creates `?backend=...`; share it with users |

`GITHUB_GIST_TOKEN` is reused for repository publishing when `GITHUB_REPO_TOKEN` is empty. By default the repo and branch are detected from `origin` and the current branch; override with `GITHUB_REPO`, `GITHUB_BRANCH`, and `GITHUB_CONFIG_PATH`.

> **Why users see "Server not connected":** a static Render site cannot read your phone's files. At least one channel above must publish the current tunnel URL. The easiest permanent setup is a Gist: create a public Gist, put its ID in `DISCOVERY_GIST_ID` on the phone **and** in Render, add a GitHub token to `GITHUB_GIST_TOKEN`, then click **Publish to Users** once.

**Recommended `.env` on the phone:**
```env
FRONTEND_URL=https://mobile-server-1-rb49.onrender.com
CORS_ORIGINS=https://mobile-server-1-rb49.onrender.com
DISCOVERY_GIST_ID=your_public_gist_id
GITHUB_GIST_TOKEN=github_pat_with_gist_and_repo_scope
GITHUB_REPO_TOKEN=github_pat_with_repo_contents_write
```

### 4. Public users can connect without a shared link

Browsers, chat apps, and link scanners sometimes flag `*.trycloudflare.com` addresses as **dangerous** because they are short-lived tunnels. Users do **not** need to open that link. They can connect from the site itself:

1. Open `https://mobile-server-1-rb49.onrender.com` (no `?backend=` suffix).
2. Click **Connect to a server** and paste the server address or code from the admin.
3. The same **Server address or code** field appears on the sign-in page whenever no server is configured yet.

The field accepts any of these:

- A full address: `https://xxxx.trycloudflare.com`
- A bare host: `xxxx.trycloudflare.com`
- The complete link the admin copied: the `?backend=` or `?gist=` value is extracted automatically
- A discovery/Gist code: `0123456789abcdef0123456789abcdef`

The site checks `/api/status` before saving, so users immediately see whether the server is reachable. The safest long-term setup is a public Gist: once `DISCOVERY_GIST_ID` is configured, share a short `?gist=<id>` link or just the code, and no `trycloudflare.com` domain appears in the message at all.

### Troubleshooting

- **A browser or chat app warns that the shared link is dangerous:** the warning comes from the `trycloudflare.com` host, not PocketNode. Share the **server address** or a **Gist code** instead and tell users to use **Connect to a server**. The `?gist=` link avoids the warning entirely.
- **Admin sign-in works but Publish says "Saved address — share the user link":** no remote channel is configured or the GitHub token lacks permission. Share the copied `?backend=` link, then add `GITHUB_REPO_TOKEN` for automatic publishing.
- **Users still show Offline after Publish:** wait for Render to finish the redeploy, then reload. If you only configured a Gist, share the admin's `?gist=...` link once so browsers learn the Gist ID.
- **Admin console opens but cannot reach the backend:** confirm `./start.sh` is still running, the tunnel URL is current, and `CORS_ORIGINS` allows the Render origin.

> **Tip for big movies:** For maximum LAN speed at home, open `http://<phone-wifi-ip>:8080/vault.html` on your local Wi-Fi.
