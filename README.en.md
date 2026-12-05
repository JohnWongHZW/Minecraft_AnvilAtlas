# Minecraft_AnvilAtlas

[简体中文](README.md) | **English**

A local visual builder that converts **Minecraft Java Edition worlds** into **pure static 3D web showcases**. Visitors can walk, fly, open doors, and teleport via a top-down atlas directly in any modern browser—no Minecraft client or Java game server required.

The tool ships with a local web studio (Python + Flask) featuring **automatic English / Chinese language detection**, a **side-by-side Top-Down Atlas + Live 3D Preview** workspace, and a 5-tab Minecraft-styled deck. Upload a world to generate an automatic top-down map, crop your showcase region with rectangle/circle/polygon tools, inspect the 3D scene immediately on the right, optionally place teleport landmarks, swap music/SFX with a pixel-art audio player, or add an optional Elytra flight racing mode.

![Dual-Stage Top-Down Atlas & Live 3D Preview Studio](docs/en-map-editor.png)

---

## Key Features

1. **Java World to Static 3D Web Showcase**
   - Reads modern Java Edition Overworld Anvil chunks (`.mca`) directly and bakes multi-level distant, mid, shell, and close-range block meshes offline.
   - Uses a dual-worker chunk meshing pool, smooth multi-tier LOD transitions, real-time Minecraft block-light propagation (lanterns, sea lanterns, and glow blocks naturally illuminate surroundings at night), and on-demand idle rendering so both laptops and phones stay smooth.
   - Built-in pure-shader daylight & night sky dome (smooth time-of-day scrubbing with drifting clouds, vivid midnight starfield, Milky Way, lunar maria, and solar corona—zero external skybox textures).
2. **Visual World Boundary Cropping**
   - Automatically renders a top-down atlas right after uploading your world—no separate map image needed.
   - Crop with **Rectangle, Circle, or Freehand Polygon** tools. Outside chunks are trimmed at build time and automatically synced to the in-game minimap, `M` full-screen atlas, and boundary fence.
3. **Interactive Landmarks & Descriptions (Optional)**
   - Skip this tab completely if you just want a pure free-roam showcase.
   - When building a guided tour, click the zoomable atlas to drop pins, edit Y height, name, and description, and click **Inspect 3D** to jump the preview camera straight there.
4. **Live Embedded 3D Preview & Static Deployment**
   - Once converted, explore your 3D world right inside the studio; editing landmarks, courses, or media syncs in a fraction of a second via **Sync Preview** without re-meshing terrain.
   - Exported pages launch straight into the 3D world (no redundant lobby screen). Upload the output folder to any static host, or keep the default `offline.js` bundle enabled so `index.html` opens directly by double-clicking from local disk.
5. **Elytra Flight Racing Mode (Optional)**
   - Toggle **Enable Elytra Race Mode** to add gameplay. Use **Auto-Design Course** for roof-aware route generation or place Start, Checkpoint, Gunpowder, and Finish waypoints manually with built-in distance/angle sanity checks.
   - When enabled, the exported page displays a **Switch to Race Mode** button at the bottom-right where players glide through rings, collect gunpowder for firework boosts, and race the clock.
6. **Audio & Skin Customization (MC-Styled Player)**
   - Ships with a complete ready-to-play default audio & skin pack with built-in preview bars.
   - Allows customizing **background music, world boundary alert, race SFX**, and **checkpoint/finish skins**; UI clicks, doors, and footsteps automatically keep authentic vanilla Minecraft sounds.
7. **Automatic Bilingual UI (English / Chinese)**
   - Both the local Studio and exported 3D showcase webpages automatically detect the user's system/browser language (Chinese for `zh*` locales, English otherwise) and provide an instant language toggle.

![Custom Audio & Skin Panel](docs/en-world-preview.png)

---

## Requirements & Quick Start

Before starting, prepare two items:
- **Python 3.10+** and a modern browser (Edge / Chrome / Firefox)
- **A local Minecraft Java Edition client JAR** (e.g. `.minecraft/versions/1.21.11/1.21.11.jar`), used to extract vanilla block models, textures, and GUI icons (the first build also caches PrismarineJS block/collision metadata locally).

### Option 1: One-Click Launcher (Recommended)

The launcher automatically checks Python 3.10+, creates `.venv` and installs dependencies on first run, picks a free port if `8770` is busy, and opens the Studio in your browser:

- **Windows**: Double-click `run.bat` in the project folder
- **macOS / Linux**:
  ```bash
  chmod +x run.sh
  ./run.sh
  ```

### Option 2: Manual Command Line

```bash
# 1. Create and activate a virtual environment
python -m venv .venv

# Windows (PowerShell)
.\.venv\Scripts\Activate.ps1

# macOS / Linux
source .venv/bin/activate

# 2. Install dependencies
python -m pip install -r requirements.txt

# 3. Launch the local Studio
python studio.py
```

Open the printed URL (default `http://127.0.0.1:8770`) in your browser. Set `ANVIL_ATLAS_PORT` to specify a custom port (e.g. `ANVIL_ATLAS_PORT=8771 python studio.py`; occupied ports automatically step to the next free port).

---

## Standard Workflow

1. **Upload Save & Generate Atlas**
   - Pick a Java world ZIP, a world folder, or individual `region/r.X.Z.mca` files, then click **Generate Atlas**.
   - **Size tip**: Back up your world first and focus on your core build area (recommended ≤ 2000×2000 blocks) for fast scanning and crisp web performance.
