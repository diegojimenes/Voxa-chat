import { IconVoxaMark } from '../../../../shared/ui';

const FOOTER_LINKS = [
  { label: 'GitHub', href: 'https://github.com/diegojimenes/voxa' },
  { label: 'Releases', href: 'https://github.com/diegojimenes/voxa/releases' },
  { label: 'CHARTER.md', href: 'https://github.com/diegojimenes/voxa/blob/main/CHARTER.md' },
  {
    label: 'CONTRIBUTING.md',
    href: 'https://github.com/diegojimenes/voxa/blob/main/CONTRIBUTING.md',
  },
  {
    label: 'Arquitetura',
    href: 'https://github.com/diegojimenes/voxa/blob/main/docs/ARCHITECTURE.md',
  },
] as const;

export function LandingFooter() {
  return (
    <footer className="voxa-landing-footer">
      <div className="voxa-landing__container voxa-landing-footer__inner">
        <div className="voxa-landing-footer__copy">
          <span className="voxa-brand-mark voxa-brand-mark--sm" aria-hidden="true">
            <IconVoxaMark size={15} />
          </span>
          <span>© 2026 Diego Jimenes e Contribuidores do Voxa · Licença MIT</span>
        </div>

        <nav className="voxa-landing-footer__links" aria-label="Links do rodapé">
          {FOOTER_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className="voxa-landing-footer__link"
            >
              {item.label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
