export interface LocalGifCatalogEntry {
  id: string;
  filename: string;
  title: string;
  tags: readonly string[];
  width: number;
  height: number;
  trendingRank: number;
}

export const LOCAL_GIF_CATALOG: readonly LocalGifCatalogEntry[] = [
  {
    id: 'local-gg-vitoria',
    filename: 'gg-vitoria.gif',
    title: 'GG Vitória',
    tags: ['gg', 'vitoria', 'win', 'jogo', 'game', 'boa', 'parabens'],
    width: 240,
    height: 160,
    trendingRank: 1,
  },
  {
    id: 'local-aplausos',
    filename: 'aplausos.gif',
    title: 'Aplausos',
    tags: ['aplausos', 'bravo', 'clap', 'palmas', 'parabens', 'show'],
    width: 240,
    height: 160,
    trendingRank: 2,
  },
  {
    id: 'local-foguete',
    filename: 'foguete.gif',
    title: 'Decolando',
    tags: ['foguete', 'rocket', 'launch', 'deploy', 'subiu', 'bora', 'hype'],
    width: 240,
    height: 160,
    trendingRank: 3,
  },
  {
    id: 'local-festa',
    filename: 'festa.gif',
    title: 'Festa',
    tags: ['festa', 'party', 'comemorar', 'celebracao', 'confete', 'yeah'],
    width: 240,
    height: 160,
    trendingRank: 4,
  },
  {
    id: 'local-rindo',
    filename: 'rindo.gif',
    title: 'Rindo Muito',
    tags: ['rindo', 'risada', 'haha', 'kkk', 'lol', 'funny', 'engracado'],
    width: 240,
    height: 160,
    trendingRank: 5,
  },
  {
    id: 'local-coracao',
    filename: 'coracao.gif',
    title: 'Coração',
    tags: ['coracao', 'amor', 'love', 'heart', 'obrigado', 'carinho'],
    width: 240,
    height: 160,
    trendingRank: 6,
  },
  {
    id: 'local-fogo',
    filename: 'fogo.gif',
    title: 'Pegando Fogo',
    tags: ['fogo', 'fire', 'lit', 'quente', 'top', 'incrivel', 'insano'],
    width: 240,
    height: 160,
    trendingRank: 7,
  },
  {
    id: 'local-joinha',
    filename: 'joinha.gif',
    title: 'Joinha',
    tags: ['joinha', 'nice', 'ok', 'beleza', 'thumbsup', 'aprovado', 'valeu'],
    width: 240,
    height: 160,
    trendingRank: 8,
  },
  {
    id: 'local-cafe',
    filename: 'cafe.gif',
    title: 'Hora do Café',
    tags: ['cafe', 'coffee', 'pausa', 'manha', 'bom dia', 'dev'],
    width: 240,
    height: 160,
    trendingRank: 9,
  },
  {
    id: 'local-uau',
    filename: 'uau.gif',
    title: 'Uau!',
    tags: ['uau', 'wow', 'choque', 'surpresa', 'omg', 'eita', 'nossa'],
    width: 240,
    height: 160,
    trendingRank: 10,
  },
  {
    id: 'local-pensando',
    filename: 'pensando.gif',
    title: 'Pensando...',
    tags: ['pensando', 'hmm', 'thinking', 'duvida', 'analise', 'curioso'],
    width: 240,
    height: 160,
    trendingRank: 11,
  },
  {
    id: 'local-salve',
    filename: 'salve.gif',
    title: 'Salve!',
    tags: ['salve', 'oi', 'ola', 'hello', 'hi', 'cheguei', 'tamo junto'],
    width: 240,
    height: 160,
    trendingRank: 12,
  },
];

export const LOCAL_GIF_FILENAMES = new Set(
  LOCAL_GIF_CATALOG.map((item) => item.filename),
);

export function normalizeGifSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
