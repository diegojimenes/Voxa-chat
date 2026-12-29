import { useTheme } from '../../../../shared/ui';

const FOOTER_LINKS = [
  { label: 'GitHub', href: 'https://github.com/diegojimenes/Zunir-Chat' },
  { label: 'Releases', href: 'https://github.com/diegojimenes/Zunir-Chat/releases' },
  { label: 'CHARTER.md', href: 'https://github.com/diegojimenes/Zunir-Chat/blob/main/CHARTER.md' },
  {
    label: 'CONTRIBUTING.md',
    href: 'https://github.com/diegojimenes/Zunir-Chat/blob/main/CONTRIBUTING.md',
  },
  {
    label: 'Arquitetura',
    href: 'https://github.com/diegojimenes/Zunir-Chat/blob/main/docs/ARCHITECTURE.md',
  },
] as const;

export function LandingFooter() {
  const { theme } = useTheme();

  return (
    <footer className="voxa-landing-footer">
      <div className="voxa-landing__container voxa-landing-footer__inner">
        <div className="voxa-landing-footer__copy">
          <img
            src={
              theme === 'dark'
                ? '/brand/zunir-horizontal-light.png'
                : '/brand/zunir-horizontal-dark.png'
            }
            alt="Zunir"
            className="voxa-brand-logo voxa-brand-logo--footer"
            draggable={false}
          />
          <span>© 2026 Diego Jimenes e Contribuidores do Zunir · Licença MIT</span>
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
