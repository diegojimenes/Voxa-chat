# Zunir Desktop (Rust) — Beta

> **Status: Beta.** Este é o cliente desktop nativo em Rust do Zunir, em **evolução e otimização contínuas**. O cliente desktop **alternativo oficial** com paridade completa com a web é [`apps/desktop`](../desktop/) (Tauri 2 + React, v0.9.5). O cliente Rust é uma alternativa nativa em amadurecimento: já cobre o fluxo principal, mas ainda tem diferenças de paridade e pode mudar com frequência.

## Visão geral

Cliente desktop nativo do Zunir, escrito em Rust para Windows e Linux. Não usa WebView2, Electron nem Tauri: a interface é desenhada pelo próprio Rust com `egui`/`eframe`, e o cliente fala direto com a mesma API REST (`/api/v1`) e o mesmo tempo real Socket.IO usados pelo cliente web.

- **Nativo:** janela própria, sem navegador embutido e sem Node.js em tempo de execução nem de build.
- **Windows e Linux:** toolchain MSVC no Windows; X11 ou Wayland com ALSA/PulseAudio/PipeWire no Linux.
- **Mesma conta e mesmos dados:** aponta para o servidor Zunir configurado, por padrão `https://diegovps.tech`.
- **Camadas separadas:** domínio, casos de uso, integrações, áudio e interface vivem em crates diferentes, cada um com uma responsabilidade clara.

Este workspace é uma implementação nova e independente. O cliente Tauri em `apps/desktop/` continua no repositório como cliente desktop alternativo oficial, com paridade completa com a web; ele não é usado aqui e não é substituído por este workspace.

## Estado e escopo (Beta)

O workspace está funcional e em **Beta**. Os cinco crates, os contratos espelhados em `voxa-domain`, os adaptadores de API REST e Socket.IO, o armazenamento local, o motor de áudio nativo e a interface `egui`/`eframe` já existem, e os comandos abaixo são os oficiais do projeto. O trabalho atual é de **evolução e otimização contínua** da paridade, do desempenho e da estabilidade.

Enquanto o cliente Rust estiver em Beta:

- Para **paridade completa com a web** — imagens, avatares, GIFs locais e GIPHY, figurinhas, Soundpad, Música, voz WebRTC e compartilhamento de tela — use o cliente Tauri [`apps/desktop`](../desktop/) (v0.9.5).
- O cliente Rust cobre login, espaços, canais, conversas, feed, perfil, conexões, palco de música, Soundpad e presença em sala de voz, com captura de microfone pelo motor de áudio nativo.
- A transmissão de voz e tela por WebRTC em malha ainda **não** está implementada no workspace Rust; os eventos de sinalização existem em `voxa-domain` para que o estado da sala seja compreendido. O cliente web e o Tauri executam voz e tela via WebRTC.
- A interface e os recursos podem mudar entre versões Beta sem a mesma garantia de estabilidade do cliente Tauri.

### Comparação rápida

| Aspecto | Desktop Tauri (`apps/desktop`) | Desktop Rust (`apps/desktop-rust`) |
| --- | --- | --- |
| Status | Alternativo (Oficial) | **Beta** (em evolução e otimização) |
| Interface | React compartilhada com a web em WebView2 | `egui`/`eframe` nativo |
| Paridade com a web | Completa (imagens, avatares, GIFs locais e GIPHY, figurinhas, Soundpad, Música, voz WebRTC e tela) | Em evolução; diferenças pontuais |
| Voz e tela WebRTC | Sim | Sem pilha WebRTC; presença/estado, música, Soundpad e microfone |
| Distribuição | Instalador NSIS para Windows | Binário para Windows e Linux |
| CI | `.github/workflows/desktop-tauri.yml` | `.github/workflows/desktop-rust.yml` |

## Arquitetura

O workspace segue Clean Architecture combinada com módulos por responsabilidade. O miolo (`voxa-domain` e `voxa-application`) não conhece detalhes de rede, disco, áudio ou interface; quem conversa com o mundo externo são os adaptadores (`voxa-infra` e `voxa-audio`); e a `voxa-ui` monta as peças e desenha a janela.

