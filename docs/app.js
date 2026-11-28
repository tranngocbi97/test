(() => {
  'use strict';

  // =========================================================================
  // 1. Curriculum & State Store (Offline-First via localStorage)
  // =========================================================================

  const TEXTBOOKS = [
    { id: 'KNTT', name: 'Kết nối tri thức', tag: 'KNTT' },
    { id: 'CTST', name: 'Chân trời sáng tạo', tag: 'CTST' },
    { id: 'CD', name: 'Cánh Diều', tag: 'Cánh Diều' }
  ];

  const ISLANDS = [
    {
      id: 1,
      title: 'Đảo Số Đếm 0–10',
      subtitle: 'Đếm số & So sánh (<, >, =)',
      icon: '🔢',
      color: '#7AE7C7',
      greeting: 'Chào mừng bé đến Đảo Số Đếm! Mình cùng đếm từ 0 đến 10 và so sánh số nhé!'
    },
    {
      id: 2,
      title: 'Đảo Cộng Trừ 10',
      subtitle: 'Phép cộng, phép trừ trong phạm vi 10',
      icon: '🍎',
      color: '#FFAAA6',
      greeting: 'Đến Đảo Cộng Trừ rồi! Bé hãy kéo những quả táo vào giỏ để làm phép tính nhé!'
    },
    {
      id: 3,
      title: 'Đảo Hình Khối',
      subtitle: 'Hình phẳng, khối lập phương, khối hộp',
      icon: '🧊',
      color: '#A8D8EA',
      greeting: 'Đây là Đảo Hình Khối! Cùng ghép hình tròn, vuông, tam giác và khối lập phương nào!'
    },
    {
      id: 4,
      title: 'Đảo Thước & Đồng Hồ',
      subtitle: 'Đo độ dài (cm) & Xem giờ đúng',
      icon: '⏰',
      color: '#FFD3B6',
      greeting: 'Chào bé đến Đảo Đo Lường! Mình cùng xem đồng hồ giờ đúng và đo xăng-ti-mét nhé!'
    },
    {
      id: 5,
      title: 'Vương Quốc 100',
      subtitle: 'Số tròn chục, cộng trừ phạm vi 100',
      icon: '👑',
      color: '#7AE7C7',
      greeting: 'Hoan hô! Bé đã tới Vương Quốc 100! Cùng khám phá chục và đơn vị nhé!'
    }
  ];

  const STORAGE_KEY = 'mv1_pwa_progress_v1';

  const defaultState = () => ({
    textbook: 'KNTT',
    muted: false,
    freeExplore: false,
    unlocked: [1],
    stars: {}
  });

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        ...defaultState(),
        ...parsed,
        unlocked: Array.from(new Set([1, ...(parsed.unlocked || [])]))
      };
    } catch {
      return defaultState();
    }
  }

  let appState = loadState();
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    } catch {
      // Ignore private browsing quota errors
    }
  }

  function isIslandUnlocked(id) {
    return appState.freeExplore || appState.unlocked.includes(id);
  }

  function getStars(id) {
    return appState.stars[id] || 0;
  }

  function recordCompletion(islandId, stars) {
    const clamped = Math.max(1, Math.min(3, stars));
    appState.stars[islandId] = Math.max(getStars(islandId), clamped);
    if (!appState.unlocked.includes(islandId)) appState.unlocked.push(islandId);
    if (islandId < 5 && !appState.unlocked.includes(islandId + 1)) {
      appState.unlocked.push(islandId + 1);
    }
    saveState();
  }

  // =========================================================================
  // 2. Audio Manager (Web Audio API + Dynamic Ducking + vi-VN Speech)
  // =========================================================================

  const AudioEngine = (() => {
    let ctx = null;
    const buffers = {};
    let bgmSource = null;
    let bgmGain = null;
    let unlocked = false;
    const NORMAL_BGM = 0.24;
    const DUCKED_BGM = 0.05;

    const SFX_FILES = {
      button_tap: './audio/button_tap.wav',
      success_sparkle: './audio/success_sparkle.wav',
      gentle_try_again: './audio/gentle_try_again.wav',
      fanfare: './audio/fanfare.wav',
      bgm_gentle: './audio/bgm_gentle.wav'
    };

    function ensureContext() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ctx = new AC();
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    async function loadBuffer(key) {
      if (buffers[key]) return buffers[key];
      const audioCtx = ensureContext();
      if (!audioCtx) return null;
      try {
        const res = await fetch(SFX_FILES[key]);
        const arr = await res.arrayBuffer();
        const decoded = await audioCtx.decodeAudioData(arr);
        buffers[key] = decoded;
        return decoded;
      } catch {
        return null;
      }
    }

    async function unlockAndStartBGM() {
      if (unlocked) return;
      unlocked = true;
      ensureContext();
      await Promise.all(Object.keys(SFX_FILES).map(loadBuffer));
      startBGM();
    }

    function startBGM() {
      const audioCtx = ensureContext();
      if (!audioCtx || bgmSource || !buffers.bgm_gentle) return;
      bgmGain = audioCtx.createGain();
      bgmGain.gain.value = appState.muted ? 0 : NORMAL_BGM;
      bgmGain.connect(audioCtx.destination);

      const src = audioCtx.createBufferSource();
      src.buffer = buffers.bgm_gentle;
      src.loop = true;
      src.connect(bgmGain);
      src.start(0);
      bgmSource = src;
    }

    function duckBGM(duck) {
      if (!bgmGain || !ctx) return;
      const target = appState.muted ? 0 : (duck ? DUCKED_BGM : NORMAL_BGM);
      bgmGain.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
    }

    function syncMute() {
      if (appState.muted && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      duckBGM(false);
    }

    async function playSFX(key) {
      if (appState.muted) return;
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      const buf = buffers[key] || (await loadBuffer(key));
      if (!buf) return;
      const src = audioCtx.createBufferSource();
      const gain = audioCtx.createGain();
      gain.gain.value = 0.9;
      src.buffer = buf;
      src.connect(gain);
      gain.connect(audioCtx.destination);
      src.start(0);
    }

    function speak(text, { interrupt = true } = {}) {
      if (appState.muted || !('speechSynthesis' in window)) return;
      try {
        if (interrupt) window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(text);
        utt.lang = 'vi-VN';
        utt.rate = 0.92;
        utt.pitch = 1.12;
        const voices = window.speechSynthesis.getVoices();
        const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
        if (viVoice) utt.voice = viVoice;
        utt.onstart = () => duckBGM(true);
        utt.onend = () => duckBGM(false);
        utt.onerror = () => duckBGM(false);
        window.speechSynthesis.speak(utt);
      } catch {
        duckBGM(false);
      }
    }

    function speakNumber(n) {
      const words = {
        0: 'không', 1: 'một', 2: 'hai', 3: 'ba', 4: 'bốn',
        5: 'năm', 6: 'sáu', 7: 'bảy', 8: 'tám', 9: 'chín', 10: 'mười'
      };
      speak(words[n] || String(n));
    }

    return { unlockAndStartBGM, playSFX, speak, speakNumber, syncMute };
  })();

  function hapticTap() {
    if (navigator.vibrate) navigator.vibrate(14);
  }

  function hapticSuccess() {
    if (navigator.vibrate) navigator.vibrate([20, 40, 30]);
  }

  // =========================================================================
  // 3. Confetti Particle System
  // =========================================================================

  const Confetti = (() => {
    const canvas = document.getElementById('confetti-canvas');
    const ctx = canvas.getContext('2d');
    const COLORS = ['#7AE7C7', '#FFAAA6', '#FFD3B6', '#A8D8EA', '#F59E0B'];
    let particles = [];
    let rafId = null;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    function burst(count = 65) {
      resize();
      for (let i = 0; i < count; i++) {
        particles.push({
          x: canvas.width * (0.2 + Math.random() * 0.6),
          y: canvas.height * 0.25,
          vx: (Math.random() - 0.5) * 9,
          vy: -Math.random() * 9 - 2,
          size: 7 + Math.random() * 7,
          color: COLORS[i % COLORS.length],
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.25,
          life: 1
        });
      }
      if (!rafId) loop();
    }

    function loop() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles = particles.filter((p) => p.life > 0 && p.y < canvas.height + 30);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28;
        p.rot += p.vRot;
        p.life -= 0.011;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        ctx.restore();
      }
      if (particles.length > 0) {
        rafId = requestAnimationFrame(loop);
      } else {
        rafId = null;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    return { burst };
  })();

  // =========================================================================
  // 4. Shared UI Helpers (Mascot, TopBar, Drag-and-Drop, Victory)
  // =========================================================================

  const topBarEl = document.getElementById('top-bar');
  const mascotBarEl = document.getElementById('mascot-bar');
  const mainStageEl = document.getElementById('main-stage');
  let currentMessage = 'Xin chào! Chạm vào Đảo Số Đếm để bắt đầu chuyến phiêu lưu Toán lớp 1 nhé!';
  let currentIslandId = null;
  let replayHandler = null;

  function renderMascot(message) {
    currentMessage = message;
    mascotBarEl.innerHTML = `
      <button id="mascot-speak-btn" class="mascot-avatar-btn" type="button" aria-label="Nghe Bé Thỏ Bông nói">
        <svg width="64" height="64" viewBox="0 0 80 80" aria-hidden="true">
          <ellipse cx="28" cy="20" rx="8" ry="18" transform="rotate(-12 28 20)" fill="#fff" stroke="#A8D8EA" stroke-width="2"/>
          <ellipse cx="28" cy="21" rx="4" ry="11" transform="rotate(-12 28 21)" fill="#FFAAA6"/>
          <ellipse cx="52" cy="20" rx="8" ry="18" transform="rotate(12 52 20)" fill="#fff" stroke="#A8D8EA" stroke-width="2"/>
          <ellipse cx="52" cy="21" rx="4" ry="11" transform="rotate(12 52 21)" fill="#FFAAA6"/>
          <circle cx="40" cy="48" r="22" fill="#fff" stroke="#A8D8EA" stroke-width="2"/>
          <circle cx="28" cy="52" r="4.5" fill="#FFAAA6" opacity="0.7"/>
          <circle cx="52" cy="52" r="4.5" fill="#FFAAA6" opacity="0.7"/>
          <circle cx="32" cy="44" r="3.2" fill="#1B2A4A"/>
          <circle cx="48" cy="44" r="3.2" fill="#1B2A4A"/>
          <circle cx="33" cy="43" r="1.1" fill="#fff"/>
          <circle cx="49" cy="43" r="1.1" fill="#fff"/>
          <ellipse cx="40" cy="50" rx="3.5" ry="2.5" fill="#D65858"/>
          <path d="M35 55 Q40 60 45 55" fill="none" stroke="#1B2A4A" stroke-width="2.2" stroke-linecap="round"/>
        </svg>
      </button>
      <div class="speech-bubble">
        <div class="speech-name">Bé Thỏ Bông 🔊</div>
        <div class="speech-text">${message}</div>
      </div>
    `;
    document.getElementById('mascot-speak-btn').addEventListener('click', () => {
      AudioEngine.unlockAndStartBGM();
      AudioEngine.playSFX('button_tap');
      AudioEngine.speak(currentMessage);
    });
  }

  function triggerNudge(el) {
    if (!el) return;
    el.classList.remove('nudge');
    void el.offsetWidth;
    el.classList.add('nudge');
  }

  function makeDraggable(el, { getDropZones, onDropZone, onMiss }) {
    let startX = 0;
    let startY = 0;
    let dragging = false;

    el.addEventListener('pointerdown', (e) => {
      AudioEngine.unlockAndStartBGM();
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      el.classList.add('dragging');
      el.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.1)`;
    });

    el.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('dragging');
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const moved = Math.hypot(dx, dy);

      if (moved < 8) {
        el.style.transform = '';
        if (onMiss) onMiss(true);
        return;
      }

      const zones = getDropZones();
      const hit = zones.find((z) => {
        const r = z.rect;
        return e.clientX >= r.left - 20 && e.clientX <= r.right + 20 &&
               e.clientY >= r.top - 20 && e.clientY <= r.bottom + 20;
      });

      el.style.transition = 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)';
      el.style.transform = '';
      setTimeout(() => { el.style.transition = ''; }, 320);

      if (hit) {
        onDropZone(hit.id);
      } else if (onMiss) {
        onMiss(false);
      }
    });
  }

  function renderGameHeader(title, roundIdx, totalRounds) {
    const dots = Array.from({ length: totalRounds }, (_, i) =>
      `<span class="progress-dot ${i <= roundIdx ? 'active' : ''}"></span>`
    ).join('');

    topBarEl.innerHTML = `
      <button id="back-map-btn" class="btn-child btn-white" type="button" aria-label="Quay lại bản đồ">⬅️</button>
      <div style="text-align:center; flex:1;">
        <div style="font-size:19px; font-weight:900;">${title}</div>
        <div class="progress-dots">${dots}</div>
      </div>
      <button id="repeat-voice-btn" class="btn-child btn-yellow" type="button" aria-label="Nghe lại hướng dẫn">🔊</button>
    `;

    document.getElementById('back-map-btn').addEventListener('click', () => {
      AudioEngine.playSFX('button_tap');
      renderHome();
    });
    document.getElementById('repeat-voice-btn').addEventListener('click', () => {
      AudioEngine.playSFX('button_tap');
      AudioEngine.speak(currentMessage);
    });
  }

  function showVictory(islandId, mistakes, onReplay) {
    const stars = mistakes === 0 ? 3 : (mistakes <= 2 ? 2 : 1);
    recordCompletion(islandId, stars);
    replayHandler = onReplay;

    const island = ISLANDS.find((i) => i.id === islandId);
    document.getElementById('victory-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    document.getElementById('victory-subtitle').textContent = `Bé đã hoàn thành ${island.title}!`;
    document.getElementById('victory-modal').classList.remove('hidden');

    Confetti.burst(95);
    hapticSuccess();
    AudioEngine.playSFX('fanfare');
    AudioEngine.speak(`Hoan hô! Bé đã hoàn thành ${island.title} với ${stars} ngôi sao!`);
  }

  // =========================================================================
  // 5. Home Screen: World Map View
  // =========================================================================

  function renderHome() {
    currentIslandId = null;
    const tb = TEXTBOOKS.find((t) => t.id === appState.textbook) || TEXTBOOKS[0];
    const totalStars = ISLANDS.reduce((sum, i) => sum + getStars(i.id), 0);

    topBarEl.innerHTML = `
      <div>
        <h1 class="brand-title">MathVenture 1</h1>
        <div class="brand-meta">
          <span>Toán Lớp 1 • GDPT 2018</span>
          <span class="badge-pill">${tb.tag}</span>
        </div>
      </div>
      <div class="header-actions">
        <div class="star-pill">⭐ ${totalStars}/15</div>
        <button id="mute-btn" class="btn-child btn-yellow" type="button" aria-label="Bật/tắt âm thanh">
          ${appState.muted ? '🔇' : '🔊'}
        </button>
        <button id="open-settings-btn" class="btn-child btn-white" type="button" aria-label="Góc phụ huynh">⚙️</button>
      </div>
    `;

    document.getElementById('mute-btn').addEventListener('click', () => {
      AudioEngine.unlockAndStartBGM();
      appState.muted = !appState.muted;
      saveState();
      AudioEngine.syncMute();
      if (!appState.muted) AudioEngine.playSFX('button_tap');
      renderHome();
    });

    document.getElementById('open-settings-btn').addEventListener('click', () => {
      AudioEngine.unlockAndStartBGM();
      AudioEngine.playSFX('button_tap');
      openSettingsModal();
    });

    renderMascot('Xin chào! Chạm vào Đảo Số Đếm để bắt đầu chuyến phiêu lưu Toán lớp 1 nhé!');

    const alignments = ['left', 'right', 'left', 'right', 'center'];
    mainStageEl.innerHTML = `
      <div class="map-wrapper">
        ${ISLANDS.map((island, idx) => {
          const unlocked = isIslandUnlocked(island.id);
          const stars = getStars(island.id);
          const starsHtml = '★'.repeat(stars) + '☆'.repeat(3 - stars);
          return `
            <div class="island-row ${alignments[idx]}">
              <button class="island-card ${unlocked ? '' : 'locked'}" data-island="${island.id}" type="button">
                <div class="island-orb" style="background:${unlocked ? island.color : '#e2e8f0'}">
                  <span class="island-num">${island.id}</span>
                  <span>${unlocked ? island.icon : '🔒'}</span>
                </div>
                <div class="island-info">
                  <h3>${island.title}</h3>
                  <p>${island.subtitle}</p>
                  <div class="island-stars" style="color:${stars > 0 ? '#F59E0B' : '#94a3b8'}">${starsHtml}</div>
                </div>
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;

    mainStageEl.querySelectorAll('.island-card').forEach((card) => {
      card.addEventListener('click', () => {
        AudioEngine.unlockAndStartBGM();
        const id = Number(card.dataset.island);
        const island = ISLANDS.find((i) => i.id === id);
        if (!isIslandUnlocked(id)) {
          triggerNudge(card);
          AudioEngine.playSFX('gentle_try_again');
          const msg = `Bé hãy hoàn thành đảo trước để mở khóa ${island.title} nhé!`;
          renderMascot(msg);
          AudioEngine.speak(msg);
          return;
        }
        AudioEngine.playSFX('button_tap');
        launchIsland(id);
      });
    });
  }

  function launchIsland(id) {
    currentIslandId = id;
    if (id === 1) startCountingGame();
    else if (id === 2) startAppleSumGame();
    else if (id === 3) startShapeMatcherGame();
    else if (id === 4) startClockAndRulerGame();
    else if (id === 5) startNumbers100Game();
  }

  // =========================================================================
  // 6. Island 1: Counting (0-10) & Drag-and-Drop Comparison (<, =, >)
  // =========================================================================

  function startCountingGame() {
    const rounds = [
      { type: 'count', count: 4, emoji: '🍓', name: 'quả dâu', prompt: 'Chạm để đếm số quả dâu, rồi kéo số đúng vào ô trống nhé!' },
      { type: 'count', count: 7, emoji: '⭐️', name: 'ngôi sao', prompt: 'Bé hãy chạm đếm các ngôi sao từ 1 đến 7 nào!' },
      { type: 'compare', left: 5, right: 3, lEmoji: '🍎', rEmoji: '🍊', prompt: 'Kéo dấu <, = hoặc > vào giữa hai nhóm quả nhé!' },
      { type: 'compare', left: 4, right: 6, lEmoji: '🐥', rEmoji: '🦋', prompt: 'So sánh số vịt con và số bướm rồi kéo dấu vào giữa nhé!' }
    ];
    let roundIdx = 0;
    let mistakes = 0;

    function renderRound() {
      const r = rounds[roundIdx];
      renderGameHeader('Đảo Số Đếm 0–10', roundIdx, rounds.length);
      renderMascot(r.prompt);
      AudioEngine.speak(r.prompt);

      if (r.type === 'count') {
        const tappedOrder = [];
        let resolved = false;
        const opts = new Set([r.count]);
        while (opts.size < 3) {
          opts.add(Math.max(1, Math.min(10, r.count + Math.floor(Math.random() * 5) - 2)));
        }
        const sortedOpts = Array.from(opts).sort((a, b) => a - b);

        mainStageEl.innerHTML = `
          <div class="game-panel">
            <div class="count-grid">
              ${Array.from({ length: r.count }, (_, idx) => `
                <button class="count-item-btn" data-idx="${idx}" type="button">${r.emoji}</button>
              `).join('')}
            </div>
          </div>
          <div class="answer-row">
            <span style="font-size:21px; font-weight:900;">Có tất cả:</span>
            <div id="count-drop" class="drop-zone">?</div>
          </div>
          <div class="tray-row">
            ${sortedOpts.map((n) => `
              <button class="btn-child btn-pink draggable-tile" data-val="${n}" type="button">${n}</button>
            `).join('')}
          </div>
        `;

        mainStageEl.querySelectorAll('.count-item-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.dataset.idx);
            hapticTap();
            btn.classList.add('pop');
            setTimeout(() => btn.classList.remove('pop'), 220);

            if (!tappedOrder.includes(idx)) {
              tappedOrder.push(idx);
              btn.classList.add('counted');
              btn.innerHTML = `${r.emoji}<span class="count-badge">${tappedOrder.length}</span>`;
              AudioEngine.speakNumber(tappedOrder.length);
              if (tappedOrder.length === r.count) {
                renderMascot(`Giỏi quá! Bé đếm được ${r.count} ${r.name}. Kéo số ${r.count} vào ô nhé!`);
              }
            } else {
              AudioEngine.speakNumber(tappedOrder.indexOf(idx) + 1);
            }
          });
        });

        const dropEl = document.getElementById('count-drop');
        function checkAnswer(val) {
          if (resolved) return;
          if (val === r.count) {
            resolved = true;
            dropEl.textContent = String(val);
            dropEl.classList.add('filled');
            Confetti.burst(45);
            hapticSuccess();
            AudioEngine.playSFX('success_sparkle');
            const msg = `Hoan hô! Đúng là ${r.count} rồi!`;
            renderMascot(msg);
            AudioEngine.speak(msg);
            setTimeout(() => {
              if (roundIdx + 1 < rounds.length) {
                roundIdx++;
                renderRound();
              } else {
                showVictory(1, mistakes, startCountingGame);
              }
            }, 1450);
          } else {
            mistakes++;
            triggerNudge(dropEl);
            AudioEngine.playSFX('gentle_try_again');
            const hint = 'Suýt đúng rồi! Bé chạm vào từng hình để đếm lại cùng Thỏ Bông nhé!';
            renderMascot(hint);
            AudioEngine.speak(hint);
          }
        }

        mainStageEl.querySelectorAll('.draggable-tile').forEach((tile) => {
          const val = Number(tile.dataset.val);
          makeDraggable(tile, {
            getDropZones: () => [{ id: 'count', rect: dropEl.getBoundingClientRect() }],
            onDropZone: () => checkAnswer(val),
            onMiss: (wasTap) => { if (wasTap) checkAnswer(val); }
          });
        });
      } else {
        let resolved = false;
        const expected = r.left < r.right ? '<' : (r.left > r.right ? '>' : '=');
        const spokenSign = { '<': 'bé hơn', '=': 'bằng', '>': 'lớn hơn' };

        mainStageEl.innerHTML = `
          <div class="compare-stage">
            <div class="compare-group">
              <div class="compare-emojis">${r.lEmoji.repeat(r.left)}</div>
              <span class="compare-num">${r.left}</span>
            </div>
            <div id="sign-drop" class="drop-zone">?</div>
            <div class="compare-group" style="border-color: var(--yellow);">
              <div class="compare-emojis">${r.rEmoji.repeat(r.right)}</div>
              <span class="compare-num" style="background: rgba(255,211,182,0.75);">${r.right}</span>
            </div>
          </div>
          <div class="tray-row">
            ${['<', '=', '>'].map((s) => `
              <button class="btn-child btn-pink draggable-tile" data-sign="${s}" type="button" style="font-size:30px;">${s}</button>
            `).join('')}
          </div>
        `;

        const dropEl = document.getElementById('sign-drop');
        function checkSign(sign) {
          if (resolved) return;
          if (sign === expected) {
            resolved = true;
            dropEl.textContent = sign;
            dropEl.classList.add('filled');
            Confetti.burst(45);
            hapticSuccess();
            AudioEngine.playSFX('success_sparkle');
            const msg = `Chính xác! ${r.left} ${spokenSign[sign]} ${r.right}!`;
            renderMascot(msg);
            AudioEngine.speak(msg);
            setTimeout(() => {
              if (roundIdx + 1 < rounds.length) {
                roundIdx++;
                renderRound();
              } else {
                showVictory(1, mistakes, startCountingGame);
              }
            }, 1450);
          } else {
            mistakes++;
            triggerNudge(dropEl);
            AudioEngine.playSFX('gentle_try_again');
            const hint = 'Gần đúng rồi! Bé thử xem bên nào có nhiều hơn nhé!';
            renderMascot(hint);
            AudioEngine.speak(hint);
          }
        }

        mainStageEl.querySelectorAll('.draggable-tile').forEach((tile) => {
          const sign = tile.dataset.sign;
          makeDraggable(tile, {
            getDropZones: () => [{ id: 'sign', rect: dropEl.getBoundingClientRect() }],
            onDropZone: () => checkSign(sign),
            onMiss: (wasTap) => { if (wasTap) checkSign(sign); }
          });
        });
      }
    }

    renderRound();
  }

  // =========================================================================
  // 7. Island 2: DragDropSumView (Addition within 10)
  // =========================================================================

  function startAppleSumGame() {
    const rounds = [
      { a: 2, b: 3 },
      { a: 4, b: 2 },
      { a: 5, b: 4 },
      { a: 6, b: 3 }
    ];
    let roundIdx = 0;
    let mistakes = 0;

    function renderRound() {
      const r = rounds[roundIdx];
      const total = r.a + r.b;
      let leftCount = 0;
      let rightCount = 0;

      renderGameHeader('Đảo Cộng Trừ 10', roundIdx, rounds.length);
      const startMsg = `Kéo ${r.a} quả táo vào Giỏ A và ${r.b} quả vào Giỏ B nhé!`;
      renderMascot(startMsg);
      AudioEngine.speak(startMsg);

      const opts = new Set([total]);
      while (opts.size < 3) {
        opts.add(Math.max(2, Math.min(10, total + Math.floor(Math.random() * 5) - 2)));
      }
      const sortedOpts = Array.from(opts).sort((a, b) => a - b);

      mainStageEl.innerHTML = `
        <div class="equation-row" id="eq-banner">
          <div class="eq-pill"><span class="val" id="eq-a">0</span><span class="sub">mục tiêu ${r.a}</span></div>
          <span style="font-size:28px;font-weight:900;">+</span>
          <div class="eq-pill" style="background:rgba(255,211,182,0.7)"><span class="val" id="eq-b">0</span><span class="sub">mục tiêu ${r.b}</span></div>
          <span style="font-size:28px;font-weight:900;">=</span>
          <div class="eq-pill" style="background:rgba(122,231,199,0.65)"><span class="val" id="eq-sum">?</span></div>
        </div>
        <div class="baskets-grid">
          <div id="basket-a" class="basket-box">
            <div style="font-weight:800;">Giỏ A (<span id="ba-cnt">0</span>/${r.a})</div>
            <div id="ba-items" class="basket-items"></div>
          </div>
          <div id="basket-b" class="basket-box" style="border-color:var(--gold);">
            <div style="font-weight:800;">Giỏ B (<span id="bb-cnt">0</span>/${r.b})</div>
            <div id="bb-items" class="basket-items"></div>
          </div>
        </div>
        <div id="apple-tray" class="game-panel tray-row">
          ${Array.from({ length: total }, (_, idx) => `
            <button class="btn-child btn-white draggable-tile" data-apple="${idx}" type="button" style="font-size:34px;">🍎</button>
          `).join('')}
        </div>
        <div id="sum-choices" class="tray-row hidden">
          ${sortedOpts.map((n) => `
            <button class="btn-child btn-pink sum-opt-btn" data-val="${n}" type="button">${n}</button>
          `).join('')}
        </div>
      `;

      const basketA = document.getElementById('basket-a');
      const basketB = document.getElementById('basket-b');
      const banner = document.getElementById('eq-banner');

      function updateBasketsUI(appleEl) {
        appleEl.remove();
        document.getElementById('eq-a').textContent = String(leftCount);
        document.getElementById('eq-b').textContent = String(rightCount);
        document.getElementById('ba-cnt').textContent = String(leftCount);
        document.getElementById('bb-cnt').textContent = String(rightCount);
        document.getElementById('ba-items').textContent = '🍎'.repeat(leftCount);
        document.getElementById('bb-items').textContent = '🍎'.repeat(rightCount);

        if (leftCount === r.a && rightCount === r.b) {
          document.getElementById('apple-tray').classList.add('hidden');
          document.getElementById('sum-choices').classList.remove('hidden');
          const msg = `Giỏi quá! ${r.a} cộng ${r.b} bằng mấy nào?`;
          renderMascot(msg);
          AudioEngine.speak(msg);
        }
      }

      mainStageEl.querySelectorAll('[data-apple]').forEach((apple) => {
        makeDraggable(apple, {
          getDropZones: () => [
            { id: 'A', rect: basketA.getBoundingClientRect() },
            { id: 'B', rect: basketB.getBoundingClientRect() }
          ],
          onDropZone: (zoneId) => {
            if (zoneId === 'A') {
              if (leftCount < r.a) {
                leftCount++;
                hapticTap();
                AudioEngine.playSFX('button_tap');
                AudioEngine.speakNumber(leftCount);
                updateBasketsUI(apple);
              } else {
                triggerNudge(banner);
                AudioEngine.playSFX('gentle_try_again');
                const hint = `Giỏ A đủ ${r.a} quả rồi, bé kéo sang Giỏ B nhé!`;
                renderMascot(hint);
                AudioEngine.speak(hint);
              }
            } else {
              if (rightCount < r.b) {
                rightCount++;
                hapticTap();
                AudioEngine.playSFX('button_tap');
                AudioEngine.speakNumber(rightCount);
                updateBasketsUI(apple);
              } else {
                triggerNudge(banner);
                AudioEngine.playSFX('gentle_try_again');
                const hint = `Giỏ B đủ ${r.b} quả rồi, bé kéo sang Giỏ A nhé!`;
                renderMascot(hint);
                AudioEngine.speak(hint);
              }
            }
          }
        });
      });

      mainStageEl.querySelectorAll('.sum-opt-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.val);
          if (val === total) {
            document.getElementById('eq-sum').textContent = String(val);
            Confetti.burst(45);
            hapticSuccess();
            AudioEngine.playSFX('success_sparkle');
            const msg = `Chính xác! ${r.a} cộng ${r.b} bằng ${total}!`;
            renderMascot(msg);
            AudioEngine.speak(msg);
            setTimeout(() => {
              if (roundIdx + 1 < rounds.length) {
                roundIdx++;
                renderRound();
              } else {
                showVictory(2, mistakes, startAppleSumGame);
              }
            }, 1450);
          } else {
            mistakes++;
            triggerNudge(banner);
            AudioEngine.playSFX('gentle_try_again');
            const hint = 'Suýt đúng rồi! Bé đếm tất cả táo trong cả hai giỏ nhé!';
            renderMascot(hint);
            AudioEngine.speak(hint);
          }
        });
      });
    }

    renderRound();
  }

  // =========================================================================
  // 8. Island 3: ShapeMatcherGameView (2D Shapes & 3D Solids)
  // =========================================================================

  const SHAPE_DEFS = {
    circle: { name: 'Hình tròn', color: '#FFAAA6' },
    square: { name: 'Hình vuông', color: '#7AE7C7' },
    triangle: { name: 'Hình tam giác', color: '#FFD3B6' },
    rectangle: { name: 'Hình chữ nhật', color: '#A8D8EA' },
    cube: { name: 'Khối lập phương', color: '#7AE7C7' },
    prism: { name: 'Khối hộp chữ nhật', color: '#A8D8EA' }
  };

  function shapeSVG(kind, silhouette) {
    const fill = silhouette ? 'rgba(62,80,108,0.22)' : SHAPE_DEFS[kind].color;
    const stroke = silhouette ? 'rgba(62,80,108,0.45)' : '#1B2A4A';

    if (kind === 'circle') {
      return `<svg width="68" height="68" viewBox="0 0 80 80"><circle cx="40" cy="40" r="30" fill="${fill}" stroke="${stroke}" stroke-width="4"/></svg>`;
    }
    if (kind === 'square') {
      return `<svg width="68" height="68" viewBox="0 0 80 80"><rect x="14" y="14" width="52" height="52" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="4"/></svg>`;
    }
    if (kind === 'triangle') {
      return `<svg width="68" height="68" viewBox="0 0 80 80"><polygon points="40,10 70,68 10,68" fill="${fill}" stroke="${stroke}" stroke-width="4" stroke-linejoin="round"/></svg>`;
    }
    if (kind === 'rectangle') {
      return `<svg width="74" height="68" viewBox="0 0 90 80"><rect x="8" y="20" width="74" height="40" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="4"/></svg>`;
    }
    if (kind === 'cube') {
      return `<svg width="68" height="68" viewBox="0 0 80 80">
        <polygon points="16,28 32,14 66,14 50,28" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/>
        <polygon points="50,28 66,14 66,50 50,64" fill="${fill}" opacity="0.8" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/>
        <rect x="16" y="28" width="34" height="36" fill="${fill}" stroke="${stroke}" stroke-width="3"/>
      </svg>`;
    }
    return `<svg width="76" height="68" viewBox="0 0 96 80">
      <polygon points="10,32 28,16 86,16 68,32" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="68,32 86,16 86,48 68,64" fill="${fill}" opacity="0.8" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/>
      <rect x="10" y="32" width="58" height="32" fill="${fill}" stroke="${stroke}" stroke-width="3"/>
    </svg>`;
  }

  function startShapeMatcherGame() {
    const rounds = [
      ['circle', 'square', 'triangle', 'rectangle'],
      ['square', 'rectangle', 'cube', 'prism']
    ];
    let roundIdx = 0;
    let mistakes = 0;

    function renderRound() {
      const shapes = rounds[roundIdx];
      const matched = new Set();
      const shuffled = [...shapes].sort(() => Math.random() - 0.5);

      renderGameHeader('Đảo Hình Khối', roundIdx, rounds.length);
      const msg = roundIdx === 0
        ? 'Bé hãy kéo hình tròn, hình vuông, tam giác và chữ nhật vào đúng chỗ nhé!'
        : 'Giỏi lắm! Bây giờ bé ghép thêm khối lập phương và khối hộp chữ nhật nào!';
      renderMascot(msg);
      AudioEngine.speak(msg);

      mainStageEl.innerHTML = `
        <div class="game-panel shapes-grid" id="shape-board">
          ${shapes.map((k) => `
            <div class="shape-slot" data-slot="${k}">
              <div class="slot-gfx">${shapeSVG(k, true)}</div>
              <div class="shape-label">${SHAPE_DEFS[k].name}</div>
            </div>
          `).join('')}
        </div>
        <div class="tray-row" id="shape-tray">
          ${shuffled.map((k) => `
            <button class="btn-child btn-white draggable-tile" data-shape="${k}" type="button" style="padding:8px 12px;">
              ${shapeSVG(k, false)}
            </button>
          `).join('')}
        </div>
      `;

      const board = document.getElementById('shape-board');

      mainStageEl.querySelectorAll('[data-shape]').forEach((tile) => {
        const kind = tile.dataset.shape;
        makeDraggable(tile, {
          getDropZones: () => Array.from(mainStageEl.querySelectorAll('[data-slot]')).map((el) => ({
            id: el.dataset.slot,
            rect: el.getBoundingClientRect(),
            el
          })),
          onDropZone: (slotId) => {
            if (slotId === kind) {
              matched.add(kind);
              tile.remove();
              const slotEl = mainStageEl.querySelector(`[data-slot="${slotId}"]`);
              slotEl.classList.add('matched');
              slotEl.querySelector('.slot-gfx').innerHTML = shapeSVG(kind, false);

              Confetti.burst(35);
              hapticSuccess();
              AudioEngine.playSFX('success_sparkle');
              const okMsg = `Đúng rồi! Đây là ${SHAPE_DEFS[kind].name.toLowerCase()}!`;
              renderMascot(okMsg);
              AudioEngine.speak(okMsg);

              if (matched.size === shapes.length) {
                setTimeout(() => {
                  if (roundIdx + 1 < rounds.length) {
                    roundIdx++;
                    renderRound();
                  } else {
                    showVictory(3, mistakes, startShapeMatcherGame);
                  }
                }, 1350);
              }
            } else {
              mistakes++;
              triggerNudge(board);
              AudioEngine.playSFX('gentle_try_again');
              const hint = `Hình này chưa khớp ô đó rồi, bé tìm bóng giống ${SHAPE_DEFS[kind].name.toLowerCase()} nhé!`;
              renderMascot(hint);
              AudioEngine.speak(hint);
            }
          }
        });
      });
    }

    renderRound();
  }

  // =========================================================================
  // 9. Island 4: ClockGameView (Analog Clock + CM Ruler)
  // =========================================================================

  function startClockAndRulerGame() {
    const rounds = [
      { type: 'clock', target: 3 },
      { type: 'clock', target: 7 },
      { type: 'clock', target: 10 },
      { type: 'ruler', length: 6, item: 'cây bút chì', emoji: '✏️' }
    ];
    let roundIdx = 0;
    let mistakes = 0;

    function renderRound() {
      const r = rounds[roundIdx];
      renderGameHeader('Đảo Thước & Đồng Hồ', roundIdx, rounds.length);

      if (r.type === 'clock') {
        let selectedHour = 12;
        const prompt = `Bé hãy xoay kim giờ đến ${r.target} giờ đúng nhé!`;
        renderMascot(prompt);
        AudioEngine.speak(prompt);

        const numbersHtml = Array.from({ length: 12 }, (_, i) => {
          const h = i + 1;
          const rad = (h * 30 - 90) * (Math.PI / 180);
          const x = 132 + Math.cos(rad) * 98;
          const y = 132 + Math.sin(rad) * 98;
          return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="19" font-weight="900" fill="#1B2A4A">${h}</text>`;
        }).join('');

        mainStageEl.innerHTML = `
          <div class="clock-container">
            <div class="badge-pill" style="font-size:20px;padding:8px 18px;background:#fff;">Hãy xoay kim giờ đến: ${r.target} giờ đúng</div>
            <svg id="analog-clock" class="clock-svg" viewBox="0 0 264 264">
              <circle cx="132" cy="132" r="122" fill="#fff" stroke="#A8D8EA" stroke-width="10"/>
              ${numbersHtml}
              <line x1="132" y1="132" x2="132" y2="48" stroke="#247BA0" stroke-width="6" stroke-linecap="round"/>
              <line id="hour-hand" x1="132" y1="132" x2="132" y2="74" stroke="#D65858" stroke-width="10" stroke-linecap="round"/>
              <circle cx="132" cy="132" r="9" fill="#1B2A4A"/>
            </svg>
            <div id="clock-readout" style="font-size:20px;font-weight:800;">Đồng hồ đang chỉ: 12 giờ</div>
            <button id="check-clock-btn" class="btn-child btn-mint" type="button" style="min-width:210px;">Kiểm tra giờ!</button>
          </div>
        `;

        const svg = document.getElementById('analog-clock');
        const hourHand = document.getElementById('hour-hand');
        const readout = document.getElementById('clock-readout');
        let draggingClock = false;

        function updateClockFromPointer(e) {
          const rect = svg.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          let deg = Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI) + 90;
          if (deg < 0) deg += 360;
          const snapped = Math.round(deg / 30) % 12;
          const newHour = snapped === 0 ? 12 : snapped;
          if (newHour !== selectedHour) {
            selectedHour = newHour;
            hapticTap();
            const rad = ((selectedHour % 12) * 30 - 90) * (Math.PI / 180);
            hourHand.setAttribute('x2', String(132 + Math.cos(rad) * 58));
            hourHand.setAttribute('y2', String(132 + Math.sin(rad) * 58));
            readout.textContent = `Đồng hồ đang chỉ: ${selectedHour} giờ`;
          }
        }

        svg.addEventListener('pointerdown', (e) => {
          draggingClock = true;
          svg.setPointerCapture(e.pointerId);
          updateClockFromPointer(e);
        });
        svg.addEventListener('pointermove', (e) => {
          if (draggingClock) updateClockFromPointer(e);
        });
        svg.addEventListener('pointerup', () => { draggingClock = false; });

        document.getElementById('check-clock-btn').addEventListener('click', () => {
          if (selectedHour === r.target) {
            Confetti.burst(45);
            hapticSuccess();
            AudioEngine.playSFX('success_sparkle');
            const msg = `Chính xác! Bây giờ là ${r.target} giờ đúng!`;
            renderMascot(msg);
            AudioEngine.speak(msg);
            setTimeout(() => {
              roundIdx++;
              renderRound();
            }, 1450);
          } else {
            mistakes++;
            triggerNudge(svg);
            AudioEngine.playSFX('gentle_try_again');
            const hint = `Kim ngắn đang chỉ số ${selectedHour} đó, bé xoay đến số ${r.target} nhé!`;
            renderMascot(hint);
            AudioEngine.speak(hint);
          }
        });
      } else {
        let aligned = false;
        const prompt = `Chạm vào ${r.item} để đặt vào vạch 0 cm rồi chọn độ dài nhé!`;
        renderMascot(prompt);
        AudioEngine.speak(prompt);

        mainStageEl.innerHTML = `
          <div class="ruler-card" id="ruler-card">
            <button id="align-obj-btn" type="button" style="border:none;background:transparent;display:flex;align-items:center;gap:6px;margin-left:56px;margin-bottom:12px;cursor:pointer;transition:margin-left 0.3s ease;">
              <span style="font-size:32px;">${r.emoji}</span>
              <span style="display:inline-block;width:${r.length * 28}px;height:24px;background:var(--pink);border-radius:8px;font-size:12px;font-weight:800;line-height:24px;">${r.item}</span>
            </button>
            <div class="ruler-bar">
              ${Array.from({ length: 11 }, (_, cm) => `
                <div class="ruler-tick ${cm % 5 === 0 ? 'major' : ''}">
                  <div class="line"></div>
                  <span style="color:${cm === 0 ? 'var(--pink-deep)' : 'var(--navy)'}">${cm}</span>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="tray-row">
            ${[r.length - 1, r.length, r.length + 2].map((opt) => `
              <button class="btn-child btn-sky cm-opt-btn" data-cm="${opt}" type="button">${opt} cm</button>
            `).join('')}
          </div>
        `;

        const objBtn = document.getElementById('align-obj-btn');
        objBtn.addEventListener('click', () => {
          if (!aligned) {
            aligned = true;
            objBtn.style.marginLeft = '12px';
            hapticTap();
            AudioEngine.playSFX('button_tap');
            const msg = 'Đặt đúng vạch 0 cm rồi! Bé xem đầu bút chì thẳng với số mấy nhé!';
            renderMascot(msg);
            AudioEngine.speak(msg);
          }
        });

        mainStageEl.querySelectorAll('.cm-opt-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!aligned) {
              triggerNudge(document.getElementById('ruler-card'));
              AudioEngine.playSFX('gentle_try_again');
              const hint = `Bé chạm vào ${r.item} để đặt sát vạch 0 cm trước nhé!`;
              renderMascot(hint);
              AudioEngine.speak(hint);
              return;
            }
            const val = Number(btn.dataset.cm);
            if (val === r.length) {
              Confetti.burst(55);
              hapticSuccess();
              AudioEngine.playSFX('success_sparkle');
              const msg = `Tuyệt vời! Độ dài là ${r.length} xăng-ti-mét!`;
              renderMascot(msg);
              AudioEngine.speak(msg);
              setTimeout(() => showVictory(4, mistakes, startClockAndRulerGame), 1450);
            } else {
              mistakes++;
              triggerNudge(document.getElementById('ruler-card'));
              AudioEngine.playSFX('gentle_try_again');
              const hint = 'Bé nhìn xem đầu kia của bút chì thẳng với số mấy trên thước nhé!';
              renderMascot(hint);
              AudioEngine.speak(hint);
            }
          });
        });
      }
    }

    renderRound();
  }

  // =========================================================================
  // 10. Island 5: Numbers100GameView (Tens & Ones + Addition within 100)
  // =========================================================================

  function startNumbers100Game() {
    const rounds = [
      { tens: 2, ones: 4, delta: 0 },
      { tens: 4, ones: 5, delta: 0 },
      { tens: 3, ones: 0, delta: 20 },
      { tens: 5, ones: 2, delta: 14 }
    ];
    let roundIdx = 0;
    let mistakes = 0;

    function renderRound() {
      const r = rounds[roundIdx];
      const base = r.tens * 10 + r.ones;
      const target = base + r.delta;
      const prompt = r.delta > 0
        ? `Bé tính xem ${base} cộng ${r.delta} bằng bao nhiêu nhé!`
        : `${r.tens} chục và ${r.ones} đơn vị là số nào?`;

      renderGameHeader('Vương Quốc 100', roundIdx, rounds.length);
      renderMascot(prompt);
      AudioEngine.speak(prompt);

      const opts = new Set([target]);
      const swapped = (target % 10) * 10 + Math.floor(target / 10);
      if (swapped !== target && swapped >= 10 && swapped < 100) opts.add(swapped);
      while (opts.size < 3) {
        const delta = [-10, 10, -2, 2][Math.floor(Math.random() * 4)];
        opts.add(Math.max(10, Math.min(99, target + delta)));
      }
      const sortedOpts = Array.from(opts).sort((a, b) => a - b);

      mainStageEl.innerHTML = `
        <div class="game-panel" id="blocks-panel" style="text-align:center;">
          <div style="font-size:${r.delta > 0 ? '34px' : '22px'};font-weight:900;">
            ${r.delta > 0 ? `${base} + ${r.delta} = ?` : `${r.tens} chục và ${r.ones} đơn vị`}
          </div>
          <div class="blocks-display">
            <div style="display:flex;gap:8px;">
              ${Array.from({ length: r.tens }, () => `
                <div class="ten-rod">${'<div class="ten-cell"></div>'.repeat(10)}</div>
              `).join('')}
            </div>
            <div class="ones-grid">
              ${'<div class="one-cube"></div>'.repeat(r.ones)}
            </div>
          </div>
        </div>
        <div class="tray-row">
          ${sortedOpts.map((n) => `
            <button class="btn-child btn-yellow n100-btn" data-val="${n}" type="button" style="min-width:88px;">${n}</button>
          `).join('')}
        </div>
      `;

      mainStageEl.querySelectorAll('.n100-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.val);
          if (val === target) {
            Confetti.burst(45);
            hapticSuccess();
            AudioEngine.playSFX('success_sparkle');
            const msg = `Xuất sắc! Đáp án đúng là ${target}!`;
            renderMascot(msg);
            AudioEngine.speak(msg);
            setTimeout(() => {
              if (roundIdx + 1 < rounds.length) {
                roundIdx++;
                renderRound();
              } else {
                showVictory(5, mistakes, startNumbers100Game);
              }
            }, 1450);
          } else {
            mistakes++;
            triggerNudge(document.getElementById('blocks-panel'));
            AudioEngine.playSFX('gentle_try_again');
            const hint = 'Suýt đúng rồi! Bé nhớ đếm hàng chục trước rồi cộng hàng đơn vị nhé!';
            renderMascot(hint);
            AudioEngine.speak(hint);
          }
        });
      });
    }

    renderRound();
  }

  // =========================================================================
  // 11. Settings & Victory Modal Wiring + Service Worker Registration
  // =========================================================================

  function openSettingsModal() {
    const tbWrap = document.getElementById('textbook-options');
    tbWrap.innerHTML = TEXTBOOKS.map((t) => `
      <button class="textbook-pill ${appState.textbook === t.id ? 'active' : ''}" data-tb="${t.id}" type="button">${t.name}</button>
    `).join('');
    tbWrap.querySelectorAll('.textbook-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        appState.textbook = btn.dataset.tb;
        saveState();
        openSettingsModal();
        renderHome();
      });
    });

    const toggle = document.getElementById('free-explore-toggle');
    toggle.checked = appState.freeExplore;
    toggle.onchange = () => {
      appState.freeExplore = toggle.checked;
      saveState();
      renderHome();
    };

    document.getElementById('progress-summary-list').innerHTML = ISLANDS.map((i) =>
      `<div class="row-between"><span>${i.title}</span><span>${getStars(i.id)}/3 ★</span></div>`
    ).join('');

    document.getElementById('settings-modal').classList.remove('hidden');
  }

  document.getElementById('close-settings-btn').addEventListener('click', () => {
    document.getElementById('settings-modal').classList.add('hidden');
  });

  document.getElementById('reset-progress-btn').addEventListener('click', () => {
    appState = defaultState();
    saveState();
    openSettingsModal();
    renderHome();
  });

  document.getElementById('victory-replay-btn').addEventListener('click', () => {
    document.getElementById('victory-modal').classList.add('hidden');
    if (replayHandler) replayHandler();
  });

  document.getElementById('victory-map-btn').addEventListener('click', () => {
    document.getElementById('victory-modal').classList.add('hidden');
    renderHome();
  });

  // Show iOS Add-to-Home-Screen hint only when running in browser (not installed)
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const banner = document.getElementById('ios-install-banner');
  if (!isStandalone) {
    banner.classList.remove('hidden');
  }
  document.getElementById('dismiss-install-btn').addEventListener('click', () => {
    banner.classList.add('hidden');
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  renderHome();
})();
