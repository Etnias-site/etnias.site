// Servidor real e Chrome para os testes navegador-*.cjs. São .cjs para o `unit` não os correr (não tem Chrome): correm no workflow navegador.yml.
//   PLAYWRIGHT_MODULE=… CHROME_PATH=… node --test tests/opy/navegador-*.cjs   (precisa de preview/dist: php scripts/export-opy-preview.php)
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

const espera = ms => new Promise(r => setTimeout(r, ms));
// Repete até a condição valer e devolve o último valor visto. Ler a página enquanto ela navega dá erro: conta como «ainda não».
const ate = async (f, ms = 12000) => { for (const fim = Date.now() + ms; Date.now() < fim; await espera(100)) { let v; try { v = await f(); } catch {} if (v) return v; } return f(); };

async function montar() {
  const { startServer } = await import('./helpers-server.mjs');
  const s = await startServer({ env: { OPY_STORAGE_ENGINE: 'sqlite' } }), ck = {}, id = {};
  const nav = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }) }).catch(async e => { await s.stop(); throw e; });
  const faz = async (quem, body) => { const r = await s.api(body, { cookie: ck[quem] }); assert.equal(r.status, 200, `${quem} ${body?.action}: ${JSON.stringify(r.data).slice(0, 160)}`); return r.data; };
  return {
    s, ck, id, faz,
    conta: async (...nomes) => { for (const u of nomes) { ck[u] = (await s.api({ action: 'register', acceptTerms: true, username: u, name: u, password: 'Senha-de-teste-2026', contact: `${u}@exemplo.com` })).cookie; id[u] = `id:${(await faz(u)).me.id}`; } },
    seguemSe: async (a, b) => { await faz(a, { action: 'follow', authorKey: id[b] }); await faz(b, { action: 'follow', authorKey: id[a] }); },
    // Um aparelho com a sessão de `quem`; `entra` troca a pessoa sem limpar o aparelho.
    aparelho: async (t, quem, largura = 390) => {
      const ctx = await nav.newContext({ viewport: { width: largura, height: 844 }, locale: 'pt-BR', serviceWorkers: 'block' }); t.after(() => ctx.close());
      const entra = async u => { const [k, ...v] = ck[u].split('='); await ctx.addCookies([{ name: k, value: v.join('='), url: s.base }]); };
      await entra(quem); const pg = await ctx.newPage(), erros = []; pg.on('pageerror', e => erros.push(e.message));
      const estado = async () => (await pg.locator('#chat-status').textContent()).trim();
      return {
        pg, erros, entra, estado,
        abre: async (com = '') => {
          await pg.goto(`${s.base}/chat/${com ? '?p=' + encodeURIComponent(id[com] || com) : ''}`); assert.ok(await ate(async () => (await estado()) === '', 20000), `a página não abriu: ${await estado()}`);
          await pg.locator('#opy-rum-banner').getByRole('button', { name: 'Agora não' }).click({ timeout: 2500 }).catch(() => {});
        },
        sobraLargura: () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      };
    },
    fim: async () => { await nav.close(); await s.stop(); }
  };
}
module.exports = { montar, ate, espera };
