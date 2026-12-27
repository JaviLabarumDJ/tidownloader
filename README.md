<p align="center">
  <img src="docs/screenshots/logo.svg" alt="tidownloader" width="96" height="96">
</p>

<h1 align="center">tidownloader</h1>

<p align="center">
  <strong>Self-hosted music downloader for your Tidal subscription.</strong>
  <br>
  Lossless FLAC, MP3 320, M4A, search, themes, multi-language, file manager.
  <br><br>
  <a href="https://github.com/JaviLabarumDJ/tidownloader"><img src="https://img.shields.io/badge/version-0.2.0-00d4c5?style=flat-square" alt="version"></a>
  <a href="https://github.com/JaviLabarumDJ/tidownloader/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-a78bfa?style=flat-square" alt="license"></a>
  <a href="https://github.com/JaviLabarumDJ/tidownloader/releases/latest"><img src="https://img.shields.io/badge/release-v0.2.0-10b981?style=flat-square&logo=github&logoColor=white" alt="releases"></a>
  <a href="https://github.com/JaviLabarumDJ/tidownloader/actions"><img src="https://img.shields.io/badge/tests-92%20passing-10b981?style=flat-square" alt="tests"></a>
  <a href="https://github.com/JaviLabarumDJ/tidownloader"><img src="https://img.shields.io/badge/python-3.10%2B-3776ab?style=flat-square&logo=python&logoColor=white" alt="python"></a>
</p>

<p align="center">
  <a href="#-features">Features</a> &nbsp;·&nbsp;
  <a href="#-screenshots">Screenshots</a> &nbsp;·&nbsp;
  <a href="#-quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#-configuration">Configuration</a> &nbsp;·&nbsp;
  <a href="#-api">API</a> &nbsp;·&nbsp;
  <a href="#-development">Development</a> &nbsp;·&nbsp;
  <a href="#-license">License</a>
</p>

---

## ✨ Features

- 🎵 **All the formats Tidal serves** — MP3 128/256/320, M4A (AAC 320), FLAC lossless
- 📋 **Smart Tracklist File Importer** — drag & drop `.txt`, `.csv` or `.m3u` lists (no 200-line cap) with live best-match resolution, alternative picker & inline re-search
- 🎛️ **SoundCloud Mashups & Verified Download Checker** — search DJ mashups/edits, verify live download links (SoundCloud Free Download, Dropbox, Google Drive, Hypeddit, PumpYourSound, ToneDen), preview audio inline & auto-import from your PC Downloads folder
- 🔍 **Built-in Tidal search** for tracks, albums, playlists, artists and videos
- 🎧 **Studio Audio Cockpit UI** — 1-click profiles (DJ Mode, Audiophile FLAC, Fast & Light), PC folder browser dialog, instant audio preview player dock & 5 themes
- 📋 **Single quality selector** with smart fallback (HI_RES → LOSSLESS automatically)
- 📁 **File manager** — browse, delete files and entire folders
- 🎨 **5 themes** — 2 dark + 3 light variants, all with smooth transitions
- � **Multi-language** — English & Spanish out of the box, easy to extend
- � **Per-track live progress** with segment-level percentage
- 🚀 **Concurrent downloads** within a job (1–4 tracks in parallel)
- 🐳 **Docker Compose ready** — bind mounts for downloads, queue, and session
- 🔒 **OAuth device-link login** — no passwords stored, uses your Tidal subscription
- 📂 **Local folder sync** — pick a folder on your computer with the browser's native picker; finished files land there automatically
- 🌐 **Browser-native folder picker** via the File System Access API (Chrome, Edge, Firefox 111+, Safari)
- 💾 **Stateful queue** — survives container restarts (SQLite)
- 🎵 **Metadata tagging** — ID3v2 for MP3, FLAC tags for lossless, MP4 atoms for M4A
- 🖼️ **Cover art** embedded + sidecar `cover.jpg` per album
- 🎼 **M3U8 playlists** generated automatically
- 📝 **Lyrics embedding** when available
- �️ **Keyboard shortcuts** (`/` to focus URL, `Esc` to close modals)

