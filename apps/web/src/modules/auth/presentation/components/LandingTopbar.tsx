import {
  Button,
  IconGithub,
  IconMoon,
  IconSun,
  useTheme,
} from '../../../../shared/ui';

export const VOXA_GITHUB_URL = 'https://github.com/diegojimenes/Zunir-Chat';

export function LandingTopbar() {
  const { theme, toggleTheme } = useTheme();
  const themeToggleLabel =
    theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro';

  return (
    <header className="voxa-landing-nav-wrap">
      <div className="voxa-landing-nav voxa-glass-floating">
        <div className="voxa-landing-nav__brand">
          <a href="#topo" className="voxa-landing-nav__brand-link" aria-label="Zunir — Voltar ao topo">
            <img
              src={
                theme === 'dark'
                  ? '/brand/zunir-horizontal-light.png'
                  : '/brand/zunir-horizontal-dark.png'
              }
              alt="Zunir"
              className="voxa-brand-logo voxa-brand-logo--nav"
              draggable={false}
            />
          </a>
          <span className="voxa-landing-nav__license">Open Source · MIT</span>
        </div>

        <nav className="voxa-landing-nav__links" aria-label="Navegação principal">
          <a href="#recursos" className="voxa-landing-nav__link">
            Recursos
          </a>
          <a href="#galeria" className="voxa-landing-nav__link">
            Galeria
          </a>
          <a href="#construa" className="voxa-landing-nav__link">
            Construa em cima
          </a>
          <a href="#arquitetura" className="voxa-landing-nav__link">
            Arquitetura
          </a>
          <a href="#baixar" className="voxa-landing-nav__link">
            Baixar
          </a>
        </nav>

        <div className="voxa-landing-nav__actions">
          <a
            href={VOXA_GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="voxa-landing-nav__github"
            aria-label="Abrir repositório do Zunir no GitHub"
          >
            <IconGithub size={16} />
            <span className="voxa-landing-nav__github-text">GitHub</span>
          </a>

          <Button
            variant="secondary"
            iconOnly
            onClick={toggleTheme}
            aria-label={themeToggleLabel}
            title={themeToggleLabel}
          >
            {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
          </Button>

          <a href="#acesso" className="voxa-landing-nav__cta">
            Entrar
          </a>
        </div>
      </div>
    </header>
  );
}
