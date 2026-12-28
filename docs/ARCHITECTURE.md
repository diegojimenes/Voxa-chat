# Arquitetura do Voxa

Este documento explica como o monorepo do Voxa está organizado, quais são as regras de fronteira entre as camadas e como contribuir (humano ou agente de IA) sem quebrar os padrões do projeto. Ele reflete o código atual. Quando houver dúvida, a fonte da verdade é sempre o código, os contratos em `packages/contracts` e os testes de fronteira.

## 1. Visão geral do sistema

O Voxa tem duas aplicações oficiais (API e Web), dois clientes desktop e um pacote de contratos:

- **API (`apps/api`)** em NestJS 11, com REST em `/api/v1` e tempo real em Socket.IO v4 na mesma porta HTTP (padrão `3101`).
- **Web (`apps/web`)** em React 19 + Vite 7: SPA modular. A mesma interface também é usada pelo cliente desktop Tauri; voz e compartilhamento de tela usam WebRTC.
- **Desktop Tauri (`apps/desktop`)** em Tauri 2 + React (v0.9.5): cliente desktop **alternativo oficial**, com paridade completa com a web, empacotado como instalador NSIS para Windows sobre o WebView2.
- **Desktop Rust (`apps/desktop-rust`)** em Rust com interface `egui`/`eframe` e cinco crates: cliente desktop nativo em **Beta**, em evolução e otimização contínua, para Windows e Linux. Fala com a mesma API REST e o mesmo Socket.IO.
- **Contratos (`packages/contracts`)**: esquemas Zod, tipos, rotas, nomes de eventos e limites compartilhados entre API e Web.

```mermaid
flowchart LR
    WA["Web A<br/>React + WebRTC"]
    WB["Web B<br/>React + WebRTC"]
    TAURI["Desktop Tauri<br/>React + WebRTC"]
    RUST["Desktop Rust (Beta)<br/>egui/eframe + cpal/rodio"]
    subgraph SRV["apps/api • NestJS • :3101"]
        REST["Controllers REST<br/>/api/v1"]
        WS["Socket.IO v4<br/>JWT no handshake"]
        UC["Casos de uso<br/>por módulo"]
        MEM["Estado em memória<br/>voz, música, presença"]
        REST --> UC
        WS --> UC
        UC --> MEM
    end
    DB[("SQLite<br/>node:sqlite")]
    DISK[("Disco local<br/>mídia, música, soundpad")]
    UC --> DB
    UC --> DISK
    WA <-->|"HTTPS + WSS"| SRV
    WB <-->|"HTTPS + WSS"| SRV
    TAURI <-->|"HTTPS + WSS"| SRV
    RUST <-->|"HTTPS + WSS"| SRV
    WA <==>|"WebRTC P2P: voz e tela"| WB
    TAURI <==>|"WebRTC P2P: voz e tela"| WA
```

- **Dados duráveis** (usuários, espaços, canais, mensagens, DMs, conexões, feed, músicas do Soundpad, convites) ficam no SQLite nativo do Node (`node:sqlite`, classe `DatabaseSync`).
- **Arquivos** (imagens, figurinhas, GIFs em cache, sons do Soundpad, cache de música) ficam em disco local, em pastas configuráveis.
- **Estado de tempo real** (quem está em cada sala de voz, fila e reprodução de música, presença online) fica em memória de uma única instância da API. Reiniciar a API limpa esse estado.
- **WebRTC** conecta os navegadores diretamente para áudio e tela. O servidor apenas autentica, controla a ocupação da sala e repassa ofertas, respostas e candidatos ICE.

Os dois clientes desktop usam a mesma conta, a mesma API e o mesmo Socket.IO. O **Tauri** (`apps/desktop`, alternativo oficial) tem paridade completa com a web, incluindo voz e tela por WebRTC; o **Rust** (`apps/desktop-rust`, Beta) é a alternativa nativa em evolução e otimização contínua, ainda sem pilha WebRTC. Veja [`apps/desktop/README.md`](../apps/desktop/README.md) e [`apps/desktop-rust/README.md`](../apps/desktop-rust/README.md).

## 2. Mapa do monorepo

```text
voxa/
├─ apps/
│  ├─ api/                 # NestJS 11 + Socket.IO 4 + node:sqlite
│  │  ├─ src/modules/      # módulos de domínio (ver seção 3)
│  │  ├─ src/shared/       # config, banco, realtime, segurança, filtros
│  │  ├─ src/test/         # testes de integração e de fronteira
│  │  └─ scripts/          # cópia de assets no build, retenção, yt-dlp
│  ├─ web/                 # React 19 + Vite 7 + React Router 7
│  │  └─ src/
│  │     ├─ app/           # rotas, shell, providers, plugins
│  │     ├─ modules/       # módulos por domínio
│  │     └─ shared/        # config, HTTP, socket, UI, estilos
│  ├─ desktop-rust/        # cliente nativo em Rust (Beta, em evolução e otimização)
│  │  └─ crates/           # voxa-domain, voxa-application, voxa-infra, voxa-audio, voxa-ui
│  └─ desktop/             # cliente desktop alternativo oficial (Tauri 2 + React, v0.9.5)
├─ packages/
│  └─ contracts/           # @voxa/contracts: Zod, DTOs, rotas, eventos, limites
├─ scripts/                # start-voxa.mjs (inicializador de um clique)
├─ deploy/                 # retenção de mensagens/mídia no VPS
└─ .github/workflows/      # CI da API/Web e dos clientes desktop (Tauri e Rust)
```

## 3. API (`apps/api`)

### 3.1 Bootstrap e composição

`src/main.ts` cria a aplicação com `AppModule` e chama `configureApp` (`src/bootstrap.ts`), que aplica:

- Desativação do cabeçalho `X-Powered-By` e cabeçalhos de segurança (incluindo HSTS quando a requisição é HTTPS ou `NODE_ENV=production`).
- Limitador de requisições HTTP (`createHttpRateLimiterMiddleware`, controlado por `RATE_LIMIT_ENABLED`).
- CORS com as origens de `CORS_ORIGIN` (separadas por vírgula) e `credentials: true`.
- Adaptador Socket.IO próprio (`VoxaIoAdapter`) com limite de buffer de 128 KB e o mesmo CORS.
- Prefixo global `api/v1`.
- Filtro global de exceções de domínio (`DomainExceptionFilter`), que converte erros de domínio em respostas HTTP padronizadas.

