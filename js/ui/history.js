import { MAX_HISTORY } from '../core/config.js';
import { copyTextToClipboard, formatPokemonLabel } from '../core/format.js';
import { postClearHistory, saveHistoryLocal } from '../core/storage.js';
import { bindImageWithFallback } from '../media/sprites.js';

/**
 * Owns the Recent Picks tray: resolving persisted entries against the active catalogue,
 * rendering chips, copying to clipboard, and clearing history.
 */
export function createHistoryController({ dom, state, isObsMode, stage, objectUrlCache, setStatus }) {
  function resolveEntries(rawList) {
    if (!Array.isArray(rawList) || rawList.length === 0) return [];
    const byKey = new Map();
    const byId = new Map();
    const byName = new Map();
    for (const item of state.allItems) {
      byKey.set(item.key, item);
      if (item.id != null) byId.set(Number(item.id), item);
      if (item.name) byName.set(item.name, item);
    }

    const resolved = [];
    for (const entry of rawList) {
      if (!entry) continue;
      const matched =
        (entry.key && byKey.get(entry.key)) ||
        (entry.id != null && byId.get(Number(entry.id))) ||
        (entry.name && byName.get(entry.name));
      if (matched) {
        const parsedTime =
          typeof entry.pickedAt === 'number'
            ? entry.pickedAt
            : typeof entry.pickedAt === 'string' && !Number.isNaN(Date.parse(entry.pickedAt))
              ? Date.parse(entry.pickedAt)
              : Date.now();
        resolved.push({
          item: matched,
          shiny: Boolean(entry.shiny),
          pickedAt: parsedTime
        });
      }
      if (resolved.length >= MAX_HISTORY) break;
    }
    return resolved;
  }

  function render({ persistLocal = true } = {}) {
    if (isObsMode) return;
    dom.historyCount.textContent = `(${state.history.length})`;
    dom.clearHistoryBtn.classList.toggle('hidden', state.history.length === 0);
    if (dom.copyHistoryBtn) {
      dom.copyHistoryBtn.classList.toggle('hidden', state.history.length === 0);
    }
    dom.historyStrip.innerHTML = '';

    if (persistLocal) {
      saveHistoryLocal(state.sourceLabel, state.history);
    }

    if (state.history.length === 0) {
      const p = document.createElement('p');
      p.className = 'history-placeholder';
      p.textContent = 'Rolled Pokémon will appear here.';
      dom.historyStrip.appendChild(p);
      return;
    }

    const frag = document.createDocumentFragment();
    state.history.forEach((entry) => {
      const isEntryShiny = Boolean(entry.shiny);
      const label = formatPokemonLabel(entry.item, isEntryShiny);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `history-chip${isEntryShiny ? ' is-shiny' : ''}`;
      btn.title = label;

      const img = document.createElement('img');
      img.alt = entry.item.name;
      bindImageWithFallback(img, entry.item, state, objectUrlCache, { shiny: isEntryShiny });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'history-chip-name';
      nameSpan.textContent = label;

      btn.append(img, nameSpan);
      btn.addEventListener('click', () => {
        if (!state.isSpinning) stage.presentWinner(entry.item, { shiny: isEntryShiny });
      });
      frag.appendChild(btn);
    });
    dom.historyStrip.appendChild(frag);
  }

  function bindEvents() {
    if (dom.clearHistoryBtn) {
      dom.clearHistoryBtn.addEventListener('click', () => {
        state.history = [];
        render();
        if (!state.isCustomSource) postClearHistory();
      });
    }

    if (dom.copyHistoryBtn) {
      dom.copyHistoryBtn.addEventListener('click', async () => {
        if (state.history.length === 0) return;
        const text = state.history
          .map((e) => formatPokemonLabel(e.item, Boolean(e.shiny)))
          .join('\n');
        const copied = await copyTextToClipboard(text);
        setStatus(
          copied
            ? `Copied ${state.history.length} recent pick${state.history.length === 1 ? '' : 's'} to clipboard.`
            : 'Could not access clipboard.'
        );
      });
    }
  }

  return {
    resolveEntries,
    render,
    bindEvents
  };
}
