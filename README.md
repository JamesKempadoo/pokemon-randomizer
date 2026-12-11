# Pokémon Randomizer (Gen 1 — Original 151)

An ultra-lightweight, OBS-ready visual randomizer that rotates through images from `data/pokemon.json` (or any custom JSON/folder), lands on a cryptographically fair random selection, and displays the chosen Pokémon with its display name and image filename.

## Low-Memory & Low-RAM Design (< 10 MB)

- **Tiny Total Repo Footprint**: ~100 KB total without downloaded images, and **< 1 MB total** even after downloading all 151 local sprites (`96×96` crisp PNGs, ~2–4 KB each).
- **Virtualized 9-Tile Roulette**: Reuses a fixed pool of **9 DOM tiles** (`~324 KB` decoded image memory total) instead of rendering 60+ images at once.
- **Zero Canvas / Zero Blur Layers**: No full-screen `<canvas>` (saves ~8+ MB) and no `backdrop-filter: blur` (saves 5–15 MB of OBS/CEF GPU textures).
- **Bounded Lazy Blob Cache**: Loading a custom local folder only keeps up to 16 active `ObjectURL`s in memory at once and automatically revokes older ones.
- **0% Idle CPU**: No background loops or infinite idle animations while sitting on stream.

## OBS Studio Setup (Stays On Stream + Easy Trigger)

1. Start the built-in zero-dependency local server:
   ```powershell
   npm start
   ```
2. **Add the Persistent Stream Overlay (OBS Browser Source)**:
   - In OBS, add a **Browser** source:
     - **URL**: `http://localhost:3000/?obs=1&controls=0`
     - **Width × Height**: Set to **any size you want** (e.g., `800×360` or `500×230`) — the overlay is **100% see-through** and automatically scales to fit whatever Browser Source dimensions you set (or you can simply drag the corner handles right inside OBS!).
   - Leave it visible on your scene — it displays cleanly over gameplay with outlined text, stays on your latest pick, and idles at ~0% CPU.
3. **Trigger Spins Effortlessly (pick any method)**:
   - **OBS Custom Browser Dock (Recommended)**:
     - In OBS go to **Docks → Custom Browser Docks…**
     - Name: `Pokemon Spin` | URL: `http://localhost:3000/?dock=1`
     - Click **SPIN ON STREAM** (or press `Space` while focused) anytime — it spins the overlay live and shows the latest pick right inside your dock!
   - **Stream Deck / Macro / Hotkey**:
     - Send an HTTP request (`GET` or `POST`) to `http://localhost:3000/api/spin` (or run `trigger-spin.bat`).
   - **Browser Control Panel**:
     - Open `http://localhost:3000/` on your second monitor and click **Trigger OBS Spin**.

### URL Parameters for OBS

| Parameter | Values | Effect |
| --- | --- | --- |
| `obs=1` | `1` | Clean transparent overlay mode (hides setup UI & history) |
| `controls=0` | `0` | Hides the on-screen Spin button (for dock/hotkey triggering) |
| `dock=1` | `1` | Compact OBS Custom Browser Dock controller |
| `mode` | `roulette` \| `spotlight` | Sets animation mode |
| `bg` | `transparent` \| `green` \| `dark` | Background style (default `transparent` see-through in OBS mode; `green` = `#00ff00` chroma key) |
| `panel` | `transparent` \| `dark` | Optional dark tinted card backing in OBS mode (`transparent` by default) |
| `scale` | e.g. `0.75`, `1.25` | Optional manual scale override (auto-fits OBS Browser Source size by default) |
| `sound=0` | `0` | Starts muted |
| `norepeats=1` | `1` | Prevents duplicate picks until pool reset |
| `autospin=1` | `1` | Spins automatically when the OBS source loads/refreshes |

## Using Local Images (`images/`)

### Download all 151 lightweight Gen 1 sprites (~0.5 MB total)
```powershell
npm run download-images
```

### Use your own custom images in `images/`
1. Place `.png`, `.jpg`, `.webp`, `.gif`, or `.svg` files in `images/`.
2. Run:
   ```powershell
   npm run sync-images
   ```
   Or load any custom `.json` file or folder directly in the browser via **Load JSON** / **Load Folder**.

## Font (`VT323-Regular`)

The UI is styled with **VT323-Regular**:
- Automatically loads from your local system fonts or `fonts/VT323-Regular.ttf` if you drop the `.ttf` file into `fonts/` for 100% offline use.
- Automatically falls back to Google Fonts (`VT323`) when online so it works in OBS Browser Source immediately without manual installation.
