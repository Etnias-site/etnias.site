import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BIOMAS_CATALOGO,
  detectarBioma,
  biomasView,
  biomasAction,
  biomasIndicadores,
} from '../../preview/server/biomas.mjs';

const admin = { id: 'adm-1', name: 'Admin Etnias', role: 'admin' };
const user = { id: 'usr-2', name: 'Guardião Kuaray' };
const publico = { id: 'pub-3', name: 'Visitante' };

function makeState() {
  return {
    accounts: [admin, user, publico],
    guardiao: {
      terras: [{ id: 'ti-1', nome: 'TI Turiwara', status_aprovacao: 'aprovada' }],
      denuncias: [{ id: 'den-1', tipo: 'desmatamento', latitude: -3.2, longitude: -60.1, status: 'verificado', terraId: 'ti-1' }],
      vegetacao: [{ id: 'veg-1', nome: 'Açaizeiro', latitude: -3.1, longitude: -60.0, status: 'aprovado', descricao: 'Área de reflorestamento' }],
    },
  };
}

test('BIOMAS: 6 biomas brasileiros + detecção geográfica automática', () => {
  const ids = BIOMAS_CATALOGO.map(b => b.id);
  for (const req of ['amazonia', 'cerrado', 'mata_atlantica', 'caatinga', 'pantanal', 'pampa']) {
    assert.ok(ids.includes(req), `bioma ${req} presente`);
  }
  assert.equal(detectarBioma(-3.12, -60.02), 'amazonia');
  assert.equal(detectarBioma(-19.01, -57.65), 'pantanal');
  assert.equal(detectarBioma(-30.5, -53.5), 'pampa');
  assert.equal(detectarBioma(-8.5, -39.5), 'caatinga');
});

test('BIOMAS: cadastro, proteção de coordenadas sensíveis, avistamento e aprovação', () => {
  const state = makeState();
  const created = biomasAction(state, user, {
    action: 'biomas_especie_create',
    reino: 'fauna',
    nomePopular: 'Gavião-real',
    nomeCientifico: 'Harpia harpyja',
    conservacao: 'ameacada',
    diagnostico: 'desaparecimento_comprovado', // sem fonte/staff -> não vira extinção automática
    latitude: -3.12345,
    longitude: -60.12345,
    uf: 'AM',
    conhecimentoTradicionalProtegido: true,
    imagens: ['data:image/jpeg;base64,/9j/4AAQSkZJRg==', 'javascript:alert(1)'],
    audio: { name: 'canto.webm', type: 'audio/webm', data: 'data:audio/webm;base64,GkXfo59ChoEB' },
    arquivos: [{ name: 'relatorio.pdf', type: 'application/pdf', size: 1024, data: 'data:application/pdf;base64,JVBERi0xLjQ=' }],
  });

  assert.equal(created.especie.status, 'pendente');
  assert.equal(created.especie.bioma, 'amazonia');
  assert.equal(created.especie.diagnostico, 'ausencia_recente');
  assert.equal(created.especie.imagens.length, 1);
  assert.equal(created.especie.audio?.name, 'canto.webm');
  assert.equal(created.especie.arquivos.length, 1);

  // Admin aprova o registro
  biomasAction(state, admin, { action: 'biomas_especie_status', id: created.especie.id, status: 'aprovado' });

  // Público vê coordenada arredondada (~10 km) e flag coordenadaProtegida
  const pubView = biomasView(state, publico);
  const pubItem = pubView.especies.find(e => e.id === created.especie.id);
  assert.ok(pubItem);
  assert.equal(pubItem.coordenadaProtegida, true);
  assert.notEqual(pubItem.latitude, -3.12345);
  assert.equal(pubItem.conhecimentoTradicionalProtegido, true);

  // Admin vê coordenada exata
  const admView = biomasView(state, admin);
  const admItem = admView.especies.find(e => e.id === created.especie.id);
  assert.equal(admItem.coordenadaProtegida, false);
  assert.equal(admItem.latitude, -3.12345);

  // Novo avistamento confirma presença
  const obs = biomasAction(state, user, {
    action: 'biomas_observacao_add',
    especieId: created.especie.id,
    nota: 'Avistado próximo à copa de castanheira.',
    diagnostico: 'presenca_confirmada',
  });
  assert.equal(obs.especie.diagnostico, 'presenca_confirmada');
  assert.equal(obs.especie.historicoObservacoes.length, 2);
});

test('BIOMAS §11: Painel de Indicadores Ambientais retorna todos os KPIs', () => {
  const state = makeState();
  const ind = biomasIndicadores(state, {});
  assert.ok(ind.totalEspeciesCatalogadas >= 6);
  assert.ok(ind.animaisRegistrados >= 3);
  assert.ok(ind.plantasCatalogadas >= 4); // 3 seeds flora + 1 vegetacao campo
  assert.ok(ind.especiesAmeacadas >= 4);
  assert.ok(ind.especiesInvasoras >= 1);
  assert.ok(ind.especiesSemObservacoesRecentes >= 1);
  assert.equal(ind.areasDegradadas, 1);
  assert.equal(ind.areasPreservadas, 1);
  assert.ok(ind.areasEmRecuperacao >= 1);
  assert.ok(ind.atualizadoEm > 0);
  assert.match(ind.coberturaNota, /extinção/i);
});
