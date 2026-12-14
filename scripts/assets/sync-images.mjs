import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IMAGE_EXT_REGEX } from '../../js/core/config.js';
import { formatNameFromFilename } from '../../js/core/data.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const IMAGES_DIR = path.join(ROOT_DIR, 'images');
const DATA_JSON_PATH = path.join(ROOT_DIR, 'data', 'pokemon.json');

function extractIdFromFilename(filename, fallbackIndex) {
  const match = path.parse(filename).name.match(/^(\d+)/);
  return match ? Number(match[1]) : fallbackIndex;
}

function serialiseOrderedObject(entries) {
  const lines = [
    '{',
    ...entries.map(([key, value], index) => {
      const body = JSON.stringify(value, null, 2)
        .split('\n')
        .map((line, lineIdx) => (lineIdx === 0 ? line : `  ${line}`))
        .join('\n');
      const comma = index < entries.length - 1 ? ',' : '';
      return `  ${JSON.stringify(key)}: ${body}${comma}`;
    }),
    '}'
  ];
  return lines.join('\n') + '\n';
}

async function syncImages() {
  const entries = await fs.readdir(IMAGES_DIR, { withFileTypes: true });
  const imageFiles = entries
    .filter((entry) => entry.isFile() && IMAGE_EXT_REGEX.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

  if (imageFiles.length === 0) {
    console.error(
      'No image files found in images/. Add .png/.jpg/.webp/.gif/.svg/.avif files or run "npm run download-images" first.'
    );
    process.exit(1);
  }

  const padLen = Math.max(3, String(imageFiles.length).length);
  const usedKeys = new Set();
  const orderedEntries = imageFiles.map((file, index) => {
    let id = extractIdFromFilename(file, index + 1);
    let key = String(id).padStart(padLen, '0');
    while (usedKeys.has(key)) {
      id++;
      key = String(id).padStart(padLen, '0');
    }
    usedKeys.add(key);

    return [
      key,
      {
        name: formatNameFromFilename(file),
        filename: file,
        image: `images/${file}`
      }
    ];
  });

  await fs.writeFile(DATA_JSON_PATH, serialiseOrderedObject(orderedEntries), 'utf-8');

  console.log(`Synced ${orderedEntries.length} images into data/pokemon.json.`);
}

syncImages().catch((err) => {
  console.error(err);
  process.exit(1);
});
