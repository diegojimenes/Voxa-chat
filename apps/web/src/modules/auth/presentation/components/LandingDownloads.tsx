import { IconArrowDown, IconCompass, IconExternalLink, IconSparkles } from '../../../../shared/ui';

export function LandingDownloads() {
  return (
    <section
      id="baixar"
      className="voxa-landing-section"
      aria-labelledby="landing-downloads-title"
    >
      <div className="voxa-landing__container">
        <div className="voxa-landing-section__header">
          <span className="voxa-landing-eyebrow">DOWNLOADS</span>
          <h2 id="landing-downloads-title" className="voxa-landing-section__title">
            Use no navegador ou rode nativo em Rust
          </h2>
          <p className="voxa-landing-section__subtitle">
            Escolha a plataforma ideal. O desktop nativo entrega menor latência de áudio e consumo
            mínimo de memória.
          </p>
        </div>

        <div className="voxa-landing-downloads">
          <article className="voxa-download-card voxa-download-card--featured voxa-glass-elevated">
            <div className="voxa-download-card__top">
              <span className="voxa-bento-card__icon" aria-hidden="true">
                <IconSparkles size={18} />
              </span>
              <span className="voxa-download-card__badge">Recomendado</span>
            </div>
            <h3 className="voxa-download-card__title">Windows (x64 · 100% Rust)</h3>
            <p className="voxa-download-card__desc">
              Executável nativo leve para Windows 10/11 64 bits, sem Electron.
            </p>
            <a
              href="https://diegovps.tech/downloads/voxa-desktop-windows-x64.exe"
              className="voxa-download-card__btn voxa-download-card__btn--primary"
              aria-label="Baixar .exe (Windows x64) do Voxa Desktop 100% Rust"
            >
              <IconArrowDown size={16} />
              <span>Baixar .exe (Windows x64)</span>
            </a>
          </article>

          <article className="voxa-download-card voxa-glass-elevated">
            <div className="voxa-download-card__top">
              <span className="voxa-bento-card__icon" aria-hidden="true">
                <IconArrowDown size={18} />
              </span>
            </div>
            <h3 className="voxa-download-card__title">Linux (x64 · 100% Rust)</h3>
            <p className="voxa-download-card__desc">
              Binário nativo para distribuições Linux x86_64 com suporte X11 e Wayland.
            </p>
            <a
              href="https://diegovps.tech/downloads/voxa-desktop-linux-x64"
              className="voxa-download-card__btn voxa-download-card__btn--secondary"
              aria-label="Baixar binário (Linux x64) do Voxa Desktop 100% Rust"
            >
              <IconArrowDown size={16} />
              <span>Baixar binário (Linux x64)</span>
            </a>
          </article>

          <article className="voxa-download-card voxa-glass-elevated">
            <div className="voxa-download-card__top">
              <span className="voxa-bento-card__icon" aria-hidden="true">
                <IconCompass size={18} />
              </span>
            </div>
            <h3 className="voxa-download-card__title">Navegador Web</h3>
            <p className="voxa-download-card__desc">
              Acesso imediato sem instalar nada, com sincronização completa com o app desktop.
            </p>
            <a
              href="#acesso"
              className="voxa-download-card__btn voxa-download-card__btn--secondary"
            >
              <span>Entrar pelo navegador</span>
            </a>
          </article>
        </div>

        <p className="voxa-downloads-footer">
          Ver todas as versões, checksums e notas de lançamento no{' '}
          <a
            href="https://github.com/diegojimenes/voxa/releases"
            target="_blank"
            rel="noopener noreferrer"
            className="voxa-downloads-footer__link"
          >
            <span>GitHub Releases</span>
            <IconExternalLink size={13} />
          </a>
        </p>
      </div>
    </section>
  );
}
