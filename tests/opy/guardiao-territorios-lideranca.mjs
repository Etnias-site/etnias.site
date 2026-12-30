import assert from 'node:assert/strict';
import { guardiaoAdminAction, guardiaoAdminView } from '../../preview/server/guardiao.mjs';

const admin = { id: 'adm-1', name: 'Admin Etnias', username: 'admin', role: 'admin' };
const liderUser = { id: 'lid-1', name: 'Cacique Novo', username: 'caciquenovo', role: 'member' };
const env = { OPY_ADMIN_IDS: 'adm-1' };
const state = {
  accounts: [admin, liderUser],
  guardiao: null,
  notifications: []
};

// 1. Admin cria território novo digitando o nome do povo sem selecionar povo_id no dropdown
const resTerraLivre = guardiaoAdminAction(state, admin, {
  action: 'guardiao_admin_terra_save',
  nome: 'TI Nova Floresta',
  povo: 'Povo Inédito Teste',
  povo_id: '',
  status_demarcacao: 'demarcada',
  coordenadas: [[-2.1, -48.1], [-2.1, -48.2], [-2.2, -48.15]]
}, Date.now(), env);
assert.ok(resTerraLivre.terra?.id, 'Território novo deve ser criado');
assert.equal(resTerraLivre.terra.povo_id, '');

// 2. Admin cria território novo digitando o nome de um povo já cadastrado (sem povo_id) -> vincula automaticamente
const viewBefore = guardiaoAdminView(state, admin, env);
const firstPovo = viewBefore.allPovos[0];
assert.ok(firstPovo, 'Deve haver ao menos um povo padrão');
const resTerraAuto = guardiaoAdminAction(state, admin, {
  action: 'guardiao_admin_terra_save',
  nome: 'TI Auto Vinculada',
  povo: firstPovo.nome.toLowerCase(),
  povo_id: '',
  status_demarcacao: 'demarcada',
  coordenadas: [[-3.1, -50.1], [-3.1, -50.2], [-3.2, -50.15]]
}, Date.now(), env);
assert.equal(resTerraAuto.terra.povo_id, firstPovo.id, 'povo_id deve ser vinculado automaticamente pelo nome do povo');

// 3. Ambos os territórios novos aparecem em allTerras e podem ser atribuídos a uma liderança pelo Admin Geral
const viewAfter = guardiaoAdminView(state, admin, env);
assert.ok(viewAfter.allTerras.some(t => t.id === resTerraLivre.terra.id), 'Território sem povo_id deve aparecer em allTerras');
assert.ok(viewAfter.allTerras.some(t => t.id === resTerraAuto.terra.id), 'Território auto-vinculado deve aparecer em allTerras');

const resGestor = guardiaoAdminAction(state, admin, {
  action: 'guardiao_admin_gestor_save',
  userQuery: '@caciquenovo',
  nomeCompleto: 'Cacique Novo',
  funcao: 'lideranca',
  povoId: firstPovo.id,
  territoriosIds: [resTerraLivre.terra.id, resTerraAuto.terra.id],
  status: 'ativo'
}, Date.now(), env);
assert.deepEqual(
  resGestor.gestor.territoriosIds,
  [resTerraLivre.terra.id, resTerraAuto.terra.id],
  'Admin Geral deve conseguir vincular qualquer território novo (com ou sem povo_id) à liderança'
);

console.log('OK guardiao-territorios-lideranca: territórios novos aparecem e vinculam na liderança.');
