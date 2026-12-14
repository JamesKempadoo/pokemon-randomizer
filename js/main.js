import { DEFAULT_OBS_HIDDEN, MAX_HISTORY } from './core/config.js';
import { createObjectUrlCache, randomInt } from './core/data.js';
import { formatPokemonLabel } from './core/format.js';
import { createPoolController } from './core/pool.js';
import { parseBootOptions } from './core/settings.js';
import {
  detectServerApi,
  fetchServerState,
  getPersistenceId,
  hasServerApi,
  isLocalHost,
  loadHistoryLocal,
  loadRemovedIdsLocal,
  loadRollStackLocal,
  postResult,
  postSettings,
  saveModeLocal,
  saveNoRepeatsLocal
} from './core/storage.js';
import { probeImage } from './media/sprites.js';
import { createDatasetLoaders } from './media/uploads.js';
import { isConfirmModalOpen } from './ui/confirm.js';
import { createControlsController } from './ui/controls.js';
import { initDockMode } from './ui/dock.js';
import { queryDom } from './ui/dom.js';
import { createPoolModalController } from './ui/pool-modal.js';
import { createStageController } from './ui/stage.js';
import { connectRemoteEvents } from './ui/sync.js';

const boot = parseBootOptions();
const { isDockMode, isObsMode, explicit } = boot;

const dom = queryDom();

const state = {
  allItems: [],
  usedKeys: new Set(),
  rollStack: [],
  history: [],
  mode: boot.initialMode,
  spinDuration: boot.initialDuration,
  spriteGen: boot.initialSpriteGen,
  enabledGens: boot.initialEnabledGens,
  excludeLegendaries: boot.initialExcludeLegendaries,
  excludeMythicals: boot.initialExcludeMythicals,
  rollCount: boot.initialRollCount,
  obsBg: boot.initialObsBg,
  ...boot.initialLayout,
  lastAutoHideSec: boot.initialLayout.obsAutoHideSec > 0 ? boot.initialLayout.obsAutoHideSec : 5,
  obsHidden: DEFAULT_OBS_HIDDEN,
  ...boot.initialShiny,
  shinyWinnerSlot: -1,
  currentSpotlightShiny: false,
  isSpinning: false,
  preferLocalImages: false,
  localImageMaxId: 0,
  sourceLabel: 'data/pokemon.json',
  isCustomSource: false,
  isPixelSprite: true,
  pinnedWinnerKey: null,
  currentSpotlightItem: null,
  currentPartyPicks: null,
  tilePool: [],
  stripItems: [],
  stripShiny: [],
  activeReelSlot: -1,
  currentScrollX: 0,
  activeAnimFrame: null,
  activeTimeout: null,
  revealTimeout: null,
  autoHideTimeout: null,
  resizeObserver: null,
  eventSource: null,
  connectedOverlays: 0,
  hasReceivedInitialStatus: false,
  lastSeenServerResult: ''
};

const objectUrlCache = createObjectUrlCache(() => state.pinnedWinnerKey);

function setStatus(msg) {
  if (dom.statusMessage) dom.statusMessage.textContent = msg || '';
}

let poolModal;
const stage = createStageController({
  dom,
  state,
  objectUrlCache,
  isObsMode,
  explicitScale: boot.explicitScale,
  getAvailablePool: () => poolCtrl.getAvailablePool()
});

const controls = createControlsController({
  dom,
  state,
  isObsMode,
  explicit,
  stage,
  objectUrlCache,
  setStatus
});

