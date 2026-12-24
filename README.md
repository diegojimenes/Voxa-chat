# Voxa

Rede social modular com autenticação, grupos privados por convite, canais de texto e voz, mensagens diretas (DMs), voz P2P via WebRTC e um feed cronológico da comunidade.

## Como iniciar com 1 clique

- **Windows:** dê duplo clique em `start-voxa.bat` na raiz do repositório (ou execute `.\start-voxa.bat` no terminal).
- **Linux / macOS:** execute `./start-voxa.sh` (ou `npm run start:all`).

O inicializador (`scripts/start-voxa.mjs`) verifica Node.js 22+, instala `node_modules` se faltar, cria `apps/api/.env` a partir de `.env.example` quando ausente, garante o `yt-dlp.exe` para o Voxa Música, compila `@voxa/contracts` e `@voxa/api` se necessário, sobe a API (`3101`) e o frontend (`5173`), aguarda os health checks e abre `http://localhost:5173` no navegador. Flags opcionais: `--build` (força recompilação), `--no-open` (não abre o navegador), `--tunnel` (sobe junto o `cloudflared`) e `--check` (apenas valida o ambiente).

Este documento descreve o que existe no repositório hoje. Tudo aqui foi conferido nos arquivos de configuração, nos contratos compartilhados, nos módulos da API e nas telas do front-end.

## Visão geral e funcionalidades do MVP

- **Conta e perfil** — cadastro com `@username`, nome de exibição, e-mail e senha (mínimo de 8 caracteres); login com e-mail ou `@username`; sessão em JWT; edição de nome de exibição e avatar; busca de usuários; presença online/offline em tempo real.
- **Grupos privados por convite** — qualquer pessoa autenticada cria um grupo e vira dono. O grupo nasce com um código de convite e dois canais padrão: `geral` (texto) e `Sala Geral` (voz). Só quem tem o código entra. O dono pode regenerar o código; o dono não pode sair do próprio grupo.
- **Canais de texto e voz** — o dono do grupo cria canais do tipo `TEXT` ou `VOICE` e conversam apenas dentro dos próprios grupos. Canais de texto aceitam mensagens de até 2.000 caracteres, com paginação por cursor.
- **DMs 1:1** — conversa privada entre dois usuários, aberta pela busca de pessoas. Não é possível abrir DM consigo mesmo; só os dois participantes leem e enviam mensagens. A lista de conversas é ordenada pela última mensagem.
- **Voz P2P com WebRTC** — cada canal de voz é uma sala com limite padrão de **10 participantes** (configurável até 10). O áudio vai direto entre os navegadores (malha P2P); o servidor só autentica, controla quem está na sala e repassa sinais de conexão. Entrar em outra sala encerra a sessão anterior. Heartbeat a cada 10 segundos remove sessões inativas.
- **Transmissão de tela** — no máximo **uma pessoa por sala** transmite por vez, em **720p** (resolução ideal e máxima de 1280×720, até 30 quadros por segundo, sem áudio capturado). A taxa de transmissão se adapta à quantidade de participantes. Quem iniciou ou desconectou encerra a transmissão; os outros participantes recebem o aviso e o palco de vídeo.
- **Feed cronológico** — qualquer usuário autenticado publica posts globais com texto (até 1.000 caracteres), imagem ou ambos. Curtidas são idempotentes (curtir duas vezes não duplica) e há paginação por cursor. **Não existem comentários** em posts. O autor pode excluir o próprio post, e a imagem associada é removida do armazenamento.

## Arquitetura

O projeto combina **Clean Architecture** com **arquitetura modular**.

