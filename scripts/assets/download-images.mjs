import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractEntriesFromJson } from '../../js/core/data.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const DATA_PATH = path.join(ROOT_DIR, 'data', 'pokemon.json');
const IMAGES_DIR = path.join(ROOT_DIR, 'images');

async function downloadAll() {
  const raw = await fs.readFile(DATA_PATH, 'utf-8');
  const pokemonList = extractEntriesFromJson(JSON.parse(raw));
  if (!pokemonList || pokemonList.length === 0) {
    console.error('No Pokémon entries found in data/pokemon.json.');
    process.exit(1);
  }

  await fs.mkdir(IMAGES_DIR, { recursive: true });

  console.log(`Downloading ${pokemonList.length} Pokémon sprites into images/...`);

  const concurrency = 8;
  let completed = 0;
  let skipped = 0;
  let failed = 0;
  let totalBytes = 0;

  async function worker(queue) {
    while (queue.length > 0) {
      const entry = queue.shift();
      const targetPath = path.resolve(ROOT_DIR, entry.image || '');
      if (!targetPath.startsWith(IMAGES_DIR + path.sep)) {
        failed++;
        completed++;
        console.error(`\nSkipping invalid image path for #${entry.id} ${entry.name}: ${entry.image}`);
        continue;
      }

      try {
        const stat = await fs.stat(targetPath);
        totalBytes += stat.size;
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
        const res = await fetch(entry.fallbackUrl, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const buffer = Buffer.from(await res.arrayBuffer());
        await fs.writeFile(targetPath, buffer);
        totalBytes += buffer.length;
        completed++;
        process.stdout.write(
          `\rProgress: ${completed}/${pokemonList.length} (skipped: ${skipped}, failed: ${failed})`
        );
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

  const mb = (totalBytes / (1024 * 1024)).toFixed(2);
  console.log(
    `\nDone! ${pokemonList.length} sprites in images/ (${mb} MB total, skipped: ${skipped}, failed: ${failed}).`
  );
}

downloadAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
