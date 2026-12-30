(() => {
  'use strict';

  /* ========================================================================
     1. PERSISTENT AUDIO CONTROLLER (Single Instance, Decoupled from Video)
     ======================================================================== */
  const music = new Audio('assets/janiye.mp3');
  music.preload = 'auto';
  music.volume = 0.7;
  music.loop = true; // Lets the full song play naturally, then loops seamlessly.

  const audioState = {
    started: false,
    userPaused: false,
    failed: false,
    awaitingRetry: false,
  };

  /* ========================================================================
     2. DOM REFERENCES
     ======================================================================== */
  const scenes = {
    welcome: document.getElementById('scene-welcome'),
    code: document.getElementById('scene-code'),
    video: document.getElementById('scene-video'),
    ending: document.getElementById('scene-ending'),
  };

  const enterBtn = document.getElementById('enter-btn');
  const musicPill = document.getElementById('music-pill');
  const musicStatus = document.getElementById('music-status');
  const muteBtn = document.getElementById('mute-btn');
  const pauseBtn = document.getElementById('pause-btn');

  const sceneProgress = document.getElementById('scene-progress');
  const progressDots = Array.from(document.querySelectorAll('.progress-dot'));
  const sceneOrder = ['welcome', 'code', 'video', 'ending'];

  // Scene 2
  const lineNumbersEl = document.getElementById('line-numbers');
  const typedCodeEl = document.getElementById('typed-code');
  const codeCursorEl = document.getElementById('code-cursor');
  const terminalOutputEl = document.getElementById('terminal-output');
  const outputQuoteEl = document.getElementById('output-quote');

  // Scene 3
  const videoEl = document.getElementById('moment-video');
  const videoProgressBar = document.getElementById('video-progress-bar');
  const videoFallback = document.getElementById('video-fallback');
  const videoFallbackMessage = document.getElementById('video-fallback-message');
  const videoRetryBtn = document.getElementById('video-retry-btn');
  const videoContinueBtn = document.getElementById('video-continue-btn');

  // Scene 4
  const endingTitle = document.getElementById('ending-title');
  const endingSubtitle = document.getElementById('ending-subtitle');
  const endingCodeCard = document.getElementById('ending-code-card');
  const endingTypedCodeEl = document.getElementById('ending-typed-code');
  const endingCursorEl = document.getElementById('ending-cursor');
  const endingFinal = document.getElementById('ending-final');
  const endingActions = document.getElementById('ending-actions');
  const replayVideoBtn = document.getElementById('replay-video-btn');
  const replayAllBtn = document.getElementById('replay-all-btn');

  /* ========================================================================
     3. AUDIO HELPERS & EVENTS
     ======================================================================== */
  function updateMusicUI() {
    if (!musicPill) return;

    musicPill.classList.toggle('is-muted', music.muted);
    musicPill.classList.toggle('is-paused', music.paused && !music.muted && !audioState.failed);
    musicPill.classList.toggle('is-playing', !music.paused && !music.muted && !audioState.failed);

    muteBtn.setAttribute('aria-pressed', String(music.muted));
    muteBtn.setAttribute('aria-label', music.muted ? 'Unmute background music' : 'Mute background music');

    pauseBtn.setAttribute('aria-pressed', String(music.paused));
    pauseBtn.setAttribute('aria-label', music.paused ? 'Resume background music' : 'Pause background music');

    if (audioState.failed) {
      musicStatus.textContent = 'Unavailable';
    } else if (audioState.awaitingRetry && music.paused) {
      musicStatus.textContent = 'Tap play';
    } else if (music.paused) {
      musicStatus.textContent = 'Paused';
    } else if (music.muted) {
      musicStatus.textContent = 'Muted';
    } else {
      musicStatus.textContent = 'Playing';
    }
  }

  function showMusicPill() {
    musicPill.hidden = false;
    requestAnimationFrame(() => {
      musicPill.classList.add('is-visible');
    });
    updateMusicUI();
  }

  function startMusicOnEntry() {
    // Strictly guard against creating duplicate playback or restarting mid-song.
    if (audioState.started) return;
    audioState.started = true;
    audioState.userPaused = false;
    audioState.failed = false;

    try {
      music.currentTime = 0;
    } catch {
      // Ignore if metadata isn't seekable yet; playback starts at 0:00 by default.
    }
    music.volume = 0.7;
    music.muted = false;

    const playPromise = music.play();
    showMusicPill();

    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          audioState.awaitingRetry = false;
          updateMusicUI();
        })
        .catch(() => {
          audioState.awaitingRetry = true;
          updateMusicUI();
        });
    }
  }

  music.addEventListener('play', () => {
    audioState.awaitingRetry = false;
    updateMusicUI();
  });

  music.addEventListener('pause', updateMusicUI);
  music.addEventListener('volumechange', updateMusicUI);
  music.addEventListener('error', () => {
    audioState.failed = true;
    updateMusicUI();
  });

  muteBtn.addEventListener('click', () => {
    if (audioState.failed) return;
    music.muted = !music.muted;
    // If muted was toggled off while song was blocked awaiting retry, attempt play.
    if (!music.muted && music.paused && !audioState.userPaused) {
      music.play().catch(() => {
        audioState.awaitingRetry = true;
        updateMusicUI();
      });
    }
    updateMusicUI();
  });

  pauseBtn.addEventListener('click', () => {
    if (audioState.failed) return;
    if (music.paused) {
      audioState.userPaused = false;
      music.play().catch(() => {
        audioState.awaitingRetry = true;
        updateMusicUI();
      });
    } else {
      audioState.userPaused = true;
      music.pause();
    }
    updateMusicUI();
  });

  // Always keep the uploaded video muted permanently.
  function enforceVideoMuted() {
    videoEl.muted = true;
    videoEl.defaultMuted = true;
    videoEl.volume = 0;
  }

  enforceVideoMuted();
  videoEl.addEventListener('volumechange', () => {
    if (!videoEl.muted || videoEl.volume !== 0) {
      enforceVideoMuted();
    }
  });

  /* ========================================================================
     4. SCENE MANAGEMENT & CANCELLABLE TIMERS
     ======================================================================== */
  let currentScene = 'welcome';
  let runToken = 0;
  const activeTimers = new Set();

  function clearTimers() {
    activeTimers.forEach((id) => clearTimeout(id));
    activeTimers.clear();
  }

  function wait(ms, token) {
    return new Promise((resolve) => {
      const id = setTimeout(() => {
        activeTimers.delete(id);
        resolve(token === runToken);
      }, ms);
      activeTimers.add(id);
    });
  }

  function updateProgressDots(name) {
    if (name === 'welcome') {
      sceneProgress.classList.remove('is-visible');
      return;
    }
    sceneProgress.hidden = false;
    requestAnimationFrame(() => sceneProgress.classList.add('is-visible'));

    const activeIdx = sceneOrder.indexOf(name);
    progressDots.forEach((dot) => {
      const dotIdx = sceneOrder.indexOf(dot.dataset.dot);
      dot.classList.toggle('is-current', dotIdx === activeIdx);
      dot.classList.toggle('is-done', dotIdx < activeIdx);
    });
  }

  function switchScene(nextName) {
    if (currentScene === nextName) return;
    const prevEl = scenes[currentScene];
    const nextEl = scenes[nextName];

    prevEl.classList.add('is-leaving');
    prevEl.classList.remove('is-active');
    prevEl.setAttribute('aria-hidden', 'true');

    nextEl.classList.remove('is-leaving');
    nextEl.classList.add('is-active');
    nextEl.setAttribute('aria-hidden', 'false');

    document.body.classList.toggle('scene-video-active', nextName === 'video');
    document.body.classList.toggle('scene-ending-active', nextName === 'ending');

    setTimeout(() => {
      prevEl.classList.remove('is-leaving');
    }, 1100);

    currentScene = nextName;
    updateProgressDots(nextName);
  }

  /* ========================================================================
     5. SYNTAX-HIGHLIGHTED TYPING ENGINE
     ======================================================================== */
  function escapeHtml(text) {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderTokens(tokens, count) {
    let remaining = count;
    let html = '';

    for (let i = 0; i < tokens.length && remaining > 0; i++) {
      const [cls, text] = tokens[i];
      const slice = text.slice(0, remaining);
      remaining -= slice.length;
      const safe = escapeHtml(slice);
      html += cls ? `<span class="${cls}">${safe}</span>` : safe;
    }

    return html;
  }

  function countTokensLength(tokens) {
    return tokens.reduce((sum, [, text]) => sum + text.length, 0);
  }

  function getCharAt(tokens, index) {
    let pos = 0;
    for (let i = 0; i < tokens.length; i++) {
      const text = tokens[i][1];
      if (index < pos + text.length) return text[index - pos];
      pos += text.length;
    }
    return '';
  }

  function updateLineNumbers(htmlSoFar) {
    const lineCount = (htmlSoFar.match(/\n/g) || []).length + 1;
    let out = '';
    for (let i = 1; i <= lineCount; i++) {
      out += `<span>${i}</span>`;
    }
    lineNumbersEl.innerHTML = out;
  }

  async function typeTokens({ tokens, targetEl, onUpdate, token, baseDelay = 42 }) {
    const total = countTokensLength(tokens);
    targetEl.innerHTML = '';

    for (let i = 1; i <= total; i++) {
      if (token !== runToken) return false;

      const html = renderTokens(tokens, i);
      targetEl.innerHTML = html;
      if (onUpdate) onUpdate(html);

      const ch = getCharAt(tokens, i - 1);
      const nextCh = getCharAt(tokens, i);

      let delay = baseDelay + Math.random() * 26;
      if (ch === '\n') {
        delay = nextCh === '\n' ? 140 : 210;
      } else if (ch === ' ') {
        delay = nextCh === ' ' ? 14 : 26;
      } else if (ch === ':' || ch === ';') {
        delay = 190;
      } else if (ch === '.' || ch === '{' || ch === '}') {
        delay = 110;
      }

      const alive = await wait(delay, token);
      if (!alive) return false;
    }

    return true;
  }

  /* ========================================================================
     6. CODE DEFINITIONS (Exact User Text)
     ======================================================================== */
  const pythonTokens = [
    ['tok-kw', 'import'], ['', ' '], ['tok-var', 'emotions'], ['', '\n'],
    ['tok-kw', 'import'], ['', ' '], ['tok-var', 'memories'], ['', '\n\n'],
    ['tok-var', 'person'], ['', ' '], ['tok-op', '='], ['', ' '], ['tok-str', '"My Favourite Human"'], ['', '\n\n'],
    ['tok-kw', 'def'], ['', ' '], ['tok-fn', 'describe_her'], ['tok-punct', '():'], ['', '\n'],
    ['', '    '], ['tok-var', 'beauty'], ['', ' '], ['tok-op', '='], ['', ' '], ['tok-str', '"undefined"'], ['', '\n'],
    ['', '    '], ['tok-var', 'elegance'], ['', ' '], ['tok-op', '='], ['', ' '], ['tok-str', '"infinite"'], ['', '\n'],
    ['', '    '], ['tok-var', 'smile'], ['', ' '], ['tok-op', '='], ['', ' '], ['tok-str', '"unforgettable"'], ['', '\n\n'],
    ['', '    '], ['tok-kw', 'return'], ['', ' '], ['tok-str', '"One of a kind."'], ['', '\n\n'],
    ['tok-call', 'execute_love'], ['tok-punct', '()'],
  ];

  const endingTokens = [
    ['tok-kw', 'If'], ['', ' '], ['tok-punct', '('], ['tok-var', 'you'], ['tok-punct', ')'], ['', ' '], ['tok-punct', '{'], ['', '\n'],
    ['', '    '], ['tok-var', 'happiness'], ['', ' '], ['tok-op', '='], ['', ' '], ['tok-str', "'forever'"], ['tok-punct', ';'], ['', '\n'],
    ['tok-punct', '}'],
  ];

  /* ========================================================================
     7. SCENE FLOW CONTROLLERS
     ======================================================================== */
  async function runCodingScene(token) {
    // Reset terminal state
    typedCodeEl.innerHTML = '';
    lineNumbersEl.innerHTML = '<span>1</span>';
    codeCursorEl.classList.remove('is-hidden');
    terminalOutputEl.classList.remove('is-visible', 'is-done');
    outputQuoteEl.classList.remove('is-visible');

    switchScene('code');

    // Brief cinematic pause before first keystroke
    if (!(await wait(780, token))) return;

    const finishedTyping = await typeTokens({
      tokens: pythonTokens,
      targetEl: typedCodeEl,
      onUpdate: updateLineNumbers,
      token,
      baseDelay: 38,
    });
    if (!finishedTyping) return;

    // Slight pause after execute_love() before running
    if (!(await wait(650, token))) return;
    codeCursorEl.classList.add('is-hidden');
    terminalOutputEl.classList.add('is-visible');

    if (!(await wait(950, token))) return;
    terminalOutputEl.classList.add('is-done');
    outputQuoteEl.classList.add('is-visible');

    // Hold so she can read and absorb the line
    if (!(await wait(2900, token))) return;

    await runVideoScene(token);
  }

  let videoEndedHandled = false;

  async function runVideoScene(token) {
    videoEndedHandled = false;
    videoFallback.hidden = true;
    videoProgressBar.style.width = '0%';
    enforceVideoMuted();

    // Pause and rewind video cleanly before revealing
    try {
      videoEl.pause();
      videoEl.currentTime = 0;
    } catch {
      // Safe fallback if metadata isn't ready yet
    }

    switchScene('video');

    if (!(await wait(320, token))) return;
    if (token !== runToken) return;

    enforceVideoMuted();
    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.catch((err) => {
        if (token !== runToken) return;
        // Show graceful fallback only when playback cannot proceed
        if (err && err.name === 'AbortError') return;
        videoFallbackMessage.textContent = 'Tap below to watch the moment.';
        videoRetryBtn.hidden = false;
        videoFallback.hidden = false;
      });
    }
  }

  videoEl.addEventListener('timeupdate', () => {
    if (!videoEl.duration || !Number.isFinite(videoEl.duration)) return;
    const pct = Math.min(100, (videoEl.currentTime / videoEl.duration) * 100);
    videoProgressBar.style.width = `${pct.toFixed(2)}%`;
  });

  videoEl.addEventListener('ended', async () => {
    if (videoEndedHandled || currentScene !== 'video') return;
    videoEndedHandled = true;
    videoProgressBar.style.width = '100%';

    // Music MUST continue untouched — only transition the visual scene.
    const token = runToken;
    if (!(await wait(650, token))) return;
    await runEndingScene(token);
  });

  videoEl.addEventListener('error', () => {
    if (currentScene !== 'video') return;
    videoFallbackMessage.textContent = 'Couldn’t load the video right now.';
    videoRetryBtn.hidden = false;
    videoFallback.hidden = false;
  });

  videoRetryBtn.addEventListener('click', () => {
    videoFallback.hidden = true;
    enforceVideoMuted();
    try {
      videoEl.load();
      videoEl.currentTime = 0;
    } catch {
      // ignore
    }
    videoEl.play().catch(() => {
      videoFallbackMessage.textContent = 'Unable to play this video in your browser.';
      videoRetryBtn.hidden = true;
      videoFallback.hidden = false;
    });
  });

  videoContinueBtn.addEventListener('click', () => {
    clearTimers();
    const token = ++runToken;
    runEndingScene(token);
  });

  async function runEndingScene(token) {
    // Reset reveal states
    [endingTitle, endingSubtitle, endingCodeCard, endingFinal, endingActions].forEach((el) => {
      el.classList.remove('is-visible');
    });
    endingTypedCodeEl.innerHTML = '';
    endingCursorEl.classList.remove('is-hidden');

    switchScene('ending');

    if (!(await wait(380, token))) return;
    endingTitle.classList.add('is-visible');

    if (!(await wait(950, token))) return;
    endingSubtitle.classList.add('is-visible');

    if (!(await wait(950, token))) return;
    endingCodeCard.classList.add('is-visible');

    if (!(await wait(450, token))) return;
    const typedOk = await typeTokens({
      tokens: endingTokens,
      targetEl: endingTypedCodeEl,
      token,
      baseDelay: 54,
    });
    if (!typedOk) return;

    if (!(await wait(650, token))) return;
    endingFinal.classList.add('is-visible');

    if (!(await wait(1600, token))) return;
    endingActions.classList.add('is-visible');
  }

  /* ========================================================================
     8. ENTRY & REPLAY HANDLERS (Never Restart Background Music)
     ======================================================================== */
  let entered = false;

  enterBtn.addEventListener('click', () => {
    if (entered) return;
    entered = true;
    enterBtn.disabled = true;

    // 1. Start JANIYE immediately from 0:00 at 70% volume.
    startMusicOnEntry();

    // 2. Kick off the cinematic coding experience.
    clearTimers();
    const token = ++runToken;
    runCodingScene(token);
  });

  replayVideoBtn.addEventListener('click', () => {
    // Replay ONLY the muted video — music continues seamlessly.
    clearTimers();
    const token = ++runToken;
    runVideoScene(token);
  });

  replayAllBtn.addEventListener('click', () => {
    // Replay Scenes 2 → 3 → 4 while keeping JANIYE playing uninterrupted.
    clearTimers();
    const token = ++runToken;
    runCodingScene(token);
  });

  /* ========================================================================
     9. SUBTLE FLOATING PARTICLES & TINY OUTLINE HEARTS CANVAS
     ======================================================================== */
  const canvas = document.getElementById('ambient-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;

  if (ctx && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles = [];

    function createParticle(initial = false) {
      const isHeart = Math.random() < 0.08;
      const isPink = Math.random() < 0.52;
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : height + 16,
        size: isHeart ? 5 + Math.random() * 5 : 0.8 + Math.random() * 2.1,
        speedY: isHeart ? 0.14 + Math.random() * 0.16 : 0.08 + Math.random() * 0.22,
        driftX: (Math.random() - 0.5) * 0.22,
        swayAmp: 0.2 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        alpha: isHeart ? 0.09 + Math.random() * 0.11 : 0.16 + Math.random() * 0.42,
        color: isPink ? '255, 131, 184' : '169, 149, 255',
        isHeart,
      };
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.min(54, Math.max(26, Math.floor((width * height) / 26000)));
      particles = Array.from({ length: targetCount }, () => createParticle(true));
    }

    function drawMiniHeart(x, y, size, color, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size / 12, size / 12);
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.bezierCurveTo(-6, -1.5, -10, -5.5, -5.5, -9);
      ctx.bezierCurveTo(-2.8, -11, 0, -8.5, 0, -6.2);
      ctx.bezierCurveTo(0, -8.5, 2.8, -11, 5.5, -9);
      ctx.bezierCurveTo(10, -5.5, 6, -1.5, 0, 4);
      ctx.closePath();
      ctx.strokeStyle = `rgba(${color}, ${alpha})`;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }

    let lastTime = 0;
    function tick(now) {
      const dt = Math.min(48, lastTime ? now - lastTime : 16) / 16.666;
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += 0.014 * dt;
        p.y -= p.speedY * dt;
        p.x += (p.driftX + Math.sin(p.phase) * p.swayAmp * 0.25) * dt;

        if (p.y < -20 || p.x < -20 || p.x > width + 20) {
          particles[i] = createParticle(false);
          continue;
        }

        const twinkle = 0.72 + 0.28 * Math.sin(p.phase * 1.8);
        const alpha = p.alpha * twinkle;

        if (p.isHeart) {
          drawMiniHeart(p.x, p.y, p.size, p.color, alpha);
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${p.color}, ${alpha})`;
          ctx.fill();
        }
      }

      requestAnimationFrame(tick);
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });
    requestAnimationFrame(tick);
  }

  // Expose minimal read-only debug reference on window for easy QA verification? No need to clutter globals.
})();
