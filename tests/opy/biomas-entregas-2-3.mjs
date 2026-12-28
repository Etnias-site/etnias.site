import test from 'node:test';
import assert from 'node:assert/strict';
import {
  biomasView,
  biomasAction,
  biomasCruzamento,
  sugerirEspeciesIA,
  FONTES_OFICIAIS,
} from '../../preview/server/biomas.mjs';

test('BIOMAS Entrega 2: cruzamento automático de denúncia com espécies sensíveis e proteção de coordenadas', () => {
  const state = {
    guardiao: {
      denuncias: [
        {
          id: 'den-1',
          tipo: 'desmatamento',
          titulo: 'Desmatamento ilegal próximo a castanhal',
          latitude: -4.25,
          longitude: -55.95,
          status: 'aprovado',
          createdAt: 1000,
        },
      ],
      terras: [],
      vegetacao: [],
    },
  };

  const visitorView = biomasView(state, null, new URLSearchParams(), 2000);
  assert.ok(Array.isArray(visitorView.fontesOficiais) && visitorView.fontesOficiais.length >= 6);
  assert.equal(FONTES_OFICIAIS[0].id, 'icmbio');
  assert.ok(visitorView.cruzamento.resumo.totalAlertas >= 1);
  assert.equal(visitorView.cruzamento.resumo.riscoAlto, 1);

  const alerta = visitorView.cruzamento.alertas[0];
  assert.equal(alerta.denunciaId, 'den-1');
  assert.equal(alerta.risco, 'alto');
  const castanheira = alerta.especies.find(e => e.nomePopular.includes('Castanheira'));
  assert.ok(castanheira, 'Castanheira próxima (~4 km) deve aparecer no cruzamento');
  assert.equal(castanheira.sensivel, true);
  // Para visitante sem permissão, distância de espécie sensível não expõe localização exata
  assert.ok(castanheira.motivo.includes('protegida'));

  // Para admin, distância real aparece
  const admin = { id: 'adm-1', name: 'Admin', role: 'admin' };
  const adminCruz = biomasCruzamento(state, {}, admin, 2000);
  const castAdm = adminCruz.alertas[0].especies.find(e => e.nomePopular.includes('Castanheira'));
  assert.ok(castAdm.distanciaKm < 10);
});

test('BIOMAS Entrega 2: vincular fonte oficial exige permissão e registra auditoria', () => {
  const state = {};
  const comum = { id: 'u-1', name: 'Visitante', role: 'member' };
  const admin = { id: 'adm-1', name: 'Admin', role: 'admin' };
  biomasView(state, admin);

  assert.throws(
    () => biomasAction(state, comum, { action: 'biomas_fonte_vincular', id: 'bio-seed-onca', fonte: 'ICMBio 2026' }),
    err => err.status === 403
  );

  const res = biomasAction(state, admin, {
    action: 'biomas_fonte_vincular',
    id: 'bio-seed-onca',
    fonte: 'ICMBio · SALVE 2026',
    fonteUrl: 'https://salve.icmbio.gov.br/',
    licenca: 'CC BY 4.0',
  });
  assert.equal(res.ok, true);
  assert.equal(res.especie.verificadoFonteOficial, true);
  assert.equal(res.especie.linksOficiais[0].id, 'verificada');
  assert.ok(state.biomas.auditoria.some(a => a.action === 'fonte_oficial' && a.id === 'bio-seed-onca'));
});

test('BIOMAS Entrega 3: sugestão auxiliar IA exige validação humana e bloqueia conhecimento tradicional protegido', () => {
  const state = {};
  const member = { id: 'u-2', name: 'Guardiã', role: 'member' };
  biomasView(state, member);
  const countBefore = state.biomas.especies.length;

  // Bloqueio absoluto para conhecimento tradicional protegido
  assert.throws(
    () => biomasAction(state, member, {
      action: 'biomas_ia_sugerir',
      bioma: 'amazonia',
      pistas: 'planta medicinal sagrada',
      conhecimentoTradicionalProtegido: true,
    }),
    err => err.status === 400
  );

  // Triagem auxiliar normal
  const res = sugerirEspeciesIA(state, {
    reino: 'fauna',
    bioma: 'pantanal',
    pistas: 'ave azul grande palmeira',
    imagens: ['data:image/png;base64,iVBORw0KGgo='],
  });
  assert.equal(res.ok, true);
  assert.equal(res.validacaoHumanaObrigatoria, true);
  assert.equal(res.statusSugerido, 'pendente');
  assert.ok(res.sugestoes.length >= 1 && res.sugestoes.length <= 3);
  assert.equal(res.sugestoes[0].nomePopular, 'Arara-azul-grande');
  // Nunca grava automaticamente no inventário
  assert.equal(state.biomas.especies.length, countBefore);
});
