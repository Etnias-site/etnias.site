import { randomUUID } from 'node:crypto';

export const INSTITUCIONAL_CATEGORIAS = [
  { id: 'povo_indigena', label: 'Povo indígena', grupo: 'povo' },
  { id: 'comunidade_indigena', label: 'Comunidade indígena', grupo: 'comunidade' },
  { id: 'comunidade_quilombola', label: 'Comunidade quilombola', grupo: 'comunidade' },
  { id: 'associacao_indigena', label: 'Associação indígena', grupo: 'associacao' },
  { id: 'associacao_quilombola', label: 'Associação quilombola', grupo: 'associacao' },
  { id: 'associacao_comunitaria', label: 'Associação comunitária', grupo: 'associacao' },
  { id: 'organizacao_territorial', label: 'Organização territorial', grupo: 'organizacao' },
  { id: 'organizacao_socioambiental', label: 'Organização socioambiental', grupo: 'organizacao' },
  { id: 'outra_organizacao', label: 'Outras organizações comunitárias autorizadas', grupo: 'organizacao' },
];

const VALID_CATEGORIAS = new Set(INSTITUCIONAL_CATEGORIAS.map(c => c.id));
const ASSOCIACAO_CATS = new Set(['associacao_indigena', 'associacao_quilombola', 'associacao_comunitaria']);

export const FUNCOES_GUARDIAO = [
  { id: 'admin_geral', label: 'Administrador Geral', desc: 'Administração técnica do Guardião (não representa autoridade territorial).', readOnly: false },
  { id: 'lideranca', label: 'Liderança do Povo ou Comunidade', desc: 'Acompanha denúncias, territórios e gerencia equipe da comunidade/povo.', readOnly: false },
  { id: 'coordenador_territorial', label: 'Coordenador Territorial', desc: 'Coordena moderadores, distribui atividades e acompanha ocorrências nos territórios autorizados.', readOnly: false },
  { id: 'moderador_territorial', label: 'Moderador Territorial', desc: 'Registra ocorrências ambientais/territoriais e acompanha denúncias no território autorizado.', readOnly: false },
  { id: 'moderador_denuncias', label: 'Moderador de Denúncias', desc: 'Analisa denúncias, solicita informações, encaminha e atualiza status.', readOnly: false },
  { id: 'agente_ambiental', label: 'Agente Ambiental', desc: 'Coleta dados de queimadas, desmatamento, fauna, flora e áreas degradadas.', readOnly: false },
  { id: 'agente_demarcacao', label: 'Agente de Demarcação', desc: 'Cria propostas de demarcação, atualiza limites geográficos e encaminha para validação.', readOnly: false },
  { id: 'observador_territorial', label: 'Observador Territorial', desc: 'Consulta mapas, ocorrências e relatórios autorizados (somente leitura).', readOnly: true },
  { id: 'auditor', label: 'Auditor', desc: 'Consulta histórico de auditoria, permissões e aprovações (somente leitura).', readOnly: true },
];

export const VALID_FUNCOES = new Set([...FUNCOES_GUARDIAO.map(f => f.id), 'moderador']);

const BASE_PERMS_FALSE = {
  // Denúncias (§8.1)
  visualizarDenuncias: false,
  analisarDenuncia: false,
  solicitarInfo: false,
  rejeitarDenuncia: false,
  encaminharDenuncia: false,
  verificarDenuncia: false,
  // Territorial (§8.2)
  visualizarMapas: true,
  registrarOcorrencias: false,
  demarcacaoPropria: false,
  editarDemarcacao: false,
  atualizarTerritorio: false,
  validarPropostas: false,
  // Ambiental (§8.3)
  registrarQueimadas: false,
  registrarDesmatamento: false,
  registrarGarimpo: false,
  registrarContaminacao: false,
  cadastrarFauna: false,
  cadastrarFlora: false,
  atualizarDadosAmbientais: false,
  // Administrativo (§8.4)
  cadastrarModeradores: false,
  editarPermissoes: false,
  suspenderUsuarios: false,
  consultarRelatorios: false,
  consultarAuditoria: false,
};

