# Pokédex Randomiser

A visual roulette and shuffle randomiser for Pokémon (or any custom image folder/JSON), with OBS overlay and dock support. Rolled Pokémon are automatically removed from the pool, saved between sessions, and can be reset back to the full list anytime.

## Running the App

### GitHub Pages (Hosted Web App — Per-User Browser Cache)
You can host this app directly on **GitHub Pages** so anyone can open it in their browser with zero installs:
1. Push this repository to GitHub (on the `main` branch).
2. In your repository go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions** (the included [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) deploys only the static web files automatically on every push to `main`). You can also deploy straight from the `main` branch root (`.nojekyll` is included).
3. **Per-User Cache**: Every visitor's rolled pool, undo stack, recent picks, and OBS/display settings are saved privately in their own browser's `localStorage`, and Pokémon sprites are cached locally via `sw.js` for fast repeat spins.
4. **Backup & Transfer**: Use **Export Data** / **Import Data** in the top bar (or inside **Edit Pool**) to download or upload a complete JSON backup of your pool progress, recent picks, and settings at any time.

### Windows Local Server (Optional — for local `last-pick.txt` & Stream Deck)
1. Download and unzip this folder.
2. Double-click **`Start Randomiser.bat`** — it starts the local server automatically (using Node.js if installed, or Windows' built-in PowerShell otherwise) and opens **http://localhost:3000** in your browser.
3. Double-click **`Stop Randomiser.bat`** (or close the server window) when you're done.

### Using npm (Optional / Mac & Linux)
Requires [Node.js](https://nodejs.org/). From the project folder:

```powershell
npm start     # Start the local server on http://localhost:3000
npm restart   # Stop and restart the server
npm stop      # Stop the running server
```

## How to Use

- **Spin & Party Rolls**: Click **Pick Random Pokémon** or press `Space`. Use the **Roll** selector to roll **1 Pokémon**, a **Party of 3**, or a **Party of 6** (displayed together on both the main page and OBS overlay).
- **Mode**: Switch between **Roulette** (scrolling reel) and **Shuffle** (card shuffle).
- **Generations (Gen 1–9), Mythicals & Legendaries**: Toggle any combination of Generations 1–9 (up to all 1,025 Pokémon) with the `G1`–`G9` / `All` pills in the stage bezel (defaults to Gen 1), and use the separate **No Mythicals** (23 event-only Mythicals) and **No Legendaries** (71 Legendaries) toggles independently.
- **Sprites & Shiny Mode**: Pick a PokeAPI sprite style (Gen 1–9 Default, Gen 1–7 Classics, Gen 5 Animated, Gen 8 Box Icons, Pokémon HOME 3D, Official Artwork, or Showdown Animated) and optionally enable **All Shiny** or custom **Shiny Odds (%)**.
- **Spin Time**: Enter the spin duration in seconds (`0` for instant, up to `30` sec).
- **Pool Management, History & Data Backup**: **No Repeats** removes each pick and saves automatically (to your browser cache on GitHub Pages, or `data/pool-state.json` when running locally), along with your last 12 **Recent Picks**. Use **Undo Last** to restore the latest roll, **Edit Pool** to filter by Pokémon type or Legendary/Mythical status, toggle individual Pokémon, or copy rolled/remaining lists to your clipboard, **Export Data / Import Data** to back up, upload, or switch challenge profiles (including pool progress, history, and all settings), or **Reset** to restore the active pool.
- **Keyboard Shortcuts (Main Page)**: `Space` Spin · `T` Trigger OBS Spin · `H` Hide/Show OBS · `R` Re-show Last · `U` Undo Last.
- **Custom Images**: Use **Load JSON** or **Load Folder** in the header, or place images in `images/` and run `npm run sync-images`. To download the default sprites locally, run `npm run download-images`.
- **Last Pick Text File**: Every roll automatically writes the latest winner (e.g. `#025 Pikachu`, `#025 ★ Pikachu`, or the full party list) to `data/last-pick.txt` for OBS Text (GDI+) sources or stream bots.

## Using with OBS Studio

1. **Add the Stream Overlay**:
   - In OBS, add a **Browser** source and set the URL to:
     - **GitHub Pages**: `https://<your-username>.github.io/<repo>/?obs=1` (or click **Copy OBS URL** to include all your current layout/style settings).
     - **Local server**: `http://localhost:3000/?obs=1`
   - Resize the Browser source to any size you want — on-screen controls are always hidden on the OBS layer, and you can adjust the OBS background, **Alignment** (`Centre` / `Top` / `Bottom`), **Custom Banner Text**, **OBS Text Colour**, **Transparent Cards**, **Borderless Cards**, **Hide #Dex**, **Hide Name**, **Hide Pointer**, **Show Counter**, **Auto-Hide**, **Re-show Last**, **Hide / Show OBS**, **Overlay Scale**, **Reel Width**, **Card Size**, and **Reveal Size** live from the main screen.
2. **Trigger Spins on Stream** (pick any method):
   - **OBS Dock (works on GitHub Pages & Local)**: In OBS go to **Docks → Custom Browser Docks…** and add `<your-site-url>/?dock=1`. Inside OBS Studio, the Dock and Browser Source share the same OBS browser cache and sync live without any local server.
   - **Main Page**: Open the main page and click **▶ Trigger OBS Spin** (syncs with overlay tabs in the same browser on GitHub Pages, or directly with OBS Studio when running the local server).
   - **Stream Deck / Hotkey (Local Server)**: Send a `GET` or `POST` request to `http://localhost:3000/api/spin` (or `/api/reset-pool` to reset the pool).

### Optional URL Parameters

| Parameter | Values | Effect |
| --- | --- | --- |
| `obs=1` | `1` | OBS overlay mode (controls always hidden) |
| `bg` | `transparent` \| `green` \| `dark` | OBS overlay background (default `transparent`, also switchable live from the main screen) |
| `scale` | `0.5`–`2` | Fixed OBS overlay scale override (default auto-fits with live scale multiplier) |
| `width` | `400`–`1200` | OBS roulette strip width in px (default `780`, also adjustable live) |
| `itemscale` | `0.7`–`1.6` | OBS Pokémon card & shuffle box size multiplier (default `1`, also adjustable live) |
| `revealscale` | `0.7`–`1.6` | OBS winner reveal box size multiplier (default `1`, also adjustable live) |
| `transparentcards` | `1` | Makes the white interior of OBS cards transparent (also toggleable live) |
| `borderless` | `1` | Hides OBS card borders and frames for floating sprites (also toggleable live) |
| `hidedex` | `1` | Hides the `#001` Dex number on the OBS overlay |
| `hidename` | `1` | Hides Pokémon names on the OBS overlay (sprite-only) |
| `hidepointer` | `1` | Hides the roulette centre needle/pointers on the OBS overlay |
| `counter` | `1` | Displays a compact remaining pool counter on the OBS overlay |
| `align` | `centre` \| `top` \| `bottom` | Anchors the OBS overlay vertically inside the Browser Source |
| `banner` | up to 48 chars | Displays a custom header banner above the OBS overlay (also editable live) |
| `textcolour` | `#RRGGBB` | Overrides OBS label/name/banner text colour (also editable live) |
| `gens` | `1,2,3` or `all` | Active Pokémon generations in the pool (default `1`) |
| `nomythicals` | `1` | Excludes all 23 event-only Mythical Pokémon from the pool |
| `nolegendaries` | `1` | Excludes all 71 Legendary Pokémon from the pool |
| `count` | `1` \| `3` \| `6` | Number of Pokémon to roll per spin (single or party of 3 / 6) |
| `autohide` | `0`–`60` (sec) | Auto-hides the OBS overlay after reveal (`0` = stay visible, also adjustable live) |
| `shiny` | `off` \| `always` \| `odds` | Shiny sprite mode (default `off`, also adjustable live) |
| `shinyodds` | `0.1`–`100` | Percentage shiny chance when `shiny=odds` (default `2`) |
| `dock=1` | `1` | Compact OBS dock controller |
| `mode` | `roulette` \| `spotlight` | Animation mode |
| `duration` | `0`–`30` (sec) or ms | Spin duration (default `4` sec) |
| `gen` | `default`, `gen1-rb`, `gen1-yellow`, `gen2-gold`, `gen2-silver`, `gen2-crystal`, `gen3-frlg`, `gen3-emerald`, `gen4-hgss`, `gen4-platinum`, `gen5-bw`, `gen5-animated`, `gen6-xy`, `gen7-usum`, `gen8-icons`, `home`, `artwork`, `showdown` | Sprite generation / style |
| `norepeats=0` | `0` | Allows repeats instead of removing rolled Pokémon |
| `autospin=1` | `1` | Spins automatically when the overlay loads |
