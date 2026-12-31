const paragraph = (topic) => `${topic} deve ser entendido a partir da regra principal, do exemplo aplicado ao cargo e do erro mais comum em prova. Primeiro identifique os elementos do caso, depois compare com a regra e só então escolha a consequência correta. Esse caminho evita decorar frases soltas e ajuda a reconhecer a mesma ideia quando a banca muda os nomes, os valores ou a ordem das informações.`;

export const goodLesson = `> [!objetivos]
> - Explicar concordância verbal em frases do cotidiano
> - Aplicar concordância verbal em casos de prova

# Mapa

> [!aquecimento] Qual frase está correta?
> - [ ] Os aluno chegou cedo.
> - [x] Os alunos chegaram cedo.
> O verbo concorda com o sujeito no plural.

> [!mapa] Concordância verbal
> - verde :: sujeito :: singular; plural
> - azul :: verbo :: pessoa; número

# Entenda

## Concordância verbal básica

${paragraph('A concordância verbal básica')}

${paragraph('O sujeito simples')}

> [!figura] Sujeito e verbo
> Os alunos | chegaram | concordância no plural

> [!resumo]
> - O verbo concorda com o sujeito.
> - Confira pessoa e número.

## Aplicar concordância em prova

${paragraph('Aplicar concordância verbal em prova')}

${paragraph('Os casos de prova com sujeito composto')}

| Caso | Pergunta | Decisão |
| --- | --- | --- |
| Sujeito plural | Quem pratica a ação? | Verbo no plural |

> [!resumo]
> - Localize o sujeito antes do verbo.
> - Desconfie de palavras entre sujeito e verbo.

> [!pergunta] Em "Chegaram os documentos", o verbo está no plural porque:
> - [x] concorda com "documentos".
> - [ ] sempre fica no plural.
> O sujeito é "os documentos", mesmo depois do verbo.

# Decida

Use o fluxo quando a frase parecer confusa e houver palavras entre o sujeito e o verbo. A decisão começa pela pergunta sobre quem pratica a ação e termina conferindo pessoa e número antes de marcar a alternativa.

> [!fluxo] Decidir a concordância
> 1. Quem pratica a ação? :: procure o sujeito
> 2. O sujeito está no plural? :: use o singular

> [!pergunta] Qual é o primeiro passo?
> - [x] Localizar o sujeito.
> - [ ] Decorar a terminação.
> Sem sujeito identificado, a concordância vira chute.

# Treine

> [!exemplo] Exemplo resolvido
> Em "As equipes entregaram o relatório", o sujeito é "as equipes" e o verbo "entregaram" está no plural.

> [!tente] Agora tente: "Os fiscais ___ o local." Complete com "visitou" ou "visitaram".
> A forma correta é "visitaram", porque o sujeito "os fiscais" está no plural.

> [!pergunta] Em "Os fiscais visitaram o local", há concordância porque:
> - [x] sujeito e verbo estão no plural.
> - [ ] o objeto está no singular.
> A concordância é entre sujeito e verbo.

# Resumo

> [!resumo]
> - Localize o sujeito.
> - Confira pessoa e número do verbo.
> - Ignore palavras que só separam sujeito e verbo.

> [!explique] Explique com suas palavras como você decide a concordância verbal numa frase de prova.

> [!pergunta] Para revisar amanhã, o melhor primeiro passo é:
> - [x] localizar o sujeito de cada frase.
> - [ ] reler sem responder nada.
> Recuperar a regra aplicando em frases fixa melhor.
`;

export const goodQuestions = [
  ['A concordância verbal exige relação entre sujeito e verbo.', 'C'],
  ['Em prova, aplicar concordância verbal começa localizando o sujeito.', 'C'],
  ['O objeto direto decide sozinho o número do verbo.', 'E'],
  ['Sujeito plural pede verbo no plural na concordância verbal.', 'C'],
  ['Palavras entre sujeito e verbo mudam automaticamente o sujeito.', 'E'],
].map(([statement, answer], index) => ({
  num: index + 1,
  kind: 'certo_errado',
  statement,
  options: null,
  answer,
  comment: 'A explicação liga o sujeito ao verbo e mostra por que a alternativa contrária levaria ao erro mais comum da banca.',
}));