const ROLE_DEFAULTS = {
  admin_geral: Object.fromEntries(Object.keys(BASE_PERMS_FALSE).map(k => [k, true])),
  lideranca: {
    visualizarDenuncias: true, analisarDenuncia: true, solicitarInfo: true, rejeitarDenuncia: true, encaminharDenuncia: true, verificarDenuncia: true,
    visualizarMapas: true, registrarOcorrencias: true, demarcacaoPropria: true, editarDemarcacao: true, atualizarTerritorio: true, validarPropostas: true,
    registrarQueimadas: true, registrarDesmatamento: true, registrarGarimpo: true, registrarContaminacao: true, cadastrarFauna: true, cadastrarFlora: true, atualizarDadosAmbientais: true,
    cadastrarModeradores: true, editarPermissoes: true, suspenderUsuarios: true, consultarRelatorios: true, consultarAuditoria: false,
  },
  coordenador_territorial: {
    visualizarDenuncias: true, analisarDenuncia: true, solicitarInfo: true, rejeitarDenuncia: false, encaminharDenuncia: true, verificarDenuncia: true,
    visualizarMapas: true, registrarOcorrencias: true, demarcacaoPropria: false, editarDemarcacao: false, atualizarTerritorio: true, validarPropostas: false,
    registrarQueimadas: true, registrarDesmatamento: true, registrarGarimpo: true, registrarContaminacao: true, cadastrarFauna: true, cadastrarFlora: true, atualizarDadosAmbientais: true,
    cadastrarModeradores: false, editarPermissoes: false, suspenderUsuarios: false, consultarRelatorios: true, consultarAuditoria: false,
  },
  moderador_territorial: {
    visualizarDenuncias: true, analisarDenuncia: true, solicitarInfo: true, rejeitarDenuncia: false, encaminharDenuncia: true, verificarDenuncia: false,
    visualizarMapas: true, registrarOcorrencias: true, demarcacaoPropria: false, editarDemarcacao: false, atualizarTerritorio: true, validarPropostas: false,
    registrarQueimadas: true, registrarDesmatamento: true, registrarGarimpo: true, registrarContaminacao: true, cadastrarFauna: false, cadastrarFlora: false, atualizarDadosAmbientais: false,
    cadastrarModeradores: false, editarPermissoes: false, suspenderUsuarios: false, consultarRelatorios: false, consultarAuditoria: false,
  },
  moderador: {
    visualizarDenuncias: true, analisarDenuncia: true, solicitarInfo: true, rejeitarDenuncia: true, encaminharDenuncia: true, verificarDenuncia: true,
    visualizarMapas: true, registrarOcorrencias: true, demarcacaoPropria: false, editarDemarcacao: false, atualizarTerritorio: true, validarPropostas: false,
    registrarQueimadas: true, registrarDesmatamento: true, registrarGarimpo: true, registrarContaminacao: true, cadastrarFauna: false, cadastrarFlora: false, atualizarDadosAmbientais: false,
    cadastrarModeradores: false, editarPermissoes: false, suspenderUsuarios: false, consultarRelatorios: false, consultarAuditoria: false,
  },
  moderador_denuncias: {
    visualizarDenuncias: true, analisarDenuncia: true, solicitarInfo: true, rejeitarDenuncia: true, encaminharDenuncia: true, verificarDenuncia: true,
    visualizarMapas: true, registrarOcorrencias: false, demarcacaoPropria: false, editarDemarcacao: false, atualizarTerritorio: false, validarPropostas: false,
    registrarQueimadas: false, registrarDesmatamento: false, registrarGarimpo: false, registrarContaminacao: false, cadastrarFauna: false, cadastrarFlora: false, atualizarDadosAmbientais: false,
    cadastrarModeradores: false, editarPermissoes: false, suspenderUsuarios: false, consultarRelatorios: true, consultarAuditoria: false,
  },
  agente_ambiental: {
    visualizarDenuncias: false, analisarDenuncia: false, solicitarInfo: false, rejeitarDenuncia: false, encaminharDenuncia: true, verificarDenuncia: false,
    visualizarMapas: true, registrarOcorrencias: true, demarcacaoPropria: false, editarDemarcacao: false, atualizarTerritorio: false, validarPropostas: false,
    registrarQueimadas: true, registrarDesmatamento: true, registrarGarimpo: true, registrarContaminacao: true, cadastrarFauna: true, cadastrarFlora: true, atualizarDadosAmbientais: true,
    cadastrarModeradores: false, editarPermissoes: false, suspenderUsuarios: false, consultarRelatorios: false, consultarAuditoria: false,
  },
  agente_demarcacao: {
    visualizarDenuncias: false, analisarDenuncia: false, solicitarInfo: false, rejeitarDenuncia: false, encaminharDenuncia: false, verificarDenuncia: false,
    visualizarMapas: true, registrarOcorrencias: false, demarcacaoPropria: true, editarDemarcacao: true, atualizarTerritorio: true, validarPropostas: false,
    registrarQueimadas: false, registrarDesmatamento: false, registrarGarimpo: false, registrarContaminacao: false, cadastrarFauna: false, cadastrarFlora: false, atualizarDadosAmbientais: false,
    cadastrarModeradores: false, editarPermissoes: false, suspenderUsuarios: false, consultarRelatorios: false, consultarAuditoria: false,
  },
  observador_territorial: {
    ...BASE_PERMS_FALSE,
    visualizarDenuncias: true,
    visualizarMapas: true,
    consultarRelatorios: true,
  },
  auditor: {
    ...BASE_PERMS_FALSE,
    visualizarDenuncias: true,
    visualizarMapas: true,
    consultarRelatorios: true,
    consultarAuditoria: true,
  },
};

