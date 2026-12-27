import test from 'node:test';
import assert from 'node:assert/strict';
import { guardiaoMunicipiosView } from '../../preview/server/municipios.mjs';

test('guardiao_municipios: rejeita UF inválida sem consultar rede', async () => {
  const res = await guardiaoMunicipiosView('XX');
  assert.equal(res.uf, '');
  assert.equal(res.total, 0);
  assert.deepEqual(res.municipios, []);
  assert.ok(res.error);
});

test('guardiao_municipios: parseia GeoJSON do IBGE, marca Ilha do Marajó e usa cache', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async url => {
    calls++;
    if (String(url).includes('/malhas/')) {
      return {
        ok: true,
        async json() {
          return {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: { codarea: '1507904' },
                geometry: {
                  type: 'Polygon',
                  coordinates: [[[-48.6, -0.7], [-48.4, -0.7], [-48.4, -0.5], [-48.6, -0.5], [-48.6, -0.7]]],
                },
              },
              {
                type: 'Feature',
                properties: { codarea: '1501402' },
                geometry: {
                  type: 'Polygon',
                  coordinates: [[[-48.55, -1.5], [-48.4, -1.5], [-48.4, -1.35], [-48.55, -1.35], [-48.55, -1.5]]],
                },
              },
            ],
          };
        },
      };
    }
    return {
      ok: true,
      async json() {
        return [
          { id: 1507904, nome: 'Soure' },
          { id: 1501402, nome: 'Belém' },
        ];
      },
    };
  };
  try {
    const r1 = await guardiaoMunicipiosView('pa');
    assert.equal(r1.uf, 'PA');
    assert.equal(r1.total, 2);
    const soure = r1.municipios.find(m => m.id === '1507904');
    const belem = r1.municipios.find(m => m.id === '1501402');
    assert.equal(soure?.nome, 'Soure');
    assert.equal(soure?.marajo, true);
    assert.equal(belem?.nome, 'Belém');
    assert.equal(belem?.marajo, false);
    assert.equal(calls, 2);

    // Segunda chamada deve vir do cache sem nova requisição
    const r2 = await guardiaoMunicipiosView('PA');
    assert.equal(r2.total, 2);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});