const poolCtrl = createPoolController({
  dom,
  state,
  stage,
  onPoolChanged: () => poolModal && poolModal.refresh(),
  onHistoryChanged: () => controls.renderHistory(),
  onApplyGens: (gens, opts) => controls.applyEnabledGens(gens, opts),
  onApplyExcludeLegendaries: (flag, opts) => controls.applyExcludeLegendaries(flag, opts),
  onApplyExcludeMythicals: (flag, opts) => controls.applyExcludeMythicals(flag, opts),
  onApplyImportedData: ({ enabledGens, excludeLegendaries, excludeMythicals, noRepeats, history, settings }) => {
    const serverPatch = {};
    if (Array.isArray(enabledGens)) serverPatch.enabledGens = enabledGens;
    if (typeof excludeLegendaries === 'boolean') serverPatch.excludeLegendaries = excludeLegendaries;
    if (typeof excludeMythicals === 'boolean') serverPatch.excludeMythicals = excludeMythicals;
    if (typeof noRepeats === 'boolean') {
      dom.noRepeatsToggle.checked = noRepeats;
      controls.updateNoRepeatsPill();
      saveNoRepeatsLocal(noRepeats);
      serverPatch.noRepeats = noRepeats;
    }
    if (Array.isArray(history)) {
      state.history = controls.resolveHistoryEntries(history);
      controls.renderHistory();
    }
    if (settings) {
      if (settings.mode === 'roulette' || settings.mode === 'spotlight') {
        switchMode(settings.mode, { persistLocal: true });
      }
      if (settings.rollCount != null) {
        controls.applyRollCount(settings.rollCount);
      }
      if (settings.spinDuration != null) {
        controls.applySpinDuration(settings.spinDuration, { forceInputSync: true });
        serverPatch.spinDuration = state.spinDuration;
      }
      if (typeof settings.spriteGen === 'string') {
        controls.applySpriteGen(settings.spriteGen, { refresh: true });
        serverPatch.spriteGen = state.spriteGen;
      }
      if (settings.shinyMode != null || settings.shinyOdds != null) {
        controls.applyShinySettings({
          shinyMode: settings.shinyMode,
          shinyOdds: settings.shinyOdds
        });
        serverPatch.shinyMode = state.shinyMode;
        serverPatch.shinyOdds = state.shinyOdds;
      }
      if (typeof settings.obsBg === 'string') {
        controls.applyObsBackground(settings.obsBg);
        serverPatch.obsBg = state.obsBg;
      }
      if (settings.obsLayout && typeof settings.obsLayout === 'object') {
        controls.applyObsLayout(settings.obsLayout);
        Object.assign(serverPatch, settings.obsLayout);
      }
    }
    updateSourceDisplay();
    if (!state.isCustomSource && Object.keys(serverPatch).length > 0) {
      postSettings(serverPatch);
    }
  },
  setStatus
});

poolModal = createPoolModalController({
  state,
  getActiveItems: () => poolCtrl.getActiveCatalogueItems(),
  onToggleItem: (item, shouldRemove) => poolCtrl.toggleItem(item, shouldRemove),
  onBulkSetItems: (items, shouldRemove, label) => poolCtrl.bulkSetItems(items, shouldRemove, label),
  onRestoreAll: () => poolCtrl.resetPool(),
  onExcludeAll: () => poolCtrl.excludeAll(),
  onExportSave: () => poolCtrl.exportPoolSave(),
  onImportSave: (file) => poolCtrl.importPoolSave(file),
  onCopyList: (which) => poolCtrl.copyPoolList(which)
});

function handleEnabledGensChanged() {
  poolCtrl.updatePoolBadge();
  poolModal.refresh();
  if (!state.isSpinning && state.allItems.length > 0) {
    stage.clearWinnerOverlay();
    stage.renderInitialStage();
  }
}

function reshowWinner(payload) {
  if (!payload || state.isSpinning) return;
  if (Array.isArray(payload.team) && payload.team.length > 0) {
    const picks = payload.team
      .map((m) => {
        const item =
          state.allItems.find((i) => m.id != null && i.id === Number(m.id)) ||
          state.allItems.find((i) => m.name && i.name === m.name);
        return item ? { item, shiny: Boolean(m.shiny) } : null;
      })
      .filter(Boolean);
    if (picks.length > 0) {
      stage.presentParty(picks, { animate: true });
      return;
    }
  }
  const matched =
    state.allItems.find((item) => payload.id != null && item.id === Number(payload.id)) ||
    state.allItems.find((item) => payload.name && item.name === payload.name);
  if (matched) {
    stage.presentWinner(matched, { shiny: Boolean(payload.shiny) });
  }
}

