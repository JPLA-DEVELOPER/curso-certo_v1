// Estilo das aulas: instrução única, editável no painel (Opções das listas).
// A sintaxe dos blocos é fixa, porque a tela precisa dela para desenhar a aula.
export const DEFAULT_STYLE = `Linguagem simples e texto detalhado, com exemplos do cotidiano. Linhas curtas, listas e termos principais em **negrito**.
Ordene do básico ao complexo, explique cada termo antes de usá-lo e trate poucas ideias novas por vez.
Cada tópico segue a sequência: texto, frase que apresenta o elemento gráfico, elemento gráfico, "> [!como-ler]" explicando-o.
Escolha mapa, figura, fluxo ou tabela conforme o assunto. Cartões, simulador e desafio só quando o assunto pedir.
Abra a aula com um objetivo curto por seção, iniciado por um verbo de ação (identificar, explicar, aplicar, comparar).
As questões seguem o estilo da banca, avaliam esses objetivos e têm comentário que explica o gabarito.`;

export const SYNTAX = `ESTRUTURA E BLOCOS (obrigatórios para o sistema desenhar a aula):
"summary_md" tem cinco etapas, nesta ordem, cada uma aberta por uma linha só com "# Mapa", "# Entenda", "# Decida", "# Treine", "# Resumo". Tópicos com "## " e subtópicos com "### ".
Markdown aceito: **negrito**, listas com "- " ou "1. ", tabelas com "|". Não use diagramas mermaid.
Cada bloco começa em "> [!tipo] título" e todas as suas linhas começam com "> ". Separe blocos com linha em branco.
[!objetivos] lista "> - objetivo" (antes de "# Mapa")
[!aquecimento] pergunta, e [!pergunta] pergunta (uma em cada etapa): "> - [ ] errada", "> - [x] certa" e depois a correção explicada
[!como-ler] explicação do elemento gráfico
[!termo] Termo — definição na linha seguinte
[!mapa] ideia central: "> - verde :: ramo :: folha; folha" (cores verde, vermelho, amarelo, azul)
[!figura] legenda: cada linha "> parte | parte | resultado"
[!fluxo] título: "> 1. pergunta da decisão :: saída se a resposta for não"
[!exemplo] exemplo resolvido, seguido de [!tente] enunciado parecido, com a resolução nas linhas seguintes
[!dica] e [!atencao] caixas de destaque
[!explique] pergunta aberta (em "# Resumo")
[!resumo] pontos-chave "> - ", UMA única vez, no fim de "# Resumo". Não faça resumo ao fim dos tópicos.
[!cartoes] "> - frente :: verso"; [!simulador] "> - caso :: passo; passo; passo"; [!desafio] "> - frase :: resposta" (2 a 3 respostas possíveis)
Coesão: cada assunto é explicado uma única vez, sem repetir tópicos, parágrafos, exemplos ou questões. Cada seção se liga à anterior e trata só do assunto da aula. Retome um conceito apenas nos quadros "como-ler" e no "# Resumo", em poucas palavras.
Obrigatórios em toda aula: [!mapa], [!pergunta], [!como-ler] e, em "# Resumo", [!resumo].`;

export const layoutText = (style) => `ESTILO DAS AULAS (única regra de estilo):\n${style || DEFAULT_STYLE}\n\n${SYNTAX}`;

export function requireLayout(md) {
  const missing = ['Mapa', 'Entenda', 'Decida', 'Treine', 'Resumo'].filter((s) => !new RegExp(`^# ${s}\\s*$`, 'm').test(md)).map((s) => `# ${s}`);
  for (const kind of ['mapa', 'pergunta', 'como-ler']) if (!new RegExp(`^> ?\\[!${kind}\\]`, 'mi').test(md)) missing.push(`[!${kind}]`);
  if (!/^> ?\[!resumo\]/mi.test(md.split(/^# Resumo\s*$/m)[1] ?? '')) missing.push('[!resumo] no fim');
  if (missing.length) throw new Error(`aula fora do layout: faltam ${missing.join(', ')}`);
}
