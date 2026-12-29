# Estatuto do Projeto Zunir (CHARTER)

Este estatuto define a missão, os princípios técnicos, a governança e as regras de participação da comunidade no projeto **Zunir**.

## 1. Missão, Visão e Objetivos

O **Zunir** é uma plataforma social open source focada em comunicação direta, simples e sob controle dos seus usuários.

- **Missão:** oferecer uma alternativa leve e modular ao Discord para comunidades, grupos privados e amigos, reunindo chat de texto, mensagens diretas (DMs), voz P2P com transmissão de tela e um feed cronológico sem distrações.
- **Visão de Produto:** unir privacidade prática (grupos por convite, voz P2P via WebRTC e dados em armazenamento local simples) com uma experiência limpa e multiplataforma (Web e Desktop).
- **Objetivos principais:**
  1. Manter uma base de código legível, testável e fácil de evoluir tanto por pessoas quanto por agentes de IA.
  2. Garantir baixo custo de execução e autohospedagem simples (Node.js + SQLite nativo no servidor, cliente desktop alternativo oficial em Tauri 2 + React e cliente nativo em Rust em Beta).
  3. Preservar foco no essencial: grupos privados, canais de texto e voz (limite de até 10 participantes por sala P2P), transmissão de tela 1:1 por sala, DMs e feed simples com curtidas (sem comentários no MVP).

## 2. Padrões Técnicos Obrigatórios

Toda contribuição (humana ou assistida por IA) deve seguir estes padrões arquiteturais:

- **Clean Architecture:** separação clara entre `domain` (entidades, regras e portas), `application` (casos de uso), `infrastructure` (banco de dados, rede, armazenamento, criptografia) e `presentation` (controllers HTTP, gateways WebSocket e interface). Regras de negócio nunca dependem de frameworks ou detalhes externos. O teste de fronteira `apps/api/src/test/clean-architecture.boundary.spec.ts` valida essa separação.
- **Arquitetura Modular:** domínios isolados em módulos independentes que se comunicam por contratos e portas explícitas. No frontend web, os módulos seguem o sistema de plugins em `apps/web/src/app/plugins`. No desktop Rust, a separação segue os crates do workspace (`voxa-domain`, `voxa-application`, `voxa-infra`, `voxa-audio`, `voxa-ui`).
- **Contratos Tipados (`packages/contracts`):** todos os DTOs, esquemas de validação Zod, eventos WebSocket e códigos de erro compartilhados entre API e frontend web devem ser definidos em `@voxa/contracts` (`packages/contracts`). Alterações de API devem começar pelo contrato.
- **Cliente Desktop Alternativo Oficial (`apps/desktop`):** o cliente desktop **alternativo oficial** do Zunir é o app em Tauri 2 + React (`apps/desktop`, v0.9.5), com paridade completa com a web. Mudanças de interface e comportamento compartilhados devem ser implementadas em `apps/web` e validadas também no cliente Tauri, incluindo o lado Rust em `apps/desktop/src-tauri`.
- **Cliente Desktop Nativo em Beta (`apps/desktop-rust`):** o cliente desktop nativo em Rust (`egui`/`eframe`) está em **Beta**, em evolução e otimização contínua. Novas funcionalidades nativas devem ser implementadas nele até que atinja paridade completa com a web.

## 3. Governança e Acesso ao Repositório

O Zunir é desenvolvido de forma aberta e transparente, com proteção da qualidade da branch principal.

- **Repositório público:** o código-fonte, a documentação e as discussões de issues são públicos.
- **Escrita restrita:** o acesso direto de escrita (`push`, merge e gestão de releases) é restrito ao dono do projeto e aos mantenedores/colaboradores formalmente aceitos.
- **Fluxo de contribuição externa:** contribuições da comunidade chegam por meio de **fork + Pull Request**, sujeitas à revisão obrigatória e aprovação nos checks automáticos de CI.
- **Como se tornar colaborador:** o convite para colaborador com permissão de escrita é concedido pelo mantenedor principal a pessoas que demonstrem:
  1. Histórico consistente de PRs mesclados com alta qualidade técnica e aderência à arquitetura.
  2. Participação construtiva em revisões de código, triagem de issues ou documentação.
  3. Alinhamento com este Estatuto e com o [Código de Conduta](CODE_OF_CONDUCT.md).
  4. Capacidade de revisar criticamente contribuições (inclusive geradas com agentes de IA).
- **Decisões de produto e arquitetura:** mudanças estruturais, quebra de contratos ou novas dependências de alto impacto exigem discussão prévia em issue ou RFC antes da abertura do PR.

## 4. Política de Contribuições com Agentes de IA

Contribuições escritas com o auxílio de agentes de IA (LLMs, copilotos ou fluxos agênticos) são **explicitamente permitidas e bem-vindas** no Zunir, desde que sigam as mesmas exigências de qualidade aplicadas a qualquer código humano:

1. **Revisão humana obrigatória:** o autor do PR é integralmente responsável por cada linha enviada e deve revisar o diff antes de submeter.
2. **Declaração transparente:** todo PR deve preencher a seção obrigatória **Uso de Agentes de IA** no template de Pull Request, informando se IA foi utilizada e como o resultado foi validado.
3. **Aderência aos padrões:** o código precisa respeitar Clean Architecture, modularidade, contratos em `packages/contracts` e o escopo da tarefa (sem refatorações não solicitadas).
4. **Aprovação 100% no CI:** nenhum PR (humano ou gerado por IA) é mesclado sem passar integralmente pelo pipeline de CI, incluindo compilação, verificação de tipos, testes automatizados, análise estática, checagem de segurança e auditoria de dependências.
5. **Sem segredos nem alucinações:** é proibido enviar chaves, tokens, arquivos `.env` ou dependências inexistentes/não verificadas.

## 5. Licença e Política de Crédito/Referência

O Zunir é distribuído sob a **Licença MIT**, permitindo uso, estudo, modificação e distribuição livres, inclusive para fins comerciais e forks próprios, nos termos do texto da licença.

### Crédito e Referência em Forks

A Licença MIT garante total liberdade para criar forks e projetos derivados. Adicionalmente, o projeto faz um **pedido transparente de comunidade**: se você publicar um fork, versão modificada ou produto derivado do Zunir, por favor mantenha uma referência visível com link para o repositório original:

- **Projeto original:** `diegojimenes/Zunir-Chat`
- **Link sugerido:** `https://github.com/diegojimenes/Zunir-Chat`

Esse pedido é uma prática de reconhecimento e transparência da comunidade open source e não impõe restrições legais além da Licença MIT.

## 6. Revisão deste Estatuto

Este documento pode ser atualizado por Pull Request aprovado pelos mantenedores do projeto sempre que a arquitetura, o modelo de governança ou as políticas de comunidade evoluírem.
