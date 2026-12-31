(function () {
'use strict';
// Cartão de compartilhamento de publicações (estilo X.com) com logo oficial do Etnias.site.
// Gera imagem PNG em alta resolução (1080px) no navegador para compartilhar fora da rede (Instagram, WhatsApp, Stories).

const LOGO_URL = '/assets/opy/icon-192.png';
const LOGO_FALLBACK_URL = '/assets/opy/etnias-logo.png';
const THEMES = {
  light: {
    bg: '#ffffff',
    text: '#0f1419',
    muted: '#536471',
    accent: '#1d9bf0',
    brand: '#163d2c',
    border: '#e5e7eb',
    avatarBg: '#1f5c3f',
    avatarFg: '#ffffff'
  },
  dark: {
    bg: '#111916',
    text: '#f2f6f3',
    muted: '#9bb0a4',
    accent: '#4ade80',
    brand: '#f2f6f3',
    border: '#25352d',
    avatarBg: '#2e7d53',
    avatarFg: '#ffffff'
  }
};

function loadImage(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function initialsOf(name) {
  const parts = String(name || 'E').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'E';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function cleanPostText(raw) {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/:etnia_\d{2}:/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function tokenizeLine(line) {
  const out = [];
  const re = /([#@][\p{L}\p{N}_][\p{L}\p{N}_.]{0,49})/gu;
  let last = 0, m;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push({ text: line.slice(last, m.index), accent: false });
    out.push({ text: m[1], accent: true });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last), accent: false });
  return out;
}

function wrapParagraphs(ctx, text, maxWidth) {
  const paragraphs = cleanPostText(text).split('\n');
  const lines = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width <= maxWidth) {
        cur = test;
      } else {
        if (cur) lines.push(cur);
        // Palavra gigante sem espaço
        if (ctx.measureText(w).width > maxWidth) {
          let chunk = '';
          for (const ch of w) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          cur = chunk;
        } else {
          cur = w;
        }
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

async function renderShareCanvas(post, themeKey = 'light') {
  const T = THEMES[themeKey] || THEMES.light;
  const W = 1080;
  const PAD = 68;
  const INNER = W - PAD * 2;

  const [logoPrimary, avatarImg, photoImg] = await Promise.all([
    loadImage(LOGO_URL),
    loadImage(post.avatar || ''),
    loadImage(post.photoUrl || '')
  ]);
  const logoImg = logoPrimary || await loadImage(LOGO_FALLBACK_URL);

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  const bodyFontSize = (post.text || '').length > 520 ? 31 : (post.text || '').length > 260 ? 35 : 40;
  const lineH = Math.round(bodyFontSize * 1.42);
  mctx.font = `400 ${bodyFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  const lines = wrapParagraphs(mctx, post.text || '', INNER);
  const maxLines = photoImg ? 18 : 28;
  const clippedLines = lines.slice(0, maxLines);
  if (lines.length > maxLines && clippedLines.length) {
    clippedLines[clippedLines.length - 1] = clippedLines[clippedLines.length - 1].replace(/\s*\S*$/, '') + '…';
  }

  let textHeight = 0;
  for (const ln of clippedLines) textHeight += ln === '' ? Math.round(lineH * 0.58) : lineH;

  let photoH = 0;
  if (photoImg && photoImg.naturalWidth > 0 && photoImg.naturalHeight > 0) {
    const ratio = photoImg.naturalHeight / photoImg.naturalWidth;
    photoH = Math.min(600, Math.max(260, Math.round(INNER * ratio)));
  }

  const headerH = 128;
  const footerH = 74;
  const gapAfterText = photoH ? 34 : 18;
  const H = Math.max(760, PAD + headerH + (textHeight ? textHeight + gapAfterText : 0) + (photoH ? photoH + 28 : 0) + footerH + PAD - 12);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Fundo
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);

  // Cabeçalho: Avatar + Nome + @usuário (esquerda) | Logo + etnias.site (direita)
  const avSize = 96;
  const avX = PAD;
  const avY = PAD;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg && avatarImg.naturalWidth > 0) {
    const scale = Math.max(avSize / avatarImg.naturalWidth, avSize / avatarImg.naturalHeight);
    const dw = avatarImg.naturalWidth * scale;
    const dh = avatarImg.naturalHeight * scale;
    ctx.drawImage(avatarImg, avX + (avSize - dw) / 2, avY + (avSize - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = T.avatarBg;
    ctx.fillRect(avX, avY, avSize, avSize);
    ctx.fillStyle = T.avatarFg;
    ctx.font = '700 38px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initialsOf(post.author), avX + avSize / 2, avY + avSize / 2 + 2);
  }
  ctx.restore();

  // Borda sutil no avatar
  ctx.beginPath();
  ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
  ctx.strokeStyle = T.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Marca no canto superior direito: Logo + etnias.site (estilo X.com)
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.font = '800 34px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const brandText = 'etnias.site';
  const brandW = ctx.measureText(brandText).width;
  const brandRight = W - PAD;
  const brandCenterY = avY + avSize / 2;
  ctx.fillStyle = T.brand;
  ctx.fillText(brandText, brandRight, brandCenterY);
  const logoH = 44;
  let logoW = 0;
  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    logoW = Math.round(logoH * (logoImg.naturalWidth / logoImg.naturalHeight));
    const lx = brandRight - brandW - logoW - 12;
    const ly = brandCenterY - logoH / 2;
    ctx.save();
    drawRoundedRect(ctx, lx, ly, logoW, logoH, 10);
    ctx.clip();
    ctx.drawImage(logoImg, lx, ly, logoW, logoH);
    ctx.restore();
  }

  // Nome + @usuário à esquerda
  const textStartX = avX + avSize + 24;
  const maxNameW = brandRight - brandW - logoW - 36 - textStartX;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 35px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = T.text;
  let authorName = String(post.author || 'Etnias');
  while (ctx.measureText(authorName).width > maxNameW && authorName.length > 4) {
    authorName = authorName.slice(0, -2) + '…';
  }
  ctx.fillText(authorName, textStartX, avY + 42);

  if (post.verified) {
    const nw = ctx.measureText(authorName).width;
    const vx = textStartX + nw + 18;
    const vy = avY + 30;
    ctx.beginPath();
    ctx.arc(vx, vy, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#1d9bf0';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(vx - 5, vy);
    ctx.lineTo(vx - 1, vy + 4);
    ctx.lineTo(vx + 6, vy - 4);
    ctx.stroke();
  }

  const handle = post.handle || (post.username ? '@' + String(post.username).replace(/^@/, '') : 'etnias.site');
  ctx.font = '400 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = T.muted;
  ctx.fillText(handle, textStartX, avY + 80);

  // Corpo do texto
  let y = PAD + headerH + bodyFontSize * 0.85;
  ctx.font = `400 ${bodyFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  ctx.textAlign = 'left';
  for (const ln of clippedLines) {
    if (ln === '') {
      y += Math.round(lineH * 0.58);
      continue;
    }
    let x = PAD;
    for (const tok of tokenizeLine(ln)) {
      ctx.fillStyle = tok.accent ? T.accent : T.text;
      ctx.fillText(tok.text, x, y);
      x += ctx.measureText(tok.text).width;
    }
    y += lineH;
  }

  // Foto da publicação (se existir)
  if (photoImg && photoH > 0) {
    const py = y - lineH + gapAfterText;
    ctx.save();
    drawRoundedRect(ctx, PAD, py, INNER, photoH, 24);
    ctx.clip();
    const scale = Math.max(INNER / photoImg.naturalWidth, photoH / photoImg.naturalHeight);
    const dw = photoImg.naturalWidth * scale;
    const dh = photoImg.naturalHeight * scale;
    ctx.drawImage(photoImg, PAD + (INNER - dw) / 2, py + (photoH - dh) / 2, dw, dh);
    ctx.restore();
    drawRoundedRect(ctx, PAD, py, INNER, photoH, 24);
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 2;
    ctx.stroke();
    y = py + photoH + 28;
  }

  // Rodapé discreto
  const footY = H - PAD - 12;
  ctx.strokeStyle = T.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, footY - 38);
  ctx.lineTo(W - PAD, footY - 38);
  ctx.stroke();

  ctx.font = '500 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = T.muted;
  ctx.textAlign = 'left';
  ctx.fillText(post.dateText || 'Publicado na rede Etnias', PAD, footY);
  ctx.textAlign = 'right';
  ctx.fillStyle = T.brand;
  ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('https://etnias.site', W - PAD, footY);

  return canvas;
}

function extractPostFromCard(card) {
  const id = String(card?.id || '').replace(/^post-/, '');
  const statePosts = window.OpyShared?.state?.posts || [];
  const p = statePosts.find(x => x && x.id === id);
  if (p) {
    const pg = p.page && !p.pageVisitorPost ? p.page : null;
    const firstPhoto = (Array.isArray(p.photos) && p.photos[0]?.url)
      || (p.media?.kind === 'image' ? p.media.url : '')
      || '';
    const dateStr = p.createdAt
      ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(p.createdAt))
      : '';
    return {
      id: p.id,
      author: pg ? pg.name : (p.author || 'Etnias'),
      username: pg ? '' : (p.authorUsername || p.username || ''),
      handle: pg ? 'Página no Etnias' : (p.authorUsername ? '@' + p.authorUsername : (p.author ? '@' + p.author.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '') : 'etnias.site')),
      avatar: pg ? (pg.avatar || '') : (p.avatar || ''),
      verified: !!p.verified,
      text: p.text || '',
      photoUrl: firstPhoto,
      dateText: dateStr,
      shareUrl: location.origin + (p.audience === 'public' ? '/p/' + encodeURIComponent(p.id) + '/' : '/#post-' + p.id)
    };
  }
  // Fallback lendo direto do DOM (perfil, comunidades, páginas)
  const nameEl = card?.querySelector('.author-name-btn');
  const author = (nameEl?.childNodes?.[0]?.textContent || nameEl?.textContent || 'Etnias').trim();
  const avatar = card?.querySelector('.author-trigger img')?.src || '';
  const verified = !!card?.querySelector('.verified-badge');
  const textEl = card?.querySelector('.post-text, .post-body p, .preview-body p');
  const text = (textEl?.innerText || textEl?.textContent || '').trim();
  const photoUrl = card?.querySelector('.post-media img, .post-carousel img, .preview-media img')?.src || '';
  const dateText = card?.querySelector('.preview-author small')?.title || card?.querySelector('.preview-author small')?.textContent || '';
  return {
    id: id || 'etnias',
    author,
    handle: '@' + author.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ''),
    avatar,
    verified,
    text,
    photoUrl,
    dateText: dateText.trim(),
    shareUrl: location.origin + (id ? '/p/' + encodeURIComponent(id) + '/' : location.pathname)
  };
}

let activeDlg = null;
async function openShareCardModal(post) {
  if (activeDlg) { try { activeDlg.close(); activeDlg.remove(); } catch {} activeDlg = null; }

  const dlg = document.createElement('dialog');
  dlg.className = 'opy-share-card-dlg';
  dlg.setAttribute('aria-label', 'Compartilhar publicação como imagem');

  const head = document.createElement('div');
  head.className = 'opy-sc-head';
  const title = document.createElement('strong');
  title.textContent = 'Compartilhar fora da rede';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'opy-sc-close';
  closeBtn.setAttribute('aria-label', 'Fechar');
  closeBtn.textContent = '✕';
  closeBtn.onclick = () => dlg.close();
  head.append(title, closeBtn);

  const themeRow = document.createElement('div');
  themeRow.className = 'opy-sc-themes';
  const btnLight = document.createElement('button');
  btnLight.type = 'button';
  btnLight.className = 'opy-sc-chip is-active';
  btnLight.textContent = '☀️ Claro';
  const btnDark = document.createElement('button');
  btnDark.type = 'button';
  btnDark.className = 'opy-sc-chip';
  btnDark.textContent = '🌙 Escuro';
  themeRow.append(btnLight, btnDark);

  const previewWrap = document.createElement('div');
  previewWrap.className = 'opy-sc-preview';
  const statusEl = document.createElement('p');
  statusEl.className = 'opy-sc-status';
  statusEl.textContent = 'Gerando imagem de compartilhamento…';
  previewWrap.append(statusEl);

  const actions = document.createElement('div');
  actions.className = 'opy-sc-actions';
  const btnShare = document.createElement('button');
  btnShare.type = 'button';
  btnShare.className = 'opy-primary';
  btnShare.textContent = 'Compartilhar';
  btnShare.disabled = true;

  const btnDownload = document.createElement('button');
  btnDownload.type = 'button';
  btnDownload.className = 'preview-secondary';
  btnDownload.textContent = 'Baixar PNG';
  btnDownload.disabled = true;

  const btnCopy = document.createElement('button');
  btnCopy.type = 'button';
  btnCopy.className = 'preview-secondary';
  btnCopy.textContent = 'Copiar link';
  btnCopy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(post.shareUrl);
      window.OpyShared?.toast?.('Link copiado ✓');
      btnCopy.textContent = 'Copiado ✓';
      setTimeout(() => { btnCopy.textContent = 'Copiar link'; }, 1800);
    } catch {
      prompt('Link da publicação:', post.shareUrl);
    }
  };
  actions.append(btnShare, btnDownload, btnCopy);

  dlg.append(head, themeRow, previewWrap, actions);
  dlg.addEventListener('close', () => { dlg.remove(); if (activeDlg === dlg) activeDlg = null; });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  document.body.append(dlg);
  activeDlg = dlg;
  dlg.showModal();

  let currentBlob = null;
  let currentUrl = '';
  const paint = async themeKey => {
    btnLight.classList.toggle('is-active', themeKey === 'light');
    btnDark.classList.toggle('is-active', themeKey === 'dark');
    btnShare.disabled = true;
    btnDownload.disabled = true;
    try {
      const canvas = await renderShareCanvas(post, themeKey);
      const blob = await new Promise(res => canvas.toBlob(res, 'image/png', 1));
      if (!blob) throw new Error('Falha ao gerar imagem.');
      currentBlob = blob;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      currentUrl = URL.createObjectURL(blob);
      const img = document.createElement('img');
      img.src = currentUrl;
      img.alt = 'Prévia da imagem para compartilhar no Etnias.site';
      img.className = 'opy-sc-img';
      previewWrap.replaceChildren(img);
      btnShare.disabled = false;
      btnDownload.disabled = false;
    } catch {
      statusEl.textContent = 'Não foi possível gerar a imagem agora. Você pode copiar o link abaixo.';
      previewWrap.replaceChildren(statusEl);
    }
  };

  btnLight.onclick = () => paint('light');
  btnDark.onclick = () => paint('dark');

  const downloadNow = () => {
    if (!currentBlob) return;
    const a = document.createElement('a');
    a.href = currentUrl || URL.createObjectURL(currentBlob);
    a.download = `etnias-${String(post.id || 'post').slice(0, 12)}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    window.OpyShared?.toast?.('Imagem salva! Pronta para postar no Instagram ou WhatsApp.');
  };

  btnDownload.onclick = downloadNow;
  btnShare.onclick = async () => {
    if (!currentBlob) return;
    const file = new File([currentBlob], `etnias-${String(post.id || 'post').slice(0, 12)}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `${post.author} no Etnias.site`,
          text: `${(post.text || '').slice(0, 140)}\n${post.shareUrl}`
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    downloadNow();
  };

  dlg.addEventListener('close', () => { if (currentUrl) URL.revokeObjectURL(currentUrl); });
  paint('light');
}

// Intercepta o botão "Compartilhar" das publicações para abrir o gerador de imagem + link
document.addEventListener('click', e => {
  const btn = e.target?.closest?.('article.preview-post[id^="post-"] button[aria-label="Compartilhar"]');
  if (!btn) return;
  const card = btn.closest('article.preview-post[id^="post-"]');
  if (!card) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  openShareCardModal(extractPostFromCard(card));
}, true);

window.OpyShareCard = { open: openShareCardModal, renderCanvas: renderShareCanvas };
})();
