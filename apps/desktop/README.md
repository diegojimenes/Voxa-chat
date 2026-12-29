# Zunir Desktop (Tauri)

O **Zunir Desktop (Tauri)** é o cliente desktop **alternativo oficial** do Zunir, na versão **0.9.5**. Ele usa **Tauri 2 + React** e reaproveita a mesma interface da Web (`apps/web`) dentro do WebView2, com **paridade completa com a web**:

- contas, login, cadastro por convite, sessão e perfil;
- espaços, canais de texto e voz, mensagens, reações, edição, exclusão e DMs;
- feed, curtidas, comentários, seguidores e perfis públicos;
- imagens, avatares, GIFs locais e GIPHY, figurinhas;
- Soundpad e Zunir Música (busca, fila e reprodução sincronizada);
- voz WebRTC e compartilhamento de tela.

> **Relação com o cliente Rust:** [`apps/desktop-rust`](../desktop-rust/) é um cliente nativo em **Beta**, em evolução e otimização contínua. Ele é a alternativa sem WebView, mas ainda não cobre toda a paridade da web. Para o desktop com paridade completa, use este cliente Tauri.

## Como funciona

- **Interface:** a mesma SPA React de `apps/web` (React 19 + Vite 7), compartilhada com o navegador. Tudo que entra na web entra aqui.
- **Casca nativa:** `src-tauri/` é um projeto Tauri 2 enxuto, com janela sem decoração (`decorations: false`), barra de título própria desenhada pelo React e comandos Rust mínimos (versão do cliente e controles da janela).
- **Empacotamento:** o pacote `@voxa/desktop` gera um instalador NSIS para Windows. A versão 0.9.5 fica sincronizada em `apps/desktop/package.json`, `apps/desktop/src-tauri/Cargo.toml` e `apps/desktop/src-tauri/tauri.conf.json`.
- **Rede:** API REST em `/api/v1` e Socket.IO no mesmo servidor, com a mesma conta e os mesmos dados do Zunir Web.

## Pré-requisitos

- **Windows 10/11** com o **WebView2 Runtime** em desenvolvimento (o instalador NSIS baixa o bootstrapper do WebView2 quando necessário).
- **Node.js 22 ou superior** com npm.
- **Rust stable** instalado pelo `rustup`, com o alvo `x86_64-pc-windows-msvc` (o `rust-version` mínimo do projeto é 1.90).
- **Visual Studio Build Tools 2019 ou 2022** com a carga **Desenvolvimento para desktop com C++** e o **Windows SDK**.

No PowerShell do Windows, use `npm.cmd` (`npm.cmd ci`, `npm.cmd run desktop:bundle`): o atalho `npm` costuma cair no `npm.ps1`, que a política de execução bloqueia.

## Comandos

Todos rodam na **raiz do repositório**:

```powershell
npm.cmd ci

# Abre a API e a Web em modo de desenvolvimento (API em :3101, Web em :5173)
npm.cmd run dev

# Desenvolvimento do desktop Tauri: sobe a Web em 127.0.0.1:1420 e abre a janela
npm.cmd run desktop:dev

# Build de produção do cliente
npm.cmd run desktop:build

# Build de produção com o instalador NSIS explícito
npm.cmd run desktop:bundle
```

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Sobe a API e a Web em paralelo. Use em outro terminal para ter um servidor local durante o desenvolvimento do desktop. |
| `npm run desktop:dev` | Executa `tauri dev`: inicia a Web em `http://127.0.0.1:1420` e abre a janela do Zunir. Precisa da API local rodando (por exemplo, `npm --workspace=@voxa/api run dev`). |
| `npm run desktop:build` | Executa `tauri build` e gera o binário de produção em `apps/desktop/src-tauri/target/release/`. |
| `npm run desktop:bundle` | Executa `tauri build --bundles nsis` e gera o instalador NSIS em `apps/desktop/src-tauri/target/release/bundle/nsis/`. |

## Variáveis de build

O padrão de conexão do cliente vem das variáveis lidas na hora do build:

| Variável | Para que serve | Exemplo local | Exemplo de servidor publicado |
| --- | --- | --- | --- |
| `VITE_API_URL` | URL base da API REST | `http://localhost:3101/api/v1` | `https://diegovps.tech/api/v1` |
| `VITE_WS_URL` | URL base do Socket.IO (tempo real) | `http://localhost:3101` | `https://diegovps.tech` |

```powershell
$env:VITE_API_URL = "https://diegovps.tech/api/v1"
$env:VITE_WS_URL = "https://diegovps.tech"
npm.cmd run desktop:bundle
```

- Sem `VITE_API_URL` e `VITE_WS_URL`, o cliente usa `http://localhost:3101/api/v1` e `http://localhost:3101`, adequado ao desenvolvimento local.
- O servidor escolhido precisa aceitar a origem do cliente no `CORS_ORIGIN`: `http://tauri.localhost` para o app instalado e `http://localhost:1420` em desenvolvimento. Essas duas origens já vêm no padrão local e no `.env.example`.
- As variáveis `VITE_*` definem o **padrão de build**. O usuário pode apontar o app para outro servidor em runtime, sem recompilar, como descrito a seguir.

## Troca de servidor em runtime

Na **tela de login do Tauri**, o controle **"Servidor conectado"** mostra o servidor ativo e permite informar o endereço de outro servidor Zunir (por exemplo, `https://meu-servidor.exemplo`). Os botões **Salvar e recarregar** e **Restaurar padrão** aplicam a troca ou voltam ao padrão de build. O endereço escolhido:

- é salvo localmente no app (chave `voxa.desktop.serverUrl` no armazenamento da janela) e tem prioridade sobre o padrão de build (`VITE_API_URL` / `VITE_WS_URL`);
- vale para a API REST e para o Socket.IO, que passam a falar com o mesmo servidor (`<origem>/api/v1` e `<origem>`);
- é resolvido pelo módulo `apps/web/src/shared/infrastructure/http/server-url.ts`, usado pelo `api-client.ts` (HTTP) e pelo `socket-client.ts` (tempo real) para também converter caminhos de mídia devolvidos pelo servidor (imagens, avatares, figurinhas, GIFs locais, Soundpad e Música) para o servidor conectado.

O servidor de destino precisa permitir a origem `http://tauri.localhost` no `CORS_ORIGIN` e entregar os arquivos de mídia com `Cross-Origin-Resource-Policy: cross-origin`, para que imagens, avatares, GIFs e áudios carreguem mesmo quando a API está em outra origem. O `.env.example` e a API já trazem esse padrão.

## Checagem de versão independente

O cliente Tauri consulta um aviso de versão próprio, separado do aviso do cliente web:

```http
GET /api/v1/client/version?client=tauri
```

Resposta:

```json
{
  "requiredVersion": "0.9.6",
  "downloadUrl": "https://exemplo/zunir-setup.exe",
  "blocking": false
}
```

O endpoint é público e lê as variáveis de ambiente da API:

| Variável | Efeito |
| --- | --- |
| `VOXA_TAURI_REQUIRED_VERSION` | Versão mínima exigida do cliente Tauri. Sem valor, não há aviso. |
| `VOXA_TAURI_DOWNLOAD_URL` | Link para baixar a versão nova. |
| `VOXA_TAURI_UPDATE_BLOCKING` | Com `true`, o aviso é marcado como obrigatório (`blocking: true`) e destaca que é preciso atualizar para continuar usando o app. |

- Essas variáveis são independentes de `VOXA_CLIENT_REQUIRED_VERSION`, `VOXA_CLIENT_DOWNLOAD_URL` e `VOXA_CLIENT_UPDATE_BLOCKING`, usadas pelo cliente web em `GET /api/v1/client/version`.
- No Tauri, o cliente compara `requiredVersion` com a própria versão (0.9.5), exibida pelo comando Rust `client_version`. Se estiver atrás e houver `downloadUrl`, mostra o aviso com o link de download; com `blocking: true`, o aviso informa que a atualização é obrigatória para continuar usando o app.
- Sem as variáveis `VOXA_TAURI_*`, o endpoint responde com campos nulos e o app não mostra aviso.

## Integração contínua

O workflow [`.github/workflows/desktop-tauri.yml`](../../.github/workflows/desktop-tauri.yml) valida o cliente em `windows-latest` a cada push na `main` ou pull request que toque em `apps/desktop/**`, `apps/web/**`, `packages/contracts/**` ou no próprio workflow:

1. instala Node.js 22 e Rust stable;
2. roda `npm ci` e `npm run build:contracts`;
3. roda `cargo fmt --all -- --check`, `cargo clippy --all-targets -- -D warnings` e `cargo test` em `apps/desktop/src-tauri`;
4. gera o instalador com `npm run desktop:bundle` (com `VITE_API_URL` e `VITE_WS_URL` locais);
5. publica o artefato `voxa-tauri-windows-x64-setup` com o `.exe` do NSIS.

O cliente Rust tem CI próprio em [`.github/workflows/desktop-rust.yml`](../../.github/workflows/desktop-rust.yml).

## Estrutura da pasta

```text
apps/desktop/
├── package.json            # @voxa/desktop v0.9.5 (scripts dev, build e bundle)
└── src-tauri/
    ├── Cargo.toml          # casca Rust do Tauri 2 (voxa-desktop)
    ├── tauri.conf.json     # janela, CSP, bundle NSIS e versão
    ├── capabilities/       # permissões mínimas da janela principal
    ├── icons/              # ícones do app (também usados pelo cliente Rust)
    └── src/                # comandos nativos e ponto de entrada
```

A interface React não é duplicada aqui: ela vive em [`apps/web`](../web) e é compartilhada com o navegador.

## Problemas comuns

- **A janela abre, mas não conecta:** confirme se a API está rodando e se `VITE_API_URL`/`VITE_WS_URL` (ou o servidor escolhido em "Servidor conectado") apontam para o endereço certo.
- **Erro de CORS:** inclua `http://tauri.localhost` (e `http://localhost:1420` em desenvolvimento) em `CORS_ORIGIN` no servidor.
- **Imagens, avatares, GIFs ou áudios não carregam:** verifique se a API responde com `Cross-Origin-Resource-Policy: cross-origin` nas rotas de mídia, figurinhas, GIFs, Soundpad e Música.
- **Porta 1420 em uso:** encerre o processo que estiver ocupando a porta; o Tauri sobe a Web nessa porta com `--strictPort`.
- **Falha no build ou no NSIS:** confira WebView2, Visual Studio Build Tools com C++ e o alvo MSVC do Rust.
- **Aviso de atualização apareceu:** a API está com `VOXA_TAURI_REQUIRED_VERSION` maior que 0.9.5; baixe a versão indicada em `VOXA_TAURI_DOWNLOAD_URL`.

Veja também o [`README.md`](../../README.md), o [`CONTRIBUTING.md`](../../CONTRIBUTING.md), a [`docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) e o [`apps/desktop-rust/README.md`](../desktop-rust/README.md).