- Cada módulo da API separa `domain` (entidades, erros e portas), `application` (casos de uso), `infrastructure` (adaptadores de banco, armazenamento, criptografia, estado de voz) e `presentation` (controllers HTTP e handlers de WebSocket).
- Os módulos conversam por **portas** (interfaces) e injeção de dependências. Regras de negócio ficam nos casos de uso e não importam detalhes de framework. Há inclusive um teste de fronteira (`apps/api/src/test/clean-architecture.boundary.spec.ts`) que impede violações entre camadas.
- Os **contratos** de entrada e saída (DTOs, esquemas Zod, nomes de eventos WebSocket, códigos de erro) ficam em um pacote compartilhado, `@voxa/contracts`, usado pela API e pelo front-end.
- O front-end é uma SPA modular com módulos por domínio (`auth`, `groups`, `channels`, `messaging`, `feed`, `voice`) montados por um sistema simples de plugins (`apps/web/src/app/plugins`).
- O banco é **SQLite nativo do Node** (`node:sqlite`, módulo `DatabaseSync`), sem driver externo nem binário nativo compilado. A senha é protegida com `scrypt` da biblioteca `crypto` do Node. Não há Docker nem PostgreSQL no ambiente local.

### Fluxo P2P, NestJS e SQLite

```mermaid
flowchart LR
    subgraph NavegadorA["Navegador A"]
        WA["Front-end React/Vite<br/>voz + tela + chat"]
    end
    subgraph NavegadorB["Navegador B"]
        WB["Front-end React/Vite<br/>voz + tela + chat"]
    end

    subgraph API["VPS / localhost:3101 — NestJS"]
        HTTP["Controllers REST<br/>/api/v1"]
        GW["Socket.IO Gateway<br/>(JWT no handshake)"]
        APP["Casos de uso<br/>Auth, Groups, Channels,<br/>Messaging, Media, Feed, Voice"]
        VOICE["Estado em memória<br/>salas de voz, sinais, limite 10"]
        HTTP --> APP
        GW --> APP
        APP --> VOICE
    end

    DB[("SQLite<br/>node:sqlite<br/>storage/voxa.db")]
    DISK[("Disco local<br/>storage/uploads<br/>imagens até 5 MB")]

    APP --> DB
    APP --> DISK

    WA <-->|"HTTP + Socket.IO"| API
    WB <-->|"HTTP + Socket.IO"| API
    WA <==>|"WebRTC P2P: áudio e tela<br/>sinalização via Socket.IO"| WB
```

- **HTTP** atende autenticação, grupos, canais, upload de imagens, feed e consulta de estado/ICE da voz.
- **WebSocket** (Socket.IO) transporta presença, mensagens de canal e DM, e todos os eventos de voz (entrar, sair, heartbeat, estado, oferta/resposta/ICE e iniciar/parar tela).
- **SQLite** guarda usuários, grupos, membros, canais, mensagens de canal, conversas e DMs, metadados de mídia, posts e curtidas. O estado das salas de voz é só em memória e some quando a API reinicia.
- **Armazenamento local** recebe as imagens enviadas e as serve em `/api/v1/media/<chave>`.
- **WebRTC** conecta os participantes diretamente; os STUN/TURN usados vêm das variáveis de ambiente.

### Mapa real dos módulos

| Camada | Caminho | Responsabilidade |
| --- | --- | --- |
| Contratos | `packages/contracts/src` | Esquemas Zod e DTOs de `auth`, `channels`, `groups`, `feed`, `media`, `messaging`, `voice`, erros e paginação |
| API | `apps/api/src` | Aplicação NestJS (porta padrão 3101) |
| API: auth | `apps/api/src/modules/auth` | Cadastro, login, logout, perfil, busca de usuários, JWT |
| API: groups | `apps/api/src/modules/groups` | Grupos, convites, papéis `OWNER`/`MEMBER`, entrada e saída |
| API: channels | `apps/api/src/modules/channels` | Canais `TEXT` e `VOICE` por grupo e verificação de acesso |
| API: messaging | `apps/api/src/modules/messaging` | Mensagens de canal, DMs 1:1, listagem paginada e eventos em tempo real |
| API: media | `apps/api/src/modules/media` | Upload e entrega de imagens, validação por bytes mágicos e tamanho |
| API: feed | `apps/api/src/modules/feed` | Posts cronológicos, curtidas e exclusão pelo autor |
| API: voice | `apps/api/src/modules/voice` | Salas de voz, limite de participantes, heartbeat, sinalização WebRTC e trava de transmissão de tela |
| API: compartilhado | `apps/api/src/shared` | Configuração de ambiente, SQLite/migrações, JWT, gateway Socket.IO, presença e filtros |
| Web | `apps/web/src` | Front-end React 19 + Vite (porta padrão 5173) |
| Web: módulos | `apps/web/src/modules/*` | `auth`, `groups`, `channels`, `messaging`, `feed` e `voice` |
| Web: base | `apps/web/src/shared` e `apps/web/src/app` | Cliente HTTP, cliente Socket.IO, tema, componentes de UI, rotas e shell |

