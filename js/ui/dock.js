import { DEFAULT_TOTAL, normaliseSpriteGen, parseSecondsInputToMs } from '../core/config.js';
import { formatDexId, renderOverlayStatusBadge } from '../core/format.js';
import { connectLocalBus } from '../core/local-bus.js';
import {
  hasServerApi,
  loadDurationLocal,
  loadLastResultLocal,
  loadNoRepeatsLocal,
  loadObsHiddenLocal,
  loadPoolStatsLocal,
  loadRemovedIdsLocal,
  loadSpriteGenLocal,
  postResetPool,
  postReshowLast,
  postSettings,
  postTriggerSpin,
  postUndoLast
} from '../core/storage.js';
import { confirmMultiObsSpin, isConfirmModalOpen } from './confirm.js';

export function initDockMode({ dom, state, applySpinDuration, applySpriteGen }) {
  let catalogueTotal = DEFAULT_TOTAL;
  let connectedOverlays = 0;
  let obsHidden = false;

  document.body.classList.add('dock-mode');
  dom.dockPanel.classList.remove('hidden');

  function renderDockVisibility() {
    if (!dom.dockVisibilityBtn) return;
    dom.dockVisibilityBtn.textContent = obsHidden ? 'Show OBS' : 'Hide OBS';
    dom.dockVisibilityBtn.classList.toggle('btn-obs-hidden', obsHidden);
  }

  function renderDockResult(r, removedCount) {
    if (dom.dockReshowBtn) {
      dom.dockReshowBtn.disabled = !(r && r.name);
    }
    if (dom.dockUndoBtn && typeof removedCount === 'number') {
      dom.dockUndoBtn.disabled = removedCount === 0;
    }
    if (dom.dockPoolBadge && typeof removedCount === 'number') {
      const left = Math.max(0, catalogueTotal - removedCount);
      dom.dockPoolBadge.textContent = `${left} / ${catalogueTotal}`;
    }
    if (r && r.name) {
      const dex = r.id != null ? `${formatDexId(r.id)} ` : '';
      const star = r.shiny ? '★ ' : '';
      const poolInfo = r.remaining != null && r.total != null ? ` (${r.remaining}/${r.total})` : '';
      dom.dockLastResult.textContent = `Last: ${dex}${star}${r.name}${poolInfo}`;
    } else if (typeof removedCount === 'number') {
      const left = Math.max(0, catalogueTotal - removedCount);
      dom.dockLastResult.textContent = `Pool: ${left} / ${catalogueTotal} left`;
    }
  }

  async function triggerRemoteSpin() {
    const mode = dom.dockModeSelect.value;
    const noRepeats = dom.dockNoRepeatsToggle ? dom.dockNoRepeatsToggle.checked : true;
    const duration = dom.dockDurationInput
      ? parseSecondsInputToMs(dom.dockDurationInput.value, state.spinDuration)
      : state.spinDuration;
    const gen = dom.dockGenSelect ? dom.dockGenSelect.value : state.spriteGen;

    if (connectedOverlays > 1) {
      const confirmed = await confirmMultiObsSpin(connectedOverlays, { noRepeats });
      if (!confirmed) {
        dom.dockLastResult.textContent = `Cancelled (${connectedOverlays} OBS open)`;
        return;
      }
    }

    try {
      const data = await postTriggerSpin(
        { mode, noRepeats, duration, gen },
        connectedOverlays
      );
      if (data.overlays === 0) {
        dom.dockLastResult.textContent = 'No OBS overlay open (?obs=1)';
      }
    } catch {
      dom.dockLastResult.textContent = 'Could not trigger OBS overlay';
    }
  }

  dom.dockSpinBtn.addEventListener('click', triggerRemoteSpin);

  if (dom.dockVisibilityBtn) {
    dom.dockVisibilityBtn.addEventListener('click', () => {
      obsHidden = !obsHidden;
      renderDockVisibility();
      postSettings({ obsHidden });
    });
  }

  if (dom.dockReshowBtn) {
    dom.dockReshowBtn.addEventListener('click', async () => {
      try {
        const res = await postReshowLast(connectedOverlays);
        if (res && res.shown && res.lastResult) {
          dom.dockLastResult.textContent = `Re-showed ${res.lastResult.name}`;
        } else {
          dom.dockLastResult.textContent = 'No last roll to re-show';
        }
      } catch {
        dom.dockLastResult.textContent = 'Server unavailable';
      }
    });
  }

  if (dom.dockUndoBtn) {
    dom.dockUndoBtn.addEventListener('click', async () => {
      try {
        const res = await postUndoLast();
        if (res && res.undoneId) {
          dom.dockLastResult.textContent = `Restored #${res.undoneId} to pool`;
          if (!hasServerApi()) {
            renderDockResult(loadLastResultLocal(), (res.removed || []).length);
          }
        } else {
          dom.dockLastResult.textContent = 'Nothing to undo';
        }
      } catch {
        dom.dockLastResult.textContent = 'Server unavailable';
      }
    });
  }

  dom.dockResetPoolBtn.addEventListener('click', async () => {
    try {
      await postResetPool();
      dom.dockLastResult.textContent = `Pool reset to ${catalogueTotal} / ${catalogueTotal}`;
      if (dom.dockPoolBadge) dom.dockPoolBadge.textContent = `${catalogueTotal} / ${catalogueTotal}`;
      if (dom.dockUndoBtn) dom.dockUndoBtn.disabled = true;
      if (dom.dockReshowBtn) dom.dockReshowBtn.disabled = true;
    } catch {
      dom.dockLastResult.textContent = 'Server unavailable';
    }
  });

  if (dom.dockNoRepeatsToggle) {
    dom.dockNoRepeatsToggle.addEventListener('change', () => {
      postSettings({ noRepeats: dom.dockNoRepeatsToggle.checked });
    });
  }

  if (dom.dockDurationInput) {
    dom.dockDurationInput.addEventListener('input', () => {
      const raw = dom.dockDurationInput.value.trim();
      if (raw === '') return;
      state.spinDuration = parseSecondsInputToMs(raw, state.spinDuration);
    });
    dom.dockDurationInput.addEventListener('change', () => {
      const ms = parseSecondsInputToMs(dom.dockDurationInput.value, state.spinDuration);
      applySpinDuration(ms, { forceInputSync: true });
      postSettings({ spinDuration: ms });
    });
  }

  if (dom.dockGenSelect) {
    dom.dockGenSelect.addEventListener('change', () => {
      const gen = normaliseSpriteGen(dom.dockGenSelect.value, 'default');
      applySpriteGen(gen, { refresh: false });
      postSettings({ spriteGen: gen });
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat) {
      if (isConfirmModalOpen()) return;
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'SELECT' || tag === 'BUTTON' || tag === 'INPUT' || tag === 'A') return;
      e.preventDefault();
      triggerRemoteSpin();
    }
  });

  if (hasServerApi() && typeof EventSource !== 'undefined') {
    const es = new EventSource('/api/events?role=dock');
    es.addEventListener('status', (e) => {
      try {
        const info = JSON.parse(e.data || '{}');
        const count = Number(info.overlays) || 0;
        connectedOverlays = count;
        if (Number.isFinite(Number(info.total)) && Number(info.total) > 0) {
          catalogueTotal = Number(info.total);
          dom.dockResetPoolBtn.textContent = `Reset ${catalogueTotal}`;
        }
        renderOverlayStatusBadge(dom.dockOverlayStatus, count);
        if (dom.dockNoRepeatsToggle && typeof info.noRepeats === 'boolean') {
          dom.dockNoRepeatsToggle.checked = info.noRepeats;
        }
        if (info.spinDuration != null) {
          applySpinDuration(info.spinDuration);
        }
        if (typeof info.spriteGen === 'string') {
          applySpriteGen(info.spriteGen, { refresh: false });
        }
        if (typeof info.obsHidden === 'boolean') {
          obsHidden = info.obsHidden;
          renderDockVisibility();
        }
        renderDockResult(info.lastResult, info.removedCount);
      } catch {
        // ignore malformed SSE payloads
      }
    });
    state.eventSource = es;
    return;
  }

  // Static / GitHub Pages mode: hydrate dock from per-user localStorage & connect BroadcastChannel
  const savedNr = loadNoRepeatsLocal();
  if (dom.dockNoRepeatsToggle && savedNr != null) dom.dockNoRepeatsToggle.checked = savedNr;
  const savedDur = loadDurationLocal();
  if (savedDur != null) applySpinDuration(savedDur, { persistLocal: false });
  const savedGen = loadSpriteGenLocal();
  if (savedGen) applySpriteGen(savedGen, { persistLocal: false, refresh: false });
  const savedHidden = loadObsHiddenLocal();
  if (savedHidden != null) {
    obsHidden = savedHidden;
    renderDockVisibility();
  }
  const savedStats = loadPoolStatsLocal();
  if (savedStats && savedStats.total > 0) {
    catalogueTotal = savedStats.total;
    dom.dockResetPoolBtn.textContent = `Reset ${catalogueTotal}`;
  }
  const initialRemovedCount = savedStats
    ? savedStats.removedCount
    : loadRemovedIdsLocal('data/pokemon.json').length;
  renderDockResult(loadLastResultLocal(), initialRemovedCount);

  const bus = connectLocalBus({
    role: 'dock',
    onOverlayCountChange: (count) => {
      connectedOverlays = count;
      renderOverlayStatusBadge(dom.dockOverlayStatus, count);
    },
    onMessage: (type, payload) => {
      if (type === 'settings') {
        if (dom.dockNoRepeatsToggle && typeof payload.noRepeats === 'boolean') {
          dom.dockNoRepeatsToggle.checked = payload.noRepeats;
        }
        if (payload.spinDuration != null) applySpinDuration(payload.spinDuration, { persistLocal: false });
        if (typeof payload.spriteGen === 'string') {
          applySpriteGen(payload.spriteGen, { persistLocal: false, refresh: false });
        }
        if (typeof payload.obsHidden === 'boolean') {
          obsHidden = payload.obsHidden;
          renderDockVisibility();
        }
      } else if (type === 'pool-stats') {
        if (Number.isFinite(Number(payload.total)) && Number(payload.total) > 0) {
          catalogueTotal = Number(payload.total);
          dom.dockResetPoolBtn.textContent = `Reset ${catalogueTotal}`;
        }
        renderDockResult(loadLastResultLocal(), Number(payload.removedCount) || 0);
      } else if (type === 'result') {
        if (payload.lastResult && Number.isFinite(Number(payload.lastResult.total))) {
          catalogueTotal = Number(payload.lastResult.total);
          dom.dockResetPoolBtn.textContent = `Reset ${catalogueTotal}`;
        }
        const remCount =
          payload.lastResult && payload.lastResult.remaining != null && payload.lastResult.total != null
            ? Math.max(0, Number(payload.lastResult.total) - Number(payload.lastResult.remaining))
            : Array.isArray(payload.removed)
              ? payload.removed.length
              : undefined;
        renderDockResult(payload.lastResult, remCount);
      } else if (type === 'pool-update') {
        const stats = loadPoolStatsLocal();
        const remCount = stats
          ? stats.removedCount
          : Array.isArray(payload.removed)
            ? payload.removed.length
            : 0;
        renderDockResult(loadLastResultLocal(), remCount);
      } else if (type === 'reset-pool') {
        renderDockResult(null, 0);
      }
    }
  });
  state.eventSource = bus;
}