### Os cinco crates

| Crate | Responsabilidade | Bibliotecas principais | Depende de (workspace) |
|---|---|---|---|
| `voxa-domain` | Entidades, DTOs, erros e portas (contratos). Camada pura, sem I/O. | `serde`, `chrono`, `thiserror`, `async-trait` | nenhum |
| `voxa-application` | Casos de uso, estado da aplicação e orquestração do tempo real. | `tokio`, `tracing`, `serde` | `voxa-domain` |
| `voxa-infra` | Adaptadores externos: API REST, tempo real Socket.IO v4 e armazenamento local. | `reqwest`, `tokio-tungstenite`, `futures-util`, `directories`, `url` | `voxa-domain` |
| `voxa-audio` | Motor de áudio para Windows e Linux: captura e reprodução. | `cpal`, `rodio` (com `symphonia-all`), `reqwest` | `voxa-domain` |
| `voxa-ui` | Janela e interface nativa, composição das camadas. Gera o binário `voxa-desktop`. | `eframe`, `egui`, `egui_extras`, `image`, `rfd`, `open` | `voxa-domain`, `voxa-application`, `voxa-infra`, `voxa-audio` |

Detalhes dos manifestos que ajudam na hora do build:

- `reqwest` e `tokio-tungstenite` usam `rustls`, então o build não depende de OpenSSL do sistema.
- `eframe` está com os recursos `glow` (OpenGL), `x11` e `wayland` habilitados.
- `rodio` usa `symphonia-all` para decodificação; `voxa-ui` carrega `egui_extras` com todos os loaders e `image` com PNG, JPEG, GIF e WebP.

### Regras de dependência

- `voxa-domain` é o centro: não depende de nenhum outro crate do workspace nem de bibliotecas de rede, disco, áudio ou interface.
- `voxa-application` só conhece `voxa-domain`. Nada de `reqwest`, `cpal` ou `egui` aqui.
- `voxa-infra` e `voxa-audio` são adaptadores: implementam as portas declaradas no domínio, não se conhecem entre si e não dependem de `voxa-ui`. Nos manifestos atuais, os dois dependem apenas de `voxa-domain`.
- `voxa-ui` é a raiz de composição: é o único crate que depende de todos os outros e o único que gera binário. Regra de negócio não mora aqui.

### Diagrama de dependências

As setas indicam "depende de" e refletem exatamente os `Cargo.toml` atuais.

```mermaid
flowchart BT
    DOMAIN["voxa-domain<br/>Entidades, DTOs, erros e portas<br/>(puro, sem I/O)"]
    APP["voxa-application<br/>Casos de uso, estado e orquestração<br/>do tempo real"]
    INFRA["voxa-infra<br/>API REST, Socket.IO v4<br/>e armazenamento local"]
    AUDIO["voxa-audio<br/>Captura e reprodução de áudio<br/>(cpal + rodio)"]
    UI["voxa-ui<br/>Interface egui/eframe<br/>binário voxa-desktop"]

    APP --> DOMAIN
    INFRA --> DOMAIN
    AUDIO --> DOMAIN
    UI --> APP
    UI --> INFRA
    UI --> AUDIO
    UI --> DOMAIN
```

## Estrutura de pastas

```text
apps/desktop-rust/
├── Cargo.toml                  # workspace: 5 crates, versão 1.0.0, edition 2021, licença MIT
└── crates/
    ├── voxa-domain/            # biblioteca
    ├── voxa-application/       # biblioteca
    ├── voxa-infra/             # biblioteca
    ├── voxa-audio/             # biblioteca
    └── voxa-ui/                # binário voxa-desktop (src/main.rs)
```

## Pré-requisitos

Rust stable instalado pelo rustup. O projeto usa edition 2021; neste ambiente foi verificado com `rustc 1.101.0`. Node.js não é necessário para compilar nem executar este cliente.

### Windows

- Rust stable com o alvo `x86_64-pc-windows-msvc`, que é o padrão do rustup no Windows.
- Visual Studio Build Tools 2019 ou 2022 com a carga **Desenvolvimento para desktop com C++** e o Windows SDK. Eles fornecem o `link.exe` e as bibliotecas que o alvo MSVC usa.
- Não é preciso instalar WebView2: o cliente não usa navegador embutido.

