import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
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
};

// Connected SSE clients: overlays (OBS sources) and controllers (docks/dashboards)
const overlayClients = new Set();
const allClients = new Set();
let lastResult = null;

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

function broadcastStatus() {
  broadcast(allClients, 'status', {
    overlays: overlayClients.size,
    lastResult
  });
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => {
      if (body.length < 4096) body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
    const pathname = reqUrl.pathname;

    // Lightweight SSE stream for OBS overlays and docks
    if (pathname === '/api/events') {
      const role = reqUrl.searchParams.get('role') || 'overlay';
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });

      allClients.add(res);
      if (role === 'overlay') {
        overlayClients.add(res);
      }

      res.write(`event: status\ndata: ${JSON.stringify({ overlays: overlayClients.size, lastResult })}\n\n`);
      broadcastStatus();

      req.on('close', () => {
        allClients.delete(res);
        overlayClients.delete(res);
        broadcastStatus();
      });
      return;
    }

    // Trigger a spin on all connected OBS overlays (works via GET or POST for Stream Deck / curl / hotkeys)
    if (pathname === '/api/spin') {
      const mode = reqUrl.searchParams.get('mode') || undefined;
      broadcast(overlayClients, 'spin', { mode, ts: Date.now() });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, overlays: overlayClients.size }));
      return;
    }

    // Reset No-Repeats pool remotely
    if (pathname === '/api/reset-pool') {
      broadcast(overlayClients, 'reset-pool', { ts: Date.now() });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, overlays: overlayClients.size }));
      return;
    }

    // Receive latest result from OBS overlay so Dock/Control panel shows it live
    if (pathname === '/api/result' && req.method === 'POST') {
      const payload = await readJsonBody(req);
      if (payload && payload.name) {
        lastResult = {
          id: payload.id,
          name: String(payload.name).slice(0, 64),
          filename: String(payload.filename || '').slice(0, 128),
          remaining: payload.remaining,
          total: payload.total
        };
        broadcastStatus();
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // Static file serving
    let relativePath = decodeURIComponent(pathname);
    if (relativePath === '/') {
      relativePath = '/index.html';
    }

    const filePath = path.resolve(ROOT_DIR, '.' + relativePath);
    if (!filePath.startsWith(ROOT_DIR + path.sep) && filePath !== ROOT_DIR) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.png' || ext === '.webp' ? 'public, max-age=86400' : 'no-cache'
    });
    res.end(data);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'EISDIR')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Pokémon Randomizer:   http://localhost:${PORT}`);
  console.log(`OBS Browser Source:   http://localhost:${PORT}/?obs=1&controls=0`);
  console.log(`OBS Control Dock:     http://localhost:${PORT}/?dock=1`);
  console.log(`Stream Deck / Hotkey: http://localhost:${PORT}/api/spin`);
});