O `AppModule` monta o núcleo (`DatabaseModule`, `AuthModule`, `RealtimeModule`) e importa os módulos de funcionalidade por listas de extensão:

| Lista | Arquivo | Módulos |
| --- | --- | --- |
| `CORE_FEATURE_MODULES` | `src/modules/core.feature.ts` | Connections, Media, Stickers, Gifs, Groups, Channels, Messaging, Feed |
| `VOICE_FEATURE_MODULES` | `src/modules/voice.feature.ts` | Voice |
| `MUSIC_FEATURE_MODULES` | `src/modules/music.feature.ts` | Music |
| `SOUNDPAD_FEATURE_MODULES` | `src/modules/soundpad.feature.ts` | Soundpad |

Também entram `ClientModule` (versão mínima do cliente, com respostas separadas por cliente em `GET /api/v1/client/version`) e o `HealthController` (`GET /api/v1/health`).

### 3.2 Camadas e regras de dependência

Cada módulo em `src/modules/<nome>` segue o mesmo desenho:

| Camada | Contém | Não pode conter |
| --- | --- | --- |
| `domain` | Entidades, objetos de valor, erros de domínio, portas (interfaces de repositório e serviços) | `@nestjs/*`, `node:sqlite`, `node:fs`, `node:http(s)`, `node:dns`, `node:child_process`, `socket.io`, `express`, `process.env` |
| `application` | Casos de uso que orquestram entidades e portas | Qualquer item acima e imports de `infrastructure/` |
| `infrastructure` | Adaptadores: repositórios SQLite, gateways de arquivo, JWT, hashing, stores em memória, provedores externos | Regra de negócio que deveria estar em `domain`/`application` |
| `presentation` | Controllers REST, handlers de Socket.IO, guards, pipes, filtros, decorators | Acesso direto a banco ou arquivo |

O teste `apps/api/src/test/clean-architecture.boundary.spec.ts` lê os arquivos de `domain/` e `application/` e falha se encontrar imports proibidos. O módulo `music` tem regras próprias e mais rígidas no mesmo teste.

`src/shared` guarda o que é comum aos módulos, também separado por camada:

- `shared/domain`: erros e portas compartilhadas (`RealtimeEmitterPort`, `UnitOfWorkPort`, `ClockPort`, `IdGeneratorPort` etc.).
- `shared/infrastructure`: `config` (validação de ambiente com Zod), `crypto` (scrypt e JWT), `database` (SQLite e migrações), `realtime` (gateway, registro de handlers, presença), `security` (rate limit), `system` (implementações de relógio e IDs).
- `shared/presentation`: decorators (`CurrentUser`), guards (`JwtAuthGuard`), pipes (`ZodValidationPipe`), filtros e o `HealthController`.

### 3.3 Módulos da API

| Módulo | Caminho | Responsabilidade |
| --- | --- | --- |
| `auth` | `src/modules/auth` | Cadastro com código de convite, login por e-mail ou `@username`, logout, perfil (`GET/PATCH /auth/me`), avatar e bio, convites administrativos e pessoais, busca e sugestões de usuários, seguir e deixar de seguir |
| `groups` | `src/modules/groups` | Espaços privados por código de convite, papéis `OWNER`/`MEMBER`, entrada e saída, regeneração de convite, edição de nome/descrição/avatar, expulsão e restrição de membros |
| `channels` | `src/modules/channels` | Canais `TEXT` e `VOICE` dentro de um espaço, criação, listagem e edição |
| `messaging` | `src/modules/messaging` | Mensagens de canal e DMs: envio, edição, exclusão, reações, anexos (imagem, figurinha, GIF), paginação por cursor e eventos em tempo real |
| `connections` | `src/modules/connections` | Pedidos de conexão (`request`, `accept`, `decline`, remoção), listagem de conectados e pendentes e o portão `DmConnectionGatePort` que regula DMs |
| `media` | `src/modules/media` | Upload e entrega de imagens (JPEG, PNG, WebP, GIF; até 5 MB), validação por tipo e bytes mágicos |
| `stickers` | `src/modules/stickers` | Figurinhas: listagem, envio, exclusão e entrega dos arquivos |
| `gifs` | `src/modules/gifs` | Busca de GIFs em provedores externos (Tenor/Giphy, conforme `GIF_PROVIDER`) e proxy dos arquivos |
| `feed` | `src/modules/feed` | Posts com escopos `following` e `explore`, posts por usuário, curtidas idempotentes, comentários (texto e/ou figurinha), prévia de links com embeds (YouTube, Spotify, Reddit, link comum) e proteção anti-SSRF |
| `voice` | `src/modules/voice` | Estado das salas de voz em memória, limite de participantes, heartbeat, limpeza de sessões inativas, sinalização WebRTC (repasse de offer/answer/ICE), trava de transmissão de tela e servidores ICE |
| `music` | `src/modules/music` | Palco de música da sala de voz: busca no YouTube via `yt-dlp`, estado da sala e fila em memória, controle de reprodução por socket, cache local e streaming com token HMAC |
| `soundpad` | `src/modules/soundpad` | Catálogo de sons oficiais e pessoais, upload/validação/exclusão, reprodução na sala de voz com cooldown e entrega de áudio com token HMAC |
| `client` | `src/modules/client` | `GET /client/version`: versão mínima exigida, URL de download e se a atualização é bloqueante. Sem query ou com `client=web`, lê `VOXA_CLIENT_*`; com `client=tauri`, lê `VOXA_TAURI_REQUIRED_VERSION`, `VOXA_TAURI_DOWNLOAD_URL` e `VOXA_TAURI_UPDATE_BLOCKING`, mantendo a checagem do cliente Tauri independente |
| `shared` | `src/shared` | Infraestrutura transversal descrita na seção 3.2 |

### 3.4 Persistência, mídia e evolução

