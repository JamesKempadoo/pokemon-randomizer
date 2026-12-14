import { TYPE_COLOURS } from '../core/config.js';
import { formatDexId } from '../core/format.js';

/**
 * Interactive searchable checklist modal for inspecting and manually editing
 * which Pokémon are still in the remaining pool, with type filters, JSON save/load,
 * event delegation, and in-place row updates so toggling scales smoothly to 1,025+ items.
 */
export function createPoolModalController({
  state,
  getActiveItems,
  onToggleItem,
  onBulkSetItems,
  onRestoreAll,
  onExcludeAll,
  onExportSave,
  onImportSave,
  onCopyList
}) {
  const modal = document.getElementById('poolModal');
  const countEl = document.getElementById('poolModalCount');
  const closeBtn = document.getElementById('poolModalCloseBtn');
  const copyRolledBtn = document.getElementById('poolCopyRolledBtn');
  const copyRemainingBtn = document.getElementById('poolCopyRemainingBtn');
  const exportBtn = document.getElementById('poolExportBtn');
  const importBtn = document.getElementById('poolImportBtn');
  const importInput = document.getElementById('poolImportInput');
  const searchInput = document.getElementById('poolSearchInput');
  const filterTabs = Array.from(document.querySelectorAll('.pool-filter-tab'));
  const typeFiltersEl = document.getElementById('poolTypeFilters');
  const restoreShownBtn = document.getElementById('poolRestoreShownBtn');
  const excludeShownBtn = document.getElementById('poolExcludeShownBtn');
  const selectAllBtn = document.getElementById('poolSelectAllBtn');
  const unselectAllBtn = document.getElementById('poolUnselectAllBtn');
  const checklistEl = document.getElementById('poolChecklist');

  let activeFilter = 'all';
  let activeType = 'all';
  let lastFilteredItems = [];
  let itemByKey = new Map();
  let lastTypesSignature = '';
  let previousFocus = null;
  let searchTimer = null;
  let isLocalToggle = false;

  function isOpen() {
    return Boolean(modal && !modal.classList.contains('hidden'));
  }

  function updateHeaderCount(activeItems) {
    if (!countEl) return;
    const total = activeItems.length;
    let removedInActive = 0;
    for (const item of activeItems) {
      if (state.usedKeys.has(item.key)) removedInActive++;
    }
    const remaining = Math.max(0, total - removedInActive);
    countEl.textContent = `${remaining} / ${total} remaining (${removedInActive} removed)`;
  }

  function syncTypeChipHighlight() {
    if (!typeFiltersEl) return;
    for (const btn of typeFiltersEl.children) {
      btn.classList.toggle('active', btn.dataset.typeKey === activeType);
    }
  }

  function renderTypeChips(activeItems) {
    if (!typeFiltersEl) return;
    const presentTypes = new Set();
    for (const item of activeItems) {
      if (item.type) presentTypes.add(item.type);
    }

    if (presentTypes.size <= 1) {
      if (lastTypesSignature !== '') {
        typeFiltersEl.innerHTML = '';
        lastTypesSignature = '';
      }
      activeType = 'all';
      return;
    }

    if (activeType !== 'all' && !presentTypes.has(activeType)) {
      activeType = 'all';
    }

    const sortedTypes = Array.from(presentTypes).sort((a, b) => a.localeCompare(b));
    const sig = sortedTypes.join('|');
    if (sig === lastTypesSignature) {
      syncTypeChipHighlight();
      return;
    }
    lastTypesSignature = sig;

    const frag = document.createDocumentFragment();
    const makeChip = (typeKey, label) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pool-type-chip${activeType === typeKey ? ' active' : ''}`;
      btn.dataset.typeKey = typeKey;
      btn.textContent = label;
      if (typeKey !== 'all' && TYPE_COLOURS[typeKey]) {
        btn.style.setProperty('--type-chip-colour', TYPE_COLOURS[typeKey]);
      }
      return btn;
    };

    frag.appendChild(makeChip('all', 'All Types'));
    for (const t of sortedTypes) {
      frag.appendChild(makeChip(t, t));
    }
    typeFiltersEl.innerHTML = '';
    typeFiltersEl.appendChild(frag);
  }

  function render() {
    if (!modal || !checklistEl) return;
    const activeItems = getActiveItems ? getActiveItems() : state.allItems;
    updateHeaderCount(activeItems);
    renderTypeChips(activeItems);

    const query = (searchInput ? searchInput.value : '').trim().toLowerCase().replace(/^#/, '');
    const frag = document.createDocumentFragment();
    const filtered = [];
    const lookup = new Map();

    for (const item of activeItems) {
      const isRemoved = state.usedKeys.has(item.key);
      if (activeFilter === 'remaining' && isRemoved) continue;
      if (activeFilter === 'removed' && !isRemoved) continue;
      if (activeFilter === 'legendary' && !item.legendary) continue;
      if (activeFilter === 'mythical' && !item.mythical) continue;
      if (activeType !== 'all' && item.type !== activeType) continue;

      const paddedId = String(item.id).padStart(3, '0');
      if (query) {
        const hay = `${paddedId} ${item.id} ${item.name.toLowerCase()} ${(item.type || '').toLowerCase()}`;
        if (!hay.includes(query)) continue;
      }

      filtered.push(item);
      lookup.set(item.key, item);

      const row = document.createElement('label');
      row.className = `pool-item-row${isRemoved ? ' is-removed' : ''}`;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !isRemoved;
      checkbox.dataset.itemKey = item.key;

      const idSpan = document.createElement('span');
      idSpan.className = 'pool-item-id';
      idSpan.textContent = formatDexId(item.id);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'pool-item-name';
      nameSpan.textContent = item.name;

      row.append(checkbox, idSpan, nameSpan);
      if (item.legendary || item.mythical) {
        const badge = document.createElement('span');
        badge.className = `pool-item-badge${item.mythical ? ' is-mythical' : ''}`;
        badge.textContent = item.mythical ? 'MYTH' : 'LEG';
        row.appendChild(badge);
      }
      frag.appendChild(row);
    }

    lastFilteredItems = filtered;
    itemByKey = lookup;

    const hasSubset = filtered.length > 0 && filtered.length < activeItems.length;
    if (restoreShownBtn) {
      restoreShownBtn.classList.toggle('hidden', !hasSubset);
      restoreShownBtn.textContent = `Restore Shown (${filtered.length})`;
    }
    if (excludeShownBtn) {
      excludeShownBtn.classList.toggle('hidden', !hasSubset);
      excludeShownBtn.textContent = `Exclude Shown (${filtered.length})`;
    }

    checklistEl.innerHTML = '';
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pool-empty';
      if (activeFilter === 'mythical' && state.excludeMythicals) {
        empty.textContent = 'All Mythical Pokémon are excluded by the "No Mythicals" toggle.';
      } else if (activeFilter === 'legendary' && state.excludeLegendaries) {
        empty.textContent = 'All Legendary Pokémon are excluded by the "No Legendaries" toggle.';
      } else {
        empty.textContent = 'No Pokémon match that filter.';
      }
      checklistEl.appendChild(empty);
    } else {
      checklistEl.appendChild(frag);
    }
  }

  function open() {
    if (!modal) return;
    previousFocus = document.activeElement;
    modal.classList.remove('hidden');
    render();
    if (searchInput) {
      searchInput.focus();
      searchInput.select();
    }
  }

  function close() {
    if (!modal) return;
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    modal.classList.add('hidden');
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
    previousFocus = null;
  }

  // Event delegation: single listener handles all 1,025+ checkboxes with zero DOM rebuilds on toggle
  if (checklistEl) {
    checklistEl.addEventListener('change', (e) => {
      const input = e.target;
      if (!(input instanceof HTMLInputElement) || !input.dataset.itemKey) return;
      const item = itemByKey.get(input.dataset.itemKey);
      if (!item) return;

      const shouldRemove = !input.checked;
      const row = input.closest('.pool-item-row');
      if (row) row.classList.toggle('is-removed', shouldRemove);

      isLocalToggle = true;
      try {
        onToggleItem(item, shouldRemove);
      } finally {
        isLocalToggle = false;
      }

      if (activeFilter === 'all' || activeFilter === 'legendary' || activeFilter === 'mythical') {
        updateHeaderCount(getActiveItems ? getActiveItems() : state.allItems);
      } else {
        render();
      }
    });
  }

  if (typeFiltersEl) {
    typeFiltersEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.pool-type-chip');
      if (!btn || !btn.dataset.typeKey) return;
      activeType = btn.dataset.typeKey;
      render();
    });
  }

  if (closeBtn) closeBtn.addEventListener('click', close);
  if (copyRolledBtn && onCopyList) copyRolledBtn.addEventListener('click', () => onCopyList('rolled'));
  if (copyRemainingBtn && onCopyList) {
    copyRemainingBtn.addEventListener('click', () => onCopyList('remaining'));
  }
  if (exportBtn && onExportSave) exportBtn.addEventListener('click', () => onExportSave());
  if (importBtn && importInput && onImportSave) {
    importBtn.addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) onImportSave(file);
      e.target.value = '';
    });
  }
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });
  }
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        searchTimer = null;
        render();
      }, 60);
    });
  }
  filterTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      activeFilter = tab.dataset.filter || 'all';
      filterTabs.forEach((btn) => {
        const isActive = btn === tab;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      });
      render();
    });
  });
  if (restoreShownBtn && onBulkSetItems) {
    restoreShownBtn.addEventListener('click', () => {
      onBulkSetItems(lastFilteredItems, false, activeType !== 'all' ? activeType : 'shown');
      render();
    });
  }
  if (excludeShownBtn && onBulkSetItems) {
    excludeShownBtn.addEventListener('click', () => {
      onBulkSetItems(lastFilteredItems, true, activeType !== 'all' ? activeType : 'shown');
      render();
    });
  }
  if (selectAllBtn) {
    selectAllBtn.addEventListener('click', () => {
      onRestoreAll();
      render();
    });
  }
  if (unselectAllBtn) {
    unselectAllBtn.addEventListener('click', () => {
      onExcludeAll();
      render();
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) {
      e.preventDefault();
      close();
    }
  });

  return {
    open,
    close,
    isOpen,
    refresh: () => {
      if (isOpen() && !isLocalToggle) render();
    }
  };
}
