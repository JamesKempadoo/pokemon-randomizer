// Shared configuration and pure validators used by both the browser app and Node server.

export const DEFAULT_TOTAL = 151;
export const DEFAULT_SPIN_DURATION = 4000;
export const MAX_SPIN_DURATION = 30000;
export const TILE_POOL_SIZE = 18;
export const MAX_HISTORY = 12;
export const MAX_OBJECT_URL_CACHE = 16;

export const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|svg|avif)$/i;

export const TYPE_COLOURS = Object.freeze({
  Grass: '#48A848',
  Fire: '#E05228',
  Water: '#3088D8',
  Bug: '#88A820',
  Normal: '#8E8B78',
  Poison: '#9040A0',
  Electric: '#E0B010',
  Ground: '#C89840',
  Fairy: '#D87898',
  Fighting: '#B83028',
  Psychic: '#D84078',
  Rock: '#A08838',
  Ghost: '#604890',
  Ice: '#58B8C0',
  Dragon: '#5848C8',
  Dark: '#584840',
  Steel: '#788898',
  Flying: '#7898D8'
});

export const POKEMON_GENERATIONS = Object.freeze([
  { id: 1, label: 'G1', name: 'Gen 1 — Kanto (#001–#151)', min: 1, max: 151 },
  { id: 2, label: 'G2', name: 'Gen 2 — Johto (#152–#251)', min: 152, max: 251 },
  { id: 3, label: 'G3', name: 'Gen 3 — Hoenn (#252–#386)', min: 252, max: 386 },
  { id: 4, label: 'G4', name: 'Gen 4 — Sinnoh (#387–#493)', min: 387, max: 493 },
  { id: 5, label: 'G5', name: 'Gen 5 — Unova (#494–#649)', min: 494, max: 649 },
  { id: 6, label: 'G6', name: 'Gen 6 — Kalos (#650–#721)', min: 650, max: 721 },
  { id: 7, label: 'G7', name: 'Gen 7 — Alola (#722–#809)', min: 722, max: 809 },
  { id: 8, label: 'G8', name: 'Gen 8 — Galar / Hisui (#810–#905)', min: 810, max: 905 },
  { id: 9, label: 'G9', name: 'Gen 9 — Paldea (#906–#1025)', min: 906, max: 1025 }
]);

export const ALL_GEN_IDS = Object.freeze(POKEMON_GENERATIONS.map((g) => g.id));
export const DEFAULT_ENABLED_GENS = Object.freeze([1]);

export const POKEAPI_SPRITE_BASE =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';

