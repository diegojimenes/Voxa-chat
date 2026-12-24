# Voxa Desktop

## Versão publicada

A versão desktop acompanha a versão Voxa da tag `v0.9.0`. O instalador Windows x64 fica anexado à release do GitHub como `Voxa-Desktop-Windows-x64-setup.exe`; o botão na página de entrada sempre baixa a versão mais recente.

Cliente desktop Windows com Tauri 2 e a interface React já usada pelo Voxa. A aplicação reaproveita a tela web, o Socket.IO e o WebRTC; o lado Rust fica reservado às integrações nativas.

## Desenvolvimento

Pré-requisitos: Node.js, Rust com o alvo MSVC, Visual Studio Build Tools com **Desktop development with C++**, Windows SDK e WebView2.

```powershell
npm install
npm run desktop:dev
```

Em desenvolvimento, a API deve aceitar a origem `http://localhost:1420`; no cliente instalado para Windows, a origem é `http://tauri.localhost`. As duas já fazem parte do padrão local e do `.env.example`.

## Build

```powershell
npm run desktop:build
```

O build de distribuição gera um instalador NSIS por usuário. O WebView2 usa `downloadBootstrapper`: ele não é copiado para dentro do instalador, reduzindo o tamanho; em uma máquina sem WebView2, o instalador baixa o runtime durante a instalação.

Para apontar o cliente para um servidor publicado, defina `VITE_API_URL` (por exemplo, `https://host.example/api/v1`) e `VITE_WS_URL` (`https://host.example`) no ambiente usado para executar `npm run desktop:build`. A configuração `CORS_ORIGIN` desse servidor também deve incluir `http://tauri.localhost`. Sem as variáveis `VITE_*`, o cliente aponta para `localhost:3101`, adequado ao desenvolvimento local. O instalador `v0.9.0` está configurado para `https://diegovps.tech`.

## Estrutura

- `src-tauri/src/domain`: tipos e regras do cliente.
- `src-tauri/src/application`: casos de uso.
- `src-tauri/src/infrastructure`: adaptadores do sistema operacional.
- `src-tauri/src/presentation`: inicialização Tauri e comandos expostos ao React.
