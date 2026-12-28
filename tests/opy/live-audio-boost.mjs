import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Live: aplica ganho + DynamicsCompressorNode + autoGainControl e corrige áudio mudo do convidado no Chrome/Android', () => {
  const src = readFileSync('preview/live.js', 'utf8');
  assert.match(src, /createDynamicsCompressor\(\)/, 'deve usar DynamicsCompressorNode para evitar saturação e levantar voz baixa');
  assert.match(src, /createGain\(\)/, 'deve usar GainNode na mistura da live');
  assert.match(src, /audioCtx\.resume\(\)/, 'deve garantir audioCtx.resume() ao iniciar a composição da live');
  assert.match(src, /autoGainControl:true/, 'deve habilitar autoGainControl na captura de áudio');
  assert.match(src, /media\.volume=1/, 'deve forçar volume máximo (1.0) no player da live');
  assert.match(src, /comp\.guestStream!==stream/, 'não deve destruir e recriar o <video> do convidado quando chega a 2ª faixa (áudio)');
  assert.match(src, /createMediaStreamSource\(stream\)/, 'deve conectar o mesmo stream ancorado no <video> do convidado para evitar bug crbug.com/933677');
});
