/**
 * Minimal theater video player for PocketNode Media Vault.
 * Features: Fit/Fill/Stretch screen modes, minimal stroke icons, byte-range seeking,
 * double-tap +/-10s, playback speed, PiP, fullscreen, and resume position.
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
    centerPlay: `<svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 20 12 7 20 7 4"></polygon></svg>`,
    volOn: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>`,
    volMute: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="22" y1="9" x2="16" y2="15"></line><line x1="16" y1="9" x2="22" y2="15"></line></svg>`,
    fit: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"></rect><polyline points="9 9 7 9 7 11"></polyline><polyline points="15 15 17 15 17 13"></polyline></svg>`,
    pip: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><rect x="13" y="13" width="6" height="4" rx="1" fill="currentColor"></rect></svg>`,
    fsEnter: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`,
    fsExit: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`,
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

  function createVideoPlayer(container, file, capabilities = {}) {
    const posKey = `pn_vid_pos:${file.path}`;
    const savedVol = Number.parseFloat(localStorage.getItem("pn_vid_vol") ?? "1");
    const savedMuted = localStorage.getItem("pn_vid_muted") === "1";
    let speedIdx = Math.max(0, SPEEDS.indexOf(Number.parseFloat(localStorage.getItem("pn_vid_speed") ?? "1")));
    const savedFit = localStorage.getItem("pn_vid_fit") || "contain";
    let fitIdx = Math.max(0, FIT_MODES.findIndex((m) => m.id === savedFit));
    let triedTranscode = false;

    const stage = document.createElement("div");
    stage.className = "player-stage";
    stage.tabIndex = 0;

    const video = document.createElement("video");
    video.className = "player-video";
    video.src = file.url;
    video.preload = "metadata";
    video.playsInline = true;
    video.autoplay = true;
    video.volume = Number.isFinite(savedVol) ? Math.min(1, Math.max(0, savedVol)) : 1;
    video.muted = savedMuted;
    video.playbackRate = SPEEDS[speedIdx];
    video.style.objectFit = FIT_MODES[fitIdx].id;

    const centerBadge = document.createElement("button");
    centerBadge.type = "button";
    centerBadge.className = "player-center-btn";
    centerBadge.setAttribute("aria-label", "Play");
    centerBadge.innerHTML = ICONS.centerPlay;

    const seekHint = document.createElement("div");
    seekHint.className = "player-seek-hint";
    seekHint.hidden = true;

    const errorOverlay = document.createElement("div");
    errorOverlay.className = "player-error";
    errorOverlay.hidden = true;

    function showVideoError() {
      const code = video.error ? video.error.code : 0;
      const reason =
        code === 1 ? "Playback aborted" :
        code === 2 ? "Network error while streaming" :
        code === 3 ? "Video decode error (unsupported codec)" :
        code === 4 ? "Format or codec not supported by this browser" :
        "Playback failed";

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
      copyBtn.textContent = "Copy Stream Link (VLC)";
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

      if (!capabilities.ffmpeg) {
        const tipEl = document.createElement("small");
        tipEl.innerHTML = "Install <code>ffmpeg</code> in Termux (<code>pkg install ffmpeg</code>) to stream MKV/AVI/HEVC in browser.";
        errorOverlay.appendChild(tipEl);
      }

      errorOverlay.hidden = false;
      controls.hidden = true;
      centerBadge.hidden = true;
    }

    const controls = document.createElement("div");
    controls.className = "player-controls";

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
    seekInput.setAttribute("aria-label", "Seek video");
    seekTrack.append(seekBuffered, seekFill, seekThumb);
    seekWrap.append(seekTrack, seekInput);

    const row = document.createElement("div");
    row.className = "player-row";

    const left = document.createElement("div");
    left.className = "player-group";

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "player-btn";
    playBtn.setAttribute("aria-label", "Play");
    playBtn.innerHTML = ICONS.play;

    const timeEl = document.createElement("span");
    timeEl.className = "player-time";
    timeEl.textContent = "0:00 / 0:00";

    left.append(playBtn, timeEl);

    const right = document.createElement("div");
    right.className = "player-group";

    const volWrap = document.createElement("div");
    volWrap.className = "player-vol-wrap";

    const muteBtn = document.createElement("button");
    muteBtn.type = "button";
    muteBtn.className = "player-btn";
    muteBtn.title = "Mute (M)";
    muteBtn.setAttribute("aria-label", "Toggle mute");
    muteBtn.innerHTML = video.muted || video.volume === 0 ? ICONS.volMute : ICONS.volOn;

    const volSlider = document.createElement("input");
    volSlider.type = "range";
    volSlider.className = "player-vol-slider";
    volSlider.min = "0";
    volSlider.max = "1";
    volSlider.step = "0.05";
    volSlider.value = String(video.muted ? 0 : video.volume);
    volSlider.setAttribute("aria-label", "Volume");
    volWrap.append(muteBtn, volSlider);

    const fitBtn = document.createElement("button");
    fitBtn.type = "button";
    fitBtn.className = "player-btn player-pill-btn";
    fitBtn.title = "Screen fit (Fit / Fill / Stretch)";
    fitBtn.setAttribute("aria-label", "Screen fit mode");
    fitBtn.innerHTML = `${ICONS.fit}<span>${FIT_MODES[fitIdx].label}</span>`;

    const speedBtn = document.createElement("button");
    speedBtn.type = "button";
    speedBtn.className = "player-btn player-speed";
    speedBtn.title = "Playback speed";
    speedBtn.textContent = `${SPEEDS[speedIdx]}x`;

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

    right.append(fitBtn, speedBtn, volWrap, pipBtn, fsBtn);
    row.append(left, right);
    controls.append(seekWrap, row);
    stage.append(video, centerBadge, seekHint, errorOverlay, controls);
    container.appendChild(stage);

    let hideTimer = null;
    let hintTimer = null;
    let scrubbing = false;
    let lastSaveAt = 0;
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
      }, 650);
    }

    function togglePlay() {
      if (video.paused || video.ended) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    }

    function seekBy(delta) {
      if (!Number.isFinite(video.duration)) return;
      video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));
      flashHint(delta > 0 ? `+${delta}s` : `${delta}s`);
      showControls();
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

    function updatePlayUi() {
      const playing = !video.paused && !video.ended;
      playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
      playBtn.setAttribute("aria-label", playing ? "Pause" : "Play");
      stage.classList.toggle("is-playing", playing);
      showControls();
    }

    function updateVolumeUi() {
      const muted = video.muted || video.volume === 0;
      muteBtn.innerHTML = muted ? ICONS.volMute : ICONS.volOn;
      volSlider.value = String(muted ? 0 : video.volume);
    }

    function updateProgressUi() {
      const dur = video.duration || 0;
      const cur = video.currentTime || 0;
      timeEl.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
      if (!scrubbing && dur > 0) {
        const pct = Math.min(100, Math.max(0, (cur / dur) * 100));
        seekInput.value = String(Math.round(pct * 10));
        seekFill.style.width = `${pct}%`;
        seekThumb.style.left = `${pct}%`;
      }
      if (dur > 0 && video.buffered.length > 0) {
        const bufEnd = video.buffered.end(video.buffered.length - 1);
        seekBuffered.style.width = `${Math.min(100, (bufEnd / dur) * 100)}%`;
      }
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

    function onLoadedMetadata() {
      const savedPos = Number.parseFloat(localStorage.getItem(posKey) || "0");
      if (Number.isFinite(savedPos) && savedPos > 2 && savedPos < video.duration * 0.95) {
        video.currentTime = savedPos;
      }
      updateProgressUi();
    }

    function onTimeUpdate() {
      updateProgressUi();
      const now = Date.now();
      if (now - lastSaveAt > 2000 && Number.isFinite(video.duration) && video.duration > 10) {
        lastSaveAt = now;
        if (video.currentTime >= video.duration * 0.95) {
          localStorage.removeItem(posKey);
        } else {
          localStorage.setItem(posKey, String(Math.floor(video.currentTime)));
        }
      }
    }

    function onEnded() {
      localStorage.removeItem(posKey);
      updatePlayUi();
    }

    function onKeyDown(e) {
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) && e.target !== seekInput) {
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
        video.muted = false;
        video.volume = Math.min(1, Math.round((video.volume + 0.1) * 10) / 10);
        localStorage.setItem("pn_vid_vol", String(video.volume));
        localStorage.setItem("pn_vid_muted", "0");
        updateVolumeUi();
        flashHint(`Vol ${Math.round(video.volume * 100)}%`);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        video.volume = Math.max(0, Math.round((video.volume - 0.1) * 10) / 10);
        localStorage.setItem("pn_vid_vol", String(video.volume));
        updateVolumeUi();
        flashHint(`Vol ${Math.round(video.volume * 100)}%`);
      } else if (key === "m") {
        e.preventDefault();
        video.muted = !video.muted;
        localStorage.setItem("pn_vid_muted", video.muted ? "1" : "0");
        updateVolumeUi();
      } else if (key === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (key === "v" || key === "z") {
        e.preventDefault();
        cycleFitMode();
      } else if (key === ">" || key === ".") {
        speedIdx = (speedIdx + 1) % SPEEDS.length;
        video.playbackRate = SPEEDS[speedIdx];
        speedBtn.textContent = `${SPEEDS[speedIdx]}x`;
        localStorage.setItem("pn_vid_speed", String(SPEEDS[speedIdx]));
        flashHint(`${SPEEDS[speedIdx]}x`);
      }
    }

    video.addEventListener("loadedmetadata", onLoadedMetadata);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("progress", updateProgressUi);
    video.addEventListener("play", updatePlayUi);
    video.addEventListener("pause", updatePlayUi);
    video.addEventListener("ended", onEnded);
    video.addEventListener("waiting", () => stage.classList.add("is-buffering"));
    video.addEventListener("canplay", () => stage.classList.remove("is-buffering"));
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
      showVideoError();
    });

    video.addEventListener("click", (e) => {
      const now = Date.now();
      const rect = video.getBoundingClientRect();
      const side = e.clientX - rect.left < rect.width / 2 ? "left" : "right";
      if (now - lastTapAt < 280 && lastTapSide === side) {
        seekBy(side === "left" ? -10 : 10);
        lastTapAt = 0;
        return;
      }
      lastTapAt = now;
      lastTapSide = side;
      if (window.matchMedia("(hover: none)").matches) {
        if (stage.classList.contains("controls-hidden")) {
          showControls();
        } else {
          togglePlay();
        }
      } else {
        togglePlay();
      }
    });

    video.addEventListener("dblclick", (e) => {
      if (window.matchMedia("(hover: none)").matches) return;
      e.preventDefault();
      toggleFullscreen();
    });

    centerBadge.addEventListener("click", togglePlay);
    playBtn.addEventListener("click", togglePlay);
    fitBtn.addEventListener("click", cycleFitMode);

    seekInput.addEventListener("input", () => {
      scrubbing = true;
      const pct = Number(seekInput.value) / 10;
      seekFill.style.width = `${pct}%`;
      seekThumb.style.left = `${pct}%`;
      if (Number.isFinite(video.duration)) {
        const previewSec = (pct / 100) * video.duration;
        timeEl.textContent = `${formatTime(previewSec)} / ${formatTime(video.duration)}`;
      }
    });

    seekInput.addEventListener("change", () => {
      if (Number.isFinite(video.duration)) {
        video.currentTime = (Number(seekInput.value) / 1000) * video.duration;
      }
      scrubbing = false;
    });

    muteBtn.addEventListener("click", () => {
      video.muted = !video.muted;
      localStorage.setItem("pn_vid_muted", video.muted ? "1" : "0");
      updateVolumeUi();
    });

    volSlider.addEventListener("input", () => {
      const val = Number.parseFloat(volSlider.value);
      video.volume = val;
      video.muted = val === 0;
      localStorage.setItem("pn_vid_vol", String(val));
      localStorage.setItem("pn_vid_muted", video.muted ? "1" : "0");
      updateVolumeUi();
    });

    speedBtn.addEventListener("click", () => {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      video.playbackRate = SPEEDS[speedIdx];
      speedBtn.textContent = `${SPEEDS[speedIdx]}x`;
      localStorage.setItem("pn_vid_speed", String(SPEEDS[speedIdx]));
      flashHint(`${SPEEDS[speedIdx]}x`);
    });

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
    document.addEventListener("keydown", onKeyDown, true);

    return {
      destroy() {
        clearTimeout(hideTimer);
        clearTimeout(hintTimer);
        document.removeEventListener("fullscreenchange", onFsChange);
        document.removeEventListener("keydown", onKeyDown, true);
        if (document.fullscreenElement === stage) {
          document.exitFullscreen().catch(() => {});
        }
        video.pause();
        video.removeAttribute("src");
        video.load();
      },
    };
  }

  window.PocketPlayer = { createVideoPlayer };
})();
