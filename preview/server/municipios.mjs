// Malha municipal oficial do IBGE (sob demanda por UF, com cache em memória e destaque para a Ilha do Marajó — PA).

const VALID_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

// 16 municípios oficiais da Mesorregião do Marajó (IBGE · PA)
const MARAJO_IDS = new Set([
  '1500305', // Afuá
  '1500701', // Anajás
  '1501105', // Bagre
  '1501808', // Breves
  '1502004', // Cachoeira do Arari
  '1502509', // Chaves
  '1502806', // Curralinho
  '1503101', // Gurupá
  '1504505', // Melgaço
  '1504901', // Muaná
  '1505700', // Ponta de Pedras
  '1505809', // Portel
  '1506302', // Salvaterra
  '1506401', // Santa Cruz do Arari
  '1507706', // São Sebastião da Boa Vista
  '1507904', // Soure
]);

const cache = new Map(); // uf -> { at, data }
const TTL_MS = 24 * 60 * 60 * 1000;

function round4(n) {
  return Math.round(Number(n) * 10000) / 10000;
}

function extractRings(geom) {
  const rings = [];
  if (!geom || !Array.isArray(geom.coordinates)) return rings;
  const pushRing = raw => {
    if (!Array.isArray(raw) || raw.length < 3) return;
    // GeoJSON vem como [lng, lat]; convertemos para [lat, lng] com 4 casas decimais
    const out = [];
    let prevLa = null, prevLn = null;
    for (const pt of raw) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const la = round4(pt[1]);
      const ln = round4(pt[0]);
      if (la === prevLa && ln === prevLn) continue;
      out.push([la, ln]);
      prevLa = la; prevLn = ln;
    }
    if (out.length >= 3) rings.push(out);
  };
  if (geom.type === 'Polygon') {
    if (geom.coordinates[0]) pushRing(geom.coordinates[0]);
  } else if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates) {
      if (poly?.[0]) pushRing(poly[0]);
    }
  }
  return rings;
}

function ringCentroidAndBbox(rings) {
  let minLa = 90, maxLa = -90, minLn = 180, maxLn = -180;
  let bestRing = rings[0] || [];
  for (const r of rings) {
    if (r.length > bestRing.length) bestRing = r;
    for (const [la, ln] of r) {
      if (la < minLa) minLa = la;
      if (la > maxLa) maxLa = la;
      if (ln < minLn) minLn = ln;
      if (ln > maxLn) maxLn = ln;
    }
  }
  let sLa = 0, sLn = 0;
  for (const [la, ln] of bestRing) { sLa += la; sLn += ln; }
  const n = bestRing.length || 1;
  return {
    center: [round4(sLa / n), round4(sLn / n)],
    bbox: [round4(minLa), round4(minLn), round4(maxLa), round4(maxLn)],
  };
}

export async function guardiaoMunicipiosView(ufRaw) {
  const uf = String(ufRaw || '').trim().toUpperCase();
  if (!VALID_UFS.has(uf)) {
    return { uf: '', total: 0, municipios: [], error: 'UF inválida.' };
  }
  const hit = cache.get(uf);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 12000);
  try {
    const [meshRes, namesRes] = await Promise.all([
      fetch(`https://servicodados.ibge.gov.br/api/v3/malhas/estados/${uf}?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=minima`, { signal: ac.signal }),
      fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`, { signal: ac.signal }),
    ]);
    if (!meshRes.ok) throw Error(`IBGE malhas HTTP ${meshRes.status}`);
    const mesh = await meshRes.json();
    const namesArr = namesRes.ok ? await namesRes.json() : [];
    const nameMap = new Map();
    if (Array.isArray(namesArr)) {
      for (const m of namesArr) {
        if (m?.id) nameMap.set(String(m.id), String(m.nome || ''));
      }
    }
    const features = Array.isArray(mesh?.features) ? mesh.features : [];
    const municipios = [];
    for (const f of features) {
      const id = String(f?.properties?.codarea || f?.id || '');
      const rings = extractRings(f?.geometry);
      if (!rings.length) continue;
      const { center, bbox } = ringCentroidAndBbox(rings);
      municipios.push({
        id,
        nome: nameMap.get(id) || id,
        uf,
        marajo: MARAJO_IDS.has(id),
        center,
        bbox,
        rings,
      });
    }
    const payload = { uf, total: municipios.length, fonte: 'IBGE · Malha Municipal Oficial', municipios };
    cache.set(uf, { at: Date.now(), data: payload });
    return payload;
  } catch (err) {
    if (hit) return hit.data;
    return { uf, total: 0, municipios: [], error: err?.message || 'Falha ao consultar malha do IBGE.' };
  } finally {
    clearTimeout(timer);
  }
}