- **Banco:** `node:sqlite` com `DatabaseSync`, sem driver externo. As migrações ficam em `src/shared/infrastructure/database/sqlite/migrations` (`001_initial_schema.sql` até `009_*`) e são aplicadas na subida da API. O caminho do arquivo vem de `SQLITE_PATH` (padrão `./storage/voxa.db`).
- **Portas:** casos de uso dependem de repositórios e de `UnitOfWorkPort`, não do driver. `DB_DRIVER` aceita `sqlite` ou `postgres` no esquema de ambiente, mas só o adaptador SQLite está implementado.
- **Mídia:** o upload passa por `MediaStoragePort`, implementado por `LocalDiskMediaStorage` (pasta `MEDIA_LOCAL_DIR`, URL pública `MEDIA_PUBLIC_BASE_URL`). `MEDIA_DRIVER` aceita `local` ou `s3`, mas só o disco local está implementado.
- **Mídia entre origens:** as rotas de entrega de arquivos (mídia e avatares em `/api/v1/media/`, figurinhas, GIFs locais em `/api/v1/gifs/assets/`, áudio do Soundpad e stream de Música) respondem com `Cross-Origin-Resource-Policy: cross-origin`. Isso permite que o cliente Tauri, cuja origem é `http://tauri.localhost` (ou `http://localhost:1420` em desenvolvimento), carregue imagens, avatares, figurinhas, GIFs e áudios do servidor conectado; a entrega continua protegida por token assinado quando a rota exige autorização.
- **Conversão de tipos:** `@voxa/contracts` define os formatos de fio; os controllers validam entradas com `ZodValidationPipe` e convertem para casos de uso.

Para produção, o caminho é criar adaptadores PostgreSQL e S3/MinIO para as mesmas portas e ligá-los pela configuração, sem tocar nos casos de uso. As migrações SQL atuais usam sintaxe SQLite e precisarão de versões equivalentes para PostgreSQL.

### 3.5 Tempo real (Socket.IO v4)

O gateway fica em `src/shared/infrastructure/realtime/app.gateway.ts` e roda no mesmo servidor HTTP da API.

- **Autenticação:** o token JWT é lido de `auth.token` no handshake ou do cabeçalho `Authorization: Bearer <token>`. Sem token válido, a conexão é recusada.
- **Salas internas:** cada socket autenticado entra em `user:{userId}`; sockets de membros de um espaço entram em `group:{groupId}` para receber avisos de mensagens e ocupação de voz; salas de voz têm seus próprios canais de emissão.
- **Presença:** `PresenceStore` controla conexões por usuário e dispara `presence:update` para quem precisa saber quem está online.
- **Limite de eventos:** cada socket pode emitir até 60 eventos a cada 10 segundos.
- **Handlers plugáveis:** módulos registram seus handlers no `WsHandlerRegistry` (`WsFeatureHandler` com `events`, `onConnect` e `onDisconnect`), sem editar o gateway. O formato de resposta segue `WsAck<T>` dos contratos.
- **Validação:** cada handler valida o payload com o esquema Zod correspondente antes de chamar o caso de uso.

Famílias de eventos (nomes exatos definidos em `packages/contracts`):

| Família | Eventos | Uso |
| --- | --- | --- |
| Presença | `presence:update` | Online/offline de usuários |
| Conexões | `connection:updated` | Mudança de estado de conexão ou pedido de DM |
| Mensagens | `channel:subscribe`, `channel:unsubscribe`, `channel:message:send`, `channel:message:new`, `channel:message:notify`, `channel:message:edit`, `channel:message:updated`, `channel:message:deleted`, `dm:message:send`, `dm:message:new`, `dm:message:edit`, `dm:message:updated`, `dm:message:deleted`, `message:reaction:updated` | Chat de canais e DMs em tempo real |
| Voz | `voice:join`, `voice:leave`, `voice:heartbeat`, `voice:state:update`, `voice:peer:joined`, `voice:peer:left`, `voice:peer:state`, `voice:channel:occupancy`, `voice:session:replaced`, `voice:signal:offer`, `voice:signal:answer`, `voice:signal:ice-candidate`, `voice:screen:start`, `voice:screen:stop`, `voice:screen:started`, `voice:screen:stopped` | Ocupação da sala, sinalização WebRTC e compartilhamento de tela |
| Música | `music:state:get`, `music:queue:add`, `music:playback:pause`, `music:playback:resume`, `music:playback:skip`, `music:playback:seek`, `music:queue:remove`, `music:playback:stop`, `music:state:updated` | Controle e sincronização do palco de música |
| Soundpad | `soundpad:play`, `soundpad:played` | Disparo de um som e aviso aos participantes da sala |
| Espaços | `group:updated`, `channel:updated` | Reservados para atualizações ao vivo de metadados |

### 3.6 Voz, música e Soundpad em detalhe

**Salas de voz (`voice`)**

- O estado fica em `InMemoryVoiceRoomStore`. O limite padrão é de 10 participantes (`VOICE_MAX_PARTICIPANTS`, aceita de 1 a 10).
- Entrar em outra sala encerra a sessão anterior; a sessão antiga recebe `voice:session:replaced`.
- O cliente web envia `voice:heartbeat` a cada 10 segundos; o desktop Rust, a cada 15 segundos (`VOICE_HEARTBEAT_INTERVAL`). O servidor remove participantes sem heartbeat após `VOICE_HEARTBEAT_TTL_MS` (padrão 30 segundos, aceita de 5 a 120 segundos) por meio do `VoiceHeartbeatSweeper`.
- O áudio e a tela viajam por WebRTC em malha (cada participante conecta diretamente aos demais). A API entrega os servidores ICE em `GET /api/v1/voice/ice-servers` e no estado da sala. `WEBRTC_STUN_URLS` já traz dois servidores públicos do Google por padrão; `WEBRTC_TURN_URLS`, `WEBRTC_TURN_USERNAME` e `WEBRTC_TURN_CREDENTIAL` são opcionais e necessários em redes restritivas.
- Apenas uma pessoa por sala transmite a tela por vez. A captura é pedida em 1280×720 (720p), até 30 quadros por segundo e sem áudio. Quem transmitiu, ou o servidor ao detectar desconexão/timeout, encerra a transmissão e avisa a sala.

**Palco de música (`music`)**

- Fonte única: YouTube. A busca e a obtenção do áudio usam o `yt-dlp` standalone configurado em `MUSIC_YTDLP_PATH` (o inicializador garante o binário no Windows). O áudio baixado vai para cache em disco (`MUSIC_CACHE_DIR`), com limite de tamanho e tempo de vida configuráveis.
- A fila aceita até 30 músicas (`MUSIC_MAX_QUEUE_SIZE`) e cada faixa pode ter até 20 minutos (`MUSIC_MAX_TRACK_DURATION_SEC`). A busca retorna até 10 resultados por padrão.
- O estado da sala (`idle`, `loading`, `playing`, `paused`) e a fila ficam em memória por instância. O cliente recebe `music:state:updated` e reproduz o áudio de `GET /api/v1/music/channels/:channelId/stream/:trackId`, protegido por token HMAC com validade configurável (`MUSIC_STREAM_TOKEN_TTL_SEC`, padrão 30 minutos).
- Os arquivos de áudio ficam no cache local; o token e o estado da sala são o que impedem reprodução por quem não participa.

