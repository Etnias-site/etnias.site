// Serviço de tradução ao vivo para publicações e comentários (Português, English, Español, Guarani, Quechua, Aimará, Français).
// Preserva @menções, #hashtags, URLs e emojis indígenas (:etnia_XX:, [Figurinha]) sem corrompê-los.
import { createLruCache } from './cache.mjs';
import { BASE_INDIGENOUS_GLOSSARIES } from './indigenous-glossaries.mjs';

export const TRANSLATE_TARGETS = Object.freeze([
  { code: 'pt', label: 'Português (Brasil)', indigenous: false, projectMode: false },
  { code: 'en', label: 'English', indigenous: false, projectMode: false },
  { code: 'es', label: 'Español', indigenous: false, projectMode: false },
  { code: 'gn', label: 'Guarani', indigenous: true, projectMode: false },
  { code: 'arw', label: 'Aruaque (Arawak / Aruák)', indigenous: true, projectMode: true },
  { code: 'ter', label: 'Terena', indigenous: true, projectMode: true },
  { code: 'yrl', label: 'Nheengatu (Ñe’ẽgatu)', indigenous: true, projectMode: true },
  { code: 'tpw', label: 'Tupi Antigo', indigenous: true, projectMode: true },
  { code: 'qu', label: 'Quechua', indigenous: true, projectMode: false },
  { code: 'ay', label: 'Aimará', indigenous: true, projectMode: false },
  { code: 'fr', label: 'Français', indigenous: false, projectMode: false }
]);

const VALID_CODES = new Set(TRANSLATE_TARGETS.map(t => t.code));
const cache = createLruCache({ maxEntries: 600, maxBytes: 4 * 1024 * 1024 });
const rateMap = new Map();
const RATE_LIMIT_PER_MIN = 40;

export function normalizeTargetLang(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'pt';
  if (s.startsWith('pt')) return 'pt';
  if (s.startsWith('en')) return 'en';
  if (s.startsWith('es')) return 'es';
  if (s === 'gn' || s.startsWith('gn-')) return 'gn';
  if (s === 'arw' || s.startsWith('arw-')) return 'arw';
  if (s === 'ter' || s.startsWith('ter-')) return 'ter';
  if (s === 'yrl' || s.startsWith('yrl-')) return 'yrl';
  if (s === 'tpw' || s.startsWith('tpw-')) return 'tpw';
  if (s === 'qu' || s.startsWith('qu-')) return 'qu';
  if (s === 'ay' || s.startsWith('ay-')) return 'ay';
  if (s.startsWith('fr')) return 'fr';
  return VALID_CODES.has(s) ? s : '';
}

function checkRate(accountId, now = Date.now()) {
  if (!accountId) return true;
  const bucket = rateMap.get(accountId) || [];
  const fresh = bucket.filter(ts => now - ts < 60_000);
  if (fresh.length >= RATE_LIMIT_PER_MIN) {
    rateMap.set(accountId, fresh);
    return false;
  }
  fresh.push(now);
  rateMap.set(accountId, fresh);
  if (rateMap.size > 2000) {
    for (const [k, v] of rateMap) {
      if (!v.some(ts => now - ts < 60_000)) rateMap.delete(k);
    }
  }
  return true;
}

