# Voxa

**Conversa de verdade, em um espaço que é só seu.** O Voxa é uma rede social modular e leve para criar comunidades por convite, trocar mensagens, conversar em voz, ouvir música junto, disparar efeitos sonoros, compartilhar a tela e publicar no feed. Roda no navegador e em um cliente desktop nativo escrito 100% em Rust para Windows e Linux.

[Licença MIT](LICENSE) · [Arquitetura](docs/ARCHITECTURE.md) · [Como contribuir](CONTRIBUTING.md) · [Estatuto](CHARTER.md) · [Código de Conduta](CODE_OF_CONDUCT.md) · [Segurança](SECURITY.md)

## Prints do produto

Telas reais do Voxa rodando com dados fictícios de demonstração: pessoas, mensagens, capas e áudios criados só para os prints.

| Feed da comunidade | Espaços: canais, figurinhas e reações |
| --- | --- |
| ![Feed do Voxa no tema escuro, com post da comunidade, curtidas e sugestões de pessoas para seguir](docs/screenshots/feed.jpg) | ![Espaço Voxa Labs aberto no canal geral, com mensagens, figurinha de café, GIF e reações](docs/screenshots/spaces-chat.jpg) |
| **Palco de Voz + Voxa Música** | **Soundpad na sala de voz** |
| ![Sala de voz com cinco participantes e o painel do Voxa Música tocando Chill Jazz com fila compartilhada](docs/screenshots/voice-music.jpg) | ![Sala de voz com o Soundpad aberto, mostrando sons oficiais e sons pessoais como Café passou e Bora codar](docs/screenshots/voice-soundpad.jpg) |
| **Mensagens diretas** | **Comentários e figurinhas no feed** |
| ![Conversa direta com mensagens em tempo real e figurinha de café](docs/screenshots/direct-messages.jpg) | ![Post do feed com imagem, curtidas e comentários, incluindo figurinha TOP](docs/screenshots/feed-comments.jpg) |

<details>
<summary>Ver também o feed no tema claro</summary>

![Feed do Voxa no tema claro, com post da comunidade, curtidas e sugestões de pessoas para seguir](docs/screenshots/feed-light.jpg)

</details>

## Visão de produto

O Voxa nasceu de uma ideia simples: uma comunidade não precisa viver espalhada entre um app de chat, outro de voz, outro de feed e uma planilha de convites. Aqui tudo isso conversa no mesmo lugar, com regras claras de privacidade e sem carregar o peso de um navegador dentro do desktop.

Três escolhas guiam o produto:

- **Privado por padrão.** Espaços só existem para quem recebe o convite; conversas diretas dependem de conexão aceita; conteúdo de voz, música e Soundpad é entregue com token assinado.
- **Voz que vai direto ao ponto.** Nas salas de voz, o áudio viaja entre os participantes por WebRTC (P2P). O servidor autentica, organiza a sala e repassa os sinais de conexão, sem carregar o áudio em si.
- **Modular de verdade.** Cada domínio tem suas próprias regras, casos de uso e adaptadores. Dá para adicionar um módulo novo sem mexer no núcleo, e trocar banco ou armazenamento sem reescrever regra de negócio.

### O que você encontra no Voxa

- **Espaços.** Grupos privados criados por código de convite, com canais de texto e de voz. O dono administra nome, descrição, avatar, canais, membros e restrições, e pode regenerar o convite quando quiser.
- **Canais de texto.** Mensagens em tempo real com edição, exclusão, reações, envio de imagem, GIF ou figurinha, e histórico paginado.
- **Salas de Voz P2P.** Até 10 pessoas por canal de voz, com mudo, ensurdecer, volume por participante, supressão de ruído e compartilhamento de tela em 720p (uma transmissão por sala, até 30 quadros por segundo, sem áudio).
- **Palco de Voz & Música.** A sala de voz vira um palco de escuta coletiva: busque faixas, monte uma fila compartilhada de até 30 músicas, pause, pule, pare e ajuste o volume. O servidor sincroniza o estado da reprodução para todo mundo e entrega o áudio em fluxo protegido por token.
- **Soundpad.** Uma biblioteca de efeitos curtos, com sons oficiais e sons pessoais (até 32 por pessoa, 10 segundos e 2 MB cada), disparados na sala de voz com tempo de espera entre reproduções. Os demais participantes ouvem o efeito na hora.
- **Conexões e DMs.** Peça conexão a alguém pelo @username. Enquanto o pedido estiver pendente, a primeira mensagem direta cria um pedido de DM e a conversa só continua depois do aceite. As conversas 1:1 têm mensagens em tempo real, edição, exclusão, reações e anexos.
- **Feed.** Um feed com as abas **Seguindo** e **Explorar**: posts com texto (até 1.000 caracteres), imagem de até 5 MB, link com prévia, curtidas e comentários (inclusive com figurinhas). Você segue pessoas, vê o perfil público de cada uma e pode apagar o que publicou.
- **Cliente desktop nativo.** O Voxa Desktop é escrito 100% em Rust, com interface própria em `egui`/`eframe`. Sem WebView2, Electron ou Tauri, com o mesmo login, os mesmos espaços, DMs, feed, palco de música e Soundpad do navegador. Roda em Windows e Linux.

