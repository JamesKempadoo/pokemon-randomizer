# Pokémon Randomizer (Gen 1 — Original 151, OBS-Ready & Low Memory)

A lightweight, broadcast-ready visual randomizer built for **OBS Studio** and low RAM/disk footprint (< 10 MB total). It visually rotates through Pokémon images from `data/pokemon.json` (or any custom JSON file / local image folder), picks a cryptographically fair random Pokémon, and presents the image alongside its name and filename.

## Memory & Footprint Design (< 10 MB)

- **Tiny repo size**: All code + manifests total **~80 KB**; even downloading all 151 `96×96` PNG sprites locally takes only **~0.5 MB** on disk.
- **Virtualized 9-tile roulette**: Reuses a fixed pool of **9 DOM tiles** (`~324 KB` decoded image RAM for `96×96` sprites) instead of mounting dozens of images at once.
- **No `<canvas>` or `backdrop-filter`**: Eliminates multi-megabyte full-screen pixel buffers and GPU blur textures inside OBS CEF.
- **Bounded lazy `ObjectURL` cache (max 16)**: Loading a local folder only decodes visible images and revokes off-screen blobs automatically.
- **Zero idle CPU/animations**: Stops all `requestAnimationFrame` work immediately when not spinning.

## Quick Start

### Option 1: Run locally (Recommended for OBS Remote Spin)
```bash
npm start
```
- **Control Dashboard**: `http://localhost:3000`
- **OBS Browser Source URL**: `http://localhost:3000/?obs=1&controls=0`
- **Remote Spin Trigger** (Stream Deck / hotkey / browser): `http://localhost:3000/api/spin`

### Option 2: Open directly without Node
Open `index.html` in a browser (or load it as a **Local File** in OBS Browser Source).

## Setting Up in OBS Studio

1. In OBS, add a **Browser** source.
2. Set **URL** to:
   - `http://localhost:3000/?obs=1&controls=0` *(transparent background, no buttons — trigger spins from your dashboard tab or Stream Deck via `/api/spin`)*
   - Or `http://localhost:3000/?obs=1&autospin=1&controls=0` *(automatically spins every time you show/refresh the source)*
   - Or `http://localhost:3000/?obs=1` *(keeps the Spin button if you want to right-click → **Interact** in OBS)*
3. Set **Width** to `800` and **Height** to `460` *(keeping dimensions tight also minimizes OBS browser RAM!)*.
4. *(Optional)* Enable **Shutdown source when not visible** and **Refresh browser when scene becomes active** for lowest RAM usage when hidden.

### Supported URL Parameters

| Parameter | Values | Purpose |
| :--- | :--- | :--- |
| `obs` | `1` | Clean transparent overlay mode (hides header, file loaders, history) |
| `controls` | `0` | Hides the Spin button & toggles |
| `autospin` | `1` | Spins automatically as soon as the page loads |
| `bg` | `transparent`, `green`, `dark` | Background mode (`green` = `#00ff00` chroma key) |
| `mode` | `roulette`, `spotlight` | Animation style |
| `sound` | `0` | Mute built-in Web Audio ticks/fanfare |
| `norepeats` | `1` | Prevent duplicate picks until pool reset |

## Local Images (`images/`)

By default, the app uses local images in `images/` if present and falls back to lightweight `96×96` PokéAPI sprites if not downloaded yet.

- **Download all 151 lightweight sprites locally (~0.5 MB total)**:
  ```bash
  npm run download-images
  ```
- **Use your own images in `images/`**:
  Drop `.png`, `.jpg`, `.webp`, `.gif`, or `.svg` files into `images/` and run:
  ```bash
  npm run sync-images
  ```
  You can also load any custom JSON file or folder live via **Load JSON** / **Load Folder** in the dashboard.
