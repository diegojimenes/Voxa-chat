import {
  IconCompass,
  IconMessageCircle,
  IconMusic,
  IconSparkles,
  IconVolume2,
} from '../../../../shared/ui';

export function LandingBento() {
  return (
    <section
      id="recursos"
      className="voxa-landing-section"
      aria-labelledby="landing-bento-title"
    >
      <div className="voxa-landing__container">
        <div className="voxa-landing-section__header">
          <span className="voxa-landing-eyebrow">PRODUTO REAL</span>
          <h2 id="landing-bento-title" className="voxa-landing-section__title">
            Tudo que já roda no Zunir hoje
          </h2>
          <p className="voxa-landing-section__subtitle">
            Sem promessas vazias: cada recurso abaixo já está no ar na web e nos apps desktop.
          </p>
        </div>

        <div className="voxa-landing-bento">
          <article className="voxa-bento-card voxa-bento-card--wide voxa-glass-reading">
            <div className="voxa-bento-card__icon" aria-hidden="true">
              <IconVolume2 size={20} />
            </div>
            <h3 className="voxa-bento-card__title">Espaços &amp; Voz P2P</h3>
            <p className="voxa-bento-card__desc">
              Canais de texto e salas de voz para até 10 pessoas com WebRTC P2P, supressor de
              ruído em 3 níveis e compartilhamento de tela em alta nitidez.
            </p>
            <div className="voxa-bento-preview" aria-hidden="true">
              <span className="voxa-bento-preview__live">
                <span className="voxa-landing-dot" />
                Sala Geral · 4/10
              </span>
              <span className="voxa-bento-preview__pill">Supressor Forte</span>
              <span className="voxa-bento-preview__pill">Tela ao vivo</span>
            </div>
          </article>

          <article className="voxa-bento-card voxa-bento-card--wide voxa-glass-reading">
            <div className="voxa-bento-card__icon" aria-hidden="true">
              <IconMusic size={20} />
            </div>
            <h3 className="voxa-bento-card__title">Palco de Voz, Música &amp; Soundpad</h3>
            <p className="voxa-bento-card__desc">
              Ouça música sincronizada client-side com a turma em fila de até 30 faixas e dispare
              efeitos ao vivo pelo Soundpad com volume local independente.
            </p>
            <div className="voxa-bento-preview" aria-hidden="true">
              <span className="voxa-bento-preview__live">Tocando agora · Fila 4/30</span>
              <span className="voxa-bento-preview__pad">Aplausos</span>
              <span className="voxa-bento-preview__pad">Bateria</span>
              <span className="voxa-bento-preview__pad">Fanfarra</span>
            </div>
          </article>

          <article className="voxa-bento-card voxa-glass-reading">
            <div className="voxa-bento-card__icon" aria-hidden="true">
              <IconMessageCircle size={20} />
            </div>
            <h3 className="voxa-bento-card__title">Mensagens em Tempo Real &amp; DMs</h3>
            <p className="voxa-bento-card__desc">
              Chat instantâneo em canais e DMs com pedidos de conexão, figurinhas personalizadas,
              GIFs, imagens em lightbox e reações em 1 toque.
            </p>
          </article>

          <article className="voxa-bento-card voxa-glass-reading">
            <div className="voxa-bento-card__icon" aria-hidden="true">
              <IconCompass size={20} />
            </div>
            <h3 className="voxa-bento-card__title">Feed da Comunidade</h3>
            <p className="voxa-bento-card__desc">
              Acompanhe quem você segue em um feed limpo com fotos, embeds ricos de mídia e links,
              curtidas e comentários com emojis e figurinhas.
            </p>
          </article>

          <article className="voxa-bento-card voxa-glass-reading">
            <div className="voxa-bento-card__icon" aria-hidden="true">
              <IconSparkles size={20} />
            </div>
            <h3 className="voxa-bento-card__title">Desktop Tauri &amp; Rust Nativo (Beta)</h3>
            <p className="voxa-bento-card__desc">
              Escolha entre o cliente alternativo em Tauri 2 com paridade completa com a Web ou o
              binário nativo em Rust (Beta em otimização) para Windows e Linux.
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
