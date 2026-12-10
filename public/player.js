/**
 * Unified Audio & Video player for PocketNode Media Vault.
 * - Icons: Lucide outline (vendored inline, no CDN — offline safe).
 * - Video: responsive cinema layout for mobile portrait, mobile landscape,
 *   tablet and desktop. Keeps the existing playback logic + controls.
 * - Audio: redesigned "Now Playing" card + collapsible track list / playlist.
 *
 * Public API (unchanged so vault.js needs no logic changes beyond passing
 * an optional playlist):
 *   window.PocketPlayer.createVideoPlayer(container, file, capabilities, options)
 *   window.PocketPlayer.createAudioPlayer(container, file, options)
 */
(function () {
  const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
  const FIT_MODES = [
    { id: "contain", label: "Fit" },
    { id: "cover", label: "Fill" },
    { id: "fill", label: "Stretch" },
  ];

  /* Lucide outline icon geometry (24x24 viewBox). */
  const LUCIDE = {
    play: `<polygon points="6 3 20 12 6 21 6 3"/>`,
    pause: `<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>`,
    back10: `<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><text x="11.5" y="15.5" text-anchor="middle" font-size="6.5" font-weight="700" stroke="none" fill="currentColor">10</text>`,
    fwd10: `<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><text x="12.5" y="15.5" text-anchor="middle" font-size="6.5" font-weight="700" stroke="none" fill="currentColor">10</text>`,
    volume: `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>`,
    volumeX: `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>`,
    repeat: `<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>`,
    repeat1: `<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/><path d="M11 10h1v4"/>`,
    maximize: `<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>`,
    minimize: `<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>`,
    pip: `<path d="M21 9V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4"/><rect x="15" y="13" width="6" height="4" rx="1"/>`,
    fit: `<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>`,
    chevronDown: `<polyline points="6 9 12 15 18 9"/>`,
    more: `<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>`,
    listMusic: `<path d="M21 15V6"/><path d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"/><path d="M12 12H3"/><path d="M16 6H3"/><path d="M12 18H3"/>`,
    music: `<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>`,
    heart: `<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>`,
    shuffle: `<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.6-8.6c.8-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.5 2.1"/><path d="M22 18h-5.9c-1.3 0-2.5-.6-3.3-1.7l-.7-.9"/><path d="m18 14 4 4-4 4"/>`,
    skipBack: `<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/>`,
    skipForward: `<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>`,
    subtitles: `<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15h4"/><path d="M15 15h2"/><path d="M7 11h2"/><path d="M13 11h4"/>`,
    settings: `<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z"/><circle cx="12" cy="12" r="3"/>`,
    x: `<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>`,
  };

  function icon(name, size = 20) {
    return `<svg class="pn-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LUCIDE[name] || ""}</svg>`;
  }

  function el(tag, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    return node;
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
    const ss = String(r).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function formatBytes(bytes) {
    if (!bytes) return "";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
  }

  function fileExtensionLabel(name) {
    const idx = String(name || "").lastIndexOf(".");
    if (idx <= 0 || idx === name.length - 1) return "MEDIA";
    return name.slice(idx + 1).toUpperCase().slice(0, 6);
  }

  /** Best-effort "Artist - Title" split from a filename. */
  function parseTrackName(name) {
    const base = String(name || "").replace(/\.[^.]+$/, "");
    const parts = base.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) {
      return { artist: parts[0].trim(), title: parts.slice(1).join(" - ").trim() };
    }
    const tidy = base.replace(/[_]+/g, " ").trim();
    return { artist: "", title: tidy || String(name || "") };
  }

  function folderLabel(path) {
    const parts = String(path || "").split("/").filter(Boolean);
    return parts.length > 1 ? parts[parts.length - 2] : "";
  }

  function buildSeekBar() {
    const seekWrap = el("div", "player-seek-wrap");
    const seekTrack = el("div", "player-seek-track");
    const seekBuffered = el("div", "player-seek-buffered");
    const seekFill = el("div", "player-seek-fill");
    const seekThumb = el("div", "player-seek-thumb");
    const seekInput = document.createElement("input");
    seekInput.type = "range";
    seekInput.className = "player-seek-input";
    seekInput.min = "0";
    seekInput.max = "1000";
    seekInput.value = "0";
    seekInput.setAttribute("aria-label", "Seek playback");
    seekTrack.append(seekBuffered, seekFill, seekThumb);
    seekWrap.append(seekTrack, seekInput);
    return { seekWrap, seekBuffered, seekFill, seekThumb, seekInput };
  }

  function makeBtn(cls, label, html = "", title = "") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = cls;
    if (title) btn.title = title;
    if (label) btn.setAttribute("aria-label", label);
    if (html) btn.innerHTML = html;
    return btn;
  }

  function makeVolumeControl() {
    const volWrap = el("div", "player-vol-wrap");
    const muteBtn = makeBtn("player-btn", "Toggle mute", icon("volume", 18), "Mute (M)");
    const volSlider = document.createElement("input");
    volSlider.type = "range";
    volSlider.className = "player-vol-slider";
    volSlider.min = "0";
    volSlider.max = "1";
    volSlider.step = "0.05";
    volSlider.setAttribute("aria-label", "Volume");
    volWrap.append(muteBtn, volSlider);
    return { volWrap, muteBtn, volSlider };
  }

  function createHintFlasher(hintEl) {
    let hintTimer = null;
    return {
      flash(text) {
        hintEl.textContent = text;
        hintEl.hidden = false;
        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => {
          hintEl.hidden = true;
        }, 700);
      },
      clear() {
        clearTimeout(hintTimer);
      },
    };
  }

  function buildErrorCard(errorOverlay, file, reason, code, { isVideo = false, hasFfmpeg = false } = {}) {
    const fullStreamUrl = new URL(file.url, window.location.origin).href;
    errorOverlay.innerHTML = "";

    const titleEl = document.createElement("strong");
    titleEl.textContent = `Cannot play ${file.name}`;

    const reasonEl = document.createElement("span");
    reasonEl.textContent = `${reason}${code ? ` (code ${code})` : ""}`;

    const actionsEl = el("div", "player-error-actions");

    const dlEl = document.createElement("a");
    dlEl.className = "btn primary small";
    dlEl.href =
      file.downloadUrl ||
      (window.PocketAPI ? window.PocketAPI.mediaUrl(file.url, { download: "1" }) : `${file.url}?download=1`);
    dlEl.setAttribute("download", "");
    dlEl.textContent = "Download";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn secondary small";
    copyBtn.textContent = "Copy Stream Link";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(fullStreamUrl);
        copyBtn.textContent = "Copied!";
      } catch {
        copyBtn.textContent = fullStreamUrl;
      }
    });

    actionsEl.append(dlEl, copyBtn);
    errorOverlay.append(titleEl, reasonEl, actionsEl);

    if (isVideo && !hasFfmpeg) {
      const tipEl = document.createElement("small");
      tipEl.innerHTML = "Install <code>ffmpeg</code> in Termux (<code>pkg install ffmpeg</code>) to stream MKV/AVI/HEVC in browser.";
      errorOverlay.appendChild(tipEl);
    }

    errorOverlay.hidden = false;
  }

  function createMediaSession({
    media,
    stage,
    file,
    posKey,
    seekUI,
    timeEl,
    playBtn,
    backBtn,
    fwdBtn,
    muteBtn,
    volSlider,
    speedBtn,
    repeatBtn,
    onHint,
    onActivity,
    onEnded,
    extraKeyHandler,
  }) {
    const savedVol = Number.parseFloat(localStorage.getItem("pn_vid_vol") ?? "1");
    const savedMuted = localStorage.getItem("pn_vid_muted") === "1";
    let speedIdx = Math.max(0, SPEEDS.indexOf(Number.parseFloat(localStorage.getItem("pn_vid_speed") ?? "1")));
    let looping = localStorage.getItem("pn_media_loop") === "1";
    let scrubbing = false;
    let lastSaveAt = 0;

    media.src = file.url;
    media.preload = "metadata";
    media.autoplay = true;
    media.loop = looping;
    media.volume = Number.isFinite(savedVol) ? Math.min(1, Math.max(0, savedVol)) : 1;
    media.muted = savedMuted;
    media.playbackRate = SPEEDS[speedIdx];

    speedBtn.textContent = `${SPEEDS[speedIdx]}x`;
    repeatBtn.classList.toggle("is-active", looping);
    repeatBtn.setAttribute("aria-pressed", String(looping));

    function updateVolumeUi() {
      const muted = media.muted || media.volume === 0;
      muteBtn.innerHTML = icon(muted ? "volumeX" : "volume", 18);
      volSlider.value = String(muted ? 0 : media.volume);
    }

    function updatePlayUi() {
      const playing = !media.paused && !media.ended;
      playBtn.innerHTML = icon(playing ? "pause" : "play", playBtn.dataset.iconSize ? Number(playBtn.dataset.iconSize) : 20);
      playBtn.setAttribute("aria-label", playing ? "Pause" : "Play");
      stage.classList.toggle("is-playing", playing);
      if (typeof onActivity === "function") onActivity();
    }

    function updateProgressUi() {
      const dur = media.duration || 0;
      const cur = media.currentTime || 0;
      timeEl.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
      if (!scrubbing && dur > 0) {
        const pct = Math.min(100, Math.max(0, (cur / dur) * 100));
        seekUI.seekInput.value = String(Math.round(pct * 10));
        seekUI.seekFill.style.width = `${pct}%`;
        seekUI.seekThumb.style.left = `${pct}%`;
      }
      if (dur > 0 && media.buffered.length > 0) {
        const bufEnd = media.buffered.end(media.buffered.length - 1);
        seekUI.seekBuffered.style.width = `${Math.min(100, (bufEnd / dur) * 100)}%`;
      }
    }

    function togglePlay() {
      if (media.paused || media.ended) {
        media.play().catch(() => {});
      } else {
        media.pause();
      }
    }

    function seekBy(delta) {
      if (!Number.isFinite(media.duration)) return;
      media.currentTime = Math.max(0, Math.min(media.duration, media.currentTime + delta));
      if (typeof onHint === "function") onHint(delta > 0 ? `+${delta}s` : `${delta}s`);
      if (typeof onActivity === "function") onActivity();
    }

    function toggleLoop() {
      looping = !looping;
      media.loop = looping;
      localStorage.setItem("pn_media_loop", looping ? "1" : "0");
      repeatBtn.classList.toggle("is-active", looping);
      repeatBtn.setAttribute("aria-pressed", String(looping));
      repeatBtn.innerHTML = icon(looping ? "repeat1" : "repeat", 18);
      if (typeof onHint === "function") onHint(looping ? "Repeat: On" : "Repeat: Off");
      if (typeof onActivity === "function") onActivity();
    }

    function cycleSpeed() {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      media.playbackRate = SPEEDS[speedIdx];
      speedBtn.textContent = `${SPEEDS[speedIdx]}x`;
      localStorage.setItem("pn_vid_speed", String(SPEEDS[speedIdx]));
      if (typeof onHint === "function") onHint(`${SPEEDS[speedIdx]}x`);
      if (typeof onActivity === "function") onActivity();
    }

    function onLoadedMetadata() {
      const savedPos = Number.parseFloat(localStorage.getItem(posKey) || "0");
      if (Number.isFinite(savedPos) && savedPos > 3 && media.duration > 60 && savedPos < media.duration * 0.95) {
        media.currentTime = savedPos;
      }
      updateProgressUi();
    }

    function onTimeUpdate() {
      updateProgressUi();
      const now = Date.now();
      if (now - lastSaveAt > 2000 && Number.isFinite(media.duration) && media.duration > 60) {
        lastSaveAt = now;
        if (media.currentTime >= media.duration * 0.95) {
          localStorage.removeItem(posKey);
        } else {
          localStorage.setItem(posKey, String(Math.floor(media.currentTime)));
        }
      }
    }

    function handleEnded() {
      localStorage.removeItem(posKey);
      updatePlayUi();
      if (!looping && typeof onEnded === "function") {
        onEnded();
      }
    }

    function onKeyDown(e) {
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) && e.target !== seekUI.seekInput) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === " " || key === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft" || key === "j") {
        e.preventDefault();
        e.stopPropagation();
        seekBy(-10);
      } else if (e.key === "ArrowRight" || key === "l") {
        e.preventDefault();
        e.stopPropagation();
        seekBy(10);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        media.muted = false;
        media.volume = Math.min(1, Math.round((media.volume + 0.1) * 10) / 10);
        localStorage.setItem("pn_vid_vol", String(media.volume));
        localStorage.setItem("pn_vid_muted", "0");
        updateVolumeUi();
        if (typeof onHint === "function") onHint(`Vol ${Math.round(media.volume * 100)}%`);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        media.volume = Math.max(0, Math.round((media.volume - 0.1) * 10) / 10);
        localStorage.setItem("pn_vid_vol", String(media.volume));
        updateVolumeUi();
        if (typeof onHint === "function") onHint(`Vol ${Math.round(media.volume * 100)}%`);
      } else if (key === "m") {
        e.preventDefault();
        media.muted = !media.muted;
        localStorage.setItem("pn_vid_muted", media.muted ? "1" : "0");
        updateVolumeUi();
      } else if (key === "r") {
        e.preventDefault();
        toggleLoop();
      } else if (key === ">" || key === ".") {
        cycleSpeed();
      } else if (typeof extraKeyHandler === "function") {
        extraKeyHandler(e, key);
      }
    }

    media.addEventListener("loadedmetadata", onLoadedMetadata);
    media.addEventListener("timeupdate", onTimeUpdate);
    media.addEventListener("progress", updateProgressUi);
    media.addEventListener("play", updatePlayUi);
    media.addEventListener("pause", updatePlayUi);
    media.addEventListener("ended", handleEnded);
    media.addEventListener("waiting", () => stage.classList.add("is-buffering"));
    media.addEventListener("canplay", () => stage.classList.remove("is-buffering"));

    playBtn.addEventListener("click", togglePlay);
    backBtn.addEventListener("click", () => seekBy(-10));
    fwdBtn.addEventListener("click", () => seekBy(10));
    repeatBtn.addEventListener("click", toggleLoop);
    speedBtn.addEventListener("click", cycleSpeed);

    seekUI.seekInput.addEventListener("input", () => {
      scrubbing = true;
      const pct = Number(seekUI.seekInput.value) / 10;
      seekUI.seekFill.style.width = `${pct}%`;
      seekUI.seekThumb.style.left = `${pct}%`;
      if (Number.isFinite(media.duration)) {
        const previewSec = (pct / 100) * media.duration;
        timeEl.textContent = `${formatTime(previewSec)} / ${formatTime(media.duration)}`;
      }
    });

    seekUI.seekInput.addEventListener("change", () => {
      if (Number.isFinite(media.duration)) {
        media.currentTime = (Number(seekUI.seekInput.value) / 1000) * media.duration;
      }
      scrubbing = false;
    });

    muteBtn.addEventListener("click", () => {
      media.muted = !media.muted;
      localStorage.setItem("pn_vid_muted", media.muted ? "1" : "0");
      updateVolumeUi();
    });

    volSlider.addEventListener("input", () => {
      const val = Number.parseFloat(volSlider.value);
      media.volume = val;
      media.muted = val === 0;
      localStorage.setItem("pn_vid_vol", String(val));
      localStorage.setItem("pn_vid_muted", media.muted ? "1" : "0");
      updateVolumeUi();
    });

    updateVolumeUi();
    repeatBtn.innerHTML = icon(looping ? "repeat1" : "repeat", 18);
    document.addEventListener("keydown", onKeyDown, true);

    return {
      togglePlay,
      seekBy,
      cleanup() {
        document.removeEventListener("keydown", onKeyDown, true);
        media.pause();
        media.removeAttribute("src");
        media.load();
      },
    };
  }

  function createVideoPlayer(container, file, capabilities = {}, options = {}) {
    const savedFit = localStorage.getItem("pn_vid_fit") || "contain";
    let fitIdx = Math.max(0, FIT_MODES.findIndex((m) => m.id === savedFit));
    let triedTranscode = false;

    const stage = el("div", "player-stage");
    stage.tabIndex = 0;

    const video = document.createElement("video");
    video.className = "player-video";
    video.playsInline = true;
    video.style.objectFit = FIT_MODES[fitIdx].id;

    const centerBadge = document.createElement("button");
    centerBadge.type = "button";
    centerBadge.className = "player-center-btn";
    centerBadge.setAttribute("aria-label", "Play");
    centerBadge.innerHTML = icon("play", 30);

    const spinner = el("div", "player-spinner");
    spinner.setAttribute("aria-hidden", "true");

    const seekHint = el("div", "player-seek-hint");
    seekHint.hidden = true;

    const errorOverlay = el("div", "player-error");
    errorOverlay.hidden = true;

    const controls = el("div", "player-controls");

    const seekUI = buildSeekBar();

    const bar = el("div", "player-bar");

    const transport = el("div", "player-transport");
    const playBtn = makeBtn("player-btn player-play-btn", "Play", icon("play", 24));
    playBtn.dataset.iconSize = "24";
    const backBtn = makeBtn("player-btn", "Back 10 seconds", icon("back10", 20), "Back 10s (J / Left)");
    const fwdBtn = makeBtn("player-btn", "Forward 10 seconds", icon("fwd10", 20), "Forward 10s (L / Right)");

    const timeEl = el("span", "player-time");
    timeEl.textContent = "0:00 / 0:00";

    transport.append(backBtn, playBtn, fwdBtn);

    const times = el("div", "player-times");
    times.append(timeEl);

    const extras = el("div", "player-extras");

    const { volWrap, muteBtn, volSlider } = makeVolumeControl();
    const speedBtn = makeBtn("player-btn player-speed", "Playback speed", "", "Playback speed");
    const repeatBtn = makeBtn("player-btn", "Toggle repeat", icon("repeat", 18), "Repeat (R)");
    const fitBtn = makeBtn(
      "player-btn player-pill-btn",
      "Screen fit mode",
      `${icon("fit", 16)}<span>${FIT_MODES[fitIdx].label}</span>`,
      "Screen fit (V)"
    );
    const pipBtn = makeBtn("player-btn player-pip-btn", "Picture-in-Picture", icon("pip", 18), "Picture-in-Picture");
    if (!document.pictureInPictureEnabled) pipBtn.hidden = true;
    const fsBtn = makeBtn("player-btn", "Toggle fullscreen", icon("maximize", 18), "Fullscreen (F)");

    extras.append(volWrap, speedBtn, fitBtn, repeatBtn, pipBtn, fsBtn);

    bar.append(transport, extras);
    controls.append(seekUI.seekWrap, times, bar);
    stage.append(video, centerBadge, spinner, seekHint, errorOverlay, controls);
    container.appendChild(stage);

    let hideTimer = null;
    const hint = createHintFlasher(seekHint);
    let lastTapAt = 0;
    let lastTapSide = null;

    function showControls() {
      stage.classList.remove("controls-hidden");
      clearTimeout(hideTimer);
      if (!video.paused && !video.ended) {
        hideTimer = setTimeout(() => stage.classList.add("controls-hidden"), 2500);
      }
    }

    function flashHint(text) {
      hint.flash(text);
    }

    function cycleFitMode() {
      fitIdx = (fitIdx + 1) % FIT_MODES.length;
      const mode = FIT_MODES[fitIdx];
      video.style.objectFit = mode.id;
      localStorage.setItem("pn_vid_fit", mode.id);
      fitBtn.querySelector("span").textContent = mode.label;
      flashHint(mode.label);
      showControls();
    }

    function toggleFullscreen() {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (stage.requestFullscreen) {
        stage.requestFullscreen().catch(() => {
          if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
        });
      } else if (video.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
      }
    }

    const session = createMediaSession({
      media: video,
      stage,
      file,
      posKey: `pn_vid_pos:${file.path}`,
      seekUI,
      timeEl,
      playBtn,
      backBtn,
      fwdBtn,
      muteBtn,
      volSlider,
      speedBtn,
      repeatBtn,
      onHint: flashHint,
      onActivity: showControls,
      onEnded: options.onEnded,
      extraKeyHandler: (e, key) => {
        if (key === "f") {
          e.preventDefault();
          toggleFullscreen();
        } else if (key === "v" || key === "z") {
          e.preventDefault();
          cycleFitMode();
        }
      },
    });

    video.addEventListener("error", () => {
      if (!triedTranscode && capabilities.ffmpeg) {
        triedTranscode = true;
        flashHint("Transcoding…");
        video.src = window.PocketAPI
          ? window.PocketAPI.transcodeUrl(file.url)
          : file.url.replace(/^\/media\//, "/stream/");
        video.load();
        video.play().catch(() => {});
        return;
      }
      const code = video.error ? video.error.code : 0;
      const reason =
        code === 1 ? "Playback aborted" :
        code === 2 ? "Network error while streaming" :
        code === 3 ? "Video decode error (unsupported codec)" :
        code === 4 ? "Format or codec not supported by this browser" :
        "Playback failed";
      buildErrorCard(errorOverlay, file, reason, code, {
        isVideo: true,
        hasFfmpeg: Boolean(capabilities.ffmpeg),
      });
      controls.hidden = true;
      centerBadge.hidden = true;
    });

    video.addEventListener("click", (e) => {
      const now = Date.now();
      const rect = video.getBoundingClientRect();
      const side = e.clientX - rect.left < rect.width / 2 ? "left" : "right";
      if (now - lastTapAt < 280 && lastTapSide === side) {
        session.seekBy(side === "left" ? -10 : 10);
        lastTapAt = 0;
        return;
      }
      lastTapAt = now;
      lastTapSide = side;
      if (window.matchMedia("(hover: none)").matches) {
        if (stage.classList.contains("controls-hidden")) {
          showControls();
        } else {
          session.togglePlay();
        }
      } else {
        session.togglePlay();
      }
    });

    video.addEventListener("dblclick", (e) => {
      if (window.matchMedia("(hover: none)").matches) return;
      e.preventDefault();
      toggleFullscreen();
    });

    centerBadge.addEventListener("click", session.togglePlay);
    fitBtn.addEventListener("click", cycleFitMode);

    pipBtn.addEventListener("click", async () => {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else if (video.requestPictureInPicture) {
          await video.requestPictureInPicture();
        }
      } catch {
        // Ignore PiP rejection
      }
    });

    fsBtn.addEventListener("click", toggleFullscreen);

    const onFsChange = () => {
      const active = document.fullscreenElement === stage;
      fsBtn.innerHTML = icon(active ? "minimize" : "maximize", 18);
      showControls();
    };
    document.addEventListener("fullscreenchange", onFsChange);
    stage.addEventListener("mousemove", showControls);
    stage.addEventListener("touchstart", showControls, { passive: true });

    return {
      destroy() {
        clearTimeout(hideTimer);
        hint.clear();
        document.removeEventListener("fullscreenchange", onFsChange);
        if (document.fullscreenElement === stage) {
          document.exitFullscreen().catch(() => {});
        }
        session.cleanup();
      },
    };
  }

  /* Remembers the library scroll position across track changes (selecting a
     track rebuilds the player through options.onSelect). */
  let audioLibraryScrollTop = 0;

  function createAudioPlayer(container, file, options = {}) {
    const track = parseTrackName(file.name);
    const album = folderLabel(file.path);

    const playlist = Array.isArray(options.playlist) ? options.playlist.filter((f) => f && f.path) : [];
    const showLibrary = playlist.length > 1;

    const root = el("div", "audio-player");
    root.tabIndex = 0;
    if (!showLibrary) root.classList.add("audio-player--solo");

    const audio = document.createElement("audio");
    audio.preload = "metadata";

    /* ---- Now playing ---------------------------------------- */
    const now = el("section", "audio-now");

    const head = el("div", "audio-head");
    const art = el("div", "audio-art");
    art.setAttribute("aria-hidden", "true");
    if (file.artUrl) {
      const img = document.createElement("img");
      img.src = file.artUrl;
      img.alt = "";
      art.appendChild(img);
    } else {
      art.innerHTML = `${icon("music", 24)}<span class="audio-art-eq"><span></span><span></span><span></span><span></span></span>`;
    }

    const meta = el("div", "audio-meta");
    const titleEl = el("strong", "audio-title");
    titleEl.textContent = track.title || file.name;
    titleEl.title = file.name;
    const subRow = el("div", "audio-sub");
    const artistEl = el("span", "audio-artist");
    artistEl.textContent = track.artist || "Unknown artist";
    subRow.appendChild(artistEl);
    if (album) {
      const dot = el("span", "audio-dot");
      dot.textContent = "\u00b7";
      const albumEl = el("span", "audio-album");
      albumEl.textContent = album;
      subRow.append(dot, albumEl);
    }
    meta.append(titleEl, subRow);
    head.append(art, meta);

    /* Feedback / errors -------------------------------------- */
    const hintEl = el("div", "player-seek-hint audio-hint");
    hintEl.hidden = true;
    const errorOverlay = el("div", "player-error");
    errorOverlay.hidden = true;

    /* Progress ----------------------------------------------- */
    const progress = el("div", "audio-progress");
    const seekUI = buildSeekBar();
    const times = el("div", "audio-times");
    const timeEl = el("span", "player-time");
    timeEl.textContent = "0:00 / 0:00";
    times.append(timeEl);
    progress.append(seekUI.seekWrap, times);

    /* Transport ---------------------------------------------- */
    const transport = el("div", "audio-transport");
    const backBtn = makeBtn("player-btn", "Back 10 seconds", icon("back10", 20), "Back 10s (J / Left)");
    const playBtn = makeBtn("player-btn audio-play", "Play", icon("play", 24));
    playBtn.dataset.iconSize = "24";
    const fwdBtn = makeBtn("player-btn", "Forward 10 seconds", icon("fwd10", 20), "Forward 10s (L / Right)");
    transport.append(backBtn, playBtn, fwdBtn);

    /* Foot: repeat / speed / volume -------------------------- */
    const foot = el("div", "audio-foot");
    const repeatBtn = makeBtn("player-btn", "Toggle repeat", icon("repeat", 18), "Repeat track (R)");
    const speedBtn = makeBtn("player-btn player-speed", "Playback speed", "", "Playback speed");
    const { volWrap, muteBtn, volSlider } = makeVolumeControl();
    const footLeft = el("div", "audio-foot-group");
    footLeft.append(repeatBtn, speedBtn);
    const footRight = el("div", "audio-foot-group");
    footRight.append(volWrap);
    foot.append(footLeft, footRight);

    now.append(head, hintEl, errorOverlay, progress, transport, foot);

    /* ---- Library ------------------------------------------- */
    let libList = null;
    if (showLibrary) {
      const library = el("section", "audio-library");

      const libHead = el("div", "audio-library-head");
      const libTitle = el("span", "audio-library-title");
      libTitle.textContent = album || "Library";
      const libCount = el("span", "audio-library-count");
      libCount.textContent = `${playlist.length} tracks`;
      libHead.append(libTitle, libCount);

      libList = el("div", "audio-library-list");
      playlist.forEach((item, i) => {
        const parsed = parseTrackName(item.name);
        const isActive = item.path === file.path;
        const row = document.createElement("button");
        row.type = "button";
        row.className = "audio-lib-item";
        if (isActive) {
          row.classList.add("is-active");
          row.setAttribute("aria-current", "true");
        }
        const idx = el("span", "audio-lib-index");
        idx.textContent = String(i + 1).padStart(2, "0");
        const rowMeta = el("span", "audio-lib-meta");
        const nameEl = el("span", "audio-lib-name");
        nameEl.textContent = parsed.title || item.name;
        const subEl = el("span", "audio-lib-artist");
        subEl.textContent = parsed.artist || "Unknown artist";
        rowMeta.append(nameEl, subEl);
        const stateEl = el("span", "audio-lib-state");
        stateEl.innerHTML = icon("play", 15);
        row.append(idx, rowMeta, stateEl);
        row.addEventListener("click", () => {
          if (typeof options.onSelect === "function") options.onSelect(item.path);
        });
        libList.appendChild(row);
      });

      library.append(libHead, libList);
      root.append(audio, now, library);
    } else {
      root.append(audio, now);
    }

    container.appendChild(root);

    /* Restore / centre the library scroll after layout. */
    if (libList) {
      requestAnimationFrame(() => {
        const activeRow = libList.querySelector(".audio-lib-item.is-active");
        if (audioLibraryScrollTop > 0) {
          libList.scrollTop = audioLibraryScrollTop;
        } else if (activeRow) {
          const listRect = libList.getBoundingClientRect();
          const rowRect = activeRow.getBoundingClientRect();
          libList.scrollTop = Math.max(
            0,
            rowRect.top - listRect.top - libList.clientHeight / 2 + rowRect.height / 2
          );
        }
        libList.addEventListener("scroll", () => {
          audioLibraryScrollTop = libList.scrollTop;
        });
      });
    }

    const hint = createHintFlasher(hintEl);

    const session = createMediaSession({
      media: audio,
      stage: root,
      file,
      posKey: `pn_aud_pos:${file.path}`,
      seekUI,
      timeEl,
      playBtn,
      backBtn,
      fwdBtn,
      muteBtn,
      volSlider,
      speedBtn,
      repeatBtn,
      onHint: hint.flash,
      onEnded: options.onEnded,
    });

    // Start playback immediately (e.g. when a song is picked from the
    // library, or the file is opened from the grid). Calling play() while the
    // user gesture is still active satisfies mobile autoplay policies.
    audio.play().catch(() => {});

    audio.addEventListener("error", () => {
      const code = audio.error ? audio.error.code : 0;
      const reason =
        code === 1 ? "Playback aborted" :
        code === 2 ? "Network error while streaming audio" :
        code === 3 ? "Audio decode error (unsupported codec)" :
        code === 4 ? "Audio format not supported by this browser" :
        "Audio playback failed";
      buildErrorCard(errorOverlay, file, reason, code);
    });

    return {
      destroy() {
        hint.clear();
        session.cleanup();
      },
    };
  }

  function createImageViewer(container, file, options = {}) {
    const stage = el("div", "image-stage");
    stage.tabIndex = 0;

    const img = document.createElement("img");
    img.className = "image-media";
    img.alt = file.name || "Image";
    img.decoding = "async";
    img.draggable = false;

    const spinner = el("div", "image-spinner");
    spinner.setAttribute("aria-hidden", "true");

    const errorOverlay = el("div", "player-error");
    errorOverlay.hidden = true;

    stage.append(img, spinner, errorOverlay);
    container.appendChild(stage);

    let zoomed = false;
    let lastTapAt = 0;

    function setZoom(on, originX = 50, originY = 50) {
      zoomed = on;
      stage.classList.toggle("is-zoomed", on);
      img.style.transformOrigin = on ? `${originX}% ${originY}%` : "";
      img.style.transform = on ? "scale(2.4)" : "";
    }

    img.addEventListener("load", () => {
      spinner.hidden = true;
    });
    img.addEventListener("error", () => {
      spinner.hidden = true;
      buildErrorCard(errorOverlay, file, "Image failed to load", 0);
    });
    img.src = file.url;

    function tapZoom(clientX, clientY) {
      const rect = img.getBoundingClientRect();
      if (!rect.width || !rect.height) {
        setZoom(!zoomed);
        return;
      }
      const ox = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
      const oy = Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100));
      setZoom(!zoomed, ox, oy);
    }

    let startX = 0;
    let startY = 0;
    let startT = 0;
    let tracking = false;

    function onTouchStart(e) {
      if (e.touches.length !== 1) return;
      tracking = true;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startT = Date.now();
    }

    function onTouchEnd(e) {
      if (!tracking) return;
      tracking = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      const dt = Date.now() - startT;

      // Horizontal swipe → previous / next photo.
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (zoomed) {
          setZoom(false);
          return;
        }
        if (dx < 0 && options.canNext !== false && typeof options.onNext === "function") {
          options.onNext();
        } else if (dx > 0 && options.canPrev !== false && typeof options.onPrev === "function") {
          options.onPrev();
        }
        return;
      }

      // Quick tap → double-tap to zoom.
      if (Math.abs(dx) < 14 && Math.abs(dy) < 14 && dt < 300) {
        const now = Date.now();
        if (now - lastTapAt < 320) {
          tapZoom(t.clientX, t.clientY);
          lastTapAt = 0;
        } else {
          lastTapAt = now;
        }
      }
    }

    stage.addEventListener("touchstart", onTouchStart, { passive: true });
    stage.addEventListener("touchend", onTouchEnd, { passive: true });

    img.addEventListener("dblclick", (e) => {
      e.preventDefault();
      tapZoom(e.clientX, e.clientY);
    });

    return {
      destroy() {
        img.removeAttribute("src");
      },
    };
  }

  window.PocketPlayer = { createVideoPlayer, createAudioPlayer, createImageViewer, icon };
})();
