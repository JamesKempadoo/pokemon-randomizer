import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_ENABLED_GENS,
  DEFAULT_EXCLUDE_LEGENDARIES,
  DEFAULT_EXCLUDE_MYTHICALS,
  DEFAULT_OBS_ALIGN,
  DEFAULT_OBS_AUTO_HIDE_SEC,
  DEFAULT_OBS_BANNER_TEXT,
  DEFAULT_OBS_BORDERLESS_CARDS,
  DEFAULT_OBS_HIDDEN,
  DEFAULT_OBS_HIDE_DEX,
  DEFAULT_OBS_HIDE_NAME,
  DEFAULT_OBS_HIDE_POINTER,
  DEFAULT_OBS_ITEM_SCALE,
  DEFAULT_OBS_REVEAL_SCALE,
  DEFAULT_OBS_SCALE,
  DEFAULT_OBS_SHOW_COUNTER,
  DEFAULT_OBS_TEXT_COLOUR,
  DEFAULT_OBS_TRANSPARENT_CARDS,
  DEFAULT_OBS_WIDTH,
  DEFAULT_ROLL_COUNT,
  DEFAULT_SHINY_MODE,
  DEFAULT_SHINY_ODDS,
  DEFAULT_SPIN_DURATION,
  DEFAULT_TOTAL,
  MAX_HISTORY,
  getGenerationForId,
  normaliseEnabledGens,
  normaliseObsAlign,
  normaliseObsAutoHideSec,
  normaliseObsBannerText,
  normaliseObsBg,
  normaliseObsItemScale,
  normaliseObsRevealScale,
  normaliseObsScale,
  normaliseObsTextColour,
  normaliseObsWidth,
  normaliseRollCount,
  normaliseShinyMode,
  normaliseShinyOdds,
  normaliseSpriteGen,
  parseDurationMs
} from '../../js/core/config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const DATA_PATH = path.join(ROOT_DIR, 'data', 'pokemon.json');
const STATE_PATH = path.join(ROOT_DIR, 'data', 'pool-state.json');
const LAST_PICK_PATH = path.join(ROOT_DIR, 'data', 'last-pick.txt');
const PID_PATH = path.join(ROOT_DIR, 'data', '.server.pid');
const PORT = Number(process.env.PORT) || 3000;
const AUTO_OPEN = process.env.OPEN_BROWSER === '1';
const MAX_BODY_BYTES = 65536;

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // ignore
  }
}

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
});

const SETTINGS_SCHEMA = Object.freeze({
  noRepeats: { def: true, type: 'boolean' },
  spinDuration: { def: DEFAULT_SPIN_DURATION, parse: parseDurationMs },
  spriteGen: { def: 'default', type: 'string', parse: normaliseSpriteGen },
  enabledGens: { def: [...DEFAULT_ENABLED_GENS], type: 'array', parse: normaliseEnabledGens },
  excludeLegendaries: { def: DEFAULT_EXCLUDE_LEGENDARIES, type: 'boolean' },
  excludeMythicals: { def: DEFAULT_EXCLUDE_MYTHICALS, type: 'boolean' },
  obsBg: { def: 'transparent', type: 'string', parse: normaliseObsBg },
  obsScale: { def: DEFAULT_OBS_SCALE, parse: normaliseObsScale },
  obsWidth: { def: DEFAULT_OBS_WIDTH, parse: normaliseObsWidth },
  obsItemScale: { def: DEFAULT_OBS_ITEM_SCALE, parse: normaliseObsItemScale },
  obsRevealScale: { def: DEFAULT_OBS_REVEAL_SCALE, parse: normaliseObsRevealScale },
  obsTransparentCards: { def: DEFAULT_OBS_TRANSPARENT_CARDS, type: 'boolean' },
  obsBorderlessCards: { def: DEFAULT_OBS_BORDERLESS_CARDS, type: 'boolean' },
  obsHideDex: { def: DEFAULT_OBS_HIDE_DEX, type: 'boolean' },
  obsHideName: { def: DEFAULT_OBS_HIDE_NAME, type: 'boolean' },
  obsShowCounter: { def: DEFAULT_OBS_SHOW_COUNTER, type: 'boolean' },
  obsHidePointer: { def: DEFAULT_OBS_HIDE_POINTER, type: 'boolean' },
  obsAlign: { def: DEFAULT_OBS_ALIGN, type: 'string', parse: normaliseObsAlign },
  obsBannerText: { def: DEFAULT_OBS_BANNER_TEXT, type: 'nullable-string', parse: normaliseObsBannerText },
  obsTextColour: { def: DEFAULT_OBS_TEXT_COLOUR, type: 'nullable-string', parse: normaliseObsTextColour },
  obsAutoHideSec: { def: DEFAULT_OBS_AUTO_HIDE_SEC, parse: normaliseObsAutoHideSec },
  obsHidden: { def: DEFAULT_OBS_HIDDEN, type: 'boolean' },
  shinyMode: { def: DEFAULT_SHINY_MODE, type: 'string', parse: normaliseShinyMode },
  shinyOdds: { def: DEFAULT_SHINY_ODDS, parse: normaliseShinyOdds }
});

