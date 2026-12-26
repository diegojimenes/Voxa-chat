# Voxa Desktop (Tauri) — DEPRECATED

> **DEPRECATED.** Este cliente foi substituído pelo cliente desktop 100% Rust em [`apps/desktop-rust/`](../desktop-rust/). Ele não recebe mais novas funcionalidades, correções de bugs nem atualizações de segurança. Use o cliente novo.

## O que isto significa na prática

- **Novo cliente oficial:** [`apps/desktop-rust/`](../desktop-rust/). Escrito 100% em Rust, com interface nativa em `egui`/`eframe`, roda em Windows e Linux, não usa WebView2, Electron nem Tauri e fala com a mesma API REST (`/api/v1`) e o mesmo Socket.IO do Voxa.
- **Como usar o novo cliente:** veja [`apps/desktop-rust/README.md`](../desktop-rust/README.md) para pré-requisitos, comandos de desenvolvimento, testes e build release.
- **O que ainda existe nesta pasta:** o código do antigo cliente Tauri 2 + React continua no repositório apenas como registro histórico. Não envie novas contribuições para cá.
- **Instaladores antigos:** instalações já distribuídas do cliente Tauri (versão 0.9.4) não são mais suportadas. Migre para o cliente Rust e desinstale a versão antiga quando ela não for mais necessária.
- **Scripts da raiz:** `desktop:dev`, `desktop:build` e `desktop:bundle` no `package.json` da raiz ainda apontam para este cliente legado. Eles não são o caminho recomendado para desenvolver nem para gerar o desktop oficial.

## O que era o cliente Tauri

O cliente anterior usava Tauri 2 com a interface React do Voxa dentro do WebView2. O lado Rust ficava restrito às integrações nativas, e o pacote `@voxa/desktop` (versão 0.9.4) gerava um instalador NSIS para Windows. Era necessário ter Node.js, Rust com alvo MSVC, Visual Studio Build Tools com C++, Windows SDK e WebView2.

O cliente novo elimina essa pilha de runtime: é um binário nativo Rust, sem navegador embutido e sem Node.js em tempo de execução, que também roda em Linux.

## Referência histórica

Se você precisa apenas consultar como o cliente antigo funcionava, os pontos de entrada são:

- `package.json` e `src-tauri/` — projeto Tauri 2 (configuração, comandos e ícones).
- `../web/` — a interface React reaproveitada pelo cliente Tauri.
- `src-tauri/src/domain`, `application`, `infrastructure` e `presentation` — organização interna do lado Rust do Tauri.

Os ícones em `src-tauri/icons/` ainda são usados como origem do ícone da janela do cliente Rust.

### Configuração que ficou para trás

| Cliente Tauri (legado) | Cliente Rust (oficial) |
| --- | --- |
| `VITE_API_URL` na hora do build | `VOXA_API_URL` em tempo de execução (padrão `https://diegovps.tech`) |
| `VITE_WS_URL` na hora do build | `VOXA_WS_URL` em tempo de execução (padrão `wss://diegovps.tech`) |
| Origem `http://tauri.localhost` liberada em `CORS_ORIGIN` | Cliente nativo, não depende de origem de navegador |
| Node.js + Tauri + WebView2 | Rust stable + bibliotecas do sistema (MSVC no Windows; X11/Wayland, OpenGL e ALSA no Linux) |

O Voxa segue aberto para contribuições, agora concentradas na API, na Web e no cliente Rust. Veja o [`README.md`](../../README.md), o [`CONTRIBUTING.md`](../../CONTRIBUTING.md) e a [`docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md).
