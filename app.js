(() => {
  'use strict';

  const TYPE_COLORS = {
    Grass: '#22c55e',
    Fire: '#f97316',
    Water: '#38bdf8',
    Bug: '#84cc16',
    Normal: '#94a3b8',
    Poison: '#a855f7',
    Electric: '#facc15',
    Ground: '#d97706',
    Fairy: '#f472b6',
    Fighting: '#dc2626',
    Psychic: '#ec4899',
    Rock: '#b45309',
    Ghost: '#818cf8',
    Ice: '#22d3ee',
    Dragon: '#6366f1'
  };

  const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|svg|avif)$/i;

  const dom = {
    confettiCanvas: document.getElementById('confettiCanvas'),
    sourceStatus: document.getElementById('sourceStatus'),
    loadJsonBtn: document.getElementById('loadJsonBtn'),
    loadFolderBtn: document.getElementById('loadFolderBtn'),
    resetSourceBtn: document.getElementById('resetSourceBtn'),
    jsonFileInput: document.getElementById('jsonFileInput'),
    folderInput: document.getElementById('folderInput'),
    modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
    poolBadge: document.getElementById('poolBadge'),
    resetPoolBtn: document.getElementById('resetPoolBtn'),
    rouletteStage: document.getElementById('rouletteStage'),
    rouletteViewport: document.getElementById('rouletteViewport'),
    rouletteTrack: document.getElementById('rouletteTrack'),
    spotlightStage: document.getElementById('spotlightStage'),
    spotlightRing: document.getElementById('spotlightRing'),
    spotlightImg: document.getElementById('spotlightImg'),
    spotlightLabel: document.getElementById('spotlightLabel'),
    spinBtn: document.getElementById('spinBtn'),
    spinBtnLabel: document.querySelector('.spin-btn-label'),
    noRepeatsToggle: document.getElementById('noRepeatsToggle'),
    soundToggle: document.getElementById('soundToggle'),
    statusMessage: document.getElementById('statusMessage'),
    resultCard: document.getElementById('resultCard'),
    resultEmpty: document.getElementById('resultEmpty'),
    resultContent: document.getElementById('resultContent'),
    resultDex: document.getElementById('resultDex'),
    resultType: document.getElementById('resultType'),
    artworkGlow: document.getElementById('artworkGlow'),
    resultImg: document.getElementById('resultImg'),
    resultName: document.getElementById('resultName'),
    resultFilename: document.getElementById('resultFilename'),
    historyCount: document.getElementById('historyCount'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),
    historyStrip: document.getElementById('historyStrip')
  };

  const state = {
    allItems: [],
    usedKeys: new Set(),
    history: [],
    mode: 'roulette',
    isSpinning: false,
    preferLocalImages: false,
    sourceLabel: 'data/pokemon.json',
    isCustomSource: false,
    objectUrls: [],
    audioCtx: null,
    activeAnimFrame: null,
    activeTimeout: null,
    confettiFrame: null,
    confettiParticles: []
  };

  // Cryptographically uniform random integer in [0, max)
  function randomInt(max) {
    if (max <= 1) return 0;
    const array = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / max) * max;
    let value;
    do {
      crypto.getRandomValues(array);
      value = array[0];
    } while (value >= limit);
    return value % max;
  }

  function formatNameFromFilename(filename) {
    const baseName = String(filename || '')
      .split(/[\\/]/)
      .pop()
      .replace(/\.[^.]+$/, '');
    const cleaned = baseName
      .replace(/^\d+[\s._-]*/, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    const text = cleaned || baseName || 'Unknown';
    return text.replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function extractFilename(pathOrUrl, fallbackName) {
    if (!pathOrUrl) return `${fallbackName || 'image'}.png`;
    try {
      const clean = String(pathOrUrl).split('?')[0].split('#')[0];
      const segment = clean.split(/[\\/]/).pop();
      return segment || `${fallbackName || 'image'}.png`;
    } catch {
      return `${fallbackName || 'image'}.png`;
    }
  }

  function buildSvgPlaceholder(item) {
    const label = String(item.name || 'Pokemon').replace(/[<>&"']/g, '');
    const dex = item.id ? `#${String(item.id).padStart(3, '0')}` : '';
    const accent = TYPE_COLORS[item.type] || '#ef4444';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220">
      <defs>
        <radialGradient id="g" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="#0f172a" stop-opacity="0.95"/>
        </radialGradient>
      </defs>
      <circle cx="110" cy="110" r="96" fill="url(#g)" stroke="${accent}" stroke-width="4"/>
      <path d="M14 110 A96 96 0 0 1 206 110" fill="${accent}" fill-opacity="0.22"/>
      <line x1="16" y1="110" x2="204" y2="110" stroke="#334155" stroke-width="6"/>
      <circle cx="110" cy="110" r="22" fill="#0f172a" stroke="#e2e8f0" stroke-width="5"/>
      <text x="110" y="74" text-anchor="middle" fill="#cbd5e1" font-family="Segoe UI, sans-serif" font-size="18" font-weight="700">${dex}</text>
      <text x="110" y="162" text-anchor="middle" fill="#f8fafc" font-family="Segoe UI, sans-serif" font-size="18" font-weight="700">${label}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function normalizeItem(raw, index) {
    if (typeof raw === 'string') {
      const filename = extractFilename(raw, `image-${index + 1}`);
      return {
        key: `item-${index}-${filename}`,
        id: index + 1,
        name: formatNameFromFilename(filename),
        type: '',
        filename,
        image: raw,
        fallbackUrl: '',
        isObjectUrl: false
      };
    }

    const image = raw.image || raw.src || raw.url || raw.path || '';
    const fallbackUrl = raw.fallbackUrl || raw.remoteUrl || '';
    const filename = raw.filename || extractFilename(image || fallbackUrl, raw.name || `image-${index + 1}`);
    const name = raw.name || formatNameFromFilename(filename);
    const id = raw.id != null ? Number(raw.id) : index + 1;

    return {
      key: `item-${id}-${filename}-${index}`,
      id: Number.isFinite(id) ? id : index + 1,
      name,
      type: raw.type || '',
      filename,
      image,
      fallbackUrl,
      isObjectUrl: Boolean(raw.isObjectUrl)
    };
  }

  function resolveImageSrc(item) {
    if (item.isObjectUrl) return item.image;
    if (state.preferLocalImages && item.image) return item.image;
    if (item.fallbackUrl) return item.fallbackUrl;
    if (item.image) return item.image;
    return buildSvgPlaceholder(item);
  }

  function bindImageWithFallback(imgEl, item) {
    const primary = resolveImageSrc(item);
    const secondary = primary === item.image ? item.fallbackUrl : item.image;

    imgEl.dataset.fallbackStage = '0';
    imgEl.onerror = () => {
      const stage = imgEl.dataset.fallbackStage;
      if (stage === '0' && secondary && secondary !== primary) {
        imgEl.dataset.fallbackStage = '1';
        imgEl.src = secondary;
      } else {
        imgEl.onerror = null;
        imgEl.src = buildSvgPlaceholder(item);
      }
    };
    imgEl.src = primary;
  }

  function probeImage(url) {
    return new Promise((resolve) => {
      if (!url) {
        resolve(false);
        return;
      }
      const img = new Image();
      const timer = setTimeout(() => resolve(false), 1800);
      img.onload = () => {
        clearTimeout(timer);
        resolve(true);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
      img.src = url;
    });
  }

  function preloadItems(items) {
    return Promise.all(
      items.map(
        (item) =>
          new Promise((resolve) => {
            const img = new Image();
            const timer = setTimeout(resolve, 650);
            img.onload = () => {
              clearTimeout(timer);
              resolve();
            };
            img.onerror = () => {
              clearTimeout(timer);
              resolve();
            };
            img.src = resolveImageSrc(item);
          })
      )
    );
  }

  // Synthesized Web Audio FX
  function ensureAudioContext() {
    if (!dom.soundToggle.checked) return null;
    if (!state.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        state.audioCtx = new Ctx();
      }
    }
    if (state.audioCtx && state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    return state.audioCtx;
  }

  function playTickSound(progress = 0) {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 720 - progress * 260;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, now + 0.032);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  function playWinSound() {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    const start = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = start + idx * 0.075;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  // Confetti burst
  function launchConfetti(accentColor) {
    const canvas = dom.confettiCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const palette = [accentColor || '#ef4444', '#facc15', '#38bdf8', '#f8fafc', '#22c55e'];
    const originX = canvas.width * 0.5;
    const originY = Math.min(canvas.height * 0.42, 340);

    state.confettiParticles = Array.from({ length: 72 }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 10;
      return {
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 4,
        size: 5 + Math.random() * 6,
        color: palette[Math.floor(Math.random() * palette.length)],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        alpha: 1
      };
    });

    if (state.confettiFrame) {
      cancelAnimationFrame(state.confettiFrame);
    }

    function step() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = 0;

      for (const p of state.confettiParticles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28;
        p.vx *= 0.99;
        p.rotation += p.vRot;
        p.alpha -= 0.013;

        if (p.alpha > 0.02) {
          alive++;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
          ctx.restore();
        }
      }

      if (alive > 0) {
        state.confettiFrame = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        state.confettiFrame = null;
      }
    }

    state.confettiFrame = requestAnimationFrame(step);
  }

  function setStatus(msg) {
    dom.statusMessage.textContent = msg || '';
  }

  function getAvailablePool() {
    if (!dom.noRepeatsToggle.checked) {
      return state.allItems;
    }
    return state.allItems.filter((item) => !state.usedKeys.has(item.key));
  }

  function updatePoolBadge() {
    const total = state.allItems.length;
    const remaining = getAvailablePool().length;
    dom.poolBadge.textContent = `${remaining} / ${total} in pool`;
    dom.resetPoolBtn.classList.toggle('hidden', state.usedKeys.size === 0);
  }

  function updateSourceDisplay() {
    const count = state.allItems.length;
    const suffix = state.preferLocalImages && !state.isCustomSource ? ' • local images' : '';
    dom.sourceStatus.textContent = `Source: ${state.sourceLabel} (${count}${suffix})`;
    dom.resetSourceBtn.classList.toggle('hidden', !state.isCustomSource);
    updatePoolBadge();
  }

  function createReelTile(item) {
    const tile = document.createElement('div');
    tile.className = 'reel-tile';
    const accent = TYPE_COLORS[item.type] || '#ef4444';
    tile.style.setProperty('--tile-accent', accent);

    const idEl = document.createElement('span');
    idEl.className = 'reel-tile-id';
    idEl.textContent = `#${String(item.id).padStart(3, '0')}`;

    const img = document.createElement('img');
    img.className = 'reel-tile-img';
    img.alt = item.name;
    img.decoding = 'async';
    bindImageWithFallback(img, item);

    const nameEl = document.createElement('span');
    nameEl.className = 'reel-tile-name';
    nameEl.textContent = item.name;

    tile.append(idEl, img, nameEl);
    return tile;
  }

  function renderInitialStage() {
    dom.rouletteTrack.innerHTML = '';
    dom.rouletteTrack.style.transform = 'translate3d(0, 0, 0)';

    if (state.allItems.length === 0) return;

    const previewCount = Math.min(14, Math.max(9, state.allItems.length));
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < previewCount; i++) {
      const item = state.allItems[randomInt(state.allItems.length)];
      fragment.appendChild(createReelTile(item));
    }
    dom.rouletteTrack.appendChild(fragment);

    // Center the initial preview strip
    requestAnimationFrame(() => {
      const { tileWidth, gap } = measureTileMetrics();
      const step = tileWidth + gap;
      const centerIdx = Math.floor(previewCount / 2);
      const viewportWidth = dom.rouletteViewport.clientWidth;
      const offset = -(centerIdx * step + tileWidth / 2 - viewportWidth / 2);
      dom.rouletteTrack.style.transform = `translate3d(${offset}px, 0, 0)`;
    });

    // Initialize spotlight preview
    const sample = state.allItems[randomInt(state.allItems.length)];
    bindImageWithFallback(dom.spotlightImg, sample);
    dom.spotlightImg.alt = sample.name;
    dom.spotlightLabel.textContent = 'Ready to spin';
    dom.spotlightRing.classList.remove('spinning', 'locked');
  }

  function measureTileMetrics() {
    const firstTile = dom.rouletteTrack.querySelector('.reel-tile');
    const style = getComputedStyle(dom.rouletteTrack);
    const gap = parseFloat(style.columnGap || style.gap) || 14;
    const tileWidth = firstTile ? firstTile.getBoundingClientRect().width : 156;
    return { tileWidth, gap };
  }

  function presentWinner(item, { celebrate = true } = {}) {
    const accent = TYPE_COLORS[item.type] || '#ef4444';
    dom.resultCard.style.setProperty('--accent-color', accent);

    dom.resultEmpty.classList.add('hidden');
    dom.resultContent.classList.remove('hidden');

    // Retrigger pop animation
    dom.resultContent.classList.remove('reveal-pop');
    void dom.resultContent.offsetWidth;
    dom.resultContent.classList.add('reveal-pop');

    dom.resultDex.textContent = `#${String(item.id).padStart(3, '0')}`;
    if (item.type) {
      dom.resultType.textContent = item.type;
      dom.resultType.classList.remove('hidden');
    } else {
      dom.resultType.classList.add('hidden');
    }

    bindImageWithFallback(dom.resultImg, item);
    dom.resultImg.alt = item.name;
    dom.resultName.textContent = item.name;
    dom.resultFilename.textContent = item.filename;
    dom.resultFilename.title = item.image || item.filename;

    if (celebrate) {
      playWinSound();
      launchConfetti(accent);
    }
  }

  function renderHistory() {
    dom.historyCount.textContent = `(${state.history.length})`;
    dom.clearHistoryBtn.classList.toggle('hidden', state.history.length === 0);
    dom.historyStrip.innerHTML = '';

    if (state.history.length === 0) {
      const placeholder = document.createElement('p');
      placeholder.className = 'history-placeholder';
      placeholder.textContent = 'Your rolled Pokémon will appear here.';
      dom.historyStrip.appendChild(placeholder);
      return;
    }

    const fragment = document.createDocumentFragment();
    state.history.forEach((entry, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-chip';
      btn.title = `Show ${entry.item.name} (${entry.item.filename})`;

      const img = document.createElement('img');
      img.alt = entry.item.name;
      bindImageWithFallback(img, entry.item);

      const textWrap = document.createElement('span');
      textWrap.className = 'history-chip-text';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'history-chip-name';
      nameSpan.textContent = entry.item.name;

      const subSpan = document.createElement('span');
      subSpan.className = 'history-chip-sub';
      subSpan.textContent = `#${String(entry.item.id).padStart(3, '0')} • Roll ${state.history.length - idx}`;

      textWrap.append(nameSpan, subSpan);
      btn.append(img, textWrap);
      btn.addEventListener('click', () => {
        presentWinner(entry.item, { celebrate: false });
      });

      fragment.appendChild(btn);
    });

    dom.historyStrip.appendChild(fragment);
  }

  function finishSpin(winner) {
    state.isSpinning = false;
    dom.spinBtn.disabled = false;
    dom.spinBtnLabel.textContent = 'Pick Random Pokémon';

    if (dom.noRepeatsToggle.checked) {
      state.usedKeys.add(winner.key);
    }

    state.history.unshift({ item: winner, pickedAt: Date.now() });
    if (state.history.length > 50) {
      state.history.length = 50;
    }

    updatePoolBadge();
    renderHistory();
    presentWinner(winner, { celebrate: true });
    setStatus(`Selected #${String(winner.id).padStart(3, '0')} ${winner.name} (${winner.filename})`);
  }

  async function runRouletteSpin(winner, pool) {
    const totalTiles = 64;
    const winnerIndex = 52;
    const stripItems = [];

    for (let i = 0; i < totalTiles; i++) {
      if (i === winnerIndex) {
        stripItems.push(winner);
      } else {
        // Avoid identical consecutive tiles when pool has > 1 items
        let candidate = pool[randomInt(pool.length)];
        if (pool.length > 1 && i > 0 && candidate.key === stripItems[i - 1].key) {
          candidate = pool[(pool.indexOf(candidate) + 1) % pool.length];
        }
        stripItems.push(candidate);
      }
    }

    // Preload winner and nearby tiles so the landing area is always crisp
    await preloadItems(stripItems.slice(Math.max(0, winnerIndex - 4), winnerIndex + 5));

    dom.rouletteTrack.innerHTML = '';
    const fragment = document.createDocumentFragment();
    stripItems.forEach((item) => fragment.appendChild(createReelTile(item)));
    dom.rouletteTrack.appendChild(fragment);

    const { tileWidth, gap } = measureTileMetrics();
    const step = tileWidth + gap;
    const viewportWidth = dom.rouletteViewport.clientWidth;

    const startX = -(2 * step + tileWidth / 2 - viewportWidth / 2);
    // Natural slight variance inside the winning card (within +/- 28% of card width)
    const jitter = (Math.random() - 0.5) * tileWidth * 0.52;
    const targetX = -(winnerIndex * step + tileWidth / 2 + jitter - viewportWidth / 2);

    dom.rouletteTrack.style.transform = `translate3d(${startX}px, 0, 0)`;

    const duration = 4300;
    const startTime = performance.now();
    let lastPassedIndex = -1;

    function animate(now) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Smooth quintic-like ease-out deceleration
      const eased = 1 - Math.pow(1 - t, 4.35);
      const currentX = startX + (targetX - startX) * eased;

      dom.rouletteTrack.style.transform = `translate3d(${currentX}px, 0, 0)`;

      // Determine which tile is currently under the center line for tick sound
      const centerPosInTrack = -currentX + viewportWidth / 2;
      const currentIdx = Math.floor(centerPosInTrack / step);
      if (currentIdx !== lastPassedIndex) {
        lastPassedIndex = currentIdx;
        playTickSound(t);
      }

      if (t < 1) {
        state.activeAnimFrame = requestAnimationFrame(animate);
      } else {
        state.activeAnimFrame = null;
        const tiles = dom.rouletteTrack.querySelectorAll('.reel-tile');
        if (tiles[winnerIndex]) {
          tiles[winnerIndex].classList.add('winner');
        }
        finishSpin(winner);
      }
    }

    state.activeAnimFrame = requestAnimationFrame(animate);
  }

  async function runSpotlightSpin(winner, pool) {
    await preloadItems([winner]);

    dom.spotlightRing.classList.remove('locked');
    dom.spotlightRing.classList.add('spinning');

    const totalSteps = 30;
    let currentStep = 0;
    let lastItemKey = '';

    function nextTick() {
      currentStep++;
      const progress = currentStep / totalSteps;
      const isFinal = currentStep >= totalSteps;

      let chosen;
      if (isFinal) {
        chosen = winner;
      } else {
        chosen = pool[randomInt(pool.length)];
        if (pool.length > 1 && chosen.key === lastItemKey) {
          chosen = pool[(pool.indexOf(chosen) + 1) % pool.length];
        }
      }
      lastItemKey = chosen.key;

      bindImageWithFallback(dom.spotlightImg, chosen);
      dom.spotlightImg.alt = chosen.name;
      dom.spotlightLabel.textContent = chosen.name;

      dom.spotlightImg.classList.remove('tick-pop');
      void dom.spotlightImg.offsetWidth;
      dom.spotlightImg.classList.add('tick-pop');

      if (isFinal) {
        dom.spotlightRing.classList.remove('spinning');
        dom.spotlightRing.classList.add('locked');
        finishSpin(winner);
        return;
      }

      playTickSound(progress);
      // Gradually decelerate from ~45ms to ~340ms
      const delay = Math.round(45 + Math.pow(progress, 2.7) * 310);
      state.activeTimeout = setTimeout(nextTick, delay);
    }

    nextTick();
  }

  async function triggerSpin() {
    if (state.isSpinning) return;

    const pool = getAvailablePool();
    if (pool.length === 0) {
      setStatus('All items in the current pool have been picked! Click "Reset Pool" to spin again.');
      return;
    }

    ensureAudioContext();
    state.isSpinning = true;
    dom.spinBtn.disabled = true;
    dom.spinBtnLabel.textContent = 'Spinning…';
    setStatus('');

    const winner = pool[randomInt(pool.length)];

    if (state.mode === 'roulette') {
      await runRouletteSpin(winner, pool);
    } else {
      await runSpotlightSpin(winner, pool);
    }
  }

  function revokeCustomUrls() {
    state.objectUrls.forEach((url) => URL.revokeObjectURL(url));
    state.objectUrls = [];
  }

  async function applyDataset(items, sourceLabel, { isCustom = false } = {}) {
    if (!items || items.length === 0) {
      setStatus('No valid image entries found in the selected file or folder.');
      return;
    }

    if (state.activeAnimFrame) cancelAnimationFrame(state.activeAnimFrame);
    if (state.activeTimeout) clearTimeout(state.activeTimeout);

    state.isSpinning = false;
    dom.spinBtn.disabled = false;
    dom.spinBtnLabel.textContent = 'Pick Random Pokémon';

    state.allItems = items;
    state.usedKeys.clear();
    state.sourceLabel = sourceLabel;
    state.isCustomSource = isCustom;

    // Check if local images exist when using non-blob manifest
    if (!isCustom && items[0] && items[0].image && !items[0].isObjectUrl) {
      state.preferLocalImages = await probeImage(items[0].image);
    } else if (isCustom) {
      state.preferLocalImages = true;
    }

    updateSourceDisplay();
    renderInitialStage();
    setStatus(`Loaded ${items.length} image${items.length === 1 ? '' : 's'} from ${sourceLabel}.`);
  }

  async function loadDefaultManifest() {
    revokeCustomUrls();
    let rawList = null;

    // Try fetching data/pokemon.json directly when running over HTTP(S)
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('data/pokemon.json', { cache: 'no-cache' });
        if (res.ok) {
          rawList = await res.json();
        }
      } catch {
        // Fallback to window.POKEMON_MANIFEST below
      }
    }

    if (!Array.isArray(rawList) && Array.isArray(window.POKEMON_MANIFEST)) {
      rawList = window.POKEMON_MANIFEST;
    }

    if (!Array.isArray(rawList) || rawList.length === 0) {
      setStatus('Could not load data/pokemon.json. Use "Load JSON File" or "Load Image Folder".');
      return;
    }

    const normalized = rawList.map((entry, idx) => normalizeItem(entry, idx));
    await applyDataset(normalized, 'data/pokemon.json', { isCustom: false });
  }

  async function handleJsonUpload(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.pokemon)
          ? parsed.pokemon
          : Array.isArray(parsed.items)
            ? parsed.items
            : Array.isArray(parsed.images)
              ? parsed.images
              : null;

      if (!list || list.length === 0) {
        setStatus('JSON file must contain a non-empty array of images (or an object with "pokemon" / "items" / "images").');
        return;
      }

      revokeCustomUrls();
      const normalized = list.map((entry, idx) => normalizeItem(entry, idx));
      await applyDataset(normalized, file.name, { isCustom: true });
    } catch (err) {
      setStatus(`Failed to parse JSON file: ${err.message}`);
    }
  }

  async function handleFolderUpload(fileList) {
    const files = Array.from(fileList || [])
      .filter((f) => IMAGE_EXT_REGEX.test(f.name) || (f.type && f.type.startsWith('image/')))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    if (files.length === 0) {
      setStatus('No image files (.png, .jpg, .webp, .gif, .svg) were found in that folder.');
      return;
    }

    revokeCustomUrls();
    const folderName = files[0].webkitRelativePath
      ? files[0].webkitRelativePath.split('/')[0]
      : 'Selected Folder';

    const items = files.map((file, idx) => {
      const url = URL.createObjectURL(file);
      state.objectUrls.push(url);
      const idMatch = file.name.match(/^(\d+)/);
      return normalizeItem(
        {
          id: idMatch ? Number(idMatch[1]) : idx + 1,
          name: formatNameFromFilename(file.name),
          filename: file.name,
          image: url,
          isObjectUrl: true
        },
        idx
      );
    });

    await applyDataset(items, `${folderName}/`, { isCustom: true });
  }

  function switchMode(newMode) {
    if (state.isSpinning || state.mode === newMode) return;
    state.mode = newMode;
    dom.modeTabs.forEach((tab) => {
      const active = tab.dataset.mode === newMode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    dom.rouletteStage.classList.toggle('hidden', newMode !== 'roulette');
    dom.spotlightStage.classList.toggle('hidden', newMode !== 'spotlight');
  }

  // Event listeners
  dom.spinBtn.addEventListener('click', triggerSpin);

  dom.modeTabs.forEach((tab) => {
    tab.addEventListener('click', () => switchMode(tab.dataset.mode));
  });

  dom.noRepeatsToggle.addEventListener('change', () => {
    updatePoolBadge();
    setStatus('');
  });

  dom.resetPoolBtn.addEventListener('click', () => {
    state.usedKeys.clear();
    updatePoolBadge();
    setStatus('Pool reset! All items are back in rotation.');
  });

  dom.clearHistoryBtn.addEventListener('click', () => {
    state.history = [];
    renderHistory();
  });

  dom.loadJsonBtn.addEventListener('click', () => dom.jsonFileInput.click());
  dom.jsonFileInput.addEventListener('change', (e) => {
    handleJsonUpload(e.target.files[0]);
    e.target.value = '';
  });

  dom.loadFolderBtn.addEventListener('click', () => dom.folderInput.click());
  dom.folderInput.addEventListener('change', (e) => {
    handleFolderUpload(e.target.files);
    e.target.value = '';
  });

  dom.resetSourceBtn.addEventListener('click', () => {
    loadDefaultManifest();
  });

  // Spacebar shortcut to spin
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat) {
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
        return;
      }
      e.preventDefault();
      triggerSpin();
    }
  });

  window.addEventListener('beforeunload', revokeCustomUrls);

  // Boot
  renderHistory();
  loadDefaultManifest();
})();