### Linux (exemplo em Debian/Ubuntu)

```bash
sudo apt-get update
sudo apt-get install -y build-essential pkg-config \
  libasound2-dev libx11-dev libxcb-render0-dev libxcb-shape0-dev \
  libxcb-xfixes0-dev libxkbcommon-dev libgl1-mesa-dev
```

O que cada grupo resolve:

- `build-essential` e `pkg-config`: compilador C/linker e descoberta de bibliotecas durante o build.
- `libasound2-dev`: áudio pelo ALSA, usado por `cpal` e `rodio`.
- `libx11-dev`, `libxcb-render0-dev`, `libxcb-shape0-dev`, `libxcb-xfixes0-dev`, `libxkbcommon-dev`, `libgl1-mesa-dev`: janela e desenho com X11/Wayland e OpenGL, usados por `eframe`/`egui`.
- Em tempo de execução, tenha uma sessão gráfica X11 ou Wayland e um servidor de áudio ativo (PulseAudio ou PipeWire com compatibilidade ALSA).

## Comandos

Todos rodam a partir de `apps/desktop-rust`:

```powershell
cd apps/desktop-rust

# Rodar em desenvolvimento (abre a janela)
cargo run -p voxa-ui

# Conferir se o workspace compila, sem gerar o executável final
cargo check --workspace

# Rodar os testes de todos os crates
cargo test --workspace

# Gerar o build de release do binário
cargo build --release -p voxa-ui
```

Onde fica o executável do release:

- Windows: `target\release\voxa-desktop.exe`
- Linux: `target/release/voxa-desktop`

O primeiro build baixa as dependências do crates.io e compila bastante coisa (`egui`/`eframe`, `reqwest`, `tokio`, entre outras), então pode levar alguns minutos. Os builds seguintes são bem mais rápidos. A pasta `target/` fica na raiz do workspace e já é ignorada pelo `.gitignore` do repositório.

## Variáveis de ambiente

O cliente lê duas variáveis opcionais:

| Variável | Para que serve | Padrão quando ausente | Exemplo para servidor local |
|---|---|---|---|
| `VOXA_API_URL` | URL base da API REST | `https://diegovps.tech/api/v1` | `http://localhost:3101/api/v1` |
| `VOXA_WS_URL` | URL base do tempo real (Socket.IO) | `https://diegovps.tech` | `http://localhost:3101` |

- Sem nenhuma variável definida, o host padrão é `https://diegovps.tech`: API em `https://diegovps.tech/api/v1` e Socket.IO no mesmo host.
- O prefixo `/api/v1` faz parte da URL da API (é o prefixo global do NestJS em `apps/api/src/bootstrap.ts`). A URL do Socket.IO aponta só para o host, sem esse prefixo.
- Para usar a API local do projeto (subida com `npm.cmd run dev` na raiz do repositório), use os valores da coluna de exemplo.

No PowerShell:

```powershell
$env:VOXA_API_URL = "http://localhost:3101/api/v1"
$env:VOXA_WS_URL = "http://localhost:3101"
cargo run -p voxa-ui
```

No Linux (ou Git Bash):

```bash
VOXA_API_URL="http://localhost:3101/api/v1" VOXA_WS_URL="http://localhost:3101" cargo run -p voxa-ui
```

As variáveis são lidas em tempo de execução, então valem tanto para `cargo run -p voxa-ui` quanto para o executável já compilado.

## Problemas comuns

- **`link.exe not found` ou erro de linker no Windows:** instale o Visual Studio Build Tools com a carga de C++ e abra um terminal novo para o `PATH` valer.
- **Erro envolvendo `alsa`, `xkbcommon` ou `xcb` no Linux:** faltam as bibliotecas de desenvolvimento da lista de pré-requisitos.
- **Falha de conexão ou timeout:** confira se a API está no ar e se `VOXA_API_URL` e `VOXA_WS_URL` apontam para o endereço certo.
