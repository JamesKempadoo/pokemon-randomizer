import {
  DEFAULT_OBS_ALIGN,
  DEFAULT_OBS_ITEM_SCALE,
  DEFAULT_OBS_REVEAL_SCALE,
  DEFAULT_OBS_SCALE,
  DEFAULT_OBS_TEXT_COLOUR,
  DEFAULT_OBS_WIDTH,
  OBS_ALIGNMENTS,
  OBS_BACKGROUNDS,
  normaliseObsAlign,
  normaliseObsAutoHideSec,
  normaliseObsBannerText,
  normaliseObsBg,
  normaliseObsItemScale,
  normaliseObsRevealScale,
  normaliseObsScale,
  normaliseObsTextColour,
  normaliseObsWidth
} from '../core/config.js';
import { copyTextToClipboard } from '../core/format.js';
import { buildDockUrl, buildObsUrl } from '../core/settings.js';
import { postSettings, saveObsBgLocal, saveObsLayoutLocal } from '../core/storage.js';

const OBS_DISPLAY_TOGGLES = Object.freeze([
  {
    key: 'obsTransparentCards',
    domKey: 'obsTransparentCardsToggle',
    bodyClass: 'obs-cards-transparent',
    onMsg: 'OBS card backgrounds set to transparent.',
    offMsg: 'OBS card backgrounds restored to solid.'
  },
  {
    key: 'obsBorderlessCards',
    domKey: 'obsBorderlessCardsToggle',
    bodyClass: 'obs-cards-borderless',
    onMsg: 'OBS card borders hidden (floating mode).',
    offMsg: 'OBS card borders restored.'
  },
  {
    key: 'obsHideDex',
    domKey: 'obsHideDexToggle',
    bodyClass: 'obs-hide-dex',
    onMsg: 'Hid Dex numbers (#001) on OBS overlay.',
    offMsg: 'Showing Dex numbers on OBS overlay.'
  },
  {
    key: 'obsHideName',
    domKey: 'obsHideNameToggle',
    bodyClass: 'obs-hide-name',
    onMsg: 'Hid Pokémon names on OBS overlay (sprite-only).',
    offMsg: 'Showing Pokémon names on OBS overlay.'
  },
  {
    key: 'obsHidePointer',
    domKey: 'obsHidePointerToggle',
    bodyClass: 'obs-hide-pointer',
    onMsg: 'Hid roulette centre pointer on OBS overlay.',
    offMsg: 'Showing roulette centre pointer on OBS overlay.'
  },
  {
    key: 'obsShowCounter',
    domKey: 'obsShowCounterToggle',
    bodyClass: null,
    onMsg: 'Showing remaining pool counter on OBS overlay.',
    offMsg: 'Hid remaining pool counter on OBS overlay.'
  }
]);

const OBS_SLIDERS = Object.freeze([
  {
    key: 'obsScale',
    inputKey: 'obsScaleInput',
    valueKey: 'obsScaleValue',
    normalise: normaliseObsScale,
    format: (v) => `${Math.round(v * 100)}%`,
    status: (v) => `OBS overlay scale set to ${Math.round(v * 100)}%.`
  },
  {
    key: 'obsWidth',
    inputKey: 'obsWidthInput',
    valueKey: 'obsWidthValue',
    normalise: normaliseObsWidth,
    format: (v) => `${v}px`,
    status: (v) => `OBS reel width set to ${v}px.`
  },
  {
    key: 'obsItemScale',
    inputKey: 'obsItemScaleInput',
    valueKey: 'obsItemScaleValue',
    normalise: normaliseObsItemScale,
    format: (v) => `${Math.round(v * 100)}%`,
    status: (v) => `OBS card size set to ${Math.round(v * 100)}%.`
  },
  {
    key: 'obsRevealScale',
    inputKey: 'obsRevealScaleInput',
    valueKey: 'obsRevealScaleValue',
    normalise: normaliseObsRevealScale,
    format: (v) => `${Math.round(v * 100)}%`,
    status: (v) => `OBS reveal size set to ${Math.round(v * 100)}%.`
  }
]);

