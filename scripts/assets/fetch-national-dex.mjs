import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const DATA_PATH = path.join(ROOT_DIR, 'data', 'pokemon.json');

const POKEAPI_CSV_BASE =
  'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv';
const POKEAPI_SPRITE_BASE =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
const MAX_DEX_ID = 1025;

function capitaliseType(raw) {
  if (!raw) return 'Normal';
  const s = String(raw).trim().toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/♀/g, '-f')
    .replace(/♂/g, '-m')
    .replace(/[.'’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseSimpleCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const headers = lines[0].split(',');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = [];
    let cur = '';
    let inQuotes = false;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (ch === '"') {
        if (inQuotes && line[j + 1] === '"') {
          cur += '"';
          j++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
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

async function fetchCsv(filename) {
  const res = await fetch(`${POKEAPI_CSV_BASE}/${filename}`, {
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`Failed to fetch ${filename}: HTTP ${res.status}`);
  return parseSimpleCsv(await res.text());
}

async function main() {
  let existing = {};
  try {
    existing = JSON.parse(await fs.readFile(DATA_PATH, 'utf-8'));
  } catch {
    existing = {};
  }

  console.log('Fetching official PokeAPI CSV tables (Gen 1–9, #001–#1025)...');
  const [speciesNames, speciesMeta, pokemonTypes, typesTable] = await Promise.all([
    fetchCsv('pokemon_species_names.csv'),
    fetchCsv('pokemon_species.csv'),
    fetchCsv('pokemon_types.csv'),
    fetchCsv('types.csv')
  ]);

  const legendaryById = new Set();
  const mythicalById = new Set();
  for (const row of speciesMeta) {
    const id = Number(row.id);
    if (id >= 1 && id <= MAX_DEX_ID) {
      if (row.is_legendary === '1') legendaryById.add(id);
      if (row.is_mythical === '1') mythicalById.add(id);
    }
  }

  const typeNameById = new Map();
  for (const row of typesTable) {
    typeNameById.set(Number(row.id), capitaliseType(row.identifier));
  }

  const englishNameById = new Map();
  for (const row of speciesNames) {
    if (Number(row.local_language_id) !== 9) continue;
    const id = Number(row.pokemon_species_id);
    if (id >= 1 && id <= MAX_DEX_ID) {
      englishNameById.set(id, row.name);
    }
  }

  const primaryTypeById = new Map();
  for (const row of pokemonTypes) {
    const id = Number(row.pokemon_id);
    if (id >= 1 && id <= MAX_DEX_ID && Number(row.slot) === 1) {
      primaryTypeById.set(id, typeNameById.get(Number(row.type_id)) || 'Normal');
    }
  }

  const orderedEntries = [];
  for (let id = 1; id <= MAX_DEX_ID; id++) {
    const key = String(id).padStart(3, '0');
    const prev = existing[key];
    const name = (prev && prev.name) || englishNameById.get(id);
    if (!name) throw new Error(`Missing English name for Pokédex #${id}`);
    const type = primaryTypeById.get(id) || (prev && prev.type) || 'Normal';
    const filename = (prev && prev.filename) || `${key}-${slugify(name)}.png`;
    const entry = {
      name,
      type,
      filename,
      image: `images/${filename}`,
      fallbackUrl: `${POKEAPI_SPRITE_BASE}/${id}.png`
    };
    if (legendaryById.has(id)) entry.legendary = true;
    if (mythicalById.has(id)) entry.mythical = true;
    orderedEntries.push([key, entry]);
  }

  await fs.writeFile(DATA_PATH, serialiseOrderedObject(orderedEntries), 'utf-8');
  console.log(
    `Saved ${orderedEntries.length} Pokémon into data/pokemon.json (${legendaryById.size} legendary, ${mythicalById.size} mythical).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
