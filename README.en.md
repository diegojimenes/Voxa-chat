[Português](README.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/zunir-horizontal-light.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/brand/zunir-horizontal-dark.png" />
    <img alt="Zunir" src="docs/brand/zunir-horizontal-dark.png" width="240" />
  </picture>
</p>

# Zunir

**Real conversation, in a space that is all yours.** **Zunir** is a lightweight, modular, open-source platform for creating private, invite-only communities, exchanging real-time messages, talking in WebRTC P2P voice rooms, listening to synchronized music, triggering soundpad effects, sharing your screen, and posting to the feed. It runs in the browser and in two desktop clients: **Zunir Desktop (Tauri 2 + React)**, the official alternative client with full web parity, and **Zunir Desktop (Rust)**, a native client in **Beta**, under continuous evolution and optimization.

[Website and Documentation](https://diegojimenes.github.io/Zunir-Chat/) · [MIT License](LICENSE) · [Architecture](docs/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [Charter](CHARTER.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md)

<p align="center">
  <img alt="Zunir demo: WebRTC P2P voice room, synchronized music, live soundpad, and private spaces" src="docs/screenshots/zunir-voice-music-demo.gif" width="800" />
</p>

## Product screenshots

Real Zunir screens running with fictional demo data: people, messages, covers, and audio created just for the screenshots.

| Community feed | Spaces: channels, stickers, and reactions |
| --- | --- |
| ![Zunir feed in dark mode, with a community post, likes, and people suggestions to follow](docs/screenshots/feed.jpg) | ![Zunir Labs space open on the general channel, with messages, a coffee sticker, a GIF, and reactions](docs/screenshots/spaces-chat.jpg) |
| **Voice Stage + Zunir Music** | **Soundpad in the voice room** |
| ![Voice room with five participants and the Zunir Music panel playing Chill Jazz with a shared queue](docs/screenshots/voice-music.jpg) | ![Voice room with the Soundpad open, showing official sounds and personal sounds such as Café passou and Bora codar](docs/screenshots/voice-soundpad.jpg) |
| **Direct messages** | **Feed comments and stickers** |
| ![Direct conversation with real-time messages and a coffee sticker](docs/screenshots/direct-messages.jpg) | ![Feed post with an image, likes, and comments, including a TOP sticker](docs/screenshots/feed-comments.jpg) |

<details>
<summary>See also the feed in the light theme</summary>

![Zunir feed in light theme, with a community post, likes, and people suggestions to follow](docs/screenshots/feed-light.jpg)

</details>

## Product vision

Zunir was born from a simple idea: a community should not have to live scattered across one chat app, another for voice, another for its feed, and a spreadsheet of invites. Here all of it lives together in one place, with clear privacy rules and desktop clients for people who prefer a dedicated window.

Three choices guide the product:

- **Private by default.** Spaces exist only for people who receive an invite; direct conversations require an accepted connection; voice, music, and Soundpad content is delivered with a signed token.
- **Voice that gets straight to the point.** In voice rooms, audio travels directly between participants over WebRTC (P2P). The server authenticates users, organizes the room, and relays connection signals without carrying the audio itself.
- **Truly modular.** Each domain has its own rules, use cases, and adapters. You can add a new module without touching the core, and swap the database or storage without rewriting business rules.

### What you will find in Zunir

- **Spaces.** Private groups created with an invite code, with text and voice channels. The owner manages the name, description, avatar, channels, members, and restrictions, and can regenerate the invite whenever they want.
- **Text channels.** Real-time messages with editing, deletion, reactions, images, GIFs, or stickers, plus paginated history.
- **P2P voice rooms.** Up to 10 people per voice channel, with mute, deafen, per-participant volume, noise suppression, and 720p screen sharing (one stream per room, up to 30 frames per second, no audio).
- **Voice & Music stage.** The voice room becomes a shared listening stage: search for tracks, build a shared queue of up to 30 songs, pause, skip, stop, and adjust the volume. The server syncs playback state for everyone and streams audio protected by a token.
- **Soundpad.** A library of short effects, with official sounds and personal sounds (up to 32 per person, 10 seconds and 2 MB each), triggered in the voice room with a cooldown between plays. Other participants hear the effect right away.
- **Connections and DMs.** Send a connection request to someone by @username. While the request is pending, the first direct message creates a DM request, and the conversation only continues after it is accepted. 1:1 conversations have real-time messages, editing, deletion, reactions, and attachments.
- **Feed.** A feed with **Following** and **Explore** tabs: posts with text (up to 1,000 characters), images up to 5 MB, link previews, likes, and comments (including stickers). You follow people, view each person's public profile, and can delete what you posted.
- **Tauri Desktop (official alternative).** [`apps/desktop`](apps/desktop) uses Tauri 2 + React at version **0.9.5** and reuses the web interface inside WebView2, with full parity: images, avatars, local GIFs and GIPHY, stickers, Soundpad, Music, WebRTC voice, and screen sharing.
- **Rust Desktop (Beta).** [`apps/desktop-rust`](apps/desktop-rust) is the native client written in Rust with an `egui`/`eframe` interface for Windows and Linux, under continuous evolution and optimization, with the same account, spaces, DMs, feed, music stage, Soundpad, and voice room presence.

## Technical overview

The repository is a monorepo with two official apps (API and Web), two desktop clients (Tauri 2 + React as the official alternative desktop client, and native Rust in Beta), and shared contracts.

| Path | Technology | Role | Status |
| --- | --- | --- | --- |
| [`apps/api`](apps/api) | NestJS 11, TypeScript, Socket.IO 4, `node:sqlite` | REST API at `/api/v1`, realtime, voice signaling, music, and Soundpad, persistence | Official |
| [`apps/web`](apps/web) | React 19, Vite 7, React Router 7, Socket.IO Client, WebRTC | Modular SPA: spaces, voice, screen, DMs, feed, music, Soundpad | Official |
| [`apps/desktop`](apps/desktop) | Tauri 2 + React (WebView2), interface shared with the Web app | Desktop client for Windows with full web parity | **Alternative (Official)** |
| [`apps/desktop-rust`](apps/desktop-rust) | Rust, 5 crates, `egui`/`eframe`, `cpal`, `rodio`, `reqwest`, `tokio-tungstenite` | Native desktop client for Windows and Linux, under evolution and optimization | **Beta** |
| [`packages/contracts`](packages/contracts) | TypeScript, Zod | Single source of contracts: schemas, DTOs, routes, events, and limits | Shared |
| [`scripts`](scripts) and [`deploy`](deploy) | Node.js, shell | Local startup and operations tasks | Support |

Principles that apply to all code:

- **Clean Architecture per module.** Each API module separates `domain` (entities, errors, ports), `application` (use cases), `infrastructure` (SQLite, files, JWT, in-memory state), and `presentation` (controllers and Socket.IO handlers). The domain does not import NestJS, SQL, Express, Socket.IO, or `process.env`, and the test `apps/api/src/test/clean-architecture.boundary.spec.ts` rejects anyone who tries.
- **Contracts first.** Zod schemas, DTOs, routes, event names, and limits live in `@voxa/contracts`. The API and the Web app import from this package, and the Tauri desktop app uses the same Web interface and clients; the Rust desktop app mirrors the same contracts in `voxa-domain` and checks serialization in tests.
- **Ports and adapters.** Use cases depend on interfaces (repositories, `MediaStoragePort`, `UnitOfWorkPort`, `RealtimeEmitterPort`), not on a database or framework. That is what keeps the path open to PostgreSQL and S3/MinIO.
- **Tauri Desktop.** `apps/desktop` is a thin Tauri 2 shell over the React interface from `apps/web` (v0.9.5); the Rust side handles the window, a few minimal commands, and NSIS packaging. Runtime server selection is resolved by `server-url.ts`, consumed by `api-client.ts` and `socket-client.ts`.
- **Rust Desktop (Beta).** The Rust workspace has five crates: `voxa-domain` (pure) is the foundation; `voxa-application` depends only on it; `voxa-infra` and `voxa-audio` implement the ports; `voxa-ui` assembles everything and builds the `voxa-desktop` binary. The client is under continuous evolution and optimization.
- **Database and media without heavy infrastructure.** SQLite through the native `node:sqlite` module and files on local disk. No Docker or PostgreSQL is required to run it.

```mermaid
flowchart LR
    WA["Web A<br/>React + WebRTC"]
    WB["Web B<br/>React + WebRTC"]
    TAURI["Tauri Desktop<br/>React + WebRTC"]
    RUST["Rust Desktop (Beta)<br/>egui/eframe"]
    subgraph SRV["apps/api • NestJS"]
        REST["REST /api/v1"]
        WS["Socket.IO v4"]
        UC["Use cases<br/>per module"]
        REST --> UC
        WS --> UC
    end
    DB[("SQLite<br/>node:sqlite")]
    MEDIA[("Local media")]
    UC --> DB
    UC --> MEDIA
    WA <-->|"HTTPS + WSS"| SRV
    WB <-->|"HTTPS + WSS"| SRV
    TAURI <-->|"HTTPS + WSS"| SRV
    RUST <-->|"HTTPS + WSS"| SRV
    WA <==>|"WebRTC P2P: voice and screen"| WB
    TAURI <==>|"WebRTC P2P: voice and screen"| WA
```

Detailed documentation of each layer, the REST and Socket.IO protocol, WebRTC events, boundary rules, and a guide for AI agents is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Running locally

### Docker quick start (1 command)

Want to try the full Zunir stack (API + Web + SQLite + `yt-dlp`) without installing Node or configuring environment variables? With Docker installed, run this from the repository root:

```bash
docker compose up -d
```

- **Full app:** http://localhost:8080 (to change the port, use `ZUNIR_PORT=3000 docker compose up -d`).
- **Persistence:** the SQLite database, uploads, music cache, and Soundpad sounds are stored in the Docker volume `zunir_storage`.
- **Production:** create a `.env` in the repository root with `NODE_ENV=production` and strong secrets (`>= 32` characters) for `JWT_SECRET`, `MEDIA_TOKEN_SECRET`, `MUSIC_STREAM_TOKEN_SECRET`, `SOUNDPAD_STREAM_TOKEN_SECRET`, and `INVITE_ADMIN_SECRET` (see [`.env.example`](.env.example)).

### Prerequisites

- **Node.js 22 or newer** with npm (verified with Node 26.13.1 and npm 11.20.0).
- **Rust stable** for the desktop clients. On Windows, Visual Studio Build Tools with the C++ workload and the Windows SDK. On Linux, the X11/Wayland, OpenGL, and ALSA libraries listed in [`apps/desktop-rust/README.md`](apps/desktop-rust/README.md).
- For the **Tauri desktop** on Windows, the **WebView2 Runtime** is also required in development (the NSIS installer downloads the bootstrapper when needed).
- For Zunir Music on Windows, the launcher downloads `yt-dlp.exe` automatically. Without it, the rest of Zunir works normally.

### API and Web

```powershell
npm ci
npm run dev
```

- **API:** http://localhost:3101 (prefix `/api/v1`, health check at `/api/v1/health`)
- **Web:** http://localhost:5173

On Windows PowerShell, use `npm.cmd` (`npm.cmd ci`, `npm.cmd run dev`): the `npm` shortcut often resolves to `npm.ps1`, which the execution policy blocks. On first start, the API creates the database at `apps/api/storage/voxa.db`, runs migrations, and downloads `yt-dlp` if needed. To generate the `.env` and start everything with one click, use `start-voxa.bat` on Windows or `./start-voxa.sh` on Linux/macOS. The variable template is in [`.env.example`](.env.example).

### Tauri Desktop (official alternative)

From the repository root, with dependencies installed (`npm ci`):

```powershell
npm.cmd run desktop:dev      # development: starts the Web app at 127.0.0.1:1420 and opens the window
npm.cmd run desktop:build    # production build of the client
npm.cmd run desktop:bundle   # build with NSIS installer at apps/desktop/src-tauri/target/release/bundle/nsis/
```

- The client is at version **0.9.5**, uses Tauri 2 + React, and has **full web parity**: images, avatars, local GIFs and GIPHY, stickers, Soundpad, Music, WebRTC voice, and screen sharing.
- `desktop:dev` requires the local API running (for example, `npm run dev:api` or `npm run dev` in another terminal). The default connection comes from `VITE_API_URL` and `VITE_WS_URL` at build time; without them, the client uses `http://localhost:3101/api/v1` and `http://localhost:3101`.
- On the Tauri login screen, **"Servidor conectado"** (Connected server) lets you switch servers at runtime without rebuilding; the address is saved in the app and applies to both the REST API and Socket.IO.
- Tauri version checking is independent: `GET /api/v1/client/version?client=tauri`, configured in the API by `VOXA_TAURI_REQUIRED_VERSION`, `VOXA_TAURI_DOWNLOAD_URL`, and `VOXA_TAURI_UPDATE_BLOCKING` (separate from the web client's `VOXA_CLIENT_*` variables).
- The server must allow `http://tauri.localhost` (and `http://localhost:1420` in development) in `CORS_ORIGIN` and serve media with `Cross-Origin-Resource-Policy: cross-origin`.

Details, build variables, structure, and troubleshooting: [`apps/desktop/README.md`](apps/desktop/README.md).

### Rust Desktop (Beta)

```powershell
cd apps/desktop-rust
cargo run -p voxa-ui
```

The Rust client is a native alternative in **Beta**, under continuous evolution and optimization; full web parity, including voice and screen sharing over WebRTC, is in the Tauri client [`apps/desktop`](apps/desktop).

By default, the Rust desktop app talks to `https://diegovps.tech` (API) and `wss://diegovps.tech` (realtime). To use the local API:

```powershell
$env:VOXA_API_URL = "http://localhost:3101/api/v1"
$env:VOXA_WS_URL = "http://localhost:3101"
cargo run -p voxa-ui
```

You can also change the addresses inside the app, in Settings. All clients use the same account and the same server.

### Tests and validation

| What it validates | Command |
| --- | --- |
| Build of contracts, API, and Web | `npm run build` |
| Types for contracts, API, and Web | `npm run typecheck` |
| Contracts, API, and Web tests (Vitest) | `npm test` |
| Tauri desktop NSIS installer | `npm run desktop:bundle` |
| Tests, formatting, and lint for the Tauri Rust side | `cd apps/desktop/src-tauri && cargo fmt --all -- --check && cargo clippy --all-targets -- -D warnings && cargo test` |
| Tests for the five Rust crates (Beta) | `cd apps/desktop-rust && cargo test --workspace` |
| Release build for the Rust desktop (Beta) | `cd apps/desktop-rust && cargo build --release -p voxa-ui` |

Two workflows take care of the desktop clients:

- [`.github/workflows/desktop-tauri.yml`](.github/workflows/desktop-tauri.yml) runs formatting, Clippy, Rust tests, and the NSIS installer build for the Tauri client on `windows-latest`, publishing the `voxa-tauri-windows-x64-setup` artifact. It triggers on changes to `apps/desktop`, `apps/web`, `packages/contracts`, or the workflow itself.
- [`.github/workflows/desktop-rust.yml`](.github/workflows/desktop-rust.yml) runs `cargo test --workspace` and `cargo build --release -p voxa-ui` for the Rust client (Beta) on Windows and Ubuntu, publishing the binaries as artifacts. It triggers on changes to `apps/desktop-rust`.

## Community and contribution

Zunir is genuinely open: code, decisions, and roadmap belong to the community. Before opening an issue or a pull request, check the documents below. Looking for a place to start? Check the issues labeled [**good first issue**](https://github.com/diegojimenes/Zunir-Chat/labels/good%20first%20issue).

| Document | What it is for |
| --- | --- |
| [`CHARTER.md`](CHARTER.md) | Project charter: purpose, values, governance, and how decisions are made |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Contribution guide: branch flow, commits, tests, and review, including acceptance of PRs made with AI agents |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Detailed monorepo architecture, contracts, and boundary rules |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | Community code of conduct |
| [`SECURITY.md`](SECURITY.md) | How to report vulnerabilities responsibly |

PRs produced with AI agents are welcome, as long as they follow `CONTRIBUTING.md`: clear scope, passing tests, respect for each layer's boundaries, and transparency about what was generated or reviewed by AI. Human and AI-assisted contributions follow the same quality bar and the same code of conduct.

## License and credits

Zunir is distributed under the **MIT License** (full text in [`LICENSE`](LICENSE)): Copyright (c) 2026 Diego Jimenes and Zunir Contributors. You may use, copy, modify, publish, distribute, sublicense, and sell copies, provided the copyright notice and permission notice are kept in all copies.

Forking is allowed and welcome. It is not a legal obligation, just a friendly request: if you create a fork or a derived project, keep a credit or a reference to the original Zunir at https://github.com/diegojimenes/Zunir-Chat. That helps other people find the project and helps the community keep growing.
