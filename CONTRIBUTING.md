# Guia de Contribuição (CONTRIBUTING)

Obrigado pelo interesse em contribuir com o **Zunir**. Este guia vale tanto para **desenvolvedores humanos** quanto para **agentes de IA** atuando em nome de um contribuidor.

Antes de começar, leia o [Estatuto do Projeto (CHARTER.md)](CHARTER.md) e o [Código de Conduta (CODE_OF_CONDUCT.md)](CODE_OF_CONDUCT.md).

> **Clientes desktop:** o cliente desktop **alternativo oficial** é o `apps/desktop` (Tauri 2 + React, v0.9.5), com paridade completa com a web. O `apps/desktop-rust` é o cliente nativo em **Beta**, em evolução e otimização contínua. Veja na seção 3 quando testar cada um.

## 1. Fluxo de Trabalho (Fork e Branch)

O repositório mantém escrita restrita a colaboradores aceitos. Para enviar mudanças:

1. Faça um **fork** do repositório `diegojimenes/Zunir-Chat` no GitHub.
2. Clone o seu fork localmente e adicione o repositório oficial como `upstream`:
   ```bash
   git clone https://github.com/<seu-usuario>/Zunir.git
   cd Zunir-Chat
   git remote add upstream https://github.com/diegojimenes/Zunir-Chat.git
   ```
3. Crie uma branch descritiva a partir da `main`:
   ```bash
   git checkout -b feat/nome-curto-da-mudanca
   ```
   Prefixos recomendados: `feat/`, `fix/`, `docs/`, `refactor/`, `test/`, `chore/`.
4. Implemente a mudança seguindo Clean Architecture e os padrões do módulo alterado.
5. Rode as validações locais (seção 3) antes de abrir o Pull Request.
6. Envie a branch para o seu fork e abra um PR preenchendo todo o [template de Pull Request](.github/PULL_REQUEST_TEMPLATE.md).

## 2. Padrão de Commits Semânticos

Use mensagens curtas no formato **Conventional Commits**:

```text
<tipo>(<escopo>): <descrição objetiva>
```

Exemplos:
- `feat(contracts): adiciona esquema Zod para filtro de posts`
- `fix(api): corrige validação de limite de 10 usuários na sala de voz`
- `feat(desktop-rust): melhora estado de carregamento da lista de canais`
- `docs(oss): atualiza guia de contribuição`
- `test(web): cobre envio de mensagem vazia em DMs`

Tipos permitidos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `security`.

## 3. Como Rodar Testes e Validações Localmente

### Pré-requisitos
- **Node.js 22+** (o projeto usa `node:sqlite` nativo; não precisa de Docker nem PostgreSQL).
- **Rust stable** para os clientes desktop. No Windows, Visual Studio Build Tools com a carga de C++ e o Windows SDK; para o Tauri, WebView2 Runtime em desenvolvimento.
- No **Windows PowerShell**, se `npm.ps1` estiver bloqueado pela política de execução, substitua `npm` por `npm.cmd`.

### Stack TypeScript (`packages/contracts`, `apps/api`, `apps/web`)

Instale as dependências na raiz do repositório:

```bash
npm install
```

Verificação de tipos, build e testes completos:

```bash
npm run typecheck
npm run build
npm test
```

Ou por workspace específico:

```bash
npm run build:contracts
npm run test:contracts
npm run test:api
npm run test:web
```

> O comando `npm run test:api` executa inclusive o teste de fronteira arquitetural em `apps/api/src/test/clean-architecture.boundary.spec.ts`.

### Cliente Desktop Tauri (`apps/desktop`)

O `apps/desktop` (Tauri 2 + React, v0.9.5) é o cliente desktop **alternativo oficial** e tem paridade completa com a web. A interface React é compartilhada com `apps/web`, então mudanças na web também afetam este cliente. Na raiz do repositório, rode:

```bash
npm ci
npm run desktop:dev     # desenvolvimento: sobe a Web em 127.0.0.1:1420 e abre a janela
npm run desktop:bundle  # instalador NSIS em apps/desktop/src-tauri/target/release/bundle/nsis/
```

Valide também o lado Rust do Tauri:

```bash
cd apps/desktop/src-tauri
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test
```

O workflow `.github/workflows/desktop-tauri.yml` roda formatação, Clippy, testes Rust e o bundle NSIS em `windows-latest` quando o PR toca em `apps/desktop`, `apps/web`, `packages/contracts` ou no próprio workflow. Em `VITE_API_URL`/`VITE_WS_URL`, lembre que o padrão de build pode ser sobrescrito em runtime na tela de login em **"Servidor conectado"**; para o cliente carregar mídia de outro servidor, a API precisa responder `Cross-Origin-Resource-Policy: cross-origin` nas rotas de mídia e incluir `http://tauri.localhost` (e `http://localhost:1420` em desenvolvimento) em `CORS_ORIGIN`.

