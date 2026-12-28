import { randomUUID } from 'node:crypto';
import { roleOf } from './admin.mjs';
import { getGuardiaoRole } from './guardiao.mjs';

// GUARDIÃO DA FLORESTA — MÓDULO BIOMAS (v1.0)
// Inteligência e Monitoramento da Biodiversidade: 6 biomas brasileiros + ecossistemas hídricos/costeiros,
// inventário de Fauna & Flora, diagnóstico em 5 níveis, proteção de coordenadas sensíveis,
// soberania de conhecimentos tradicionais e Painel de Indicadores Ambientais (§11).

export const biomasActions = [
  'biomas_especie_create',
  'biomas_observacao_add',
  'biomas_especie_status',
  'biomas_especie_delete',
  'biomas_fonte_vincular',
  'biomas_ia_sugerir',
];

export const FONTES_OFICIAIS = [
  { id: 'icmbio', nome: 'ICMBio · Livro Vermelho', escopo: 'Fauna e Flora ameaçadas do Brasil', url: 'https://salve.icmbio.gov.br/', licenca: 'Dados Públicos · ICMBio' },
  { id: 'sibbr', nome: 'SiBBr · Biodiversidade Brasileira', escopo: 'Ocorrências georreferenciadas de fauna e flora', url: 'https://www.sibbr.gov.br/', licenca: 'CC BY 4.0 / SiBBr' },
  { id: 'flora_funga', nome: 'Flora e Funga do Brasil (JBRJ)', escopo: 'Catálogo taxonômico oficial de plantas nativas', url: 'https://floradobrasil.jbrj.gov.br/', licenca: 'CC BY 4.0 · JBRJ' },
  { id: 'ibge', nome: 'IBGE · Biomas e Vegetação', escopo: 'Limites oficiais dos 6 biomas e malha territorial', url: 'https://www.ibge.gov.br/geociencias/informacoes-ambientais/estudos-ambientais/15842-biomas.html', licenca: 'Dados Abertos · IBGE' },
  { id: 'mapbiomas', nome: 'MapBiomas Alerta', escopo: 'Monitoramento de desmatamento, fogo e uso da terra', url: 'https://alerta.mapbiomas.org/', licenca: 'CC BY-SA 4.0 · MapBiomas' },
  { id: 'horus', nome: 'Instituto Hórus', escopo: 'Base Nacional de Espécies Exóticas Invasoras', url: 'https://bd.institutohorus.org.br/', licenca: 'Dados Públicos · Instituto Hórus' },
];

const CATALOGO_IA_BRASIL = [
  { reino: 'fauna', nomePopular: 'Onça-pintada', nomeCientifico: 'Panthera onca', bioma: 'amazonia', conservacao: 'vulneravel', categoria: 'Mamífero', habitat: 'Florestas densas, várzeas e margens de rios', palavras: ['onca', 'pintada', 'felino', 'jaguar', 'panthera', 'manchas', 'pegada'] },
  { reino: 'fauna', nomePopular: 'Arara-azul-grande', nomeCientifico: 'Anodorhynchus hyacinthinus', bioma: 'pantanal', conservacao: 'ameacada', categoria: 'Ave', habitat: 'Acurizais, bocaiuvais e matas de galeria', palavras: ['arara', 'azul', 'ave', 'passaro', 'bico', 'pena', 'anodorhynchus'] },
  { reino: 'fauna', nomePopular: 'Arara-vermelha-grande', nomeCientifico: 'Ara chloropterus', bioma: 'amazonia', conservacao: 'nativa', categoria: 'Ave', habitat: 'Florestas tropicais e cerradões preservados', palavras: ['arara', 'vermelha', 'ave', 'passaro', 'ara', 'chloropterus'] },
  { reino: 'fauna', nomePopular: 'Lobo-guará', nomeCientifico: 'Chrysocyon brachyurus', bioma: 'cerrado', conservacao: 'vulneravel', categoria: 'Mamífero', habitat: 'Campos limpos, veredas e cerrado aberto', palavras: ['lobo', 'guara', 'canideo', 'cerrado', 'lobeira', 'pernas'] },
  { reino: 'fauna', nomePopular: 'Peixe-boi-da-amazônia', nomeCientifico: 'Trichechus inunguis', bioma: 'hidrico', conservacao: 'vulneravel', categoria: 'Mamífero aquático', habitat: 'Rios, lagos de várzea e igarapés amazônicos', palavras: ['peixe', 'boi', 'aquatico', 'rio', 'lago', 'trichechus', 'manati'] },
  { reino: 'fauna', nomePopular: 'Boto-cor-de-rosa', nomeCientifico: 'Inia geoffrensis', bioma: 'hidrico', conservacao: 'ameacada', categoria: 'Mamífero aquático', habitat: 'Rios da bacia amazônica e igapós', palavras: ['boto', 'rosa', 'rio', 'golfinho', 'inia', 'aquatico'] },
  { reino: 'fauna', nomePopular: 'Tatu-bola-da-caatinga', nomeCientifico: 'Tolypeutes tricinctus', bioma: 'caatinga', conservacao: 'ameacada', categoria: 'Mamífero', habitat: 'Caatinga arbustiva e áreas de transição', palavras: ['tatu', 'bola', 'caatinga', 'carapaca', 'tolypeutes'] },
  { reino: 'fauna', nomePopular: 'Mico-leão-dourado', nomeCientifico: 'Leontopithecus rosalia', bioma: 'mata_atlantica', conservacao: 'ameacada', categoria: 'Primata', habitat: 'Florestas de baixada da Mata Atlântica', palavras: ['mico', 'leao', 'dourado', 'macaco', 'primata', 'mata'] },
  { reino: 'fauna', nomePopular: 'Gavião-real (Harpia)', nomeCientifico: 'Harpia harpyja', bioma: 'amazonia', conservacao: 'vulneravel', categoria: 'Ave de rapina', habitat: 'Dossel de florestas primárias preservadas', palavras: ['gaviao', 'harpia', 'aguia', 'rapina', 'ave', 'ninho', 'castanheira'] },
  { reino: 'fauna', nomePopular: 'Cardeal-amarelo', nomeCientifico: 'Gubernatrix cristata', bioma: 'pampa', conservacao: 'ameacada', categoria: 'Ave', habitat: 'Campos abertos e espinilhos do Pampa', palavras: ['cardeal', 'amarelo', 'ave', 'pampa', 'passaro'] },
  { reino: 'fauna', nomePopular: 'Tartaruga-verde', nomeCientifico: 'Chelonia mydas', bioma: 'costeiro_marinho', conservacao: 'vulneravel', categoria: 'Réptil marinho', habitat: 'Recifes, bancos de algas e litoral brasileiro', palavras: ['tartaruga', 'verde', 'marinha', 'mar', 'costa', 'praia', 'chelonia'] },
  { reino: 'flora', nomePopular: 'Castanheira-da-amazônia', nomeCientifico: 'Bertholletia excelsa', bioma: 'amazonia', conservacao: 'ameacada', categoria: 'Árvore nativa', habitat: 'Florestas de terra firme não alagáveis', palavras: ['castanheira', 'castanha', 'ourico', 'arvore', 'bertholletia', 'amazonia'] },
  { reino: 'flora', nomePopular: 'Açaizeiro', nomeCientifico: 'Euterpe oleracea', bioma: 'amazonia', conservacao: 'nativa', categoria: 'Palmeira nativa', habitat: 'Várzeas, igapós e margens de rios', palavras: ['acai', 'acaizeiro', 'palmeira', 'fruto', 'roxo', 'euterpe', 'varzea'] },
  { reino: 'flora', nomePopular: 'Pau-brasil', nomeCientifico: 'Paubrasilia echinata', bioma: 'mata_atlantica', conservacao: 'ameacada', categoria: 'Árvore nativa', habitat: 'Floresta ombrófila densa e matas de tabuleiro', palavras: ['pau', 'brasil', 'arvore', 'vagem', 'madeira', 'paubrasilia'] },
  { reino: 'flora', nomePopular: 'Pequizeiro', nomeCientifico: 'Caryocar brasiliense', bioma: 'cerrado', conservacao: 'nativa', categoria: 'Árvore nativa', habitat: 'Cerrado sentido restrito e cerradão', palavras: ['pequi', 'pequizeiro', 'cerrado', 'fruto', 'amarelo', 'arvore', 'caryocar'] },
  { reino: 'flora', nomePopular: 'Mandacaru', nomeCientifico: 'Cereus jamacaru', bioma: 'caatinga', conservacao: 'nativa', categoria: 'Cactácea nativa', habitat: 'Solos pedregosos e semiárido da Caatinga', palavras: ['mandacaru', 'cacto', 'espinho', 'caatinga', 'flor', 'cereus'] },
  { reino: 'flora', nomePopular: 'Vitória-régia', nomeCientifico: 'Victoria amazonica', bioma: 'hidrico', conservacao: 'nativa', categoria: 'Planta aquática', habitat: 'Lagos calmos e igapós da bacia amazônica', palavras: ['vitoria', 'regia', 'aquatica', 'folha', 'lago', 'victoria', 'flor'] },
  { reino: 'flora', nomePopular: 'Capim-gordura (Invasora)', nomeCientifico: 'Melinis minutiflora', bioma: 'cerrado', conservacao: 'invasora', categoria: 'Gramínea invasora', habitat: 'Bordas de mata e áreas degradadas', palavras: ['capim', 'gordura', 'invasora', 'graminea', 'mato', 'melinis'] },
];