export function normalizeFuncoesList(funcao, funcoes) {
  const list = [];
  const push = f => {
    const k = String(f || '').trim();
    if (VALID_FUNCOES.has(k) && !list.includes(k)) list.push(k);
  };
  if (Array.isArray(funcoes)) funcoes.forEach(push);
  push(funcao);
  if (!list.length) list.push('moderador_territorial');
  return list;
}

export function isReadOnlyFuncoes(funcoes) {
  const list = normalizeFuncoesList(null, funcoes);
  return list.every(f => f === 'observador_territorial' || f === 'auditor');
}

export function defaultPermissoesParaFuncoes(funcoes, overrides = null) {
  const list = normalizeFuncoesList(null, funcoes);
  const out = { ...BASE_PERMS_FALSE };
  for (const f of list) {
    const def = ROLE_DEFAULTS[f];
    if (!def) continue;
    for (const k of Object.keys(out)) {
      if (def[k]) out[k] = true;
    }
  }
  if (overrides && typeof overrides === 'object' && !isReadOnlyFuncoes(list)) {
    for (const k of Object.keys(out)) {
      if (typeof overrides[k] === 'boolean') out[k] = overrides[k];
    }
  }
  return out;
}

function cleanStr(v, max = 200) {
  return String(v ?? '').trim().slice(0, max);
}

function fail(status, message) {
  const err = Error(message);
  err.status = status;
  throw err;
}

export function ensureInstitucionalState(guardiao) {
  if (!Array.isArray(guardiao.organizacoes)) guardiao.organizacoes = [];
  if (!Array.isArray(guardiao.autorizacoes)) guardiao.autorizacoes = [];
  return guardiao;
}

export const guardiaoInstitucionalActions = new Set([
  'guardiao_admin_org_save',
  'guardiao_admin_org_status',
  'guardiao_admin_org_vincular',
  'guardiao_admin_org_delete',
]);

function pushAudit(g, entry) {
  g.audit ||= [];
  g.audit.push(entry);
  if (g.audit.length > 1000) g.audit.splice(0, g.audit.length - 1000);
}

