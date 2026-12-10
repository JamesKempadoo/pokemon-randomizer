# Pokémon Randomizer (Gen 1 — Original 151)

A visual randomizer web app that spins through Pokémon images from a configurable manifest file (`data/pokemon.json`) or local image folder, lands on a cryptographically fair random selection, and presents the chosen Pokémon alongside its display name and image filename.

## Features

- **All 151 Original Kanto Pokémon** pre-configured in `data/pokemon.json` (`#001 Bulbasaur` through `#151 Mew`).
- **Two Visual Rotation Modes**:
  - **Roulette Reel** — Smoothly decelerating horizontal arcade spinner with a glowing center needle.
  - **Spotlight Shuffle** — Rapid Pokédex-style image cycling that slows down tick-by-tick before locking onto your pick.
- **Load From a Specific File or Folder**:
  - Reads from `data/pokemon.json` by default (with automatic local `images/` detection and official artwork fallback).
  - Click **Load JSON File** to load any custom `.json` list of images.
  - Click **Load Image Folder** to pick any folder of images directly from your computer — names are automatically formatted from filenames while displaying the exact image filename.
- **No Repeats Mode** — Prevents picking the same Pokémon twice until you click **Reset Pool**.
- **Synthesized Sound FX & Confetti** — Built-in Web Audio ticks and fanfare (toggleable) with zero external audio files.
- **Recent Picks History** — Click any previous roll to inspect it again.
- **Zero Dependencies** — Pure HTML, CSS, JavaScript, and built-in Node.js modules.

## Quick Start

### Option 1: Open directly
Open `index.html` in any modern browser.

### Option 2: Run the built-in local server
```bash
npm start
```
Then open `http://localhost:3000`.

## Using Local Images (`images/`)

By default, the app checks whether local images exist inside `images/` (e.g., `images/001-bulbasaur.png`) and automatically falls back to official PokéAPI artwork URLs if you haven't downloaded them locally yet.

### Download all 151 Gen 1 PNGs locally (for 100% offline use)
```bash
npm run download-images
```

### Use your own custom images in `images/`
1. Place your `.png`, `.jpg`, `.webp`, `.gif`, or `.svg` files inside `images/`.
2. Run:
   ```bash
   npm run sync-images
   ```
   This regenerates `data/pokemon.json` and `data/pokemon-data.js` from the contents of `images/`.

## Custom JSON Format

When using **Load JSON File**, your `.json` file can be either an array of objects or an array of image paths/URLs:

```json
[
  {
    "id": 25,
    "name": "Pikachu",
    "type": "Electric",
    "filename": "025-pikachu.png",
    "image": "images/025-pikachu.png"
  }
]
```

## Project Structure

```text
pokemon-randomizer/
├── index.html                   # App UI
├── styles.css                   # Theme, roulette & spotlight animations
├── app.js                       # Randomizer engine, audio FX, custom file/folder loaders
├── data/
│   ├── pokemon.json             # Manifest of all 151 Gen 1 Pokémon
│   └── pokemon-data.js          # file://-compatible JS mirror of pokemon.json
├── images/                      # Optional local image folder
├── scripts/
│   ├── serve.mjs                # Zero-dependency local HTTP server
│   ├── download-images.mjs      # Downloads all 151 Gen 1 PNGs into images/
│   └── sync-images.mjs          # Generates data/pokemon.json from images/
└── package.json
```