function updateSourceDisplay() {
  if (dom.sourceStatus) {
    const activeCount = poolCtrl.getActiveCatalogueItems().length;
    dom.sourceStatus.textContent = state.isCustomSource
      ? `${state.sourceLabel} (${state.allItems.length})`
      : `${state.sourceLabel} (${activeCount}/${state.allItems.length})`;
  }
  if (dom.resetSourceBtn) {
    dom.resetSourceBtn.classList.toggle('hidden', !state.isCustomSource);
  }
  if (dom.genBar) {
    dom.genBar.classList.toggle('hidden', state.isCustomSource);
  }
  poolCtrl.updatePoolBadge();
}

function rollShinyForWinner() {
  if (state.isCustomSource) return false;
  if (state.shinyMode === 'always') return true;
  if (state.shinyMode === 'odds') return Math.random() * 100 < state.shinyOdds;
  return false;
}

async function restorePersistedPool() {
  if (!state.isCustomSource && hasServerApi()) {
    const data = await fetchServerState();
    if (data) {
      controls.hydrateFromServerState(data);
      if (Array.isArray(data.recentHistory)) {
        state.history = controls.resolveHistoryEntries(data.recentHistory);
        controls.renderHistory({ persistLocal: false });
      }
      if (Array.isArray(data.removed)) {
        poolCtrl.applyRemovedIds(data.removed);
        if (Array.isArray(data.rollOrder)) poolCtrl.applyRollStackIds(data.rollOrder);
        poolCtrl.savePoolLocal();
        return;
      }
    }
  }
  const { savedMode } = controls.hydrateFromLocalStorage() || {};
  if (savedMode && !boot.params.has('mode') && savedMode !== state.mode) {
    switchMode(savedMode, { persistLocal: false });
  }
  state.history = controls.resolveHistoryEntries(loadHistoryLocal(state.sourceLabel));
  controls.renderHistory({ persistLocal: false });
  poolCtrl.applyRemovedIds(loadRemovedIdsLocal(state.sourceLabel));
  poolCtrl.applyRollStackIds(loadRollStackLocal(state.sourceLabel));
}

function resetSpinButtonLabel() {
  dom.spinBtn.disabled = false;
  dom.spinBtnLabel.textContent =
    state.rollCount > 1 ? `Roll ${state.rollCount} Pokémon` : 'Pick Random Pokémon';
}

function finishSpin(winner, { revealDelay = 0, shiny = false } = {}) {
  state.isSpinning = false;
  resetSpinButtonLabel();

  const shouldRemove = dom.noRepeatsToggle.checked;
  if (shouldRemove) {
    state.usedKeys.add(winner.key);
    state.rollStack = state.rollStack.filter((k) => k !== winner.key);
    state.rollStack.push(winner.key);
    poolCtrl.savePoolLocal();
  }

  const pickedAt = Date.now();
  if (!isObsMode) {
    state.history.unshift({ item: winner, shiny: Boolean(shiny), pickedAt });
    if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;
    controls.renderHistory();
  }

  poolCtrl.updatePoolBadge();
  poolModal.refresh();
  if (revealDelay > 0) {
    state.revealTimeout = setTimeout(() => {
      state.revealTimeout = null;
      stage.presentWinner(winner, { shiny });
    }, revealDelay);
  } else {
    stage.presentWinner(winner, { shiny });
  }
  setStatus(`Selected ${formatPokemonLabel(winner, shiny)}`);

  if (dom.obsReshowBtn) dom.obsReshowBtn.disabled = false;

  const remaining = poolCtrl.getAvailablePool().length;
  const activeTotal = poolCtrl.getActiveCatalogueItems().length;
  state.lastSeenServerResult = `ts:${pickedAt}`;
  postResult({
    id: winner.id,
    persistId: getPersistenceId(winner, state.isCustomSource),
    removeFromPool: shouldRemove && !state.isCustomSource,
    isCustom: state.isCustomSource,
    fromOverlay: isObsMode,
    name: winner.name,
    filename: winner.filename,
    shiny: Boolean(shiny),
    pickedAt,
    remaining,
    total: activeTotal
  });
}