const overlayClients = new Set();
const allClients = new Set();
let catalogueIds = [];
let legendaryIdSet = new Set();
let mythicalIdSet = new Set();
let catalogueTotal = DEFAULT_TOTAL;
let poolState = createDefaultPoolState();
let saveQueue = Promise.resolve();
let isShuttingDown = false;

function createDefaultPoolState() {
  const base = { removed: [], rollOrder: [], recentHistory: [], lastResult: null };
  for (const [key, spec] of Object.entries(SETTINGS_SCHEMA)) {
    base[key] = Array.isArray(spec.def) ? [...spec.def] : spec.def;
  }
  return base;
}

function getSettingsSnapshot() {
  const snap = {};
  for (const key of Object.keys(SETTINGS_SCHEMA)) {
    snap[key] = Array.isArray(poolState[key]) ? [...poolState[key]] : poolState[key];
  }
  return snap;
}

function computeActivePoolMetrics() {
  if (catalogueIds.length === 0) {
    return { total: catalogueTotal, removedCount: poolState.removed.length };
  }
  const activeGenSet = new Set(poolState.enabledGens || DEFAULT_ENABLED_GENS);
  const activeKeySet = new Set();
  for (const id of catalogueIds) {
    if (poolState.excludeLegendaries && legendaryIdSet.has(id)) continue;
    if (poolState.excludeMythicals && mythicalIdSet.has(id)) continue;
    const g = getGenerationForId(id);
    if (g == null || activeGenSet.has(g)) {
      activeKeySet.add(String(id).padStart(3, '0'));
    }
  }
  let removedInActive = 0;
  for (const key of poolState.removed) {
    if (activeKeySet.has(key)) removedInActive++;
  }
  return { total: activeKeySet.size || catalogueTotal, removedCount: removedInActive };
}

async function loadCatalogueTotal() {
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    const legSet = new Set();
    const mythSet = new Set();
    if (Array.isArray(parsed) && parsed.length > 0) {
      catalogueTotal = parsed.length;
      catalogueIds = parsed.map((e, idx) => {
        const id = Number(e.id) || idx + 1;
        if (e.legendary) legSet.add(id);
        if (e.mythical) mythSet.add(id);
        return id;
      });
    } else if (parsed && typeof parsed === 'object') {
      const entries = Object.entries(parsed);
      if (entries.length > 0) {
        catalogueTotal = entries.length;
        catalogueIds = entries.map(([k, v], idx) => {
          const id = Number(k) || idx + 1;
          if (v && v.legendary) legSet.add(id);
          if (v && v.mythical) mythSet.add(id);
          return id;
        });
      }
    }
    legendaryIdSet = legSet;
    mythicalIdSet = mythSet;
  } catch {
    catalogueTotal = DEFAULT_TOTAL;
    catalogueIds = [];
    legendaryIdSet = new Set();
    mythicalIdSet = new Set();
  }
}

async function loadPoolState() {
  try {
    const raw = await fs.readFile(STATE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const removed = Array.isArray(parsed.removed)
        ? Array.from(new Set(parsed.removed.map(String)))
        : [];
      const removedSet = new Set(removed);
      const rollOrder = Array.isArray(parsed.rollOrder)
        ? parsed.rollOrder.map(String).filter((id) => removedSet.has(id))
        : [...removed];
      poolState = createDefaultPoolState();
      poolState.removed = removed;
      poolState.rollOrder = rollOrder;
      poolState.recentHistory = Array.isArray(parsed.recentHistory)
        ? parsed.recentHistory.slice(0, MAX_HISTORY)
        : [];
      poolState.lastResult = parsed.lastResult || null;
      applySettingsPatch(parsed);
      return;
    }
  } catch {
    // Missing or unreadable state file; start fresh
  }
  poolState = createDefaultPoolState();
}

