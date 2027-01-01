import test from 'node:test';
import assert from 'node:assert/strict';
import { repetitions } from '../src/services/cohesion.js';
import { reason } from '../src/services/errorReason.js';
import { context, inBackground, live, report, reporters } from '../src/services/taskContext.js';

const text = 'A crase é a fusão da preposição com o artigo feminino e aparece antes de muitas palavras.';

test('aponta parágrafo, tópico e questão repetidos', () => {
  const q = { statement: 'Antes de verbo existe crase na língua portuguesa culta?' };
  const found = repetitions(`# Entenda\n## Regra\n${text}\n## Regra\n${text}`, [q, q]);
  assert.equal(found.length, 3);
});
test('resumo e quadros retomando o conteúdo não são repetição', () => {
  assert.deepEqual(repetitions(`# Entenda\n## Regra\n${text}\n> ${text}\n# Resumo\n## Regra\n- ${text}`), []);
});
test('o motivo do erro é dito em português', () => {
  assert.match(reason(Object.assign(new Error('Gemini 429'), { status: 429 })), /Limite/);
  assert.match(reason(new Error('resposta incompleta (MAX_TOKENS)')), /cortada/);
  assert.equal(reason(Object.assign(new Error('no_sources'), { code: 'no_sources' })), 'no_sources');
  assert.equal(reason(new Error('aula fora do layout: faltam [!mapa]')), 'aula fora do layout: faltam [!mapa]');
});
test('a fase chega à tarefa certa e some quando a fila termina', async () => {
  const seen = [];
  reporters.set(7, (p) => seen.push(p));
  await context.run(7, () => report('Pesquisando fontes'));
  await inBackground(3, async () => { await report('Gerando'); assert.equal(live.get(3), 'Gerando'); });
  assert.deepEqual(seen, ['Pesquisando fontes']);
  assert.equal(live.size, 0);
  reporters.delete(7);
});
