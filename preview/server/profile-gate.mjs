// Regra de completude mínima de perfil (80% + foto + apresentação) para liberar criação de conteúdo e contratação.
import { roleOf } from './admin.mjs';

export const PROFILE_MIN_PERCENT = 80;

export const PROFILE_GATE_ACTIONS = new Set([
  'publish',
  'repost',
  'comment',
  'story_create',
  'story_reply',
  'live_start',
  'live_chat',
  'page_create',
  'blog_create',
  'blog_post_create',
  'blog_article_comment',
  'event_comment',
  'trilha_propose',
  'boost_create',
  'plan_request',
  'plan_buy_wallet',
  'plan_redeem_points'
]);

const ACTION_LABELS = {
  publish: 'fazer postagens',
  repost: 'repostar publicações',
  comment: 'comentar em publicações',
  story_create: 'publicar stories',
  story_reply: 'responder stories',
  live_start: 'iniciar lives',
  live_chat: 'comentar em lives',
  page_create: 'criar páginas',
  blog_create: 'criar blogs',
  blog_post_create: 'publicar artigos no blog',
  blog_article_comment: 'comentar em artigos de blog',
  event_comment: 'comentar em eventos',
  trilha_propose: 'propor cursos ou palestras',
  boost_create: 'impulsionar publicações',
  plan_request: 'adquirir planos',
  plan_buy_wallet: 'adquirir planos',
  plan_redeem_points: 'resgatar planos'
};

export function profileCompleteness(account) {
  const nameOk = typeof account?.name === 'string' && account.name.trim().length >= 2;
  const hasAvatar = !!(String(account?.avatarUrl || '').trim() || String(account?.avatarId || '').trim());
  const hasBio = typeof account?.bio === 'string' && account.bio.trim().length >= 10;
  const hasIdentity = !!(
    String(account?.belonging || '').trim() ||
    String(account?.povo || '').trim() ||
    String(account?.affiliation || '').trim()
  );
  const hasLocation = !!(
    String(account?.location?.city || '').trim() ||
    String(account?.location?.uf || '').trim()
  );

  const items = [
    { id: 'avatar', label: 'Foto de perfil', weight: 25, required: true, done: hasAvatar },
    { id: 'bio', label: 'Apresentação (quem é você)', weight: 25, required: true, done: hasBio },
    { id: 'identity', label: 'Pertencimento, povo ou afiliação', weight: 20, required: false, done: hasIdentity },
    { id: 'location', label: 'Cidade e estado', weight: 15, required: false, done: hasLocation },
    { id: 'name', label: 'Nome', weight: 15, required: true, done: nameOk }
  ];

  const percent = items.reduce((sum, it) => sum + (it.done ? it.weight : 0), 0);
  const missing = items.filter(it => !it.done).map(it => it.label);
  const complete = hasAvatar && hasBio && nameOk && percent >= PROFILE_MIN_PERCENT;

  return {
    percent,
    minPercent: PROFILE_MIN_PERCENT,
    hasAvatar,
    hasBio,
    complete,
    missing,
    items
  };
}

export function profileGateEnabled(env = process.env) {
  const raw = String(env.OPY_PROFILE_GATE || '').trim();
  if (raw === '0' || raw === 'false') return false;
  if (raw === '1' || raw === 'true') return true;
  return env.NODE_ENV === 'production' || env.OPY_BEHIND_PROXY === '1' || env.VERCEL === '1';
}

export function assertProfileCompleteForAction(account, action, env = process.env) {
  if (!profileGateEnabled(env)) return;
  if (!PROFILE_GATE_ACTIONS.has(action)) return;
  if (['admin', 'moderator'].includes(roleOf(account))) return;
  const info = profileCompleteness(account);
  if (info.complete) return;
  const verb = ACTION_LABELS[action] || 'usar este recurso';
  const falta = info.missing.length ? ` Falta preencher: ${info.missing.join(', ')}.` : '';
  const err = new Error(
    `Complete pelo menos ${PROFILE_MIN_PERCENT}% do seu perfil (com foto e apresentação) para ${verb}. Seu perfil está em ${info.percent}%.${falta}`
  );
  err.status = 403;
  err.code = 'PROFILE_INCOMPLETE';
  err.profileCompleteness = info;
  err.extra = { code: 'PROFILE_INCOMPLETE', profileCompleteness: info, action };
  throw err;
}

export function profileGateNotification(account, env = process.env, now = Date.now()) {
  if (!account || !profileGateEnabled(env)) return null;
  if (['admin', 'moderator'].includes(roleOf(account))) return null;
  const info = profileCompleteness(account);
  if (info.complete) return null;
  return {
    id: `profile-incomplete:${info.percent}`,
    kind: 'platform',
    destination_type: 'account',
    destination_id: 'perfil',
    text: `Você ainda não consegue postar, comentar ou criar recursos porque seu perfil está em ${info.percent}% (mínimo ${info.minPercent}%).`,
    preview: `Falta preencher: ${info.missing.join(', ')}. Toque para completar seu perfil.`,
    href: '/conta/',
    createdAt: now
  };
}