**Soundpad (`soundpad`)**

- Cada pessoa pode ter até 32 sons pessoais; o catálogo também inclui sons oficiais. Cada som tem no máximo 2 MB e 10 segundos, nos formatos MP3, OGG, WAV ou WebM.
- O upload é validado por bytes mágicos no adaptador de armazenamento. A reprodução é limitada por um cooldown em memória (`SOUNDPAD_COOLDOWN_MS`, padrão 1800 ms).
- Ao receber `soundpad:play`, o servidor valida a sala e o cooldown, emite `soundpad:played` para a sala e entrega o áudio em `GET /api/v1/soundpad/sounds/:soundId/audio` com token HMAC de curta duração (`SOUNDPAD_ROOM_TOKEN_TTL_SEC`, padrão 60 segundos). Cada cliente toca o áudio localmente.

### 3.7 Superfície REST (resumo)

Todas as rotas ficam sob `/api/v1`. A coluna "Base" é o prefixo do controller; os contratos em `packages/contracts` trazem constantes de rota para algumas áreas (por exemplo, `FEED_ROUTES`).

| Base | Operações principais |
| --- | --- |
| `/health` | `GET` (público) |
| `/auth` | `POST /register`, `POST /login`, `POST /logout`, `GET/PATCH /me`, `POST /invitations`, `GET/POST /invitations/mine` |
| `/users` | `PATCH /me`, `GET /search`, `GET /suggestions`, `GET /profile/:username`, `POST/DELETE /:userId/follow` |
| `/groups` | `POST /`, `GET /`, `POST /join`, `GET /:groupId`, `PATCH /:groupId`, `GET /:groupId/members`, `DELETE /:groupId/leave`, `POST /:groupId/invite/regenerate`, `DELETE /:groupId/members/:memberId`, `PATCH /:groupId/members/:memberId/restriction` |
| `/groups/:groupId/channels` | `POST /`, `GET /`, `PATCH /:channelId` |
| `/channels/:channelId/messages` | `GET /`, `POST /`, `PATCH /:messageId`, `DELETE /:messageId`, `POST /:messageId/reactions` |
| `/dms` | `POST /`, `GET /`, `GET /:conversationId/messages`, `POST /:conversationId/messages`, `PATCH/DELETE /:conversationId/messages/:messageId`, `POST /:conversationId/messages/:messageId/reactions` |
| `/connections` | `GET /`, `POST /request`, `POST /:connectionId/accept`, `POST /:connectionId/decline`, `DELETE /:connectionId` |
| `/media` | `POST /upload`, `GET /*key` |
| `/stickers` | `GET /`, `POST /`, `DELETE /:stickerId`, `GET /assets/:filename` |
| `/gifs` | `GET /search`, `GET /assets/:filename` |
| `/feed` | `GET/POST /posts`, `GET /users/:userId/posts`, `DELETE /posts/:postId`, `POST/DELETE /posts/:postId/like`, `POST /link-preview`, `GET/POST /posts/:postId/comments`, `DELETE /posts/:postId/comments/:commentId` |
| `/music` | `GET /search`, `GET /channels/:channelId/state`, `GET /channels/:channelId/stream/:trackId` |
| `/soundpad` | `GET/POST /sounds`, `DELETE /sounds/:soundId`, `GET /sounds/:soundId/audio`, `GET /assets/:filename` |
| `/voice` | `GET /voice/ice-servers`, `GET /channels/:channelId/voice-state` |
| `/client` | `GET /version` (query opcional `client=tauri` ou `client=web`) |

Com exceção de saúde, cadastro, login e entrega pública de arquivos, as rotas exigem `Authorization: Bearer <token>`.

## 4. Contratos compartilhados (`packages/contracts`)

O pacote `@voxa/contracts` é a fonte única do formato de fio:

- **Esquemas Zod e tipos inferidos:** um arquivo `*.contracts.ts` por domínio (`auth`, `channels`, `common`, `connections`, `feed`, `gifs`, `groups`, `media`, `messaging`, `music`, `soundpad`, `stickers`, `voice`).
- **Constantes de rota e eventos:** por exemplo `FEED_ROUTES` e `*_WS_EVENTS` (`PRESENCE_WS_EVENTS`, `CONNECTION_WS_EVENTS`, `MESSAGING_WS_EVENTS`, `VOICE_WS_EVENTS`, `MUSIC_WS_EVENTS`, `SOUNDPAD_WS_EVENTS`).
- **Limites de negócio:** tamanho de mensagens e posts, 10 participantes de voz, 5 MB de imagem, 2 MB e 10 segundos de Soundpad, 30 músicas na fila, 20 minutos por faixa, entre outros.
- **Build:** `scripts/build.mjs` gera `dist/cjs` e `dist/esm` com declarações de tipo. A API consome o pacote via workspace; a Web também, e o desktop Tauri herda esse consumo por usar a interface e os clientes compartilhados de `apps/web`. O desktop Rust **não** importa o pacote: ele replica os contratos em `voxa-domain` (`models`, `events`, `errors`) e tem testes de serialização para garantir que os nomes de campos e eventos continuem iguais.

**Regra de ouro:** toda mudança de formato de fio começa em `packages/contracts` e termina nos consumidores (API, Web — também usada pelo desktop Tauri — e desktop Rust) com testes atualizados. Nunca altere só um lado.

## 5. Web (`apps/web`)

- **Stack:** React 19, TypeScript, Vite 7, React Router 7, Socket.IO Client e APIs nativas de WebRTC. Estado por contexto React em cada módulo; não há biblioteca global de estado.
- **Entrada:** `src/main.tsx` monta `App` (`src/app/App.tsx`), com `providers.tsx`, `router.tsx`, `AppShell`, `ClientUpdateBanner` e `DesktopTitleBar` (este último para a janela do cliente Tauri).
- **Rotas:** `/auth`, `/groups`, `/groups/:groupId`, `/dms`, `/dms/:conversationId`, `/feed`, `/u/:username`. Rotas protegidas passam pelo `ProtectedShell`.
- **Plugins:** `src/app/plugins` expõe `core.plugin.tsx` (GroupsPage, DirectMessagesPage, FeedPage) e `voice.plugin.tsx`. É o ponto de extensão da camada de apresentação.
- **Camadas nos módulos:** `domain` (tipos, regras puras, validações), `application` (contextos, hooks e orquestração), `infrastructure` (clientes HTTP e Socket.IO do módulo), `presentation` (componentes React e CSS). Nem todo módulo precisa das quatro pastas; `channels`, por exemplo, tem apenas `domain` e `infrastructure`.

