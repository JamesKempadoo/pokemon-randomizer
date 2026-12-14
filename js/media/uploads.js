import { IMAGE_EXT_REGEX } from '../core/config.js';
import { extractEntriesFromJson, formatNameFromFilename, normaliseItem } from '../core/data.js';
import { isHttpOrigin } from '../core/storage.js';

/**
 * Creates dataset loaders for the default data/pokemon.json manifest as well as
 * custom JSON files and local image folders.
 */
export function createDatasetLoaders({ objectUrlCache, applyDataset, onImportBackup, setStatus }) {
  async function loadDefaultManifest() {
    objectUrlCache.clear();
    let rawList = null;

    try {
      const res = await fetch('data/pokemon.json', { cache: 'no-cache' });
      if (res.ok) {
        rawList = extractEntriesFromJson(await res.json());
      }
    } catch {
      // Handled below
    }

    if (!Array.isArray(rawList) || rawList.length === 0) {
      setStatus(
        !isHttpOrigin()
          ? 'Could not load data/pokemon.json directly from file://. Run "npm start" or click "Load JSON".'
          : 'Could not load data/pokemon.json.'
      );
      return;
    }

    const normalised = rawList.map((entry, idx) => normaliseItem(entry, idx));
    await applyDataset(normalised, 'data/pokemon.json', { isCustom: false, pixelSprite: true });
  }

  async function handleJsonUpload(file) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const isBackup =
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        (parsed.app === 'pokedex-randomiser' ||
          Array.isArray(parsed.removed) ||
          (parsed.pool && Array.isArray(parsed.pool.removed)));
      if (isBackup && onImportBackup) {
        await onImportBackup(file);
        return;
      }
      const list = extractEntriesFromJson(parsed);

      if (!list || list.length === 0) {
        setStatus('JSON must contain an array or keyed object of images.');
        return;
      }

      objectUrlCache.clear();
      const normalised = list.map((entry, idx) => normaliseItem(entry, idx));
      await applyDataset(normalised, file.name, { isCustom: true, pixelSprite: false });
    } catch (err) {
      setStatus(`Invalid JSON: ${err.message}`);
    }
  }

  async function handleFolderUpload(fileList) {
    const files = Array.from(fileList || [])
      .filter((f) => IMAGE_EXT_REGEX.test(f.name) || (f.type && f.type.startsWith('image/')))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    if (files.length === 0) {
      setStatus('No images found in that folder.');
      return;
    }

    objectUrlCache.clear();
    const folderName = files[0].webkitRelativePath
      ? files[0].webkitRelativePath.split('/')[0]
      : 'Selected Folder';

    const items = files.map((file, idx) => {
      const idMatch = file.name.match(/^(\d+)/);
      return normaliseItem(
        {
          id: idMatch ? Number(idMatch[1]) : idx + 1,
          name: formatNameFromFilename(file.name),
          filename: file.name,
          image: file.name,
          file
        },
        idx
      );
    });

    await applyDataset(items, `${folderName}/`, { isCustom: true, pixelSprite: false });
  }

  return { loadDefaultManifest, handleJsonUpload, handleFolderUpload };
}
