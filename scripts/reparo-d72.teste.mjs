// UTAC 063, TEMPORÁRIO: prova o reparo-d72.js com um banco inventado, criado e relido pelo código do site. Sai com ele no fecho.
// Está em scripts/ e não em tests/ porque é de uso único. Uso: node scripts/reparo-d72.teste.mjs [outro script]
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { repostSemOriginal } from '../preview/server/post-media.mjs';
const loja = new URL('../preview/server/sqlite-store.mjs', import.meta.url).href, { createSqliteStore } = await import(loja);
const script = readFileSync(process.argv[2] || new URL('./reparo-d72.js', import.meta.url)), base = mkdtempSync(tmpdir() + '/d72-').replaceAll('\\', '/'), dir = base + '/dados';
const u = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`, leg = '/legado/upload/x.jpg';
mkdirSync(dir + '/thumbs', { recursive: true });
for (const m of [u(101), u(105), u(106)]) { writeFileSync(`${dir}/media-${m}.bin`, 'b' + m); writeFileSync(`${dir}/media-${m}.type`, 'image/jpeg'); writeFileSync(`${dir}/thumbs/${m}-480.webp`, 't'); }
writeFileSync(`${dir}/media-${u(102)}.json`, '{}');
const A = (n, e) => ({ id: u(n), username: 'NOME' + n, name: 'NOME' + n, sessions: [], ...e }), P = (id, e = {}) => ({ id, authorId: u(1), author: 'NOME1', text: 'NOTA ' + id, comments: [], reactions: {}, ...e });
const copia = e => ({ id: 'fim', author: 'NOME2', authorKey: 'id:' + u(2), text: 'SEGREDO', createdAt: 7, media: { id: u(105), kind: 'image' }, ...e });
const estado = { version: 2, messages: [], dms: [], chatGroups: [], friends: {}, follows: {},
  accounts: [A(1, { avatarUrl: leg, avatarId: u(101), coverUrl: leg }), A(2, { avatarUrl: leg, coverUrl: leg, coverId: u(102) }), A(3, { avatarUrl: leg, avatarId: u(199) }), A(4, { avatarUrl: leg }), A(5, { avatarId: u(101) }), A(6, { avatarUrl: '/assets/x.jpg', avatarId: u(101), isBot: true })],
  posts: [P('p1'), P('p2', { comments: [{ id: 'c1', text: 'oi', authorKey: 'id:' + u(2), media: [{ id: u(106) }] }] }), P('r1', { repostOf: { ...copia(), id: 'p1', text: 'VIVO', media: null } }),
    P('r2', { comments: [{ id: 'c2', text: 'fica' }], repostOf: copia({ photos: [{ id: u(105) }, { id: u(106) }] }) }), P('r3', { repostOf: copia() }), P('r4', { repostOf: repostSemOriginal({ id: 'velho', createdAt: 1 }) })] };
writeFileSync(dir + '/community.json', JSON.stringify(estado));
const quero = structuredClone(estado); delete quero.accounts[0].avatarUrl; delete quero.accounts[1].coverUrl;
for (const i of [3, 4]) quero.posts[i].repostOf = repostSemOriginal(copia());

let falhas = 0; const ok = (b, t) => { if (!b) falhas++; console.log((b ? 'ok      ' : 'FALHOU  ') + t); };
const SEGURO = /^(== [A-Z]+|[a-z]\d: \d+|PARADO: \d+)$/, saidas = [];
const corre = (env = {}) => { const r = spawnSync(process.execPath, ['--no-warnings', '-'], { input: script, encoding: 'utf8', env: { ...process.env, OPY_LOCAL_DATA_DIR: dir, ...env } }), l = r.stdout.trim().split(/\r?\n/); saidas.push(...l); return { rc: r.status, l, s: l.join(' '), e: r.stderr }; };
const ler = async () => { const s = createSqliteStore(dir, () => ({})), d = structuredClone((await s.readState()).data), t = (await s.readCore('posts')).length + '/' + d.posts.length; s.close(); return { d: { accounts: d.accounts, posts: d.posts }, t }; };
const inicial = { accounts: estado.accounts, posts: estado.posts }, final = { accounts: quero.accounts, posts: quero.posts };
const foto = () => readdirSync(dir).filter(f => !f.endsWith('-shm') && f !== 'thumbs').sort().map(f => f + createHash('sha256').update(readFileSync(`${dir}/${f}`)).digest('hex')).join();
const pasta = n => { const c = `${base}/copia${n}`; mkdirSync(c, { recursive: true }); return c; };
const PLANO = 's1: 1 s2: 1 s3: 2 s4: 1 s5: 2 s6: 1 s7: 1', certo = { MODO: 'gravar', MAX_CONTAS: '2', MAX_COPIAS: '2' };

// O «site»: outro processo, com o banco aberto pelo código real.
const site = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', `const {createSqliteStore}=await import(${JSON.stringify(loja)}); const s=createSqliteStore(${JSON.stringify(dir)},()=>({})); await s.readState(); console.log('pronto'); process.stdin.on('data',()=>{s.close();process.exit(0)});`]);
await new Promise(r => site.stdout.on('data', d => String(d).includes('pronto') && r()));
const antes = foto(); let r = corre();
ok(r.rc === 0 && r.s === `== SIMULACAO ${PLANO} == FIM` && antes === foto(), 'sem MODO: simula, números certos, nada escrito: ' + r.s + r.e);
r = corre({ MODO: 'simular', MAX_CONTAS: '9', MAX_COPIAS: '9', COPIA: pasta(0) }); ok(r.rc === 0 && r.s === `== SIMULACAO ${PLANO} == FIM` && antes === foto() && !readdirSync(pasta(0)).length, 'MODO=simular com limites e pasta de cópia: continua a só ler');
r = corre({ ...certo, COPIA: pasta(1) }); ok(r.rc === 1 && r.s === 'PARADO: 6' && antes === foto() && !readdirSync(pasta(1)).length, 'gravar com o site no ar: recusa: ' + r.s + r.e);
site.stdin.write('x'); await new Promise(f => site.on('exit', f));
ok(isDeepStrictEqual((await ler()).d, inicial), 'o banco inventado está como começou');
for (const [env, n] of [[{}, 7], [{ MODO: 'aplicar' }, 1], [{ MODO: 'gravar' }, 3], [{ MODO: 'gravar', MAX_CONTAS: '2' }, 4], [{ ...certo, MAX_CONTAS: '1' }, 8], [{ ...certo, MAX_COPIAS: '1' }, 8], [{ ...certo, COPIA: base + '/falta' }, 9]]) { r = corre({ COPIA: pasta(2), ...env }); ok(r.rc === 1 && r.l.at(-1) === 'PARADO: ' + n, `recusa ${n}: ${r.s}${r.e}`); }
ok(isDeepStrictEqual((await ler()).d, inicial), 'nenhuma recusa altera o banco');

r = corre({ ...certo, COPIA: pasta(3) }); ok(r.rc === 0 && r.s === `== GRAVACAO ${PLANO} == COPIA g1: 4 g2: 1 g3: 0 == FIM`, 'gravar com o site parado: ' + r.s + r.e);
const fim = await ler(); ok(isDeepStrictEqual(fim.d, final) && fim.t === '6/6' && !JSON.stringify(fim.d).includes('SEGREDO'), 'resultado exato, lido pelo código do site, com as tabelas em sincronia ' + fim.t);
ok(!existsSync(`${dir}/media-${u(105)}.bin`) && !existsSync(`${dir}/thumbs/${u(105)}-480.webp`) && existsSync(`${base}/copia3/media-${u(105)}.bin`), 'o arquivo sem uso saiu, com cópia');
ok([u(101), u(106)].every(m => existsSync(`${dir}/media-${m}.bin`) && existsSync(`${dir}/thumbs/${m}-480.webp`)) && existsSync(`${dir}/media-${u(102)}.json`), 'os arquivos em uso ficam');
const g = `${base}/copia3/community-antes-do-reparo.sqlite`, c = new DatabaseSync(g, { readOnly: true });
ok(['accounts', 'posts'].every(k => isDeepStrictEqual(c.prepare('SELECT json FROM list_items WHERE collection=? ORDER BY pos').all(k).map(x => JSON.parse(x.json)), estado[k])), 'a cópia tem o estado de antes'); c.close();
if (process.platform !== 'win32') ok((statSync(g).mode & 0o777) === 0o600, 'só o dono lê a cópia');
r = corre({ ...certo, COPIA: `${base}/copia3` }); ok(r.rc === 1 && r.l.at(-1) === 'PARADO: 10', 'não pisa a cópia anterior');
r = corre({ MODO: 'gravar', MAX_CONTAS: '0', MAX_COPIAS: '0', COPIA: pasta(4) }); ok(r.rc === 0 && r.s.includes('g1: 0') && isDeepStrictEqual((await ler()).d, final), 'segunda vez: nada a mudar');
ok(saidas.every(l => SEGURO.test(l)), 'todas as saídas só têm códigos e números');
rmSync(base, { recursive: true, force: true });
console.log(falhas ? falhas + ' FALHA(S)' : `TUDO OK, node ${process.version}, ${process.platform}`); process.exit(falhas ? 1 : 0);