Principais portas de extensão já presentes no código: `UserRepository`, `GroupRepository`, `ChannelRepository`, `PostRepository`, `ChannelMessageRepository`, `DirectMessageRepository`, `MediaAssetRepository`, `MediaStoragePort`, `PasswordHasherPort`, `TokenServicePort`, além de `ClockPort`, `IdGeneratorPort`, `UnitOfWorkPort` e `RealtimeEmitterPort`.

## Como rodar localmente no Windows

### Pré-requisitos

- **Node.js v26 ou superior** (o projeto foi verificado com v26.13.1). O banco usa `node:sqlite`, disponível nativamente no Node moderno.
- **npm** (acompanha o Node).
- Nenhum Docker, PostgreSQL ou servidor de banco é necessário: o SQLite é criado sozinho em `apps/api/storage/voxa.db`, e os uploads vão para `apps/api/storage/uploads`.

### Passo a passo no PowerShell

```powershell
cd "C:\Users\diego jimenes\Documents\dev\voxa"
npm.cmd install
npm.cmd run dev
```

> **Use sempre `npm.cmd` no PowerShell.** O atalho `npm` costuma chamar `npm.ps1`, que o PowerShell bloqueia por política de execução de scripts. Com `npm.cmd` o comando vai direto para o executável e funciona sem alterar a política do sistema.

Ao subir com `npm.cmd run dev`, dois processos sobem juntos (via `concurrently`):

- **API NestJS:** http://localhost:3101 (prefixo global `/api/v1`; saúde em http://localhost:3101/api/v1/health)
- **Web (Vite):** http://localhost:5173

Abra http://localhost:5173 no navegador para usar a aplicação.

Na primeira execução, a API roda a migração `001_initial_schema.sql` automaticamente e cria a pasta de banco e de uploads, se não existirem. As variáveis de ambiente da API são lidas de `apps/api/.env` (o processo da API roda com `apps/api` como diretório de trabalho). O front-end lê `apps/web/.env`.

### Scripts disponíveis

Todos estão definidos no `package.json` da raiz e foram conferidos no repositório:

| Comando | O que faz |
| --- | --- |
| `npm.cmd install` | Instala as dependências dos workspaces (`packages/*` e `apps/*`) |
| `npm.cmd run dev` | Sobe API e Web juntos em modo de desenvolvimento |
| `npm.cmd run dev:api` | Sobe apenas a API (`tsx watch src/main.ts`) |
| `npm.cmd run dev:web` | Sobe apenas o front-end (`vite`) |
| `npm.cmd run build` | Compila contratos, API e Web em sequência |
| `npm.cmd run typecheck` | Checagem de tipos dos três workspaces, sem gerar arquivos |
| `npm.cmd test` | Compila os contratos e roda os testes dos contratos, da API e do front-end |

Os testes usam Vitest e cobrem, entre outras coisas, casos de uso de autenticação e grupos, validação de imagens por bytes mágicos, integração de grupos/canais/mensagens/mídia/feed, integração de voz (limite de 10, trava de tela, heartbeat e desconexão), gateway e presença, além de um teste de fronteira arquitetural.

## Configuração de variáveis de ambiente

O arquivo `.env.example` na raiz documenta os dois blocos. As chaves são validadas por Zod em `apps/api/src/shared/infrastructure/config/env.config.ts`.

### API (`apps/api/.env`)