function savePoolState() {
  const snapshot = JSON.stringify(poolState, null, 2) + '\n';
  saveQueue = saveQueue
    .then(() => fs.mkdir(path.dirname(STATE_PATH), { recursive: true }))
    .then(() => fs.writeFile(STATE_PATH, snapshot, 'utf-8'))
    .catch(() => { });
  return saveQueue;
}

function formatLastPickLine(result) {
  if (!result) return '';
  if (Array.isArray(result.team) && result.team.length > 0) {
    return result.team
      .map((m) => {
        const dex = m.id != null ? `#${String(m.id).padStart(3, '0')} ` : '';
        const star = m.shiny ? '★ ' : '';
        return `${dex}${star}${m.name}`;
      })
      .join(', ');
  }
  if (!result.name) return '';
  const dex = result.id != null ? `#${String(result.id).padStart(3, '0')} ` : '';
  const star = result.shiny ? '★ ' : '';
  return `${dex}${star}${result.name}`;
}

function writeLastPickFile(result) {
  const line = formatLastPickLine(result);
  saveQueue = saveQueue
    .then(() => fs.mkdir(path.dirname(LAST_PICK_PATH), { recursive: true }))
    .then(() => fs.writeFile(LAST_PICK_PATH, line ? `${line}\n` : '', 'utf-8'))
    .catch(() => {});
  return saveQueue;
}

function applySettingsPatch(patch) {
  if (!patch || typeof patch !== 'object') return false;
  let changed = false;
  for (const [key, spec] of Object.entries(SETTINGS_SCHEMA)) {
    const raw = patch[key];
    if (spec.type === 'boolean') {
      if (typeof raw === 'boolean' && poolState[key] !== raw) {
        poolState[key] = raw;
        changed = true;
      }
      continue;
    }
    if (spec.type === 'array') {
      if (Array.isArray(raw) || (typeof raw === 'string' && raw !== '')) {
        const next = spec.parse(raw, poolState[key]);
        if (JSON.stringify(poolState[key]) !== JSON.stringify(next)) {
          poolState[key] = next;
          changed = true;
        }
      }
      continue;
    }
    if (spec.type === 'nullable-string') {
      if (typeof raw === 'string') {
        const next = spec.parse(raw, poolState[key]);
        if (poolState[key] !== next) {
          poolState[key] = next;
          changed = true;
        }
      }
      continue;
    }
    if (spec.type === 'string') {
      if (typeof raw === 'string' && raw !== '') {
        const next = spec.parse(raw, poolState[key]);
        if (poolState[key] !== next) {
          poolState[key] = next;
          changed = true;
        }
      }
      continue;
    }
    if (raw != null && raw !== '') {
      const next = spec.parse(raw, poolState[key]);
      if (poolState[key] !== next) {
        poolState[key] = next;
        changed = true;
      }
    }
  }
  return changed;
}

async function writePidFile() {
  try {
    await fs.mkdir(path.dirname(PID_PATH), { recursive: true });
    await fs.writeFile(PID_PATH, JSON.stringify({ pid: process.pid, port: PORT }) + '\n', 'utf-8');
  } catch {
    // ignore
  }
}

async function removePidFile() {
  try {
    const raw = await fs.readFile(PID_PATH, 'utf-8');
    const info = JSON.parse(raw);
    if (info && info.pid === process.pid) {
      await fs.unlink(PID_PATH);
    }
  } catch {
    // ignore
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

function sendText(res, status, text) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(text);
}

function broadcast(clients, eventName, payload = {}) {
  const message = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    try {
      res.write(message);
    } catch {
      clients.delete(res);
      overlayClients.delete(res);
      allClients.delete(res);
    }
  }
}

function buildStatusPayload() {
  const metrics = computeActivePoolMetrics();
  return {
    overlays: overlayClients.size,
    lastResult: poolState.lastResult,
    removedCount: metrics.removedCount,
    canUndo: poolState.rollOrder.length > 0 || poolState.removed.length > 0,
    total: metrics.total,
    ...getSettingsSnapshot()
  };
}