## Visão técnica

O repositório é um monorepo com dois apps oficiais (API e Web), o cliente desktop oficial em Rust, os contratos compartilhados e um cliente legado em fase de despedida.

| Caminho | Tecnologia | Papel | Status |
| --- | --- | --- | --- |
| [`apps/api`](apps/api) | NestJS 11, TypeScript, Socket.IO 4, `node:sqlite` | API REST em `/api/v1`, tempo real, sinalização de voz, música e Soundpad, persistência | Oficial |
| [`apps/web`](apps/web) | React 19, Vite 7, React Router 7, Socket.IO Client, WebRTC | SPA modular: espaços, voz, tela, DMs, feed, música, Soundpad | Oficial |
| [`apps/desktop-rust`](apps/desktop-rust) | Rust, 5 crates, `egui`/`eframe`, `cpal`, `rodio`, `reqwest`, `tokio-tungstenite` | Cliente desktop nativo para Windows e Linux | **Oficial** |
| [`apps/desktop`](apps/desktop) | Tauri 2 + React | Cliente desktop anterior (WebView + React) | **DEPRECATED** |
| [`packages/contracts`](packages/contracts) | TypeScript, Zod | Fonte única dos contratos: esquemas, DTOs, rotas, eventos e limites | Compartilhado |
| [`scripts`](scripts) e [`deploy`](deploy) | Node.js, shell | Inicialização local e tarefas de operação | Apoio |

Princípios que valem para todo o código:

- **Clean Architecture por módulo.** Cada módulo da API separa `domain` (entidades, erros, portas), `application` (casos de uso), `infrastructure` (SQLite, arquivos, JWT, estado em memória) e `presentation` (controllers e handlers de Socket.IO). O domínio não importa NestJS, SQL, Express, Socket.IO nem `process.env`, e o teste `apps/api/src/test/clean-architecture.boundary.spec.ts` reprova quem tentar.
- **Contratos antes de tudo.** Esquemas Zod, DTOs, rotas, nomes de eventos e limites vivem em `@voxa/contracts`. A API e a Web importam desse pacote; o desktop Rust espelha os mesmos contratos em `voxa-domain` e confere a serialização em testes.
- **Portas e adaptadores.** Os casos de uso dependem de interfaces (repositórios, `MediaStoragePort`, `UnitOfWorkPort`, `RealtimeEmitterPort`), não de banco ou framework. É isso que mantém aberto o caminho para PostgreSQL e S3/MinIO.
- **Desktop em camadas.** O workspace Rust tem cinco crates: `voxa-domain` (puro) é a base; `voxa-application` depende só dele; `voxa-infra` e `voxa-audio` implementam as portas; `voxa-ui` monta tudo e gera o binário `voxa-desktop`.
- **Banco e mídia sem infraestrutura pesada.** SQLite pelo módulo nativo `node:sqlite` e arquivos em disco local. Não precisa de Docker nem de PostgreSQL para rodar.

```mermaid
flowchart LR
    WA["Web A<br/>React + WebRTC"]
    WB["Web B<br/>React + WebRTC"]
    RUST["Desktop Rust<br/>egui/eframe"]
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
    RUST <-->|"HTTPS + WSS"| SRV
    WA <==>|"WebRTC P2P: voz e tela"| WB
```

O detalhamento de cada camada, o protocolo REST e Socket.IO, os eventos de WebRTC, as regras de fronteira e um guia para agentes de IA estão em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Como rodar localmente

