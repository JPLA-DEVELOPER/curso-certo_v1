import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { topic } from '../src/schemas/apiSchemas.js';

test('aula aceita o cargo para montar anterior/próxima e recusa parâmetros extras', () => {
  assert.equal(topic.query.safeParse({ roleId: '7' }).data.roleId, 7);
  assert.equal(topic.query.safeParse({}).success, true);
  assert.equal(topic.query.safeParse({ roleId: '7', outro: 'x' }).success, false);
});

test('correções rápidas de usabilidade estão ligadas na interface', async () => {
  const [app, admin, styles] = await Promise.all([
    readFile(new URL('../public/app.js', import.meta.url), 'utf8'),
    readFile(new URL('../public/admin.js', import.meta.url), 'utf8'),
    readFile(new URL('../public/styles.css', import.meta.url), 'utf8'),
  ]);
  for (const text of ['Hoje', 'Continuar de onde parei', 'Resumo do pedido', 'Confirme o e-mail', 'Já paguei, verificar agora', 'lesson-bar', 'PAGE_TITLES']) {
    assert.match(app, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  for (const text of ['Precisa de você', 'Buscar aula', 'Limpar filtros', 'Acesso atual:', 'pendingCount']) {
    assert.match(admin, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(styles, /\.skip-link/);
  assert.match(styles, /\.lesson-bar/);
});

test('etapa 52: navegação móvel, sessão de questões e admin agrupado', async () => {
  const [app, admin, styles, index] = await Promise.all([
    readFile(new URL('../public/app.js', import.meta.url), 'utf8'),
    readFile(new URL('../public/admin.js', import.meta.url), 'utf8'),
    readFile(new URL('../public/styles.css', import.meta.url), 'utf8'),
    readFile(new URL('../public/index.html', import.meta.url), 'utf8'),
  ]);
  for (const text of ['mobile-nav', 'questionSession', 'Próxima questão', 'Chutei', 'Responder novamente']) {
    assert.match(app + index, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  for (const text of ['NAV_GROUPS', 'lessonSection', 'Checklist de publicação', 'Prévia completa como aluno', 'routeFromHash']) {
    assert.match(admin, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(styles, /\.admin-layout/);
  assert.match(styles, /\.mobile-nav/);
});

test('etapa 53: editores estruturados sem separadores digitados', async () => {
  const admin = await readFile(new URL('../public/admin.js', import.meta.url), 'utf8');
  for (const text of ['structuredList', 'syllabusEditor', 'Adicionar cargo', 'Adicionar disciplina', 'Adicionar pergunta', 'Prévia ao digitar', 'guardUnsaved']) {
    assert.match(admin, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.doesNotMatch(admin, /Um por linha|Uma etapa por linha|split\('\|'\)|unpairs|unsyllabus/);
});