export const SPRITE_GENERATIONS = Object.freeze({
  default: {
    label: 'Default (Gen 1–9)',
    dockLabel: 'Sprites: Default (1–9)',
    pixel: true,
    buildUrl: null,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/shiny/${id}.png`
  },
  'gen1-rb': {
    label: 'Gen 1 — Red / Blue',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-i/red-blue/transparent/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/shiny/${id}.png`
  },
  'gen1-yellow': {
    label: 'Gen 1 — Yellow',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-i/yellow/transparent/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/shiny/${id}.png`
  },
  'gen2-gold': {
    label: 'Gen 2 — Gold',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-ii/gold/transparent/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-ii/gold/transparent/shiny/${id}.png`
  },
  'gen2-silver': {
    label: 'Gen 2 — Silver',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-ii/silver/transparent/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-ii/silver/transparent/shiny/${id}.png`
  },
  'gen2-crystal': {
    label: 'Gen 2 — Crystal',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-ii/crystal/transparent/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-ii/crystal/transparent/shiny/${id}.png`
  },
  'gen3-frlg': {
    label: 'Gen 3 — FireRed / LeafGreen',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-iii/firered-leafgreen/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-iii/firered-leafgreen/shiny/${id}.png`
  },
  'gen3-emerald': {
    label: 'Gen 3 — Emerald',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-iii/emerald/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-iii/emerald/shiny/${id}.png`
  },
  'gen4-hgss': {
    label: 'Gen 4 — HeartGold / SoulSilver',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-iv/heartgold-soulsilver/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-iv/heartgold-soulsilver/shiny/${id}.png`
  },
  'gen4-platinum': {
    label: 'Gen 4 — Platinum',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-iv/platinum/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-iv/platinum/shiny/${id}.png`
  },
  'gen5-bw': {
    label: 'Gen 5 — Black / White',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-v/black-white/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-v/black-white/shiny/${id}.png`
  },
  'gen5-animated': {
    label: 'Gen 5 — Animated',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-v/black-white/animated/${id}.gif`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-v/black-white/animated/shiny/${id}.gif`
  },
  'gen6-xy': {
    label: 'Gen 6 — X / Y',
    pixel: false,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-vi/x-y/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-vi/x-y/shiny/${id}.png`
  },
  'gen7-usum': {
    label: 'Gen 7 — Ultra Sun / Moon',
    pixel: false,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-vii/ultra-sun-ultra-moon/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-vii/ultra-sun-ultra-moon/shiny/${id}.png`
  },
  'gen8-icons': {
    label: 'Gen 8 — Box Icons',
    pixel: true,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/versions/generation-viii/icons/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/shiny/${id}.png`
  },
  home: {
    label: 'Pokémon HOME 3D (Gen 1–9)',
    pixel: false,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/other/home/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/other/home/shiny/${id}.png`
  },
  artwork: {
    label: 'Official Artwork (Gen 1–9)',
    pixel: false,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/other/official-artwork/${id}.png`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/other/official-artwork/shiny/${id}.png`
  },
  showdown: {
    label: 'Showdown Animated (Gen 1–9)',
    pixel: false,
    buildUrl: (id) => `${POKEAPI_SPRITE_BASE}/other/showdown/${id}.gif`,
    buildShinyUrl: (id) => `${POKEAPI_SPRITE_BASE}/other/showdown/shiny/${id}.gif`
  }
});

export const DEFAULT_OBS_SCALE = 1;
export const DEFAULT_OBS_WIDTH = 780;
export const DEFAULT_OBS_ITEM_SCALE = 1;
export const DEFAULT_OBS_REVEAL_SCALE = 1;
export const DEFAULT_OBS_TRANSPARENT_CARDS = false;
export const DEFAULT_OBS_BORDERLESS_CARDS = false;
export const DEFAULT_OBS_HIDE_DEX = false;
export const DEFAULT_OBS_HIDE_NAME = false;
export const DEFAULT_OBS_SHOW_COUNTER = false;
export const DEFAULT_OBS_HIDE_POINTER = false;
export const DEFAULT_OBS_ALIGN = 'centre';
export const DEFAULT_OBS_BANNER_TEXT = '';
export const DEFAULT_OBS_TEXT_COLOUR = '';
export const DEFAULT_OBS_AUTO_HIDE_SEC = 0;
export const DEFAULT_OBS_HIDDEN = false;
export const DEFAULT_EXCLUDE_LEGENDARIES = false;
export const DEFAULT_EXCLUDE_MYTHICALS = false;
export const DEFAULT_ROLL_COUNT = 1;
export const DEFAULT_SHINY_MODE = 'off';
export const DEFAULT_SHINY_ODDS = 2;
export const VALID_ROLL_COUNTS = Object.freeze([1, 3, 6]);
export const MAX_BANNER_LENGTH = 48;

export const OBS_SCALE_MIN = 0.5;
export const OBS_SCALE_MAX = 2;
export const OBS_WIDTH_MIN = 400;
export const OBS_WIDTH_MAX = 1200;
export const OBS_ITEM_SCALE_MIN = 0.7;
export const OBS_ITEM_SCALE_MAX = 1.6;
export const OBS_REVEAL_SCALE_MIN = 0.7;
export const OBS_REVEAL_SCALE_MAX = 1.6;
export const OBS_AUTO_HIDE_MIN = 0;
export const OBS_AUTO_HIDE_MAX = 60;
export const SHINY_ODDS_MIN = 0.1;
export const SHINY_ODDS_MAX = 100;

export const SHINY_MODES = Object.freeze({
  off: 'Off',
  always: 'All Shiny',
  odds: 'Odds (%)'
});

export const OBS_BACKGROUNDS = Object.freeze({
  transparent: 'OBS BG: Transparent',
  green: 'OBS BG: Chroma Green',
  dark: 'OBS BG: Dark'
});

export const OBS_ALIGNMENTS = Object.freeze({
  centre: 'Align: Centre',
  top: 'Align: Top',
  bottom: 'Align: Bottom'
});

function clampNumber(val, min, max, fallback, decimals = 2) {
  if (val == null || String(val).trim() === '') return fallback;
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(min, Math.min(max, num));
  return decimals === 0 ? Math.round(clamped) : Number(clamped.toFixed(decimals));
}

export function normaliseObsScale(val, fallback = DEFAULT_OBS_SCALE) {
  return clampNumber(val, OBS_SCALE_MIN, OBS_SCALE_MAX, fallback, 2);
}

export function normaliseObsWidth(val, fallback = DEFAULT_OBS_WIDTH) {
  return clampNumber(val, OBS_WIDTH_MIN, OBS_WIDTH_MAX, fallback, 0);
}

export function normaliseObsItemScale(val, fallback = DEFAULT_OBS_ITEM_SCALE) {
  return clampNumber(val, OBS_ITEM_SCALE_MIN, OBS_ITEM_SCALE_MAX, fallback, 2);
}

export function normaliseObsRevealScale(val, fallback = DEFAULT_OBS_REVEAL_SCALE) {
  return clampNumber(val, OBS_REVEAL_SCALE_MIN, OBS_REVEAL_SCALE_MAX, fallback, 2);
}

export function normaliseObsAutoHideSec(val, fallback = DEFAULT_OBS_AUTO_HIDE_SEC) {
  return clampNumber(val, OBS_AUTO_HIDE_MIN, OBS_AUTO_HIDE_MAX, fallback, 1);
}

export function normaliseShinyMode(val, fallback = DEFAULT_SHINY_MODE) {
  if (typeof val !== 'string') return fallback;
  const key = val.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(SHINY_MODES, key) ? key : fallback;
}

export function normaliseShinyOdds(val, fallback = DEFAULT_SHINY_ODDS) {
  return clampNumber(val, SHINY_ODDS_MIN, SHINY_ODDS_MAX, fallback, 2);
}

export function normaliseObsAlign(val, fallback = DEFAULT_OBS_ALIGN) {
  if (typeof val !== 'string') return fallback;
  const key = val.trim().toLowerCase() === 'center' ? 'centre' : val.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(OBS_ALIGNMENTS, key) ? key : fallback;
}

export function normaliseEnabledGens(val, fallback = DEFAULT_ENABLED_GENS) {
  if (val == null || val === '') return [...fallback];
  if (typeof val === 'string') {
    const trimmed = val.trim().toLowerCase();
    if (trimmed === 'all') return [...ALL_GEN_IDS];
    const parts = trimmed.split(/[,\s]+/).map((p) => Number(p));
    const filtered = Array.from(new Set(parts.filter((n) => ALL_GEN_IDS.includes(n)))).sort(
      (a, b) => a - b
    );
    return filtered.length > 0 ? filtered : [...fallback];
  }
  if (Array.isArray(val)) {
    const filtered = Array.from(
      new Set(val.map((n) => Number(n)).filter((n) => ALL_GEN_IDS.includes(n)))
    ).sort((a, b) => a - b);
    return filtered.length > 0 ? filtered : [...fallback];
  }
  return [...fallback];
}

export function getGenerationForId(id) {
  const num = Number(id);
  for (const gen of POKEMON_GENERATIONS) {
    if (num >= gen.min && num <= gen.max) return gen.id;
  }
  return null;
}

export function isItemInEnabledGens(item, enabledGens) {
  if (!item || !Array.isArray(enabledGens) || enabledGens.length === 0) return true;
  const genId = getGenerationForId(item.id);
  if (genId == null) return true;
  return enabledGens.includes(genId);
}

export function normaliseRollCount(val, fallback = DEFAULT_ROLL_COUNT) {
  const num = Number(val);
  return VALID_ROLL_COUNTS.includes(num) ? num : fallback;
}

export function normaliseObsBannerText(val, fallback = DEFAULT_OBS_BANNER_TEXT) {
  if (val == null) return fallback;
  return String(val).replace(/[\r\n]+/g, ' ').trim().slice(0, MAX_BANNER_LENGTH);
}

export function normaliseObsTextColour(val, fallback = DEFAULT_OBS_TEXT_COLOUR) {
  if (val == null) return fallback;
  const s = String(val).trim();
  if (s === '') return '';
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : fallback;
}

export function normaliseObsBg(val, fallback = 'transparent') {
  if (typeof val !== 'string') return fallback;
  const key = val.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(OBS_BACKGROUNDS, key) ? key : fallback;
}

export function normaliseSpriteGen(val, fallback = 'default') {
  if (typeof val !== 'string') return fallback;
  const key = val.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(SPRITE_GENERATIONS, key) ? key : fallback;
}

/**
 * Parses a duration value in seconds (e.g. "4", "1.5s") or milliseconds (e.g. "4000")
 * into clamped milliseconds [0, MAX_SPIN_DURATION].
 */
export function parseDurationMs(val, fallback = DEFAULT_SPIN_DURATION) {
  if (val == null || val === '') return fallback;
  const raw = String(val).trim().toLowerCase();
  const isSecSuffix = raw.endsWith('s') && !raw.endsWith('ms');
  const num = Number(raw.replace(/m?s$/, ''));
  if (!Number.isFinite(num) || num < 0) return fallback;
  const ms = isSecSuffix || (num > 0 && num <= 30) ? Math.round(num * 1000) : Math.round(num);
  return Math.max(0, Math.min(MAX_SPIN_DURATION, ms));
}

export function parseSecondsInputToMs(rawVal, fallbackMs = DEFAULT_SPIN_DURATION) {
  if (rawVal == null || String(rawVal).trim() === '') return fallbackMs;
  const sec = Number(rawVal);
  if (!Number.isFinite(sec) || sec < 0) return fallbackMs;
  return Math.max(0, Math.min(MAX_SPIN_DURATION, Math.round(sec * 1000)));
}

export function formatSecondsValue(ms) {
  const sec = Math.max(0, Math.min(MAX_SPIN_DURATION / 1000, ms / 1000));
  return String(Number(sec.toFixed(2)));
}

/**
 * Single declarative schema for OBS overlay layout/display settings shared by
 * URL parsing, URL building, server patch extraction, and localStorage persistence.
 */
export const OBS_LAYOUT_FIELDS = Object.freeze([
  { key: 'obsScale', param: 'scale', explicitKey: 'scale', type: 'number', defaultValue: DEFAULT_OBS_SCALE, normalise: normaliseObsScale, includeInUrl: false },
  { key: 'obsWidth', param: 'width', explicitKey: 'width', type: 'number', defaultValue: DEFAULT_OBS_WIDTH, normalise: normaliseObsWidth },
  { key: 'obsItemScale', param: 'itemscale', explicitKey: 'itemScale', type: 'number', defaultValue: DEFAULT_OBS_ITEM_SCALE, normalise: normaliseObsItemScale },
  { key: 'obsRevealScale', param: 'revealscale', explicitKey: 'revealScale', type: 'number', defaultValue: DEFAULT_OBS_REVEAL_SCALE, normalise: normaliseObsRevealScale },
  { key: 'obsTransparentCards', param: 'transparentcards', explicitKey: 'transparentCards', type: 'boolean', defaultValue: DEFAULT_OBS_TRANSPARENT_CARDS },
  { key: 'obsBorderlessCards', param: 'borderless', explicitKey: 'borderlessCards', type: 'boolean', defaultValue: DEFAULT_OBS_BORDERLESS_CARDS },
  { key: 'obsHideDex', param: 'hidedex', explicitKey: 'hideDex', type: 'boolean', defaultValue: DEFAULT_OBS_HIDE_DEX },
  { key: 'obsHideName', param: 'hidename', explicitKey: 'hideName', type: 'boolean', defaultValue: DEFAULT_OBS_HIDE_NAME },
  { key: 'obsShowCounter', param: 'counter', explicitKey: 'showCounter', type: 'boolean', defaultValue: DEFAULT_OBS_SHOW_COUNTER },
  { key: 'obsHidePointer', param: 'hidepointer', explicitKey: 'hidePointer', type: 'boolean', defaultValue: DEFAULT_OBS_HIDE_POINTER },
  { key: 'obsAlign', param: 'align', explicitKey: 'align', type: 'string', defaultValue: DEFAULT_OBS_ALIGN, normalise: normaliseObsAlign },
  { key: 'obsBannerText', param: 'banner', explicitKey: 'bannerText', type: 'string', defaultValue: DEFAULT_OBS_BANNER_TEXT, normalise: normaliseObsBannerText },
  { key: 'obsTextColour', param: 'textcolour', explicitKey: 'textColour', type: 'string', defaultValue: DEFAULT_OBS_TEXT_COLOUR, normalise: normaliseObsTextColour },
  { key: 'obsAutoHideSec', param: 'autohide', explicitKey: 'autoHideSec', type: 'number', defaultValue: DEFAULT_OBS_AUTO_HIDE_SEC, normalise: normaliseObsAutoHideSec }
]);