function finishPartyRoll(picks) {
  state.isSpinning = false;
  resetSpinButtonLabel();

  const shouldRemove = dom.noRepeatsToggle.checked;
  const pickedAt = Date.now();
  for (const { item, shiny } of picks) {
    if (shouldRemove) {
      state.usedKeys.add(item.key);
      state.rollStack = state.rollStack.filter((k) => k !== item.key);
      state.rollStack.push(item.key);
    }
    if (!isObsMode) {
      state.history.unshift({ item, shiny: Boolean(shiny), pickedAt });
    }
  }
  if (shouldRemove) poolCtrl.savePoolLocal();
  if (!isObsMode) {
    if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;
    controls.renderHistory();
  }

  poolCtrl.updatePoolBadge();
  poolModal.refresh();

  const summaryNames = picks.map((p) => `${p.shiny ? '★ ' : ''}${p.item.name}`).join(', ');
  setStatus(`Rolled party of ${picks.length}: ${summaryNames}`);

  if (dom.obsReshowBtn) dom.obsReshowBtn.disabled = false;

  const remaining = poolCtrl.getAvailablePool().length;
  const activeTotal = poolCtrl.getActiveCatalogueItems().length;
  state.lastSeenServerResult = `ts:${pickedAt}`;
  postResult({
    removeFromPool: shouldRemove && !state.isCustomSource,
    isCustom: state.isCustomSource,
    fromOverlay: isObsMode,
    pickedAt,
    remaining,
    total: activeTotal,
    team: picks.map(({ item, shiny }) => ({
      id: item.id,
      persistId: getPersistenceId(item, state.isCustomSource),
      name: item.name,
      filename: item.filename,
      shiny: Boolean(shiny)
    }))
  });
}

async function triggerSpin({ count } = {}) {
  if (state.isSpinning) return;

  const pool = poolCtrl.getAvailablePool();
  const activeTotal = poolCtrl.getActiveCatalogueItems().length;
  if (pool.length === 0) {
    setStatus(`All ${activeTotal} items picked! Click "Reset to ${activeTotal}" to spin again.`);
    return;
  }

  const desiredCount = count != null ? Number(count) : state.rollCount;

  state.isSpinning = true;
  dom.spinBtn.disabled = true;
  dom.spinBtnLabel.textContent = desiredCount > 1 ? `Rolling ${desiredCount}…` : 'Spinning…';
  setStatus('');

  if (desiredCount > 1) {
    const take = Math.min(desiredCount, pool.length);
    const bag = [...pool];
    const picks = [];
    for (let i = 0; i < take; i++) {
      const idx = randomInt(bag.length);
      const [item] = bag.splice(idx, 1);
      picks.push({ item, shiny: rollShinyForWinner() });
    }
    try {
      await stage.runPartyRoll(picks, finishPartyRoll);
    } catch (err) {
      state.isSpinning = false;
      resetSpinButtonLabel();
      setStatus(`Party roll failed: ${err.message}`);
    }
    return;
  }

  const winner = pool[randomInt(pool.length)];
  const isShiny = rollShinyForWinner();

  try {
    if (state.mode === 'roulette') {
      await stage.runRouletteSpin(winner, pool, finishSpin, { shiny: isShiny });
    } else {
      await stage.runSpotlightSpin(winner, pool, finishSpin, { shiny: isShiny });
    }
  } catch (err) {
    state.isSpinning = false;
    resetSpinButtonLabel();
    setStatus(`Spin failed: ${err.message}`);
  }
}

async function applyDataset(items, sourceLabel, { isCustom = false, pixelSprite = true } = {}) {
  if (!items || items.length === 0) {
    setStatus('No valid image entries found.');
    return;
  }

  stage.stopActiveSpin();
  stage.clearWinnerOverlay();

  state.isSpinning = false;
  resetSpinButtonLabel();

  state.allItems = items;
  state.usedKeys.clear();
  state.rollStack = [];
  state.pinnedWinnerKey = null;
  state.sourceLabel = sourceLabel;
  state.isCustomSource = isCustom;
  state.isPixelSprite = pixelSprite;

  if (!isCustom && items[0] && items[0].image && !items[0].file) {
    const hasGen1Local = await probeImage(items[0].image);
    state.preferLocalImages = hasGen1Local;
    if (hasGen1Local && items[151] && items[151].image) {
      const hasGen2Local = await probeImage(items[151].image);
      state.localImageMaxId = hasGen2Local ? Infinity : 151;
    } else {
      state.localImageMaxId = hasGen1Local ? 151 : 0;
    }
  } else if (isCustom) {
    state.preferLocalImages = true;
    state.localImageMaxId = Infinity;
  }

  await restorePersistedPool();
  updateSourceDisplay();
  poolModal.refresh();
  stage.renderInitialStage();

  const remaining = poolCtrl.getAvailablePool().length;
  setStatus(
    state.usedKeys.size > 0
      ? `Loaded ${items.length} image${items.length === 1 ? '' : 's'} from ${sourceLabel} (${remaining} remaining).`
      : `Loaded ${items.length} image${items.length === 1 ? '' : 's'} from ${sourceLabel}.`
  );
}

