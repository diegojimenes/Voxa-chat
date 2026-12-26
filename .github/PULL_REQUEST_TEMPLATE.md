## Resumo

Descreva de forma objetiva o que este Pull Request faz e qual problema resolve.

- **Issue relacionada:** (ex.: `Closes #123` ou `N/A`)

## Tipo de mudança

Marque todas as opções aplicáveis:

- [ ] `feat`: nova funcionalidade
- [ ] `fix`: correção de bug
- [ ] `refactor`: refatoração sem mudança de comportamento
- [ ] `docs`: documentação
- [ ] `test`: adição ou ajuste de testes
- [ ] `perf`: melhoria de desempenho
- [ ] `security`: correção ou reforço de segurança
- [ ] `chore`: manutenção, build ou CI

## Áreas afetadas

- [ ] `packages/contracts` (contratos compartilhados)
- [ ] `apps/api` (backend NestJS / SQLite)
- [ ] `apps/web` (frontend React / Vite)
- [ ] `apps/desktop-rust` (cliente desktop oficial 100% Rust)
- [ ] Documentação / governança / CI

> **Lembrete:** `apps/desktop` (Tauri) está depreciado e não deve receber novas funcionalidades.

## Uso de Agentes de IA (obrigatório)

Contribuições assistidas por IA são bem-vindas no Voxa, desde que revisadas pelo autor e validadas pelos testes e CI.

- **Este PR utilizou agentes de IA?**
  - [ ] Não
  - [ ] Sim (informe qual ferramenta/agente, em qual parte foi usado e como você revisou e validou a saída)

**Detalhes da validação (preencha se marcou Sim):**
- Revisão manual do diff realizada: <!-- sim/observações -->
- Testes executados para validar o código gerado: <!-- comandos e resultado -->

## Como testar

Liste os passos ou comandos usados para testar esta mudança:

```bash
# Exemplo:
npm run typecheck
npm test
```

## Checklist pré-merge

- [ ] Segue **Clean Architecture** e arquitetura modular (sem violações de fronteira entre camadas).
- [ ] Contratos compartilhados em `packages/contracts` foram atualizados quando aplicável.
- [ ] Testes automatizados cobrem a mudança e passam localmente (`npm test` e/ou `cargo test --workspace`).
- [ ] Análise estática e verificação de tipos passam sem erros.
- [ ] Não há segredos, tokens, credenciais ou arquivos `.env` reais no diff.
- [ ] Nenhuma dependência desnecessária ou não verificada foi adicionada.
- [ ] A documentação foi atualizada (se houve mudança de uso, contrato ou comportamento).
