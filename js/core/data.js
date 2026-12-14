import { MAX_OBJECT_URL_CACHE, TYPE_COLOURS } from './config.js';
import { formatDexId } from './format.js';

export function randomInt(max) {
  if (max <= 1) return 0;
  const array = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  let value;
  do {
    crypto.getRandomValues(array);
    value = array[0];
  } while (value >= limit);
  return value % max;
}

export function formatNameFromFilename(filename) {
  const baseName = String(filename || '')
    .split(/[\\/]/)
    .pop()
    .replace(/\.[^.]+$/, '');
  const cleaned = baseName
    .replace(/^\d+[\s._-]*/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const text = cleaned || baseName || 'Unknown';
  return text.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function extractFilename(pathOrUrl, fallbackName) {
  if (!pathOrUrl) return `${fallbackName || 'image'}.png`;
  try {
    const clean = String(pathOrUrl).split('?')[0].split('#')[0];
    const segment = clean.split(/[\\/]/).pop();
    return segment || `${fallbackName || 'image'}.png`;
  } catch {
    return `${fallbackName || 'image'}.png`;
  }
}

export function buildSvgPlaceholder(item) {
  const label = String(item.name || 'Pokemon').replace(/[<>&"']/g, '');
  const dex = item.id ? formatDexId(item.id) : '';
  const accent = TYPE_COLOURS[item.type] || '#c92632';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
    <rect x="4" y="4" width="88" height="88" rx="6" fill="#f3efe0" stroke="#161314" stroke-width="3"/>
    <rect x="4" y="4" width="88" height="10" fill="${accent}"/>
    <text x="48" y="42" text-anchor="middle" fill="#585249" font-family="VT323, monospace" font-size="16">${dex}</text>
    <text x="48" y="68" text-anchor="middle" fill="#161314" font-family="VT323, monospace" font-size="15">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function normaliseItem(raw, index) {
  if (typeof raw === 'string') {
    const filename = extractFilename(raw, `image-${index + 1}`);
    return {
      key: `item-${index}-${filename}`,
      id: index + 1,
      name: formatNameFromFilename(filename),
      type: '',
      filename,
      image: raw,
      fallbackUrl: '',
      file: null
    };
  }

  const image = raw.image || raw.src || raw.url || raw.path || '';
  const fallbackUrl = raw.fallbackUrl || raw.remoteUrl || '';
  const filename = raw.filename || extractFilename(image || fallbackUrl, raw.name || `image-${index + 1}`);
  const name = raw.name || formatNameFromFilename(filename);
  const id = raw.id != null ? Number(raw.id) : index + 1;

  return {
    key: `item-${id}-${filename}-${index}`,
    id: Number.isFinite(id) ? id : index + 1,
    name,
    type: raw.type || '',
    legendary: Boolean(raw.legendary),
    mythical: Boolean(raw.mythical),
    filename,
    image,
    fallbackUrl,
    file: raw.file || null
  };
}

/**
 * Accepts a JSON array, wrapped array ({ pokemon | items | images }), or a keyed object
 * (such as { "001": { name: "Bulbasaur", ... } }), returning a sorted array of entries.
 */
export function extractEntriesFromJson(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (!parsed || typeof parsed !== 'object') return null;

  if (Array.isArray(parsed.pokemon)) return parsed.pokemon;
  if (Array.isArray(parsed.items)) return parsed.items;
  if (Array.isArray(parsed.images)) return parsed.images;

  const entries = Object.entries(parsed)
    .filter(([, value]) => typeof value === 'string' || (value && typeof value === 'object' && !Array.isArray(value)))
    .map(([key, value]) => {
      const numericId = /^\d+$/.test(key) ? Number(key) : null;
      if (typeof value === 'string') {
        return {
          id: numericId,
          name: numericId == null ? key : undefined,
          image: value
        };
      }
      return {
        ...value,
        id: value.id != null ? value.id : numericId,
        name: value.name || (numericId == null ? key : undefined)
      };
    });

  if (entries.length === 0) return null;

  if (entries.every((e) => e.id != null && Number.isFinite(Number(e.id)))) {
    entries.sort((a, b) => Number(a.id) - Number(b.id));
  }
  return entries;
}

/** Bounded LRU ObjectURL cache so large local image folders stay low-RAM. */
export function createObjectUrlCache(getPinnedKey) {
  const cache = new Map();

  function get(item) {
    if (!item.file) return '';
    if (cache.has(item.key)) {
      const existing = cache.get(item.key);
      cache.delete(item.key);
      cache.set(item.key, existing);
      return existing;
    }

    const url = URL.createObjectURL(item.file);
    cache.set(item.key, url);

    if (cache.size > MAX_OBJECT_URL_CACHE) {
      const pinned = getPinnedKey();
      for (const [oldKey, oldUrl] of cache) {
        if (oldKey === pinned) continue;
        URL.revokeObjectURL(oldUrl);
        cache.delete(oldKey);
        if (cache.size <= MAX_OBJECT_URL_CACHE) break;
      }
    }
    return url;
  }

  function clear() {
    for (const url of cache.values()) {
      URL.revokeObjectURL(url);
    }
    cache.clear();
  }

  return { get, clear };
}
