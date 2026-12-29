import { useEffect, useRef, useState } from 'react';
import {
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconSpaces,
  IconTerminal,
  IconUsers,
  IconSparkles,
} from '../../../../shared/ui';

export const QUICKSTART_COMMANDS = [
  'git clone https://github.com/diegojimenes/Zunir-Chat.git',
  'npm install',
  'npm start',
].join('\n');

const DOC_LINKS = [
  {
    label: 'Repositório no GitHub',
    href: 'https://github.com/diegojimenes/Zunir-Chat',
  },
  {
    label: 'Estatuto & Colaboração com IA (CHARTER.md)',
    href: 'https://github.com/diegojimenes/Zunir-Chat/blob/main/CHARTER.md',
  },
  {
    label: 'Guia de Contribuição (CONTRIBUTING.md)',
    href: 'https://github.com/diegojimenes/Zunir-Chat/blob/main/CONTRIBUTING.md',
  },
  {
    label: 'Arquitetura do Monorepo (ARCHITECTURE.md)',
    href: 'https://github.com/diegojimenes/Zunir-Chat/blob/main/docs/ARCHITECTURE.md',
  },
] as const;

export function LandingOpenSource() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopyQuickstart = async () => {
    try {
      await navigator.clipboard.writeText(QUICKSTART_COMMANDS);
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      id="construa"
      className="voxa-landing-section"
      aria-labelledby="landing-opensource-title"
    >
      <div className="voxa-landing__container">
        <div className="voxa-landing-section__header">
          <span className="voxa-landing-eyebrow">OPEN SOURCE · CONSTRUA JUNTO</span>
          <h2 id="landing-opensource-title" className="voxa-landing-section__title">
            Construa em cima do Zunir
          </h2>
          <p className="voxa-landing-section__subtitle">
            Estude o código, faça fork para sua comunidade, hospede sua própria instância ou envie
            pull requests para evoluir o ecossistema.
          </p>
        </div>

        <div className="voxa-landing-pillars">
          <article className="voxa-pillar-card voxa-glass-elevated">
            <div className="voxa-bento-card__icon" aria-hidden="true">
              <IconSparkles size={18} />
            </div>
            <h3 className="voxa-pillar-card__title">Licença MIT permissiva</h3>
            <p className="voxa-pillar-card__desc">
              Faça fork, adapte para sua comunidade ou crie um produto novo em cima da nossa base.
              Só pedimos que mantenha os créditos e a referência ao projeto.
            </p>
          </article>

          <article id="arquitetura" className="voxa-pillar-card voxa-glass-elevated">
            <div className="voxa-bento-card__icon" aria-hidden="true">
              <IconSpaces size={18} />
            </div>
            <h3 className="voxa-pillar-card__title">Arquitetura modular limpa</h3>
            <p className="voxa-pillar-card__desc">
              Monorepo organizado em Clean Architecture: API NestJS, Web React + Vite, contratos
              compartilhados em Zod (<code>@voxa/contracts</code>) e 5 crates Rust no cliente
              desktop (<code>domain</code>, <code>application</code>, <code>infra</code>,{' '}
              <code>audio</code>, <code>ui</code>).
            </p>
          </article>

          <article className="voxa-pillar-card voxa-glass-elevated">
            <div className="voxa-bento-card__icon" aria-hidden="true">
              <IconUsers size={18} />
            </div>
            <h3 className="voxa-pillar-card__title">PRs com agentes de IA bem-vindos</h3>
            <p className="voxa-pillar-card__desc">
              Construímos o Zunir junto com agentes de IA e recebemos contribuições assistidas
              seguindo nosso <code>CHARTER.md</code> — com revisão humana e CI rigoroso (CodeQL,
              Clippy, RustSec e testes automatizados).
            </p>
          </article>
        </div>

        <div className="voxa-quickstart-card voxa-glass-floating">
          <div className="voxa-quickstart-terminal">
            <div className="voxa-quickstart-terminal__header">
              <span className="voxa-quickstart-terminal__title">
                <IconTerminal size={15} />
                <span>Quickstart local</span>
              </span>
              <button
                type="button"
                className="voxa-quickstart-copy"
                onClick={handleCopyQuickstart}
                aria-label="Copiar comandos do Quickstart"
              >
                {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                <span>{copied ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
            <pre className="voxa-quickstart-terminal__pre">
              <code>{QUICKSTART_COMMANDS}</code>
            </pre>
          </div>

          <div className="voxa-quickstart-docs">
            <h3 className="voxa-quickstart-docs__title">Documentação direta</h3>
            <ul className="voxa-quickstart-docs__list">
              {DOC_LINKS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="voxa-quickstart-docs__link"
                  >
                    <span>{item.label}</span>
                    <IconExternalLink size={14} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