## 📸 Screenshots

### Queue with per-track progress (light theme)
<p align="center"><img src="docs/screenshots/queue-with-jobs.png" alt="Queue with jobs"></p>

### Search Tidal — grouped by type with filter chips
<p align="center"><img src="docs/screenshots/search.png" alt="Search"></p>

### Library — file manager with tree view and delete actions
<p align="center"><img src="docs/screenshots/library.png" alt="Library"></p>

### Settings — minimal essential fields, advanced collapsible
<p align="center"><img src="docs/screenshots/settings-with-folder.png" alt="Settings"></p>

## 📂 Local folder

The web UI lets you **pick a folder on your computer** using the browser's native dialog (the same one you see when you do File → Open Folder in your OS). Files that finish downloading are then synced there automatically.

- Open **Settings → Local folder → Choose folder…**
- Your browser shows its native folder picker (Chrome, Edge, Firefox 111+, Safari)
- Pick any folder on your machine — it's remembered across page reloads (stored in IndexedDB)
- As each track completes, the app fetches it from the server and writes it to your folder
- **Sync all now** copies every existing file in one click

> **Note**: the sync happens client-side. The Docker container still does the actual download (FLAC decryption, MP3 transcode, etc.) — the local folder is just where the finished files end up.

### Themes — 5 variants, pick your vibe

| | | |
|---|---|---|
| 🟦 **Dark Cyan** (default) | � **Dark Magenta** | ⬜ **Light Cyan** |
| 🟪 **Light Violet** | 🟩 **Light Mint** | |

## 🚀 Quick start

### Standalone Executables (Windows, macOS, Linux)

No Python or Docker installation required:

