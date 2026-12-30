[English](README.en.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/zunir-horizontal-light.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/brand/zunir-horizontal-dark.png" />
    <img alt="Zunir" src="docs/brand/zunir-horizontal-dark.png" width="240" />
  </picture>
</p>

# Zunir

**Conversa de verdade, em um espaço que é só seu.** O **Zunir** é uma plataforma open source modular e leve para criar comunidades privadas por convite, trocar mensagens em tempo real, conversar em salas de voz WebRTC P2P, ouvir música sincronizada, disparar efeitos no soundpad, compartilhar a tela e publicar no feed. Roda no navegador e em dois clientes desktop: o **Zunir Desktop (Tauri 2 + React)**, cliente alternativo oficial com paridade completa com a web, e o **Zunir Desktop (Rust)**, cliente nativo em **Beta**, em evolução e otimização contínua.

[Site e Documentação](https://diegojimenes.github.io/Zunir-Chat/) · [Licença MIT](LICENSE) · [Arquitetura](docs/ARCHITECTURE.md) · [Como contribuir](CONTRIBUTING.md) · [Estatuto](CHARTER.md) · [Código de Conduta](CODE_OF_CONDUCT.md) · [Segurança](SECURITY.md)

<p align="center">
  <img alt="Demonstração do Zunir: sala de voz WebRTC P2P, música sincronizada, soundpad ao vivo e espaços privados" src="docs/screenshots/zunir-voice-music-demo.gif" width="800" />
</p>

## Prints do produto

Telas reais do Zunir rodando com dados fictícios de demonstração: pessoas, mensagens, capas e áudios criados só para os prints.

| Feed da comunidade | Espaços: canais, figurinhas e reações |
| --- | --- |
| ![Feed do Zunir no tema escuro, com post da comunidade, curtidas e sugestões de pessoas para seguir](docs/screenshots/feed.jpg) | ![Espaço Zunir Labs aberto no canal geral, com mensagens, figurinha de café, GIF e reações](docs/screenshots/spaces-chat.jpg) |
| **Palco de Voz + Zunir Música** | **Soundpad na sala de voz** |
| ![Sala de voz com cinco participantes e o painel do Zunir Música tocando Chill Jazz com fila compartilhada](docs/screenshots/voice-music.jpg) | ![Sala de voz com o Soundpad aberto, mostrando sons oficiais e sons pessoais como Café passou e Bora codar](docs/screenshots/voice-soundpad.jpg) |
| **Mensagens diretas** | **Comentários e figurinhas no feed** |
| ![Conversa direta com mensagens em tempo real e figurinha de café](docs/screenshots/direct-messages.jpg) | ![Post do feed com imagem, curtidas e comentários, incluindo figurinha TOP](docs/screenshots/feed-comments.jpg) |

<details>
<summary>Ver também o feed no tema claro</summary>

![Feed do Zunir no tema claro, com post da comunidade, curtidas e sugestões de pessoas para seguir](docs/screenshots/feed-light.jpg)

</details>

## Visão de produto

O Zunir nasceu de uma ideia simples: uma comunidade não precisa viver espalhada entre um app de chat, outro de voz, outro de feed e uma planilha de convites. Aqui tudo isso conversa no mesmo lugar, com regras claras de privacidade e com clientes desktop para quem prefere uma janela dedicada.

Três escolhas guiam o produto:

- **Privado por padrão.** Espaços só existem para quem recebe o convite; conversas diretas dependem de conexão aceita; conteúdo de voz, música e Soundpad é entregue com token assinado.
- **Voz que vai direto ao ponto.** Nas salas de voz, o áudio viaja entre os participantes por WebRTC (P2P). O servidor autentica, organiza a sala e repassa os sinais de conexão, sem carregar o áudio em si.
- **Modular de verdade.** Cada domínio tem suas próprias regras, casos de uso e adaptadores. Dá para adicionar um módulo novo sem mexer no núcleo, e trocar banco ou armazenamento sem reescrever regra de negócio.

### O que você encontra no Zunir

- **Espaços.** Grupos privados criados por código de convite, com canais de texto e de voz. O dono administra nome, descrição, avatar, canais, membros e restrições, e pode regenerar o convite quando quiser.
- **Canais de texto.** Mensagens em tempo real com edição, exclusão, reações, envio de imagem, GIF ou figurinha, e histórico paginado.
- **Salas de Voz P2P.** Até 10 pessoas por canal de voz, com mudo, ensurdecer, volume por participante, supressão de ruído e compartilhamento de tela em 720p (uma transmissão por sala, até 30 quadros por segundo, sem áudio).
- **Palco de Voz & Música.** A sala de voz vira um palco de escuta coletiva: busque faixas, monte uma fila compartilhada de até 30 músicas, pause, pule, pare e ajuste o volume. O servidor sincroniza o estado da reprodução para todo mundo e entrega o áudio em fluxo protegido por token.
- **Soundpad.** Uma biblioteca de efeitos curtos, com sons oficiais e sons pessoais (até 32 por pessoa, 10 segundos e 2 MB cada), disparados na sala de voz com tempo de espera entre reproduções. Os demais participantes ouvem o efeito na hora.
- **Conexões e DMs.** Peça conexão a alguém pelo @username. Enquanto o pedido estiver pendente, a primeira mensagem direta cria um pedido de DM e a conversa só continua depois do aceite. As conversas 1:1 têm mensagens em tempo real, edição, exclusão, reações e anexos.
- **Feed.** Um feed com as abas **Seguindo** e **Explorar**: posts com texto (até 1.000 caracteres), imagem de até 5 MB, link com prévia, curtidas e comentários (inclusive com figurinhas). Você segue pessoas, vê o perfil público de cada uma e pode apagar o que publicou.
- **Desktop Tauri (alternativo oficial).** [`apps/desktop`](apps/desktop) usa Tauri 2 + React na versão **0.9.5** e reaproveita a interface da web no WebView2, com paridade completa: imagens, avatares, GIFs locais e GIPHY, figurinhas, Soundpad, Música, voz WebRTC e compartilhamento de tela.
- **Desktop Rust (Beta).** [`apps/desktop-rust`](apps/desktop-rust) é o cliente nativo escrito em Rust com interface `egui`/`eframe` para Windows e Linux, em evolução e otimização contínua, com a mesma conta, espaços, DMs, feed, palco de música, Soundpad e presença em sala de voz.

## Visão técnica

O repositório é um monorepo com dois apps oficiais (API e Web), dois clientes desktop — o Tauri 2 + React como cliente desktop alternativo oficial e o Rust nativo em Beta — e os contratos compartilhados.

| Caminho | Tecnologia | Papel | Status |
| --- | --- | --- | --- |
| [`apps/api`](apps/api) | NestJS 11, TypeScript, Socket.IO 4, `node:sqlite` | API REST em `/api/v1`, tempo real, sinalização de voz, música e Soundpad, persistência | Oficial |
| [`apps/web`](apps/web) | React 19, Vite 7, React Router 7, Socket.IO Client, WebRTC | SPA modular: espaços, voz, tela, DMs, feed, música, Soundpad | Oficial |
| [`apps/desktop`](apps/desktop) | Tauri 2 + React (WebView2), interface compartilhada com a Web | Cliente desktop para Windows com paridade completa com a web | **Alternativo (Oficial)** |
| [`apps/desktop-rust`](apps/desktop-rust) | Rust, 5 crates, `egui`/`eframe`, `cpal`, `rodio`, `reqwest`, `tokio-tungstenite` | Cliente desktop nativo para Windows e Linux, em evolução e otimização | **Beta** |
| [`packages/contracts`](packages/contracts) | TypeScript, Zod | Fonte única dos contratos: esquemas, DTOs, rotas, eventos e limites | Compartilhado |
| [`scripts`](scripts) e [`deploy`](deploy) | Node.js, shell | Inicialização local e tarefas de operação | Apoio |

Princípios que valem para todo o código:

- **Clean Architecture por módulo.** Cada módulo da API separa `domain` (entidades, erros, portas), `application` (casos de uso), `infrastructure` (SQLite, arquivos, JWT, estado em memória) e `presentation` (controllers e handlers de Socket.IO). O domínio não importa NestJS, SQL, Express, Socket.IO nem `process.env`, e o teste `apps/api/src/test/clean-architecture.boundary.spec.ts` reprova quem tentar.
- **Contratos antes de tudo.** Esquemas Zod, DTOs, rotas, nomes de eventos e limites vivem em `@voxa/contracts`. A API e a Web importam desse pacote — e o desktop Tauri usa a mesma interface e os mesmos clientes da Web; o desktop Rust espelha os mesmos contratos em `voxa-domain` e confere a serialização em testes.
- **Portas e adaptadores.** Os casos de uso dependem de interfaces (repositórios, `MediaStoragePort`, `UnitOfWorkPort`, `RealtimeEmitterPort`), não de banco ou framework. É isso que mantém aberto o caminho para PostgreSQL e S3/MinIO.
- **Desktop Tauri.** `apps/desktop` é uma casca enxuta em Tauri 2 sobre a interface React de `apps/web` (v0.9.5); o lado Rust cuida da janela, de comandos mínimos e do empacotamento NSIS. A escolha de servidor em runtime é resolvida por `server-url.ts`, consumido por `api-client.ts` e `socket-client.ts`.
- **Desktop Rust (Beta).** O workspace Rust tem cinco crates: `voxa-domain` (puro) é a base; `voxa-application` depende só dele; `voxa-infra` e `voxa-audio` implementam as portas; `voxa-ui` monta tudo e gera o binário `voxa-desktop`. O cliente está em evolução e otimização contínua.
- **Banco e mídia sem infraestrutura pesada.** SQLite pelo módulo nativo `node:sqlite` e arquivos em disco local. Não precisa de Docker nem de PostgreSQL para rodar.

```mermaid
flowchart LR
    WA["Web A<br/>React + WebRTC"]
    WB["Web B<br/>React + WebRTC"]
    TAURI["Desktop Tauri<br/>React + WebRTC"]
    RUST["Desktop Rust (Beta)<br/>egui/eframe"]
    subgraph SRV["apps/api • NestJS"]
        REST["REST /api/v1"]
        WS["Socket.IO v4"]
        UC["Casos de uso<br/>por módulo"]
        REST --> UC
        WS --> UC
    end
    DB[("SQLite<br/>node:sqlite")]
    MEDIA[("Mídia local")]
    UC --> DB
    UC --> MEDIA
    WA <-->|"HTTPS + WSS"| SRV
    WB <-->|"HTTPS + WSS"| SRV
    TAURI <-->|"HTTPS + WSS"| SRV
    RUST <-->|"HTTPS + WSS"| SRV
    WA <==>|"WebRTC P2P: voz e tela"| WB
    TAURI <==>|"WebRTC P2P: voz e tela"| WA
```

O detalhamento de cada camada, o protocolo REST e Socket.IO, os eventos de WebRTC, as regras de fronteira e um guia para agentes de IA estão em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Como rodar localmente

### Início rápido com Docker (1 comando)

Quer testar o Zunir completo (API + Web + SQLite + `yt-dlp`) sem instalar Node nem configurar variáveis? Com Docker instalado, rode na raiz do repositório:

```bash
docker compose up -d
```

- **App completo:** http://localhost:8080 (para mudar a porta, use `ZUNIR_PORT=3000 docker compose up -d`).
- **Persistência:** o banco SQLite, uploads, cache de música e sons do Soundpad ficam salvos no volume Docker `zunir_storage`.
- **Produção:** crie um `.env` na raiz com `NODE_ENV=production` e segredos fortes (`>= 32` caracteres) para `JWT_SECRET`, `MEDIA_TOKEN_SECRET`, `MUSIC_STREAM_TOKEN_SECRET`, `SOUNDPAD_STREAM_TOKEN_SECRET` e `INVITE_ADMIN_SECRET` (veja [`.env.example`](.env.example)).

### Pré-requisitos

- **Node.js 22 ou superior** com npm (verificado com Node 26.13.1 e npm 11.20.0).
- **Rust stable** para os clientes desktop. No Windows, Visual Studio Build Tools com a carga de C++ e o Windows SDK. No Linux, as bibliotecas de X11/Wayland, OpenGL e ALSA listadas em [`apps/desktop-rust/README.md`](apps/desktop-rust/README.md).
- Para o **desktop Tauri** no Windows, também é necessário o **WebView2 Runtime** em desenvolvimento (o instalador NSIS baixa o bootstrapper quando precisa).
- Para o Zunir Música no Windows, o inicializador baixa o `yt-dlp.exe` automaticamente. Sem ele, o resto do Zunir funciona normalmente.

### API e Web

```powershell
npm ci
npm run dev
```

- **API:** http://localhost:3101 (prefixo `/api/v1`, saúde em `/api/v1/health`)
- **Web:** http://localhost:5173

No PowerShell do Windows, use `npm.cmd` (`npm.cmd ci`, `npm.cmd run dev`): o atalho `npm` costuma cair no `npm.ps1`, que a política de execução bloqueia. Na primeira subida, a API cria o banco em `apps/api/storage/voxa.db`, roda as migrações e, se precisar, baixa o `yt-dlp`. Para gerar o `.env` e subir tudo com um clique, use `start-voxa.bat` no Windows ou `./start-voxa.sh` no Linux/macOS. O modelo de variáveis está em [`.env.example`](.env.example).

### Desktop Tauri (alternativo oficial)

Na raiz do repositório, com dependências instaladas (`npm ci`):

```powershell
npm.cmd run desktop:dev      # desenvolvimento: sobe a Web em 127.0.0.1:1420 e abre a janela
npm.cmd run desktop:build    # build de produção do cliente
npm.cmd run desktop:bundle   # build com instalador NSIS em apps/desktop/src-tauri/target/release/bundle/nsis/
```

- O cliente está na versão **0.9.5**, usa Tauri 2 + React e tem **paridade completa com a web**: imagens, avatares, GIFs locais e GIPHY, figurinhas, Soundpad, Música, voz WebRTC e compartilhamento de tela.
- `desktop:dev` precisa da API local rodando (por exemplo, `npm run dev:api` ou `npm run dev` em outro terminal). O padrão de conexão vem de `VITE_API_URL` e `VITE_WS_URL` na hora do build; sem elas, o cliente usa `http://localhost:3101/api/v1` e `http://localhost:3101`.
- Na tela de login do Tauri, **"Servidor conectado"** permite trocar o servidor em runtime, sem recompilar; o endereço fica salvo no app e vale para API REST e Socket.IO.
- A checagem de versão do Tauri é independente: `GET /api/v1/client/version?client=tauri`, configurada na API por `VOXA_TAURI_REQUIRED_VERSION`, `VOXA_TAURI_DOWNLOAD_URL` e `VOXA_TAURI_UPDATE_BLOCKING` (separada das variáveis `VOXA_CLIENT_*` do cliente web).
- O servidor precisa aceitar `http://tauri.localhost` (e `http://localhost:1420` em desenvolvimento) no `CORS_ORIGIN` e entregar mídia com `Cross-Origin-Resource-Policy: cross-origin`.

Detalhes, variáveis de build, estrutura e solução de problemas: [`apps/desktop/README.md`](apps/desktop/README.md).

### Desktop Rust (Beta)

```powershell
cd apps/desktop-rust
cargo run -p voxa-ui
```

O cliente Rust é uma alternativa nativa em **Beta**, em evolução e otimização contínua; a paridade completa com a web — inclusive voz e tela por WebRTC — está no cliente Tauri [`apps/desktop`](apps/desktop).

Por padrão o desktop Rust fala com `https://diegovps.tech` (API) e `wss://diegovps.tech` (tempo real). Para usar a API local:

```powershell
$env:VOXA_API_URL = "http://localhost:3101/api/v1"
$env:VOXA_WS_URL = "http://localhost:3101"
cargo run -p voxa-ui
```

Também dá para trocar os endereços dentro do próprio app, em Configurações. Todos os clientes usam a mesma conta e o mesmo servidor.

### Testes e validação

| O que valida | Comando |
| --- | --- |
| Build de contratos, API e Web | `npm run build` |
| Tipos de contratos, API e Web | `npm run typecheck` |
| Testes de contratos, API e Web (Vitest) | `npm test` |
| Instalador NSIS do desktop Tauri | `npm run desktop:bundle` |
| Testes, formatação e lint do lado Rust do Tauri | `cd apps/desktop/src-tauri && cargo fmt --all -- --check && cargo clippy --all-targets -- -D warnings && cargo test` |
| Testes dos cinco crates Rust (Beta) | `cd apps/desktop-rust && cargo test --workspace` |
| Build release do desktop Rust (Beta) | `cd apps/desktop-rust && cargo build --release -p voxa-ui` |

Dois workflows cuidam dos clientes desktop:

- [`.github/workflows/desktop-tauri.yml`](.github/workflows/desktop-tauri.yml) roda formatação, Clippy, testes Rust e o build do instalador NSIS do cliente Tauri em `windows-latest`, publicando o artefato `voxa-tauri-windows-x64-setup`. Dispara em mudanças de `apps/desktop`, `apps/web`, `packages/contracts` ou do próprio workflow.
- [`.github/workflows/desktop-rust.yml`](.github/workflows/desktop-rust.yml) roda `cargo test --workspace` e `cargo build --release -p voxa-ui` do cliente Rust (Beta) em Windows e Ubuntu, publicando os binários como artefatos. Dispara em mudanças de `apps/desktop-rust`.

## Comunidade e contribuição

O Zunir é aberto de verdade: código, decisões e roteiro pertencem à comunidade. Antes de abrir uma issue ou um pull request, passe pelos documentos abaixo. Procurando por onde começar? Confira as issues marcadas como [**good first issue**](https://github.com/diegojimenes/Zunir-Chat/labels/good%20first%20issue).

| Documento | Para que serve |
| --- | --- |
| [`CHARTER.md`](CHARTER.md) | Estatuto do projeto: propósito, valores, governança e como as decisões são tomadas |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Guia de contribuição: fluxo de branches, commits, testes e revisão, incluindo a aceitação de PRs feitos com agentes de IA |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Arquitetura detalhada do monorepo, contratos e regras de fronteira |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | Código de conduta da comunidade |
| [`SECURITY.md`](SECURITY.md) | Como relatar vulnerabilidades com responsabilidade |

PRs produzidos com agentes de IA são bem-vindos, desde que sigam o `CONTRIBUTING.md`: escopo claro, testes passando, respeito às fronteiras de cada camada e transparência sobre o que foi gerado ou revisado por IA. Contribuições humanas e assistidas por IA seguem o mesmo padrão de qualidade e o mesmo código de conduta.

## Licença e créditos

O Zunir é distribuído sob a **Licença MIT** (texto completo em [`LICENSE`](LICENSE)): Copyright (c) 2026 Diego Jimenes e Contribuidores do Zunir. Você pode usar, copiar, modificar, publicar, distribuir, sublicenciar e vender cópias, desde que o aviso de copyright e a permissão sejam mantidos em todas as cópias.

Forkar é permitido e bem-vindo. Não é uma obrigação legal, mas um pedido gentil: se você criar um fork ou um projeto derivado, mantenha um crédito ou uma referência ao Zunir original em https://github.com/diegojimenes/Zunir-Chat. Isso ajuda outras pessoas a encontrar o projeto e a comunidade a continuar crescendo.
