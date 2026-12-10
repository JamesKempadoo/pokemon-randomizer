import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const IMAGES_DIR = path.join(ROOT_DIR, 'images');
const DATA_JSON_PATH = path.join(ROOT_DIR, 'data', 'pokemon.json');
const DATA_JS_PATH = path.join(ROOT_DIR, 'data', 'pokemon-data.js');

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);

function formatNameFromFilename(filename) {
  const stem = path.parse(filename).name;
  const cleaned = stem.replace(/^\d+[\s._-]*/, '').replace(/[_-]+/g, ' ').trim();
  const base = cleaned || stem;
  return base.replace(/\b\w/g, (char) => char.toUpperCase());
}

function extractIdFromFilename(filename, fallbackIndex) {
  const match = path.parse(filename).name.match(/^(\d+)/);
  return match ? Number(match[1]) : fallbackIndex;
}

async function syncImages() {
  const entries = await fs.readdir(IMAGES_DIR, { withFileTypes: true });
  const imageFiles = entries
    .filter((entry) => entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

  if (imageFiles.length === 0) {
    console.error('No image files found in images/. Add .png/.jpg/.webp/.gif/.svg files or run "npm run download-images" first.');
    process.exit(1);
  }

  const list = imageFiles.map((file, index) => ({
    id: extractIdFromFilename(file, index + 1),
    name: formatNameFromFilename(file),
    filename: file,
    image: `images/${file}`
  }));

  await fs.writeFile(DATA_JSON_PATH, JSON.stringify(list, null, 2) + '\n', 'utf-8');
  await fs.writeFile(
    DATA_JS_PATH,
    `// Auto-generated from images/ by scripts/sync-images.mjs\nwindow.POKEMON_MANIFEST = ${JSON.stringify(list, null, 2)};\n`,
    'utf-8'
  );

  console.log(`Synced ${list.length} images into data/pokemon.json and data/pokemon-data.js.`);
}

syncImages().catch((err) => {
  console.error(err);
  process.exit(1);
});
