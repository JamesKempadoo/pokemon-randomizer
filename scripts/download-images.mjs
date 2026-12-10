import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT_DIR, 'data', 'pokemon.json');
const IMAGES_DIR = path.join(ROOT_DIR, 'images');

async function downloadAll() {
  const raw = await fs.readFile(DATA_PATH, 'utf-8');
  const pokemonList = JSON.parse(raw);

  await fs.mkdir(IMAGES_DIR, { recursive: true });

  console.log(`Downloading ${pokemonList.length} Pokémon images into images/...`);

  const concurrency = 8;
  let completed = 0;
  let skipped = 0;
  let failed = 0;

  async function worker(queue) {
    while (queue.length > 0) {
      const entry = queue.shift();
      const targetPath = path.join(ROOT_DIR, entry.image);

      try {
        await fs.access(targetPath);
        skipped++;
        completed++;
        continue;
      } catch {
        // File does not exist yet; proceed to download.
      }

      if (!entry.fallbackUrl) {
        failed++;
        completed++;
        continue;
      }

      try {
        const res = await fetch(entry.fallbackUrl);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const buffer = Buffer.from(await res.arrayBuffer());
        await fs.writeFile(targetPath, buffer);
        completed++;
        process.stdout.write(`\rProgress: ${completed}/${pokemonList.length} (skipped: ${skipped}, failed: ${failed})`);
      } catch (err) {
        failed++;
        completed++;
        console.error(`\nFailed to download #${entry.id} ${entry.name}: ${err.message}`);
      }
    }
  }

  const queue = [...pokemonList];
  const workers = Array.from({ length: concurrency }, () => worker(queue));
  await Promise.all(workers);

  console.log(`\nDone! Saved in images/ (total: ${pokemonList.length}, skipped: ${skipped}, failed: ${failed}).`);
}

downloadAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
