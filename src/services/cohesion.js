// Conferência feita pelo próprio sistema: tópicos, parágrafos e questões repetidos
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\[\[[^\]]*\]\]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const same = (a, b) => {
  const x = new Set(a.split(' ')); const y = new Set(b.split(' '));
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both) >= 0.85;
};

export function repetitions(markdown, questions = []) {
  const found = [];
  const titles = new Set();
  const paragraphs = [];
  let stage = '';
  for (const line of String(markdown).split('\n')) {
    if (/^# /.test(line)) stage = line;
    else if (/^##+ /.test(line)) {
      // o mesmo título pode voltar em outra etapa (ex.: no Resumo), mas não dentro da mesma
      const key = `${stage}|${norm(line)}`;
      if (titles.has(key)) found.push({ question: null, quote: line, problem: 'Tópico repetido na mesma etapa.' });
      titles.add(key);
    } else if (!/^\s*([>|\-`]|\d+\.)/.test(line)) {
      // quadros, listas e tabelas retomam o texto de propósito: só parágrafos são comparados
      const text = norm(line);
      if (text.split(' ').length < 12) continue;
      if (paragraphs.some((p) => same(p, text))) found.push({ question: null, quote: line.trim(), problem: 'Parágrafo repetido (igual ou quase igual a outro da aula).' });
      paragraphs.push(text);
    }
  }
  const asked = [];
  questions.forEach((q, i) => {
    const text = norm([q.statement, ...(q.options ?? []).map((o) => o.text)].join(' '));
    const twin = asked.findIndex((p) => p === text || (text.split(' ').length >= 8 && same(p, text)));
    if (twin >= 0) found.push({ question: q.num ?? i + 1, quote: q.statement, problem: `Questão repetida (igual à questão ${twin + 1}).` });
    asked.push(text);
  });
  return found;
}

export function requireCohesion(markdown, questions) {
  const found = repetitions(markdown, questions);
  if (found.length) throw new Error(`aula com repetição: ${found.slice(0, 3).map((f) => `${f.problem} "${f.quote.slice(0, 60)}"`).join(' | ')}`);
}
