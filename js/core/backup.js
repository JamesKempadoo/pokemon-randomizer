import { DEFAULT_ENABLED_GENS, OBS_LAYOUT_FIELDS, normaliseEnabledGens } from './config.js';
import { getPersistenceId } from './storage.js';

/**
 * Formats a timestamp (epoch ms or ISO string) in the user's local timezone as
 * ISO 8601 with explicit offset (e.g. "2026-12-14T00:55:23+00:00").
 */
export function formatLocalIsoTimestamp(value) {
  if (value == null) return null;
  const ms = typeof value === 'number' ? value : Date.parse(String(value));
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMin);
  const offH = pad(Math.floor(absOffset / 60));
  const offM = pad(absOffset % 60);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${offH}:${offM}`;
}

/**
 * Builds the complete chronological list of removed Pokémon (1st removed -> latest)
 * enriched with name, shiny flag, and local ISO timestamp when known.
 */
export function buildOrderedRemovalEntries(state) {
  const byKey = new Map(state.allItems.map((item) => [item.key, item]));
  const historyByKey = new Map();
  for (const entry of state.history) {
    if (entry && entry.item && !historyByKey.has(entry.item.key)) {
      historyByKey.set(entry.item.key, entry);
    }
  }

  const orderedKeys = [];
  const seen = new Set();
  for (const key of state.rollStack) {
    if (state.usedKeys.has(key) && !seen.has(key)) {
      seen.add(key);
      orderedKeys.push(key);
    }
  }
  for (const item of state.allItems) {
    if (state.usedKeys.has(item.key) && !seen.has(item.key)) {
      seen.add(item.key);
      orderedKeys.push(item.key);
    }
  }

  const entries = [];
  for (const key of orderedKeys) {
    const item = byKey.get(key);
    if (!item) continue;
    const hist = historyByKey.get(key);
    entries.push({
      order: entries.length + 1,
      id: item.id,
      persistId: getPersistenceId(item, state.isCustomSource),
      name: item.name,
      shiny: hist ? Boolean(hist.shiny) : false,
      pickedAt: hist ? formatLocalIsoTimestamp(hist.pickedAt) : null
    });
  }
  return entries;
}

/**
 * Builds a complete v2 JSON backup payload containing pool state, explicit removal order,
 * recent history, and all stage/OBS settings.
 */
export function buildBackupPayload({ state, noRepeats, removed }) {
  const obsLayout = {};
  for (const field of OBS_LAYOUT_FIELDS) {
    obsLayout[field.key] = state[field.key];
  }
  const removalOrder = buildOrderedRemovalEntries(state);
  const rollStack = removalOrder.map((e) => e.persistId);
  const enabledGens = [...(state.enabledGens || DEFAULT_ENABLED_GENS)];
  const excludeLegendaries = Boolean(state.excludeLegendaries);
  const excludeMythicals = Boolean(state.excludeMythicals);
  const exportedAt = formatLocalIsoTimestamp(Date.now());

  return {
    app: 'pokedex-randomiser',
    version: 2,
    exportedAt,
    sourceLabel: state.sourceLabel,
    enabledGens,
    excludeLegendaries,
    excludeMythicals,
    removed,
    removalOrder,
    history: state.history.map((e, idx) => ({
      order: state.history.length - idx,
      id: e.item.id,
      key: e.item.key,
      name: e.item.name,
      shiny: Boolean(e.shiny),
      pickedAt: formatLocalIsoTimestamp(e.pickedAt) || exportedAt
    })),
    pool: {
      enabledGens,
      excludeLegendaries,
      excludeMythicals,
      noRepeats: Boolean(noRepeats),
      removed,
      rollStack
    },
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
}

/**
 * Parses and normalises both v1 ({ removed, enabledGens, ... }) and v2 backup JSON objects.
 * Returns null if the JSON is not a valid Pokédex Randomiser backup.
 */
export function parseBackupPayload(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const poolSection = parsed.pool && typeof parsed.pool === 'object' ? parsed.pool : null;

  const removalOrderList = Array.isArray(parsed.removalOrder)
    ? [...parsed.removalOrder].sort((a, b) => {
        const oa = a && typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : null;
        const ob = b && typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : null;
        if (oa !== null && ob !== null) return oa - ob;
        return 0;
      })
    : null;
  const orderedIdsFromRemoval = removalOrderList
    ? removalOrderList
        .map((e) =>
          e && e.persistId != null
            ? String(e.persistId)
            : e && e.id != null
              ? String(e.id).padStart(3, '0')
              : null
        )
        .filter(Boolean)
    : null;

  const removed =
    poolSection && Array.isArray(poolSection.removed)
      ? poolSection.removed
      : Array.isArray(parsed.removed)
        ? parsed.removed
        : orderedIdsFromRemoval;

  if (!Array.isArray(removed)) return null;

  const rawGens = poolSection && poolSection.enabledGens ? poolSection.enabledGens : parsed.enabledGens;
  const enabledGens = rawGens ? normaliseEnabledGens(rawGens, DEFAULT_ENABLED_GENS) : null;

  const excludeLegendaries =
    poolSection && typeof poolSection.excludeLegendaries === 'boolean'
      ? poolSection.excludeLegendaries
      : typeof parsed.excludeLegendaries === 'boolean'
        ? parsed.excludeLegendaries
        : null;

  const excludeMythicals =
    poolSection && typeof poolSection.excludeMythicals === 'boolean'
      ? poolSection.excludeMythicals
      : typeof parsed.excludeMythicals === 'boolean'
        ? parsed.excludeMythicals
        : null;

  const rollOrder =
    orderedIdsFromRemoval && orderedIdsFromRemoval.length > 0
      ? orderedIdsFromRemoval
      : poolSection && Array.isArray(poolSection.rollStack)
        ? poolSection.rollStack
        : [];

  const history = Array.isArray(parsed.history)
    ? [...parsed.history].sort((a, b) => {
        const oa = a && typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : null;
        const ob = b && typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : null;
        if (oa !== null && ob !== null) return ob - oa;
        return 0;
      })
    : undefined;

  return {
    removed,
    rollOrder,
    enabledGens,
    excludeLegendaries,
    excludeMythicals,
    noRepeats: poolSection && typeof poolSection.noRepeats === 'boolean' ? poolSection.noRepeats : undefined,
    history,
    settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : undefined
  };
}

export function triggerJsonDownload(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], {
    type: 'application/json'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