const { loadDefaultManifest, handleJsonUpload, handleFolderUpload } = createDatasetLoaders({
  objectUrlCache,
  applyDataset,
  onImportBackup: (file) => poolCtrl.importPoolSave(file),
  setStatus
});

function switchMode(newMode, { persistLocal = true } = {}) {
  if (state.isSpinning || state.mode === newMode) return;
  state.mode = newMode;
  dom.modeTabs.forEach((tab) => {
    const active = tab.dataset.mode === newMode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  dom.rouletteStage.classList.toggle('hidden', newMode !== 'roulette');
  dom.spotlightStage.classList.toggle('hidden', newMode !== 'spotlight');
  stage.clearWinnerOverlay();
  if (persistLocal && !isObsMode) saveModeLocal(newMode);
  controls.syncObsOverlayLink();
}

function bindMainEvents() {
  dom.spinBtn.addEventListener('click', triggerSpin);
  dom.modeTabs.forEach((tab) => tab.addEventListener('click', () => switchMode(tab.dataset.mode)));

  controls.bindControlEvents({
    onNoRepeatsChange: () => poolCtrl.updatePoolBadge(),
    onGensChanged: () => {
      updateSourceDisplay();
      handleEnabledGensChanged();
    }
  });

  if (dom.editPoolBtn) dom.editPoolBtn.addEventListener('click', () => poolModal.open());
  if (dom.undoLastBtn) dom.undoLastBtn.addEventListener('click', () => poolCtrl.undoLastRoll());
  dom.resetPoolBtn.addEventListener('click', () => poolCtrl.resetPool());

  const handleViewportResize = () => {
    if (isObsMode) {
      stage.fitObsOverlay();
    } else if (!state.isSpinning && state.stripItems.length > 0) {
      stage.invalidateTileMetrics();
      stage.renderVirtualReel(state.currentScrollX, -1);
    }
  };
  window.addEventListener('resize', handleViewportResize);
  if (typeof ResizeObserver !== 'undefined' && dom.rouletteViewport) {
    state.resizeObserver = new ResizeObserver(handleViewportResize);
    state.resizeObserver.observe(dom.rouletteViewport);
  }

  if (dom.exportDataBtn) {
    dom.exportDataBtn.addEventListener('click', () => poolCtrl.exportPoolSave());
  }
  if (dom.importDataBtn && dom.importDataInput) {
    dom.importDataBtn.addEventListener('click', () => dom.importDataInput.click());
    dom.importDataInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) poolCtrl.importPoolSave(file);
      e.target.value = '';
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
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isConfirmModalOpen() || poolModal.isOpen()) return;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') {
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      triggerSpin();
      return;
    }

    if (isObsMode) return;
    const key = e.key.toLowerCase();
    if (key === 't' && dom.remoteSpinBtn && !dom.remoteSpinBtn.classList.contains('hidden')) {
      e.preventDefault();
      dom.remoteSpinBtn.click();
    } else if (
      key === 'h' &&
      dom.obsVisibilityBtn &&
      !dom.obsVisibilityBtn.classList.contains('hidden')
    ) {
      e.preventDefault();
      dom.obsVisibilityBtn.click();
    } else if (
      key === 'r' &&
      dom.obsReshowBtn &&
      !dom.obsReshowBtn.classList.contains('hidden') &&
      !dom.obsReshowBtn.disabled
    ) {
      e.preventDefault();
      dom.obsReshowBtn.click();
    } else if (key === 'u' && dom.undoLastBtn && !dom.undoLastBtn.disabled) {
      e.preventDefault();
      poolCtrl.undoLastRoll();
    }
  });
}

