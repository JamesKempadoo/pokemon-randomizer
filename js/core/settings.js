import {
  DEFAULT_ENABLED_GENS,
  DEFAULT_EXCLUDE_LEGENDARIES,
  DEFAULT_EXCLUDE_MYTHICALS,
  DEFAULT_ROLL_COUNT,
  DEFAULT_SHINY_MODE,
  DEFAULT_SHINY_ODDS,
  DEFAULT_SPIN_DURATION,
  OBS_LAYOUT_FIELDS,
  normaliseEnabledGens,
  normaliseObsBg,
  normaliseRollCount,
  normaliseShinyMode,
  normaliseShinyOdds,
  normaliseSpriteGen,
  parseDurationMs
} from './config.js';
import { hasServerApi } from './storage.js';

function isTruthyParam(params, key) {
  const val = params.get(key);
  return val === '1' || val === 'true';
}

/**
 * Parses all URL query parameters once at boot into normalised initial settings
 * and explicit-override flags so URL params always win over persisted defaults.
 */
export function parseBootOptions(search = window.location.search) {
  const params = new URLSearchParams(search);
  const isDockMode = isTruthyParam(params, 'dock');
  const isObsMode = !isDockMode && isTruthyParam(params, 'obs');
  const rawScale = params.get('scale');

  const initialLayout = {};
  const explicit = {
    noRepeats: params.has('norepeats'),
    duration: params.has('duration'),
    gen: params.has('gen'),
    gens: params.has('gens'),
    excludeLegendaries: params.has('nolegendaries'),
    excludeMythicals: params.has('nomythicals'),
    rollCount: params.has('count'),
    bg: params.has('bg'),
    shinyMode: params.has('shiny'),
    shinyOdds: params.has('shinyodds')
  };

  for (const field of OBS_LAYOUT_FIELDS) {
    explicit[field.explicitKey] = params.has(field.param);
    if (field.type === 'boolean') {
      initialLayout[field.key] = isTruthyParam(params, field.param);
    } else {
      initialLayout[field.key] = field.normalise(params.get(field.param), field.defaultValue);
    }
  }

  return {
    params,
    isDockMode,
    isObsMode,
    autoSpin: isTruthyParam(params, 'autospin'),
    initialPanel: params.get('panel') || 'transparent',
    explicitScale: rawScale ? parseFloat(rawScale) : null,
    initialMode: params.get('mode') === 'spotlight' ? 'spotlight' : 'roulette',
    initialNoRepeats: params.get('norepeats') !== '0',
    initialDuration: parseDurationMs(params.get('duration'), DEFAULT_SPIN_DURATION),
    initialSpriteGen: normaliseSpriteGen(params.get('gen'), 'default'),
    initialObsBg: normaliseObsBg(params.get('bg'), 'transparent'),
    initialEnabledGens: normaliseEnabledGens(params.get('gens'), DEFAULT_ENABLED_GENS),
    initialExcludeLegendaries: isTruthyParam(params, 'nolegendaries'),
    initialExcludeMythicals: isTruthyParam(params, 'nomythicals'),
    initialRollCount: normaliseRollCount(params.get('count'), DEFAULT_ROLL_COUNT),
    initialLayout,
    initialShiny: {
      shinyMode: normaliseShinyMode(params.get('shiny'), DEFAULT_SHINY_MODE),
      shinyOdds: normaliseShinyOdds(params.get('shinyodds'), DEFAULT_SHINY_ODDS)
    },
    explicit
  };
}

/**
 * Extracts only the OBS layout fields present in `source` that were not explicitly
 * locked via URL query parameters.
 */
export function extractLayoutPatch(source, explicit) {
  if (!source || typeof source !== 'object') return null;
  const patch = {};
  for (const field of OBS_LAYOUT_FIELDS) {
    if (explicit[field.explicitKey]) continue;
    const raw = source[field.key];
    if (field.type === 'boolean') {
      if (typeof raw === 'boolean') patch[field.key] = raw;
    } else if (field.type === 'string') {
      if (typeof raw === 'string') patch[field.key] = raw;
    } else if (raw != null) {
      patch[field.key] = raw;
    }
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * Extracts only the shiny settings present in `source` that were not explicitly
 * locked via URL query parameters.
 */
export function extractShinyPatch(source, explicit) {
  if (!source || typeof source !== 'object') return null;
  const patch = {};
  if (typeof source.shinyMode === 'string' && !explicit.shinyMode) {
    patch.shinyMode = source.shinyMode;
  }
  if (source.shinyOdds != null && !explicit.shinyOdds) {
    patch.shinyOdds = source.shinyOdds;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export function extractGensPatch(source, explicit) {
  if (!source || typeof source !== 'object' || explicit.gens) return null;
  if (Array.isArray(source.enabledGens) || typeof source.enabledGens === 'string') {
    return normaliseEnabledGens(source.enabledGens, DEFAULT_ENABLED_GENS);
  }
  return null;
}

function setOrDeleteParam(url, key, condition, value) {
  if (condition) {
    url.searchParams.set(key, String(value));
  } else {
    url.searchParams.delete(key);
  }
}

export function buildObsUrl(state, href = window.location.href) {
  const url = new URL(href);
  const embedSettings = !hasServerApi();

  url.searchParams.set('obs', '1');
  url.searchParams.set('mode', state.mode);
  setOrDeleteParam(url, 'duration', state.spinDuration !== DEFAULT_SPIN_DURATION, state.spinDuration);
  setOrDeleteParam(url, 'gen', state.spriteGen !== 'default', state.spriteGen);
  setOrDeleteParam(url, 'bg', embedSettings && state.obsBg !== 'transparent', state.obsBg);

  for (const field of OBS_LAYOUT_FIELDS) {
    if (field.includeInUrl === false) continue;
    const val = state[field.key];
    const isNonDefault = val !== field.defaultValue;
    setOrDeleteParam(
      url,
      field.param,
      embedSettings && isNonDefault,
      field.type === 'boolean' ? '1' : val
    );
  }

  setOrDeleteParam(
    url,
    'nolegendaries',
    embedSettings && state.excludeLegendaries !== DEFAULT_EXCLUDE_LEGENDARIES,
    '1'
  );
  setOrDeleteParam(
    url,
    'nomythicals',
    embedSettings && state.excludeMythicals !== DEFAULT_EXCLUDE_MYTHICALS,
    '1'
  );
  setOrDeleteParam(
    url,
    'count',
    embedSettings && state.rollCount !== DEFAULT_ROLL_COUNT,
    state.rollCount
  );
  setOrDeleteParam(
    url,
    'gens',
    embedSettings && JSON.stringify(state.enabledGens) !== JSON.stringify(DEFAULT_ENABLED_GENS),
    (state.enabledGens || DEFAULT_ENABLED_GENS).join(',')
  );
  setOrDeleteParam(
    url,
    'shiny',
    embedSettings && state.shinyMode !== DEFAULT_SHINY_MODE,
    state.shinyMode
  );
  setOrDeleteParam(
    url,
    'shinyodds',
    embedSettings && state.shinyMode === 'odds',
    state.shinyOdds
  );
  url.searchParams.delete('controls');
  return url.toString();
}

export function buildDockUrl(href = window.location.href) {
  const url = new URL(href);
  url.search = '?dock=1';
  return url.toString();
}