function syncInputIfIdle(inputEl, value, skipIfActive) {
  if (inputEl && (!skipIfActive || document.activeElement !== inputEl)) {
    inputEl.value = String(value);
  }
}

/**
 * Owns OBS-specific display/layout settings (background, alignment, sizing sliders,
 * display toggles, banner text, text colour, auto-hide, visibility, and URL builders).
 */
export function createObsControlsController({ dom, state, isObsMode, stage, setStatus }) {
  let layoutSyncTimer = null;
  let bannerSyncTimer = null;
  let colourSyncTimer = null;

  function syncObsOverlayLink() {
    if (dom.openObsBtn && dom.openObsBtn.tagName === 'A') {
      dom.openObsBtn.href = buildObsUrl(state);
    }
  }

  function applyObsBackground(bg, { persistLocal = true } = {}) {
    const normalised = normaliseObsBg(bg, 'transparent');
    state.obsBg = normalised;
    if (dom.obsBgSelect) dom.obsBgSelect.value = normalised;
    if (isObsMode) {
      const cls = `bg-${normalised}`;
      document.documentElement.classList.remove('bg-transparent', 'bg-green', 'bg-dark');
      document.body.classList.remove('bg-transparent', 'bg-green', 'bg-dark');
      document.documentElement.classList.add(cls);
      document.body.classList.add(cls);
    }
    if (persistLocal && !isObsMode) saveObsBgLocal(normalised);
    syncObsOverlayLink();
  }

  function isDefaultObsLayout() {
    return (
      state.obsScale === DEFAULT_OBS_SCALE &&
      state.obsWidth === DEFAULT_OBS_WIDTH &&
      state.obsItemScale === DEFAULT_OBS_ITEM_SCALE &&
      state.obsRevealScale === DEFAULT_OBS_REVEAL_SCALE
    );
  }

  function applyObsLayout(
    patch = {},
    { persistLocal = true, skipActiveInputs = false, preserveActiveInput = false } = {}
  ) {
    for (const slider of OBS_SLIDERS) {
      const inputEl = dom[slider.inputKey];
      if (patch[slider.key] != null && (!skipActiveInputs || document.activeElement !== inputEl)) {
        state[slider.key] = slider.normalise(patch[slider.key], state[slider.key]);
      }
      syncInputIfIdle(inputEl, state[slider.key], skipActiveInputs);
      const valEl = dom[slider.valueKey];
      if (valEl) valEl.textContent = slider.format(state[slider.key]);
    }

    for (const toggle of OBS_DISPLAY_TOGGLES) {
      if (typeof patch[toggle.key] === 'boolean') {
        state[toggle.key] = patch[toggle.key];
      }
      const el = dom[toggle.domKey];
      if (el) el.checked = Boolean(state[toggle.key]);
    }

    if (typeof patch.obsAlign === 'string') {
      state.obsAlign = normaliseObsAlign(patch.obsAlign, state.obsAlign);
    }
    if (dom.obsAlignSelect) dom.obsAlignSelect.value = state.obsAlign || DEFAULT_OBS_ALIGN;

    if (
      typeof patch.obsBannerText === 'string' &&
      (!skipActiveInputs || document.activeElement !== dom.obsBannerInput)
    ) {
      state.obsBannerText = normaliseObsBannerText(patch.obsBannerText, state.obsBannerText);
    }
    syncInputIfIdle(
      dom.obsBannerInput,
      state.obsBannerText || '',
      skipActiveInputs || preserveActiveInput
    );

    if (
      typeof patch.obsTextColour === 'string' &&
      (!skipActiveInputs || document.activeElement !== dom.obsTextColourInput)
    ) {
      state.obsTextColour = normaliseObsTextColour(patch.obsTextColour, state.obsTextColour);
    }
    if (dom.obsTextColourInput && (!skipActiveInputs || document.activeElement !== dom.obsTextColourInput)) {
      dom.obsTextColourInput.value = state.obsTextColour || '#fffdf6';
    }
    if (dom.resetObsTextColourBtn) {
      dom.resetObsTextColourBtn.disabled = !state.obsTextColour;
    }

    if (
      patch.obsAutoHideSec != null &&
      (!skipActiveInputs || document.activeElement !== dom.obsAutoHideInput)
    ) {
      state.obsAutoHideSec = normaliseObsAutoHideSec(patch.obsAutoHideSec, state.obsAutoHideSec);
    }
    const autoHideEnabled = state.obsAutoHideSec > 0;
    if (autoHideEnabled) state.lastAutoHideSec = state.obsAutoHideSec;
    if (dom.obsAutoHideToggle) dom.obsAutoHideToggle.checked = autoHideEnabled;
    if (dom.obsAutoHideSecondsWrap) {
      dom.obsAutoHideSecondsWrap.classList.toggle('hidden', !autoHideEnabled);
    }
    syncInputIfIdle(
      dom.obsAutoHideInput,
      autoHideEnabled ? state.obsAutoHideSec : state.lastAutoHideSec,
      skipActiveInputs
    );

    if (dom.resetObsLayoutBtn) {
      dom.resetObsLayoutBtn.disabled = isDefaultObsLayout();
    }

    if (isObsMode) {
      for (const toggle of OBS_DISPLAY_TOGGLES) {
        if (toggle.bodyClass) {
          document.body.classList.toggle(toggle.bodyClass, Boolean(state[toggle.key]));
        }
      }
      document.body.classList.toggle('obs-align-top', state.obsAlign === 'top');
      document.body.classList.toggle('obs-align-bottom', state.obsAlign === 'bottom');
      const hasCustomColour = Boolean(state.obsTextColour);
      document.body.classList.toggle('obs-custom-text-colour', hasCustomColour);
      if (hasCustomColour) {
        document.documentElement.style.setProperty('--obs-text-colour', state.obsTextColour);
      } else {
        document.documentElement.style.removeProperty('--obs-text-colour');
      }
      if (dom.obsBanner) {
        const text = state.obsBannerText || '';
        dom.obsBanner.textContent = text;
        dom.obsBanner.classList.toggle('hidden', !text);
      }
      if (dom.obsCounterPill) {
        dom.obsCounterPill.classList.toggle('hidden', !state.obsShowCounter);
      }
      if (dom.roulettePointers) {
        const hidePtr = Boolean(state.obsHidePointer);
        dom.roulettePointers.forEach((el) => el.classList.toggle('hidden', hidePtr));
      }
      if (state.obsAutoHideSec <= 0) stage.cancelAutoHide();
      stage.applyObsLayout();
    }

    if (persistLocal && !isObsMode) {
      saveObsLayoutLocal(state);
    }
    syncObsOverlayLink();
  }

  function applyObsVisibility(hidden) {
    state.obsHidden = Boolean(hidden);
    if (isObsMode) {
      if (!state.obsHidden) stage.cancelAutoHide();
      document.body.classList.toggle('obs-hidden', state.obsHidden);
    }
    if (dom.obsVisibilityBtn) {
      dom.obsVisibilityBtn.textContent = state.obsHidden ? 'Show OBS' : 'Hide OBS';
      dom.obsVisibilityBtn.classList.toggle('btn-obs-hidden', state.obsHidden);
    }
  }

  function scheduleLayoutPost(immediate = false) {
    const send = () => {
      layoutSyncTimer = null;
      postSettings({
        obsScale: state.obsScale,
        obsWidth: state.obsWidth,
        obsItemScale: state.obsItemScale,
        obsRevealScale: state.obsRevealScale
      });
    };
    if (immediate) {
      if (layoutSyncTimer) clearTimeout(layoutSyncTimer);
      send();
      return;
    }
    if (!layoutSyncTimer) layoutSyncTimer = setTimeout(send, 60);
  }

  function scheduleColourPost(immediate = false) {
    const send = () => {
      colourSyncTimer = null;
      postSettings({ obsTextColour: state.obsTextColour });
    };
    if (immediate) {
      if (colourSyncTimer) clearTimeout(colourSyncTimer);
      send();
      return;
    }
    if (!colourSyncTimer) colourSyncTimer = setTimeout(send, 80);
  }

  function bindEvents() {
    if (dom.obsBannerInput) {
      const pushBanner = () => {
        bannerSyncTimer = null;
        postSettings({ obsBannerText: state.obsBannerText });
      };
      dom.obsBannerInput.addEventListener('input', () => {
        applyObsLayout({ obsBannerText: dom.obsBannerInput.value }, { preserveActiveInput: true });
        if (bannerSyncTimer) clearTimeout(bannerSyncTimer);
        bannerSyncTimer = setTimeout(pushBanner, 220);
      });
      dom.obsBannerInput.addEventListener('change', () => {
        applyObsLayout({ obsBannerText: dom.obsBannerInput.value });
        if (bannerSyncTimer) clearTimeout(bannerSyncTimer);
        pushBanner();
        setStatus(
          state.obsBannerText
            ? `OBS banner set to "${state.obsBannerText}".`
            : 'OBS banner cleared.'
        );
      });
    }

    if (dom.obsTextColourInput) {
      dom.obsTextColourInput.addEventListener('input', () => {
        const colour = normaliseObsTextColour(dom.obsTextColourInput.value, DEFAULT_OBS_TEXT_COLOUR);
        applyObsLayout({ obsTextColour: colour });
        scheduleColourPost(false);
      });
      dom.obsTextColourInput.addEventListener('change', () => {
        const colour = normaliseObsTextColour(dom.obsTextColourInput.value, DEFAULT_OBS_TEXT_COLOUR);
        applyObsLayout({ obsTextColour: colour });
        scheduleColourPost(true);
        setStatus(`OBS text colour set to ${colour}.`);
      });
    }

    if (dom.resetObsTextColourBtn) {
      dom.resetObsTextColourBtn.addEventListener('click', () => {
        applyObsLayout({ obsTextColour: DEFAULT_OBS_TEXT_COLOUR });
        scheduleColourPost(true);
        setStatus('OBS text colour reset to default.');
      });
    }

    if (dom.obsBgSelect) {
      dom.obsBgSelect.addEventListener('change', () => {
        const bg = normaliseObsBg(dom.obsBgSelect.value, 'transparent');
        applyObsBackground(bg);
        postSettings({ obsBg: bg });
        setStatus(`OBS layer background: ${OBS_BACKGROUNDS[bg] || bg}`);
      });
    }

    if (dom.obsAlignSelect) {
      dom.obsAlignSelect.addEventListener('change', () => {
        const align = normaliseObsAlign(dom.obsAlignSelect.value, DEFAULT_OBS_ALIGN);
        applyObsLayout({ obsAlign: align });
        postSettings({ obsAlign: align });
        setStatus(`OBS overlay alignment: ${OBS_ALIGNMENTS[align] || align}.`);
      });
    }

    for (const toggle of OBS_DISPLAY_TOGGLES) {
      const el = dom[toggle.domKey];
      if (!el) continue;
      el.addEventListener('change', () => {
        const enabled = el.checked;
        applyObsLayout({ [toggle.key]: enabled });
        postSettings({ [toggle.key]: enabled });
        setStatus(enabled ? toggle.onMsg : toggle.offMsg);
      });
    }

    if (dom.obsAutoHideToggle) {
      dom.obsAutoHideToggle.addEventListener('change', () => {
        const enabled = dom.obsAutoHideToggle.checked;
        const nextSec = enabled ? Math.max(0.5, state.lastAutoHideSec || 5) : 0;
        applyObsLayout({ obsAutoHideSec: nextSec });
        postSettings({ obsAutoHideSec: nextSec });
        setStatus(
          enabled
            ? `OBS overlay auto-hide enabled (${nextSec}s after reveal).`
            : 'OBS overlay auto-hide turned off (stays visible).'
        );
      });
    }

    if (dom.obsAutoHideInput) {
      dom.obsAutoHideInput.addEventListener('input', () => {
        const raw = dom.obsAutoHideInput.value.trim();
        if (raw !== '') {
          const sec = normaliseObsAutoHideSec(raw, state.lastAutoHideSec || 5);
          state.obsAutoHideSec = sec;
          if (sec > 0) state.lastAutoHideSec = sec;
        }
      });
      dom.obsAutoHideInput.addEventListener('change', () => {
        const sec = normaliseObsAutoHideSec(dom.obsAutoHideInput.value, state.lastAutoHideSec || 5);
        applyObsLayout({ obsAutoHideSec: sec });
        postSettings({ obsAutoHideSec: sec });
        setStatus(
          sec > 0
            ? `OBS overlay will auto-hide ${sec}s after each reveal.`
            : 'OBS overlay auto-hide turned off (stays visible).'
        );
      });
    }

    for (const slider of OBS_SLIDERS) {
      const inputEl = dom[slider.inputKey];
      if (!inputEl) continue;
      inputEl.addEventListener('input', () => {
        applyObsLayout({ [slider.key]: Number(inputEl.value) });
        scheduleLayoutPost(false);
      });
      inputEl.addEventListener('change', () => {
        applyObsLayout({ [slider.key]: Number(inputEl.value) });
        scheduleLayoutPost(true);
        setStatus(slider.status(state[slider.key]));
      });
    }

    if (dom.resetObsLayoutBtn) {
      dom.resetObsLayoutBtn.addEventListener('click', () => {
        applyObsLayout({
          obsScale: DEFAULT_OBS_SCALE,
          obsWidth: DEFAULT_OBS_WIDTH,
          obsItemScale: DEFAULT_OBS_ITEM_SCALE,
          obsRevealScale: DEFAULT_OBS_REVEAL_SCALE
        });
        scheduleLayoutPost(true);
        setStatus('OBS overlay size and scale reset to defaults.');
      });
    }

    const copyUrl = async (url, label) => {
      const copied = await copyTextToClipboard(url);
      setStatus(copied ? `Copied ${label}: ${url}` : `${label}: ${url}`);
    };
    if (dom.copyObsUrlBtn) {
      dom.copyObsUrlBtn.addEventListener('click', () => copyUrl(buildObsUrl(state), 'OBS URL'));
    }
    if (dom.copyDockUrlBtn) {
      dom.copyDockUrlBtn.addEventListener('click', () => copyUrl(buildDockUrl(), 'OBS Dock URL'));
    }
    if (dom.openObsBtn) {
      syncObsOverlayLink();
      dom.openObsBtn.addEventListener('pointerdown', syncObsOverlayLink);
      dom.openObsBtn.addEventListener('focus', syncObsOverlayLink);
    }
  }

  function flushPendingSync() {
    if (layoutSyncTimer) {
      clearTimeout(layoutSyncTimer);
      layoutSyncTimer = null;
    }
    if (bannerSyncTimer) {
      clearTimeout(bannerSyncTimer);
      bannerSyncTimer = null;
    }
    if (colourSyncTimer) {
      clearTimeout(colourSyncTimer);
      colourSyncTimer = null;
    }
  }

  return {
    syncObsOverlayLink,
    applyObsBackground,
    applyObsLayout,
    applyObsVisibility,
    bindEvents,
    flushPendingSync
  };
}
