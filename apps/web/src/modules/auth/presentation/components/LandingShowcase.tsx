interface ShowcaseShot {
  readonly id: string;
  readonly src: string;
  readonly alt: string;
  readonly tag: string;
  readonly title: string;
  readonly description: string;
  readonly wide?: boolean;
}

const SHOWCASE_SHOTS: readonly ShowcaseShot[] = [
  {
    id: 'voice-music',
    src: '/screenshots/voice-music.jpg',
    alt: 'Sala de voz do Zunir com cinco participantes no palco e o painel do Zunir Música tocando Chill Jazz com fila compartilhada',
    tag: 'Voz + Música',
    title: 'Palco de voz com música compartilhada',
    description:
      'Participantes no palco, fila colaborativa e reprodução sincronizada para toda a sala.',
    wide: true,
  },
  {
    id: 'feed',
    src: '/screenshots/feed.jpg',
    alt: 'Feed da comunidade do Zunir no tema escuro, com post, curtidas e sugestões de pessoas para seguir',
    tag: 'Feed',
    title: 'Publicações da comunidade',
    description:
      'Imagens, curtidas, comentários com figurinhas e sugestões de pessoas para seguir.',
  },
  {
    id: 'spaces-chat',
    src: '/screenshots/spaces-chat.jpg',
    alt: 'Espaço Zunir Labs aberto no canal geral, com mensagens, figurinha de café, GIF e reações',
    tag: 'Espaços',
    title: 'Canais de texto com personalidade',
    description: 'Mensagens em tempo real, reações, figurinhas e GIFs no mesmo lugar.',
  },
  {
    id: 'voice-soundpad',
    src: '/screenshots/voice-soundpad.jpg',
    alt: 'Sala de voz com o Soundpad aberto, mostrando sons oficiais e sons pessoais como Café passou e Bora codar',
    tag: 'Soundpad',
    title: 'Efeitos sonoros na hora certa',
    description:
      'Sons oficiais e pessoais disparados na sala de voz, com volume local independente.',
  },
  {
    id: 'direct-messages',
    src: '/screenshots/direct-messages.jpg',
    alt: 'Conversa direta entre duas pessoas no Zunir com mensagens em tempo real e figurinha de café',
    tag: 'Mensagens',
    title: 'Conversas diretas depois do aceite',
    description: 'Chat 1:1 em tempo real com edição, reações, anexos e figurinhas.',
  },
  {
    id: 'feed-comments',
    src: '/screenshots/feed-comments.jpg',
    alt: 'Post do feed com imagem, curtidas e comentários, incluindo uma figurinha TOP',
    tag: 'Feed',
    title: 'Comentários que rendem conversa',
    description: 'Curtidas, respostas e figurinhas organizadas logo abaixo de cada post.',
  },
  {
    id: 'feed-light',
    src: '/screenshots/feed-light.jpg',
    alt: 'Feed da comunidade do Zunir no tema claro, com post, curtidas e sugestões de pessoas para seguir',
    tag: 'Tema claro',
    title: 'Claro ou escuro, do seu jeito',
    description: 'A interface se adapta ao tema escolhido sem perder contraste nem legibilidade.',
  },
];

export function LandingShowcase() {
  return (
    <section
      id="galeria"
      className="voxa-landing-section"
      aria-labelledby="landing-showcase-title"
    >
      <div className="voxa-landing__container">
        <div className="voxa-landing-section__header">
          <span className="voxa-landing-eyebrow">POR DENTRO DO PRODUTO</span>
          <h2 id="landing-showcase-title" className="voxa-landing-section__title">
            O Zunir em uso, tela por tela
          </h2>
          <p className="voxa-landing-section__subtitle">
            Capturas reais do app rodando com pessoas, mensagens e capas fictícias criadas só para
            esta demonstração. Clique em qualquer imagem para abrir em tamanho real.
          </p>
        </div>

        <div className="voxa-showcase">
          {SHOWCASE_SHOTS.map((shot) => (
            <figure
              key={shot.id}
              className={`voxa-showcase-item voxa-glass-elevated${
                shot.wide ? ' voxa-showcase-item--wide' : ''
              }`}
            >
              <a
                className="voxa-showcase-item__media"
                href={shot.src}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Abrir captura "${shot.title}" em tamanho real`}
              >
                <img
                  src={shot.src}
                  alt={shot.alt}
                  width={1600}
                  height={1000}
                  loading="lazy"
                  decoding="async"
                />
              </a>
              <figcaption className="voxa-showcase-item__caption">
                <span className="voxa-showcase-item__tag">{shot.tag}</span>
                <strong>{shot.title}</strong>
                <span>{shot.description}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
