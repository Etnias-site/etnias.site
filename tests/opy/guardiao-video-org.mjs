import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureGuardiaoState,
  guardiaoAction,
  guardiaoAdminAction,
  guardiaoMedia,
  guardiaoView
} from '../../preview/server/guardiao.mjs';
import { ensureBiomas, biomasAction, biomasView } from '../../preview/server/biomas.mjs';
import { ensureOrganization, orgAdminView, orgAction } from '../../preview/server/organization.mjs';

function makeState() {
  const state = {
    accounts: [
      { id: 'u-admin', name: 'Admin Etnias', username: 'admin_etnias', email: 'admin@etnias.site', role: 'admin', status: 'active' },
      { id: 'u-1', name: 'Raoni Silva', username: 'raoni_silva', email: 'raoni@etnias.site', role: 'user', status: 'active' },
      { id: 'u-2', name: 'Iara Costa', username: 'iara_costa', email: 'iara@etnias.site', role: 'user', status: 'active' }
    ],
    media: {
      'vid-den-1': { id: 'vid-den-1', type: 'video/mp4', kind: 'video', status: 'ready', file: 'vid-den-1.mp4', size: 12000 },
      'vid-ponto-1': { id: 'vid-ponto-1', type: 'video/mp4', kind: 'video', status: 'ready', file: 'vid-ponto-1.mp4', size: 9000 },
      'vid-trilha-1': { id: 'vid-trilha-1', type: 'video/mp4', kind: 'video', status: 'ready', file: 'vid-trilha-1.mp4', size: 8000 },
      'vid-veg-1': { id: 'vid-veg-1', type: 'video/mp4', kind: 'video', status: 'ready', file: 'vid-veg-1.mp4', size: 7000 },
      'vid-bio-1': { id: 'vid-bio-1', type: 'video/mp4', kind: 'video', status: 'ready', file: 'vid-bio-1.mp4', size: 6000 }
    },
    posts: [],
    notifications: []
  };
  ensureGuardiaoState(state);
  ensureBiomas(state);
  ensureOrganization(state);
  return state;
}

