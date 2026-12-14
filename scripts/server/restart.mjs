import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const stopScript = path.join(__dirname, 'stop.mjs');
const serveScript = path.join(__dirname, 'serve.mjs');

spawnSync(process.execPath, [stopScript], { stdio: 'inherit' });

const child = spawn(process.execPath, [serveScript], { stdio: 'inherit' });

process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
child.on('exit', (code) => process.exit(code ?? 0));
