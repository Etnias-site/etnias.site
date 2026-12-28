// Arquivos de uma publicação: anexo principal, documento e as fotos do carrossel (photos[0] é o próprio media).
// Fotos dos comentários também são da publicação: saem junto quando ela é apagada.
export const ownMediaIds = p => p ? [p.media?.id, p.media?.posterId, p.file?.id, p.audio?.id, ...(p.photos || []).map(m => m.id)].filter(Boolean) : [];
// Fotos de uma lista de comentários (MEGA-UTAC3: cada comentário pode trazer media[]). Aceita o objeto {id,kind,name} e, por
// defensividade, a string crua com o id. Sem comentários (ou comentários sem foto) devolve [] — nunca lança.
export const commentMediaIds = comments => (Array.isArray(comments) ? comments : [])
  .flatMap(c => (Array.isArray(c?.media) ? c.media : []))
  .map(m => (typeof m === 'string' ? m : m?.id))
  .filter(Boolean);
// Tudo o que uma publicação usa: os arquivos dela, os da repostada e as fotos dos comentários dela.
export const postMediaIds = p => p ? [...ownMediaIds(p), ...ownMediaIds(p.repostOf), ...commentMediaIds(p.comments)] : [];
// Ao apagar uma publicação: só os arquivos que nenhuma outra (repost ou comentário de outro post) ainda usa.
export const orphanMediaIds = (post, others) => post ? postMediaIds(post).filter(id => !(others || []).some(p => p !== post && postMediaIds(p).includes(id))) : [];
// O que o repost mostra quando a publicação original já não aparece.
export const repostSemOriginal = o => ({ id: o.id, author: 'Publicação removida', authorKey: '', createdAt: o.createdAt, text: '', removed: true });
// Retira a publicação e troca pelo aviso as cópias guardadas nos reposts. Devolve os arquivos que nenhuma outra usa.
export function retirarPublicacao(state, post) {
  const ficam = (state.posts || []).filter(p => p.id !== post.id);
  for (const p of ficam) if (p.repostOf?.id === post.id) p.repostOf = repostSemOriginal(p.repostOf);
  state.posts = ficam;
  const livres = new Set(orphanMediaIds(post, ficam)), usado = id => livres.delete(id);
  // Fora do feed: stories, mensagens e registros do Guardião (a publicação de um registro aponta para a foto dele).
  if (livres.size) {
    for (const s of state.stories || []) usado(s.media?.id);
    for (const m of state.dms || []) usado(m.media?.id);
    for (const lista of ['denuncias', 'pontos', 'trilhas', 'vegetacao']) for (const x of state.guardiao?.[lista] || []) [...(x.imageIds || []), x.audioId, x.videoId].forEach(usado);
    for (const e of state.biomas?.especies || []) usado(e.videoId);
  }
  return [...livres];
}
// Fotos de uma publicação com o objeto de mídia, para servir /api/media com nome e tipo.
const medias = p => [p.media, p.file, p.audio, ...(p.photos || []), ...(p.comments || []).flatMap(c => (Array.isArray(c?.media) ? c.media : [])), p.repostOf?.media, p.repostOf?.file, p.repostOf?.audio, ...(p.repostOf?.photos || [])];
export const findPostMedia = (p, id) => medias(p).find(m => m?.id === id) || (medias(p).some(m => m?.posterId === id) ? { kind: 'image', name: 'capa' } : null);
