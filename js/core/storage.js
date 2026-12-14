import {
  DEFAULT_ENABLED_GENS,
  DEFAULT_ROLL_COUNT,
  DEFAULT_SHINY_MODE,
  DEFAULT_SHINY_ODDS,
  DEFAULT_SPIN_DURATION,
  MAX_HISTORY,
  OBS_LAYOUT_FIELDS,
  normaliseEnabledGens,
  normaliseObsBg,
  normaliseRollCount,
  normaliseShinyMode,
  normaliseShinyOdds,
  normaliseSpriteGen,
  parseDurationMs
} from './config.js';
import { postLocalBusMessage } from './local-bus.js';

const STORAGE_PREFIX = 'pokemon-randomizer:';

let serverApiState = 'unknown'; // 'unknown' | 'available' | 'unavailable'
let cachedInitialServerState = null;
let serverProbePromise = null;

export function isHttpOrigin() {
  return window.location.protocol !== 'file:';
}

export function isLocalHost() {
  const host = (window.location.hostname || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/**
 * Returns true only when a local Pokédex Randomiser API backend (/api/*) is detected.
 * On static hosts like GitHub Pages (*.github.io), this is always false so the app runs
 * cleanly per-user with localStorage + BroadcastChannel and zero 404 console errors.
 */
export function hasServerApi() {
  if (serverApiState === 'available') return true;
  if (serverApiState === 'unavailable') return false;
  return isHttpOrigin() && isLocalHost();
}

export async function detectServerApi() {
  if (serverApiState !== 'unknown') return serverApiState === 'available';
  if (!isHttpOrigin() || !isLocalHost()) {
    serverApiState = 'unavailable';
    return false;
  }
  if (!serverProbePromise) {
    serverProbePromise = (async () => {
      try {
        const res = await fetch('/api/state', { cache: 'no-cache' });
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data === 'object' && Array.isArray(data.removed)) {
            cachedInitialServerState = data;
            serverApiState = 'available';
            return true;
          }
        }
      } catch {
        // No local API backend running (e.g. static preview server)
      }
      serverApiState = 'unavailable';
      return false;
    })();
  }
  return serverProbePromise;
}

export function getPersistenceId(item, isCustomSource) {
  if (!isCustomSource && Number.isFinite(item.id)) {
    return String(item.id).padStart(3, '0');
  }
  return item.key;
}

function readStorage(key) {
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${key}`);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${key}`, String(value));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function removeStorage(key) {
  try {
    localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
  } catch {
    // Ignore
  }
}