### Pré-requisitos

- **Node.js 22 ou superior** com npm (verificado com Node 26.13.1 e npm 11.20.0).
- **Rust stable** para o desktop. No Windows, Visual Studio Build Tools com a carga de C++ e o Windows SDK. No Linux, as bibliotecas de X11/Wayland, OpenGL e ALSA listadas em [`apps/desktop-rust/README.md`](apps/desktop-rust/README.md).
- Para o Voxa Música no Windows, o inicializador baixa o `yt-dlp.exe` automaticamente. Sem ele, o resto do Voxa funciona normalmente.

### API e Web

```powershell
npm ci
npm run dev
```

- **API:** http://localhost:3101 (prefixo `/api/v1`, saúde em `/api/v1/health`)
- **Web:** http://localhost:5173

No PowerShell do Windows, use `npm.cmd` (`npm.cmd ci`, `npm.cmd run dev`): o atalho `npm` costuma cair no `npm.ps1`, que a política de execução bloqueia. Na primeira subida, a API cria o banco em `apps/api/storage/voxa.db`, roda as migrações e, se precisar, baixa o `yt-dlp`. Para gerar o `.env` e subir tudo com um clique, use `start-voxa.bat` no Windows ou `./start-voxa.sh` no Linux/macOS. O modelo de variáveis está em [`.env.example`](.env.example).

### Desktop Rust

```powershell
cd apps/desktop-rust
cargo run -p voxa-ui
```

Por padrão o desktop fala com `https://diegovps.tech` (API) e `wss://diegovps.tech` (tempo real). Para usar a API local:

```powershell
$env:VOXA_API_URL = "http://localhost:3101"
$env:VOXA_WS_URL = "ws://localhost:3101"
cargo run -p voxa-ui
```

Também dá para trocar os endereços dentro do próprio app, em Configurações. Os dois clientes oficiais usam a mesma conta e o mesmo servidor.

### Testes e validação

| O que valida | Comando |
| --- | --- |
| Build de contratos, API e Web | `npm run build` |
| Tipos de contratos, API e Web | `npm run typecheck` |
| Testes de contratos, API e Web (Vitest) | `npm test` |
| Testes dos cinco crates Rust | `cd apps/desktop-rust && cargo test --workspace` |
| Build release do desktop | `cd apps/desktop-rust && cargo build --release -p voxa-ui` |

O workflow [`.github/workflows/desktop-rust.yml`](.github/workflows/desktop-rust.yml) roda os testes e o build release do cliente Rust em Windows e Ubuntu a cada mudança em `apps/desktop-rust`.

## Comunidade e contribuição

O Voxa é aberto de verdade: código, decisões e roteiro pertencem à comunidade. Antes de abrir uma issue ou um pull request, passe pelos documentos abaixo.

| Documento | Para que serve |
| --- | --- |
| [`CHARTER.md`](CHARTER.md) | Estatuto do projeto: propósito, valores, governança e como as decisões são tomadas |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Guia de contribuição: fluxo de branches, commits, testes e revisão, incluindo a aceitação de PRs feitos com agentes de IA |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Arquitetura detalhada do monorepo, contratos e regras de fronteira |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | Código de conduta da comunidade |
| [`SECURITY.md`](SECURITY.md) | Como relatar vulnerabilidades com responsabilidade |

PRs produzidos com agentes de IA são bem-vindos, desde que sigam o `CONTRIBUTING.md`: escopo claro, testes passando, respeito às fronteiras de cada camada e transparência sobre o que foi gerado ou revisado por IA. Contribuições humanas e assistidas por IA seguem o mesmo padrão de qualidade e o mesmo código de conduta.

## Licença e créditos

O Voxa é distribuído sob a **Licença MIT** (texto completo em [`LICENSE`](LICENSE)): Copyright (c) 2026 Diego Jimenes e Contribuidores do Voxa. Você pode usar, copiar, modificar, publicar, distribuir, sublicenciar e vender cópias, desde que o aviso de copyright e a permissão sejam mantidos em todas as cópias.

Forkar é permitido e bem-vindo. Não é uma obrigação legal, mas um pedido gentil: se você criar um fork ou um projeto derivado, mantenha um crédito ou uma referência ao Voxa original em https://github.com/diegojimenes/voxa. Isso ajuda outras pessoas a encontrar o projeto e a comunidade a continuar crescendo.
