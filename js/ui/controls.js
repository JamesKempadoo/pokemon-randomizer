import {
  ALL_GEN_IDS,
  DEFAULT_ENABLED_GENS,
  DEFAULT_ROLL_COUNT,
  DEFAULT_SHINY_MODE,
  DEFAULT_SPIN_DURATION,
  OBS_ALIGNMENTS,
  OBS_BACKGROUNDS,
  POKEMON_GENERATIONS,
  SPRITE_GENERATIONS,
  formatSecondsValue,
  normaliseEnabledGens,
  normaliseRollCount,
  normaliseShinyMode,
  normaliseShinyOdds,
  normaliseSpriteGen,
  parseDurationMs,
  parseSecondsInputToMs
} from '../core/config.js';
import { extractGensPatch, extractLayoutPatch, extractShinyPatch } from '../core/settings.js';
import {
  loadDurationLocal,
  loadEnabledGensLocal,
  loadExcludeLegendariesLocal,
  loadExcludeMythicalsLocal,
  loadModeLocal,
  loadNoRepeatsLocal,
  loadObsBgLocal,
  loadObsHiddenLocal,
  loadObsLayoutLocal,
  loadRollCountLocal,
  loadShinyLocal,
  loadSpriteGenLocal,
  postSettings,
  saveDurationLocal,
  saveEnabledGensLocal,
  saveExcludeLegendariesLocal,
  saveExcludeMythicalsLocal,
  saveNoRepeatsLocal,
  saveRollCountLocal,
  saveShinyLocal,
  saveSpriteGenLocal
} from '../core/storage.js';
import { createHistoryController } from './history.js';
import { createObsControlsController } from './obs-controls.js';

function populateSelectOptions(selectEl, entries) {
  if (!selectEl) return;
  selectEl.innerHTML = '';
  for (const [value, label] of entries) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    selectEl.appendChild(opt);
  }
}

function syncInputIfIdle(inputEl, value, skipIfActive) {
  if (inputEl && (!skipIfActive || document.activeElement !== inputEl)) {
    inputEl.value = String(value);
  }
}

/**
 * Coordinates stage/pool settings (generations, legendary filter, roll count, spin timing,
 * sprite style, shiny mode), delegates OBS layout controls to obs-controls.js and recent
 * picks to history.js, and handles unified hydration from server state or localStorage.
 */