function readJsonStorage(key) {
  const raw = readStorage(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJsonStorage(key, value) {
  writeStorage(key, JSON.stringify(value));
}

export function saveRemovedIdsLocal(sourceLabel, ids) {
  writeJsonStorage(`removed:${sourceLabel}`, ids);
}

export function loadRemovedIdsLocal(sourceLabel) {
  const parsed = readJsonStorage(`removed:${sourceLabel}`);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveRollStackLocal(sourceLabel, keys) {
  writeJsonStorage(`rollStack:${sourceLabel}`, Array.isArray(keys) ? keys : []);
}

export function loadRollStackLocal(sourceLabel) {
  const parsed = readJsonStorage(`rollStack:${sourceLabel}`);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveDurationLocal(ms) {
  writeStorage('spinDuration', ms);
}

export function loadDurationLocal() {
  const raw = readStorage('spinDuration');
  return raw != null && raw !== '' ? parseDurationMs(raw, DEFAULT_SPIN_DURATION) : null;
}

export function saveSpriteGenLocal(genKey) {
  writeStorage('spriteGen', genKey);
}

export function loadSpriteGenLocal() {
  const raw = readStorage('spriteGen');
  return raw ? normaliseSpriteGen(raw, 'default') : null;
}

export function saveObsBgLocal(bg) {
  writeStorage('obsBg', bg);
}

export function loadObsBgLocal() {
  const raw = readStorage('obsBg');
  return raw ? normaliseObsBg(raw, 'transparent') : null;
}

export function saveObsHiddenLocal(hidden) {
  writeStorage('obsHidden', hidden ? '1' : '0');
}

export function loadObsHiddenLocal() {
  const raw = readStorage('obsHidden');
  return raw == null ? null : raw === '1';
}

export function saveNoRepeatsLocal(flag) {
  writeStorage('noRepeats', flag ? '1' : '0');
}

export function loadNoRepeatsLocal() {
  const raw = readStorage('noRepeats');
  return raw == null ? null : raw === '1';
}

export function saveRollCountLocal(count) {
  writeStorage('rollCount', normaliseRollCount(count, DEFAULT_ROLL_COUNT));
}

export function loadRollCountLocal() {
  const raw = readStorage('rollCount');
  return raw == null ? null : normaliseRollCount(raw, DEFAULT_ROLL_COUNT);
}

export function saveModeLocal(mode) {
  writeStorage('mode', mode === 'spotlight' ? 'spotlight' : 'roulette');
}

export function loadModeLocal() {
  const raw = readStorage('mode');
  return raw === 'spotlight' || raw === 'roulette' ? raw : null;
}

export function saveLastResultLocal(result) {
  if (!result) {
    removeStorage('lastResult');
    return;
  }
  writeJsonStorage('lastResult', result);
}

export function loadLastResultLocal() {
  const parsed = readJsonStorage('lastResult');
  return parsed && typeof parsed === 'object' ? parsed : null;
}

export function savePoolStatsLocal(stats) {
  if (!stats || typeof stats !== 'object') return;
  writeJsonStorage('poolStats', {
    total: Number(stats.total) || 0,
    available: Number(stats.available) || 0,
    removedCount: Number(stats.removedCount) || 0
  });
}

export function loadPoolStatsLocal() {
  const parsed = readJsonStorage('poolStats');
  return parsed && typeof parsed === 'object' ? parsed : null;
}

export function saveObsLayoutLocal(source) {
  const snapshot = {};
  for (const field of OBS_LAYOUT_FIELDS) {
    snapshot[field.key] = source[field.key];
  }
  writeJsonStorage('obsLayout', snapshot);
}

export function loadObsLayoutLocal() {
  const parsed = readJsonStorage('obsLayout');
  if (!parsed || typeof parsed !== 'object') return null;
  const result = {};
  for (const field of OBS_LAYOUT_FIELDS) {
    const raw = parsed[field.key];
    if (field.type === 'boolean') {
      result[field.key] = typeof raw === 'boolean' ? raw : field.defaultValue;
    } else {
      result[field.key] = field.normalise(raw, field.defaultValue);
    }
  }
  return result;
}

export function saveExcludeLegendariesLocal(flag) {
  writeStorage('excludeLegendaries', flag ? '1' : '0');
}

export function loadExcludeLegendariesLocal() {
  const raw = readStorage('excludeLegendaries');
  return raw == null ? null : raw === '1';
}

export function saveExcludeMythicalsLocal(flag) {
  writeStorage('excludeMythicals', flag ? '1' : '0');
}

export function loadExcludeMythicalsLocal() {
  const raw = readStorage('excludeMythicals');
  return raw == null ? null : raw === '1';
}

export function saveHistoryLocal(sourceLabel, entries) {
  const compact = entries.map((e) => ({
    id: e.item.id,
    key: e.item.key,
    name: e.item.name,
    shiny: Boolean(e.shiny),
    pickedAt: e.pickedAt || Date.now()
  }));
  writeJsonStorage(`history:${sourceLabel}`, compact);
}

export function loadHistoryLocal(sourceLabel) {
  const parsed = readJsonStorage(`history:${sourceLabel}`);
  return Array.isArray(parsed) ? parsed : [];
}

export function appendHistoryLocal(sourceLabel, rawEntries) {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) return;
  const current = loadHistoryLocal(sourceLabel);
  for (const entry of rawEntries) {
    current.unshift({
      id: entry.id,
      key: entry.key || entry.persistId || String(entry.id),
      name: String(entry.name || ''),
      shiny: Boolean(entry.shiny),
      pickedAt: entry.pickedAt || Date.now()
    });
  }
  if (current.length > MAX_HISTORY) current.length = MAX_HISTORY;
  writeJsonStorage(`history:${sourceLabel}`, current);
}

export function saveEnabledGensLocal(gens) {
  writeJsonStorage('enabledGens', normaliseEnabledGens(gens, DEFAULT_ENABLED_GENS));
}

export function loadEnabledGensLocal() {
  const parsed = readJsonStorage('enabledGens');
  return parsed ? normaliseEnabledGens(parsed, DEFAULT_ENABLED_GENS) : null;
}

export function saveShinyLocal({ shinyMode, shinyOdds }) {
  writeJsonStorage('shiny', { shinyMode, shinyOdds });
}

export function loadShinyLocal() {
  const parsed = readJsonStorage('shiny');
  if (!parsed || typeof parsed !== 'object') return null;
  return {
    shinyMode: normaliseShinyMode(parsed.shinyMode, DEFAULT_SHINY_MODE),
    shinyOdds: normaliseShinyOdds(parsed.shinyOdds, DEFAULT_SHINY_ODDS)
  };
}

async function fetchJson(endpoint, options) {
  const res = await fetch(endpoint, options);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function postJsonFireAndForget(endpoint, payload) {
  if (!hasServerApi()) return;
  fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).catch(() => {});
}

export async function fetchServerState() {
  const available = await detectServerApi();
  if (!available) return null;
  if (cachedInitialServerState) {
    const data = cachedInitialServerState;
    cachedInitialServerState = null;
    return data;
  }
  try {
    const res = await fetch('/api/state', { cache: 'no-cache' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export function postSettings(patch) {
  if (hasServerApi()) {
    postJsonFireAndForget('/api/settings', patch);
    return;
  }
  if (patch && typeof patch.obsHidden === 'boolean') saveObsHiddenLocal(patch.obsHidden);
  if (patch && typeof patch.noRepeats === 'boolean') saveNoRepeatsLocal(patch.noRepeats);
  postLocalBusMessage('settings', patch || {});
}

export function postResult(payload) {
  if (hasServerApi()) {
    postJsonFireAndForget('/api/result', payload);
    return;
  }
  if (!payload || payload.isCustom) return;
  const items =
    Array.isArray(payload.team) && payload.team.length > 0
      ? payload.team
      : payload.name
        ? [payload]
        : [];
  if (items.length === 0) return;
  const pickedAt = payload.pickedAt || Date.now();
  const first = items[0];
  const lastResult = {
    id: first.id,
    name:
      items.length > 1
        ? items.map((m) => String(m.name || '')).join(', ').slice(0, 140)
        : String(first.name || ''),
    filename: String(first.filename || ''),
    shiny: Boolean(first.shiny),
    team:
      items.length > 1
        ? items.map((m) => ({ id: m.id, name: String(m.name || ''), shiny: Boolean(m.shiny) }))
        : null,
    pickedAt,
    remaining: payload.remaining,
    total: payload.total
  };
  saveLastResultLocal(lastResult);
  if (payload.fromOverlay) {
    appendHistoryLocal(
      'data/pokemon.json',
      items.map((m) => ({
        id: m.id,
        key: m.key || m.persistId || String(m.id),
        name: m.name,
        shiny: Boolean(m.shiny),
        pickedAt
      }))
    );
  }
  const activeTotal = Number(payload.total) || 0;
  const remaining = Number(payload.remaining);
  if (activeTotal > 0 && Number.isFinite(remaining)) {
    savePoolStatsLocal({
      total: activeTotal,
      available: remaining,
      removedCount: Math.max(0, activeTotal - remaining)
    });
  }
  postLocalBusMessage('result', {
    lastResult,
    removed: loadRemovedIdsLocal('data/pokemon.json'),
    rollOrder: loadRollStackLocal('data/pokemon.json')
  });
}

export async function postResetPool() {
  if (hasServerApi()) {
    return fetchJson('/api/reset-pool', { method: 'POST' });
  }
  saveRemovedIdsLocal('data/pokemon.json', []);
  saveRollStackLocal('data/pokemon.json', []);
  saveHistoryLocal('data/pokemon.json', []);
  saveLastResultLocal(null);
  const prevStats = loadPoolStatsLocal();
  if (prevStats && prevStats.total > 0) {
    savePoolStatsLocal({ total: prevStats.total, available: prevStats.total, removedCount: 0 });
  }
  postLocalBusMessage('reset-pool', { ts: Date.now() });
  return { ok: true, removed: [] };
}

export async function postUndoLast() {
  if (hasServerApi()) {
    return fetchJson('/api/undo-last', { method: 'POST' });
  }
  const source = 'data/pokemon.json';
  const removed = loadRemovedIdsLocal(source);
  if (removed.length === 0) return { ok: true, undoneId: null, removed: [] };
  const rollStack = loadRollStackLocal(source);
  let undoneId = null;
  while (rollStack.length > 0 && !undoneId) {
    const cand = String(rollStack.pop());
    const idx = removed.indexOf(cand);
    if (idx !== -1) {
      removed.splice(idx, 1);
      undoneId = cand;
    }
  }
  if (!undoneId) undoneId = removed.pop();
  saveRemovedIdsLocal(source, removed);
  saveRollStackLocal(source, rollStack);

  const hist = loadHistoryLocal(source);
  if (hist.length > 0 && String(hist[0].id ?? '').padStart(3, '0') === String(undoneId)) {
    hist.shift();
    writeJsonStorage(`history:${source}`, hist);
  }
  const last = loadLastResultLocal();
  if (last && String(last.id ?? '').padStart(3, '0') === String(undoneId)) {
    const prev = hist[0];
    saveLastResultLocal(
      prev
        ? { id: prev.id, name: prev.name, filename: '', shiny: Boolean(prev.shiny), team: null, pickedAt: prev.pickedAt }
        : null
    );
  }
  const prevStats = loadPoolStatsLocal();
  if (prevStats && prevStats.total > 0) {
    const nextRemoved = Math.max(0, prevStats.removedCount - 1);
    savePoolStatsLocal({
      total: prevStats.total,
      available: Math.min(prevStats.total, prevStats.total - nextRemoved),
      removedCount: nextRemoved
    });
  }
  postLocalBusMessage('pool-update', { removed, undoneId });
  return { ok: true, undoneId, removed };
}

export async function postReshowLast(overlayCount = 0) {
  if (hasServerApi()) {
    return fetchJson('/api/reshow-last', { method: 'POST' });
  }
  const last = loadLastResultLocal();
  if (last && (last.name || Array.isArray(last.team))) {
    saveObsHiddenLocal(false);
    postLocalBusMessage('reshow', {
      id: last.id,
      name: last.name,
      shiny: Boolean(last.shiny),
      team: Array.isArray(last.team) ? last.team : null,
      ts: Date.now()
    });
    return { ok: true, shown: true, overlays: overlayCount, lastResult: last };
  }
  return { ok: true, shown: false, overlays: overlayCount };
}

export function postClearHistory() {
  if (hasServerApi()) {
    postJsonFireAndForget('/api/clear-history', {});
    return;
  }
  postLocalBusMessage('history-cleared', { ts: Date.now() });
}

export async function postPoolRemoved(removedIds, rollOrderIds) {
  if (hasServerApi()) {
    const body = { removed: removedIds };
    if (Array.isArray(rollOrderIds)) body.rollOrder = rollOrderIds;
    return fetchJson('/api/pool', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  }
  postLocalBusMessage('pool-update', {
    removed: removedIds,
    rollOrder: Array.isArray(rollOrderIds) ? rollOrderIds : undefined
  });
  return { ok: true, removed: removedIds };
}

export async function postTriggerSpin(
  { mode, noRepeats, duration, gen, shinyMode, shinyOdds, count },
  overlayCount = 0
) {
  if (hasServerApi()) {
    const qs = new URLSearchParams({
      mode: String(mode || 'roulette'),
      norepeats: noRepeats ? '1' : '0',
      duration: String(duration ?? DEFAULT_SPIN_DURATION),
      gen: String(gen || 'default')
    });
    if (typeof shinyMode === 'string' && shinyMode) {
      qs.set('shiny', shinyMode);
    }
    if (shinyOdds != null && shinyOdds !== '') {
      qs.set('shinyodds', String(shinyOdds));
    }
    if (count != null && Number(count) > 1) {
      qs.set('count', String(count));
    }
    return fetchJson(`/api/spin?${qs.toString()}`, { method: 'POST' });
  }

  const savedShiny = loadShinyLocal();
  const resolvedShinyMode =
    typeof shinyMode === 'string' && shinyMode
      ? shinyMode
      : savedShiny
        ? savedShiny.shinyMode
        : DEFAULT_SHINY_MODE;
  const resolvedShinyOdds =
    shinyOdds != null && shinyOdds !== ''
      ? Number(shinyOdds)
      : savedShiny
        ? savedShiny.shinyOdds
        : DEFAULT_SHINY_ODDS;
  const resolvedCount =
    count != null
      ? normaliseRollCount(count, DEFAULT_ROLL_COUNT)
      : loadRollCountLocal() || DEFAULT_ROLL_COUNT;

  const spinPayload = {
    mode: mode || 'roulette',
    count: resolvedCount,
    noRepeats: Boolean(noRepeats),
    spinDuration: duration ?? DEFAULT_SPIN_DURATION,
    spriteGen: gen || 'default',
    shinyMode: resolvedShinyMode,
    shinyOdds: resolvedShinyOdds,
    ts: Date.now()
  };
  saveObsHiddenLocal(false);
  postLocalBusMessage('spin', spinPayload);
  return { ok: true, overlays: overlayCount, ...spinPayload };
}
