// Regras fixas do layout das aulas: valem mesmo que o prompt do painel mude
export const LAYOUT = `LAYOUT OBRIGATÓRIO de "summary_md" (vale sobre qualquer outra instrução de estrutura):
Cinco etapas, nesta ordem, cada uma aberta por uma linha só com "# Mapa", "# Entenda", "# Decida", "# Treine", "# Resumo".
Linguagem simples, texto detalhado, exemplos do cotidiano, linhas curtas e listas, termos principais em **negrito**. Tópicos com "## ". Sequência de cada tópico: texto, frase que apresenta o elemento gráfico, elemento gráfico, "> [!como-ler]" explicando-o.
Cada bloco começa em "> [!tipo] título" e todas as suas linhas começam com "> ". Separe blocos com linha em branco. Sintaxe:
[!objetivos] lista "> - objetivo" (antes de "# Mapa")
[!aquecimento] pergunta, e [!pergunta] pergunta (uma em CADA etapa): "> - [ ] errada", "> - [x] certa" e depois a correção explicada
[!termo] Termo — definição na linha seguinte; logo após o parágrafo que usa o termo
[!mapa] ideia central: "> - verde :: ramo :: folha; folha" (cores verde, vermelho, amarelo, azul)
[!figura] legenda: cada linha "> parte | parte | resultado"
[!fluxo] título: "> 1. pergunta da decisão :: saída se a resposta for não"
Tabelas com "|" para comparar.
[!exemplo] exemplo resolvido, seguido de [!tente] enunciado parecido, com a resolução nas linhas seguintes
[!explique] pergunta aberta (em "# Resumo")
[!resumo] 2 a 4 pontos "> - " ao fim de cada tópico e em "# Resumo"
SÓ quando o assunto pedir: [!cartoes] "> - frente :: verso"; [!simulador] "> - caso :: passo; passo; passo"; [!desafio] "> - frase :: resposta" (2 a 3 respostas possíveis).
Escolha mapa, figura, fluxo ou tabela conforme o assunto. Etapas: Mapa (aquecimento e mapa), Entenda (tópicos), Decida (fluxo), Treine (exemplo e tente), Resumo (pontos-chave e explique).`;
export function requireLayout(md) {
  const missing = ['Mapa', 'Entenda', 'Decida', 'Treine', 'Resumo'].filter((s) => !new RegExp(`^# ${s}\\s*$`, 'm').test(md));
  if (missing.length) throw new Error(`aula fora do layout: faltam ${missing.join(', ')}`);
}