export const BIOMAS_CATALOGO = [
  { id: 'amazonia', nome: 'Amazônia', cor: '#166534', emoji: '🌳', desc: 'Maior floresta tropical do planeta, bacia amazônica e igarapés.' },
  { id: 'cerrado', nome: 'Cerrado', cor: '#b45309', emoji: '🌾', desc: 'Berço das águas, savana brasileira de altíssima biodiversidade.' },
  { id: 'mata_atlantica', nome: 'Mata Atlântica', cor: '#15803d', emoji: '🌴', desc: 'Floresta costeira e serrana de alto endemismo.' },
  { id: 'caatinga', nome: 'Caatinga', cor: '#c2410c', emoji: '🌵', desc: 'Bioma exclusivamente brasileiro, adaptado ao semiárido.' },
  { id: 'pantanal', nome: 'Pantanal', cor: '#0f766e', emoji: '🐊', desc: 'Maior planície alagável contínua do mundo.' },
  { id: 'pampa', nome: 'Pampa', cor: '#65a30d', emoji: '🌿', desc: 'Campos sulinos, coxilhas e matas ciliares.' },
  { id: 'costeiro_marinho', nome: 'Costeiro e Marinho', cor: '#0369a1', emoji: '🌊', desc: 'Manguezais, restingas, recifes e estuários.' },
  { id: 'hidrico', nome: 'Rios, Lagos e Nascentes', cor: '#0284c7', emoji: '💧', desc: 'Áreas úmidas, cabeceiras e zonas de transição.' },
];

export const CONSERVACAO_MAP = {
  nativa: { label: 'Nativa', cor: '#15803d' },
  ameacada: { label: 'Ameaçada', cor: '#dc2626', sensivel: true },
  vulneravel: { label: 'Vulnerável', cor: '#ea580c', sensivel: true },
  rara: { label: 'Rara', cor: '#9333ea', sensivel: true },
  invasora: { label: 'Invasora', cor: '#b91c1c' },
  extinta_regional: { label: 'Extinta regionalmente', cor: '#475569' },
  ausencia_recente: { label: 'Ausência de registros recentes', cor: '#d97706' },
};

export const DIAGNOSTICO_MAP = {
  presenca_confirmada: { label: 'Presença confirmada', cor: '#15803d' },
  presenca_provavel: { label: 'Presença provável', cor: '#0284c7' },
  ausencia_recente: { label: 'Ausência de registros recentes', cor: '#d97706' },
  desaparecimento_comprovado: { label: 'Desaparecimento regional comprovado', cor: '#dc2626' },
  info_insuficiente: { label: 'Informação insuficiente', cor: '#64748b' },
};

const VALID_BIOMAS = new Set(BIOMAS_CATALOGO.map(b => b.id));
const VALID_CONSERVACAO = new Set(Object.keys(CONSERVACAO_MAP));
const VALID_DIAGNOSTICO = new Set(Object.keys(DIAGNOSTICO_MAP));

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function cleanStr(v, max = 300) {
  return String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normText(v) {
  return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const la1 = Number(lat1), ln1 = Number(lng1), la2 = Number(lat2), ln2 = Number(lng2);
  if (![la1, ln1, la2, ln2].every(Number.isFinite)) return null;
  const R = 6371;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(la2 - la1);
  const dLng = toRad(ln2 - ln1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(la1)) * Math.cos(toRad(la2)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.asin(Math.min(1, Math.sqrt(a)))).toFixed(1));
}