| Módulo | Responsabilidade |
| --- | --- |
| `auth` | Login, cadastro com convite, sessão e perfil do usuário |
| `groups` | Espaços, membros, convites, configurações e canais |
| `channels` | Seleção e estado de canais |
| `messaging` | Chat de canais, DMs, conexões, anexos, reações e edição |
| `feed` | Posts, curtidas, comentários, seguidores e prévia de links |
| `voice` | Sala de voz, malha WebRTC, compartilhamento de tela, dispositivos e supressão de ruído |
| `music` | Palco de música: busca, fila, controles e sincronização da reprodução |
| `soundpad` | Biblioteca de sons e disparo na sala de voz |
| `notifications` | Central de notificações |
| `profile` | Perfil público de usuários |

- **Base compartilhada:** `src/shared/config/env.ts` resolve `VITE_API_URL` e `VITE_WS_URL`. No runtime Tauri (`__TAURI_INTERNALS__`), se houver um servidor salvo em `localStorage` na chave `voxa.desktop.serverUrl`, ele tem prioridade e define `apiUrl` como `<origem>/api/v1` e `wsUrl` como `<origem>`; `setStoredDesktopServerUrl` valida que a URL usa `http://` ou `https://` e não contém credenciais. Sem esse override, em `localhost` (e em `*.localhost`, o que inclui a origem `http://tauri.localhost` do app instalado) valem as variáveis `VITE_*` ou os padrões `http://localhost:3101/api/v1` e `http://localhost:3101`; fora de `localhost`, a SPA usa a mesma origem da página com `/api/v1` e o Socket.IO nessa origem.
- **Servidor em runtime e mídia:** `src/shared/infrastructure/http/server-url.ts` centraliza a resolução das URLs de mídia devolvidas pelo servidor: caminhos relativos conhecidos (`/api/v1/media/`, `/api/v1/stickers/assets/`, `/api/v1/gifs/assets/`, `/api/v1/soundpad/`, `/api/v1/music/`) são convertidos para o `origin` do servidor conectado. `api-client.ts` aplica essa conversão às respostas REST e `socket-client.ts` aos payloads e acks do Socket.IO, garantindo que imagens, avatares, figurinhas, GIFs e áudios carreguem do servidor certo — inclusive quando o usuário troca de servidor em runtime no Tauri. Na tela de login do Tauri, **"Servidor conectado"** mostra a origem ativa e oferece **Salvar e recarregar** (grava o override e recarrega a janela) e **Restaurar padrão** (remove o override e recarrega). `src/shared/infrastructure` também concentra `client-update.api.ts` (o `socket-client.ts` usa token em `auth.token` e transporte `websocket` com fallback para `polling`). `src/shared/ui` e `src/shared/styles` guardam componentes e o tema.
- **WebRTC:** `src/modules/voice/infrastructure/webrtc-mesh.manager.ts` cria uma conexão por par na malha; `noise-processor.ts` cuida da supressão de ruído; `application/voice.context.tsx` orquestra entrada, saída, sinais e tela. `presentation/VoiceStage.tsx` é o palco que exibe participantes e a tela compartilhada.
- **Testes:** Vitest com Testing Library e jsdom (`npm run test:web`).

## 6. Desktop Rust (Beta) — `apps/desktop-rust`

O `apps/desktop-rust` é o cliente desktop nativo em **Beta**, em evolução e otimização contínua. A alternativa oficial com paridade completa com a web é o cliente Tauri [`apps/desktop`](../apps/desktop/README.md) (v0.9.5), descrito na seção 7. Enquanto estiver em Beta, o foco do workspace Rust é ampliar a paridade e otimizar desempenho e estabilidade; a interface e os recursos podem mudar entre versões.

### 6.1 Os cinco crates

| Crate | Arquivos-chave | Responsabilidade | Depende de (workspace) |
| --- | --- | --- | --- |
| `voxa-domain` | `src/errors.rs`, `src/events.rs`, `src/ports.rs`, `src/models/*` | Camada pura: erros, modelos compatíveis com o formato de fio, constantes de eventos e portas `VoxaApiPort`, `RealtimePort`, `StoragePort` e `AudioEnginePort` | nenhum crate interno |
| `voxa-application` | `src/commands.rs`, `src/state.rs`, `src/controller.rs` | Casos de uso do cliente: enum `AppCommand`, snapshot `AppState`, `VoxaAppController` que orquestra as portas | `voxa-domain` |
| `voxa-infra` | `src/http.rs`, `src/realtime.rs`, `src/storage.rs` | Adaptadores: `VoxaHttpClient` (REST), `SocketIoRealtimeClient` (Socket.IO v4/Engine.IO v4 em Rust puro sobre `tokio-tungstenite`), `LocalJsonStorage` (sessão e preferências em JSON) | `voxa-domain` |
| `voxa-audio` | `src/lib.rs` | Motor de áudio nativo `NativeAudioEngine`: dispositivos e nível do microfone com `cpal`; reprodução de música e Soundpad com `rodio` em thread dedicada | `voxa-domain` |
| `voxa-ui` | `src/main.rs`, `src/app.rs`, `src/views/*`, `src/theme.rs`, `src/widgets.rs`, `src/media_cache.rs` | Interface nativa com `egui`/`eframe` (OpenGL via `glow`, backend X11 e Wayland) e composição da aplicação. Gera o binário `voxa-desktop` | todos os outros quatro |

```mermaid
flowchart BT
    DOMAIN["voxa-domain<br/>modelos, eventos, erros, portas"]
    APP["voxa-application<br/>AppCommand, AppState, controller"]
    INFRA["voxa-infra<br/>HTTP, Socket.IO, JSON local"]
    AUDIO["voxa-audio<br/>cpal + rodio"]
    UI["voxa-ui<br/>egui/eframe • binário voxa-desktop"]

    APP -->|depende de| DOMAIN
    INFRA -->|depende de| DOMAIN
    AUDIO -->|depende de| DOMAIN
    UI -->|depende de| APP
    UI -->|depende de| INFRA
    UI -->|depende de| AUDIO
    UI -->|depende de| DOMAIN
```

