import test from 'node:test';
import assert from 'node:assert/strict';
import {
  guardiaoAction,
  guardiaoAdminAction,
  guardiaoAdminView,
  getGuardiaoRole,
} from '../../preview/server/guardiao.mjs';
import { biomasAction, biomasView } from '../../preview/server/biomas.mjs';
import {
  INSTITUCIONAL_CATEGORIAS,
  FUNCOES_GUARDIAO,
} from '../../preview/server/guardiao-institucional.mjs';

function makeState() {
  return {
    accounts: [
      { id: 'adm-1', name: 'Admin Geral', username: 'admin', role: 'admin' },
      { id: 'u-rep', name: 'Maria Quilombola', username: 'maria_q' },
      { id: 'u-amb', name: 'João Ambiental', username: 'joao_amb' },
      { id: 'u-obs', name: 'Pedro Observador', username: 'pedro_obs' },
      { id: 'u-aud', name: 'Clara Auditora', username: 'clara_aud' },
    ],
  };
}

test('Guardião v2.0: 9 categorias institucionais, 9 funções e vínculo associação-comunidade sem transferir autoridade', () => {
  assert.equal(INSTITUCIONAL_CATEGORIAS.length, 9);
  assert.equal(FUNCOES_GUARDIAO.length, 9);

  const state = makeState();
  const admin = state.accounts[0];

  // Cadastra comunidade quilombola sem CNPJ/estatuto
  const rCom = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_org_save',
    nome: 'Comunidade Quilombola do Arari',
    categoria: 'comunidade_quilombola',
    uf: 'PA',
    municipio: 'Soure',
    regiao: 'Ilha do Marajó',
    representanteUserId: 'u-rep',
    representanteNome: 'Maria Quilombola',
    formaRepresentacao: 'Assembleia comunitária',
  });
  assert.equal(rCom.ok, true);
  assert.equal(rCom.organizacao.categoria, 'comunidade_quilombola');
  assert.equal(rCom.organizacao.statusAutorizacao, 'ativa');

  // Cadastra associação quilombola independente
  const rAssoc = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_org_save',
    nome: 'Associação Quilombola do Marajó',
    categoria: 'associacao_quilombola',
    uf: 'PA',
    municipio: 'Salvaterra',
  });
  assert.equal(rAssoc.ok, true);

  // Vincula comunidade à associação sem transferência automática de autoridade
  const rLink = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_org_vincular',
    comunidadeId: rCom.organizacao.id,
    associacaoId: rAssoc.organizacao.id,
  });
  assert.ok(rLink.organizacao.associacaoIds.includes(rAssoc.organizacao.id));
  const linkAudit = state.guardiao.audit.find(a => a.action === 'org_link_associacao');
  assert.equal(linkAudit?.depois?.autoridadeTransferida, false);
});

test('Guardião v2.0: múltiplas funções, vínculo quilombola sem povo indígena, Observador/Auditor somente leitura e suspensão imediata', () => {
  const state = makeState();
  const admin = state.accounts[0];

  const rCom = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_org_save',
    nome: 'Comunidade Quilombola Salvaterra',
    categoria: 'comunidade_quilombola',
    uf: 'PA',
    municipio: 'Salvaterra',
  });

  // Agente Ambiental + Moderador Territorial vinculado à comunidade quilombola
  const rAmb = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_gestor_save',
    userId: 'u-amb',
    nomeCompleto: 'João Ambiental',
    funcao: 'agente_ambiental',
    funcoes: ['agente_ambiental', 'moderador_territorial'],
    organizacaoId: rCom.organizacao.id,
    areaResponsabilidade: 'Ilha do Marajó · Setor Leste',
  });
  assert.deepEqual(rAmb.gestor.funcoes, ['agente_ambiental', 'moderador_territorial']);
  assert.equal(rAmb.gestor.organizacaoId, rCom.organizacao.id);

  // Observador Territorial (somente leitura)
  guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_gestor_save',
    userId: 'u-obs',
    nomeCompleto: 'Pedro Observador',
    funcao: 'observador_territorial',
    organizacaoId: rCom.organizacao.id,
  });
  const obsRole = getGuardiaoRole(state, state.accounts[3]);
  assert.equal(obsRole.readOnly, true);
  assert.throws(
    () => guardiaoAdminAction(state, state.accounts[3], { action: 'guardiao_admin_org_save', nome: 'X', categoria: 'associacao_comunitaria' }),
    /somente leitura/i
  );

  // Auditor pode consultar auditoria mas não pode alterar registros
  guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_gestor_save',
    userId: 'u-aud',
    nomeCompleto: 'Clara Auditora',
    funcao: 'auditor',
    organizacaoId: rCom.organizacao.id,
  });
  const audView = guardiaoAdminView(state, state.accounts[4]);
  assert.equal(audView.canViewAudit, true);
  assert.equal(audView.readOnly, true);
  assert.throws(
    () => guardiaoAdminAction(state, state.accounts[4], { action: 'guardiao_admin_povo_save', nome: 'Teste', regiao: 'Norte' }),
    /somente leitura/i
  );

  // Suspensão bloqueia imediatamente
  guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_gestor_status',
    id: rAmb.gestor.id,
    status: 'suspenso',
    reason: 'Revisão de mandato',
  });
  const suspRole = getGuardiaoRole(state, state.accounts[2]);
  assert.equal(suspRole.isActive, false);
  assert.equal(guardiaoAdminView(state, state.accounts[2]), null);
});