export function buildFonteLinks(esp) {
  const q = encodeURIComponent(cleanStr(esp?.nomeCientifico || esp?.nomePopular, 120));
  if (!q) return [];
  const links = [
    { id: 'sibbr', label: 'SiBBr', url: `https://collectory.sibbr.gov.br/collectory/?q=${q}` },
    { id: 'icmbio', label: 'ICMBio / SALVE', url: `https://salve.icmbio.gov.br/#/consulta-publica?q=${q}` },
  ];
  if (esp?.reino === 'flora') {
    links.push({ id: 'flora_funga', label: 'Flora e Funga', url: `https://floradobrasil.jbrj.gov.br/consulta/index.html#CondicaoTaxonCP` });
  }
  if (esp?.fonteUrl && /^https:\/\//i.test(esp.fonteUrl)) {
    links.unshift({ id: 'verificada', label: 'Fonte oficial vinculada', url: esp.fonteUrl });
  }
  return links;
}

// Classificação geográfica aproximada do bioma brasileiro a partir de (lat, lng).
export function detectarBioma(lat, lng) {
  const la = Number(lat), ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return 'amazonia';
  if (la < -27.5 && ln < -49.0) return 'pampa';
  if (la >= -22.5 && la <= -15.5 && ln >= -58.5 && ln <= -54.5) return 'pantanal';
  if (la >= -17.0 && la <= -2.5 && ln >= -44.5 && ln <= -35.0) return 'caatinga';
  if (ln >= -48.5 && la <= -14.0 && la >= -29.5) return 'mata_atlantica';
  if (la >= -23.0 && la <= -6.0 && ln >= -54.5 && ln <= -43.5) return 'cerrado';
  return 'amazonia';
}

// Proteção de coordenadas sensíveis (~10 km de arredondamento para espécies ameaçadas/vulneráveis/raras).
export function arredondarSensivel(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Number((Math.round(n * 10) / 10).toFixed(2));
}

function seedEspecies(now) {
  return [
    {
      id: 'bio-seed-onca',
      reino: 'fauna',
      nomePopular: 'Onça-pintada',
      nomeCientifico: 'Panthera onca',
      categoria: 'Mamífero',
      bioma: 'amazonia',
      uf: 'AM',
      municipio: 'Bacia Amazônica',
      terraId: '',
      povoId: '',
      habitat: 'Florestas densas, várzeas e margens de rios preservados',
      alimentacao: 'Carnívora (capivaras, queixadas, jacarés)',
      comportamento: 'Solitária, crepuscular/noturna, indicadora de ecossistema equilibrado',
      utilidadeEcologica: 'Predador de topo — regula cadeias alimentares da floresta',
      medicinal: false,
      conhecimentoTradicionalProtegido: false,
      frutasSementes: '',
      conservacao: 'vulneravel',
      diagnostico: 'presenca_confirmada',
      fonte: 'ICMBio · Livro Vermelho da Fauna Brasileira Ameaçada',
      licenca: 'CC BY 4.0 / Dados Públicos',
      latitude: -3.45,
      longitude: -62.21,
      imagens: [],
      status: 'aprovado',
      autor_key: '',
      autor_nome: 'Base Científica · ICMBio',
      createdAt: now - 86400e3 * 12,
      dataUltimoRegistro: now - 86400e3 * 4,
      historicoObservacoes: [
        { id: 'obs-seed-1', data: now - 86400e3 * 4, autor_nome: 'Base Científica · ICMBio', nota: 'Pegadas registradas em mata ciliar preservada.', diagnostico: 'presenca_confirmada' }
      ],
    },
    {
      id: 'bio-seed-arara-azul',
      reino: 'fauna',
      nomePopular: 'Arara-azul-grande',
      nomeCientifico: 'Anodorhynchus hyacinthinus',
      categoria: 'Ave',
      bioma: 'pantanal',
      uf: 'MS',
      municipio: 'Pantanal Sul',
      terraId: '',
      povoId: '',
      habitat: 'Acurizais, bocaiuvais e matas de galeria',
      alimentacao: 'Sementes de palmeiras nativas (acuri e bocaiuva)',
      comportamento: 'Forma casais fixos e nidifica em ocos de manduvi',
      utilidadeEcologica: 'Dispersão de sementes de palmeiras nativas',
      medicinal: false,
      conhecimentoTradicionalProtegido: false,
      frutasSementes: '',
      conservacao: 'ameacada',
      diagnostico: 'presenca_confirmada',
      fonte: 'ICMBio / SiBBr',
      licenca: 'CC BY 4.0',
      latitude: -19.01,
      longitude: -57.65,
      imagens: [],
      status: 'aprovado',
      autor_key: '',
      autor_nome: 'Base Científica · SiBBr',
      createdAt: now - 86400e3 * 15,
      dataUltimoRegistro: now - 86400e3 * 6,
      historicoObservacoes: [],
    },
    {
      id: 'bio-seed-lobo-guara',
      reino: 'fauna',
      nomePopular: 'Lobo-guará',
      nomeCientifico: 'Chrysocyon brachyurus',
      categoria: 'Mamífero',
      bioma: 'cerrado',
      uf: 'GO',
      municipio: 'Cerrado Central',
      terraId: '',
      povoId: '',
      habitat: 'Campos limpos, veredas e cerrado aberto',
      alimentacao: 'Onívoro (lobeira, pequenos roedores, frutos nativos)',
      comportamento: 'Territorial e solitário, ativo ao entardecer',
      utilidadeEcologica: 'Principal dispersor de sementes da fruta-do-lobo (lobeira)',
      medicinal: false,
      conhecimentoTradicionalProtegido: false,
      frutasSementes: '',
      conservacao: 'vulneravel',
      diagnostico: 'ausencia_recente',
      fonte: 'ICMBio / IBGE',
      licenca: 'Dados Públicos',
      latitude: -14.13,
      longitude: -47.52,
      imagens: [],
      status: 'aprovado',
      autor_key: '',
      autor_nome: 'Base Científica · ICMBio',
      createdAt: now - 86400e3 * 20,
      dataUltimoRegistro: now - 86400e3 * 180,
      historicoObservacoes: [],
    },
    {
      id: 'bio-seed-castanheira',
      reino: 'flora',
      nomePopular: 'Castanheira-da-amazônia',
      nomeCientifico: 'Bertholletia excelsa',
      categoria: 'Árvore nativa',
      bioma: 'amazonia',
      uf: 'PA',
      municipio: 'Terra Firme Amazônica',
      terraId: '',
      povoId: '',
      habitat: 'Florestas de terra firme não alagáveis',
      alimentacao: '',
      comportamento: '',
      utilidadeEcologica: 'Árvore emergente longeva, sustenta fauna polinizadora e economia comunitária',
      medicinal: false,
      conhecimentoTradicionalProtegido: false,
      frutasSementes: 'Ouriço com castanhas nutritivas (colheita sazonal)',
      conservacao: 'ameacada',
      diagnostico: 'presenca_confirmada',
      fonte: 'IBGE / Flora e Funga do Brasil',
      licenca: 'CC BY 4.0',
      latitude: -4.28,
      longitude: -55.98,
      imagens: [],
      status: 'aprovado',
      autor_key: '',
      autor_nome: 'Base Científica · IBGE',
      createdAt: now - 86400e3 * 18,
      dataUltimoRegistro: now - 86400e3 * 2,
      historicoObservacoes: [],
    },
    {
      id: 'bio-seed-pau-brasil',
      reino: 'flora',
      nomePopular: 'Pau-brasil',
      nomeCientifico: 'Paubrasilia echinata',
      categoria: 'Árvore nativa',
      bioma: 'mata_atlantica',
      uf: 'BA',
      municipio: 'Sul da Bahia',
      terraId: '',
      povoId: '',
      habitat: 'Floresta ombrófila densa e matas de tabuleiro',
      alimentacao: '',
      comportamento: '',
      utilidadeEcologica: 'Espécie-chave em corredores de reflorestamento da Mata Atlântica',
      medicinal: false,
      conhecimentoTradicionalProtegido: false,
      frutasSementes: 'Vagens com sementes planas para mudas nativas',
      conservacao: 'ameacada',
      diagnostico: 'presenca_provavel',
      fonte: 'ICMBio / SiBBr',
      licenca: 'CC BY 4.0',
      latitude: -16.44,
      longitude: -39.06,
      imagens: [],
      status: 'aprovado',
      autor_key: '',
      autor_nome: 'Base Científica · SiBBr',
      createdAt: now - 86400e3 * 25,
      dataUltimoRegistro: now - 86400e3 * 30,
      historicoObservacoes: [],
    },
    {
      id: 'bio-seed-capim-gordura',
      reino: 'flora',
      nomePopular: 'Capim-gordura (Invasora)',
      nomeCientifico: 'Melinis minutiflora',
      categoria: 'Gramínea invasora',
      bioma: 'cerrado',
      uf: 'MT',
      municipio: 'Áreas de borda',
      terraId: '',
      povoId: '',
      habitat: 'Bordas de mata, áreas degradadas e pastagens abandonadas',
      alimentacao: '',
      comportamento: '',
      utilidadeEcologica: 'Espécie exótica invasora que aumenta risco de incêndios e sufoca mudas nativas',
      medicinal: false,
      conhecimentoTradicionalProtegido: false,
      frutasSementes: 'Alta dispersão pelo vento — requer manejo e controle',
      conservacao: 'invasora',
      diagnostico: 'presenca_confirmada',
      fonte: 'Instituto Hórus / MapBiomas',
      licenca: 'Dados Públicos',
      latitude: -15.60,
      longitude: -56.09,
      imagens: [],
      status: 'aprovado',
      autor_key: '',
      autor_nome: 'Monitoramento · MapBiomas',
      createdAt: now - 86400e3 * 10,
      dataUltimoRegistro: now - 86400e3 * 5,
      historicoObservacoes: [],
    },
  ];
}