As dependências acima são exatamente as declaradas nos `Cargo.toml` de cada crate. `voxa-infra` e `voxa-audio` não dependem de `voxa-application`; ambos implementam portas definidas em `voxa-domain` e são injetados na raiz de composição.

### 6.2 Fluxo de dados e composição

`crates/voxa-ui/src/main.rs` é a raiz de composição:

1. Cria um runtime Tokio multi-thread e inicializa `tracing` (filtro configurável por `RUST_LOG`, padrão `info`).
2. Instancia `LocalJsonStorage`, `VoxaHttpClient::from_env()`, `SocketIoRealtimeClient` e `NativeAudioEngine`, todos atrás de `Arc`.
3. Monta o `VoxaAppController` com essas quatro portas e dispara `AppCommand::Bootstrap`.
4. Abre a janela `Voxa` (1280×800, mínimo 920×620) com `eframe::run_native`; ao fechar, chama `shutdown()` no controller e encerra o runtime.

```mermaid
sequenceDiagram
    participant UI as voxa-ui (egui)
    participant C as VoxaAppController
    participant API as VoxaApiPort (VoxaHttpClient)
    participant RT as RealtimePort (SocketIoRealtimeClient)
    participant ST as StoragePort (LocalJsonStorage)
    participant AU as AudioEnginePort (NativeAudioEngine)
    UI->>C: dispatch(AppCommand::...)
    C->>API: requisições REST /api/v1
    C->>RT: conexão e emissão de eventos
    C->>ST: sessão, preferências e URLs do servidor
    C->>AU: música, Soundpad, mudo e volumes
    RT-->>C: eventos recebidos (mensagens, voz, música, som)
    C-->>UI: AppState (snapshot clonável lido a cada quadro)
```

- **Regra da UI:** `voxa-ui` não faz requisições HTTP nem abre sockets por conta própria. Ela renderiza `AppState` e despacha `AppCommand`. Toda orquestração fica em `voxa-application`.
- **Portas:** qualquer adaptador novo (outro cliente HTTP, armazenamento alternativo, outro backend de áudio) entra implementando a porta correspondente em `voxa-domain` e é injetado em `main.rs`.
- **Configuração de servidor:** `VOXA_API_URL` (padrão `https://diegovps.tech`) e `VOXA_WS_URL` (padrão `wss://diegovps.tech`). O cliente HTTP normaliza a URL e acrescenta `/api/v1` quando o caminho ainda não termina com esse prefixo. Se só `VOXA_API_URL` for definida, o endereço do Socket.IO é derivado dela (`https` vira `wss`, `http` vira `ws`). Em `http://`, só hosts de loopback (`localhost`, `127.0.0.1`, `::1`) são aceitos. O usuário também pode trocar as URLs em Configurações; os valores ficam em `preferences.json`.
- **Persistência local:** `LocalJsonStorage` usa `directories::ProjectDirs` para gravar `session.json` e `preferences.json` na pasta de dados do usuário.
- **Áudio:** `NativeAudioEngine` lista dispositivos com `cpal`, mede o nível do microfone (RMS) e usa uma thread de trabalho com fila de comandos para `rodio`. Limites de segurança: 32 MiB para música, 5 MiB para Soundpad, até 8 sons do Soundpad simultâneos; URLs de áudio precisam ser HTTPS ou HTTP em loopback.
- **Escopo de voz:** o cliente Rust participa da sala de voz (presença, heartbeat, estado, música e Soundpad), reproduz música e efeitos localmente e mede o microfone. A transmissão de voz e tela por WebRTC em malha é feita pelo cliente web; não há pilha WebRTC no workspace Rust. Os eventos de sinalização existem em `voxa-domain::events` para que o estado da sala e os eventos recebidos sejam compreendidos sem erro.
- **Interface:** `src/views` contém `auth`, `spaces` (canais, chat, palco de voz/música, Soundpad), `dms`, `connections`, `feed` e `profile_settings`. As seções de navegação são `Spaces`, `DirectMessages`, `Feed`, `Connections`, `Profile` e `Settings`.
- **Build e testes:** `cargo test --workspace` roda os testes de domínio (serialização de contratos), aplicação (controller), áudio, infraestrutura e cache de mídia. `cargo build --release -p voxa-ui` gera `target/release/voxa-desktop` (ou `voxa-desktop.exe` no Windows). O workflow `.github/workflows/desktop-rust.yml` roda os dois comandos em `windows-latest` e `ubuntu-latest` e publica os binários como artefatos.

Detalhes de pré-requisitos, instalação e solução de problemas estão em [`apps/desktop-rust/README.md`](../apps/desktop-rust/README.md).

## 7. Desktop Tauri (`apps/desktop`) — cliente desktop alternativo oficial

O `apps/desktop` é o cliente desktop **alternativo oficial** do Voxa (versão **0.9.5**), com **paridade completa com a web**: login, espaços, canais, DMs, feed, imagens, avatares, GIFs locais e GIPHY, figurinhas, Soundpad, Música, voz WebRTC e compartilhamento de tela. Ele é uma casca pequena em **Tauri 2 + React**: a janela carrega a mesma SPA React de `apps/web` no WebView2 (WebView do sistema no Windows) e o lado Rust em `src-tauri/` cuida apenas de janela, comandos mínimos e empacotamento.

### 7.1 Estrutura e fluxo

| Peça | Caminho | Responsabilidade |
| --- | --- | --- |
| Pacote e scripts | `apps/desktop/package.json` | `@voxa/desktop` v0.9.5; scripts `dev`, `build` e `bundle`, expostos na raiz como `desktop:dev`, `desktop:build` e `desktop:bundle` |
| Configuração Tauri | `apps/desktop/src-tauri/tauri.conf.json` | Janela 1280×820 (mínimo 980×640), CSP, `beforeDevCommand`, `frontendDist` apontando para `apps/web/dist` e bundle NSIS |
| Casca Rust | `apps/desktop/src-tauri/src/` | Inicialização do Tauri e comando `client_version` (retorna a versão do pacote); os controles de janela usam as APIs do Tauri liberadas em `capabilities` |
| Permissões | `apps/desktop/src-tauri/capabilities/default.json` | Apenas `core:default` e controles básicos de janela (minimizar, maximizar, fechar) |
| Interface | `apps/web` (compartilhada) | Toda a UI e a lógica de apresentação: espaços, chat, DMs, feed, mídia, música, Soundpad, voz WebRTC e tela |
| Resolução de mídia | `apps/web/src/shared/infrastructure/http/server-url.ts` | Converte caminhos relativos de mídia para o `origin` do servidor conectado |

