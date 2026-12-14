import { POKEAPI_SPRITE_BASE, SPRITE_GENERATIONS } from '../core/config.js';
import { buildSvgPlaceholder } from '../core/data.js';

const missingLocalPaths = new Set();

function canUseLocalImage(item, state) {
  if (!item.image || missingLocalPaths.has(item.image)) return false;
  if (state.isCustomSource) return true;
  if (!state.preferLocalImages) return false;
  const maxLocalId = state.localImageMaxId ?? Infinity;
  return !Number.isFinite(item.id) || item.id <= maxLocalId;
}

export function resolveImageSrc(item, state, objectUrlCache, { shiny } = {}) {
  if (item.file) return objectUrlCache.get(item);
  const wantShiny = typeof shiny === 'boolean' ? shiny : state.shinyMode === 'always';
  if (!state.isCustomSource && Number.isFinite(item.id)) {
    const genCfg = SPRITE_GENERATIONS[state.spriteGen];
    if (wantShiny) {
      if (genCfg && genCfg.buildShinyUrl) {
        return genCfg.buildShinyUrl(item.id);
      }
      return `${POKEAPI_SPRITE_BASE}/shiny/${item.id}.png`;
    }
    if (genCfg && genCfg.buildUrl) {
      return genCfg.buildUrl(item.id);
    }
  }
  if (canUseLocalImage(item, state)) return item.image;
  if (item.fallbackUrl) return item.fallbackUrl;
  if (item.image) return item.image;
  return buildSvgPlaceholder(item);
}

function buildFallbackCandidates(item, state, objectUrlCache, wantShiny) {
  const primary = resolveImageSrc(item, state, objectUrlCache, { shiny: wantShiny });
  const candidates = [primary];
  if (!item.file) {
    if (wantShiny && !state.isCustomSource && Number.isFinite(item.id)) {
      const genericShiny = `${POKEAPI_SPRITE_BASE}/shiny/${item.id}.png`;
      if (!candidates.includes(genericShiny)) candidates.push(genericShiny);
    }
    const defaultFallback = canUseLocalImage(item, state)
      ? item.image
      : item.fallbackUrl || item.image;
    if (defaultFallback && !candidates.includes(defaultFallback)) {
      candidates.push(defaultFallback);
    }
    if (item.fallbackUrl && !candidates.includes(item.fallbackUrl)) {
      candidates.push(item.fallbackUrl);
    }
    if (item.image && !missingLocalPaths.has(item.image) && !candidates.includes(item.image)) {
      candidates.push(item.image);
    }
  }
  return candidates;
}

/**
 * Binds an item's sprite to an <img> element without ever showing a stale sprite
 * from a previously recycled Pokémon while the new image loads.
 */
export function bindImageWithFallback(imgEl, item, state, objectUrlCache, { shiny } = {}) {
  const wantShiny = typeof shiny === 'boolean' ? shiny : state.shinyMode === 'always';
  const candidates = buildFallbackCandidates(item, state, objectUrlCache, wantShiny);
  const primary = candidates[0];

  const genCfg = !state.isCustomSource ? SPRITE_GENERATIONS[state.spriteGen] : null;
  const usePixel = genCfg ? genCfg.pixel : state.isPixelSprite;

  imgEl.classList.toggle('sprite-crisp', usePixel);
  imgEl.dataset.expectedSrc = primary;

  let nextIdx = 1;

  imgEl.onload = () => {
    if (imgEl.dataset.expectedSrc === imgEl.getAttribute('src')) {
      imgEl.style.opacity = '1';
    }
  };

  imgEl.onerror = () => {
    const failedUrl = imgEl.dataset.expectedSrc;
    if (failedUrl && item.image && failedUrl === item.image) {
      missingLocalPaths.add(item.image);
    }
    if (nextIdx < candidates.length) {
      const nextUrl = candidates[nextIdx++];
      imgEl.dataset.expectedSrc = nextUrl;
      imgEl.src = nextUrl;
    } else {
      imgEl.onerror = null;
      const placeholder = buildSvgPlaceholder(item);
      imgEl.dataset.expectedSrc = placeholder;
      imgEl.src = placeholder;
    }
  };

  if (imgEl.getAttribute('src') !== primary) {
    imgEl.style.opacity = '0';
    imgEl.src = primary;
    if (imgEl.complete && imgEl.naturalWidth > 0) {
      imgEl.style.opacity = '1';
    }
  } else if (imgEl.complete && imgEl.naturalWidth > 0) {
    imgEl.style.opacity = '1';
  }
}

export function probeImage(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(false);
      return;
    }
    const img = new Image();
    const timer = setTimeout(() => resolve(false), 1200);
    img.onload = () => {
      clearTimeout(timer);
      resolve(true);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    img.src = url;
  });
}

export function preloadSingle(item, state, objectUrlCache, timeoutMs = 450, { shiny } = {}) {
  const wantShiny = typeof shiny === 'boolean' ? shiny : state.shinyMode === 'always';
  const candidates = buildFallbackCandidates(item, state, objectUrlCache, wantShiny);
  let idx = 0;

  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(resolve, timeoutMs);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    img.onload = done;
    img.onerror = () => {
      const failed = candidates[idx];
      if (failed && item.image && failed === item.image) {
        missingLocalPaths.add(item.image);
      }
      idx++;
      if (idx < candidates.length) {
        img.src = candidates[idx];
      } else {
        done();
      }
    };
    img.src = candidates[0];
  });
}

export function preloadStripSprites(items, state, objectUrlCache, awaitCount = 12) {
  const seen = new Set();
  const unique = [];
  for (const item of items) {
    if (!item || seen.has(item.key)) continue;
    seen.add(item.key);
    unique.push(item);
  }
  const immediate = unique
    .slice(0, awaitCount)
    .map((item) => preloadSingle(item, state, objectUrlCache, 350));

  for (let i = awaitCount; i < unique.length; i++) {
    const img = new Image();
    img.src = resolveImageSrc(unique[i], state, objectUrlCache);
  }
  return Promise.all(immediate);
}
