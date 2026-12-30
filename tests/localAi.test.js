import assert from 'node:assert/strict';
import test from 'node:test';
import { approve } from '../src/services/localAi.js';
import { pick } from '../src/services/localLesson.js';

const opts = { prompt: '[c1] texto', start: 'INICIO-A', end: 'FIM-A' };
test('aprova resposta inteira e recusa corte e citação inventada', () => {
  assert.equal(approve('```json\nINICIO-A\n{"a":"[[c1]]"}\nFIM-A\n```', opts), '{"a":"[[c1]]"}');
  assert.throws(() => approve('INICIO-A\n{"a":1}', opts), /faltou/);
  assert.throws(() => approve('INICIO-A {"a":"[[c9]]"} FIM-A', opts), /c9/);
});
test('escolhe os trechos do assunto dentro do limite', () => {
  assert.equal(pick('[c1] sobre licitação pública\n\n[c2] sobre crase', 'uso da crase', 20), '[c2] sobre crase');
});
