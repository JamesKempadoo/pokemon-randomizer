/**
 * Shared formatting, clipboard, and status badge helpers used across UI controllers.
 */

export function formatDexId(id) {
  return `#${String(id).padStart(3, '0')}`;
}

export function formatPokemonLabel(item, shiny = false) {
  const dex = item && item.id != null ? `${formatDexId(item.id)} ` : '';
  const star = shiny ? '★ ' : '';
  const name = item ? item.name : '';
  return `${dex}${star}${name}`.trim();
}

export async function copyTextToClipboard(text) {
  if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function renderOverlayStatusBadge(el, count) {
  if (!el) return;
  const n = Number(count) || 0;
  el.textContent = `${n} OBS`;
  el.classList.toggle('connected', n === 1);
  el.classList.toggle('multi-warning', n > 1);
  el.title =
    n > 1
      ? `${n} OBS overlay instances open — triggering a spin will roll all of them`
      : n === 1
        ? '1 OBS overlay connected'
        : 'No OBS overlay connected';
}