test('Guardião v2.0 Entrega C: denúncia e BIOMAS vinculados a comunidade quilombola com isolamento entre comunidades', () => {
  const state = makeState();
  const admin = state.accounts[0];
  const rep = state.accounts[1];
  const outro = state.accounts[2];

  const comA = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_org_save',
    nome: 'Quilombo Arari',
    categoria: 'comunidade_quilombola',
    uf: 'PA',
    municipio: 'Soure',
  }).organizacao;

  const comB = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_org_save',
    nome: 'Quilombo Gurupá',
    categoria: 'comunidade_quilombola',
    uf: 'PA',
    municipio: 'Gurupá',
  }).organizacao;

  guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_gestor_save',
    userId: rep.id,
    nomeCompleto: rep.name,
    funcao: 'moderador_denuncias',
    organizacaoId: comA.id,
  });
  guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_gestor_save',
    userId: outro.id,
    nomeCompleto: outro.name,
    funcao: 'moderador_denuncias',
    organizacaoId: comB.id,
  });

  // Denúncia registrada por um morador e vinculada ao Quilombo Arari usando nova categoria degradacao_ambiental
  const den = guardiaoAction(state, state.accounts[3], {
    action: 'guardiao_denuncia_create',
    tipo: 'degradacao_ambiental',
    descricao: 'Descarte irregular próximo ao igarapé da comunidade quilombola.',
    latitude: -0.71,
    longitude: -48.52,
    organizacaoId: comA.id,
  });
  assert.equal(den.denuncia.organizacaoId, comA.id);
  assert.equal(den.denuncia.tipo, 'degradacao_ambiental');

  // Moderador do Quilombo Arari consegue colocar em análise
  const upd = guardiaoAdminAction(state, rep, {
    action: 'guardiao_admin_denuncia_status',
    id: den.denuncia.id,
    status: 'em_analise',
  });
  assert.equal(upd.denuncia.status, 'em_analise');

  // Moderador do Quilombo Gurupá NÃO pode mexer na denúncia do Quilombo Arari
  assert.throws(
    () => guardiaoAdminAction(state, outro, { action: 'guardiao_admin_denuncia_status', id: den.denuncia.id, status: 'rejeitado', reason: 'Teste' }),
    /não possui autorização/i
  );

  // Espécie no BIOMAS vinculada ao Quilombo Arari + filtro por organizacaoId
  const bio = biomasAction(state, admin, {
    action: 'biomas_especie_create',
    reino: 'fauna',
    nomePopular: 'Guaruba (Ararajuba)',
    bioma: 'amazonia',
    conservacao: 'ameacada',
    diagnostico: 'presenca_confirmada',
    uf: 'PA',
    organizacaoId: comA.id,
  });
  assert.equal(bio.especie.organizacaoId, comA.id);
  const filt = biomasView(state, admin, new URLSearchParams({ organizacaoId: comA.id }));
  assert.equal(filt.especies.length, 1);
  assert.equal(filt.especies[0].nomePopular, 'Guaruba (Ararajuba)');
});