const PROTECT_RE = /(https?:\/\/[^\s]+|:[a-z0-9_-]{2,32}:|\[[^\[\]\n]{1,40}\]|[#@][\p{L}\p{N}_][\p{L}\p{N}_.]{0,49})/gu;

function maskTokens(text) {
  const tokens = [];
  const masked = text.replace(PROTECT_RE, m => {
    const idx = tokens.length;
    tokens.push(m);
    return `OPYTOK${idx}X`;
  });
  return { masked, tokens };
}

function unmaskTokens(text, tokens) {
  return String(text || '').replace(/OPYTOK(\d+)X/gi, (_, n) => tokens[Number(n)] ?? '');
}

export async function translatePostText({ text, target, accountId = '', approvedDict = null, useBaseGlossary = !approvedDict, fetchImpl = fetch } = {}) {
  const cleanText = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!cleanText) throw Object.assign(new Error('Nenhum texto para traduzir.'), { status: 400 });
  if (cleanText.length > 2500) throw Object.assign(new Error('Texto muito longo para tradução (máximo 2.500 caracteres).'), { status: 400 });

  const tl = normalizeTargetLang(target);
  if (!tl) throw Object.assign(new Error('Idioma de destino não suportado para tradução automática.'), { status: 400 });

  const meta = TRANSLATE_TARGETS.find(t => t.code === tl);
  if (meta?.projectMode) {
    const mergedDict = { ...(useBaseGlossary ? (BASE_INDIGENOUS_GLOSSARIES[tl] || {}) : {}), ...(approvedDict || {}) };
    const entries = Object.entries(mergedDict).filter(([k, v]) => typeof k === 'string' && k.trim() && typeof v === 'string' && v.trim());
    const fromApproved = approvedDict && typeof approvedDict[cleanText] === 'string' && approvedDict[cleanText].trim();
    if (fromApproved) {
      return { translated: fromApproved, sourceLang: 'pt', targetLang: tl, targetLabel: meta.label, projectMode: false, cached: true, approvedCount: entries.length };
    }
    const exact = mergedDict[cleanText] || mergedDict[cleanText.toLowerCase()];
    if (typeof exact === 'string' && exact.trim()) {
      return { translated: exact.trim(), sourceLang: 'pt', targetLang: tl, targetLabel: meta.label, projectMode: true, partialGlossary: true, hits: 1, cached: true, approvedCount: entries.length };
    }
    // Aplica glossário base + glossário colaborativo aprovado pela comunidade (maior correspondência primeiro)
    if (entries.length) {
      const sorted = entries.sort((a, b) => b[0].length - a[0].length);
      let replaced = cleanText;
      let hits = 0;
      for (const [src, tr] of sorted) {
        const esc = src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'giu');
        if (re.test(replaced)) {
          replaced = replaced.replace(re, match => {
            if (match[0] && match[0] === match[0].toUpperCase() && match[0] !== match[0].toLowerCase()) {
              return tr[0].toUpperCase() + tr.slice(1);
            }
            return tr;
          });
          hits++;
        }
      }
      if (hits > 0) {
        return { translated: replaced, sourceLang: 'pt', targetLang: tl, targetLabel: meta.label, projectMode: true, partialGlossary: true, hits, approvedCount: entries.length, cached: false };
      }
    }
    return {
      translated: `Projeto colaborativo online (${meta.label} · ${entries.length} termos na base): esta frase ainda não possui termos correspondentes no glossário. Cadastre novas palavras em Maloca dos Caciques → Traduções.`,
      sourceLang: 'pt',
      targetLang: tl,
      targetLabel: meta.label,
      projectMode: true,
      approvedCount: entries.length,
      cached: false
    };
  }

  const cacheKey = `${tl}|${cleanText}`;
  const hit = cache.get(cacheKey);
  if (hit) return { ...hit, cached: true };

  if (!checkRate(accountId)) {
    throw Object.assign(new Error('Muitas traduções seguidas. Aguarde um instante e tente novamente.'), { status: 429 });
  }

  const { masked, tokens } = maskTokens(cleanText);
  // Se o texto era só emojis/menções/links, devolve igual sem chamar rede
  if (!masked.replace(/OPYTOK\d+X/g, '').trim()) {
    const out = { translated: cleanText, sourceLang: tl, targetLang: tl, targetLabel: TRANSLATE_TARGETS.find(x => x.code === tl)?.label || tl };
    cache.set(cacheKey, out, { bytes: cleanText.length * 2, ttlMs: 12 * 3600e3 });
    return out;
  }

  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(masked)}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    throw Object.assign(new Error('Serviço de tradução temporariamente indisponível. Tente novamente.'), { status: 502 });
  }
  const data = await res.json();
  const rawTranslated = Array.isArray(data?.[0]) ? data[0].map(part => part?.[0] || '').join('') : '';
  const translated = unmaskTokens(rawTranslated, tokens).trim() || cleanText;
  const sourceLang = typeof data?.[2] === 'string' ? data[2] : 'auto';
  const targetLabel = TRANSLATE_TARGETS.find(x => x.code === tl)?.label || tl;

  const out = { translated, sourceLang, targetLang: tl, targetLabel };
  cache.set(cacheKey, out, { bytes: (cleanText.length + translated.length) * 2, ttlMs: 12 * 3600e3 });
  return out;
}
