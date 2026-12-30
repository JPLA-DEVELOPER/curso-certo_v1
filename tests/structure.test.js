import assert from 'node:assert/strict';
import test from 'node:test';
import { split } from '../src/services/structure.js';

test('mantém título, artigo e tabela', () => {
  const out = split(`CAPÍTULO I\nArt. 1 ${'a '.repeat(50)}\n§ 1 parágrafo do primeiro\nArt. 2 ${'b '.repeat(50)}\n| x | y |\n| 1 | 2 |\nCAPÍTULO II\nArt. 3 fim`, 160);
  assert.ok(out[0].startsWith('CAPÍTULO I\nArt. 1') && out[0].includes('§ 1'));
  assert.ok(out.some((c) => c.includes('| x | y |\n| 1 | 2 |')));
  assert.equal(out.at(-1), 'CAPÍTULO II\nArt. 3 fim');
});