export function ensureBiomas(state, now = Date.now()) {
  if (!state.biomas || typeof state.biomas !== 'object') {
    state.biomas = { especies: seedEspecies(now), auditoria: [] };
  }
  if (!Array.isArray(state.biomas.especies)) state.biomas.especies = seedEspecies(now);
  if (!Array.isArray(state.biomas.auditoria)) state.biomas.auditoria = [];
  return state.biomas;
}

function canSeeExactCoords(state, me, esp) {
  if (!me?.id) return false;
  if (['admin', 'moderator'].includes(roleOf(me))) return true;
  if (esp.autor_key && esp.autor_key === `id:${me.id}`) return true;
  const r = getGuardiaoRole(state, me);
  if (r.isGeneralAdmin) return true;
  if (r.isActive && r.povoId && esp.povoId && r.povoId === esp.povoId) return true;
  return false;
}

export function projectEspecie(state, me, esp) {
  const cons = CONSERVACAO_MAP[esp.conservacao] || CONSERVACAO_MAP.nativa;
  const diag = DIAGNOSTICO_MAP[esp.diagnostico] || DIAGNOSTICO_MAP.info_insuficiente;
  const biomaObj = BIOMAS_CATALOGO.find(b => b.id === esp.bioma) || BIOMAS_CATALOGO[0];
  const sensivel = !!cons.sensivel || !!esp.conhecimentoTradicionalProtegido;
  const exact = !sensivel || canSeeExactCoords(state, me, esp);
  const lat = exact ? esp.latitude : arredondarSensivel(esp.latitude);
  const lng = exact ? esp.longitude : arredondarSensivel(esp.longitude);
  const isStaff = me?.id && (['admin', 'moderator'].includes(roleOf(me)) || getGuardiaoRole(state, me).isGeneralAdmin);
  return {
    ...esp,
    latitude: lat,
    longitude: lng,
    coordenadaProtegida: sensivel && !exact,
    video: esp.videoId ? `/api/media?id=${esp.videoId}` : '',
    conservacaoLabel: cons.label,
    conservacaoCor: cons.cor,
    diagnosticoLabel: diag.label,
    diagnosticoCor: diag.cor,
    biomaNome: biomaObj.nome,
    biomaCor: biomaObj.cor,
    biomaEmoji: biomaObj.emoji,
    linksOficiais: buildFonteLinks(esp),
    canModerate: !!isStaff || (me?.id && getGuardiaoRole(state, me).isActive && esp.povoId && getGuardiaoRole(state, me).povoId === esp.povoId),
    canDelete: !!isStaff || (me?.id && esp.autor_key === `id:${me.id}`),
  };
}