2. **Crop Boundary & Convert Preview**
   - Draw a rectangle, circle, or polygon on the left atlas (click the first vertex, double-click, or click **Close Polygon** to close).
   - Provide your local Java client JAR path (the studio auto-detects official launcher & PrismLauncher versions sorted newest-first), choose your Y-axis range (span divisible by 4, max 252 blocks), and click **Convert & Preview**.
   - Fly around in the live right-hand 3D preview with `WASD`, toggle Walk/Fly with `F`, open doors with `E`, and inspect the world map with `M`.
3. **Place Landmarks (Optional)**
   - Switch to **Landmarks**, click inside the green crop region on the atlas to place pins (surface height + 2 is auto-filled), edit names/descriptions, and click **Inspect 3D** to verify angles.
4. **Design Race Courses & Customize Media (Optional)**
   - Enable **Elytra Race Mode** to auto-generate or manually plot courses, fine-tune radii/gunpowder points, and click **Test-Fly in Preview**.
   - Preview and replace background music, boundary alerts, race SFX, and 64×64 PNG skins under **Audio & Skins**.
5. **Save Project JSON & Export Static Webpage**
   - Click **Save Project JSON** in the top bar so your boundaries, landmarks, courses, and media choices are preserved.
   - Click **Export Static Webpage** to generate a timestamped folder. If you are deploying to a web server and don't need local double-click support, uncheck **offline.js** to cut output size roughly in half.

![Optional Elytra Race Mode Live Preview](docs/en-race-preview.png)

---

## Rebuilding After Map Updates

World builds evolve over time. When your Minecraft map changes:
1. Open the Studio and click **Load Project JSON** to restore your saved configuration;
2. Upload your updated Java save and click **Generate Atlas**;
3. Your exact crop boundary, landmarks, and race courses stay intact—simply click **Convert & Preview** and export again.

---

## Supported World Formats

| Format | How Studio Handles It |
|---|---|
| **Java World Folder / World ZIP** | Supported directly. Extracts Overworld `region/r.X.Z.mca` terrain and skips entities, Nether, and End. |
| **Individual `.mca` Region Files** | Supported directly. Pick from the Overworld `region/` directory (`poi/` and `entities/` contain no block terrain). |
| **Bedrock `.mcworld` or `db/` Folder** | Automatically detected with guidance. Convert a copy to modern Java Anvil first using [Chunker](https://github.com/HiveGamesOSS/Chunker). |
| **`.schem` / `.schematic` / `.litematic` / `.nbt`** | Partial blueprints. Paste into a Java world using WorldEdit, Litematica, or Structure Blocks, save, and import that world. |
| **Legacy `.mcr` Region Format** | Open a copy in a compatible modern Java client to upgrade chunks to modern Anvil (`sections/block_states`) first. |

---

## Repository Layout

| Path | Role |
|---|---|
| `run.bat`, `run.sh` | One-click launchers for Windows / macOS / Linux (auto venv, deps, and browser launch) |
| `studio.py`, `i18n.py` | Local Flask server, smart port fallback, client JAR scanner, EN/ZH detection & job orchestration |
| `import_world.py`, `preview.py` | World format validation and fast top-down atlas scanner |
| `build.py`, `starter.py` | World cropping pipeline, tight overhead map crop, vanilla GUI icon extraction & static export |
| `media.py`, `defaults/`, `course_export.py` | Default audio/skin pack manager, media validator & race course exporter |
| `templates/`, `static/` | Studio UI, Minecraft theme CSS, EN/ZH dictionary & interactive atlas editor |
| `tools/` | Anvil NBT decoder, multi-tier shell/mid/distant mesh bakers, vanilla state exporter, atlas & offline bundler |
| `template/` | Exported Three.js web runtime (sightseeing, bilingual UI, atlas teleport, procedural sky & optional racing) |

---

## Origin & Live Showcase

This project originated from the **Pixel SIT** campus recreation project by the **SIT Minecraft Axolotl Club** (Shanghai Institute of Technology). Parts of the 3D web viewer and atlas integration have also been merged into the club's open-source map deployment:

- Club LiveAtlas Repository: [https://github.com/SIT-Minecraft-Axolotl-Club/LiveAtlas](https://github.com/SIT-Minecraft-Axolotl-Club/LiveAtlas)
- Pixel SIT Live 3D Showcase: [https://www.sitmc.club/realscene](https://www.sitmc.club/realscene)
- Full *Pixel SIT* Offline Package (extract & play): [https://cloud.sitmc.club/s/gv4fJ](https://cloud.sitmc.club/s/gv4fJ)

## License & Third-Party Asset Notice

- **Source Code License**: The builder source code and web runtime templates in this repository are released under the [MIT License](LICENSE) (bundled Three.js retains its [MIT License](template/vendor/three-LICENSE.txt)).
- **Default Demo Assets Notice**: The bundled default audio and skin assets under `defaults/` are included solely for non-commercial learning and local demonstration and are **not** covered by the MIT License:
  - **World boundary alert** (`defaults/audio/paimon-boundary.wav`): sourced from *Genshin Impact*
  - **Terrain crash & missed checkpoint SFX** (`defaults/audio/collision.mp3`, `defaults/audio/missed-ring.mp3`): sourced from public web assets
  - **Remaining default BGM, race SFX, vanilla interaction SFX & default skin** (`defaults/audio/` and `defaults/skins/axolotl.png`): sourced from *Minecraft*

All rights to the above third-party media belong to their respective copyright holders. If any bundled demo asset raises a copyright concern, **please contact the repository maintainer for immediate removal**. Before publicly deploying an exported showcase, please replace default assets as needed in the **Audio & Skins** tab; Minecraft Java client JARs and world saves are always supplied locally by the user.
