# ExiledOrb

[![CI](https://github.com/yurikoeth/exiled-orb/actions/workflows/ci.yml/badge.svg)](https://github.com/yurikoeth/exiled-orb/actions/workflows/ci.yml)

**All-in-one Path of Exile companion** — desktop overlay for PoE1 and PoE2.

ExiledOrb is an always-on-top desktop companion that monitors your clipboard and game log in real time to provide instant price checks, map-run tracking, AI-powered trade analysis, and character/build tools — using only sanctioned techniques (no memory reading, no input injection, official OAuth API only).

---

## Features

- **Price Check with Mod Tier Evaluation** — Copy any item in-game and get an instant price overlay. Each mod is evaluated against a local T1–T5 tier database with roll quality bars, combo detection (triple res, life+res, speed+damage), and price estimation.

- **Map Speedrun Tracker** — Automatically tracks your map runs via Client.txt zone events. Live timer, maps per hour, average clear time, fastest run, PB split comparisons, and a per-map leaderboard persisted to SQLite.

- **Campaign Timer** — Live campaign clock with act splits for PoE1 and PoE2, read from Client.txt area ids. Shows your delta against your personal best, best-ever ("gold") act times, and recent runs. Past runs and your PB are rebuilt from your existing Client.txt history on startup.

- **In-game HUD** — Optional compact strip over the game (default **F6**): campaign clock with PB delta, act and deaths, or the map timer while mapping. Click-through when locked; never takes focus from the game.

- **Build Plan from Path of Building** — Paste a PoB code or pobb.in link: the overlay shows the gem links for your current level and which gems are new at this stage.

- **Ask AI** — Claude (Opus) with web search for current patch notes and guides, a real conversation, and your live game state (zone, act, run pace, build, PoB stage) attached to every question. Optional Witch persona. Bring your own API key; it never leaves your machine except to Anthropic. Price checks get an optional "Ask Claude" button — nothing is sent per Ctrl+C.

- **Character and Gear Viewer** — Connects to your GGG account via OAuth2 (PKCE, official developer API) to load PoE1 and PoE2 characters. View equipped gear with socket colors and links, set build goals, run AI build analysis, and set an active build that Ask AI uses as context. Without OAuth, PoE2 characters are mined from Client.txt history and gear is captured via clipboard.

- **Market Browser** — Browse live poe.ninja prices across all item categories with search, 7-day trend indicators, and category filtering — proxied through Rust to avoid CORS restrictions and cached to keep lookups instant.

- **Leveling Guide** — Step-by-step guides for PoE1 (Acts 1–10, all 24 quest passive points) and PoE2 (Acts 1–4; 1.0 removed the Interludes, and Acts 5–6 steps are not in the guide yet — the campaign timer still splits them) with per-character checklists that auto-advance as you change zones.

- **Settings & Onboarding** — First-launch setup and an in-overlay Settings page: default game, per-game league override (auto-follows the current season otherwise), Client.txt auto-detect or custom path, overlay hotkey, and AI feature toggles.

> The overlay runs as a normal always-on-top window. The show/hide toggle (default **F5**, rebindable in Settings) is a **global hotkey** — it works while the game has focus. Esc navigates back within the overlay. Click-through transparency is on the roadmap.

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/price-check.png" width="30%" alt="Price check: mod tiers, poe.ninja price and the Witch's insight" />
  <img src="docs/screenshots/waystone.png" width="30%" alt="Waystone mod warnings" />
  <img src="docs/screenshots/maps.png" width="30%" alt="Map outcomes and run history" />
</p>
<p align="center">
  <img src="docs/screenshots/characters.png" width="30%" alt="Character gear from the GGG OAuth API" />
  <img src="docs/screenshots/market.png" width="30%" alt="Live poe.ninja market tab" />
  <img src="docs/screenshots/home.png" width="30%" alt="Home: character header, season and tabs" />
</p>

Left to right: Ctrl+C price check with mod tiers and the Witch's insight, waystone mod
warnings, map outcomes and run history; character gear via the GGG OAuth API, live
poe.ninja market, and the home screen with the character header pulled from Client.txt.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Desktop App | Tauri v2 (Rust backend + React 19 frontend) |
| Frontend | React 19, TypeScript (strict), Tailwind CSS v4 |
| State Management | Zustand (dedicated stores per feature) |
| Local Database | SQLite via tauri-plugin-sql (versioned migrations) |
| HTTP | Rust `reqwest` + rustls-tls (CORS-free, timeouts) |
| AI | Claude API (user provides their own key) |
| Monorepo | pnpm workspaces + Turborepo |
| Testing | Vitest (TS) + `cargo test` (Rust) |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the data-flow pipelines and design decisions.

---

## Installation

Requires Windows 10/11 (clipboard + log watching use Win32 APIs).

Download the latest installer from [Releases](https://github.com/yurikoeth/exiled-orb/releases) — `.exe` (NSIS, recommended) or `.msi` — run it, and launch **ExiledOrb** from the Start menu. No admin rights needed; it installs per-user.

> **Windows SmartScreen:** the installer is not yet code-signed, so Windows may show
> *"Windows protected your PC"*. Click **More info → Run anyway**. ExiledOrb is fully
> open source — everything the app does is in this repository, and you can build the
> identical installer yourself.

---

## Development

### Prerequisites

- Windows 10/11
- [Node.js](https://nodejs.org/) (v20+)
- [pnpm](https://pnpm.io/) (v10+)
- [Rust](https://www.rust-lang.org/tools/install) (latest stable)
- [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/) (Visual Studio Build Tools)

### Setup

```bash
git clone https://github.com/yurikoeth/exiled-orb.git
cd exiled-orb
pnpm install
```

### Running

```bash
# Start the overlay (Tauri dev mode with hot reload)
pnpm run dev:overlay

# Or from the overlay directory
cd apps/overlay
pnpm tauri dev
```

### Other Commands

```bash
pnpm run build         # Build all packages
pnpm run test          # Run all TS tests
pnpm run typecheck     # TypeScript check all packages
pnpm run lint          # ESLint
cargo test             # Rust tests (from apps/overlay/src-tauri)
```

What the automated suites cannot prove (real clipboard, Client.txt, OAuth,
window/tray/hotkey) is covered by the manual checklist in
[docs/MANUAL-TEST-PLAN.md](docs/MANUAL-TEST-PLAN.md).

---

## How It Works

ExiledOrb uses the same safe, non-invasive techniques as other GGG-sanctioned community tools:

- **Clipboard monitoring** — A Rust background thread uses the Win32 clipboard API to poll every 500ms. When it detects PoE item text (identified by "Item Class:" or "Rarity:" headers), it parses the item and triggers a price lookup. No hotkey interception or memory reading.

- **Client.txt polling** — A Rust background thread polls the game's Client.txt log file every second, reading only new lines appended since the last check. This detects zone changes, deaths, trade whispers, level-ups, and more. On startup, it scans the last 64KB to recover current state.

- **Official GGG OAuth API** — Character data comes from `api.pathofexile.com` via an OAuth2 PKCE flow implemented in Rust (loopback callback server, CSRF state validation, automatic token refresh). Requests honor GGG's `X-Rate-Limit-*` headers with sliding-window throttling and `Retry-After` back-off. Only the official developer API is used.

- **poe.ninja via Rust proxy** — All market data comes from poe.ninja, fetched through a Rust-side HTTP proxy to avoid browser CORS restrictions. Prices are cached with a 5-minute TTL.

- **AI through Rust** — Claude API calls are made from the Rust backend using the user's own Claude API key, stored locally in tauri-plugin-store. Nothing is sent anywhere except the Claude API.

### Rust Build Target Directory

Rust debug builds can consume 6–7 GB of disk space. If your system drive is limited, you can redirect the build target to another drive by creating an (untracked) `apps/overlay/src-tauri/.cargo/config.toml`:

```toml
[build]
target-dir = "D:\\rust-target"
```

---

## PoE1 and PoE2 Support

ExiledOrb is fully game-agnostic. All types, parsers, APIs, and data are parameterized by `game: 'poe1' | 'poe2'`. The game is auto-detected from the Client.txt file path (most recently active install wins). Both PoE1 and PoE2 characters, items, maps, and league data are supported.

---

## Roadmap

- Click-through transparency
- Code signing for the installer (removes the SmartScreen warning)
- Trade API integration for live rare pricing (client written, parked — see [ARCHITECTURE.md](docs/ARCHITECTURE.md#parked--work-in-progress))
- Atlas farming strategies: curated per-game strategy library, pick-and-track, map-mod alignment hints, per-strategy profit tracking

---

## Project Structure

```
exiled-orb/
  packages/shared/       Shared TypeScript library (parsers, API clients, game data, types)
  apps/overlay/          Tauri v2 desktop overlay (Rust + React)
  docs/                  Architecture documentation
```

---

## License

[MIT](LICENSE)