// Entrega 2 — Cruzamento automático de denúncias ambientais com o inventário de biodiversidade.
export function biomasCruzamento(state, filtros = {}, me = null, now = Date.now()) {
  const b = ensureBiomas(state, now);
  const biomaF = cleanStr(filtros.bioma, 40);
  const terraF = cleanStr(filtros.terraId, 80);
  const especiesAtivas = b.especies.filter(e => e.status === 'aprovado');
  const denuncias = ((state.guardiao && state.guardiao.denuncias) || []).filter(d => {
    if (!d || !['aprovado', 'verificado'].includes(d.status)) return false;
    if (terraF && d.terraId !== terraF) return false;
    if (biomaF && detectarBioma(d.latitude, d.longitude) !== biomaF) return false;
    return true;
  });

  const especiesEmRiscoIds = new Set();
  const alertas = [];
  let denunciasSemCruzamento = 0;

  for (const d of denuncias.slice(0, 60)) {
    const denBioma = detectarBioma(d.latitude, d.longitude);
    const afetadas = [];
    for (const esp of especiesAtivas) {
      if (biomaF && esp.bioma !== biomaF) continue;
      let motivo = '';
      let distanciaKm = null;
      if (d.terraId && esp.terraId && d.terraId === esp.terraId) {
        motivo = 'Mesma Terra Indígena';
      }
      const dist = haversineKm(d.latitude, d.longitude, esp.latitude, esp.longitude);
      if (dist !== null && dist <= 80) {
        distanciaKm = dist;
        motivo = motivo ? `${motivo} (~${Math.round(dist)} km)` : `Proximidade (~${Math.round(dist)} km)`;
      } else if (!motivo && esp.bioma === denBioma) {
        motivo = `Mesmo bioma (${(BIOMAS_CATALOGO.find(x => x.id === denBioma) || BIOMAS_CATALOGO[0]).nome})`;
      }
      if (!motivo) continue;
      const cons = CONSERVACAO_MAP[esp.conservacao] || CONSERVACAO_MAP.nativa;
      const sensivel = !!cons.sensivel || !!esp.conhecimentoTradicionalProtegido;
      afetadas.push({
        id: esp.id,
        reino: esp.reino,
        nomePopular: esp.nomePopular,
        nomeCientifico: esp.nomeCientifico,
        conservacao: esp.conservacao,
        conservacaoLabel: cons.label,
        conservacaoCor: cons.cor,
        sensivel,
        // Nunca expõe distância exata de espécie sensível para quem não tem permissão.
        distanciaKm: sensivel && !canSeeExactCoords(state, me, esp) ? (distanciaKm !== null ? Math.max(10, Math.round(distanciaKm / 10) * 10) : null) : distanciaKm,
        motivo: sensivel && !canSeeExactCoords(state, me, esp) && distanciaKm !== null ? 'Área de influência (~10+ km · protegida)' : motivo,
      });
    }
    if (!afetadas.length) { denunciasSemCruzamento++; continue; }
    afetadas.sort((x, y) => Number(y.sensivel) - Number(x.sensivel) || (x.distanciaKm ?? 999) - (y.distanciaKm ?? 999));
    const ameacadas = afetadas.filter(x => x.sensivel);
    ameacadas.forEach(x => especiesEmRiscoIds.add(x.id));
    const grave = ['desmatamento', 'queimada', 'garimpo', 'invasao'].includes(String(d.tipo || ''));
    const risco = ameacadas.length > 0 && (grave || ameacadas.some(x => x.distanciaKm !== null && x.distanciaKm <= 80))
      ? 'alto'
      : (grave || ameacadas.length > 0 ? 'medio' : 'monitoramento');
    const bmObj = BIOMAS_CATALOGO.find(x => x.id === denBioma) || BIOMAS_CATALOGO[0];
    alertas.push({
      denunciaId: d.id,
      titulo: cleanStr(d.titulo || d.descricao || `Alerta de ${d.tipo || 'monitoramento'}`, 120),
      tipo: cleanStr(d.tipo, 40) || 'alerta',
      status: cleanStr(d.status, 24) || 'pendente',
      bioma: bmObj.id,
      biomaNome: bmObj.nome,
      biomaEmoji: bmObj.emoji,
      terraId: d.terraId || '',
      risco,
      riscoLabel: risco === 'alto' ? 'Risco Alto à Biodiversidade' : (risco === 'medio' ? 'Atenção Ambiental' : 'Monitoramento'),
      totalAfetadas: afetadas.length,
      ameacadasAfetadas: ameacadas.length,
      especies: afetadas.slice(0, 6),
      createdAt: d.createdAt || now,
    });
  }

  const ordemRisco = { alto: 0, medio: 1, monitoramento: 2 };
  alertas.sort((a, b2) => ordemRisco[a.risco] - ordemRisco[b2.risco] || b2.ameacadasAfetadas - a.ameacadasAfetadas);
  return {
    resumo: {
      totalAlertas: alertas.length,
      riscoAlto: alertas.filter(a => a.risco === 'alto').length,
      especiesEmRisco: especiesEmRiscoIds.size,
      denunciasSemCruzamento,
    },
    alertas: alertas.slice(0, 20),
  };
}

