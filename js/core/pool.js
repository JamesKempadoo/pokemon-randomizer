import {
  buildBackupPayload,
  buildOrderedRemovalEntries,
  parseBackupPayload,
  triggerJsonDownload
} from './backup.js';
import { isItemInEnabledGens } from './config.js';
import { copyTextToClipboard, formatDexId } from './format.js';
import { postLocalBusMessage } from './local-bus.js';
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

/**
 * Manages the active/removed Pokémon pool (including Gen 1–9, Legendary, and Mythical
 * filtering), local & server persistence, undo stack, manual/bulk edits, clipboard lists,
 * backup import/export coordination, and pool status badges.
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
    const seen = new Set();
    for (const rawId of rollIds) {
      const id = String(rawId);
      const key = byPersist.get(id) || byKey.get(id);
      if (key && state.usedKeys.has(key) && !seen.has(key)) {
        seen.add(key);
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

  function markItemsRemoved(items) {
    const newlyAdded = [];
    for (const item of items) {
      if (!state.usedKeys.has(item.key)) {
        state.usedKeys.add(item.key);
        newlyAdded.push(item.key);
      }
    }
    if (newlyAdded.length > 0) {
      const addedSet = new Set(newlyAdded);
      state.rollStack = state.rollStack.filter((k) => !addedSet.has(k));
      state.rollStack.push(...newlyAdded);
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
        await postPoolRemoved(getRemovedPersistenceIds(), getRollStackPersistenceIds());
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
    if (shouldRemove) {
      markItemsRemoved(items);
    } else {
      const restoreSet = new Set();
      for (const item of items) {
        state.usedKeys.delete(item.key);
        restoreSet.add(item.key);
      }
      state.rollStack = state.rollStack.filter((k) => !restoreSet.has(k));
    }
    const activeTotal = getActiveCatalogueItems().length;
    syncManualEdit(
      `${shouldRemove ? 'Excluded' : 'Restored'} ${items.length} ${label} item${items.length === 1 ? '' : 's'} (${getAvailablePool().length} / ${activeTotal} left).`
    );
  }

  function excludeAll() {
    const active = getActiveCatalogueItems();
    markItemsRemoved(active);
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
          const restored = res.undoneId
            ? state.allItems.find((item) => getPersistenceId(item, false) === String(res.undoneId))
            : null;
          if (Array.isArray(res.rollOrder)) {
            applyRollStackIds(res.rollOrder);
          } else if (restored) {
            state.rollStack = state.rollStack.filter((k) => k !== restored.key);
          }
          savePoolLocal();
          updatePoolBadge();
          if (onPoolChanged) onPoolChanged();
          if (res.undoneId) {
            if (restored) {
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
      postPoolRemoved(getRemovedPersistenceIds(), getRollStackPersistenceIds()).catch(() => {});
    }
    setStatus(
      restored
        ? `Undid last roll — restored ${formatDexId(restored.id)} ${restored.name} to the pool.`
        : 'Undid last roll.'
    );
  }

  function exportPoolSave() {
    const removed = getRemovedPersistenceIds();
    const payload = buildBackupPayload({
      state,
      noRepeats: dom.noRepeatsToggle ? Boolean(dom.noRepeatsToggle.checked) : true,
      removed
    });
    const dateStamp = payload.exportedAt.slice(0, 10);
    triggerJsonDownload(payload, `pokedex-randomiser-data-${dateStamp}.json`);
    setStatus(
      `Exported data backup (${removed.length} rolled, ${payload.history.length} recent picks, Gens ${payload.enabledGens.join(',')}).`
    );
  }

  async function importPoolSave(file) {
    if (!file) return;
    try {
      const backup = parseBackupPayload(JSON.parse(await file.text()));
      if (!backup) {
        setStatus('Invalid data backup file (expected a Pokédex Randomiser JSON export).');
        return;
      }

      if (!state.isCustomSource && backup.enabledGens && onApplyGens) {
        onApplyGens(backup.enabledGens, { notifyServer: false, refresh: false });
      }
      if (!state.isCustomSource && backup.excludeLegendaries !== null && onApplyExcludeLegendaries) {
        onApplyExcludeLegendaries(backup.excludeLegendaries, { notifyServer: false, refresh: false });
      }
      if (!state.isCustomSource && backup.excludeMythicals !== null && onApplyExcludeMythicals) {
        onApplyExcludeMythicals(backup.excludeMythicals, { notifyServer: false, refresh: false });
      }

      applyRemovedIds(backup.removed);
      applyRollStackIds(backup.rollOrder);

      if (onApplyImportedData) {
        onApplyImportedData({
          enabledGens: !state.isCustomSource && backup.enabledGens ? state.enabledGens : undefined,
          excludeLegendaries:
            !state.isCustomSource && backup.excludeLegendaries !== null ? state.excludeLegendaries : undefined,
          excludeMythicals:
            !state.isCustomSource && backup.excludeMythicals !== null ? state.excludeMythicals : undefined,
          noRepeats: backup.noRepeats,
          history:
            backup.history !== undefined
              ? backup.history
              : backup.removed.length === 0
                ? []
                : undefined,
          settings: backup.settings
        });
      }

      if (!state.isCustomSource && !hasServerApi()) {
        const latest = state.history[0];
        const nextLast = latest
          ? {
              id: latest.item.id,
              name: latest.item.name,
              filename: latest.item.filename || '',
              shiny: Boolean(latest.shiny),
              team: null,
              pickedAt: latest.pickedAt || Date.now()
            }
          : null;
        saveLastResultLocal(nextLast);
        if (dom.obsReshowBtn) dom.obsReshowBtn.disabled = !nextLast;
      }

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
    let lines;
    if (which === 'remaining') {
      lines = active
        .filter((item) => !state.usedKeys.has(item.key))
        .map((item) => `${formatDexId(item.id)} ${item.name}`);
    } else {
      const activePersistIds = new Set(active.map((item) => getPersistenceId(item, state.isCustomSource)));
      const orderedRolled = buildOrderedRemovalEntries(state).filter((entry) =>
        activePersistIds.has(entry.persistId)
      );
      lines = orderedRolled.map(
        (entry, idx) => `${idx + 1}. ${formatDexId(entry.id)} ${entry.shiny ? '★ ' : ''}${entry.name}`
      );
    }

    if (lines.length === 0) {
      setStatus(`No ${which} Pokémon to copy.`);
      return;
    }
    const copied = await copyTextToClipboard(lines.join('\n'));
    setStatus(
      copied
        ? `Copied ${lines.length} ${which} Pokémon to clipboard.`
        : `Could not access clipboard (${lines.length} ${which} items).`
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
