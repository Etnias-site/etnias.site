(function () {
'use strict';
// Cartão de compartilhamento de publicações (estilo X.com) com logo oficial do Etnias.site.
// Suporta todos os tipos de publicação: texto, texto colorido (bgColor), fotos/carrossel, vídeo, repost, enquete e sentimento.

const LOGO_URL = '/assets/opy/icon-192.png';
const LOGO_FALLBACK_URL = '/assets/opy/etnias-logo.png';

const BG_COLOR_GRADIENTS = {
  terracota: ['#b84a27', '#8a3116'],
  floresta: ['#2d5a3c', '#1a3b26'],
  urucum: ['#c93b2b', '#7d1e14'],
  ocre: ['#b87a27', '#7a4c12'],
  noite: ['#261d16', '#0e0a07'],
  rio: ['#176b87', '#0e3d52']
};

const THEMES = {
  light: {
    bg: '#ffffff',
    subBg: '#f6f8f7',
    text: '#0f1419',
    muted: '#536471',
    accent: '#1d9bf0',
    brand: '#a86438',
    border: '#e5e7eb',
    avatarBg: '#1f5c3f',
    avatarFg: '#ffffff',
    pollFill: 'rgba(29, 155, 240, 0.16)'
  },
  dark: {
    bg: '#111916',
    subBg: '#18241f',
    text: '#f2f6f3',
    muted: '#9bb0a4',
    accent: '#4ade80',
    brand: '#d99862',
    border: '#25352d',
    avatarBg: '#2e7d53',
    avatarFg: '#ffffff',
    pollFill: 'rgba(74, 222, 128, 0.18)'
  }
};

function decodeImg(src, useCors = false) {
  return new Promise(resolve => {
    if (!src) return resolve(null);
    const img = new Image();
    if (useCors) img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try { if (typeof img.decode === 'function') await img.decode(); } catch {}
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadImage(src) {
  if (!src || /^data:image\/svg\+xml/i.test(src)) return null;
  if (/^(data:|blob:)/i.test(src)) return decodeImg(src, false);
  let sameOrigin = false;
  try {
    const u = new URL(src, location.href);
    sameOrigin = u.origin === location.origin;
  } catch {
    sameOrigin = src.startsWith('/');
  }
  if (sameOrigin && typeof fetch === 'function') {
    try {
      const res = await fetch(src, { credentials: 'same-origin' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0 && (!blob.type || /^image\//i.test(blob.type))) {
          const objUrl = URL.createObjectURL(blob);
          const img = await decodeImg(objUrl, false);
          if (img) { img._opyObjUrl = objUrl; return img; }
          URL.revokeObjectURL(objUrl);
        }
      }
    } catch {}
    return decodeImg(src, false);
  }
  return decodeImg(src, true);
}

function releaseLoadedImage(img) {
  if (img && img._opyObjUrl) {
    try { URL.revokeObjectURL(img._opyObjUrl); } catch {}
    delete img._opyObjUrl;
  }
}

function captureVideoFrame(videoEl) {
  try {
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) return '';
    const c = document.createElement('canvas');
    c.width = videoEl.videoWidth;
    c.height = videoEl.videoHeight;
    c.getContext('2d').drawImage(videoEl, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } catch {
    return '';
  }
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

function measureLinesHeight(lines, lineH) {
  let h = 0;
  for (const ln of lines) h += ln === '' ? Math.round(lineH * 0.58) : lineH;
  return h;
}

async function renderShareCanvas(post, themeKey = 'light') {
  const T = THEMES[themeKey] || THEMES.light;
  const W = 1080;
  const PAD = 68;
  const INNER = W - PAD * 2;
  const FONT_SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  const [logoPrimary, avatarImg, photoImg, repostPhotoImg] = await Promise.all([
    loadImage(LOGO_URL),
    loadImage(post.avatar || ''),
    loadImage(post.photoUrl || ''),
    loadImage(post.repost?.photoUrl || '')
  ]);
  const logoImg = logoPrimary || await loadImage(LOGO_FALLBACK_URL);
  try {

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');

  const cleanText = cleanPostText(post.text || '');
  const bgColors = (!photoImg && !post.isVideo && !post.poll?.length && post.bgColor && BG_COLOR_GRADIENTS[post.bgColor])
    ? BG_COLOR_GRADIENTS[post.bgColor]
    : null;

  // Sentimento (opcional)
  const feelingH = post.feeling ? 42 : 0;

  // Bloco de texto principal (normal ou cartão colorido)
  let bodyFontSize = cleanText.length > 520 ? 31 : cleanText.length > 260 ? 35 : 40;
  let lineH = Math.round(bodyFontSize * 1.42);
  let clippedLines = [];
  let bgCardH = 0;
  let textHeight = 0;

  if (cleanText) {
    if (bgColors) {
      bodyFontSize = cleanText.length > 180 ? 38 : cleanText.length > 90 ? 44 : 52;
      lineH = Math.round(bodyFontSize * 1.38);
      mctx.font = `700 ${bodyFontSize}px ${FONT_SANS}`;
      const raw = wrapParagraphs(mctx, cleanText, INNER - 112);
      clippedLines = raw.slice(0, 14);
      if (raw.length > 14 && clippedLines.length) {
        clippedLines[clippedLines.length - 1] = clippedLines[clippedLines.length - 1].replace(/\s*\S*$/, '') + '…';
      }
      textHeight = measureLinesHeight(clippedLines, lineH);
      bgCardH = Math.max(400, textHeight + 136);
    } else {
      mctx.font = `400 ${bodyFontSize}px ${FONT_SANS}`;
      const maxLines = (photoImg || post.repost || post.poll?.length) ? 22 : 30;
      const raw = wrapParagraphs(mctx, cleanText, INNER);
      clippedLines = raw.slice(0, maxLines);
      if (raw.length > maxLines && clippedLines.length) {
        clippedLines[clippedLines.length - 1] = clippedLines[clippedLines.length - 1].replace(/\s*\S*$/, '') + '…';
      }
      textHeight = measureLinesHeight(clippedLines, lineH);
    }
  }

  // Foto ou capa de vídeo (sempre proporcional, sem cortar a imagem pela metade)
  let photoH = 0;
  if (photoImg && photoImg.naturalWidth > 0 && photoImg.naturalHeight > 0) {
    const ratio = photoImg.naturalHeight / photoImg.naturalWidth;
    photoH = Math.min(1200, Math.max(220, Math.round(INNER * ratio)));
  } else if (post.isVideo) {
    photoH = 380;
  }

  // Enquete (poll)
  const pollItems = Array.isArray(post.poll) ? post.poll.slice(0, 6) : [];
  const pollH = pollItems.length ? (pollItems.length * 76 + 16) : 0;

  // Repost
  let repostLines = [];
  let repostTextH = 0;
  let repostPhotoH = 0;
  let repostBoxH = 0;
  if (post.repost) {
    const rText = cleanPostText(post.repost.text || '');
    if (rText) {
      mctx.font = `400 30px ${FONT_SANS}`;
      const rawR = wrapParagraphs(mctx, rText, INNER - 64);
      repostLines = rawR.slice(0, 16);
      if (rawR.length > 16 && repostLines.length) {
        repostLines[repostLines.length - 1] = repostLines[repostLines.length - 1].replace(/\s*\S*$/, '') + '…';
      }
      repostTextH = measureLinesHeight(repostLines, 42);
    }
    if (repostPhotoImg && repostPhotoImg.naturalWidth > 0 && repostPhotoImg.naturalHeight > 0) {
      repostPhotoH = Math.min(1050, Math.max(200, Math.round((INNER - 64) * (repostPhotoImg.naturalHeight / repostPhotoImg.naturalWidth))));
    }
    repostBoxH = 74 + (repostTextH ? repostTextH + 18 : 0) + (repostPhotoH ? repostPhotoH + 18 : 0) + 18;
  }

  const headerH = 122;
  const footerH = 74;
  let contentH = feelingH;
  if (bgColors) contentH += bgCardH + 24;
  else if (textHeight) contentH += textHeight + 28;
  if (photoH) contentH += photoH + 28;
  if (pollH) contentH += pollH + 20;
  if (repostBoxH) contentH += repostBoxH + 24;
  if (contentH === 0) contentH = 160;

  const H = Math.max(760, PAD + headerH + contentH + footerH + PAD - 12);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Fundo do cartão
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);

  // Cabeçalho: Avatar + Nome + @usuário (esquerda) | Casinha + etnias.site (direita)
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
    ctx.font = `700 38px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initialsOf(post.author), avX + avSize / 2, avY + avSize / 2 + 2);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
  ctx.strokeStyle = T.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Marca no topo direito: casinha proporcional + etnias.site na cor de terra
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.font = `800 34px ${FONT_SANS}`;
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

  // Nome + selo verificado + @usuário
  const textStartX = avX + avSize + 24;
  const maxNameW = brandRight - brandW - logoW - 36 - textStartX;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 35px ${FONT_SANS}`;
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
  ctx.font = `400 28px ${FONT_SANS}`;
  ctx.fillStyle = T.muted;
  ctx.fillText(handle, textStartX, avY + 80);

  // Cursor vertical do corpo
  let y = PAD + headerH;

  // 1. Sentimento
  if (post.feeling) {
    ctx.font = `600 26px ${FONT_SANS}`;
    ctx.fillStyle = T.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(post.feeling, PAD, y + 24);
    y += feelingH;
  }

  // 2. Corpo: texto colorido (post-bg-card) OU texto normal
  if (bgColors && clippedLines.length) {
    const grad = ctx.createLinearGradient(PAD, y, PAD + INNER, y + bgCardH);
    grad.addColorStop(0, bgColors[0]);
    grad.addColorStop(1, bgColors[1]);
    ctx.save();
    drawRoundedRect(ctx, PAD, y, INNER, bgCardH, 28);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    ctx.font = `700 ${bodyFontSize}px ${FONT_SANS}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    let ty = y + Math.round((bgCardH - textHeight) / 2) + Math.round(bodyFontSize * 0.88);
    for (const ln of clippedLines) {
      if (ln === '') {
        ty += Math.round(lineH * 0.58);
        continue;
      }
      ctx.fillText(ln, PAD + INNER / 2, ty);
      ty += lineH;
    }
    ctx.textAlign = 'left';
    y += bgCardH + 24;
  } else if (clippedLines.length) {
    let ty = y + Math.round(bodyFontSize * 0.85);
    ctx.font = `400 ${bodyFontSize}px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    for (const ln of clippedLines) {
      if (ln === '') {
        ty += Math.round(lineH * 0.58);
        continue;
      }
      let x = PAD;
      for (const tok of tokenizeLine(ln)) {
        ctx.fillStyle = tok.accent ? T.accent : T.text;
        ctx.fillText(tok.text, x, ty);
        x += ctx.measureText(tok.text).width;
      }
      ty += lineH;
    }
    y += textHeight + 28;
  }

  // 3. Foto ou vídeo da publicação
  if (photoH > 0) {
    ctx.save();
    drawRoundedRect(ctx, PAD, y, INNER, photoH, 24);
    ctx.clip();
    if (photoImg && photoImg.naturalWidth > 0) {
      ctx.fillStyle = T.subBg;
      ctx.fillRect(PAD, y, INNER, photoH);
      const scale = Math.min(INNER / photoImg.naturalWidth, photoH / photoImg.naturalHeight);
      const dw = photoImg.naturalWidth * scale;
      const dh = photoImg.naturalHeight * scale;
      ctx.drawImage(photoImg, PAD + (INNER - dw) / 2, y + (photoH - dh) / 2, dw, dh);
    } else {
      const vGrad = ctx.createLinearGradient(PAD, y, PAD + INNER, y + photoH);
      vGrad.addColorStop(0, '#1c2b23');
      vGrad.addColorStop(1, '#0f1713');
      ctx.fillStyle = vGrad;
      ctx.fillRect(PAD, y, INNER, photoH);
    }
    if (post.isVideo) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.arc(PAD + INNER / 2, y + photoH / 2, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(PAD + INNER / 2 - 16, y + photoH / 2 - 24);
      ctx.lineTo(PAD + INNER / 2 - 16, y + photoH / 2 + 24);
      ctx.lineTo(PAD + INNER / 2 + 26, y + photoH / 2);
      ctx.closePath();
      ctx.fill();
    }
    if (post.extraPhotosCount > 0) {
      const pill = `+${post.extraPhotosCount} foto${post.extraPhotosCount > 1 ? 's' : ''}`;
      ctx.font = `700 24px ${FONT_SANS}`;
      const pw = ctx.measureText(pill).width + 32;
      drawRoundedRect(ctx, PAD + INNER - pw - 18, y + photoH - 58, pw, 42, 21);
      ctx.fillStyle = 'rgba(15,20,25,0.78)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pill, PAD + INNER - pw / 2 - 18, y + photoH - 37);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();
    drawRoundedRect(ctx, PAD, y, INNER, photoH, 24);
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 2;
    ctx.stroke();
    y += photoH + 28;
  }

  // 4. Enquete (poll)
  if (pollItems.length) {
    const totalVotes = pollItems.reduce((s, o) => s + (Number(o.votes) || 0), 0);
    for (const opt of pollItems) {
      const pct = totalVotes > 0 ? Math.round(((Number(opt.votes) || 0) / totalVotes) * 100) : 0;
      ctx.save();
      drawRoundedRect(ctx, PAD, y, INNER, 60, 14);
      ctx.fillStyle = T.subBg;
      ctx.fill();
      ctx.clip();
      if (pct > 0) {
        ctx.fillStyle = T.pollFill;
        ctx.fillRect(PAD, y, Math.round((INNER * pct) / 100), 60);
      }
      ctx.restore();
      drawRoundedRect(ctx, PAD, y, INNER, 60, 14);
      ctx.strokeStyle = T.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = `600 26px ${FONT_SANS}`;
      ctx.fillStyle = T.text;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(String(opt.label || '').slice(0, 52), PAD + 22, y + 30);
      if (totalVotes > 0) {
        ctx.textAlign = 'right';
        ctx.fillStyle = T.muted;
        ctx.fillText(`${pct}%`, PAD + INNER - 22, y + 30);
        ctx.textAlign = 'left';
      }
      y += 76;
    }
    ctx.textBaseline = 'alphabetic';
    y += 16;
  }

  // 5. Repost citado
  if (post.repost && repostBoxH > 0) {
    ctx.save();
    drawRoundedRect(ctx, PAD, y, INNER, repostBoxH, 20);
    ctx.fillStyle = T.subBg;
    ctx.fill();
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    let ry = y + 46;
    ctx.font = `700 28px ${FONT_SANS}`;
    ctx.fillStyle = T.text;
    ctx.textAlign = 'left';
    ctx.fillText(`🔁 ${post.repost.author || 'Publicação original'}`, PAD + 32, ry);
    ry += 28;
    if (repostLines.length) {
      ctx.font = `400 30px ${FONT_SANS}`;
      ry += 24;
      for (const ln of repostLines) {
        if (ln === '') { ry += 24; continue; }
        ctx.fillStyle = T.text;
        ctx.fillText(ln, PAD + 32, ry);
        ry += 42;
      }
      ry += 10;
    }
    if (repostPhotoImg && repostPhotoH > 0) {
      const rx = PAD + 32;
      const rw = INNER - 64;
      ctx.save();
      drawRoundedRect(ctx, rx, ry, rw, repostPhotoH, 16);
      ctx.clip();
      ctx.fillStyle = T.bg;
      ctx.fillRect(rx, ry, rw, repostPhotoH);
      const sc = Math.min(rw / repostPhotoImg.naturalWidth, repostPhotoH / repostPhotoImg.naturalHeight);
      const dw = repostPhotoImg.naturalWidth * sc;
      const dh = repostPhotoImg.naturalHeight * sc;
      ctx.drawImage(repostPhotoImg, rx + (rw - dw) / 2, ry + (repostPhotoH - dh) / 2, dw, dh);
      ctx.restore();
    }
    y += repostBoxH + 24;
  }

  // Rodapé discreto
  const footY = H - PAD - 12;
  ctx.strokeStyle = T.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, footY - 38);
  ctx.lineTo(W - PAD, footY - 38);
  ctx.stroke();

  ctx.font = `500 24px ${FONT_SANS}`;
  ctx.fillStyle = T.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(post.dateText || 'Publicado na rede Etnias', PAD, footY);
  ctx.textAlign = 'right';
  ctx.fillStyle = T.brand;
  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.fillText('https://etnias.site', W - PAD, footY);

  return canvas;
  } finally {
    releaseLoadedImage(logoPrimary);
    if (logoImg !== logoPrimary) releaseLoadedImage(logoImg);
    releaseLoadedImage(avatarImg);
    releaseLoadedImage(photoImg);
    releaseLoadedImage(repostPhotoImg);
  }
}

function firstPhotoFromPostObj(p) {
  if (!p) return { url: '', extra: 0 };
  if (Array.isArray(p.images) && p.images.length) return { url: p.images[0], extra: Math.max(0, p.images.length - 1) };
  if (p.image) return { url: p.image, extra: 0 };
  if (Array.isArray(p.photos) && p.photos.length) {
    const u = typeof p.photos[0] === 'string' ? p.photos[0] : (p.photos[0]?.url || '');
    return { url: u, extra: Math.max(0, p.photos.length - 1) };
  }
  if (p.media?.kind === 'image' && p.media.url) return { url: p.media.url, extra: 0 };
  return { url: '', extra: 0 };
}

function directCopyInCard(card) {
  if (!card) return null;
  const allCopies = card.querySelectorAll('.post-copy');
  for (const el of allCopies) {
    if (!el.closest('.post-repost-card')) return el;
  }
  return card.querySelector('.post-text, .post-body p, .preview-body p');
}

function extractPostFromCard(card) {
  const id = String(card?.id || '').replace(/^post-/, '');
  const statePosts = window.OpyShared?.state?.posts || [];
  const p = statePosts.find(x => x && x.id === id);

  // Sempre lemos também o DOM do card como complemento (ex.: frame de vídeo, bgColor visível, texto em perfil/comunidade)
  const copyEl = directCopyInCard(card);
  const domText = (copyEl?.innerText || copyEl?.textContent || '').trim();
  const domBgColor = copyEl?.dataset?.bgColor || '';
  const domFeeling = (card?.querySelector(':scope > .post-feeling')?.textContent || '').trim();

  // Mídia direta do card (ignorando mídia dentro do repost e placeholders SVG vazios)
  const validImgSrc = im => {
    const s = im?.currentSrc || im?.getAttribute?.('src') || im?.src || '';
    return s && !/^data:image\/svg\+xml/i.test(s) ? s : '';
  };
  const mediaImgs = [...(card?.querySelectorAll('.post-media img, .post-carousel img, .preview-media img') || [])]
    .filter(im => !im.closest('.post-repost-card') && validImgSrc(im));
  const videoEl = [...(card?.querySelectorAll('video') || [])].find(v => !v.closest('.post-repost-card')) || null;
  const domPhoto = validImgSrc(mediaImgs[0]) || videoEl?.poster || captureVideoFrame(videoEl) || '';
  const domExtraPhotos = Math.max(0, mediaImgs.length - 1);

  if (p) {
    const pg = p.page && !p.pageVisitorPost ? p.page : null;
    const ph = firstPhotoFromPostObj(p);
    const isVideo = p.media?.kind === 'video' || !!videoEl;
    const photoUrl = ph.url || (isVideo ? (p.media?.poster || videoEl?.poster || captureVideoFrame(videoEl) || '') : domPhoto);
    const extraPhotosCount = ph.url ? ph.extra : domExtraPhotos;
    const dateStr = p.createdAt
      ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(p.createdAt))
      : '';
    const poll = p.poll?.options
      ? p.poll.options.map((opt, idx) => ({ label: opt, votes: p.poll.counts?.[idx] || 0 }))
      : null;
    const repost = p.repostOf ? (() => {
      const rph = firstPhotoFromPostObj(p.repostOf);
      return {
        author: p.repostOf.author || 'Publicação original',
        text: p.repostOf.text || '',
        photoUrl: rph.url || ''
      };
    })() : null;
    return {
      id: p.id,
      author: pg ? pg.name : (p.author || 'Etnias'),
      username: pg ? '' : (p.authorUsername || p.username || ''),
      handle: pg ? 'Página no Etnias' : (p.authorUsername ? '@' + p.authorUsername : (p.author ? '@' + p.author.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '') : 'etnias.site')),
      avatar: pg ? (pg.avatar || '') : (p.avatar || ''),
      verified: !!p.verified,
      feeling: p.feeling ? `Sentindo-se ${p.feeling}` : domFeeling,
      bgColor: p.bgColor || domBgColor,
      text: p.text || domText,
      photoUrl,
      extraPhotosCount,
      isVideo,
      poll,
      repost,
      dateText: dateStr,
      shareUrl: location.origin + (p.audience === 'public' ? '/p/' + encodeURIComponent(p.id) + '/' : '/#post-' + p.id)
    };
  }

  // Fallback completo via DOM (funciona em Perfil, Comunidades, Páginas e posts carregados via "Carregar mais")
  const nameEl = card?.querySelector('.preview-author .author-name-btn');
  const author = (nameEl?.childNodes?.[0]?.textContent || nameEl?.textContent || 'Etnias').trim();
  const avatar = card?.querySelector('.preview-author .author-trigger img')?.src || '';
  const verified = !!card?.querySelector('.preview-author .verified-badge');
  const dateText = card?.querySelector('.preview-author small')?.title || card?.querySelector('.preview-author small')?.textContent || '';

  const pollBtns = [...(card?.querySelectorAll('.post-poll button') || [])];
  const poll = pollBtns.length ? pollBtns.map(b => {
    const raw = (b.textContent || '').trim();
    const m = raw.match(/^(.*?)·\s*(\d+)\s*voto/i);
    return m ? { label: m[1].trim(), votes: Number(m[2]) || 0 } : { label: raw, votes: 0 };
  }) : null;

  const repCard = card?.querySelector('.post-repost-card');
  const repost = repCard ? {
    author: (repCard.querySelector('.post-repost-head .author-name-btn, .post-repost-head span')?.textContent || '').replace(/^🔁\s*/, '').trim(),
    text: (repCard.querySelector('.post-copy')?.innerText || repCard.querySelector('.post-copy')?.textContent || '').trim(),
    photoUrl: repCard.querySelector('.post-media img')?.src || ''
  } : null;

  return {
    id: id || 'etnias',
    author,
    handle: '@' + author.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ''),
    avatar,
    verified,
    feeling: domFeeling,
    bgColor: domBgColor,
    text: domText,
    photoUrl: domPhoto,
    extraPhotosCount: domExtraPhotos,
    isVideo: !!videoEl,
    poll,
    repost,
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
    window.OpyShared?.toast?.('Imagem salva! Pronta para postar no Instagram, Facebook ou WhatsApp.');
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
