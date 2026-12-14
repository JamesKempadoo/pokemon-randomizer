import {
  DEFAULT_ENABLED_GENS,
  OBS_LAYOUT_FIELDS,
  isItemInEnabledGens,
  normaliseEnabledGens
} from './config.js';
import { copyTextToClipboard, formatDexId } from './format.js';
import {
  getPersistenceId,
  hasServerApi,
  loadLastResultLocal,
  postPoolRemoved,
  postResetPool,
  postUndoLast,
  saveLastResultLocal,
  savePoolStatsLocal,
  saveRemovedIdsLocal,
  saveRollStackLocal
} from './storage.js';
import { postLocalBusMessage } from './local-bus.js';

/**
 * Manages the active/removed Pokémon pool (including Gen 1–9 filtering),
 * local & server persistence, undo stack, manual/type bulk edits, save/load profiles,
 * and pool status badges (including the optional OBS remaining counter).
 */
export function createPoolController({
  dom,
  state,
  stage,
  onPoolChanged,
  onHistoryChanged,
  onApplyGens,
  onApplyExcludeLegendaries,
  onApplyExcludeMythicals,
  onApplyImportedData,
  setStatus
}) {
  function getActiveCatalogueItems() {
    if (state.isCustomSource) return state.allItems;
    const filtered = state.allItems.filter((item) => {
      if (!isItemInEnabledGens(item, state.enabledGens)) return false;
      if (state.excludeLegendaries && item.legendary) return false;
      if (state.excludeMythicals && item.mythical) return false;
      return true;
    });
    return filtered.length > 0 ? filtered : state.allItems;
  }

  function getAvailablePool() {
    const active = getActiveCatalogueItems();
    if (!dom.noRepeatsToggle.checked) return active;
    return active.filter((item) => !state.usedKeys.has(item.key));
  }

  function getRemovedPersistenceIds() {
    const ids = [];
    for (const item of state.allItems) {
      if (state.usedKeys.has(item.key)) {
        ids.push(getPersistenceId(item, state.isCustomSource));
      }
    }
    return ids;
  }

  function getRollStackPersistenceIds() {
    const byKey = new Map(state.allItems.map((item) => [item.key, item]));
    const ids = [];
    for (const key of state.rollStack) {
      const item = byKey.get(key);
      if (item && state.usedKeys.has(item.key)) {
        ids.push(getPersistenceId(item, state.isCustomSource));
      }
    }
    return ids;
  }

  function savePoolLocal() {
    saveRemovedIdsLocal(state.sourceLabel, getRemovedPersistenceIds());
    saveRollStackLocal(state.sourceLabel, getRollStackPersistenceIds());
  }

  function applyRollStackIds(rollIds) {
    state.rollStack = [];
    if (!Array.isArray(rollIds) || rollIds.length === 0) return;
    const byPersist = new Map();
    const byKey = new Map();
    for (const item of state.allItems) {
      byPersist.set(getPersistenceId(item, state.isCustomSource), item.key);
      byKey.set(item.key, item.key);
    }
    for (const rawId of rollIds) {
      const id = String(rawId);
      const key = byPersist.get(id) || byKey.get(id);
      if (key && state.usedKeys.has(key) && !state.rollStack.includes(key)) {
        state.rollStack.push(key);
      }
    }
  }

  function applyRemovedIds(removedIds) {
    state.usedKeys.clear();
    if (!Array.isArray(removedIds) || removedIds.length === 0) return;
    const lookup = new Set(removedIds.map(String));
    for (const item of state.allItems) {
      if (lookup.has(getPersistenceId(item, state.isCustomSource)) || lookup.has(item.key)) {
        state.usedKeys.add(item.key);
      }
    }
  }

  function updatePoolBadge() {
    const active = getActiveCatalogueItems();
    const total = active.length;
    const available = getAvailablePool().length;
    const removedInActive = total - available;
    const badgeText = dom.noRepeatsToggle.checked
      ? `${available} / ${total} left`
      : `${total} total`;

    if (dom.poolBadge) dom.poolBadge.textContent = badgeText;
    if (dom.obsCounterPill) dom.obsCounterPill.textContent = badgeText;
    if (dom.resetPoolBtn) {
      dom.resetPoolBtn.textContent = `Reset to ${total}`;
      dom.resetPoolBtn.disabled = state.usedKeys.size === 0 && removedInActive === 0;
    }
    if (dom.undoLastBtn) {
      dom.undoLastBtn.disabled = state.usedKeys.size === 0;
    }
    if (!state.isCustomSource && total > 0 && !hasServerApi()) {
      const stats = { total, available, removedCount: removedInActive };
      savePoolStatsLocal(stats);
      postLocalBusMessage('pool-stats', stats);
    }
  }

  async function syncManualEdit(statusText) {
    savePoolLocal();
    updatePoolBadge();
    if (onPoolChanged) onPoolChanged();
    if (statusText) setStatus(statusText);
    if (!state.isCustomSource) {
      try {
        await postPoolRemoved(getRemovedPersistenceIds());
      } catch {
        // Local pool update already applied
      }
    }
  }

  function toggleItem(item, shouldRemove) {
    if (shouldRemove) {
      state.usedKeys.add(item.key);
      state.rollStack = state.rollStack.filter((k) => k !== item.key);
      state.rollStack.push(item.key);
    } else {
      state.usedKeys.delete(item.key);
      state.rollStack = state.rollStack.filter((k) => k !== item.key);
    }
    const activeTotal = getActiveCatalogueItems().length;
    syncManualEdit(
      `${shouldRemove ? 'Removed' : 'Restored'} ${formatDexId(item.id)} ${item.name} (${getAvailablePool().length} / ${activeTotal} left).`
    );
  }

  function bulkSetItems(items, shouldRemove, label = 'filtered') {
    if (!Array.isArray(items) || items.length === 0) return;
    for (const item of items) {
      if (shouldRemove) {
        state.usedKeys.add(item.key);
      } else {
        state.usedKeys.delete(item.key);
        state.rollStack = state.rollStack.filter((k) => k !== item.key);
      }
    }
    const activeTotal = getActiveCatalogueItems().length;
    syncManualEdit(
      `${shouldRemove ? 'Excluded' : 'Restored'} ${items.length} ${label} item${items.length === 1 ? '' : 's'} (${getAvailablePool().length} / ${activeTotal} left).`
    );
  }

  function excludeAll() {
    const active = getActiveCatalogueItems();
    for (const item of active) state.usedKeys.add(item.key);
    state.rollStack = [];
    syncManualEdit(`Excluded all ${active.length} active items from the pool.`);
  }

  async function resetPool({ notifyServer = true } = {}) {
    state.usedKeys.clear();
    state.rollStack = [];
    state.history = [];
    savePoolLocal();
    if (!state.isCustomSource && !hasServerApi()) {
      saveLastResultLocal(null);
    }
    if (dom.obsReshowBtn) dom.obsReshowBtn.disabled = true;
    stage.clearWinnerOverlay();
    updatePoolBadge();
    if (onHistoryChanged) onHistoryChanged();
    if (onPoolChanged) onPoolChanged();
    if (!state.isSpinning && state.allItems.length > 0) {
      stage.renderInitialStage();
    }
    const total = getActiveCatalogueItems().length;
    setStatus(`Pool reset to ${total} / ${total}.`);
    if (notifyServer && !state.isCustomSource) {
      try {
        await postResetPool();
      } catch {
        // Local reset already applied
      }
    }
  }

  function popMatchingHistory(restoredItem) {
    if (restoredItem && state.history.length > 0 && state.history[0].item.key === restoredItem.key) {
      state.history.shift();
      if (onHistoryChanged) onHistoryChanged();
    }
  }

  async function undoLastRoll() {
    if (state.usedKeys.size === 0) return;

    if (!state.isCustomSource && hasServerApi()) {
      try {
        const res = await postUndoLast();
        if (res && Array.isArray(res.removed)) {
          applyRemovedIds(res.removed);
          savePoolLocal();
          updatePoolBadge();
          if (onPoolChanged) onPoolChanged();
          if (res.undoneId) {
            const restored = state.allItems.find(
              (item) => getPersistenceId(item, false) === String(res.undoneId)
            );
            if (restored) {
              state.rollStack = state.rollStack.filter((k) => k !== restored.key);
              popMatchingHistory(restored);
              setStatus(
                `Undid last roll — restored ${formatDexId(restored.id)} ${restored.name} to the pool.`
              );
              return;
            }
            setStatus(`Undid last roll — restored #${res.undoneId} to the pool.`);
            return;
          }
        }
      } catch {
        // Fall through to local undo
      }
    }

    let keyToRestore = null;
    while (state.rollStack.length > 0 && !keyToRestore) {
      const candidate = state.rollStack.pop();
      if (state.usedKeys.has(candidate)) keyToRestore = candidate;
    }
    if (!keyToRestore) {
      const keys = Array.from(state.usedKeys);
      keyToRestore = keys[keys.length - 1];
    }
    if (!keyToRestore) return;

    state.usedKeys.delete(keyToRestore);
    savePoolLocal();
    updatePoolBadge();
    if (onPoolChanged) onPoolChanged();
    const restored = state.allItems.find((item) => item.key === keyToRestore);
    popMatchingHistory(restored);
    if (!state.isCustomSource && !hasServerApi()) {
      const currentLast = loadLastResultLocal();
      if (
        restored &&
        currentLast &&
        String(currentLast.id ?? '').padStart(3, '0') === getPersistenceId(restored, false)
      ) {
        const prev = state.history[0];
        const nextLast = prev
          ? {
              id: prev.item.id,
              name: prev.item.name,
              filename: prev.item.filename || '',
              shiny: Boolean(prev.shiny),
              team: null,
              pickedAt: prev.pickedAt || Date.now()
            }
          : null;
        saveLastResultLocal(nextLast);
        if (dom.obsReshowBtn) dom.obsReshowBtn.disabled = !nextLast;
      }
      postPoolRemoved(getRemovedPersistenceIds()).catch(() => {});
    }
    setStatus(
      restored
        ? `Undid last roll — restored ${formatDexId(restored.id)} ${restored.name} to the pool.`
        : 'Undid last roll.'
    );
  }

  function exportPoolSave() {
    const obsLayout = {};
    for (const field of OBS_LAYOUT_FIELDS) {
      obsLayout[field.key] = state[field.key];
    }
    const removed = getRemovedPersistenceIds();
    const rollStack = getRollStackPersistenceIds();
    const enabledGens = [...(state.enabledGens || DEFAULT_ENABLED_GENS)];
    const excludeLegendaries = Boolean(state.excludeLegendaries);
    const excludeMythicals = Boolean(state.excludeMythicals);

    const payload = {
      app: 'pokedex-randomiser',
      version: 2,
      exportedAt: new Date().toISOString(),
      sourceLabel: state.sourceLabel,
      enabledGens,
      excludeLegendaries,
      excludeMythicals,
      removed,
      pool: {
        enabledGens,
        excludeLegendaries,
        excludeMythicals,
        noRepeats: dom.noRepeatsToggle ? Boolean(dom.noRepeatsToggle.checked) : true,
        removed,
        rollStack
      },
      history: state.history.map((e) => ({
        id: e.item.id,
        key: e.item.key,
        name: e.item.name,
        shiny: Boolean(e.shiny),
        pickedAt: e.pickedAt || Date.now()
      })),
      settings: {
        mode: state.mode,
        rollCount: state.rollCount,
        spinDuration: state.spinDuration,
        spriteGen: state.spriteGen,
        shinyMode: state.shinyMode,
        shinyOdds: state.shinyOdds,
        obsBg: state.obsBg,
        obsLayout
      }
    };
    const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `pokedex-randomiser-data-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(
      `Exported data backup (${removed.length} rolled, ${payload.history.length} recent picks, Gens ${enabledGens.join(',')}).`
    );
  }

  async function importPoolSave(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const poolSection = parsed && typeof parsed.pool === 'object' ? parsed.pool : null;
      const removedList =
        poolSection && Array.isArray(poolSection.removed)
          ? poolSection.removed
          : parsed && Array.isArray(parsed.removed)
            ? parsed.removed
            : null;
      if (!parsed || typeof parsed !== 'object' || !removedList) {
        setStatus('Invalid data backup file (expected a Pokédex Randomiser JSON export).');
        return;
      }

      const rawGens = poolSection && poolSection.enabledGens ? poolSection.enabledGens : parsed.enabledGens;
      if (!state.isCustomSource && rawGens && onApplyGens) {
        const nextGens = normaliseEnabledGens(rawGens, DEFAULT_ENABLED_GENS);
        onApplyGens(nextGens, { notifyServer: false, refresh: false });
      }
      const rawLeg =
        poolSection && typeof poolSection.excludeLegendaries === 'boolean'
          ? poolSection.excludeLegendaries
          : typeof parsed.excludeLegendaries === 'boolean'
            ? parsed.excludeLegendaries
            : null;
      if (!state.isCustomSource && rawLeg !== null && onApplyExcludeLegendaries) {
        onApplyExcludeLegendaries(rawLeg, { notifyServer: false, refresh: false });
      }
      const rawMyth =
        poolSection && typeof poolSection.excludeMythicals === 'boolean'
          ? poolSection.excludeMythicals
          : typeof parsed.excludeMythicals === 'boolean'
            ? parsed.excludeMythicals
            : null;
      if (!state.isCustomSource && rawMyth !== null && onApplyExcludeMythicals) {
        onApplyExcludeMythicals(rawMyth, { notifyServer: false, refresh: false });
      }

      if (onApplyImportedData) {
        onApplyImportedData({
          enabledGens: !state.isCustomSource && rawGens ? state.enabledGens : undefined,
          excludeLegendaries: !state.isCustomSource && rawLeg !== null ? state.excludeLegendaries : undefined,
          excludeMythicals: !state.isCustomSource && rawMyth !== null ? state.excludeMythicals : undefined,
          noRepeats: poolSection && typeof poolSection.noRepeats === 'boolean' ? poolSection.noRepeats : undefined,
          history: Array.isArray(parsed.history) ? parsed.history : undefined,
          settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : undefined
        });
      }

      applyRemovedIds(removedList);
      applyRollStackIds(poolSection && Array.isArray(poolSection.rollStack) ? poolSection.rollStack : []);
      await syncManualEdit(
        `Imported data from "${file.name}" (${getAvailablePool().length} / ${getActiveCatalogueItems().length} left).`
      );
      if (!state.isSpinning && state.allItems.length > 0) {
        stage.renderInitialStage();
      }
    } catch {
      setStatus('Could not read data backup file — invalid JSON.');
    }
  }

  async function copyPoolList(which = 'rolled') {
    const active = getActiveCatalogueItems();
    const list =
      which === 'remaining'
        ? active.filter((item) => !state.usedKeys.has(item.key))
        : active.filter((item) => state.usedKeys.has(item.key));

    if (list.length === 0) {
      setStatus(`No ${which} Pokémon to copy.`);
      return;
    }
    const text = list.map((item) => `${formatDexId(item.id)} ${item.name}`).join('\n');
    const copied = await copyTextToClipboard(text);
    setStatus(
      copied
        ? `Copied ${list.length} ${which} Pokémon to clipboard.`
        : `Could not access clipboard (${list.length} ${which} items).`
    );
  }

  return {
    getActiveCatalogueItems,
    getAvailablePool,
    savePoolLocal,
    applyRemovedIds,
    applyRollStackIds,
    updatePoolBadge,
    toggleItem,
    bulkSetItems,
    excludeAll,
    resetPool,
    undoLastRoll,
    exportPoolSave,
    importPoolSave,
    copyPoolList
  };
}