export function createControlsController({
  dom,
  state,
  isObsMode,
  explicit,
  stage,
  objectUrlCache,
  setStatus
}) {
  let onGensChangedCb = null;

  populateSelectOptions(
    dom.spriteGenSelect,
    Object.entries(SPRITE_GENERATIONS).map(([k, cfg]) => [k, cfg.label])
  );
  populateSelectOptions(
    dom.dockGenSelect,
    Object.entries(SPRITE_GENERATIONS).map(([k, cfg]) => [k, cfg.dockLabel || cfg.label])
  );
  populateSelectOptions(dom.obsBgSelect, Object.entries(OBS_BACKGROUNDS));
  populateSelectOptions(dom.obsAlignSelect, Object.entries(OBS_ALIGNMENTS));

  const obs = createObsControlsController({ dom, state, isObsMode, stage, setStatus });
  const history = createHistoryController({
    dom,
    state,
    isObsMode,
    stage,
    objectUrlCache,
    setStatus
  });

  const genPillButtons = new Map();
  if (dom.genPills) {
    dom.genPills.innerHTML = '';
    for (const gen of POKEMON_GENERATIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gen-pill';
      btn.textContent = gen.label;
      btn.title = gen.name;
      btn.dataset.genId = String(gen.id);
      btn.addEventListener('click', () => {
        const current = new Set(state.enabledGens || DEFAULT_ENABLED_GENS);
        if (current.has(gen.id)) {
          if (current.size <= 1) {
            setStatus('Keep at least one generation enabled.');
            return;
          }
          current.delete(gen.id);
        } else {
          current.add(gen.id);
        }
        const next = normaliseEnabledGens(Array.from(current), DEFAULT_ENABLED_GENS);
        applyEnabledGens(next, { notifyServer: true, refresh: true });
        setStatus(`Active generations: Gen ${next.join(', ')}.`);
      });
      dom.genPills.appendChild(btn);
      genPillButtons.set(gen.id, btn);
    }
  }

  function renderGenPills() {
    const activeSet = new Set(state.enabledGens || DEFAULT_ENABLED_GENS);
    for (const [id, btn] of genPillButtons.entries()) {
      const active = activeSet.has(id);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (dom.genAllBtn) {
      const allActive = ALL_GEN_IDS.every((id) => activeSet.has(id));
      dom.genAllBtn.textContent = allActive ? 'Gen 1 Only' : 'All';
      dom.genAllBtn.title = allActive
        ? 'Switch back to Gen 1 (#001–#151) only'
        : 'Enable all 9 generations (#001–#1025)';
    }
  }

  function applyEnabledGens(gens, { persistLocal = true, refresh = true, notifyServer = false } = {}) {
    const next = normaliseEnabledGens(gens, DEFAULT_ENABLED_GENS);
    const changed = JSON.stringify(state.enabledGens) !== JSON.stringify(next);
    state.enabledGens = next;
    renderGenPills();
    if (persistLocal && !isObsMode) saveEnabledGensLocal(next);
    if (notifyServer && !state.isCustomSource) postSettings({ enabledGens: next });
    if (refresh && changed && onGensChangedCb) onGensChangedCb();
    obs.syncObsOverlayLink();
  }

  function applyExcludeLegendaries(
    flag,
    { persistLocal = true, refresh = true, notifyServer = false } = {}
  ) {
    const next = Boolean(flag);
    const changed = state.excludeLegendaries !== next;
    state.excludeLegendaries = next;
    if (dom.excludeLegendariesToggle) dom.excludeLegendariesToggle.checked = next;
    if (persistLocal && !isObsMode) saveExcludeLegendariesLocal(next);
    if (notifyServer && !state.isCustomSource) postSettings({ excludeLegendaries: next });
    if (refresh && changed && onGensChangedCb) onGensChangedCb();
    obs.syncObsOverlayLink();
  }

  function applyExcludeMythicals(
    flag,
    { persistLocal = true, refresh = true, notifyServer = false } = {}
  ) {
    const next = Boolean(flag);
    const changed = state.excludeMythicals !== next;
    state.excludeMythicals = next;
    if (dom.excludeMythicalsToggle) dom.excludeMythicalsToggle.checked = next;
    if (persistLocal && !isObsMode) saveExcludeMythicalsLocal(next);
    if (notifyServer && !state.isCustomSource) postSettings({ excludeMythicals: next });
    if (refresh && changed && onGensChangedCb) onGensChangedCb();
    obs.syncObsOverlayLink();
  }

  function applyRollCount(count, { persistLocal = true } = {}) {
    state.rollCount = normaliseRollCount(count, DEFAULT_ROLL_COUNT);
    if (dom.rollCountSelect) dom.rollCountSelect.value = String(state.rollCount);
    if (dom.spinBtnLabel && !state.isSpinning) {
      dom.spinBtnLabel.textContent =
        state.rollCount > 1 ? `Roll ${state.rollCount} Pokémon` : 'Pick Random Pokémon';
    }
    if (persistLocal && !isObsMode) saveRollCountLocal(state.rollCount);
    obs.syncObsOverlayLink();
  }

  function updateNoRepeatsPill() {
    if (!dom.obsNoRepeatsPill) return;
    const on = dom.noRepeatsToggle.checked;
    dom.obsNoRepeatsPill.textContent = on ? 'No Repeats: ON' : 'No Repeats: OFF';
    dom.obsNoRepeatsPill.classList.toggle('is-off', !on);
  }

  function applySpinDuration(ms, { persistLocal = true, forceInputSync = false } = {}) {
    state.spinDuration = parseDurationMs(ms, DEFAULT_SPIN_DURATION);
    const formatted = formatSecondsValue(state.spinDuration);
    syncInputIfIdle(dom.spinDurationInput, formatted, !forceInputSync);
    syncInputIfIdle(dom.dockDurationInput, formatted, !forceInputSync);
    if (persistLocal) saveDurationLocal(state.spinDuration);
  }

  function applyShinySettings(
    { shinyMode, shinyOdds } = {},
    { persistLocal = true, refresh = true, skipActiveInputs = false } = {}
  ) {
    let modeChanged = false;
    if (shinyMode != null) {
      const nextMode = normaliseShinyMode(shinyMode, state.shinyMode);
      if (state.shinyMode !== nextMode) {
        state.shinyMode = nextMode;
        modeChanged = true;
      }
    }
    if (shinyOdds != null && (!skipActiveInputs || document.activeElement !== dom.shinyOddsInput)) {
      state.shinyOdds = normaliseShinyOdds(shinyOdds, state.shinyOdds);
    }
    if (dom.shinyModeSelect) dom.shinyModeSelect.value = state.shinyMode;
    if (dom.shinyOddsWrap) dom.shinyOddsWrap.classList.toggle('hidden', state.shinyMode !== 'odds');
    syncInputIfIdle(dom.shinyOddsInput, state.shinyOdds, skipActiveInputs);
    if (persistLocal && !isObsMode) {
      saveShinyLocal({ shinyMode: state.shinyMode, shinyOdds: state.shinyOdds });
    }
    if (refresh && modeChanged && !state.isCustomSource) {
      stage.refreshVisibleSprites();
    }
    obs.syncObsOverlayLink();
  }

  function applySpriteGen(genKey, { persistLocal = true, refresh = true } = {}) {
    const normalised = normaliseSpriteGen(genKey, 'default');
    const changed = state.spriteGen !== normalised;
    state.spriteGen = normalised;
    if (dom.spriteGenSelect) dom.spriteGenSelect.value = normalised;
    if (dom.dockGenSelect) dom.dockGenSelect.value = normalised;
    if (persistLocal) saveSpriteGenLocal(normalised);
    if (refresh && changed && !state.isCustomSource) {
      stage.refreshVisibleSprites();
      history.render({ persistLocal: false });
    }
  }

  function hydrateFromServerState(data) {
    if (typeof data.noRepeats === 'boolean' && !explicit.noRepeats) {
      dom.noRepeatsToggle.checked = data.noRepeats;
      updateNoRepeatsPill();
    }
    if (data.spinDuration != null && !explicit.duration) applySpinDuration(data.spinDuration);
    if (typeof data.spriteGen === 'string' && !explicit.gen) {
      applySpriteGen(data.spriteGen, { refresh: false });
    }
    if (typeof data.obsBg === 'string' && !explicit.bg) obs.applyObsBackground(data.obsBg);
    const layoutPatch = extractLayoutPatch(data, explicit);
    if (layoutPatch) obs.applyObsLayout(layoutPatch, { persistLocal: !isObsMode });
    if (typeof data.obsHidden === 'boolean') obs.applyObsVisibility(data.obsHidden);
    const shinyPatch = extractShinyPatch(data, explicit);
    if (shinyPatch) applyShinySettings(shinyPatch, { persistLocal: !isObsMode, refresh: false });
    const gensPatch = extractGensPatch(data, explicit);
    if (gensPatch) applyEnabledGens(gensPatch, { persistLocal: !isObsMode, refresh: false });
    if (typeof data.excludeLegendaries === 'boolean' && !explicit.excludeLegendaries) {
      applyExcludeLegendaries(data.excludeLegendaries, { persistLocal: !isObsMode, refresh: false });
    }
    if (typeof data.excludeMythicals === 'boolean' && !explicit.excludeMythicals) {
      applyExcludeMythicals(data.excludeMythicals, { persistLocal: !isObsMode, refresh: false });
    }
  }

  function hydrateFromLocalStorage() {
    if (!explicit.noRepeats) {
      const savedNoRepeats = loadNoRepeatsLocal();
      if (savedNoRepeats != null) {
        dom.noRepeatsToggle.checked = savedNoRepeats;
        updateNoRepeatsPill();
      }
    }
    if (!explicit.rollCount) {
      const savedCount = loadRollCountLocal();
      if (savedCount != null) applyRollCount(savedCount, { persistLocal: false });
    }
    if (!explicit.duration) {
      const savedDur = loadDurationLocal();
      if (savedDur != null) applySpinDuration(savedDur, { persistLocal: false });
    }
    if (!explicit.gen) {
      const savedGen = loadSpriteGenLocal();
      if (savedGen != null) applySpriteGen(savedGen, { persistLocal: false, refresh: false });
    }
    if (!explicit.bg) {
      const savedBg = loadObsBgLocal();
      if (savedBg != null) obs.applyObsBackground(savedBg, { persistLocal: false });
    }
    const savedLayout = extractLayoutPatch(loadObsLayoutLocal(), explicit);
    if (savedLayout) obs.applyObsLayout(savedLayout, { persistLocal: false });
    const savedHidden = loadObsHiddenLocal();
    if (savedHidden != null) obs.applyObsVisibility(savedHidden);
    const savedShiny = extractShinyPatch(loadShinyLocal(), explicit);
    if (savedShiny) applyShinySettings(savedShiny, { persistLocal: false, refresh: false });
    if (!explicit.gens) {
      const savedGens = loadEnabledGensLocal();
      if (savedGens) applyEnabledGens(savedGens, { persistLocal: false, refresh: false });
    }
    if (!explicit.excludeLegendaries) {
      const savedLeg = loadExcludeLegendariesLocal();
      if (savedLeg != null) applyExcludeLegendaries(savedLeg, { persistLocal: false, refresh: false });
    }
    if (!explicit.excludeMythicals) {
      const savedMyth = loadExcludeMythicalsLocal();
      if (savedMyth != null) applyExcludeMythicals(savedMyth, { persistLocal: false, refresh: false });
    }
    return { savedMode: loadModeLocal() };
  }

  function bindControlEvents({ onNoRepeatsChange, onGensChanged }) {
    onGensChangedCb = onGensChanged || null;

    if (dom.genAllBtn) {
      dom.genAllBtn.addEventListener('click', () => {
        const activeSet = new Set(state.enabledGens || DEFAULT_ENABLED_GENS);
        const allActive = ALL_GEN_IDS.every((id) => activeSet.has(id));
        const next = allActive ? [...DEFAULT_ENABLED_GENS] : [...ALL_GEN_IDS];
        applyEnabledGens(next, { notifyServer: true, refresh: true });
        setStatus(
          allActive ? 'Switched pool to Gen 1 (#001–#151).' : 'Enabled all 9 generations (#001–#1025).'
        );
      });
    }

    if (dom.excludeMythicalsToggle) {
      dom.excludeMythicalsToggle.addEventListener('change', () => {
        const flag = dom.excludeMythicalsToggle.checked;
        applyExcludeMythicals(flag, { notifyServer: true, refresh: true });
        setStatus(
          flag
            ? 'Excluded Mythical Pokémon from the pool.'
            : 'Included Mythical Pokémon in the pool.'
        );
      });
    }

    if (dom.excludeLegendariesToggle) {
      dom.excludeLegendariesToggle.addEventListener('change', () => {
        const flag = dom.excludeLegendariesToggle.checked;
        applyExcludeLegendaries(flag, { notifyServer: true, refresh: true });
        setStatus(
          flag
            ? 'Excluded Legendary Pokémon from the pool.'
            : 'Included Legendary Pokémon in the pool.'
        );
      });
    }

    if (dom.rollCountSelect) {
      dom.rollCountSelect.addEventListener('change', () => {
        const count = normaliseRollCount(dom.rollCountSelect.value, DEFAULT_ROLL_COUNT);
        applyRollCount(count);
        setStatus(
          count > 1 ? `Roll mode set to Party of ${count}.` : 'Roll mode set to single Pokémon.'
        );
      });
    }

    dom.noRepeatsToggle.addEventListener('change', () => {
      updateNoRepeatsPill();
      onNoRepeatsChange();
      if (!isObsMode) saveNoRepeatsLocal(dom.noRepeatsToggle.checked);
      if (!state.isCustomSource) postSettings({ noRepeats: dom.noRepeatsToggle.checked });
      setStatus('');
    });

    if (dom.spinDurationInput) {
      dom.spinDurationInput.addEventListener('input', () => {
        const raw = dom.spinDurationInput.value.trim();
        if (raw !== '') state.spinDuration = parseSecondsInputToMs(raw, state.spinDuration);
      });
      dom.spinDurationInput.addEventListener('change', () => {
        const ms = parseSecondsInputToMs(dom.spinDurationInput.value, state.spinDuration);
        applySpinDuration(ms, { forceInputSync: true });
        postSettings({ spinDuration: ms });
        setStatus(
          ms === 0 ? 'Spin timing set to 0 sec (instant).' : `Spin timing set to ${formatSecondsValue(ms)} sec.`
        );
      });
    }

    if (dom.spriteGenSelect) {
      dom.spriteGenSelect.addEventListener('change', () => {
        const gen = normaliseSpriteGen(dom.spriteGenSelect.value, 'default');
        applySpriteGen(gen);
        postSettings({ spriteGen: gen });
        const label = SPRITE_GENERATIONS[gen] ? SPRITE_GENERATIONS[gen].label : gen;
        setStatus(`Sprite style: ${label}`);
      });
    }

    if (dom.shinyModeSelect) {
      dom.shinyModeSelect.addEventListener('change', () => {
        const mode = normaliseShinyMode(dom.shinyModeSelect.value, DEFAULT_SHINY_MODE);
        const odds = dom.shinyOddsInput
          ? normaliseShinyOdds(dom.shinyOddsInput.value, state.shinyOdds)
          : state.shinyOdds;
        applyShinySettings({ shinyMode: mode, shinyOdds: odds });
        postSettings({ shinyMode: mode, shinyOdds: odds });
        setStatus(
          mode === 'always'
            ? 'All Shiny sprites enabled.'
            : mode === 'odds'
              ? `Shiny chance enabled (${state.shinyOdds}% per spin).`
              : 'Shiny mode turned off.'
        );
      });
    }

    if (dom.shinyOddsInput) {
      dom.shinyOddsInput.addEventListener('input', () => {
        const raw = dom.shinyOddsInput.value.trim();
        if (raw !== '') state.shinyOdds = normaliseShinyOdds(raw, state.shinyOdds);
      });
      dom.shinyOddsInput.addEventListener('change', () => {
        const odds = normaliseShinyOdds(dom.shinyOddsInput.value, state.shinyOdds);
        applyShinySettings({ shinyOdds: odds });
        postSettings({ shinyMode: state.shinyMode, shinyOdds: odds });
        setStatus(`Shiny chance set to ${odds}% per spin.`);
      });
    }

    obs.bindEvents();
    history.bindEvents();
  }

  return {
    syncObsOverlayLink: obs.syncObsOverlayLink,
    updateNoRepeatsPill,
    applyObsBackground: obs.applyObsBackground,
    applySpinDuration,
    applyObsLayout: obs.applyObsLayout,
    applyObsVisibility: obs.applyObsVisibility,
    applyShinySettings,
    applyEnabledGens,
    applyExcludeLegendaries,
    applyExcludeMythicals,
    applyRollCount,
    applySpriteGen,
    resolveHistoryEntries: history.resolveEntries,
    renderHistory: history.render,
    hydrateFromServerState,
    hydrateFromLocalStorage,
    bindControlEvents,
    flushPendingSync: obs.flushPendingSync
  };
}