// Entrega 3 — Triagem auxiliar de espécies por foto e pistas (sempre exige validação humana).
export function sugerirEspeciesIA(state, body = {}, now = Date.now()) {
  if (body.conhecimentoTradicionalProtegido) {
    fail(400, 'Registros com conhecimento tradicional protegido nunca são enviados para análise de IA.');
  }
  const hasPhoto = (Array.isArray(body.imagens) && body.imagens.length > 0) || Boolean(String(body.imagem || '').trim());
  const pistasRaw = cleanStr([body.pistas, body.nomePopular, body.habitat, body.fileName].filter(Boolean).join(' '), 300);
  const lat = Number(body.latitude);
  const lng = Number(body.longitude);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const biomaDetectado = VALID_BIOMAS.has(body.bioma) ? body.bioma : (hasCoords ? detectarBioma(lat, lng) : '');
  const reinoF = body.reino === 'flora' || body.reino === 'fauna' ? body.reino : '';

  if (!hasPhoto && !pistasRaw && !biomaDetectado) {
    fail(400, 'Anexe uma foto, selecione o bioma ou informe pistas visuais para receber sugestões.');
  }

  const b = ensureBiomas(state, now);
  const tokens = normText(pistasRaw).split(' ').filter(t => t.length >= 2);

  // Combina catálogo brasileiro + inventário aprovado (sem incluir registros com conhecimento tradicional protegido).
  const poolMap = new Map();
  for (const item of CATALOGO_IA_BRASIL) {
    poolMap.set(normText(item.nomePopular), item);
  }
  for (const esp of b.especies) {
    if (esp.status !== 'aprovado' || esp.conhecimentoTradicionalProtegido) continue;
    const key = normText(esp.nomePopular);
    if (!poolMap.has(key)) {
      poolMap.set(key, {
        reino: esp.reino,
        nomePopular: esp.nomePopular,
        nomeCientifico: esp.nomeCientifico,
        bioma: esp.bioma,
        conservacao: esp.conservacao,
        categoria: esp.categoria,
        habitat: esp.habitat,
        palavras: normText(`${esp.nomePopular} ${esp.nomeCientifico} ${esp.categoria} ${esp.habitat}`).split(' ').filter(t => t.length >= 3),
      });
    }
  }

  const scored = [];
  for (const cand of poolMap.values()) {
    if (reinoF && cand.reino !== reinoF) continue;
    let score = 28;
    const reasons = [];
    if (biomaDetectado && cand.bioma === biomaDetectado) {
      score += 24;
      const bm = BIOMAS_CATALOGO.find(x => x.id === biomaDetectado);
      reasons.push(`Ocorrência típica em ${bm ? bm.nome : biomaDetectado}`);
    }
    const hay = normText(`${cand.nomePopular} ${cand.nomeCientifico} ${cand.categoria} ${cand.habitat} ${(cand.palavras || []).join(' ')}`);
    let hits = 0;
    for (const tk of tokens) {
      if (hay.includes(tk)) hits++;
    }
    if (hits > 0) {
      score += Math.min(38, hits * 16);
      reasons.push(`${hits} correspondência(s) com as características informadas`);
    }
    if (hasPhoto) {
      score += 6;
      reasons.push('Evidência fotográfica anexada para conferência humana');
    }
    const confianca = Math.max(30, Math.min(92, score));
    scored.push({
      reino: cand.reino,
      nomePopular: cand.nomePopular,
      nomeCientifico: cand.nomeCientifico || '',
      bioma: cand.bioma,
      conservacao: cand.conservacao || 'nativa',
      categoria: cand.categoria || '',
      habitat: cand.habitat || '',
      confianca,
      justificativa: reasons.join(' · ') || 'Espécie de referência do inventário brasileiro',
      fonte: 'Triagem auxiliar IA (exige validação humana)',
    });
  }

  scored.sort((a, b2) => b2.confianca - a.confianca);
  return {
    ok: true,
    validacaoHumanaObrigatoria: true,
    statusSugerido: 'pendente',
    biomaDetectado: biomaDetectado || 'amazonia',
    aviso: 'Sugestão auxiliar de triagem — nunca substitui a validação humana de lideranças, guardiões ou especialistas.',
    sugestoes: scored.slice(0, 3),
  };
}

// §11 — Painel de Indicadores Ambientais por território, município, estado e bioma.
export function biomasIndicadores(state, filtros = {}, now = Date.now()) {
  const b = ensureBiomas(state, now);
  const biomaF = cleanStr(filtros.bioma, 40);
  const ufF = cleanStr(filtros.uf, 10).toUpperCase();
  const terraF = cleanStr(filtros.terraId, 80);

  const matchEsp = e => {
    if (e.status === 'rejeitado') return false;
    if (biomaF && e.bioma !== biomaF) return false;
    if (ufF && String(e.uf || '').toUpperCase() !== ufF) return false;
    if (terraF && e.terraId !== terraF) return false;
    return true;
  };

  const especies = b.especies.filter(matchEsp);
  const g = state.guardiao || {};
  const vegetacaoCampo = (g.vegetacao || []).filter(v => {
    if (v.status === 'rejeitado') return false;
    if (biomaF && detectarBioma(v.latitude, v.longitude) !== biomaF) return false;
    if (terraF && v.terra_id !== terraF) return false;
    return true;
  });
  const denuncias = (g.denuncias || []).filter(d => {
    if (d.status === 'rejeitado') return false;
    if (biomaF && detectarBioma(d.latitude, d.longitude) !== biomaF) return false;
    if (terraF && d.terraId !== terraF) return false;
    return true;
  });
  const terras = (g.terras || []).filter(t => {
    if (t.status_aprovacao === 'rejeitada') return false;
    if (terraF && t.id !== terraF) return false;
    return true;
  });

  const animaisRegistrados = especies.filter(e => e.reino === 'fauna').length;
  const plantasCatalogadas = especies.filter(e => e.reino === 'flora').length + vegetacaoCampo.length;
  const especiesAmeacadas = especies.filter(e => ['ameacada', 'vulneravel', 'rara'].includes(e.conservacao)).length;
  const especiesInvasoras = especies.filter(e => e.conservacao === 'invasora').length;
  const registrosSemConfirmacao = especies.filter(e => e.status === 'pendente' || e.diagnostico === 'info_insuficiente').length;
  const especiesSemObservacoesRecentes = especies.filter(e => e.diagnostico === 'ausencia_recente' || e.conservacao === 'ausencia_recente').length;
  const areasDegradadas = denuncias.filter(d => ['desmatamento', 'queimada', 'garimpo', 'invasao'].includes(d.tipo)).length;
  const areasPreservadas = terras.length;
  const areasEmRecuperacao = especies.filter(e => /reflorest|recupera|muda/i.test(`${e.utilidadeEcologica} ${e.habitat}`)).length
    + vegetacaoCampo.filter(v => /reflorest|plantio|recupera/i.test(String(v.descricao || ''))).length;

  const porBioma = BIOMAS_CATALOGO.map(bm => {
    const list = b.especies.filter(e => e.status !== 'rejeitado' && e.bioma === bm.id);
    return {
      id: bm.id,
      nome: bm.nome,
      emoji: bm.emoji,
      cor: bm.cor,
      total: list.length,
      fauna: list.filter(e => e.reino === 'fauna').length,
      flora: list.filter(e => e.reino === 'flora').length,
      ameacadas: list.filter(e => ['ameacada', 'vulneravel', 'rara'].includes(e.conservacao)).length,
    };
  });

  return {
    totalEspeciesCatalogadas: animaisRegistrados + plantasCatalogadas,
    animaisRegistrados,
    plantasCatalogadas,
    especiesAmeacadas,
    especiesInvasoras,
    registrosSemConfirmacao,
    especiesSemObservacoesRecentes,
    areasDegradadas,
    areasPreservadas,
    areasEmRecuperacao,
    porBioma,
    atualizadoEm: now,
    coberturaNota: 'Indicadores baseados nos registros catalogados e validados no Guardião; a ausência de observações não equivale automaticamente a extinção.',
  };
}

