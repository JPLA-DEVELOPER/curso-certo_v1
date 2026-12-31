// Especificação única e validador do layout das aulas.
export const LAYOUT_VERSION = 'layout-v2';
export const STAGES = ['Mapa', 'Entenda', 'Decida', 'Treine', 'Resumo'];
const BLOCK_KINDS = new Set(['objetivos','aquecimento','pergunta','termo','mapa','figura','fluxo','como-ler','dica','atencao','exemplo','tente','explique','resumo','cartoes','simulador','desafio']);
const VISUAL_KINDS = new Set(['mapa','figura','fluxo']);
const BLOOM = /^(identificar|reconhecer|listar|explicar|descrever|comparar|diferenciar|aplicar|resolver|calcular|analisar|avaliar|justificar|interpretar|classificar|relacionar)\b/i;

export const LAYOUT = `LAYOUT OBRIGATÓRIO ${LAYOUT_VERSION} de "summary_md" (vale sobre qualquer outra instrução de estrutura):
Antes de "# Mapa", abra com "> [!objetivos]" e 2 a 8 itens "> - objetivo", um por seção, até 100 caracteres, começando por verbo observável (identificar, explicar, comparar, aplicar, analisar).
Depois, exatamente nesta ordem e uma única vez: "# Mapa", "# Entenda", "# Decida", "# Treine", "# Resumo".
Linguagem simples, frases curtas, termos principais em **negrito** e um exemplo do cotidiano ou do cargo em cada ideia central. Não repita a mesma explicação em texto, gráfico e resumo.
Cada bloco começa em "> [!tipo] título" e todas as suas linhas começam com "> ". Separe blocos com linha em branco. Use somente estes tipos: objetivos, aquecimento, pergunta, termo, mapa, figura, fluxo, como-ler, dica, atencao, exemplo, tente, explique, resumo, cartoes, simulador, desafio.
Mapa: um [!aquecimento] e um [!mapa]. Entenda: uma seção "## " por objetivo, na ordem do pré-requisito ao complexo. Decida: um [!fluxo] para aplicar a regra. Treine: [!exemplo] resolvido seguido de [!tente] parecido, com resolução depois do enunciado. Resumo: [!resumo] com 2 a 4 pontos e [!explique] com pergunta aberta.
Toda etapa tem exatamente uma pergunta interna: [!aquecimento] no Mapa e [!pergunta] nas demais. Formato: título é a pergunta; 2 a 5 alternativas "> - [ ] errada" e exatamente uma "> - [x] certa"; depois, explicação curta da correção.
Sintaxe: [!termo] Termo — definição na linha seguinte. [!mapa] ideia central: "> - verde :: ramo :: folha; folha" (verde, vermelho, amarelo, azul). [!figura] legenda: "> parte | parte | resultado". [!fluxo] título: "> 1. pergunta da decisão :: saída se a resposta for não". Tabelas Markdown com "|" para comparar. [!como-ler] só quando o visual não for óbvio. [!resumo] 2 a 4 pontos "> - " ao fim de cada seção de Entenda e em Resumo.
Somente quando o assunto pedir: [!cartoes] "> - frente :: verso"; [!simulador] "> - caso :: passo; passo; passo"; [!desafio] "> - frase :: resposta" com 2 a 3 respostas possíveis.
Orçamento visual: no máximo um elemento visual principal por seção e no máximo 18 caixas na aula. Não use Mermaid. Não crie etapa, bloco ou título de etapa fora da especificação.`;

const plain = (v) => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const wordsOf = (v) => plain(v).match(/[a-z0-9]{4,}/g) ?? [];
const wordCount = (v) => (String(v ?? '').match(/\S+/g) ?? []).length;
const cleanLine = (line) => line.replace(/^> ?/, '').trimEnd();

