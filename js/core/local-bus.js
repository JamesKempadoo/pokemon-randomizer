/**
 * Client-side per-user tab & OBS sync bus using BroadcastChannel (with safe fallback)
 * for static hosting such as GitHub Pages where no local HTTP backend exists.
 *
 * All communication stays strictly inside the user's own browser profile on the same origin:
 * - Main page <-> OBS overlay preview tab in the same browser
 * - OBS Custom Browser Dock (?dock=1) <-> OBS Browser Source (?obs=1) inside OBS Studio
 */

const CHANNEL_NAME = 'pokedex-randomiser:bus:v1';

const tabId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let sharedChannel = null;

function getChannel() {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

export function postLocalBusMessage(type, payload = {}) {
  const ch = getChannel();
  if (!ch) return;
  try {
    ch.postMessage({ type, payload, senderId: tabId, ts: Date.now() });
  } catch {
    // Ignore channel errors
  }
}

/**
 * Connects a tab ('overlay', 'control', or 'dock') to the per-user BroadcastChannel bus.
 * Tracks live connected '?obs=1' overlays via hello/ping/pong/bye messages so the
 * overlay badge and multi-OBS confirmation work identically to the local server.
 */
export function connectLocalBus({ role = 'control', onMessage, onOverlayCountChange }) {
  if (typeof BroadcastChannel === 'undefined') {
    return {
      getOverlayCount: () => 0,
      close: () => {}
    };
  }

  const ch = new BroadcastChannel(CHANNEL_NAME);
  const activeOverlays = new Map(); // senderId -> lastSeenMs
  let lastReportedCount = -1;

  function reportOverlayCount() {
    const now = Date.now();
    for (const [id, lastSeen] of activeOverlays.entries()) {
      if (now - lastSeen > 12000) activeOverlays.delete(id);
    }
    const count = activeOverlays.size;
    if (count !== lastReportedCount) {
      lastReportedCount = count;
      if (onOverlayCountChange) onOverlayCountChange(count);
    }
  }

  function send(type, payload = {}) {
    try {
      ch.postMessage({ type, payload, senderId: tabId, role, ts: Date.now() });
    } catch {
      // Ignore closed channel
    }
  }

  ch.onmessage = (event) => {
    const msg = event && event.data;
    if (!msg || typeof msg !== 'object' || msg.senderId === tabId) return;

    if (msg.type === 'ping') {
      if (role === 'overlay') {
        send('pong', { role: 'overlay' });
      }
      return;
    }

    if (msg.type === 'hello' || msg.type === 'pong') {
      if (msg.payload && msg.payload.role === 'overlay') {
        activeOverlays.set(msg.senderId, Date.now());
        reportOverlayCount();
      }
      return;
    }

    if (msg.type === 'bye') {
      if (activeOverlays.delete(msg.senderId)) {
        reportOverlayCount();
      }
      return;
    }

    if (onMessage) onMessage(msg.type, msg.payload || {}, msg);
  };

  if (role === 'overlay') {
    send('hello', { role: 'overlay' });
  } else {
    send('ping', {});
    reportOverlayCount();
  }

  const heartbeatTimer = setInterval(() => {
    if (role === 'overlay') {
      send('pong', { role: 'overlay' });
    } else {
      send('ping', {});
      reportOverlayCount();
    }
  }, 4000);

  const handleUnload = () => {
    if (role === 'overlay') send('bye', { role: 'overlay' });
  };
  window.addEventListener('pagehide', handleUnload);
  window.addEventListener('beforeunload', handleUnload);

  return {
    getOverlayCount: () => activeOverlays.size,
    send,
    close: () => {
      clearInterval(heartbeatTimer);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      handleUnload();
      try {
        ch.close();
      } catch {
        // ignore
      }
    }
  };
}
