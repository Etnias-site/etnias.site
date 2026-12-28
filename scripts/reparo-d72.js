// UTAC 063, TEMPORÁRIO: ajuste único de dados; sai do repositório no fecho. Imprime só códigos e números.
// MODO=simular (o padrão): só leitura, com o site no ar. MODO=gravar: só com o site parado, com cópia do banco e até aos limites
// autorizados. Os dois modos usam o mesmo plano. Correr de novo não muda nada. Fora dos comentários é tudo ASCII: passa por ssh.
const fs = require('node:fs'), path = require('node:path'), { DatabaseSync } = require('node:sqlite');
const D = process.env.OPY_LOCAL_DATA_DIR || '/data', COPIA = process.env.COPIA || '/copia', banco = path.join(D, 'community.sqlite'), modo = process.env.MODO || 'simular', gravar = modo === 'gravar';
const parar = n => { console.log('PARADO: ' + n); process.exit(1); };
const num = (codigo, n) => console.log(codigo + ': ' + n);
if (['simular', 'gravar'].includes(modo) === false) parar(1);
if (fs.existsSync(banco) === false) parar(2);
const limite = (nome, n) => /^\d+$/.test(process.env[nome] || '') ? Number(process.env[nome]) : parar(n);
const maxContas = gravar ? limite('MAX_CONTAS', 3) : 0, maxCopias = gravar ? limite('MAX_COPIAS', 4) : 0;

let db;
if (gravar) {
  // Arquivos criados por outro usuário impediriam o site de abrir o banco depois.
  if (process.getuid && process.getuid() !== fs.statSync(banco).uid) parar(5);
  db = new DatabaseSync(banco);
  // O site guarda tudo em memória e gravaria por cima. A trava exclusiva só se consegue com o banco fechado por todos.
  try { db.exec('PRAGMA busy_timeout = 0; PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; ROLLBACK;'); } catch { parar(6); }
} else {
  if (['-wal', '-shm'].some(s => fs.existsSync(banco + s) === false)) parar(7);
  db = new DatabaseSync(banco, { readOnly: true }); db.exec('PRAGMA query_only = 1');
}

const temArquivo = id => ['.bin', '.json'].some(x => fs.existsSync(path.join(D, 'media-' + id + x)));
const idsDaCopia = c => [c.media?.id, c.media?.posterId, c.file?.id, c.audio?.id, ...(c.photos || []).map(m => m?.id)].filter(id => /^[a-f0-9-]{36}$/.test(id || ''));
function planear() {
  const linhas = db.prepare('SELECT collection AS c, item_id AS id, json FROM list_items').all(), textos = [];
  const posts = new Set(linhas.filter(l => l.c === 'posts').map(l => JSON.parse(l.json).id));
  const p = { mudar: [], foto: 0, capa: 0, contas: 0, puladas: 0, copias: 0, midia: new Set() };
  for (const l of linhas) {
    let novo = null;
    if (l.c === 'accounts') {
      const a = JSON.parse(l.json); let mudou = false, pulou = false;
      if (a.isBot !== true) for (const [antiga, nova, qual] of [['avatarUrl', 'avatarId', 'foto'], ['coverUrl', 'coverId', 'capa']]) {
        if (a[antiga] && a[nova]) { if (temArquivo(a[nova])) { delete a[antiga]; p[qual]++; mudou = true; } else pulou = true; }
      }
      if (mudou) { p.contas++; novo = a; }
      if (pulou) p.puladas++;
    } else if (l.c === 'posts') {
      const r = JSON.parse(l.json), o = r.repostOf;
      if (o && o.removed !== true && posts.has(o.id) === false) {
        idsDaCopia(o).forEach(id => p.midia.add(id)); p.copias++;
        // Igual ao repostSemOriginal do post-media.mjs.
        r.repostOf = { id: o.id, author: 'Publica\u00e7\u00e3o removida', authorKey: '', createdAt: o.createdAt, text: '', removed: true }; novo = r;
      }
    }
    const json = novo ? JSON.stringify(novo) : l.json;
    if (novo) p.mudar.push([json, l.c, l.id]);
    textos.push(json);
  }
  for (const t of ['map_entries', 'kv_root']) for (const l of db.prepare('SELECT json FROM ' + t).all()) textos.push(l.json);
  // Um arquivo só sai se o id dele não aparecer em mais nenhum lugar do banco.
  p.sair = [...p.midia].filter(id => textos.some(t => t.includes(id)) === false);
  return p;
}
const contagens = () => ['accounts', 'posts'].map(t => db.prepare("SELECT (SELECT COUNT(*) FROM list_items WHERE collection = '" + t + "') || '/' || (SELECT COUNT(*) FROM " + t + ') AS n').get().n).join(' ');

db.exec('BEGIN'); const p = planear(); db.exec('ROLLBACK'); // uma só fotografia do banco, mesmo com o site a gravar
console.log(gravar ? '== GRAVACAO' : '== SIMULACAO');
num('s1', p.foto); num('s2', p.capa); num('s3', p.contas); num('s4', p.puladas); num('s5', p.copias); num('s6', p.sair.length); num('s7', p.midia.size - p.sair.length);
if (gravar === false) { db.close(); console.log('== FIM'); process.exit(0); }
if (p.contas > maxContas || p.copias > maxCopias) parar(8);

const destino = path.join(COPIA, 'community-antes-do-reparo.sqlite');
if (fs.existsSync(COPIA) === false) parar(9);
if (fs.existsSync(destino)) parar(10);
const antes = contagens();
try {
  db.exec("VACUUM INTO '" + destino.replaceAll("'", "''") + "'"); fs.chmodSync(destino, 0o600);
  const c = new DatabaseSync(destino, { readOnly: true }), n = b => b.prepare('SELECT COUNT(*) AS n FROM list_items').get().n;
  const boa = c.prepare('PRAGMA integrity_check').get().integrity_check === 'ok' && n(c) === n(db);
  c.close(); if (boa === false) throw new Error('copia');
} catch { parar(11); }
console.log('== COPIA');

db.exec('BEGIN EXCLUSIVE');
try {
  const grava = db.prepare('UPDATE list_items SET json = ? WHERE collection = ? AND item_id = ?');
  for (const m of p.mudar) if (grava.run(...m).changes !== 1) throw new Error('linha');
  if (planear().mudar.length || contagens() !== antes || db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('conferencia');
  db.exec('COMMIT');
} catch { try { db.exec('ROLLBACK'); } catch {} db.close(); parar(12); }
db.close(); num('g1', p.mudar.length);

// Só depois de o banco estar gravado: cada arquivo vai para a cópia antes de sair da pasta do site.
let saiu = 0;
for (const id of p.sair) {
  try {
    for (const nome of fs.readdirSync(D).filter(f => f.startsWith('media-' + id + '.'))) { fs.copyFileSync(path.join(D, nome), path.join(COPIA, nome)); fs.unlinkSync(path.join(D, nome)); }
    const mini = path.join(D, 'thumbs'); // miniaturas geradas pelo site
    if (fs.existsSync(mini)) for (const f of fs.readdirSync(mini)) if (f.startsWith(id + '-')) fs.unlinkSync(path.join(mini, f));
    saiu++;
  } catch {}
}
num('g2', saiu); num('g3', p.sair.length - saiu);
console.log('== FIM');