| Variável | Valor de exemplo | Comportamento no código |
| --- | --- | --- |
| `PORT` | `3101` | Porta HTTP e WebSocket da API |
| `CORS_ORIGIN` | `http://localhost:5173` | Origens permitidas, separadas por vírgula |
| `JWT_SECRET` | `trocar-por-segredo-forte-em-producao` | Segredo de assinatura do JWT; o esquema exige pelo menos 16 caracteres e, sem valor, usa um padrão apenas de desenvolvimento |
| `JWT_EXPIRES_IN` | `24h` | Validade do token |
| `INVITE_ADMIN_SECRET` | gerado localmente pelo inicializador | Segredo administrativo só do servidor para criar convites. Cada código retornado pela API é de uso único. |
| `DB_DRIVER` | `sqlite` | O esquema aceita `sqlite` ou `postgres`, mas o adaptador implementado hoje é o SQLite |
| `SQLITE_PATH` | `./storage/voxa.db` | Caminho do arquivo SQLite (relativo ao diretório de execução da API); `:memory:` também é aceito pelo cliente |
| `MEDIA_DRIVER` | `local` | O esquema aceita `local` ou `s3`, mas o adaptador implementado hoje é o disco local |
| `MEDIA_LOCAL_DIR` | `./storage/uploads` | Pasta onde as imagens enviadas são gravadas |
| `MEDIA_PUBLIC_BASE_URL` | `http://localhost:3101/api/v1/media` | Base das URLs públicas das imagens retornadas pela API |
| `VOICE_MAX_PARTICIPANTS` | `10` | Limite padrão de participantes por sala de voz; aceita de 1 a 10 |
| `VOICE_HEARTBEAT_TTL_MS` | `30000` | Tempo sem heartbeat após o qual o participante é removido da sala; aceita de 5 a 120 segundos |
| `WEBRTC_STUN_URLS` | `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302` | Servidores STUN, separados por vírgula; por padrão já vêm dois STUN públicos do Google |
| `WEBRTC_TURN_URLS` | vazio | Servidores TURN, separados por vírgula; opcional, normalmente vazio no uso local |
| `WEBRTC_TURN_USERNAME` | vazio | Usuário do TURN, se houver |
| `WEBRTC_TURN_CREDENTIAL` | vazio | Credencial do TURN, se houver |

**Sobre STUN e TURN:** o STUN padrão permite que os navegadores descubram os endereços públicos e conectem o áudio P2P na maioria das redes domésticas, inclusive com dois navegadores na mesma máquina. O TURN só é necessário em **redes restritivas** (corporativas, móveis ou NAT simétrico) que bloqueiam a conexão direta; nesse caso, aponte `WEBRTC_TURN_URLS`, `WEBRTC_TURN_USERNAME` e `WEBRTC_TURN_CREDENTIAL` para um servidor TURN. A API entrega essa lista aos clientes em `GET /api/v1/voice/ice-servers` e no evento de entrada na sala. Sem TURN, chamadas nessas redes podem falhar com o aviso de falha de conexão de áudio na sala.

**Cadastro por convite:** o formulário exige um código. A API gera códigos aleatórios de uso único e guarda apenas o hash no SQLite. Para criar até 20 códigos, envie `POST /api/v1/auth/invitations` com o cabeçalho `x-invite-admin-secret` igual a `INVITE_ADMIN_SECRET` e JSON `{"count":1}`. A resposta contém os códigos uma única vez; entregue cada um diretamente à pessoa convidada. O inicializador gera o segredo administrativo no `.env` se estiver ausente ou ainda for o placeholder do exemplo.

### Web (`apps/web/.env`)

| Variável | Valor de exemplo | Uso |
| --- | --- | --- |
| `VITE_API_URL` | `http://localhost:3101/api/v1` | Base das requisições HTTP |
| `VITE_WS_URL` | `http://localhost:3101` | Endereço do Socket.IO |

As duas também têm fallback no código do front-end para esses mesmos valores de desenvolvimento. Os arquivos `.env` e `apps/api/storage/` estão no `.gitignore`; para recriar um ambiente, copie `.env.example` para `apps/api/.env` e `apps/web/.env` usando os blocos correspondentes.