export function parseLesson(markdown = '') {
  const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
  const stages = [];
  let current = { name: 'Preâmbulo', lines: [], startLine: 1 };
  stages.push(current);
  lines.forEach((line, index) => {
    const match = /^# (Mapa|Entenda|Decida|Treine|Resumo)\s*$/.exec(line);
    if (match) { current = { name: match[1], lines: [], startLine: index + 1 }; stages.push(current); }
    else current.lines.push(line);
  });
  for (const stage of stages) stage.text = stage.lines.join('\n').trim();
  const blocks = [];
  let stageName = 'Preâmbulo';
  for (let i = 0; i < lines.length; i += 1) {
    const stageMatch = /^# (Mapa|Entenda|Decida|Treine|Resumo)\s*$/.exec(lines[i]);
    if (stageMatch) { stageName = stageMatch[1]; continue; }
    const match = /^> ?\[!([a-z-]+)\] ?(.*)$/i.exec(lines[i]);
    if (!match) continue;
    const body = [];
    let j = i + 1;
    while (j < lines.length && /^>/.test(lines[j]) && !/^> ?\[!/.test(lines[j])) { body.push(cleanLine(lines[j])); j += 1; }
    blocks.push({ kind: match[1].toLowerCase(), title: match[2].trim(), body, stage: stageName, line: i + 1 });
    i = j - 1;
  }
  const entenda = stages.find((stage) => stage.name === 'Entenda');
  const sections = [];
  if (entenda) {
    let section = null;
    for (const line of entenda.lines) {
      const match = /^## (.+)$/.exec(line);
      if (match) { section = { title: match[1].trim(), lines: [] }; sections.push(section); }
      else if (section) section.lines.push(line);
    }
    for (const section of sections) section.text = section.lines.join('\n').trim();
  }
  return { lines, stages, blocks, sections };
}

const listItems = (block) => block.body.filter((line) => /^(- |\d+\. )/.test(line.trim()))
  .map((line) => line.trim().replace(/^(- |\d+\. )/, '').split('::').map((part) => part.trim()));
const textItems = (block) => block.body.map((line) => line.trim().replace(/^- /, '').trim()).filter(Boolean);
function overlap(a, b) {
  const left = new Set(wordsOf(a)); const right = new Set(wordsOf(b));
  if (!left.size || !right.size) return 0;
  return [...left].filter((word) => right.has(word)).length / Math.min(left.size, right.size);
}

export function validateLessonLayout(markdown = '', { questions = [], citations = null, planSections = [] } = {}) {
  const parsed = parseLesson(markdown);
  const issues = [];
  const add = (severity, code, message, fix, stage = null) => issues.push({ severity, code, message, fix, stage });
  const stageNames = parsed.stages.slice(1).map((stage) => stage.name);
  const byStage = new Map();
  for (const stage of parsed.stages.slice(1)) {
    if (!byStage.has(stage.name)) byStage.set(stage.name, []);
    byStage.get(stage.name).push(stage);
  }
  for (const stage of STAGES) {
    if (!byStage.has(stage)) add('grave', 'missing_stage', `Falta a etapa ${stage}.`, `Adicione "# ${stage}" na ordem obrigatória.`, stage);
    else if (byStage.get(stage).length > 1) add('grave', 'duplicate_stage', `A etapa ${stage} aparece mais de uma vez.`, 'Mantenha uma única ocorrência de cada etapa.', stage);
    else if (wordCount(byStage.get(stage)[0].text) < 20) add('grave', 'empty_stage', `A etapa ${stage} está vazia ou curta demais.`, 'Complete a etapa com conteúdo e a pergunta interna.', stage);
  }
  if (stageNames.length && stageNames.join('|') !== STAGES.filter((stage) => stageNames.includes(stage)).join('|')) {
    add('grave', 'stage_order', 'As etapas estão fora da ordem Mapa, Entenda, Decida, Treine e Resumo.', 'Reordene as etapas sem apagar o conteúdo válido.');
  }
  const blocksIn = (stage, kind = null) => parsed.blocks.filter((block) => block.stage === stage && (!kind || block.kind === kind));
  const objectivesBlock = parsed.blocks.find((block) => block.kind === 'objetivos');
  const objectives = objectivesBlock ? textItems(objectivesBlock) : [];
  if (!objectivesBlock || objectivesBlock.stage !== 'Preâmbulo') {
    add('grave', 'missing_objectives', 'Faltam os objetivos antes do Mapa.', 'Adicione "> [!objetivos]" antes de "# Mapa".', 'Mapa');
  } else {
    if (objectives.length < 2 || objectives.length > 8) add('grave', 'objectives_count', `Há ${objectives.length} objetivo(s); o esperado é de 2 a 8.`, 'Deixe um objetivo curto por seção.', 'Mapa');
    objectives.forEach((objective, index) => {
      if (!BLOOM.test(objective)) add('aviso', 'objective_verb', `O objetivo ${index + 1} não começa com verbo observável.`, 'Comece com identificar, explicar, comparar, aplicar ou analisar.', 'Mapa');
      if (objective.length > 100) add('aviso', 'objective_long', `O objetivo ${index + 1} está longo demais.`, 'Resuma o objetivo em até 100 caracteres.', 'Mapa');
    });
  }
  for (const block of parsed.blocks) {
    if (!BLOCK_KINDS.has(block.kind)) add('grave', 'unknown_block', `Bloco desconhecido "[!${block.kind}]" na linha ${block.line}.`, 'Troque por um tipo previsto no layout ou por texto comum.', block.stage);
  }
  const internalQuestions = parsed.blocks.filter((block) => ['aquecimento', 'pergunta'].includes(block.kind));
  for (const stage of STAGES) {
    const expected = stage === 'Mapa' ? 'aquecimento' : 'pergunta';
    const found = blocksIn(stage, expected);
    if (!found.length) add('grave', 'missing_internal_question', `A etapa ${stage} não tem pergunta interna.`, `Adicione um bloco [!${expected}] com alternativas e correção.`, stage);
    if (found.length > 1) add('aviso', 'extra_internal_question', `A etapa ${stage} tem ${found.length} perguntas internas.`, 'Mantenha uma pergunta principal por etapa.', stage);
  }
  const seenInternal = new Set();
  for (const block of internalQuestions) {
    const options = block.body.map((line) => /^- \[( |x)\] (.+)/i.exec(line.trim())).filter(Boolean);
    const correct = options.filter((option) => option[1].toLowerCase() === 'x').length;
    if (!block.title) add('grave', 'question_without_title', `Pergunta interna sem enunciado na linha ${block.line}.`, 'Coloque a pergunta no título do bloco.', block.stage);
    if (options.length < 2 || options.length > 5) add('grave', 'question_options', `Pergunta interna com ${options.length} alternativa(s) na linha ${block.line}.`, 'Use de 2 a 5 alternativas no formato "- [ ]" e "- [x]".', block.stage);
    if (correct !== 1) add('grave', 'question_answer', `Pergunta interna com ${correct} alternativa(s) marcada(s) como certa(s).`, 'Marque exatamente uma alternativa com [x].', block.stage);
    const explanation = block.body.filter((line) => !/^- \[/.test(line.trim())).join(' ').trim();
    if (wordCount(explanation) < 5) add('aviso', 'question_explanation', 'Pergunta interna sem correção explicada.', 'Explique por que a resposta certa está certa.', block.stage);
    const key = plain(block.title);
    if (key && seenInternal.has(key)) add('aviso', 'duplicate_internal_question', 'Há pergunta interna repetida.', 'Troque a pergunta repetida por outra do objetivo da etapa.', block.stage);
    seenInternal.add(key);
  }
  const maps = blocksIn('Mapa', 'mapa');
  if (!maps.length) add('grave', 'missing_map', 'A etapa Mapa não tem o mapa da aula.', 'Adicione um bloco [!mapa] com ramos e folhas.', 'Mapa');
  for (const block of maps) {
    const rows = listItems(block);
    if (!block.title || rows.length < 2) add('grave', 'invalid_map', 'O mapa precisa de ideia central e pelo menos dois ramos.', 'Use "- cor :: ramo :: folha; folha".', 'Mapa');
    rows.forEach((row) => {
      if (!['verde', 'vermelho', 'amarelo', 'azul'].includes(plain(row[0])) || !row[1] || !row[2]) {
        add('grave', 'invalid_map_row', 'Há ramo do mapa fora do formato cor :: ramo :: folhas.', 'Corrija cor, nome do ramo e folhas.', 'Mapa');
      }
    });
  }
  if (!parsed.sections.length) add('grave', 'missing_sections', 'A etapa Entenda não tem seções "## ".', 'Crie uma seção por objetivo.', 'Entenda');
  if (objectives.length && parsed.sections.length && Math.abs(objectives.length - parsed.sections.length) > 1) {
    add('aviso', 'objectives_sections_mismatch', `${objectives.length} objetivo(s) para ${parsed.sections.length} seção(ões) em Entenda.`, 'Aproxime objetivos e seções: um objetivo principal por seção.', 'Entenda');
  }
  parsed.sections.forEach((section) => {
    const words = wordCount(section.text);
    if (words < 80) add('aviso', 'short_section', `A seção "${section.title}" está curta (${words} palavras).`, 'Inclua conceito, regra, exemplo e erro comum.', 'Entenda');
    if (words > 900) add('aviso', 'long_section', `A seção "${section.title}" está longa (${words} palavras).`, 'Divida a seção ou corte repetição.', 'Entenda');
    if (!/> ?\[!(mapa|figura|fluxo)\]/.test(section.text) && !/^\|/m.test(section.text)) {
      add('aviso', 'section_without_visual', `A seção "${section.title}" não tem elemento visual nem tabela.`, 'Adicione um visual apenas se ele ajudar a comparar, ordenar ou decidir.', 'Entenda');
    }
    if (!/> ?\[!resumo\]/.test(section.text)) add('aviso', 'section_without_summary', `A seção "${section.title}" não fecha com pontos-chave.`, 'Adicione [!resumo] com 2 a 4 pontos.', 'Entenda');
  });
  const flows = blocksIn('Decida', 'fluxo');
  if (!flows.length) add('grave', 'missing_flow', 'A etapa Decida não tem fluxo de decisão.', 'Adicione um bloco [!fluxo] numerado.', 'Decida');
  for (const block of flows) if (listItems(block).length < 2) add('grave', 'invalid_flow', 'O fluxo precisa de pelo menos duas decisões/passos.', 'Use itens numerados com pergunta e saída.', 'Decida');
  if (!blocksIn('Treine', 'exemplo').length) add('grave', 'missing_example', 'A etapa Treine não tem exemplo resolvido.', 'Adicione [!exemplo] com resolução passo a passo.', 'Treine');
  const attempts = blocksIn('Treine', 'tente');
  if (!attempts.length) add('grave', 'missing_attempt', 'A etapa Treine não tem tentativa do aluno.', 'Adicione [!tente] depois do exemplo.', 'Treine');
  attempts.forEach((block) => {
    if (!block.title || wordCount(block.body.join(' ')) < 8) add('grave', 'invalid_attempt', 'O bloco [!tente] precisa de enunciado e resolução.', 'Escreva o enunciado no título e a resolução nas linhas seguintes.', 'Treine');
  });
  const finalSummaries = blocksIn('Resumo', 'resumo');
  if (!finalSummaries.length) add('grave', 'missing_final_summary', 'Falta o resumo final.', 'Adicione [!resumo] com 2 a 4 pontos.', 'Resumo');
  finalSummaries.forEach((block) => {
    const points = textItems(block);
    if (points.length < 2 || points.length > 4) add('aviso', 'final_summary_points', `Resumo final com ${points.length} ponto(s).`, 'Deixe de 2 a 4 pontos-chave.', 'Resumo');
  });
  if (!blocksIn('Resumo', 'explique').length) add('grave', 'missing_explain', 'Falta "Explique com suas palavras".', 'Adicione [!explique] com uma pergunta aberta.', 'Resumo');
  for (const block of parsed.blocks) {
    const rows = listItems(block);
    if (block.kind === 'termo' && (!block.title || wordCount(block.body.join(' ')) < 3)) add('grave', 'invalid_term', 'Bloco [!termo] sem termo ou definição.', 'Use título com o termo e definição na linha seguinte.', block.stage);
    if (block.kind === 'figura' && !block.body.some((line) => line.includes('|'))) add('grave', 'invalid_figure', 'Bloco [!figura] sem partes separadas por "|".', 'Use linhas como "> parte | parte | resultado".', block.stage);
    if (block.kind === 'cartoes' && rows.some((row) => !row[0] || !row[1])) add('grave', 'invalid_cards', 'Há cartão sem frente ou verso.', 'Use "- frente :: verso".', block.stage);
    if (block.kind === 'simulador' && rows.some((row) => !row[0] || (row[1] ?? '').split(';').filter(Boolean).length < 2)) add('grave', 'invalid_simulator', 'Há caso do simulador sem pelo menos dois passos.', 'Use "- caso :: passo; passo; passo".', block.stage);
    if (block.kind === 'desafio') {
      const answers = new Set(rows.map((row) => row[1]).filter(Boolean));
      if (rows.length < 2 || answers.size < 2 || answers.size > 3) add('grave', 'invalid_challenge', 'Desafio precisa de itens e 2 a 3 respostas possíveis.', 'Use "- frase :: resposta".', block.stage);
    }
  }
  const totalWords = wordCount(markdown);
  const visualCount = parsed.blocks.filter((block) => VISUAL_KINDS.has(block.kind)).length + (/^\|/m.test(markdown) ? 1 : 0);
  if (totalWords < 700) add('aviso', 'short_lesson', `Aula curta (${totalWords} palavras).`, 'Confira se todos os itens do edital foram ensinados com exemplo.');
  if (totalWords > 4500) add('aviso', 'long_lesson', `Aula longa (${totalWords} palavras).`, 'Divida em duas aulas ou corte repetição.');
  if (parsed.blocks.length > 18) add('aviso', 'too_many_boxes', `A aula tem ${parsed.blocks.length} caixas/blocos.`, 'Mantenha no máximo 18 e corte o que não muda a aprendizagem.');
  if (visualCount > Math.max(3, parsed.sections.length + 2)) add('aviso', 'too_many_visuals', `A aula tem ${visualCount} elementos visuais/tabelas.`, 'Um visual principal por ideia é suficiente.');
  if (/```mermaid/i.test(markdown)) add('aviso', 'mermaid', 'A aula usa Mermaid.', 'Troque por [!mapa] ou [!fluxo], mais leves e previsíveis.');
  const longParagraphs = String(markdown).split(/\n{2,}/).filter((part) => !/^(#|>|\||- |\d+\. )/.test(part.trim()) && part.length > 700);
  if (longParagraphs.length) add('aviso', 'long_paragraphs', `${longParagraphs.length} parágrafo(s) muito longo(s).`, 'Quebre em frases e parágrafos menores.');

  let citationCoverage = null;
  if (Array.isArray(citations)) {
    const factual = citations.filter((item) => String(item.text ?? '').length > 80);
    const cited = factual.filter((item) => item.ids?.length);
    const unknown = citations.flatMap((item) => item.unknown ?? []);
    citationCoverage = factual.length ? Math.round((100 * cited.length) / factual.length) : null;
    if (unknown.length) add('grave', 'unknown_citations', `Há ${unknown.length} citação(ões) para trechos inexistentes.`, 'Remova ou corrija os IDs citados.');
    if (factual.length && citationCoverage < 70) add('aviso', 'low_citation_coverage', `Só ${citationCoverage}% dos trechos factuais têm citação.`, 'Cite as fontes nos parágrafos factuais ou reduza afirmações sem apoio.');
  }
  const questionList = Array.isArray(questions) ? questions : [];
  if (questionList.length && (questionList.length < 5 || questionList.length > 20)) add('grave', 'questions_count', `Há ${questionList.length} questão(ões); o esperado é de 5 a 20.`, 'Ajuste a quantidade de questões da aula.');
  const seenQuestions = new Set(); const answers = {};
  for (const question of questionList) {
    const key = plain(question.statement);
    if (key && seenQuestions.has(key)) add('grave', 'duplicate_question', 'Há questão repetida.', 'Substitua a questão repetida por outra do objetivo.');
    seenQuestions.add(key);
    answers[question.answer] = (answers[question.answer] ?? 0) + 1;
    if (wordCount(question.comment) < 12) add('aviso', 'short_question_comment', 'Há questão com comentário curto demais.', 'Explique o gabarito e o erro mais provável.');
  }
  if (questionList.length >= 8 && Math.max(...Object.values(answers)) / questionList.length > 0.6) add('aviso', 'answer_distribution', 'As respostas corretas estão concentradas numa letra.', 'Varie a posição do gabarito.');

  const plan = (planSections ?? []).map((item) => typeof item === 'string'
    ? { title: item.split('|')[0]?.trim(), objective: item.split('|').slice(1).join('|').trim() } : item)
    .filter((item) => item?.title || item?.objective);
  const coverage = (plan.length ? plan : objectives.map((objective) => ({ title: objective, objective }))).map((item) => {
    const target = `${item.title ?? ''} ${item.objective ?? ''}`;
    const bestSection = parsed.sections.map((section) => ({ title: section.title, score: overlap(target, `${section.title} ${section.text}`) }))
      .sort((a, b) => b.score - a.score)[0] ?? { title: null, score: 0 };
    const bestQuestion = questionList.map((question, index) => ({ num: question.num ?? index + 1, score: overlap(target, `${question.statement} ${question.comment}`) }))
      .sort((a, b) => b.score - a.score)[0] ?? { num: null, score: 0 };
    const status = bestSection.score >= 0.35 && (!questionList.length || bestQuestion.score >= 0.2) ? 'coberto'
      : bestSection.score >= 0.18 ? 'fraco' : 'ausente';
    return { item: item.title || item.objective, objective: item.objective || null, section: bestSection.title,
      sectionScore: Math.round(bestSection.score * 100), question: bestQuestion.num,
      questionScore: Math.round(bestQuestion.score * 100), status };
  });
  coverage.forEach((row) => {
    if (row.status === 'ausente') add('grave', 'coverage_missing', `Item/objetivo sem seção correspondente: ${row.item}.`, 'Adicione ou renomeie a seção que ensina este item.', 'Entenda');
    else if (row.status === 'fraco') add('aviso', 'coverage_weak', `Cobertura fraca para: ${row.item}.`, 'Confira se a seção e uma questão tratam mesmo deste objetivo.', 'Entenda');
  });
  const deductions = issues.reduce((sum, issue) => sum + (issue.severity === 'grave' ? 12 : 4), 0);
  const score = Math.max(0, 100 - deductions);
  const severe = issues.filter((issue) => issue.severity === 'grave').length;
  return {
    version: LAYOUT_VERSION, score,
    grade: score >= 90 ? 'excelente' : score >= 80 ? 'boa' : score >= 60 ? 'regular' : 'fraca',
    ready: severe === 0 && score >= 80, severe, warnings: issues.length - severe, issues,
    metrics: { words: totalWords, readingMinutes: Math.max(1, Math.round(totalWords / 160)), stages: stageNames.length,
      sections: parsed.sections.length, objectives: objectives.length, blocks: parsed.blocks.length,
      visuals: visualCount, internalQuestions: internalQuestions.length, questions: questionList.length, citationCoverage },
    coverage,
  };
}

export function requireLayout(markdown, options = {}) {
  const quality = validateLessonLayout(markdown, options);
  const severe = quality.issues.filter((issue) => issue.severity === 'grave');
  if (severe.length) throw new Error(`aula fora do layout (${quality.score}/100): ${severe.slice(0, 6).map((issue) => issue.message).join(' ')}`);
  return quality;
}

export function layoutRepairPrompt(quality) {
  return `Corrija SOMENTE os problemas de layout abaixo, preservando fatos, fontes, citações válidas e o que já está correto. Não invente conteúdo novo além do necessário para completar a estrutura.
Problemas:
${quality.issues.map((issue) => `- [${issue.severity}] ${issue.message} Correção: ${issue.fix}`).join('\n')}
Responda apenas com JSON: {"summary_md":"aula completa corrigida"}`;
}
