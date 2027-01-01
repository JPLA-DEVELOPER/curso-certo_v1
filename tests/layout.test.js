import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_STYLE, layoutText, requireLayout } from '../src/services/layout.js';
import { skipReason } from '../src/workers/schedule.js';
import { contentSchema } from '../src/schemas/contentSchema.js';

const good = '# Mapa\n> [!mapa] a\n> [!pergunta] b\n> [!como-ler]\n# Entenda\n# Decida\n# Treine\n# Resumo\n> [!resumo]\n> - c';

test('o estilo salvo no painel substitui o padrão', () => {
  assert.ok(layoutText('').includes(DEFAULT_STYLE));
  const custom = layoutText('Use frases curtas.');
  assert.ok(custom.includes('Use frases curtas.') && !custom.includes(DEFAULT_STYLE) && custom.includes('[!mapa]'));
});
test('aula sem bloco obrigatório é recusada', () => {
  requireLayout(good);
  assert.throws(() => requireLayout(good.replace('> [!mapa] a', '')), /\[!mapa\]/);
  assert.throws(() => requireLayout(good.replace('> [!resumo]', '')), /resumo/);
});
test('aceita de 10 a 30 questões', () => {
  const q = { kind: 'certo_errado', statement: 'Enunciado de teste.', answer: 'C', comment: 'Explicação de teste.' };
  const ok = (n) => contentSchema.safeParse({ summary_md: 'x'.repeat(200), source_note: 'fonte de teste', questions: Array(n).fill(q) }).success;
  assert.deepEqual([9, 10, 30, 31].map(ok), [false, true, true, false]);
});
test('agendamento só roda no modo API e sem pausa', async () => {
  const db = (saved) => ({ query: async () => ({ rows: Object.entries(saved).map(([key, value]) => ({ key, value })) }) });
  const via = (v) => JSON.stringify(v);
  assert.equal(await skipReason(db({})), '');
  assert.match(await skipReason(db({ ai_routing: via({ via: 'local', tasks: {} }) })), /PC/);
  assert.match(await skipReason(db({ ai_routing: via({ via: 'api', tasks: { aula: { via: 'local' } } }) })), /PC/);
  assert.equal(await skipReason(db({ ai_routing: via({ via: 'local', tasks: { aula: { via: 'api' } } }) })), '');
  assert.match(await skipReason(db({ auto_paused: '1' })), /pausada/);
});