function broadcastStatus() {
  broadcast(allClients, 'status', buildStatusPayload());
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      if (totalBytes >= MAX_BODY_BYTES) return;
      const remaining = MAX_BODY_BYTES - totalBytes;
      chunks.push(chunk.length > remaining ? chunk.subarray(0, remaining) : chunk);
      totalBytes += Math.min(chunk.length, remaining);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

async function shutdownServer(reason = 'shutdown') {
  if (isShuttingDown) return;
  isShuttingDown = true;

  for (const client of allClients) {
    try {
      client.end();
    } catch {
      // ignore
    }
  }
  allClients.clear();
  overlayClients.clear();

  await saveQueue;
  await removePidFile();

  server.close(() => {
    console.log(`Pokédex Randomiser server stopped (${reason}).`);
    process.exit(0);
  });
  server.closeAllConnections?.();

  setTimeout(() => process.exit(0), 500).unref();
}

async function handleApiRequest(req, res, reqUrl) {
  const { pathname, searchParams } = reqUrl;

  if (pathname === '/api/events') {
    const role = searchParams.get('role') || 'overlay';
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Content-Type-Options': 'nosniff'
    });

    allClients.add(res);
    if (role === 'overlay') {
      overlayClients.add(res);
    }

    // Single broadcast notifies both the newly connected client and existing peers
    broadcastStatus();

    req.on('close', () => {
      allClients.delete(res);
      overlayClients.delete(res);
      broadcastStatus();
    });
    return true;
  }

  if (pathname === '/api/state' && req.method === 'GET') {
    const metrics = computeActivePoolMetrics();
    sendJson(res, 200, { ...poolState, total: catalogueTotal, activeTotal: metrics.total });
    return true;
  }

  if (pathname === '/api/shutdown' && req.method === 'POST') {
    sendJson(res, 200, { ok: true, stopping: true });
    setImmediate(() => shutdownServer('npm stop'));
    return true;
  }

  if (pathname === '/api/settings' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    if (applySettingsPatch(payload)) {
      await savePoolState();
      broadcastStatus();
    }
    sendJson(res, 200, { ok: true, ...getSettingsSnapshot() });
    return true;
  }

  if (pathname === '/api/spin') {
    const mode = searchParams.get('mode') || undefined;
    const count = normaliseRollCount(searchParams.get('count'), DEFAULT_ROLL_COUNT);
    const nrParam = searchParams.get('norepeats');
    const changed = applySettingsPatch({
      noRepeats: nrParam === '0' ? false : nrParam === '1' ? true : undefined,
      spinDuration: searchParams.get('duration'),
      spriteGen: searchParams.get('gen') || undefined,
      shinyMode: searchParams.get('shiny') || undefined,
      shinyOdds: searchParams.get('shinyodds'),
      obsHidden: false
    });
    if (changed) {
      await savePoolState();
      broadcastStatus();
    }
    broadcast(overlayClients, 'spin', {
      mode,
      count,
      noRepeats: poolState.noRepeats,
      spinDuration: poolState.spinDuration,
      spriteGen: poolState.spriteGen,
      shinyMode: poolState.shinyMode,
      shinyOdds: poolState.shinyOdds,
      ts: Date.now()
    });
    sendJson(res, 200, {
      ok: true,
      overlays: overlayClients.size,
      count,
      noRepeats: poolState.noRepeats,
      spinDuration: poolState.spinDuration,
      spriteGen: poolState.spriteGen,
      shinyMode: poolState.shinyMode,
      shinyOdds: poolState.shinyOdds
    });
    return true;
  }

  if (pathname === '/api/clear-history' && req.method === 'POST') {
    poolState.recentHistory = [];
    await savePoolState();
    broadcast(allClients, 'history-cleared', { ts: Date.now() });
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (pathname === '/api/reset-pool') {
    poolState.removed = [];
    poolState.rollOrder = [];
    poolState.recentHistory = [];
    poolState.lastResult = null;
    await savePoolState();
    await writeLastPickFile(null);
    broadcast(allClients, 'reset-pool', { ts: Date.now() });
    broadcastStatus();
    sendJson(res, 200, { ok: true, overlays: overlayClients.size, removed: [] });
    return true;
  }

  if (pathname === '/api/undo-last' && req.method === 'POST') {
    let undoneId = null;
    while (poolState.rollOrder.length > 0 && !undoneId) {
      const candidate = poolState.rollOrder.pop();
      const idx = poolState.removed.indexOf(candidate);
      if (idx !== -1) {
        poolState.removed.splice(idx, 1);
        undoneId = candidate;
      }
    }
    if (!undoneId && poolState.removed.length > 0) {
      undoneId = poolState.removed.pop();
    }
    if (undoneId) {
      if (
        poolState.recentHistory.length > 0 &&
        String(poolState.recentHistory[0].id ?? '').padStart(3, '0') === undoneId
      ) {
        poolState.recentHistory.shift();
      }
      if (
        poolState.lastResult &&
        String(poolState.lastResult.id ?? '').padStart(3, '0') === undoneId
      ) {
        const prev = poolState.recentHistory[0];
        poolState.lastResult = prev
          ? {
              id: prev.id,
              name: prev.name,
              filename: '',
              shiny: Boolean(prev.shiny),
              team: null,
              pickedAt: prev.pickedAt || Date.now()
            }
          : null;
        await writeLastPickFile(poolState.lastResult);
      }
      await savePoolState();
      broadcast(allClients, 'pool-update', {
        removed: poolState.removed,
        rollOrder: poolState.rollOrder,
        undoneId
      });
      broadcastStatus();
    }
    sendJson(res, 200, {
      ok: true,
      undoneId,
      removed: poolState.removed,
      rollOrder: poolState.rollOrder
    });
    return true;
  }

  if (pathname === '/api/reshow-last' && req.method === 'POST') {
    if (poolState.lastResult && (poolState.lastResult.name || Array.isArray(poolState.lastResult.team))) {
      if (poolState.obsHidden) {
        poolState.obsHidden = false;
        await savePoolState();
      }
      broadcastStatus();
      broadcast(overlayClients, 'reshow', {
        id: poolState.lastResult.id,
        name: poolState.lastResult.name,
        shiny: Boolean(poolState.lastResult.shiny),
        team: Array.isArray(poolState.lastResult.team) ? poolState.lastResult.team : null,
        ts: Date.now()
      });
      sendJson(res, 200, {
        ok: true,
        shown: true,
        overlays: overlayClients.size,
        lastResult: poolState.lastResult
      });
      return true;
    }
    sendJson(res, 200, { ok: true, shown: false, overlays: overlayClients.size });
    return true;
  }

  if (pathname === '/api/pool' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    if (payload && Array.isArray(payload.removed)) {
      const nextRemoved = Array.from(
        new Set(payload.removed.map((v) => String(v).slice(0, 64)).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      const nextSet = new Set(nextRemoved);
      const prevSet = new Set(poolState.removed);
      poolState.removed = nextRemoved;
      if (Array.isArray(payload.rollOrder)) {
        const explicitOrder = Array.from(
          new Set(
            payload.rollOrder
              .map((v) => String(v).slice(0, 64))
              .filter((id) => id && nextSet.has(id))
          )
        );
        const explicitSet = new Set(explicitOrder);
        for (const id of nextRemoved) {
          if (!explicitSet.has(id)) explicitOrder.push(id);
        }
        poolState.rollOrder = explicitOrder;
      } else {
        poolState.rollOrder = poolState.rollOrder.filter((id) => nextSet.has(id));
        for (const id of nextRemoved) {
          if (!prevSet.has(id)) poolState.rollOrder.push(id);
        }
      }
      if (nextRemoved.length === 0) {
        poolState.lastResult = null;
        await writeLastPickFile(null);
      }
      await savePoolState();
      broadcast(allClients, 'pool-update', {
        removed: poolState.removed,
        rollOrder: poolState.rollOrder
      });
      broadcastStatus();
    }
    sendJson(res, 200, { ok: true, removed: poolState.removed });
    return true;
  }

  if (pathname === '/api/result' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    const items =
      payload && Array.isArray(payload.team) && payload.team.length > 0
        ? payload.team
        : payload && payload.name
          ? [payload]
          : [];
    if (items.length > 0) {
      let poolChanged = false;
      const shouldRemove = payload.removeFromPool !== false;
      const now = Number.isFinite(Number(payload.pickedAt)) ? Number(payload.pickedAt) : Date.now();

      for (const entry of items) {
        if (shouldRemove) {
          const persistId =
            entry.persistId != null
              ? String(entry.persistId).slice(0, 64)
              : entry.id != null
                ? String(entry.id).padStart(3, '0')
                : null;
          if (persistId && !poolState.removed.includes(persistId)) {
            poolState.removed.push(persistId);
            poolState.rollOrder = poolState.rollOrder.filter((id) => id !== persistId);
            poolState.rollOrder.push(persistId);
            poolChanged = true;
          }
        }
        poolState.recentHistory.unshift({
          id: entry.id,
          name: String(entry.name || '').slice(0, 64),
          shiny: Boolean(entry.shiny),
          pickedAt: now
        });
      }
      if (poolState.recentHistory.length > MAX_HISTORY) {
        poolState.recentHistory.length = MAX_HISTORY;
      }
      if (poolChanged) {
        poolState.removed.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      }

      const primary = items[0];
      poolState.lastResult = {
        id: primary.id,
        name:
          items.length > 1
            ? items.map((m) => String(m.name || '').slice(0, 32)).join(', ').slice(0, 140)
            : String(primary.name || '').slice(0, 64),
        filename: String(primary.filename || '').slice(0, 128),
        shiny: Boolean(primary.shiny),
        team:
          items.length > 1
            ? items.map((m) => ({
                id: m.id,
                name: String(m.name || '').slice(0, 64),
                shiny: Boolean(m.shiny)
              }))
            : null,
        pickedAt: now,
        remaining: payload.remaining,
        total: payload.total
      };
      await savePoolState();
      await writeLastPickFile(poolState.lastResult);
      if (poolChanged) {
        broadcast(allClients, 'pool-update', {
          removed: poolState.removed,
          rollOrder: poolState.rollOrder
        });
      }
      broadcastStatus();
    }
    sendJson(res, 200, { ok: true, removed: poolState.removed });
    return true;
  }

  return false;
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
    if (reqUrl.pathname.startsWith('/api/')) {
      const handled = await handleApiRequest(req, res, reqUrl);
      if (!handled) sendJson(res, 404, { ok: false, error: 'Not Found' });
      return;
    }

    let relativePath;
    try {
      relativePath = decodeURIComponent(reqUrl.pathname);
    } catch {
      sendText(res, 400, 'Bad Request');
      return;
    }
    if (relativePath === '/') {
      relativePath = '/index.html';
    }

    const filePath = path.resolve(ROOT_DIR, '.' + relativePath);
    if (!filePath.startsWith(ROOT_DIR + path.sep) && filePath !== ROOT_DIR) {
      sendText(res, 403, 'Forbidden');
      return;
    }

    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.png' || ext === '.webp' ? 'public, max-age=86400' : 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(data);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'EISDIR')) {
      sendText(res, 404, 'Not Found');
      return;
    }
    sendText(res, 500, 'Internal Server Error');
  }
});