## Roteiro rápido para testar o MVP localmente

Com `npm.cmd run dev` rodando, abra **duas janelas ou perfis de navegador diferentes** (por exemplo, uma janela normal e uma anônima, ou dois navegadores). Use uma conta em cada janela, pois a sessão fica guardada no armazenamento do navegador. Microfone e compartilhamento de tela exigem permissão do navegador e, de preferência, acesso por `localhost` ou HTTPS.

1. **Criar as duas contas** em http://localhost:5173. Cadastre dois usuários (por exemplo, `ana_dev` e `bruno_dev`). Em telas diferentes, os dois deverão aparecer como online na busca de usuários.
2. **Criar um grupo** com a primeira conta: na tela de Grupos e Canais, clique em criar grupo, informe nome e descrição opcional. Confira os canais padrão `geral` (texto) e `Sala Geral` (voz).
3. **Convidar pelo código**: copie o código de convite do grupo (`Copiar`) e, na segunda janela, use `Entrar por Código` com esse código. Confirme que o segundo usuário aparece na lista de membros e que um usuário de um terceiro grupo não consegue acessar esses canais.
4. **Criar e testar canais**: crie um canal de texto e um de voz em `Criar Canal`. Abra o canal de texto nas duas janelas e envie mensagens: elas devem aparecer em tempo real para o outro membro.
5. **Testar DM em tempo real** com as duas contas: na tela de Mensagens Diretas, busque por `@username` ou nome, abra a conversa e troque mensagens. Ambas as janelas devem receber na hora; a lista lateral mostra a prévia e a ordem da última mensagem.
6. **Entrar na sala de voz**: clique no canal de voz (por exemplo, `Sala Geral`) nas duas janelas e permita o microfone. Confira o contador de participantes, os tijolos de cada pessoa e os controles na barra inferior: `Mutar`, `Ensurdecer`, `Transmitir Tela` e `Desconectar`. O áudio deve ser ouvido nos dois lados.
7. **Compartilhar tela**: em uma das janelas, clique em `Transmitir Tela` e escolha a tela ou janela. A imagem aparece no palco para todos (720p, sem áudio). A outra pessoa deve ver o botão desabilitado enquanto houver transmissão ativa. Clique em `Parar Tela` ou em `Desconectar` para encerrar; a transmissão também cai se o transmissor fechar a aba.
8. **Testar o Feed**: na tela Feed, publique um texto, uma imagem JPG/PNG/WebP de até 5 MB e um post só com imagem. Os posts aparecem em ordem do mais recente para o mais antigo, com paginação por `Carregar mais`. Teste `Curtir`/`Curtido` e a contagem, e confira que não há campo nem ação de comentários. Exclua um post próprio e verifique que só o autor consegue fazer isso. Posts publicados por outra janela aparecem ao atualizar ou recarregar o feed, pois o feed não recebe eventos em tempo real.
9. **Testar limites rapidamente**: tente enviar imagem acima de 5 MB ou de formato não suportado (deve ser recusada), tente abrir DM consigo mesmo (deve ser bloqueada) e tente iniciar uma segunda transmissão de tela na mesma sala (o servidor recusa e a captura local é liberada). O limite de 10 participantes por sala de voz é imposto pelo servidor.

## Caminho de evolução para produção

O código já foi organizado para trocar as peças de infraestrutura sem reescrever as regras de negócio:

1. **SQLite para PostgreSQL** — os casos de uso dependem de repositórios (portas de domínio) e da porta de transação `UnitOfWorkPort`, não do driver. Hoje existem adaptadores `Sqlite*Repository` em `infrastructure/persistence/sqlite`. Para produção, crie adaptadores PostgreSQL para as mesmas portas, troque o cliente `node:sqlite` por um cliente PostgreSQL no `DatabaseModule` e selecione o adaptador adequado (o esquema de ambiente já prevê `DB_DRIVER=postgres`, mas ainda não há implementação). As migrações SQL atuais usam sintaxe SQLite e precisarão de versões equivalentes para PostgreSQL.
2. **Disco local para S3/MinIO** — o upload e a entrega de imagens passam pela porta `MediaStoragePort`, implementada por `LocalDiskMediaStorage`. Basta criar um adaptador para S3 ou MinIO (compatível com S3) e ligá-lo no lugar quando `MEDIA_DRIVER=s3`, mantendo a validação de tipo e tamanho e o registro de metadados inalterados. Ajuste também `MEDIA_PUBLIC_BASE_URL` para o endereço público da mídia (ou use URLs assinadas, se adotar).
3. **Segurança e operação** — defina um `JWT_SECRET` forte fora do repositório, restrinja `CORS_ORIGIN` ao domínio real da web, sirva tudo atrás de HTTPS (obrigatório para câmera, microfone e captura de tela fora de `localhost`) e configure um servidor TURN próprio ou contratado para usuários em redes restritivas.
4. **Escala da voz e do tempo real** — o estado das salas de voz fica na memória de uma única instância da API. Ao rodar várias instâncias atrás de um balanceador, será necessário compartilhar esse estado e usar um adaptador de pub/sub no Socket.IO, ou manter sessões fixas por instância (sticky sessions). Nada disso é exigido para o MVP local.

## Estrutura resumida do repositório

```text
voxa/
├─ package.json                 # scripts raiz (dev, build, typecheck, test)
├─ .env.example                 # modelo das variáveis da API e da Web
├─ packages/
│  └─ contracts/                # DTOs, esquemas Zod e eventos compartilhados
└─ apps/
   ├─ api/                      # NestJS + SQLite nativo + Socket.IO
   │  ├─ src/modules/           # auth, groups, channels, messaging, media, feed, voice
   │  ├─ src/shared/            # config, banco, realtime, filtros e portas comuns
   │  └─ storage/               # gerado em tempo de execução (banco e uploads)
   └─ web/                      # React 19 + Vite + React Router
      └─ src/
         ├─ app/                # rotas, shell e plugins de módulo
         ├─ modules/            # auth, groups, channels, messaging, feed, voice
         └─ shared/             # cliente HTTP, socket, UI e tema
```

## Referência rápida da API

Todas as rotas abaixo usam o prefixo `/api/v1` e foram extraídas dos controllers. Rotas marcadas com autenticação exigem o cabeçalho `Authorization: Bearer <token>`; a exceção é o health check e a entrega pública de mídia por chave.

| Área | Rotas principais |
| --- | --- |
| Saúde | `GET /health` |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`*, `GET /auth/me`*, `PATCH /auth/me`* |
| Usuários | `GET /users/search?q=...`* |
| Grupos | `POST /groups`*, `GET /groups`*, `POST /groups/join`*, `GET /groups/:groupId`*, `GET /groups/:groupId/members`*, `DELETE /groups/:groupId/leave`*, `POST /groups/:groupId/invite/regenerate`* |
| Canais | `POST /groups/:groupId/channels`*, `GET /groups/:groupId/channels`* |
| Mensagens de canal | `GET /channels/:channelId/messages`*, `POST /channels/:channelId/messages`* |
| DMs | `POST /dms`*, `GET /dms`*, `GET /dms/:conversationId/messages`*, `POST /dms/:conversationId/messages`* |
| Mídia | `POST /media/upload`* (campo `file`), `GET /media/*` (imagem) |
| Feed | `GET /feed/posts`*, `POST /feed/posts`*, `DELETE /feed/posts/:postId`*, `POST /feed/posts/:postId/like`*, `DELETE /feed/posts/:postId/like`* |
| Voz | `GET /voice/ice-servers`*, `GET /channels/:channelId/voice-state`* |

O tempo real acontece pelo Socket.IO em `http://localhost:3101`, autenticado com `auth: { token }` no handshake. Os eventos e seus formatos estão em `packages/contracts/src` (por exemplo, `MESSAGING_WS_EVENTS`, `VOICE_WS_EVENTS` e `PRESENCE_WS_EVENTS`).