export function guardiaoInstitucionalAction(state, guardiao, actor, roleInfo, body, now = Date.now()) {
  ensureInstitucionalState(guardiao);
  const isGeneral = !!roleInfo.isGeneralAdmin;
  const canLead = roleInfo.isActive && (roleInfo.role === 'lideranca' || (roleInfo.funcoes || []).includes('lideranca'));
  const isRO = !!roleInfo.readOnly;
  if (isRO) fail(403, 'Seu perfil é somente leitura (Observador Territorial ou Auditor) e não pode alterar cadastros.');
  if (!isGeneral && !canLead) fail(403, 'Apenas o Administrador Geral ou Liderança autorizada pode gerenciar comunidades e organizações.');

  const actorKey = `id:${actor.id}`;
  const actorName = actor.name || 'Administrador';

  if (body.action === 'guardiao_admin_org_save') {
    const id = cleanStr(body.id, 80);
    const nome = cleanStr(body.nome, 160);
    if (nome.length < 2) fail(400, 'Informe o nome da comunidade ou organização.');
    const categoria = cleanStr(body.categoria, 40);
    if (!VALID_CATEGORIAS.has(categoria)) fail(400, 'Categoria institucional inválida.');

    const existing = id ? guardiao.organizacoes.find(o => o.id === id) : null;
    if (id && !existing) fail(404, 'Comunidade ou organização não encontrada.');
    if (!isGeneral && existing && existing.povoId && roleInfo.gestor?.povoId && existing.povoId !== roleInfo.gestor.povoId) {
      fail(403, 'Sem permissão para alterar cadastro institucional de outro povo ou comunidade.');
    }

    const repUserId = cleanStr(body.representanteUserId, 80);
    const repAcc = repUserId ? (state.accounts || []).find(a => a.id === repUserId) : null;
    if (repUserId && !repAcc) fail(404, 'Usuário representante não encontrado no Etnias.');

    const docs = Array.isArray(body.documentos)
      ? body.documentos.slice(0, 8).map(d => ({
        tipo: cleanStr(d?.tipo, 60) || 'Documento de comprovação',
        nome: cleanStr(d?.nome, 140),
        referencia: cleanStr(d?.referencia, 260),
        data: cleanStr(d?.data, 20) || new Date(now).toISOString().slice(0, 10),
      })).filter(d => d.nome)
      : (existing?.documentos || []);

    const lat = Number(body.latitude);
    const lng = Number(body.longitude);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    const territoriosIds = Array.isArray(body.territoriosIds)
      ? [...new Set(body.territoriosIds.map(x => cleanStr(x, 80)).filter(Boolean))].slice(0, 30)
      : (existing?.territoriosIds || []);
    const associacaoIds = Array.isArray(body.associacaoIds)
      ? [...new Set(body.associacaoIds.map(x => cleanStr(x, 80)).filter(idA => {
        const a = guardiao.organizacoes.find(o => o.id === idA);
        return a && ASSOCIACAO_CATS.has(a.categoria) && a.id !== id;
      }))].slice(0, 10)
      : (existing?.associacaoIds || []);

    const statusAutorizacao = ['ativa', 'pendente', 'suspensa', 'revogada'].includes(body.statusAutorizacao)
      ? body.statusAutorizacao
      : (existing?.statusAutorizacao || (isGeneral ? 'ativa' : 'pendente'));

    const povoId = isGeneral ? cleanStr(body.povoId, 80) : (roleInfo.gestor?.povoId || existing?.povoId || '');
    const antes = existing ? { nome: existing.nome, categoria: existing.categoria, statusAutorizacao: existing.statusAutorizacao, representanteUserId: existing.representanteUserId } : null;

    const record = {
      id: existing ? existing.id : 'org-' + randomUUID().slice(0, 12),
      nome,
      categoria,
      nomePublico: cleanStr(body.nomePublico, 160) || nome,
      uf: cleanStr(body.uf, 4).toUpperCase(),
      municipio: cleanStr(body.municipio, 120),
      localidade: cleanStr(body.localidade, 140),
      regiao: cleanStr(body.regiao, 120),
      descricao: cleanStr(body.descricao, 1500),
      representanteNome: cleanStr(body.representanteNome, 140) || repAcc?.name || '',
      representanteUserId: repAcc?.id || '',
      representanteUsername: repAcc?.username || '',
      representanteContato: cleanStr(body.representanteContato, 140),
      representanteFuncao: cleanStr(body.representanteFuncao, 100),
      formaRepresentacao: cleanStr(body.formaRepresentacao, 120),
      statusAutorizacao,
      documentos: docs,
      latitude: hasCoords ? Number(lat.toFixed(5)) : (existing?.latitude ?? null),
      longitude: hasCoords ? Number(lng.toFixed(5)) : (existing?.longitude ?? null),
      territoriosIds,
      comunidadesProximas: cleanStr(body.comunidadesProximas, 300),
      areasUsoComunitario: cleanStr(body.areasUsoComunitario, 300),
      povoId,
      associacaoIds,
      avisoNaoOficial: 'Cadastro comunitário/institucional — não representa reconhecimento oficial automático de propriedade ou limites.',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      createdBy: existing?.createdBy || actorKey,
    };

    if (existing) {
      const idx = guardiao.organizacoes.findIndex(o => o.id === existing.id);
      guardiao.organizacoes[idx] = record;
    } else {
      guardiao.organizacoes.unshift(record);
    }

    guardiao.autorizacoes.unshift({
      id: 'aut-' + randomUUID().slice(0, 10),
      at: now,
      by: actorKey,
      byName: actorName,
      alvoTipo: 'organizacao',
      alvoId: record.id,
      acao: existing ? 'atualizacao_cadastro' : 'novo_cadastro',
      status: record.statusAutorizacao,
      justificativa: cleanStr(body.justificativa, 300) || (existing ? 'Atualização de dados institucionais' : 'Cadastro inicial'),
    });
    if (guardiao.autorizacoes.length > 500) guardiao.autorizacoes.length = 500;

    pushAudit(guardiao, {
      at: now,
      by: actorKey,
      byName: actorName,
      action: existing ? 'org_updated' : 'org_created',
      targetId: record.id,
      povoId: record.povoId,
      antes,
      depois: { nome: record.nome, categoria: record.categoria, statusAutorizacao: record.statusAutorizacao, representanteUserId: record.representanteUserId },
      justificativa: cleanStr(body.justificativa, 300),
      resultado: 'sucesso',
      detail: `${record.nome} (${record.categoria}) · status ${record.statusAutorizacao}`,
    });

    return { ok: true, organizacao: record };
  }

  if (body.action === 'guardiao_admin_org_status') {
    if (!isGeneral) fail(403, 'Apenas o Administrador Geral pode alterar o status de autorização institucional.');
    const org = guardiao.organizacoes.find(o => o.id === cleanStr(body.id, 80));
    if (!org) fail(404, 'Comunidade ou organização não encontrada.');
    const st = cleanStr(body.statusAutorizacao, 24);
    if (!['ativa', 'pendente', 'suspensa', 'revogada'].includes(st)) fail(400, 'Status de autorização inválido.');
    const prev = org.statusAutorizacao;
    org.statusAutorizacao = st;
    org.updatedAt = now;
    const just = cleanStr(body.justificativa || body.reason, 300);
    pushAudit(guardiao, {
      at: now,
      by: actorKey,
      byName: actorName,
      action: 'org_status',
      targetId: org.id,
      povoId: org.povoId,
      antes: { statusAutorizacao: prev },
      depois: { statusAutorizacao: st },
      justificativa: just,
      resultado: 'sucesso',
      detail: `${org.nome}: ${prev} → ${st}${just ? ` (${just})` : ''}`,
    });
    return { ok: true, organizacao: org };
  }

  if (body.action === 'guardiao_admin_org_vincular') {
    const comunidade = guardiao.organizacoes.find(o => o.id === cleanStr(body.comunidadeId, 80));
    const associacao = guardiao.organizacoes.find(o => o.id === cleanStr(body.associacaoId, 80));
    if (!comunidade || !associacao) fail(404, 'Comunidade ou associação não encontrada.');
    if (!ASSOCIACAO_CATS.has(associacao.categoria)) fail(400, 'O registro de destino deve ser uma associação.');
    if (comunidade.id === associacao.id) fail(400, 'Não é possível vincular um cadastro a si mesmo.');
    if (!isGeneral && comunidade.povoId && roleInfo.gestor?.povoId && comunidade.povoId !== roleInfo.gestor.povoId) {
      fail(403, 'Sem permissão para vincular comunidade de outro povo.');
    }
    comunidade.associacaoIds ||= [];
    const remover = !!body.remover;
    const antes = [...comunidade.associacaoIds];
    if (remover) {
      comunidade.associacaoIds = comunidade.associacaoIds.filter(x => x !== associacao.id);
    } else if (!comunidade.associacaoIds.includes(associacao.id)) {
      comunidade.associacaoIds.push(associacao.id);
    }
    comunidade.updatedAt = now;
    pushAudit(guardiao, {
      at: now,
      by: actorKey,
      byName: actorName,
      action: remover ? 'org_unlink_associacao' : 'org_link_associacao',
      targetId: comunidade.id,
      povoId: comunidade.povoId,
      antes: { associacaoIds: antes },
      depois: { associacaoIds: [...comunidade.associacaoIds], autoridadeTransferida: false },
      justificativa: cleanStr(body.justificativa, 300),
      resultado: 'sucesso',
      detail: `${comunidade.nome} ${remover ? 'desvinculada de' : 'vinculada a'} ${associacao.nome} (sem transferência automática de autoridade)`,
    });
    return { ok: true, organizacao: comunidade };
  }

  if (body.action === 'guardiao_admin_org_delete') {
    if (!isGeneral) fail(403, 'Apenas o Administrador Geral pode excluir cadastros institucionais.');
    const idx = guardiao.organizacoes.findIndex(o => o.id === cleanStr(body.id, 80));
    if (idx < 0) fail(404, 'Cadastro institucional não encontrado.');
    const [removed] = guardiao.organizacoes.splice(idx, 1);
    // Limpa referências em associações vinculadas
    for (const o of guardiao.organizacoes) {
      if (Array.isArray(o.associacaoIds)) o.associacaoIds = o.associacaoIds.filter(x => x !== removed.id);
    }
    pushAudit(guardiao, {
      at: now,
      by: actorKey,
      byName: actorName,
      action: 'org_deleted',
      targetId: removed.id,
      povoId: removed.povoId,
      antes: { nome: removed.nome, categoria: removed.categoria },
      depois: null,
      justificativa: cleanStr(body.justificativa || body.reason, 300),
      resultado: 'sucesso',
      detail: `Cadastro removido: ${removed.nome}`,
    });
    return { ok: true };
  }

  fail(400, 'Ação institucional desconhecida.');
}
