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
  const TILE_POOL_SIZE = 9; // Fixed recycled DOM pool -> minimal RAM/VRAM
  const MAX_HISTORY = 12;
  const MAX_OBJECT_URL_CACHE = 16;

  const params = new URLSearchParams(window.location.search);
  const isDockMode = params.get('dock') === '1' || params.get('dock') === 'true';
  const isObsMode = !isDockMode && (params.get('obs') === '1' || params.get('obs') === 'true');
  const hideControls = params.get('controls') === '0';
  const autoSpin = params.get('autospin') === '1' || params.get('autospin') === 'true';
  const initialBg = params.get('bg') || (isObsMode ? 'transparent' : 'dark');
  const initialPanel = params.get('panel') || 'transparent';
  const explicitScale = params.get('scale') ? parseFloat(params.get('scale')) : null;
  const initialMode = params.get('mode') === 'spotlight' ? 'spotlight' : 'roulette';
  const initialSound = params.get('sound') !== '0';
  const initialNoRepeats = params.get('norepeats') === '1';

  const dom = {
    dockPanel: document.getElementById('dockPanel'),
    dockOverlayStatus: document.getElementById('dockOverlayStatus'),
    dockSpinBtn: document.getElementById('dockSpinBtn'),
    dockModeSelect: document.getElementById('dockModeSelect'),
    dockResetPoolBtn: document.getElementById('dockResetPoolBtn'),
    dockLastResult: document.getElementById('dockLastResult'),
    sourceStatus: document.getElementById('sourceStatus'),
    loadJsonBtn: document.getElementById('loadJsonBtn'),
    loadFolderBtn: document.getElementById('loadFolderBtn'),
    resetSourceBtn: document.getElementById('resetSourceBtn'),
    jsonFileInput: document.getElementById('jsonFileInput'),
    folderInput: document.getElementById('folderInput'),
    bgSelect: document.getElementById('bgSelect'),
    sizeSlider: document.getElementById('sizeSlider'),
    sizeValue: document.getElementById('sizeValue'),
    overlayWidget: document.getElementById('overlayWidget'),
    copyObsUrlBtn: document.getElementById('copyObsUrlBtn'),
    copyDockUrlBtn: document.getElementById('copyDockUrlBtn'),
    openObsBtn: document.getElementById('openObsBtn'),
    remoteSpinBtn: document.getElementById('remoteSpinBtn'),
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
    winnerBanner: document.getElementById('winnerBanner'),
    winnerEmpty: document.getElementById('winnerEmpty'),
    winnerContent: document.getElementById('winnerContent'),
    winnerRingPulse: document.getElementById('winnerRingPulse'),
    resultDex: document.getElementById('resultDex'),
    resultType: document.getElementById('resultType'),
    resultImg: document.getElementById('resultImg'),
    resultName: document.getElementById('resultName'),
    resultFilename: document.getElementById('resultFilename'),
    spinBtn: document.getElementById('spinBtn'),
    spinBtnLabel: document.querySelector('.spin-btn-label'),
    noRepeatsToggle: document.getElementById('noRepeatsToggle'),
    soundToggle: document.getElementById('soundToggle'),
    statusMessage: document.getElementById('statusMessage'),
    historyCount: document.getElementById('historyCount'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),
    historyStrip: document.getElementById('historyStrip')
  };

  const state = {
    allItems: [],
    usedKeys: new Set(),
    history: [],
    mode: initialMode,
    isSpinning: false,
    preferLocalImages: false,
    sourceLabel: 'data/pokemon.json',
    isCustomSource: false,
    isPixelSprite: true,
    pinnedWinnerKey: null,
    objectUrlCache: new Map(), // key -> blob URL (LRU bounded)
    tilePool: [],
    stripItems: [],
    currentScrollX: 0,
    audioCtx: null,
    activeAnimFrame: null,
    activeTimeout: null,
    eventSource: null
  };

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
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
      <circle cx="48" cy="48" r="44" fill="#0f172a" stroke="${accent}" stroke-width="3"/>
      <line x1="6" y1="48" x2="90" y2="48" stroke="#334155" stroke-width="3"/>
      <circle cx="48" cy="48" r="10" fill="#0f172a" stroke="#e2e8f0" stroke-width="2.5"/>
      <text x="48" y="30" text-anchor="middle" fill="#cbd5e1" font-family="VT323, monospace" font-size="14">${dex}</text>
      <text x="48" y="76" text-anchor="middle" fill="#f8fafc" font-family="VT323, monospace" font-size="13">${label}</text>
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
        file: null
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
      file: raw.file || null
    };
  }

  // Lazy LRU ObjectURL cache so large local folders stay low-RAM
  function getLazyObjectUrl(item) {
    if (!item.file) return '';
    if (state.objectUrlCache.has(item.key)) {
      const existing = state.objectUrlCache.get(item.key);
      state.objectUrlCache.delete(item.key);
      state.objectUrlCache.set(item.key, existing);
      return existing;
    }

    const url = URL.createObjectURL(item.file);
    state.objectUrlCache.set(item.key, url);

    if (state.objectUrlCache.size > MAX_OBJECT_URL_CACHE) {
      for (const [oldKey, oldUrl] of state.objectUrlCache) {
        if (oldKey === state.pinnedWinnerKey) continue;
        URL.revokeObjectURL(oldUrl);
        state.objectUrlCache.delete(oldKey);
        if (state.objectUrlCache.size <= MAX_OBJECT_URL_CACHE) break;
      }
    }
    return url;
  }

  function clearObjectUrlCache() {
    for (const url of state.objectUrlCache.values()) {
      URL.revokeObjectURL(url);
    }
    state.objectUrlCache.clear();
  }

  function resolveImageSrc(item) {
    if (item.file) return getLazyObjectUrl(item);
    if (state.preferLocalImages && item.image) return item.image;
    if (item.fallbackUrl) return item.fallbackUrl;
    if (item.image) return item.image;
    return buildSvgPlaceholder(item);
  }

  function bindImageWithFallback(imgEl, item) {
    const primary = resolveImageSrc(item);
    const secondary = !item.file && primary === item.image ? item.fallbackUrl : item.image;

    imgEl.classList.toggle('sprite-crisp', state.isPixelSprite);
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
    if (imgEl.getAttribute('src') !== primary) {
      imgEl.src = primary;
    }
  }

  function probeImage(url) {
    return new Promise((resolve) => {
      if (!url) {
        resolve(false);
        return;
      }
      const img = new Image();
      const timer = setTimeout(() => resolve(false), 1200);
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

  function preloadSingle(item) {
    return new Promise((resolve) => {
      const img = new Image();
      const timer = setTimeout(resolve, 500);
      img.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve();
      };
      img.src = resolveImageSrc(item);
    });
  }

  // Synthesized Web Audio FX (0 external assets)
  function ensureAudioContext() {
    if (!dom.soundToggle.checked) return null;
    if (!state.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) state.audioCtx = new Ctx();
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
    const baseFreq = 700 - progress * 240;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, now + 0.03);

    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.034);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  function playWinSound() {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    const start = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = start + idx * 0.07;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.1, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    });
  }

  function setStatus(msg) {
    if (dom.statusMessage) {
      dom.statusMessage.textContent = msg || '';
    }
  }

  function applyBackground(bg) {
    document.documentElement.classList.remove('bg-transparent', 'bg-green');
    document.body.classList.remove('bg-transparent', 'bg-green');
    if (bg === 'transparent') {
      document.documentElement.classList.add('bg-transparent');
      document.body.classList.add('bg-transparent');
    } else if (bg === 'green') {
      document.documentElement.classList.add('bg-green');
      document.body.classList.add('bg-green');
    }
    if (dom.bgSelect) {
      dom.bgSelect.value = bg === 'green' || bg === 'transparent' ? bg : 'dark';
    }
  }

  function applyScale(scale) {
    const clamped = Math.max(0.25, Math.min(3, Number(scale) || 1));
    document.documentElement.style.setProperty('--widget-scale', clamped.toFixed(3));
    if (dom.sizeSlider && dom.sizeValue && !isObsMode) {
      const pct = Math.round(clamped * 100);
      dom.sizeSlider.value = String(Math.max(50, Math.min(150, pct)));
      dom.sizeValue.textContent = `${pct}%`;
    }
  }

  function fitObsOverlay() {
    if (!isObsMode || !dom.overlayWidget) return;
    if (explicitScale && Number.isFinite(explicitScale)) {
      applyScale(explicitScale);
      return;
    }
    // Measure natural unscaled dimensions and fit cleanly inside OBS Browser Source viewport
    const naturalW = 780;
    const naturalH = dom.overlayWidget.offsetHeight || 340;
    const pad = 12;
    const availW = Math.max(120, window.innerWidth - pad);
    const availH = Math.max(80, window.innerHeight - pad);
    const fitScale = Math.min(availW / naturalW, availH / naturalH);
    applyScale(fitScale);
  }

  function getAvailablePool() {
    if (!dom.noRepeatsToggle.checked) return state.allItems;
    return state.allItems.filter((item) => !state.usedKeys.has(item.key));
  }

  function updatePoolBadge() {
    const total = state.allItems.length;
    const remaining = getAvailablePool().length;
    dom.poolBadge.textContent = `${remaining} / ${total} left`;
    dom.resetPoolBtn.classList.toggle('hidden', state.usedKeys.size === 0);
  }

  function updateSourceDisplay() {
    const count = state.allItems.length;
    const suffix = state.preferLocalImages && !state.isCustomSource ? ' • local' : '';
    dom.sourceStatus.textContent = `${state.sourceLabel} (${count}${suffix})`;
    dom.resetSourceBtn.classList.toggle('hidden', !state.isCustomSource);
    updatePoolBadge();
  }

  // Create fixed 9-tile recycled DOM pool ONCE
  function initTilePool() {
    if (state.tilePool.length > 0) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < TILE_POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.className = 'reel-tile';

      const idEl = document.createElement('span');
      idEl.className = 'reel-tile-id';

      const imgEl = document.createElement('img');
      imgEl.className = 'reel-tile-img sprite-crisp';
      imgEl.decoding = 'async';

      const nameEl = document.createElement('span');
      nameEl.className = 'reel-tile-name';

      el.append(idEl, imgEl, nameEl);
      frag.appendChild(el);
      state.tilePool.push({ el, idEl, imgEl, nameEl, assignedSlot: -1 });
    }
    dom.rouletteTrack.appendChild(frag);
  }

  function getTileMetrics() {
    const rootStyle = getComputedStyle(document.documentElement);
    const tileWidth = parseFloat(rootStyle.getPropertyValue('--tile-width')) || 132;
    const gap = parseFloat(rootStyle.getPropertyValue('--tile-gap')) || 12;
    return { tileWidth, gap, step: tileWidth + gap };
  }

  // Render only the ~9 slots around currentScrollX using the recycled pool
  function renderVirtualReel(scrollX, highlightSlot = -1) {
    state.currentScrollX = scrollX;
    const { step } = getTileMetrics();
    const total = state.stripItems.length;
    if (total === 0) return;

    const firstSlot = Math.max(0, Math.floor(scrollX / step) - 1);
    const usedPoolIndices = new Set();

    for (let k = 0; k < TILE_POOL_SIZE; k++) {
      const slot = firstSlot + k;
      if (slot >= total) break;

      const poolIdx = slot % TILE_POOL_SIZE;
      usedPoolIndices.add(poolIdx);
      const node = state.tilePool[poolIdx];
      const item = state.stripItems[slot];

      if (node.assignedSlot !== slot) {
        node.assignedSlot = slot;
        node.idEl.textContent = `#${String(item.id).padStart(3, '0')}`;
        node.nameEl.textContent = item.name;
        node.imgEl.alt = item.name;
        bindImageWithFallback(node.imgEl, item);
      }

      const x = slot * step - scrollX;
      node.el.style.display = '';
      node.el.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
      node.el.classList.toggle('winner', slot === highlightSlot);
    }

    // Hide any unused pool nodes (when strip is short)
    for (let i = 0; i < TILE_POOL_SIZE; i++) {
      if (!usedPoolIndices.has(i)) {
        state.tilePool[i].el.style.display = 'none';
      }
    }
  }

  function renderInitialStage() {
    initTilePool();
    if (state.allItems.length === 0) return;

    // Reset pool assignments so images refresh cleanly
    state.tilePool.forEach((n) => {
      n.assignedSlot = -1;
    });

    const previewCount = Math.min(12, Math.max(9, state.allItems.length));
    state.stripItems = Array.from({ length: previewCount }, () => {
      return state.allItems[randomInt(state.allItems.length)];
    });

    const { tileWidth, step } = getTileMetrics();
    const viewportWidth = dom.rouletteViewport.clientWidth || 760;
    const centerSlot = Math.floor(previewCount / 2);
    const centerScrollX = centerSlot * step + tileWidth / 2 - viewportWidth / 2;
    renderVirtualReel(centerScrollX, -1);

    const sample = state.allItems[randomInt(state.allItems.length)];
    bindImageWithFallback(dom.spotlightImg, sample);
    dom.spotlightImg.alt = sample.name;
    dom.spotlightLabel.textContent = 'Ready';
    dom.spotlightRing.classList.remove('locked');
  }

  function presentWinner(item, { celebrate = true } = {}) {
    state.pinnedWinnerKey = item.key;
    const accent = TYPE_COLORS[item.type] || '#ef4444';
    dom.winnerBanner.style.setProperty('--accent-color', accent);

    dom.winnerEmpty.classList.add('hidden');
    dom.winnerContent.classList.remove('hidden');

    dom.winnerContent.classList.remove('reveal-pop');
    void dom.winnerContent.offsetWidth;
    dom.winnerContent.classList.add('reveal-pop');

    if (celebrate && dom.winnerRingPulse) {
      dom.winnerRingPulse.classList.remove('burst');
      void dom.winnerRingPulse.offsetWidth;
      dom.winnerRingPulse.classList.add('burst');
    }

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
    }
    if (isObsMode) {
      fitObsOverlay();
    }
  }

  function renderHistory() {
    if (isObsMode) return;
    dom.historyCount.textContent = `(${state.history.length})`;
    dom.clearHistoryBtn.classList.toggle('hidden', state.history.length === 0);
    dom.historyStrip.innerHTML = '';

    if (state.history.length === 0) {
      const p = document.createElement('p');
      p.className = 'history-placeholder';
      p.textContent = 'Your rolled Pokémon will appear here.';
      dom.historyStrip.appendChild(p);
      return;
    }

    const frag = document.createDocumentFragment();
    state.history.forEach((entry) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-chip';
      btn.title = `${entry.item.name} (${entry.item.filename})`;

      const img = document.createElement('img');
      img.alt = entry.item.name;
      bindImageWithFallback(img, entry.item);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'history-chip-name';
      nameSpan.textContent = `#${String(entry.item.id).padStart(3, '0')} ${entry.item.name}`;

      btn.append(img, nameSpan);
      btn.addEventListener('click', () => presentWinner(entry.item, { celebrate: false }));
      frag.appendChild(btn);
    });
    dom.historyStrip.appendChild(frag);
  }

  function finishSpin(winner) {
    state.isSpinning = false;
    dom.spinBtn.disabled = false;
    dom.spinBtnLabel.textContent = 'Pick Random Pokémon';

    if (dom.noRepeatsToggle.checked) {
      state.usedKeys.add(winner.key);
    }

    if (!isObsMode) {
      state.history.unshift({ item: winner, pickedAt: Date.now() });
      if (state.history.length > MAX_HISTORY) {
        state.history.length = MAX_HISTORY;
      }
      renderHistory();
    }

    updatePoolBadge();
    presentWinner(winner, { celebrate: true });
    setStatus(`Selected #${String(winner.id).padStart(3, '0')} ${winner.name} (${winner.filename})`);

    if (isObsMode && window.location.protocol !== 'file:') {
      fetch('/api/result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: winner.id,
          name: winner.name,
          filename: winner.filename,
          remaining: getAvailablePool().length,
          total: state.allItems.length
        })
      }).catch(() => {});
    }
  }

  async function runRouletteSpin(winner, pool) {
    const totalSlots = 58;
    const winnerSlot = 48;
    const strip = new Array(totalSlots);

    for (let i = 0; i < totalSlots; i++) {
      if (i === winnerSlot) {
        strip[i] = winner;
      } else {
        let candidate = pool[randomInt(pool.length)];
        if (pool.length > 1 && i > 0 && candidate.key === strip[i - 1].key) {
          candidate = pool[(pool.indexOf(candidate) + 1) % pool.length];
        }
        strip[i] = candidate;
      }
    }

    // Only preload the single winner sprite (~36 KB)
    await preloadSingle(winner);

    state.stripItems = strip;
    state.tilePool.forEach((n) => {
      n.assignedSlot = -1;
    });

    const { tileWidth, step } = getTileMetrics();
    const viewportWidth = dom.rouletteViewport.clientWidth || 760;

    const startScrollX = 2 * step + tileWidth / 2 - viewportWidth / 2;
    const jitter = (Math.random() - 0.5) * tileWidth * 0.48;
    const targetScrollX = winnerSlot * step + tileWidth / 2 + jitter - viewportWidth / 2;

    renderVirtualReel(startScrollX, -1);

    const duration = 3900;
    const startTime = performance.now();
    let lastPassedSlot = -1;

    function animate(now) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 4.2);
      const scrollX = startScrollX + (targetScrollX - startScrollX) * eased;

      renderVirtualReel(scrollX, t >= 1 ? winnerSlot : -1);

      const centerSlot = Math.floor((scrollX + viewportWidth / 2) / step);
      if (centerSlot !== lastPassedSlot) {
        lastPassedSlot = centerSlot;
        playTickSound(t);
      }

      if (t < 1) {
        state.activeAnimFrame = requestAnimationFrame(animate);
      } else {
        state.activeAnimFrame = null;
        finishSpin(winner);
      }
    }

    state.activeAnimFrame = requestAnimationFrame(animate);
  }

  async function runSpotlightSpin(winner, pool) {
    await preloadSingle(winner);
    dom.spotlightRing.classList.remove('locked');

    const totalSteps = 26;
    let currentStep = 0;
    let lastKey = '';

    function nextTick() {
      currentStep++;
      const progress = currentStep / totalSteps;
      const isFinal = currentStep >= totalSteps;

      let chosen;
      if (isFinal) {
        chosen = winner;
      } else {
        chosen = pool[randomInt(pool.length)];
        if (pool.length > 1 && chosen.key === lastKey) {
          chosen = pool[(pool.indexOf(chosen) + 1) % pool.length];
        }
      }
      lastKey = chosen.key;

      bindImageWithFallback(dom.spotlightImg, chosen);
      dom.spotlightImg.alt = chosen.name;
      dom.spotlightLabel.textContent = chosen.name;

      dom.spotlightImg.classList.add('tick-pop');
      setTimeout(() => dom.spotlightImg.classList.remove('tick-pop'), 55);

      if (isFinal) {
        dom.spotlightRing.classList.add('locked');
        finishSpin(winner);
        return;
      }

      playTickSound(progress);
      const delay = Math.round(45 + Math.pow(progress, 2.6) * 290);
      state.activeTimeout = setTimeout(nextTick, delay);
    }

    nextTick();
  }

  async function triggerSpin() {
    if (state.isSpinning) return;

    const pool = getAvailablePool();
    if (pool.length === 0) {
      setStatus('All items picked! Click "Reset Pool" to spin again.');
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

  async function applyDataset(items, sourceLabel, { isCustom = false, pixelSprite = true } = {}) {
    if (!items || items.length === 0) {
      setStatus('No valid image entries found.');
      return;
    }

    if (state.activeAnimFrame) cancelAnimationFrame(state.activeAnimFrame);
    if (state.activeTimeout) clearTimeout(state.activeTimeout);

    state.isSpinning = false;
    dom.spinBtn.disabled = false;
    dom.spinBtnLabel.textContent = 'Pick Random Pokémon';

    state.allItems = items;
    state.usedKeys.clear();
    state.pinnedWinnerKey = null;
    state.sourceLabel = sourceLabel;
    state.isCustomSource = isCustom;
    state.isPixelSprite = pixelSprite;

    if (!isCustom && items[0] && items[0].image && !items[0].file) {
      state.preferLocalImages = await probeImage(items[0].image);
    } else if (isCustom) {
      state.preferLocalImages = true;
    }

    updateSourceDisplay();
    renderInitialStage();
    setStatus(`Loaded ${items.length} image${items.length === 1 ? '' : 's'} from ${sourceLabel}.`);
  }

  async function loadDefaultManifest() {
    clearObjectUrlCache();
    let rawList = null;

    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('data/pokemon.json', { cache: 'no-cache' });
        if (res.ok) rawList = await res.json();
      } catch {
        // Fallback to window.POKEMON_MANIFEST
      }
    }

    if (!Array.isArray(rawList) && Array.isArray(window.POKEMON_MANIFEST)) {
      rawList = window.POKEMON_MANIFEST;
    }

    if (!Array.isArray(rawList) || rawList.length === 0) {
      setStatus('Could not load data/pokemon.json.');
      return;
    }

    const normalized = rawList.map((entry, idx) => normalizeItem(entry, idx));
    await applyDataset(normalized, 'data/pokemon.json', { isCustom: false, pixelSprite: true });
  }

  async function handleJsonUpload(file) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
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
        setStatus('JSON must contain an array of images (or "pokemon"/"items"/"images").');
        return;
      }

      clearObjectUrlCache();
      const normalized = list.map((entry, idx) => normalizeItem(entry, idx));
      await applyDataset(normalized, file.name, { isCustom: true, pixelSprite: false });
    } catch (err) {
      setStatus(`Invalid JSON: ${err.message}`);
    }
  }

  async function handleFolderUpload(fileList) {
    const files = Array.from(fileList || [])
      .filter((f) => IMAGE_EXT_REGEX.test(f.name) || (f.type && f.type.startsWith('image/')))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    if (files.length === 0) {
      setStatus('No images found in that folder.');
      return;
    }

    clearObjectUrlCache();
    const folderName = files[0].webkitRelativePath
      ? files[0].webkitRelativePath.split('/')[0]
      : 'Selected Folder';

    // Store File references only — Object URLs are created lazily via bounded LRU cache
    const items = files.map((file, idx) => {
      const idMatch = file.name.match(/^(\d+)/);
      return normalizeItem(
        {
          id: idMatch ? Number(idMatch[1]) : idx + 1,
          name: formatNameFromFilename(file.name),
          filename: file.name,
          image: file.name,
          file
        },
        idx
      );
    });

    await applyDataset(items, `${folderName}/`, { isCustom: true, pixelSprite: false });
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

  function buildObsUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set('obs', '1');
    url.searchParams.set('mode', state.mode);
    if (dom.bgSelect && dom.bgSelect.value !== 'dark') {
      url.searchParams.set('bg', dom.bgSelect.value);
    } else {
      url.searchParams.set('bg', 'transparent');
    }
    if (window.location.protocol !== 'file:') {
      url.searchParams.set('controls', '0');
    }
    return url.toString();
  }

  function buildDockUrl() {
    const url = new URL(window.location.href);
    url.search = '?dock=1';
    return url.toString();
  }

  function initDockMode() {
    document.body.classList.add('dock-mode');
    dom.dockPanel.classList.remove('hidden');

    async function triggerRemoteSpin() {
      const mode = dom.dockModeSelect.value;
      try {
        const res = await fetch(`/api/spin?mode=${encodeURIComponent(mode)}`, { method: 'POST' });
        const data = await res.json();
        if (data.overlays === 0) {
          dom.dockLastResult.textContent = 'No OBS overlay open (?obs=1)';
        }
      } catch {
        dom.dockLastResult.textContent = 'Run "npm start" to trigger OBS';
      }
    }

    dom.dockSpinBtn.addEventListener('click', triggerRemoteSpin);
    dom.dockResetPoolBtn.addEventListener('click', async () => {
      try {
        await fetch('/api/reset-pool', { method: 'POST' });
        dom.dockLastResult.textContent = 'Pool reset sent to OBS';
      } catch {
        dom.dockLastResult.textContent = 'Server unavailable';
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !e.repeat) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'SELECT' || tag === 'BUTTON') return;
        e.preventDefault();
        triggerRemoteSpin();
      }
    });

    if (window.location.protocol !== 'file:' && typeof EventSource !== 'undefined') {
      const es = new EventSource('/api/events?role=dock');
      es.addEventListener('status', (e) => {
        try {
          const info = JSON.parse(e.data || '{}');
          const count = Number(info.overlays) || 0;
          dom.dockOverlayStatus.textContent = `${count} OBS connected`;
          dom.dockOverlayStatus.classList.toggle('connected', count > 0);
          if (info.lastResult && info.lastResult.name) {
            const r = info.lastResult;
            const dex = r.id != null ? `#${String(r.id).padStart(3, '0')} ` : '';
            const poolInfo = r.remaining != null && r.total != null ? ` (${r.remaining}/${r.total})` : '';
            dom.dockLastResult.textContent = `Last: ${dex}${r.name}${poolInfo}`;
          }
        } catch {
          // ignore
        }
      });
      state.eventSource = es;
    }
  }

  function connectRemoteEvents() {
    if (window.location.protocol === 'file:' || typeof EventSource === 'undefined') return;

    if (isObsMode) {
      const es = new EventSource('/api/events?role=overlay');
      es.addEventListener('spin', (e) => {
        try {
          const payload = JSON.parse(e.data || '{}');
          if (payload.mode === 'roulette' || payload.mode === 'spotlight') {
            switchMode(payload.mode);
          }
        } catch {
          // ignore malformed payload
        }
        triggerSpin();
      });
      es.addEventListener('reset-pool', () => {
        state.usedKeys.clear();
        updatePoolBadge();
      });
      state.eventSource = es;
    } else if (dom.remoteSpinBtn) {
      dom.remoteSpinBtn.classList.remove('hidden');
      dom.remoteSpinBtn.addEventListener('click', async () => {
        try {
          const res = await fetch(`/api/spin?mode=${encodeURIComponent(state.mode)}`, { method: 'POST' });
          const data = await res.json();
          setStatus(
            data.overlays > 0
              ? `Triggered spin on ${data.overlays} connected OBS overlay${data.overlays === 1 ? '' : 's'}!`
              : 'No OBS overlay connected yet. Add the OBS Overlay URL in OBS Browser Source first.'
          );
        } catch {
          setStatus('Could not reach local server /api/spin.');
        }
      });
    }
  }

  // Apply URL mode flags
  if (isObsMode) {
    document.documentElement.classList.add('obs-mode');
    document.body.classList.add('obs-mode');
    if (initialPanel === 'dark') {
      document.body.classList.add('panel-dark');
    }
  }
  if (hideControls) {
    document.body.classList.add('obs-controls-hidden');
  }
  applyBackground(initialBg);
  if (explicitScale && Number.isFinite(explicitScale)) {
    applyScale(explicitScale);
  }
  dom.soundToggle.checked = initialSound;
  dom.noRepeatsToggle.checked = initialNoRepeats;
  if (initialMode === 'spotlight') {
    state.mode = 'roulette';
    switchMode('spotlight');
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
    setStatus('Pool reset.');
  });

  dom.clearHistoryBtn.addEventListener('click', () => {
    state.history = [];
    renderHistory();
  });

  if (dom.bgSelect) {
    dom.bgSelect.addEventListener('change', () => applyBackground(dom.bgSelect.value));
  }

  if (dom.sizeSlider) {
    dom.sizeSlider.addEventListener('input', () => {
      applyScale(Number(dom.sizeSlider.value) / 100);
    });
  }

  window.addEventListener('resize', () => {
    if (isObsMode) {
      fitObsOverlay();
    } else if (!state.isSpinning && state.stripItems.length > 0) {
      renderVirtualReel(state.currentScrollX, -1);
    }
  });

  if (typeof ResizeObserver !== 'undefined' && dom.rouletteViewport) {
    const ro = new ResizeObserver(() => {
      if (isObsMode) {
        fitObsOverlay();
      } else if (!state.isSpinning && state.stripItems.length > 0) {
        renderVirtualReel(state.currentScrollX, -1);
      }
    });
    ro.observe(dom.rouletteViewport);
  }

  if (dom.copyObsUrlBtn) {
    dom.copyObsUrlBtn.addEventListener('click', async () => {
      const obsUrl = buildObsUrl();
      try {
        await navigator.clipboard.writeText(obsUrl);
        setStatus(`Copied OBS URL: ${obsUrl}`);
      } catch {
        setStatus(`OBS URL: ${obsUrl}`);
      }
    });
  }

  if (dom.copyDockUrlBtn) {
    dom.copyDockUrlBtn.addEventListener('click', async () => {
      const dockUrl = buildDockUrl();
      try {
        await navigator.clipboard.writeText(dockUrl);
        setStatus(`Copied OBS Dock URL: ${dockUrl}`);
      } catch {
        setStatus(`OBS Dock URL: ${dockUrl}`);
      }
    });
  }

  if (dom.openObsBtn) {
    dom.openObsBtn.addEventListener('click', () => {
      window.open(buildObsUrl(), '_blank', 'noopener');
    });
  }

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

  dom.resetSourceBtn.addEventListener('click', () => loadDefaultManifest());

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat) {
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      e.preventDefault();
      triggerSpin();
    }
  });

  window.addEventListener('beforeunload', () => {
    clearObjectUrlCache();
    if (state.eventSource) state.eventSource.close();
  });

  // Boot
  if (isDockMode) {
    initDockMode();
  } else {
    renderHistory();
    connectRemoteEvents();
    loadDefaultManifest().then(() => {
      if (isObsMode) {
        fitObsOverlay();
      }
      if (autoSpin) {
        setTimeout(triggerSpin, 350);
      }
    });
  }
})();