1. Download the executable for your OS from **[Releases](https://github.com/JaviLabarumDJ/tidownloader/releases/latest)**:
   - 🪟 **Windows (x64)**: [`tidownloader-windows-x86_64.zip`](https://github.com/JaviLabarumDJ/tidownloader/releases/download/v0.2.0/tidownloader-windows-x86_64.zip)
   - 🪟 **Windows (ARM64)**: [`tidownloader-windows-arm64.zip`](https://github.com/JaviLabarumDJ/tidownloader/releases/download/v0.2.0/tidownloader-windows-arm64.zip)
   - 🍏 **macOS (Apple Silicon M1/M2/M3/M4)**: [`tidownloader-macos-arm64.zip`](https://github.com/JaviLabarumDJ/tidownloader/releases/download/v0.2.0/tidownloader-macos-arm64.zip)
   - 🍏 **macOS (Intel x64)**: [`tidownloader-macos-x86_64.zip`](https://github.com/JaviLabarumDJ/tidownloader/releases/download/v0.2.0/tidownloader-macos-x86_64.zip)
   - 🐧 **Linux (x64)**: [`tidownloader-linux-x86_64.tar.gz`](https://github.com/JaviLabarumDJ/tidownloader/releases/download/v0.2.0/tidownloader-linux-x86_64.tar.gz)
   - 🐧 **Linux (ARM64)**: [`tidownloader-linux-arm64.tar.gz`](https://github.com/JaviLabarumDJ/tidownloader/releases/download/v0.2.0/tidownloader-linux-arm64.tar.gz)
2. Extract the archive.
3. Run `tidownloader-web` (double-click on Windows / run `./tidownloader-web` in terminal on Linux & macOS) — it starts the server and opens your browser automatically at `http://localhost:8000`.
4. Alternatively, use `tidownloader <urls>` for the direct command-line interface.

### Docker Compose (recommended)

```bash
git clone https://github.com/JaviLabarumDJ/tidownloader.git
cd tidownloader
docker compose up -d --build
# Open http://localhost:8000
```

That's it. The app boots, you log in with Tidal, and you're done.

Downloads land in `./downloads/` (bind-mounted). The session + queue database persist in `./data/`.

### Bare metal

```bash
git clone https://github.com/JaviLabarumDJ/tidownloader.git
cd tidownloader
python3 -m venv .venv
.venv/bin/pip install -e .

# CLI
.venv/bin/tidownloader --login
.venv/bin/tidownloader https://tidal.com/playlist/<uuid>

# Web UI
.venv/bin/tidownloader-web --port 8000
# Open http://localhost:8000
```

## ⚙️ Configuration

All settings live in `./data/config.json` and are editable from the web UI (`Settings` tab). The first thing you'll see:

| Setting | Default | What it does |
| --- | --- | --- |
| **Download folder** | `/downloads` | Where files land. Must be a Docker bind-mount. |
| **Quality** | `mp3_320` | `mp3_128`, `mp3_256`, `mp3_320`, `m4a`, or `flac` |
| **Embed lyrics** | ✓ | Fetch and embed lyrics in tags |
| **Cover.jpg sidecar** | ✓ | Save `cover.jpg` next to tracks |
| **Concurrent downloads** | `1` | Tracks in parallel (1–4, Tidal rate-limits beyond) |
| **Skip existing files** | ✓ | Don't re-download if already on disk |

Everything else (folder template, filename template, padding, padding, M3U8, fallback language, retry count, etc.) lives in the **Advanced** disclosure.

### Quality → Tidal API mapping

| User-facing | Source from Tidal | Re-encoded? | Notes |
| --- | --- | --- | --- |
| `mp3_128` | HIGH (AAC 320) | ✓ → MP3 128 | Smallest files |
| `mp3_256` | HIGH (AAC 320) | ✓ → MP3 256 | Balanced |
| `mp3_320` (default) | HIGH (AAC 320) | ✓ → MP3 320 | Best MP3 |
| `m4a` | HIGH (AAC 320) | — | Tidal's native AAC |
| `flac` | HI_RES_LOSSLESS → LOSSLESS | — | Lossless, with FLAC fallback |

> **Note**: Tidal doesn't serve MP3 natively — only AAC inside M4A. The MP3 options re-encode the lossy AAC stream with `ffmpeg`.

### Folder & filename templates

```
{albumartist}    {artists}        {album}        {title}
{tracknum}       {discnum}        {year}         {date}
{isrc}           {upc}            {quality}      {ext}
{playlist}       {playlistnum}    {playlistowner}
```

Default album folder is `{albumartist} - {album}`, default filename is `{tracknum:02d} - {title}`. Override from Settings → Advanced.

## 📡 API

All endpoints under `/api/`. JSON in, JSON out.

### Auth

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/auth/status` | Current login state |
| POST | `/api/auth/login` | Start OAuth device flow, returns URL + code |
| POST | `/api/auth/logout` | Clear the session |

### Downloads

| Method | Path | Body |
| --- | --- | --- |
| GET | `/api/downloads` | — |
| POST | `/api/downloads` | `{url, quality?, download_path?}` |
| GET | `/api/downloads/{id}` | — |
| DELETE | `/api/downloads/{id}` | — |
| POST | `/api/downloads/{id}/retry` | — |

### Search

| Method | Path | Body |
| --- | --- | --- |
| GET | `/api/search?q=metallica` | — |

Returns tracks, albums, playlists, artists and videos with their canonical Tidal URL.

### Library

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/files` | Flat list |
| GET | `/api/files/tree` | Grouped by folder (for the file manager) |
| GET | `/api/files/{path}` | Download a single file |
| DELETE | `/api/files/file/{path}` | Remove a file |
| DELETE | `/api/files/folder/{path}` | Remove a folder recursively |

### Settings & misc

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/settings` | Current settings + UI schema |
| PUT | `/api/settings` | Update settings (JSON merge) |
| POST | `/api/settings/reset` | Restore defaults |
| GET | `/api/themes` | List of available UI themes |
| GET | `/health` | Health probe |

### Example: search and queue

```bash
# Find an album
curl 'http://localhost:8000/api/search?q=coldplay' | jq '.results[] | select(.kind == "album")'

# Queue the first hit
curl -X POST http://localhost:8000/api/downloads \
  -H 'Content-Type: application/json' \
  -d '{"url": "https://tidal.com/album/12345", "quality": "flac"}'
```

## 🐳 Docker Compose reference

```yaml
services:
  tidownloader:
    build: .
    image: tidownloader:latest
    container_name: tidownloader
    restart: unless-stopped
    ports: ["8000:8000"]
    volumes:
      - ./downloads:/downloads     # downloads land here on the host
      - ./data:/data               # Tidal session + queue database
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8000/api/health"]
      interval: 30s
```

The `data/` volume is critical — losing it means re-logging in to Tidal. Back it up.

## � Customisation

### Change the port

Edit `docker-compose.yml`:
```yaml
ports:
  - "9000:8000"   # host:container
```

### Change the download path

Either from **Settings → Download folder**, or per-job via the **Advanced** options on the add-form.

### Add a new language

Edit `src/tidownloader/web/static/i18n.js` and add a new entry:

```js
const I18N = {
  en: { ... },
  es: { ... },
  fr: {  // ← new
    "nav.queue": "File d'attente",
    ...
  },
};
```

Then register it in `AVAILABLE_LOCALES`:

```js
const AVAILABLE_LOCALES = [
  { code: "en", label: "English", flag: "🇬🇧" },
  { code: "es", label: "Español", flag: "🇪🇸" },
  { code: "fr", label: "Français", flag: "🇫🇷" },
];
```

Done. The sidebar language switcher picks it up automatically.

## 🛠️ Development

### Run from source

```bash
git clone https://github.com/JaviLabarumDJ/tidownloader.git
cd tidownloader
python3 -m venv .venv
.venv/bin/pip install -e '.[dev]'
```

### Build Standalone Executables (PyInstaller)

```bash
# Install PyInstaller
.venv/bin/pip install pyinstaller

# Build binaries locally (creates dist/tidownloader and dist/tidownloader-web)
.venv/bin/pyinstaller --noconfirm --clean tidownloader.spec
```

### Test suite

```bash
.venv/bin/pytest tests/ -v
```

Tests cover (91 passed):
- URL parsing for all Tidal entity kinds
- AES-CTR + CBCS decryption round-trips
- End-to-end download with mocked Tidal API
- All web API endpoints
- Worker thread runs jobs and updates state
- Per-track progress serialization

### Project layout

```
tidownloader/
├── .github/workflows/
│   └── build-executables.yml Multiplatform CI/CD (Windows, macOS, Linux)
├── src/tidownloader/
│   ├── auth.py         OAuth device-link + session persistence
│   ├── api.py          URL parsing, fetching, search
│   ├── config.py       Settings dataclass + JSON persistence
│   ├── templates.py    Filename/folder template rendering
│   ├── manifest.py     DASH manifest, AES decryption, ffmpeg
│   ├── metadata.py     FLAC/MP3/M4A tagging, cover art, M3U8
│   ├── downloader.py   Per-track download orchestration
│   ├── web/            Flask app + JSON API + worker thread
│   │   ├── server.py
│   │   ├── queue.py
│   │   ├── templates/  Jinja2 web templates (index.html)
│   │   └── static/     Static assets (CSS, JS, SVG, i18n)
│   └── cli.py          argparse CLI
├── tidownloader.spec   PyInstaller build specification
├── docs/screenshots/   README images
├── tests/              pytest test suite (91 tests)
├── Dockerfile          Container build image
├── docker-compose.yml  Docker Compose configuration
└── pyproject.toml      Python project configuration
```

## ⚠️ Notes

- This tool uses **your own Tidal subscription**. You need an active HiFi or HiFi Plus plan for FLAC / hi-res.
- FLAC files are decrypted from Tidal's CDN using their own key service (standard Common Encryption / `cenc` AES-CTR).
- Tidal allows only one active stream per session, so the worker is single-threaded per job. Within a job you can run 1–4 tracks concurrently.
- Tidal's API occasionally changes. If something breaks, open an issue with verbose logs (`-v`).

## 📜 License

MIT — see [LICENSE](LICENSE).

---

> 💡 This project is for personal use with content you have already paid for through Tidal. Do not redistribute downloaded files.