export function biomasView(state, me, params = new URLSearchParams(), now = Date.now()) {
  const b = ensureBiomas(state, now);
  const biomaF = cleanStr(params.get('bioma'), 40);
  const ufF = cleanStr(params.get('uf'), 10).toUpperCase();
  const terraF = cleanStr(params.get('terraId'), 80);
  const orgF = cleanStr(params.get('organizacaoId'), 80);
  const reinoF = cleanStr(params.get('reino'), 16);
  const q = cleanStr(params.get('q'), 80).toLowerCase();

  const isStaff = me?.id && (['admin', 'moderator'].includes(roleOf(me)) || getGuardiaoRole(state, me).isGeneralAdmin);
  const mine = me?.id ? `id:${me.id}` : '';
  const myPovo = me?.id ? getGuardiaoRole(state, me).povoId : '';

  const visible = b.especies.filter(e => {
    if (e.status === 'rejeitado' && !isStaff && e.autor_key !== mine) return false;
    if (e.status === 'pendente' && !isStaff && e.autor_key !== mine && (!myPovo || e.povoId !== myPovo)) return false;
    if (biomaF && e.bioma !== biomaF) return false;
    if (ufF && String(e.uf || '').toUpperCase() !== ufF) return false;
    if (terraF && e.terraId !== terraF) return false;
    if (orgF && e.organizacaoId !== orgF) return false;
    if (reinoF && e.reino !== reinoF) return false;
    if (q && !`${e.nomePopular} ${e.nomeCientifico} ${e.categoria} ${e.municipio} ${e.habitat}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return {
    biomas: BIOMAS_CATALOGO,
    conservacaoOpcoes: Object.entries(CONSERVACAO_MAP).map(([id, v]) => ({ id, ...v })),
    diagnosticoOpcoes: Object.entries(DIAGNOSTICO_MAP).map(([id, v]) => ({ id, ...v })),
    fontesOficiais: FONTES_OFICIAIS,
    especies: visible.map(e => projectEspecie(state, me, e)),
    indicadores: biomasIndicadores(state, { bioma: biomaF, uf: ufF, terraId: terraF }, now),
    cruzamento: biomasCruzamento(state, { bioma: biomaF, terraId: terraF }, me, now),
  };
}

function sanitizeBiomasImagens(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const x of list.slice(0, 5)) {
    const raw = typeof x === 'string' ? x.trim() : String(x?.data || '').trim();
    if (!raw || raw.length > 1_400_000) continue;
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(raw) || /^\/[A-Za-z0-9_./-]+$/.test(raw)) {
      out.push(raw);
    }
  }
  return out;
}

function sanitizeBiomasAudio(aud) {
  if (!aud || typeof aud !== 'object') return null;
  const data = String(aud.data || '').trim();
  if (!data || data.length > 2_400_000) return null;
  if (!/^data:audio\/[A-Za-z0-9.+-]+(?:;[^,]*)?;base64,[A-Za-z0-9+/=]+$/i.test(data)) return null;
  return {
    name: cleanStr(aud.name, 120) || 'audio-biomas.webm',
    type: cleanStr(aud.type, 60) || 'audio/webm',
    data,
  };
}

function sanitizeBiomasArquivos(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const f of list.slice(0, 4)) {
    if (!f || typeof f !== 'object') continue;
    const data = String(f.data || '').trim();
    if (!data || data.length > 2_400_000) continue;
    if (!/^data:[A-Za-z0-9.+/-]+(?:;[^,]*)?;base64,[A-Za-z0-9+/=]+$/i.test(data)) continue;
    out.push({
      name: cleanStr(f.name, 120) || 'anexo',
      type: cleanStr(f.type, 80) || 'application/octet-stream',
      size: Math.max(0, Math.min(Number(f.size) || 0, 10_000_000)),
      data,
    });
  }
  return out;
}

export function biomasAction(state, me, body, now = Date.now()) {
  if (!me?.id) fail(401, 'Entre na sua conta para registrar no módulo BIOMAS.');
  const b = ensureBiomas(state, now);
  const mine = `id:${me.id}`;
  const r = getGuardiaoRole(state, me);
  const isStaff = ['admin', 'moderator'].includes(roleOf(me)) || r.isGeneralAdmin;

  if (body.action === 'biomas_especie_create') {
    const reino = body.reino === 'flora' ? 'flora' : 'fauna';
    const nomePopular = cleanStr(body.nomePopular, 120);
    if (nomePopular.length < 2) fail(400, 'Informe o nome popular da espécie.');
    const lat = Number(body.latitude);
    const lng = Number(body.longitude);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    const bioma = VALID_BIOMAS.has(body.bioma) ? body.bioma : (hasCoords ? detectarBioma(lat, lng) : 'amazonia');
    const conservacao = VALID_CONSERVACAO.has(body.conservacao) ? body.conservacao : 'nativa';
    let diagnostico = VALID_DIAGNOSTICO.has(body.diagnostico) ? body.diagnostico : 'presenca_confirmada';
    // Regra §6: ausência de observações não vira extinção/desaparecimento comprovado automaticamente.
    if (diagnostico === 'desaparecimento_comprovado' && !isStaff && !cleanStr(body.fonte, 160)) {
      diagnostico = 'ausencia_recente';
    }
    const item = {
      id: 'bio-' + randomUUID(),
      reino,
      nomePopular,
      nomeCientifico: cleanStr(body.nomeCientifico, 140),
      categoria: cleanStr(body.categoria, 60) || (reino === 'fauna' ? 'Animal silvestre' : 'Planta / Árvore'),
      bioma,
      uf: cleanStr(body.uf, 4).toUpperCase(),
      municipio: cleanStr(body.municipio, 100),
      terraId: cleanStr(body.terraId, 80),
      povoId: cleanStr(body.povoId, 80) || r.povoId || '',
      organizacaoId: cleanStr(body.organizacaoId, 80) || r.gestor?.organizacaoId || '',
      habitat: cleanStr(body.habitat, 280),
      alimentacao: cleanStr(body.alimentacao, 200),
      comportamento: cleanStr(body.comportamento, 240),
      utilidadeEcologica: cleanStr(body.utilidadeEcologica, 280),
      medicinal: !!body.medicinal,
      conhecimentoTradicionalProtegido: !!body.conhecimentoTradicionalProtegido,
      frutasSementes: cleanStr(body.frutasSementes, 200),
      conservacao,
      diagnostico,
      fonte: cleanStr(body.fonte, 180) || 'Registro comunitário · Guardião da Floresta',
      licenca: cleanStr(body.licenca, 80) || (body.conhecimentoTradicionalProtegido ? 'Restrito à Comunidade (Soberania Indígena)' : 'Uso Comunitário Etnias'),
      latitude: hasCoords ? Number(lat.toFixed(5)) : null,
      longitude: hasCoords ? Number(lng.toFixed(5)) : null,
      imagens: sanitizeBiomasImagens(body.imagens),
      audio: sanitizeBiomasAudio(body.audio),
      arquivos: sanitizeBiomasArquivos(body.arquivos),
      videoId: cleanStr(body.videoId, 80),
      status: isStaff ? 'aprovado' : 'pendente',
      autor_key: mine,
      autor_nome: me.name || 'Guardião',
      createdAt: now,
      dataUltimoRegistro: now,
      historicoObservacoes: [
        { id: 'obs-' + randomUUID(), data: now, autor_nome: me.name || 'Guardião', nota: 'Registro inicial catalogado no BIOMAS.', diagnostico }
      ],
    };
    b.especies.unshift(item);
    b.auditoria.unshift({ at: now, actor: mine, action: 'create', id: item.id, nome: item.nomePopular });
    if (b.auditoria.length > 200) b.auditoria.length = 200;
    return { ok: true, especie: projectEspecie(state, me, item), biomas: biomasView(state, me, new URLSearchParams(), now) };
  }

  if (body.action === 'biomas_observacao_add') {
    const esp = b.especies.find(x => x.id === body.especieId);
    if (!esp) fail(404, 'Espécie não encontrada no inventário BIOMAS.');
    const nota = cleanStr(body.nota, 500);
    if (nota.length < 3) fail(400, 'Descreva brevemente a observação ou avistamento.');
    const diag = VALID_DIAGNOSTICO.has(body.diagnostico) ? body.diagnostico : 'presenca_confirmada';
    esp.historicoObservacoes ||= [];
    esp.historicoObservacoes.unshift({
      id: 'obs-' + randomUUID(),
      data: now,
      autor_key: mine,
      autor_nome: me.name || 'Guardião',
      nota,
      diagnostico: diag,
    });
    if (esp.historicoObservacoes.length > 50) esp.historicoObservacoes.length = 50;
    esp.dataUltimoRegistro = now;
    if (diag === 'presenca_confirmada') esp.diagnostico = 'presenca_confirmada';
    b.auditoria.unshift({ at: now, actor: mine, action: 'observacao', id: esp.id, nome: esp.nomePopular });
    return { ok: true, especie: projectEspecie(state, me, esp), biomas: biomasView(state, me, new URLSearchParams(), now) };
  }

  if (body.action === 'biomas_especie_status') {
    const esp = b.especies.find(x => x.id === body.id);
    if (!esp) fail(404, 'Espécie não encontrada.');
    const canMod = isStaff || (r.isActive && r.povoId && esp.povoId && r.povoId === esp.povoId);
    if (!canMod) fail(403, 'Apenas administradores ou lideranças do território podem validar registros do BIOMAS.');
    if (!['aprovado', 'rejeitado', 'pendente'].includes(body.status)) fail(400, 'Status inválido.');
    esp.status = body.status;
    b.auditoria.unshift({ at: now, actor: mine, action: `status:${body.status}`, id: esp.id, nome: esp.nomePopular });
    return { ok: true, biomas: biomasView(state, me, new URLSearchParams(), now) };
  }

  if (body.action === 'biomas_especie_delete') {
    const idx = b.especies.findIndex(x => x.id === body.id);
    if (idx < 0) fail(404, 'Espécie não encontrada.');
    const esp = b.especies[idx];
    if (!isStaff && esp.autor_key !== mine) fail(403, 'Sem permissão para remover este registro.');
    b.especies.splice(idx, 1);
    b.auditoria.unshift({ at: now, actor: mine, action: 'delete', id: esp.id, nome: esp.nomePopular });
    return { ok: true, biomas: biomasView(state, me, new URLSearchParams(), now) };
  }

  if (body.action === 'biomas_fonte_vincular') {
    const esp = b.especies.find(x => x.id === body.id);
    if (!esp) fail(404, 'Espécie não encontrada.');
    const canMod = isStaff || (r.isActive && r.povoId && esp.povoId && r.povoId === esp.povoId);
    if (!canMod) fail(403, 'Apenas administradores ou lideranças do território podem vincular fontes oficiais.');
    const fonte = cleanStr(body.fonte, 180);
    if (fonte.length < 3) fail(400, 'Informe o nome da fonte oficial (ex.: ICMBio, SiBBr, IBGE).');
    const fonteUrl = cleanStr(body.fonteUrl, 300);
    if (fonteUrl && !/^https:\/\//i.test(fonteUrl)) fail(400, 'O link oficial deve começar com https://');
    esp.fonte = fonte;
    if (fonteUrl) esp.fonteUrl = fonteUrl;
    if (body.licenca) esp.licenca = cleanStr(body.licenca, 80);
    esp.verificadoFonteOficial = true;
    b.auditoria.unshift({ at: now, actor: mine, action: 'fonte_oficial', id: esp.id, nome: esp.nomePopular, fonte });
    return { ok: true, especie: projectEspecie(state, me, esp), biomas: biomasView(state, me, new URLSearchParams(), now) };
  }

  if (body.action === 'biomas_ia_sugerir') {
    return sugerirEspeciesIA(state, body, now);
  }

  fail(400, 'Ação BIOMAS desconhecida.');
}