### Quando testar `apps/desktop` ou `apps/desktop-rust` (Beta)

- **Teste `apps/desktop` (Tauri) quando** a mudança tocar a interface compartilhada em `apps/web`, login, mensagens, feed, imagens e avatares, GIFs locais ou GIPHY, figurinhas, Soundpad, Música, voz WebRTC e tela, a troca de servidor em runtime, `server-url.ts`/`api-client.ts`/`socket-client.ts`, o aviso de versão (`GET /api/v1/client/version?client=tauri`) ou o instalador NSIS.
- **Teste `apps/desktop-rust` (Beta) quando** a mudança tocar `apps/desktop-rust/**`, os contratos espelhados em `voxa-domain`, o motor de áudio nativo, o cliente HTTP/Socket.IO em Rust ou a interface `egui`/`eframe`. Rode `cargo test --workspace` e `cargo build --release -p voxa-ui`.
- **Mudanças só no cliente Rust (Beta):** se o PR não tocar `apps/desktop`, `apps/web` nem `packages/contracts`, o CI do Tauri não é disparado; não é necessário gerar o instalador NSIS, mas o cliente Rust precisa continuar compilando e passando nos testes.
- **Paridade:** o `apps/desktop-rust` está em Beta e pode ficar atrás do Tauri em algum recurso; falta de paridade nele não bloqueia mudanças que são só da web/Tauri, mas regressões no que ele já suporta devem ser corrigidas ou registradas.

### Cliente Desktop Rust (Beta) (`apps/desktop-rust`)

O cliente Rust é uma alternativa nativa em **Beta**, em evolução e otimização contínua; a paridade completa com a web (inclusive voz e tela por WebRTC) está no cliente Tauri `apps/desktop`.

No Linux (Debian/Ubuntu), instale as dependências de sistema usadas pelo CI antes de compilar:

```bash
sudo apt-get update && sudo apt-get install -y --no-install-recommends \
  libasound2-dev libx11-dev libxcb-render0-dev libxcb-shape0-dev \
  libxcb-xfixes0-dev libxkbcommon-dev libgl1-mesa-dev libgtk-3-dev pkg-config
```

Dentro de `apps/desktop-rust`, execute os testes do workspace e o build de release:

```bash
cd apps/desktop-rust
cargo test --workspace
cargo build --release -p voxa-ui
```

## 4. Orientações Específicas para Agentes de IA

Se você estiver usando um agente de IA para preparar o PR:

- **Contexto primeiro:** peça ao agente para ler `CHARTER.md`, `packages/contracts` e o módulo alvo antes de editar qualquer arquivo.
- **Mudanças mínimas:** mantenha o diff focado apenas no problema resolvido; não altere arquivos não relacionados.
- **Revisão humana:** revise o código gerado, rode os testes localmente e confirme que nenhuma dependência desnecessária ou segredo foi incluído.
- **Transparência:** marque **Sim** na seção **Uso de Agentes de IA** do template de PR e explique resumidamente como validou a entrega.

## 5. Checklist Pré-PR

Antes de solicitar revisão, confirme:

- [ ] A branch está atualizada com `upstream/main` e contém apenas mudanças do escopo.
- [ ] Contratos compartilhados foram atualizados em `packages/contracts` (quando aplicável).
- [ ] Para mudanças em `apps/desktop`, `apps/web` compartilhada ou `packages/contracts`, o cliente Tauri foi validado (formatação, Clippy e testes em `apps/desktop/src-tauri`; `npm run desktop:bundle` quando aplicável).
- [ ] A separação de camadas da Clean Architecture foi preservada.
- [ ] `npm run typecheck`, `npm run build` e `npm test` passam (se tocou em TS/Web/API/Contracts).
- [ ] `cargo test --workspace` e `cargo build --release -p voxa-ui` passam (se tocou em `apps/desktop-rust`, cliente Rust em Beta).
- [ ] Não há segredos, tokens, credenciais ou arquivos `.env` reais no diff.
- [ ] A seção **Uso de Agentes de IA** foi preenchida no PR.

## 6. Critérios de Aceite para Merge

Um Pull Request só será mesclado quando atender a todos os critérios abaixo:

1. **Alinhamento ao escopo:** resolve uma issue aberta ou melhoria clara e alinhada ao [CHARTER.md](CHARTER.md).
2. **Qualidade e arquitetura:** código legível, modular e aderente à Clean Architecture.
3. **CI verde:** todos os checks automáticos (build, testes, análise estática, segurança e dependências) passam sem falhas.
4. **Revisão aprovada:** ao menos uma revisão aprovada por mantenedor ou colaborador com permissão de escrita.
5. **Documentação atualizada:** se o comportamento, contrato ou comando mudou, a documentação correspondente foi ajustada.