describe('Guardião da Floresta — vídeo otimizado em todas as abas', () => {
  it('armazena, projeta e protege vídeo em denúncia, ponto, trilha, vegetação e BIOMAS', () => {
    const state = makeState();
    const admin = state.accounts[0];
    const u1 = state.accounts[1];
    const u2 = state.accounts[2];
    const env = { OPY_ADMIN_ACCOUNTS: 'admin_etnias' };

    // 1. Denúncia com vídeo (pendente: privado ao autor e admin)
    const dRes = guardiaoAction(state, u1, {
      action: 'guardiao_denuncia_create',
      tipo: 'queimada',
      descricao: 'Foco de queimada registrado em vídeo próximo à mata.',
      latitude: -3.12,
      longitude: -60.02,
      anonimo: true
    }, { imageIds: [], audioId: '', videoId: 'vid-den-1' }, env);
    const dId = dRes.denuncia?.id;
    assert.ok(dId);

    const viewAuthor = guardiaoView(state, u1, env);
    const pendingDen = viewAuthor.myPending.find(d => d.id === dId);
    assert.equal(pendingDen?.video, '/api/media?id=vid-den-1');

    assert.ok(guardiaoMedia(state, u1, 'vid-den-1'), 'Autor deve acessar o vídeo da própria denúncia pendente');
    assert.ok(guardiaoMedia(state, admin, 'vid-den-1'), 'Admin deve acessar o vídeo da denúncia pendente');
    assert.equal(guardiaoMedia(state, u2, 'vid-den-1'), null, 'Outro usuário não deve acessar vídeo de denúncia pendente');

    // Aprovar denúncia libera o vídeo
    state.guardiao.denuncias.find(d => d.id === dId).status = 'aprovado';
    assert.ok(guardiaoMedia(state, u2, 'vid-den-1'), 'Denúncia aprovada libera o vídeo');

    // Editar denúncia no painel admin: corrigir texto/comunidade e anexar novas imagens
    state.media['img-edit-1'] = { id: 'img-edit-1', type: 'image/jpeg', kind: 'image', status: 'ready', file: 'img-edit-1.jpg', size: 2048 };
    const editRes = guardiaoAdminAction(state, admin, {
      action: 'guardiao_admin_denuncia_edit',
      id: dId,
      comunidade: 'Oeiras do Pará (PA)',
      descricao: 'Queimada confirmada e atualizada pela curadoria.'
    }, env, Date.now(), { imageIds: ['img-edit-1'], videoId: '' });
    assert.equal(editRes.denuncia.comunidade, 'Oeiras do Pará (PA)');
    assert.ok(editRes.denuncia.imagens.includes('/api/media?id=img-edit-1'));

    // 2. Ponto de interesse com vídeo
    const pRes = guardiaoAction(state, u1, {
      action: 'guardiao_ponto_create',
      nome: 'Nascente do Igarapé',
      categoria: 'nascente',
      latitude: -3.15,
      longitude: -60.05
    }, { imageIds: [], audioId: '', videoId: 'vid-ponto-1' }, env);
    assert.ok(pRes.pontoId);
    const vPonto = guardiaoView(state, u1, env).pontos.find(p => p.id === pRes.pontoId);
    assert.equal(vPonto?.video, '/api/media?id=vid-ponto-1');
    assert.ok(guardiaoMedia(state, u1, 'vid-ponto-1'));

    // 3. Trilha GPS com vídeo
    const tRes = guardiaoAction(state, u1, {
      action: 'guardiao_trilha_create',
      nome: 'Trilha da Castanheira',
      pontos: [{ lat: -3.1, lng: -60.0 }, { lat: -3.11, lng: -60.01 }]
    }, { imageIds: [], audioId: '', videoId: 'vid-trilha-1' }, env);
    assert.ok(tRes.trilhaId);
    const vTrilha = guardiaoView(state, u1, env).trilhas.find(t => t.id === tRes.trilhaId);
    assert.equal(vTrilha?.video, '/api/media?id=vid-trilha-1');
    assert.ok(guardiaoMedia(state, u1, 'vid-trilha-1'));

    // 4. Vegetação & Árvores com vídeo
    const vgRes = guardiaoAction(state, u1, {
      action: 'guardiao_vegetacao_create',
      tipo: 'arvore',
      nome: 'Samaúma Centenária',
      latitude: -3.18,
      longitude: -60.08
    }, { imageIds: [], audioId: '', videoId: 'vid-veg-1' }, env);
    assert.ok(vgRes.vegetacaoId);
    const vVeg = guardiaoView(state, u1, env).vegetacao.find(v => v.id === vgRes.vegetacaoId);
    assert.equal(vVeg?.video, '/api/media?id=vid-veg-1');
    assert.ok(guardiaoMedia(state, u1, 'vid-veg-1'));

    // 5. BIOMAS — Espécie com vídeo
    const bRes = biomasAction(state, u1, {
      action: 'biomas_especie_create',
      reino: 'fauna',
      nomePopular: 'Onça-pintada',
      bioma: 'amazonia',
      videoId: 'vid-bio-1'
    });
    const bId = bRes.especie?.id || bRes.id;
    assert.ok(bId);
    const bView = biomasView(state, u1);
    const bEsp = bView.especies.find(e => e.id === bId);
    assert.equal(bEsp?.video, '/api/media?id=vid-bio-1');
    assert.ok(guardiaoMedia(state, u1, 'vid-bio-1'));
  });
});

describe('Organização Etnias — vínculo de contas por ID, @usuário ou e-mail', () => {
  it('lista candidateAccounts no orgAdminView e resolve @username e email no org_member_save', () => {
    const state = makeState();
    const admin = state.accounts[0];
    const env = { OPY_ADMIN_ACCOUNTS: 'admin_etnias' };

    const view = orgAdminView(state, admin, env);
    assert.ok(Array.isArray(view.candidateAccounts), 'candidateAccounts deve estar presente');
    assert.equal(view.candidateAccounts.length, 3);

    // Salvar por @username
    orgAction(state, admin, {
      action: 'org_member_save',
      fullName: 'Raoni Silva',
      orgAccessLevel: 'parceiro_fotografos',
      accountId: '@raoni_silva'
    }, env);
    const m1 = state.organization.members.find(m => m.fullName === 'Raoni Silva');
    assert.equal(m1?.accountId, 'u-1');

    // Salvar por e-mail
    orgAction(state, admin, {
      action: 'org_member_save',
      fullName: 'Iara Costa',
      orgAccessLevel: 'member',
      accountId: 'iara@etnias.site'
    }, env);
    const m2 = state.organization.members.find(m => m.fullName === 'Iara Costa');
    assert.equal(m2?.accountId, 'u-2');
  });
});