process.on('SIGINT', () => shutdownServer('SIGINT'));
process.on('SIGTERM', () => shutdownServer('SIGTERM'));

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE' && AUTO_OPEN) {
    const url = `http://localhost:${PORT}`;
    console.log(`Pokédex Randomiser is already running at ${url} — opening browser...`);
    openBrowser(url);
    setTimeout(() => process.exit(0), 400);
    return;
  }
  console.error(`Server error: ${err.message}`);
  process.exit(1);
});

await Promise.all([loadCatalogueTotal(), loadPoolState()]);
if (poolState.lastResult) {
  await writeLastPickFile(poolState.lastResult);
}

server.listen(PORT, '127.0.0.1', async () => {
  await writePidFile();
  const baseUrl = `http://localhost:${PORT}`;
  console.log(`Pokédex Randomiser:   ${baseUrl}`);
  console.log(`OBS Browser Source:   ${baseUrl}/?obs=1`);
  console.log(`OBS Control Dock:     ${baseUrl}/?dock=1`);
  console.log(`Stream Deck / Hotkey: ${baseUrl}/api/spin`);
  console.log(`Reset Pool to ${catalogueTotal}:    ${baseUrl}/api/reset-pool`);
  console.log(`Last Pick File:       data/last-pick.txt`);
  if (poolState.removed.length > 0) {
    const left = Math.max(0, catalogueTotal - poolState.removed.length);
    console.log(`Restored pool state:  ${poolState.removed.length} already rolled (${left} left)`);
  }
  if (AUTO_OPEN) {
    console.log('\nKeep this window open while using OBS. Run "Stop Randomiser.bat" or close this window to stop.');
    openBrowser(baseUrl);
  }
});