- **Desenvolvimento:** `npm run desktop:dev` sobe a Web em `http://127.0.0.1:1420` e abre a janela; a API local roda em `http://localhost:3101`.
- **Build:** `npm run desktop:build` gera o binário de produção; `npm run desktop:bundle` gera o instalador NSIS em `apps/desktop/src-tauri/target/release/bundle/nsis/`.
- **Versão:** 0.9.5 sincronizada em `apps/desktop/package.json`, `apps/desktop/src-tauri/Cargo.toml` e `apps/desktop/src-tauri/tauri.conf.json`.

### 7.2 Servidor em runtime, mídia e CORS

- **Padrão de build:** `VITE_API_URL` e `VITE_WS_URL` definem a API REST e o Socket.IO usados quando não há servidor escolhido em runtime. Sem elas, o padrão é `http://localhost:3101/api/v1` e `http://localhost:3101`.
- **Troca em runtime:** na tela de login do Tauri, o controle **"Servidor conectado"** mostra o servidor ativo e permite apontar o app para outro servidor sem recompilar. **Salvar e recarregar** grava a origem validada em `localStorage` (`voxa.desktop.serverUrl`) e recarrega a janela; **Restaurar padrão** remove o override e recarrega. A partir daí o endereço vale para API REST (`<origem>/api/v1`) e Socket.IO (`<origem>`).
- **Resolução de mídia:** `server-url.ts` é consumido por `api-client.ts` (respostas REST) e `socket-client.ts` (payloads e acks do Socket.IO) para que URLs relativas de mídia (`/api/v1/media/`, `/api/v1/stickers/assets/`, `/api/v1/gifs/assets/`, `/api/v1/soundpad/`, `/api/v1/music/`) sejam resolvidas contra o servidor conectado. Sem isso, após trocar de servidor o app pediria imagens, avatares, figurinhas, GIFs ou áudios ao host errado.
- **CORS:** a API precisa aceitar as origens do cliente (`http://tauri.localhost` no app instalado e `http://localhost:1420` em desenvolvimento) em `CORS_ORIGIN`; as duas já fazem parte do padrão local e do `.env.example`.
- **Cross-Origin-Resource-Policy:** as respostas de arquivos (mídia, figurinhas, GIFs locais, Soundpad e Música) usam `Cross-Origin-Resource-Policy: cross-origin`, permitindo que o WebView carregue os recursos mesmo quando a API está em outra origem. A entrega protegida continua exigindo token assinado.
- **Voz e tela:** por usar a mesma interface React, o cliente Tauri executa voz e compartilhamento de tela por WebRTC em malha, com os mesmos eventos de sinalização e servidores ICE do navegador.

### 7.3 Checagem de versão independente

O cliente Tauri tem um aviso de atualização próprio, separado do aviso do cliente web:

- **Endpoint:** `GET /api/v1/client/version?client=tauri` (público).
- **Resposta:** `{ requiredVersion, downloadUrl, blocking }`.
- **Variáveis na API:** `VOXA_TAURI_REQUIRED_VERSION`, `VOXA_TAURI_DOWNLOAD_URL` e `VOXA_TAURI_UPDATE_BLOCKING` (apenas `true` ativa o bloqueio). Sem `client=tauri` ou com `client=web`, o endpoint continua lendo `VOXA_CLIENT_REQUIRED_VERSION`, `VOXA_CLIENT_DOWNLOAD_URL` e `VOXA_CLIENT_UPDATE_BLOCKING`.
- **No cliente:** o `ClientUpdateBanner` detecta o Tauri (`window.__TAURI_INTERNALS__`), consulta o endpoint com `client=tauri` e compara `requiredVersion` com a versão local obtida pelo comando `client_version` (0.9.5). Se houver versão nova com `downloadUrl` (validada como `http`/`https` e sem credenciais), exibe o aviso com o link; com `blocking: true`, o aviso destaca que a atualização é obrigatória.

### 7.4 Build, testes e CI

- **Build e testes Rust do Tauri:** em `apps/desktop/src-tauri`, `cargo fmt --all -- --check`, `cargo clippy --all-targets -- -D warnings` e `cargo test`.
- **Workflow:** `.github/workflows/desktop-tauri.yml` roda esses passos e `npm run desktop:bundle` em `windows-latest`, publicando o instalador como artefato `voxa-tauri-windows-x64-setup`. Dispara em mudanças de `apps/desktop/**`, `apps/web/**`, `packages/contracts/**` e do próprio workflow.
- **Relação com o Rust:** o cliente `apps/desktop-rust` (Beta) tem CI próprio em `.github/workflows/desktop-rust.yml`, com `cargo test --workspace` e `cargo build --release -p voxa-ui` em Windows e Ubuntu.

Detalhes de pré-requisitos, variáveis de build, estrutura e solução de problemas estão em [`apps/desktop/README.md`](../apps/desktop/README.md).

## 8. Regras de fronteira

Estas são as regras que mantêm o código fácil de mudar. Valem para pessoas e para agentes de IA.

1. **Domínio puro.** Em `apps/api/src/**/domain/` e em `voxa-domain`, nada de framework, banco, arquivo, rede, `process.env`, soquete ou interface gráfica.
2. **Aplicação independente de infraestrutura.** Casos de uso em `application/` e o controller em `voxa-application` só conhecem portas. Import de `infrastructure/` ou de driver é violação.
3. **Dependências apontam para dentro.** `presentation` conhece `application`; `application` conhece `domain`; `infrastructure` implementa portas de `domain` e é montada na borda (módulo NestJS, `main.rs` do desktop). No Rust, `voxa-ui` é a única raiz de composição.
4. **Contrato primeiro.** Mudou o formato de fio? Atualize `packages/contracts`, a API, a Web e o espelho em `voxa-domain`, com testes nos três consumidores.
5. **Uma porta por recurso externo.** Banco, arquivo, token, relógio, geração de IDs, tempo real e áudio passam por portas. Isso é o que permite trocar SQLite por PostgreSQL, disco por S3 ou o cliente web pelo desktop.
6. **Sem regra de negócio na borda.** Controllers, handlers de socket, componentes React e views `egui` validam formato, chamam casos de uso ou despacham comandos e exibem estado. Cálculo de limite, permissão ou transição de estado fica no domínio ou na aplicação.
7. **Configuração por ambiente.** Segredos e URLs vêm de variáveis de ambiente (ou de escolha salva localmente: "Servidor conectado" no cliente Tauri e `preferences.json` no desktop Rust, para as URLs do servidor). Nunca commite `.env`, tokens ou bancos locais.
8. **Migrações são históricas.** Não edite uma migração já aplicada; crie a próxima (`010_...`, `011_...`). O mesmo vale para o esquema SQLite em produção.
9. **Módulo novo entra pelas listas de extensão.** Crie a pasta com as camadas, o `<nome>.module.ts`, os contratos em `packages/contracts` e registre o módulo na lista de feature adequada ou em `core.feature.ts`. Não edite o gateway para adicionar eventos: registre um `WsFeatureHandler`.
10. **Testes acompanham a mudança.** Caso de uso novo merece teste; endpoint ou evento novo merece teste de integração; contrato novo merece teste de serialização no Rust quando o desktop também o consome.

