import { MAX_HISTORY, formatSecondsValue, normaliseShinyOdds } from '../core/config.js';
import { formatDexId, renderOverlayStatusBadge } from '../core/format.js';
import { connectLocalBus } from '../core/local-bus.js';
import { extractGensPatch, extractLayoutPatch, extractShinyPatch } from '../core/settings.js';
import {
  hasServerApi,
  loadLastResultLocal,
  postReshowLast,
  postSettings,
  postTriggerSpin
} from '../core/storage.js';
import { confirmMultiObsSpin } from './confirm.js';

/**
 * Connects live synchronisation between the main control panel, OBS overlay (?obs=1),
 * and OBS dock (?dock=1):
 * - Local server mode (localhost / Start Randomiser.bat): uses Server-Sent Events (/api/events).
 * - Static / GitHub Pages mode: uses per-user BroadcastChannel + localStorage with zero API calls.
 */
export function connectRemoteEvents({ dom, state, isObsMode, explicit, actions }) {
  function applyPoolRemoved(payload) {
    const removed = payload && Array.isArray(payload.removed) ? payload.removed : null;
    if (state.isCustomSource || !removed) return;
    actions.applyRemovedIds(removed);
    if (Array.isArray(payload.rollOrder) && actions.applyRollStackIds) {
      actions.applyRollStackIds(payload.rollOrder);
    }
    actions.savePoolLocal();
    if (
      payload.undoneId &&
      state.history.length > 0 &&
      String(state.history[0].item.id).padStart(3, '0') === String(payload.undoneId)
    ) {
      state.history.shift();
      actions.renderHistory({ persistLocal: false });
    }
    if (!hasServerApi() && dom.obsReshowBtn) {
      const savedLast = loadLastResultLocal();
      dom.obsReshowBtn.disabled = !(savedLast && savedLast.name);
    }
    actions.updatePoolBadge();
    actions.refreshPoolModal();
  }

  function handleRemoteReset() {
    if (state.isCustomSource) return;
    state.lastSeenServerResult = '';
    actions.resetPool({ notifyServer: false });
  }

  function handleHistoryCleared() {
    if (state.isCustomSource) return;
    state.history = [];
    actions.renderHistory();
  }

  function applySharedStatus(info, { persistLocal, skipActiveInputs = false }) {
    if (info.spinDuration != null && !explicit.duration) {
      actions.applySpinDuration(info.spinDuration, { persistLocal });
    }
    if (typeof info.spriteGen === 'string' && !explicit.gen) {
      actions.applySpriteGen(info.spriteGen, { persistLocal });
    }
    if (typeof info.obsBg === 'string' && (isObsMode || !explicit.bg)) {
      actions.applyObsBackground(info.obsBg, { persistLocal });
    }
    if (typeof info.obsHidden === 'boolean') {
      actions.applyObsVisibility(info.obsHidden);
    }
    const shinyPatch = extractShinyPatch(info, explicit);
    if (shinyPatch) {
      actions.applyShinySettings(shinyPatch, { persistLocal, skipActiveInputs });
    }
    const layoutPatch = extractLayoutPatch(info, explicit);
    if (layoutPatch) {
      actions.applyObsLayout(layoutPatch, { persistLocal, skipActiveInputs });
    }
    const gensPatch = extractGensPatch(info, explicit);
    if (gensPatch && !state.isCustomSource) {
      actions.applyEnabledGens(gensPatch, { persistLocal, refresh: true });
    }
    if (
      typeof info.excludeLegendaries === 'boolean' &&
      !explicit.excludeLegendaries &&
      !state.isCustomSource
    ) {
      actions.applyExcludeLegendaries(info.excludeLegendaries, { persistLocal, refresh: true });
    }
    if (
      typeof info.excludeMythicals === 'boolean' &&
      !explicit.excludeMythicals &&
      !state.isCustomSource
    ) {
      actions.applyExcludeMythicals(info.excludeMythicals, { persistLocal, refresh: true });
    }
  }

  function handleRemoteSpin(payload) {
    if (payload.mode === 'roulette' || payload.mode === 'spotlight') {
      actions.switchMode(payload.mode);
    }
    if (typeof payload.noRepeats === 'boolean') {
      dom.noRepeatsToggle.checked = payload.noRepeats;
    }
    if (payload.spinDuration != null) {
      actions.applySpinDuration(payload.spinDuration, { persistLocal: false });
    }
    if (typeof payload.spriteGen === 'string') {
      actions.applySpriteGen(payload.spriteGen, { persistLocal: false });
    }
    if (typeof payload.shinyMode === 'string' || payload.shinyOdds != null) {
      actions.applyShinySettings(
        { shinyMode: payload.shinyMode, shinyOdds: payload.shinyOdds },
        { persistLocal: false, refresh: false }
      );
    }
    actions.applyObsVisibility(false);
    const count = Number(payload.count) || 1;
    actions.triggerSpin({ count });
  }

  function handleRemoteResult(r) {
    if (dom.obsReshowBtn) {
      dom.obsReshowBtn.disabled = !(r && r.name);
    }
    if (state.isCustomSource || !r || !r.name) return;
    const sig = r.pickedAt
      ? `ts:${r.pickedAt}`
      : `${r.id}|${r.name}|${r.remaining}|${r.shiny ? 1 : 0}`;
    if (sig === state.lastSeenServerResult) return;
    state.lastSeenServerResult = sig;
    if (!state.hasReceivedInitialStatus) return;

    const entries = Array.isArray(r.team) && r.team.length > 0 ? r.team : [r];
    let addedAny = false;
    for (const entry of entries) {
      const matched = state.allItems.find((item) => item.id === Number(entry.id));
      if (matched) {
        state.history.unshift({
          item: matched,
          shiny: Boolean(entry.shiny),
          pickedAt: r.pickedAt || Date.now()
        });
        addedAny = true;
      }
    }
    if (addedAny) {
      if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;
      actions.renderHistory();
    }
    const leftText =
      r.remaining != null && r.total != null ? ` (${r.remaining}/${r.total} left)` : '';
    if (entries.length > 1) {
      actions.setStatus(`OBS rolled ${entries.length} Pokémon: ${r.name}${leftText}`);
    } else {
      const dex = r.id != null ? `${formatDexId(r.id)} ` : '';
      const star = r.shiny ? '★ ' : '';
      actions.setStatus(`OBS rolled ${dex}${star}${r.name}${leftText}`);
    }
  }

  const useServerSse = hasServerApi() && typeof EventSource !== 'undefined';

  if (isObsMode) {
    if (useServerSse) {
      const es = new EventSource('/api/events?role=overlay');
      es.addEventListener('spin', (e) => {
        try {
          handleRemoteSpin(JSON.parse(e.data || '{}'));
        } catch {
          actions.triggerSpin();
        }
      });
      es.addEventListener('status', (e) => {
        try {
          const info = JSON.parse(e.data || '{}');
          if (typeof info.noRepeats === 'boolean' && !explicit.noRepeats) {
            dom.noRepeatsToggle.checked = info.noRepeats;
            actions.updatePoolBadge();
          }
          applySharedStatus(info, { persistLocal: false });
        } catch {
          // ignore
        }
      });
      es.addEventListener('reshow', (e) => {
        try {
          const payload = JSON.parse(e.data || '{}');
          actions.applyObsVisibility(false);
          actions.reshowWinner(payload);
        } catch {
          // ignore
        }
      });
      es.addEventListener('pool-update', (e) => {
        try {
          applyPoolRemoved(JSON.parse(e.data || '{}'));
        } catch {
          // ignore
        }
      });
      es.addEventListener('reset-pool', handleRemoteReset);
      state.eventSource = es;
    } else {
      const bus = connectLocalBus({
        role: 'overlay',
        onMessage: (type, payload) => {
          if (type === 'spin') {
            handleRemoteSpin(payload);
          } else if (type === 'settings') {
            if (typeof payload.noRepeats === 'boolean' && !explicit.noRepeats) {
              dom.noRepeatsToggle.checked = payload.noRepeats;
              actions.updatePoolBadge();
            }
            applySharedStatus(payload, { persistLocal: false });
          } else if (type === 'reshow') {
            actions.applyObsVisibility(false);
            actions.reshowWinner(payload);
          } else if (type === 'pool-update') {
            applyPoolRemoved(payload);
          } else if (type === 'reset-pool') {
            handleRemoteReset();
          }
        }
      });
      state.eventSource = bus;
    }
    return;
  }

  // Control page (?obs=0, ?dock=0)
  if (useServerSse) {
    const es = new EventSource('/api/events?role=control');
    es.addEventListener('status', (e) => {
      try {
        const info = JSON.parse(e.data || '{}');
        const count = Number(info.overlays) || 0;
        state.connectedOverlays = count;
        renderOverlayStatusBadge(dom.obsOverlayCount, count);
        if (!state.isCustomSource && typeof info.noRepeats === 'boolean') {
          dom.noRepeatsToggle.checked = info.noRepeats;
          actions.updateNoRepeatsPill();
          actions.updatePoolBadge();
        }
        applySharedStatus(info, { persistLocal: true, skipActiveInputs: true });
        handleRemoteResult(info.lastResult);
        state.hasReceivedInitialStatus = true;
      } catch {
        // ignore
      }
    });
    es.addEventListener('pool-update', (e) => {
      try {
        applyPoolRemoved(JSON.parse(e.data || '{}'));
      } catch {
        // ignore
      }
    });
    es.addEventListener('reset-pool', handleRemoteReset);
    es.addEventListener('history-cleared', handleHistoryCleared);
    state.eventSource = es;
  } else {
    state.hasReceivedInitialStatus = true;
    const savedLast = loadLastResultLocal();
    if (dom.obsReshowBtn) {
      dom.obsReshowBtn.disabled = !(savedLast && savedLast.name);
    }
    const bus = connectLocalBus({
      role: 'control',
      onOverlayCountChange: (count) => {
        state.connectedOverlays = count;
        renderOverlayStatusBadge(dom.obsOverlayCount, count);
      },
      onMessage: (type, payload) => {
        if (type === 'settings') {
          if (!state.isCustomSource && typeof payload.noRepeats === 'boolean') {
            dom.noRepeatsToggle.checked = payload.noRepeats;
            actions.updateNoRepeatsPill();
            actions.updatePoolBadge();
          }
          applySharedStatus(payload, { persistLocal: true, skipActiveInputs: true });
        } else if (type === 'pool-update') {
          applyPoolRemoved(payload);
        } else if (type === 'reset-pool') {
          handleRemoteReset();
        } else if (type === 'history-cleared') {
          handleHistoryCleared();
        } else if (type === 'result') {
          if (Array.isArray(payload.removed)) {
            applyPoolRemoved({ removed: payload.removed, rollOrder: payload.rollOrder });
          }
          handleRemoteResult(payload.lastResult);
        }
      }
    });
    state.eventSource = bus;
  }

  if (dom.obsReshowBtn) {
    dom.obsReshowBtn.classList.remove('hidden');
    dom.obsReshowBtn.addEventListener('click', async () => {
      try {
        const res = await postReshowLast(state.connectedOverlays);
        if (res && res.shown && res.lastResult) {
          const r = res.lastResult;
          const dex = r.id != null ? `${formatDexId(r.id)} ` : '';
          actions.setStatus(
            res.overlays > 0
              ? `Re-showed ${dex}${r.name} on ${res.overlays} connected OBS overlay${res.overlays === 1 ? '' : 's'}.`
              : 'No OBS overlay connected to re-show on.'
          );
        } else {
          actions.setStatus('No previous roll to re-show yet.');
        }
      } catch {
        actions.setStatus('Could not reach local server /api/reshow-last.');
      }
    });
  }

  if (dom.obsVisibilityBtn) {
    dom.obsVisibilityBtn.classList.remove('hidden');
    dom.obsVisibilityBtn.addEventListener('click', () => {
      const nextHidden = !state.obsHidden;
      actions.applyObsVisibility(nextHidden);
      postSettings({ obsHidden: nextHidden });
      actions.setStatus(nextHidden ? 'OBS overlay hidden on stream.' : 'OBS overlay visible on stream.');
    });
  }

  if (dom.remoteSpinBtn) {
    dom.remoteSpinBtn.classList.remove('hidden');
    dom.remoteSpinBtn.addEventListener('click', async () => {
      const overlayCount = Number(state.connectedOverlays) || 0;
      if (overlayCount > 1) {
        const confirmed = await confirmMultiObsSpin(overlayCount, {
          noRepeats: dom.noRepeatsToggle.checked
        });
        if (!confirmed) {
          actions.setStatus(
            `OBS spin cancelled — ${overlayCount} OBS overlay instances are open. Close extra overlay tabs or sources first.`
          );
          return;
        }
      }
      try {
        const liveOdds = dom.shinyOddsInput
          ? normaliseShinyOdds(dom.shinyOddsInput.value, state.shinyOdds)
          : state.shinyOdds;
        const data = await postTriggerSpin(
          {
            mode: state.mode,
            noRepeats: dom.noRepeatsToggle.checked,
            duration: state.spinDuration,
            gen: state.spriteGen,
            shinyMode: state.shinyMode,
            shinyOdds: liveOdds,
            count: state.rollCount
          },
          overlayCount
        );
        const nrLabel = data.noRepeats ? 'No Repeats ON' : 'No Repeats OFF';
        const durLabel =
          data.spinDuration === 0 ? 'Instant' : `${formatSecondsValue(data.spinDuration)}s`;
        const countLabel = data.count > 1 ? `Party of ${data.count}, ` : '';
        actions.setStatus(
          data.overlays > 0
            ? `Triggered OBS spin (${countLabel}${durLabel}, ${nrLabel}) on ${data.overlays} connected overlay${data.overlays === 1 ? '' : 's'}.`
            : hasServerApi()
              ? 'No OBS overlay connected yet. Click "Open OBS Overlay Page ↗" or add the Overlay URL in OBS first.'
              : 'No overlay tab open in this browser. Click "Open OBS Overlay Page ↗" — or inside OBS Studio, add both the Overlay URL and Dock URL so they share OBS cache.'
        );
      } catch {
        actions.setStatus('Could not trigger OBS spin.');
      }
    });
  }
}
