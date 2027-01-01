(function () {
'use strict';
// Botão "🌐 Traduzir" em cada publicação e cada comentário para traduzir no idioma escolhido pela pessoa.
const STORE_TARGET = 'opy-translate-target';
const TARGETS = [
  ['pt', '🇧🇷 Português'],
  ['en', '🌐 English'],
  ['es', '🌐 Español'],
  ['gn', '🌿 Guarani'],
  ['arw', '🌿 Aruaque'],
  ['ter', '🌿 Terena'],
  ['yrl', '🌿 Nheengatu'],
  ['tpw', '🌿 Tupi Antigo'],
  ['qu', '🌿 Quechua'],
  ['ay', '🌿 Aimará'],
  ['fr', '🌐 Français']
];
const VALID = new Set(TARGETS.map(t => t[0]));

function defaultTarget() {
  try {
    const saved = localStorage.getItem(STORE_TARGET) || '';
    if (VALID.has(saved)) return saved;
  } catch {}
  const loc = String(window.OpyI18n?.getLocale?.() || 'pt-BR').toLowerCase();
  if (loc.startsWith('en')) return 'en';
  if (loc.startsWith('es')) return 'es';
  if (loc.startsWith('gn')) return 'gn';
  if (loc.startsWith('arw')) return 'arw';
  if (loc.startsWith('ter')) return 'ter';
  if (loc.startsWith('yrl')) return 'yrl';
  if (loc.startsWith('tpw')) return 'tpw';
  if (loc.startsWith('qu')) return 'qu';
  if (loc.startsWith('ay')) return 'ay';
  if (loc.startsWith('fr')) return 'fr';
  return 'pt';
}

function saveTarget(code) {
  try { localStorage.setItem(STORE_TARGET, code); } catch {}
}

function extractReadableText(node) {
  if (!node) return '';
  const walk = n => {
    if (n.nodeType === 3) return n.nodeValue || '';
    if (n.nodeType !== 1) return '';
    if (n.classList?.contains('opy-tr-bar') || n.classList?.contains('opy-tr-out')) return '';
    if (n.tagName === 'IMG') {
      const alt = n.getAttribute('alt') || '';
      if (n.classList?.contains('opy-inline-emoji') && alt) return `:${alt}:`;
      if (n.classList?.contains('opy-inline-sticker') && n.title) return `[${n.title}]`;
      return '';
    }
    if (n.tagName === 'BR') return '\n';
    let out = '';
    for (const ch of n.childNodes) out += walk(ch);
    return out;
  };
  return walk(node).replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function renderTranslatedContent(box, text, targetLabel, projectMode, extra) {
  box.replaceChildren();
  const head = document.createElement('div');
  head.className = 'opy-tr-head';
  head.textContent = projectMode
    ? (extra?.partialGlossary ? `🌿 Glossário colaborativo · ${targetLabel}` : `🌿 Projeto colaborativo online · ${targetLabel}`)
    : `Traduzido para ${targetLabel}`;
  const body = document.createElement('p');
  body.className = 'opy-tr-text';
  if (typeof window.OpyShared?.linkified === 'function') {
    body.append(window.OpyShared.linkified(text));
  } else {
    body.textContent = text;
  }
  window.OpyUI?.stickerize?.(body, 32);
  box.append(head, body);
  if (projectMode) {
    const link = document.createElement('a');
    link.href = '/admin/#traducoes';
    link.className = 'opy-tr-contrib';
    link.textContent = '✍️ Contribuir com termos em Traduções →';
    link.style.cssText = 'display:inline-block;margin-top:5px;font-size:11.5px;font-weight:600;color:var(--accent,#a86438);text-decoration:underline';
    box.append(link);
  }
}

function attachTranslateControl(textEl, kind) {
  if (!textEl || textEl.dataset.opyTrBound === '1') return;
  const raw = extractReadableText(textEl);
  // Só mostra se houver texto real (ao menos 3 letras)
  if (!raw || raw.replace(/:[a-z0-9_-]+:|\[[^\]]+\]|https?:\/\/\S+|[#@]\S+/gi, '').trim().length < 3) return;
  textEl.dataset.opyTrBound = '1';

  const bar = document.createElement('div');
  bar.className = `opy-tr-bar is-${kind}`;
  bar.dataset.noI18n = '';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'opy-tr-btn';
  btn.textContent = '🌐 Traduzir';

  const sel = document.createElement('select');
  sel.className = 'opy-tr-sel';
  sel.setAttribute('aria-label', 'Idioma da tradução');
  for (const [code, label] of TARGETS) {
    const o = new Option(label, code);
    sel.append(o);
  }
  sel.value = defaultTarget();

  const outBox = document.createElement('div');
  outBox.className = 'opy-tr-out';
  outBox.dataset.noI18n = '';
  outBox.hidden = true;

  let showing = false;
  let lastLang = '';
  let lastRes = null;

  const doTranslate = async () => {
    const target = sel.value || defaultTarget();
    saveTarget(target);
    const currentText = extractReadableText(textEl);
    if (!currentText) return;
    if (showing && lastLang === target && lastRes) {
      outBox.hidden = true;
      showing = false;
      btn.textContent = '🌐 Traduzir';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Traduzindo…';
    try {
      const r = await fetch('/api/translate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: currentText, target })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Não foi possível traduzir agora.');
      lastLang = target;
      lastRes = j;
      renderTranslatedContent(outBox, j.translated || currentText, j.targetLabel || target, !!j.projectMode, j);
      outBox.hidden = false;
      showing = true;
      btn.textContent = 'Ocultar tradução';
    } catch (err) {
      window.OpyShared?.toast?.(err.message || 'Não foi possível traduzir.', true);
      btn.textContent = '🌐 Traduzir';
    } finally {
      btn.disabled = false;
    }
  };

  btn.onclick = e => {
    e.preventDefault();
    e.stopPropagation();
    doTranslate();
  };
  sel.onclick = e => e.stopPropagation();
  sel.onchange = e => {
    e.stopPropagation();
    saveTarget(sel.value);
    if (showing) {
      showing = false;
      doTranslate();
    }
  };

  bar.append(btn, sel);
  textEl.after(bar, outBox);
}

function compactOriginBadge(el) {
  if (!el || el.dataset.opyBadgeTrim === '1') return;
  const raw = (el.textContent || '').trim();
  const clean = raw.replace(/^(?:Comunidade\s*·\s*|na\s+página\s+)/i, '').trim();
  if (clean && clean !== raw) {
    if (!el.title) el.title = raw;
    el.textContent = clean;
  }
  el.dataset.opyBadgeTrim = '1';
}

function scan(root) {
  if (!root || root.nodeType !== 1) return;
  // Badges de Comunidade/Página no cabeçalho: mostra só o nome da origem, sem "Comunidade · "
  if (root.matches?.('.post-community-badge')) compactOriginBadge(root);
  root.querySelectorAll?.('.post-community-badge').forEach(compactOriginBadge);
  // Publicações (.post-copy)
  if (root.matches?.('.post-copy')) attachTranslateControl(root, 'post');
  root.querySelectorAll?.('.post-copy').forEach(el => attachTranslateControl(el, 'post'));
  // Comentários no feed e na folha de comentários (.preview-comment-body p, .ig-cmt-text)
  const cmtSel = '.preview-comment-body p, .ig-cmt-text, .ig-cmt-body p';
  if (root.matches?.(cmtSel)) attachTranslateControl(root, 'comment');
  root.querySelectorAll?.(cmtSel).forEach(el => attachTranslateControl(el, 'comment'));
}

const boot = () => {
  scan(document.body);
  if (typeof MutationObserver === 'function' && document.body) {
    const mo = new MutationObserver(ms => {
      for (const m of ms) {
        for (const n of m.addedNodes) {
          if (n.nodeType === 1) scan(n);
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

window.OpyTranslate = { scan, targets: TARGETS };
})();