## 9. Guia rápido para agentes de IA

Agentes de IA são bem-vindos como contribuidores. O `CONTRIBUTING.md` traz o processo completo; abaixo está o mínimo técnico para não quebrar o repositório.

### Antes de escrever código

1. Leia `README.md`, este documento, `CONTRIBUTING.md` e o `CHARTER.md`.
2. Localize o módulo certo (`apps/api/src/modules/<nome>`, `apps/web/src/modules/<nome>`, `apps/desktop-rust/crates/<crate>`; no Tauri, a maior parte da lógica fica em `apps/web` e o lado nativo em `apps/desktop/src-tauri`) e a camada onde a mudança pertence.
3. Para qualquer mudança de API, evento ou limite, comece por `packages/contracts`.
4. Prefira a menor mudança que resolve o problema. Não refatore arquivos fora do escopo.

### Receitas rápidas

| Objetivo | Ordem recomendada |
| --- | --- |
| Novo endpoint REST | Contrato em `packages/contracts` → caso de uso em `application` → controller em `presentation` com guard e `ZodValidationPipe` → teste do caso de uso e teste de integração se tocar banco ou permissão → consumo na Web (e, por herança, no Tauri) e no desktop Rust, se aplicável |
| Novo evento de socket | Constante e esquema em `packages/contracts` → handler em `WsFeatureHandler` registrado no `WsHandlerRegistry` → teste de integração com `socket.io-client` → tratamento na Web (e, por herança, no Tauri) e/ou no desktop Rust |
| Novo módulo de API | Pasta `modules/<nome>` com `domain`, `application`, `infrastructure`, `presentation` e `<nome>.module.ts` → contratos → lista de feature em `src/modules/*.feature.ts` → testes e respeitar o `clean-architecture.boundary.spec.ts` |
| Nova regra de negócio | Entidade ou caso de uso em `domain`/`application` → porta se houver I/O → adaptador em `infrastructure` → teste unitário. Nada de regra em controller, componente ou view |
| Novo recurso no desktop Tauri | Implementar na Web (`apps/web/src/modules/...`) quando for interface ou comportamento compartilhado → se houver chamada nativa nova, comando em `apps/desktop/src-tauri/src` registrado em `lib.rs` → testes na Web e `cargo test` no Tauri → validar com `npm run desktop:dev` e, quando aplicável, `npm run desktop:bundle` |
| Novo recurso no desktop Rust (Beta) | Modelo/evento em `voxa-domain` espelhando o contrato → comando em `AppCommand` + tratamento no `VoxaAppController` → se houver I/O, nova porta em `voxa-domain` e adaptador em `voxa-infra`/`voxa-audio` → tela em `voxa-ui/src/views` → testes |
| Novo módulo na Web | `src/modules/<nome>` com as camadas necessárias → registrar rota/plugin em `src/app` → consumir API só por `shared/infrastructure` ou cliente do próprio módulo |

### Checklist antes de abrir um PR

```powershell
# Na raiz do repositório (use npm.cmd no PowerShell do Windows)
npm ci
npm run typecheck
npm test
npm run build

# Desktop Tauri: lado Rust (e, se aplicável, npm run desktop:bundle)
cd apps/desktop/src-tauri
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test
cd ../../..

# Desktop Rust (Beta)
cd apps/desktop-rust
cargo test --workspace
cargo build --release -p voxa-ui
```

- [ ] O teste de fronteira arquitetural continua passando (`npm run test:api` inclui `clean-architecture.boundary.spec.ts`).
- [ ] Contratos, API, Web, Tauri e Rust continuam de acordo entre si.
- [ ] Mudou a interface compartilhada ou o cliente Tauri? O `desktop:dev`/`desktop:bundle` e os testes Rust em `apps/desktop/src-tauri` foram validados (quando aplicável).
- [ ] Nenhum segredo, `.env`, banco local, `dist/` ou `target/` entrou no diff.
- [ ] A descrição do PR explica o problema, a abordagem, os testes rodados e o que foi feito com apoio de IA.
- [ ] O código segue o `CODE_OF_CONDUCT.md` e o escopo foi combinado em uma issue quando o assunto é maior.

Se um teste falhar por causa de uma regra de fronteira, a correção é mover o código para a camada certa, não relaxar o teste.

## 10. Caminho de evolução

- **SQLite → PostgreSQL:** criar adaptadores PostgreSQL para os repositórios e `UnitOfWorkPort`, traduzir as migrações e selecionar o adaptador por `DB_DRIVER`.
- **Disco local → S3/MinIO:** criar um adaptador de `MediaStoragePort` (e, se necessário, estender o mesmo padrão para música e Soundpad), ajustar `MEDIA_PUBLIC_BASE_URL` e selecionar por `MEDIA_DRIVER`.
- **Escala horizontal:** o estado de voz, fila de música, cooldown do Soundpad e presença está em memória. Para várias instâncias, mover esse estado para um armazenamento compartilhado e usar um adaptador de pub/sub no Socket.IO, ou fixar cada sessão em uma instância (sticky sessions).
- **Produção segura:** `JWT_SECRET` forte, `CORS_ORIGIN` restrito, HTTPS em tudo (necessário para microfone e captura de tela fora de `localhost`), segredos de convite, mídia, música e Soundpad gerados aleatoriamente, e servidor TURN para redes restritivas.
