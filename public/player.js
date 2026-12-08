/**
 * Unified dark-glass Audio & Video Player for PocketNode Media Vault.
 * Video: Fit/Fill/Stretch, buffering spinner, +/-10s skip, seekbar, speed, repeat, PiP, fullscreen, resume.
 * Audio: Animated visualizer disc, track metadata, +/-10s skip, seekbar, speed, repeat, volume, resume.
 */
(function () {
  const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
  const FIT_MODES = [
    { id: "contain", label: "Fit" },
    { id: "cover", label: "Fill" },
    { id: "fill", label: "Stretch" },
  ];

  const ICONS = {
    play: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 20 12 7 20 7 4"></polygon></svg>`,
    pause: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`,
    centerPlay: `<svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 20 12 7 20 7 4"></polygon></svg>`,
    back10: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path><path d="M3 3v5h5"></path><text x="12" y="15.2" text-anchor="middle" font-size="7" font-weight="700" stroke="none" fill="currentColor">10</text></svg>`,
    fwd10: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"></path><path d="M21 3v5h-5"></path><text x="12" y="15.2" text-anchor="middle" font-size="7" font-weight="700" stroke="none" fill="currentColor">10</text></svg>`,
    volOn: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>`,
    volMute: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="22" y1="9" x2="16" y2="15"></line><line x1="16" y1="9" x2="22" y2="15"></line></svg>`,
    repeat: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>`,
    fit: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"></rect><polyline points="9 9 7 9 7 11"></polyline><polyline points="15 15 17 15 17 13"></polyline></svg>`,
    pip: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><rect x="13" y="13" width="6" height="4" rx="1" fill="currentColor"></rect></svg>`,
    fsEnter: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`,
    fsExit: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`,
    music: `<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="17" cy="16" r="3"></circle></svg>`,
  };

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

  function buildSeekBar() {
    const seekWrap = document.createElement("div");
    seekWrap.className = "player-seek-wrap";
    const seekTrack = document.createElement("div");
    seekTrack.className = "player-seek-track";
    const seekBuffered = document.createElement("div");
    seekBuffered.className = "player-seek-buffered";
    const seekFill = document.createElement("div");
    seekFill.className = "player-seek-fill";
    const seekThumb = document.createElement("div");
    seekThumb.className = "player-seek-thumb";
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

  function buildErrorCard(errorOverlay, file, reason, code, { isVideo = false, hasFfmpeg = false } = {}) {
    const fullStreamUrl = new URL(file.url, window.location.origin).href;
    errorOverlay.innerHTML = "";

    const titleEl = document.createElement("strong");
    titleEl.textContent = `Cannot play ${file.name}`;

    const reasonEl = document.createElement("span");
    reasonEl.textContent = `${reason}${code ? ` (code ${code})` : ""}`;

    const actionsEl = document.createElement("div");
    actionsEl.className = "player-error-actions";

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
    onPlayStateChange,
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
      muteBtn.innerHTML = muted ? ICONS.volMute : ICONS.volOn;
      volSlider.value = String(muted ? 0 : media.volume);
    }

    function updatePlayUi() {
      const playing = !media.paused && !media.ended;
      playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
      playBtn.setAttribute("aria-label", playing ? "Pause" : "Play");
      stage.classList.toggle("is-playing", playing);
      if (typeof onPlayStateChange === "function") onPlayStateChange(playing);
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

    const stage = document.createElement("div");
    stage.className = "player-stage";
    stage.tabIndex = 0;

    const video = document.createElement("video");
    video.className = "player-video";
    video.playsInline = true;
    video.style.objectFit = FIT_MODES[fitIdx].id;

    const centerBadge = document.createElement("button");
    centerBadge.type = "button";
    centerBadge.className = "player-center-btn";
    centerBadge.setAttribute("aria-label", "Play");
    centerBadge.innerHTML = ICONS.centerPlay;

    const spinner = document.createElement("div");
    spinner.className = "player-spinner";
    spinner.setAttribute("aria-hidden", "true");

    const seekHint = document.createElement("div");
    seekHint.className = "player-seek-hint";
    seekHint.hidden = true;

    const errorOverlay = document.createElement("div");
    errorOverlay.className = "player-error";
    errorOverlay.hidden = true;

    const controls = document.createElement("div");
    controls.className = "player-controls";

    const seekUI = buildSeekBar();
    const row = document.createElement("div");
    row.className = "player-row";

    const left = document.createElement("div");
    left.className = "player-group";

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "player-btn";
    playBtn.setAttribute("aria-label", "Play");
    playBtn.innerHTML = ICONS.play;

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "player-btn";
    backBtn.title = "Back 10s (J / Left)";
    backBtn.setAttribute("aria-label", "Back 10 seconds");
    backBtn.innerHTML = ICONS.back10;

    const fwdBtn = document.createElement("button");
    fwdBtn.type = "button";
    fwdBtn.className = "player-btn";
    fwdBtn.title = "Forward 10s (L / Right)";
    fwdBtn.setAttribute("aria-label", "Forward 10 seconds");
    fwdBtn.innerHTML = ICONS.fwd10;

    const timeEl = document.createElement("span");
    timeEl.className = "player-time";
    timeEl.textContent = "0:00 / 0:00";

    left.append(playBtn, backBtn, fwdBtn, timeEl);

    const right = document.createElement("div");
    right.className = "player-group";

    const volWrap = document.createElement("div");
    volWrap.className = "player-vol-wrap";
    const muteBtn = document.createElement("button");
    muteBtn.type = "button";
    muteBtn.className = "player-btn";
    muteBtn.title = "Mute (M)";
    muteBtn.setAttribute("aria-label", "Toggle mute");
    const volSlider = document.createElement("input");
    volSlider.type = "range";
    volSlider.className = "player-vol-slider";
    volSlider.min = "0";
    volSlider.max = "1";
    volSlider.step = "0.05";
    volSlider.setAttribute("aria-label", "Volume");
    volWrap.append(muteBtn, volSlider);

    const repeatBtn = document.createElement("button");
    repeatBtn.type = "button";
    repeatBtn.className = "player-btn";
    repeatBtn.title = "Repeat video (R)";
    repeatBtn.setAttribute("aria-label", "Toggle repeat");
    repeatBtn.innerHTML = ICONS.repeat;

    const fitBtn = document.createElement("button");
    fitBtn.type = "button";
    fitBtn.className = "player-btn player-pill-btn";
    fitBtn.title = "Screen fit (V)";
    fitBtn.setAttribute("aria-label", "Screen fit mode");
    fitBtn.innerHTML = `${ICONS.fit}<span>${FIT_MODES[fitIdx].label}</span>`;

    const speedBtn = document.createElement("button");
    speedBtn.type = "button";
    speedBtn.className = "player-btn player-speed";
    speedBtn.title = "Playback speed";

    const pipBtn = document.createElement("button");
    pipBtn.type = "button";
    pipBtn.className = "player-btn player-pip-btn";
    pipBtn.title = "Picture-in-Picture";
    pipBtn.setAttribute("aria-label", "Picture-in-Picture");
    pipBtn.innerHTML = ICONS.pip;
    if (!document.pictureInPictureEnabled) pipBtn.hidden = true;

    const fsBtn = document.createElement("button");
    fsBtn.type = "button";
    fsBtn.className = "player-btn";
    fsBtn.title = "Fullscreen (F)";
    fsBtn.setAttribute("aria-label", "Toggle fullscreen");
    fsBtn.innerHTML = ICONS.fsEnter;

    right.append(fitBtn, speedBtn, repeatBtn, volWrap, pipBtn, fsBtn);
    row.append(left, right);
    controls.append(seekUI.seekWrap, row);
    stage.append(video, centerBadge, spinner, seekHint, errorOverlay, controls);
    container.appendChild(stage);

    let hideTimer = null;
    let hintTimer = null;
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
      seekHint.textContent = text;
      seekHint.hidden = false;
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => {
        seekHint.hidden = true;
      }, 700);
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
      fsBtn.innerHTML = active ? ICONS.fsExit : ICONS.fsEnter;
      showControls();
    };
    document.addEventListener("fullscreenchange", onFsChange);
    stage.addEventListener("mousemove", showControls);
    stage.addEventListener("touchstart", showControls, { passive: true });

    return {
      destroy() {
        clearTimeout(hideTimer);
        clearTimeout(hintTimer);
        document.removeEventListener("fullscreenchange", onFsChange);
        if (document.fullscreenElement === stage) {
          document.exitFullscreen().catch(() => {});
        }
        session.cleanup();
      },
    };
  }

  function createAudioPlayer(container, file, options = {}) {
    const stage = document.createElement("div");
    stage.className = "player-audio-stage";
    stage.tabIndex = 0;

    const audio = document.createElement("audio");
    audio.preload = "metadata";

    const artwork = document.createElement("div");
    artwork.className = "player-audio-art";
    artwork.setAttribute("aria-hidden", "true");
    artwork.innerHTML = `${ICONS.music}<div class="player-audio-eq"><span></span><span></span><span></span><span></span></div>`;

    const meta = document.createElement("div");
    meta.className = "player-audio-meta";
    const titleEl = document.createElement("strong");
    titleEl.className = "player-audio-title";
    titleEl.textContent = file.name;
    titleEl.title = file.name;

    const subRow = document.createElement("div");
    subRow.className = "player-audio-sub";
    const formatChip = document.createElement("span");
    formatChip.className = "player-audio-chip";
    formatChip.textContent = fileExtensionLabel(file.name);
    const sizeText = document.createElement("span");
    sizeText.textContent = formatBytes(file.size) || "Audio stream";
    subRow.append(formatChip, sizeText);
    meta.append(titleEl, subRow);

    const hintEl = document.createElement("div");
    hintEl.className = "player-seek-hint";
    hintEl.hidden = true;

    const errorOverlay = document.createElement("div");
    errorOverlay.className = "player-error";
    errorOverlay.hidden = true;

    const controls = document.createElement("div");
    controls.className = "player-audio-controls";

    const seekUI = buildSeekBar();

    const timeRow = document.createElement("div");
    timeRow.className = "player-audio-times";
    const timeEl = document.createElement("span");
    timeEl.className = "player-time";
    timeEl.textContent = "0:00 / 0:00";
    timeRow.append(timeEl);

    const transport = document.createElement("div");
    transport.className = "player-audio-transport";

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "player-btn";
    backBtn.title = "Back 10s (J / Left)";
    backBtn.setAttribute("aria-label", "Back 10 seconds");
    backBtn.innerHTML = ICONS.back10;

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "player-audio-play";
    playBtn.setAttribute("aria-label", "Play");
    playBtn.innerHTML = ICONS.play;

    const fwdBtn = document.createElement("button");
    fwdBtn.type = "button";
    fwdBtn.className = "player-btn";
    fwdBtn.title = "Forward 10s (L / Right)";
    fwdBtn.setAttribute("aria-label", "Forward 10 seconds");
    fwdBtn.innerHTML = ICONS.fwd10;

    transport.append(backBtn, playBtn, fwdBtn);

    const extraRow = document.createElement("div");
    extraRow.className = "player-audio-extras";

    const speedBtn = document.createElement("button");
    speedBtn.type = "button";
    speedBtn.className = "player-btn player-speed";
    speedBtn.title = "Playback speed";

    const repeatBtn = document.createElement("button");
    repeatBtn.type = "button";
    repeatBtn.className = "player-btn";
    repeatBtn.title = "Repeat track (R)";
    repeatBtn.setAttribute("aria-label", "Toggle repeat");
    repeatBtn.innerHTML = ICONS.repeat;

    const volWrap = document.createElement("div");
    volWrap.className = "player-vol-wrap";
    const muteBtn = document.createElement("button");
    muteBtn.type = "button";
    muteBtn.className = "player-btn";
    muteBtn.title = "Mute (M)";
    muteBtn.setAttribute("aria-label", "Toggle mute");
    const volSlider = document.createElement("input");
    volSlider.type = "range";
    volSlider.className = "player-vol-slider";
    volSlider.min = "0";
    volSlider.max = "1";
    volSlider.step = "0.05";
    volSlider.setAttribute("aria-label", "Volume");
    volWrap.append(muteBtn, volSlider);

    extraRow.append(repeatBtn, speedBtn, volWrap);
    controls.append(seekUI.seekWrap, timeRow, transport, extraRow);
    stage.append(audio, artwork, meta, hintEl, errorOverlay, controls);
    container.appendChild(stage);

    let hintTimer = null;
    function flashHint(text) {
      hintEl.textContent = text;
      hintEl.hidden = false;
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => {
        hintEl.hidden = true;
      }, 700);
    }

    const session = createMediaSession({
      media: audio,
      stage,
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
      onHint: flashHint,
      onEnded: options.onEnded,
    });

    audio.addEventListener("error", () => {
      const code = audio.error ? audio.error.code : 0;
      const reason =
        code === 1 ? "Playback aborted" :
        code === 2 ? "Network error while streaming audio" :
        code === 3 ? "Audio decode error (unsupported codec)" :
        code === 4 ? "Audio format not supported by this browser" :
        "Audio playback failed";
      buildErrorCard(errorOverlay, file, reason, code);
      controls.hidden = true;
    });

    return {
      destroy() {
        clearTimeout(hintTimer);
        session.cleanup();
      },
    };
  }

  window.PocketPlayer = { createVideoPlayer, createAudioPlayer };
})();
