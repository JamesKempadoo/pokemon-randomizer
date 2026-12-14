import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const PID_PATH = path.join(ROOT_DIR, 'data', '.server.pid');
const DEFAULT_PORT = Number(process.env.PORT) || 3000;

async function readPidInfo() {
  try {
    const raw = await fs.readFile(PID_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        pid: Number(parsed.pid) || null,
        port: Number(parsed.port) || null
      };
    }
  } catch {
    // No PID file
  }
  return null;
}

async function cleanupPidFile() {
  try {
    await fs.unlink(PID_PATH);
  } catch {
    // ignore
  }
}

async function tryHttpShutdown(port) {
  for (const host of ['127.0.0.1', '[::1]']) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(`http://${host}:${port}/api/shutdown`, {
        method: 'POST',
        signal: controller.signal
      });
      if (res.ok) return true;
    } catch {
      // Try next host
    } finally {
      clearTimeout(timer);
    }
  }
  return false;
}

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

async function waitForExit(pid, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isPidAlive(pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return !isPidAlive(pid);
}

async function stopServer() {
  const pidInfo = await readPidInfo();
  const portsToTry = [];
  if (pidInfo && pidInfo.port) portsToTry.push(pidInfo.port);
  if (!portsToTry.includes(DEFAULT_PORT)) portsToTry.push(DEFAULT_PORT);

  for (const port of portsToTry) {
    if (await tryHttpShutdown(port)) {
      if (pidInfo && pidInfo.pid) {
        const exited = await waitForExit(pidInfo.pid, 1500);
        if (!exited) {
          try {
            process.kill(pidInfo.pid);
            await waitForExit(pidInfo.pid, 1000);
          } catch {
            // ignore
          }
        }
      } else {
        await new Promise((r) => setTimeout(r, 200));
      }
      await cleanupPidFile();
      console.log(`Stopped Pokédex Randomiser server on port ${port}.`);
      return;
    }
  }

  if (pidInfo && pidInfo.pid) {
    try {
      process.kill(pidInfo.pid);
      await waitForExit(pidInfo.pid, 1500);
      await cleanupPidFile();
      console.log(`Stopped Pokédex Randomiser server (PID ${pidInfo.pid}).`);
      return;
    } catch (err) {
      await cleanupPidFile();
      if (err && err.code !== 'ESRCH') {
        console.error(`Failed to stop PID ${pidInfo.pid}: ${err.message}`);
        process.exit(1);
      }
    }
  }

  console.log('Pokédex Randomiser server is not running.');
}

stopServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
