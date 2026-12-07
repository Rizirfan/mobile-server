# PocketNode — Termux + Cloudflare Mobile Server

A lightweight, zero-dependency landing page and status server designed to run on an Android phone inside **Termux** and expose over HTTPS with **Cloudflare Tunnel (`cloudflared`)**.

## Project Structure

- `public/index.html` & `public/styles.css` — Landing page with live server status telemetry
- `server.py` — Python 3 HTTP server serving strictly from `public/` plus `/health` and `/api/status`
- `start.sh` — Termux launcher (acquires wake-lock if available and starts `server.py`)

## Run on Termux (Phone)

1. Install required packages in Termux:
   ```bash
   pkg update && pkg upgrade -y
   pkg install git python cloudflared tmux -y
   ```

2. Clone this repository:
   ```bash
   git clone <YOUR_REPO_URL> mobile-server
   cd mobile-server
   chmod +x start.sh
   ```

3. Start the server (inside `tmux` so it stays running after closing SSH):
   ```bash
   tmux new -s server
   ./start.sh
   ```

4. In another `tmux` window (`Ctrl+b` then `c`), start Cloudflare Tunnel:
   - **Quick test URL:**
     ```bash
     cloudflared tunnel --url http://localhost:8080
     ```
   - **Permanent custom domain (with tunnel token):**
     ```bash
     cloudflared tunnel run --token <YOUR_TUNNEL_TOKEN>
     ```
