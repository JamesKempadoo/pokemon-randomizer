import { TILE_POOL_SIZE, TYPE_COLOURS } from '../core/config.js';
import { randomInt } from '../core/data.js';
import { formatDexId } from '../core/format.js';
import { bindImageWithFallback, preloadSingle, preloadStripSprites } from '../media/sprites.js';

export function createStageController({ dom, state, objectUrlCache, isObsMode, explicitScale, getAvailablePool }) {
  let lastLayoutMetricsKey = '';
  let cachedTileMetrics = null;

  function invalidateTileMetrics() {
    cachedTileMetrics = null;
  }

  function applyScale(scale) {
    const clamped = Math.max(0.25, Math.min(4, Number(scale) || 1));
    document.documentElement.style.setProperty('--widget-scale', clamped.toFixed(3));
  }

  function fitObsOverlay() {
    if (!isObsMode || !dom.overlayWidget) return;
    if (explicitScale && Number.isFinite(explicitScale)) {
      applyScale(explicitScale);
      return;
    }
    const naturalW = state.obsWidth || 780;
    const naturalH = dom.overlayWidget.offsetHeight || 210;
    const pad = 12;
    const availW = Math.max(120, window.innerWidth - pad);
    const availH = Math.max(80, window.innerHeight - pad);
    const baseFit = Math.min(availW / naturalW, availH / naturalH);
    applyScale(baseFit * (state.obsScale || 1));
  }

  function applyObsLayout() {
    if (!isObsMode) return;
    const width = state.obsWidth || 780;
    const itemScale = state.obsItemScale || 1;
    const revealScale = state.obsRevealScale || 1;
    const tileW = Math.round(132 * itemScale);
    const tileH = Math.round(152 * itemScale);
    const tileGap = Math.round(12 * itemScale);
    const stageHeight = Math.round(Math.max(192 * itemScale, 192 * revealScale));
    const metricsKey = `${width}|${tileW}|${tileH}|${tileGap}|${stageHeight}`;
    const metricsChanged = metricsKey !== lastLayoutMetricsKey;
    lastLayoutMetricsKey = metricsKey;

    const root = document.documentElement.style;
    root.setProperty('--obs-width', `${width}px`);
    root.setProperty('--obs-item-scale', String(itemScale));
    root.setProperty('--obs-reveal-scale', String(revealScale));
    root.setProperty('--obs-stage-height', `${stageHeight}px`);
    root.setProperty('--tile-width', `${tileW}px`);
    root.setProperty('--tile-height', `${tileH}px`);
    root.setProperty('--tile-gap', `${tileGap}px`);
    cachedTileMetrics = { tileWidth: tileW, gap: tileGap, step: tileW + tileGap };

    if (
      metricsChanged &&
      !state.isSpinning &&
      !state.revealTimeout &&
      state.stripItems.length > 0 &&
      dom.rouletteViewport
    ) {
      const step = tileW + tileGap;
      const viewportWidth = dom.rouletteViewport.clientWidth || width;
      const focusSlot =
        Number.isInteger(state.activeReelSlot) &&
        state.activeReelSlot >= 0 &&
        state.activeReelSlot < state.stripItems.length
          ? state.activeReelSlot
          : Math.floor(state.stripItems.length / 2);
      const focusScrollX = focusSlot * step + tileW / 2 - viewportWidth / 2;
      renderVirtualReel(focusScrollX, focusSlot === state.shinyWinnerSlot ? focusSlot : -1);
    }

    fitObsOverlay();
  }

  function cancelAutoHide() {
    if (state.autoHideTimeout) {
      clearTimeout(state.autoHideTimeout);
      state.autoHideTimeout = null;
    }
    document.body.classList.remove('obs-auto-hidden');
  }

  function scheduleAutoHide() {
    cancelAutoHide();
    if (!isObsMode || !(state.obsAutoHideSec > 0)) return;
    state.autoHideTimeout = setTimeout(() => {
      state.autoHideTimeout = null;
      if (!state.isSpinning && state.obsAutoHideSec > 0) {
        document.body.classList.add('obs-auto-hidden');
      }
    }, Math.round(state.obsAutoHideSec * 1000));
  }

  function stopActiveSpin() {
    cancelAutoHide();
    if (state.activeAnimFrame) {
      cancelAnimationFrame(state.activeAnimFrame);
      state.activeAnimFrame = null;
    }
    if (state.activeTimeout) {
      clearTimeout(state.activeTimeout);
      state.activeTimeout = null;
    }
    if (state.revealTimeout) {
      clearTimeout(state.revealTimeout);
      state.revealTimeout = null;
    }
  }

  function clearWinnerOverlay() {
    if (state.revealTimeout) {
      clearTimeout(state.revealTimeout);
      state.revealTimeout = null;
    }
    state.currentPartyPicks = null;
    if (dom.stageBox) dom.stageBox.classList.remove('has-winner', 'has-party');
    if (dom.partyStage) dom.partyStage.classList.add('hidden');
    if (dom.spotlightStage) dom.spotlightStage.classList.remove('collapsing-to-reel');
    if (dom.spotlightRing) {
      dom.spotlightRing.classList.remove('locked', 'collapsing-to-reel', 'is-shiny');
    }
    if (dom.spotlightShinyBadge) dom.spotlightShinyBadge.classList.add('hidden');
    if (dom.spotlightDetails) dom.spotlightDetails.classList.add('hidden');
    if (state.mode === 'roulette' && dom.spotlightStage) {
      dom.spotlightStage.classList.add('hidden');
    }
  }

  /**
   * Smoothly hides the number/name and shrinks the reveal square back down.
   * - In Roulette mode: shrinks directly into the centre reel-tile size (132x152)
   *   while the surrounding roulette boxes fade in behind it, then hands off into the spin.
   * - In Shuffle mode: shrinks back down to the compact 156x156 shuffle square.
   */
  function collapseWinnerForSpin({ intoReel = false } = {}) {
    if (state.revealTimeout) {
      clearTimeout(state.revealTimeout);
      state.revealTimeout = null;
    }
    const isExpanded = Boolean(dom.spotlightRing && dom.spotlightRing.classList.contains('locked'));
    if (!isExpanded || state.spinDuration <= 0) {
      clearWinnerOverlay();
      return Promise.resolve();
    }

    if (dom.spotlightDetails) dom.spotlightDetails.classList.add('hidden');
    dom.spotlightRing.classList.remove('locked');

    if (intoReel) {
      if (dom.spotlightStage) dom.spotlightStage.classList.add('collapsing-to-reel');
      dom.spotlightRing.classList.add('collapsing-to-reel');
      // Fade the roulette boxes in around the shrinking centre box
      if (dom.stageBox) dom.stageBox.classList.remove('has-winner');
    }

    return new Promise((resolve) => {
      state.activeTimeout = setTimeout(() => {
        state.activeTimeout = null;
        if (intoReel) {
          if (dom.spotlightStage) {
            dom.spotlightStage.classList.remove('collapsing-to-reel');
            dom.spotlightStage.classList.add('hidden');
          }
          dom.spotlightRing.classList.remove('collapsing-to-reel');
        }
        resolve();
      }, 260);
    });
  }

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
    if (cachedTileMetrics) return cachedTileMetrics;
    const rootStyle = getComputedStyle(document.documentElement);
    const tileWidth = parseFloat(rootStyle.getPropertyValue('--tile-width')) || 132;
    const gap = parseFloat(rootStyle.getPropertyValue('--tile-gap')) || 12;
    cachedTileMetrics = { tileWidth, gap, step: tileWidth + gap };
    return cachedTileMetrics;
  }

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
        const isTileShiny =
          slot === state.shinyWinnerSlot ||
          Boolean(state.stripShiny && state.stripShiny[slot]) ||
          (!state.isCustomSource && state.shinyMode === 'always');
        node.el.style.setProperty('--accent-colour', TYPE_COLOURS[item.type] || '#c92632');
        node.el.classList.toggle('is-shiny', isTileShiny);
        node.idEl.textContent = `${isTileShiny ? '★ ' : ''}${formatDexId(item.id)}`;
        node.nameEl.textContent = item.name;
        node.imgEl.alt = item.name;
        bindImageWithFallback(node.imgEl, item, state, objectUrlCache, { shiny: isTileShiny });
      }

      const x = slot * step - scrollX;
      node.el.style.display = '';
      node.el.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
      node.el.classList.toggle('winner', slot === highlightSlot);
    }

    for (let i = 0; i < TILE_POOL_SIZE; i++) {
      if (!usedPoolIndices.has(i)) {
        state.tilePool[i].el.style.display = 'none';
      }
    }
  }

  function renderInitialStage() {
    initTilePool();
    if (state.allItems.length === 0) return;

    state.tilePool.forEach((n) => {
      n.assignedSlot = -1;
    });

    const previewPool = getAvailablePool();
    const previewSource = previewPool.length > 0 ? previewPool : state.allItems;
    const previewCount = Math.min(20, Math.max(TILE_POOL_SIZE + 2, previewSource.length));
    state.stripItems = Array.from({ length: previewCount }, () => {
      return previewSource[randomInt(previewSource.length)];
    });
    state.stripShiny = [];
    state.shinyWinnerSlot = -1;

    const { tileWidth, step } = getTileMetrics();
    const viewportWidth = dom.rouletteViewport.clientWidth || 760;
    const centreSlot = Math.floor(previewCount / 2);
    state.activeReelSlot = centreSlot;
    const centreScrollX = centreSlot * step + tileWidth / 2 - viewportWidth / 2;
    renderVirtualReel(centreScrollX, -1);

    const sample = previewSource[randomInt(previewSource.length)];
    const initialShiny = !state.isCustomSource && state.shinyMode === 'always';
    state.currentSpotlightItem = sample;
    state.currentSpotlightShiny = initialShiny;
    dom.spotlightRing.style.setProperty('--accent-colour', TYPE_COLOURS[sample.type] || '#c92632');
    dom.spotlightRing.classList.toggle('is-shiny', initialShiny);
    bindImageWithFallback(dom.spotlightImg, sample, state, objectUrlCache, { shiny: initialShiny });
    dom.spotlightImg.alt = sample.name;
    if (dom.spotlightDetails) dom.spotlightDetails.classList.add('hidden');
    if (dom.spotlightShinyBadge) dom.spotlightShinyBadge.classList.add('hidden');
    dom.spotlightRing.classList.remove('locked');
  }

  function presentParty(picks, { animate = true } = {}) {
    if (!dom.partyStage || !dom.partyGrid || !Array.isArray(picks) || picks.length === 0) return;
    if (state.revealTimeout) {
      clearTimeout(state.revealTimeout);
      state.revealTimeout = null;
    }
    state.currentPartyPicks = picks;
    if (dom.stageBox) {
      dom.stageBox.classList.remove('has-winner');
      dom.stageBox.classList.add('has-party');
    }
    if (dom.spotlightStage) dom.spotlightStage.classList.add('hidden');
    if (dom.spotlightRing) dom.spotlightRing.classList.remove('locked');

    dom.partyGrid.classList.toggle('is-six', picks.length > 3);
    dom.partyGrid.innerHTML = '';

    const frag = document.createDocumentFragment();
    picks.forEach(({ item, shiny }, idx) => {
      const isShiny = Boolean(shiny && !state.isCustomSource);
      const card = document.createElement('div');
      card.className = `party-card${isShiny ? ' is-shiny' : ''}`;
      card.style.setProperty('--accent-colour', TYPE_COLOURS[item.type] || '#c92632');
      card.style.animationDelay = animate ? `${idx * 90}ms` : '0ms';

      const idEl = document.createElement('span');
      idEl.className = 'party-card-id';
      idEl.textContent = `${isShiny ? '★ ' : ''}${formatDexId(item.id)}`;

      const imgEl = document.createElement('img');
      imgEl.className = 'party-card-img sprite-crisp';
      imgEl.alt = item.name;
      bindImageWithFallback(imgEl, item, state, objectUrlCache, { shiny: isShiny });

      const nameEl = document.createElement('span');
      nameEl.className = 'party-card-name';
      nameEl.textContent = item.name;

      card.append(idEl, imgEl, nameEl);
      frag.appendChild(card);
    });

    dom.partyGrid.appendChild(frag);
    dom.partyStage.classList.remove('hidden');

    if (isObsMode) {
      fitObsOverlay();
      scheduleAutoHide();
    }
  }

  async function runPartyRoll(picks, onComplete) {
    cancelAutoHide();
    clearWinnerOverlay();
    await Promise.all(
      picks.map(({ item, shiny }) => preloadSingle(item, state, objectUrlCache, 600, { shiny }))
    );
    if (!state.isSpinning) return;
    presentParty(picks, { animate: state.spinDuration > 0 });
    const delay = state.spinDuration > 0 ? Math.min(650, picks.length * 90 + 120) : 0;
    if (delay > 0) {
      await new Promise((resolve) => {
        state.activeTimeout = setTimeout(() => {
          state.activeTimeout = null;
          resolve();
        }, delay);
      });
    }
    if (!state.isSpinning) return;
    onComplete(picks);
  }

  function presentWinner(item, { shiny = false } = {}) {
    state.currentPartyPicks = null;
    if (dom.stageBox) dom.stageBox.classList.remove('has-party');
    if (dom.partyStage) dom.partyStage.classList.add('hidden');
    if (state.revealTimeout) {
      clearTimeout(state.revealTimeout);
      state.revealTimeout = null;
    }
    const isShiny = Boolean(shiny && !state.isCustomSource);
    state.pinnedWinnerKey = item.key;
    state.currentSpotlightItem = item;
    state.currentSpotlightShiny = isShiny;
    const accent = TYPE_COLOURS[item.type] || '#c92632';

    if (dom.spotlightStage) dom.spotlightStage.classList.remove('collapsing-to-reel');
    dom.spotlightRing.classList.remove('collapsing-to-reel');
    dom.spotlightRing.classList.toggle('is-shiny', isShiny);
    dom.spotlightRing.style.setProperty('--accent-colour', accent);
    bindImageWithFallback(dom.spotlightImg, item, state, objectUrlCache, { shiny: isShiny });
    dom.spotlightImg.alt = item.name;
    if (dom.spotlightDex) dom.spotlightDex.textContent = formatDexId(item.id);
    if (dom.spotlightShinyBadge) dom.spotlightShinyBadge.classList.toggle('hidden', !isShiny);
    dom.spotlightLabel.textContent = item.name;

    if (state.mode === 'roulette') {
      if (dom.stageBox) dom.stageBox.classList.add('has-winner');
      dom.spotlightRing.classList.remove('locked');
      if (dom.spotlightDetails) dom.spotlightDetails.classList.add('hidden');
      dom.spotlightStage.classList.remove('hidden');
      // Force compact 156x156 frame before expanding with the shared .locked transition
      void dom.spotlightRing.offsetWidth;
    }

    if (dom.spotlightDetails) dom.spotlightDetails.classList.remove('hidden');
    dom.spotlightRing.classList.add('locked');

    if (isObsMode) {
      fitObsOverlay();
      scheduleAutoHide();
    }
  }

  function refreshVisibleSprites() {
    if (state.isSpinning || state.allItems.length === 0) return;

    state.tilePool.forEach((n) => {
      n.assignedSlot = -1;
    });
    if (state.stripItems.length > 0) {
      renderVirtualReel(state.currentScrollX, -1);
    }

    const previewPool = getAvailablePool();
    const source = previewPool.length > 0 ? previewPool : state.allItems;
    const pinnedItem = state.pinnedWinnerKey
      ? state.allItems.find((item) => item.key === state.pinnedWinnerKey)
      : null;

    if (dom.spotlightImg) {
      const spotItem = state.currentSpotlightItem || pinnedItem || source[0];
      if (spotItem) {
        state.currentSpotlightItem = spotItem;
        const wantShiny =
          state.shinyMode === 'always' || Boolean(state.currentSpotlightShiny && state.shinyMode !== 'off');
        bindImageWithFallback(dom.spotlightImg, spotItem, state, objectUrlCache, { shiny: wantShiny });
      }
    }

    if (
      Array.isArray(state.currentPartyPicks) &&
      state.currentPartyPicks.length > 0 &&
      dom.partyStage &&
      !dom.partyStage.classList.contains('hidden')
    ) {
      const refreshedPicks = state.currentPartyPicks.map(({ item, shiny }) => ({
        item,
        shiny: state.shinyMode === 'always' || Boolean(shiny && state.shinyMode !== 'off')
      }));
      presentParty(refreshedPicks, { animate: false });
    }
  }

  async function runRouletteSpin(winner, pool, onComplete, { shiny = false } = {}) {
    cancelAutoHide();
    const duration = state.spinDuration;
    const wasExpanded = Boolean(dom.spotlightRing && dom.spotlightRing.classList.contains('locked'));
    const previousItem = wasExpanded ? state.currentSpotlightItem : null;

    const { tileWidth, step } = getTileMetrics();
    const viewportWidth = dom.rouletteViewport.clientWidth || 760;
    const halfSlots = Math.max(2, Math.ceil(viewportWidth / 2 / step));
    const startSlot = halfSlots;
    const winnerSlot =
      duration <= 0
        ? startSlot + 2
        : Math.max(startSlot + 14, Math.min(115, startSlot + Math.round((duration / 1000) * 12)));
    const totalSlots = winnerSlot + halfSlots + 4;
    const strip = new Array(totalSlots);
    const stripShiny = new Array(totalSlots).fill(false);
    state.shinyWinnerSlot = shiny ? winnerSlot : -1;

    for (let i = 0; i < totalSlots; i++) {
      if (i === winnerSlot) {
        strip[i] = winner;
        stripShiny[i] = Boolean(shiny);
      } else if (i === startSlot && previousItem && duration > 0) {
        // Place the previous winner dead-centre so the shrinking box hands off seamlessly into the reel
        strip[i] = previousItem;
        stripShiny[i] = Boolean(state.currentSpotlightShiny);
      } else {
        let candidate = pool[randomInt(pool.length)];
        if (pool.length > 1 && i > 0 && candidate.key === strip[i - 1].key) {
          candidate = pool[(pool.indexOf(candidate) + 1) % pool.length];
        }
        strip[i] = candidate;
        if (!state.isCustomSource) {
          if (state.shinyMode === 'always') {
            stripShiny[i] = true;
          } else if (state.shinyMode === 'odds') {
            stripShiny[i] = Math.random() * 100 < state.shinyOdds;
          }
        }
      }
    }

    const startScrollX = startSlot * step + tileWidth / 2 - viewportWidth / 2;
    const jitter = duration <= 0 ? 0 : (Math.random() - 0.5) * tileWidth * 0.48;
    const targetScrollX = winnerSlot * step + tileWidth / 2 + jitter - viewportWidth / 2;

    state.stripItems = strip;
    state.stripShiny = stripShiny;
    state.tilePool.forEach((n) => {
      n.assignedSlot = -1;
    });

    if (duration <= 0) {
      clearWinnerOverlay();
      await preloadSingle(winner, state, objectUrlCache, 500, { shiny });
      if (!state.isSpinning) return;
      state.activeReelSlot = winnerSlot;
      renderVirtualReel(targetScrollX, winnerSlot);
      onComplete(winner, { revealDelay: 0, shiny });
      return;
    }

    // Position the reel (with previousItem dead-centre) behind the reveal box before shrinking into it
    renderVirtualReel(startScrollX, -1);

    const collapsePromise = collapseWinnerForSpin({ intoReel: true });

    await Promise.all([
      collapsePromise,
      preloadSingle(winner, state, objectUrlCache, 500, { shiny }),
      preloadStripSprites(strip, state, objectUrlCache, 14)
    ]);
    if (!state.isSpinning) return;

    const startTime = performance.now();

    function animate(now) {
      const elapsed = now - startTime;
      const t = Math.max(0, Math.min(1, elapsed / duration));
      const eased = 1 - Math.pow(1 - t, 4.2);
      const scrollX = startScrollX + (targetScrollX - startScrollX) * eased;

      renderVirtualReel(scrollX, t >= 1 ? winnerSlot : -1);

      if (t < 1) {
        state.activeAnimFrame = requestAnimationFrame(animate);
      } else {
        state.activeAnimFrame = null;
        state.activeReelSlot = winnerSlot;
        onComplete(winner, { revealDelay: 240, shiny });
      }
    }

    state.activeAnimFrame = requestAnimationFrame(animate);
  }

  async function runSpotlightSpin(winner, pool, onComplete, { shiny = false } = {}) {
    cancelAutoHide();
    const duration = state.spinDuration;
    if (duration <= 0) {
      clearWinnerOverlay();
      await preloadSingle(winner, state, objectUrlCache, 500, { shiny });
      if (!state.isSpinning) return;
      onComplete(winner, { revealDelay: 0, shiny });
      return;
    }

    const collapsePromise = collapseWinnerForSpin({ intoReel: false });

    const totalSteps = Math.max(8, Math.min(48, Math.round((duration / 1000) * 6.5)));
    const sequence = [];
    let lastKey = '';
    for (let i = 1; i <= totalSteps; i++) {
      let chosen;
      if (i === totalSteps) {
        chosen = winner;
      } else {
        chosen = pool[randomInt(pool.length)];
        if (pool.length > 1 && chosen.key === lastKey) {
          chosen = pool[(pool.indexOf(chosen) + 1) % pool.length];
        }
      }
      lastKey = chosen.key;
      sequence.push(chosen);
    }

    await Promise.all([
      collapsePromise,
      preloadSingle(winner, state, objectUrlCache, 500, { shiny }),
      preloadStripSprites(sequence, state, objectUrlCache, 10)
    ]);
    if (!state.isSpinning) return;

    const rawWeights = [];
    let weightSum = 0;
    for (let i = 1; i < totalSteps; i++) {
      const progress = i / totalSteps;
      const w = 0.25 + Math.pow(progress, 2.5);
      rawWeights.push(w);
      weightSum += w;
    }
    const stepDelays = rawWeights.map((w) => Math.max(24, Math.round((w / weightSum) * duration)));

    let currentStep = 0;

    function nextTick() {
      const chosen = sequence[currentStep];
      currentStep++;
      const isFinal = currentStep >= totalSteps;
      const stepShiny = isFinal
        ? shiny
        : !state.isCustomSource &&
          (state.shinyMode === 'always' ||
            (state.shinyMode === 'odds' && Math.random() * 100 < state.shinyOdds));

      state.currentSpotlightItem = chosen;
      state.currentSpotlightShiny = stepShiny;
      dom.spotlightRing.style.setProperty('--accent-colour', TYPE_COLOURS[chosen.type] || '#c92632');
      dom.spotlightRing.classList.toggle('is-shiny', stepShiny);
      bindImageWithFallback(dom.spotlightImg, chosen, state, objectUrlCache, { shiny: stepShiny });
      dom.spotlightImg.alt = chosen.name;

      dom.spotlightImg.classList.add('tick-pop');
      setTimeout(() => dom.spotlightImg.classList.remove('tick-pop'), 55);

      if (isFinal) {
        onComplete(winner, { revealDelay: 180, shiny });
        return;
      }

      const delay = stepDelays[currentStep - 1] || 80;
      state.activeTimeout = setTimeout(nextTick, delay);
    }

    nextTick();
  }

  return {
    applyScale,
    applyObsLayout,
    fitObsOverlay,
    invalidateTileMetrics,
    cancelAutoHide,
    scheduleAutoHide,
    stopActiveSpin,
    clearWinnerOverlay,
    collapseWinnerForSpin,
    renderVirtualReel,
    renderInitialStage,
    presentWinner,
    presentParty,
    refreshVisibleSprites,
    runRouletteSpin,
    runSpotlightSpin,
    runPartyRoll
  };
}