window.addEventListener('beforeunload', () => {
  controls.flushPendingSync();
  stage.stopActiveSpin();
  objectUrlCache.clear();
  if (state.resizeObserver) state.resizeObserver.disconnect();
  if (state.eventSource) state.eventSource.close();
});

// Register lightweight asset cache service worker on hosted HTTPS (e.g. GitHub Pages)
if (
  window.location.protocol === 'https:' &&
  !isLocalHost() &&
  'serviceWorker' in navigator
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Boot
async function bootApp() {
  await detectServerApi();

  if (isDockMode) {
    controls.applySpinDuration(boot.initialDuration, { persistLocal: false, forceInputSync: true });
    controls.applySpriteGen(boot.initialSpriteGen, { persistLocal: false, refresh: false });
    initDockMode({
      dom,
      state,
      applySpinDuration: controls.applySpinDuration,
      applySpriteGen: controls.applySpriteGen
    });
    return;
  }

  if (isObsMode) {
    document.documentElement.classList.add('obs-mode');
    document.body.classList.add('obs-mode');
    if (boot.initialPanel === 'dark') document.body.classList.add('panel-dark');
  }
  controls.applyObsBackground(boot.initialObsBg, { persistLocal: false });
  controls.applyObsLayout(boot.initialLayout, { persistLocal: false });
  controls.applyObsVisibility(DEFAULT_OBS_HIDDEN);
  controls.applyShinySettings(boot.initialShiny, { persistLocal: false, refresh: false });
  controls.applyEnabledGens(boot.initialEnabledGens, { persistLocal: false, refresh: false });
  controls.applyExcludeLegendaries(boot.initialExcludeLegendaries, { persistLocal: false, refresh: false });
  controls.applyExcludeMythicals(boot.initialExcludeMythicals, { persistLocal: false, refresh: false });
  controls.applyRollCount(boot.initialRollCount, { persistLocal: false });
  if (boot.explicitScale && Number.isFinite(boot.explicitScale)) {
    stage.applyScale(boot.explicitScale);
  }
  dom.noRepeatsToggle.checked = boot.initialNoRepeats;
  controls.updateNoRepeatsPill();
  controls.applySpinDuration(boot.initialDuration, { persistLocal: false, forceInputSync: true });
  controls.applySpriteGen(boot.initialSpriteGen, { persistLocal: false, refresh: false });
  if (boot.initialMode === 'spotlight') {
    state.mode = 'roulette';
    switchMode('spotlight', { persistLocal: false });
  }

  bindMainEvents();
  controls.renderHistory({ persistLocal: false });
  connectRemoteEvents({
    dom,
    state,
    isObsMode,
    explicit,
    actions: {
      applyRemovedIds: (ids) => poolCtrl.applyRemovedIds(ids),
      applyRollStackIds: (ids) => poolCtrl.applyRollStackIds(ids),
      savePoolLocal: () => poolCtrl.savePoolLocal(),
      updatePoolBadge: () => poolCtrl.updatePoolBadge(),
      updateNoRepeatsPill: controls.updateNoRepeatsPill,
      applySpinDuration: controls.applySpinDuration,
      applySpriteGen: controls.applySpriteGen,
      applyObsBackground: controls.applyObsBackground,
      applyObsLayout: controls.applyObsLayout,
      applyObsVisibility: controls.applyObsVisibility,
      applyShinySettings: controls.applyShinySettings,
      applyEnabledGens: controls.applyEnabledGens,
      applyExcludeLegendaries: controls.applyExcludeLegendaries,
      applyExcludeMythicals: controls.applyExcludeMythicals,
      reshowWinner,
      refreshPoolModal: () => poolModal.refresh(),
      switchMode: (m) => switchMode(m, { persistLocal: false }),
      triggerSpin,
      resetPool: (opts) => poolCtrl.resetPool(opts),
      renderHistory: controls.renderHistory,
      setStatus
    }
  });
  await loadDefaultManifest();
  if (isObsMode) stage.applyObsLayout();
  if (boot.autoSpin) setTimeout(triggerSpin, 350);
}

bootApp();
