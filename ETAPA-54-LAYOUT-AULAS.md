# Etapa 54 — qualidade do layout das aulas

Base: etapa 53 de editores estruturados. Não há migração de banco. Segurança e produção continuam para a etapa seguinte.

## Especificação única

- Layout versionado como `layout-v2`; prompt de geração atualizado para `v7-layout-v2`.
- Prompt padrão, formato JSON, regra didática e layout não competem mais entre si.
- Mermaid saiu da aula comum; mapa/fluxo próprios são o padrão.
- Orçamento visual explícito: um visual principal por seção e no máximo 18 caixas/blocos.

## Validador completo

A geração e o painel agora conferem:

- cinco etapas presentes, únicas, na ordem e não vazias;
- objetivos antes do Mapa, quantidade e verbo observável;
- pergunta interna em cada etapa, com 2 a 5 alternativas, exatamente uma certa e correção explicada;
- mapa, fluxo, exemplo, tentativa, resumo final e “explique com suas palavras”;
- sintaxe de termo, figura, cartões, simulador e desafio;
- blocos desconhecidos;
- seções de Entenda, tamanho, visual/tabela e pontos-chave;
- excesso de caixas/visuais, parágrafos longos e tamanho total;
- questões repetidas, comentários curtos e distribuição de gabarito;
- citações inexistentes e cobertura de citações quando há trechos identificados;
- cobertura item/objetivo → seção → questão.

O resultado tem nota de 0 a 100, falhas graves, avisos, métricas e matriz de cobertura.

## Reparo

- Na geração, se houver falha grave, a IA recebe uma única tentativa de reparo com a lista exata de problemas.
- O reparo só substitui a aula se a nota melhorar.
- No editor da aula, o painel **Qualidade do layout** mostra nota, métricas, problemas, cobertura e botão **Reparar layout com IA**.
- Reparo manual usa as fontes da aula, preserva citações válidas e não salva se não melhorar.
- Aula publicada precisa ser despublicada antes do reparo automático.

## Publicação mais segura

- Publicar uma aula com falha grave de layout agora é recusado.
- A publicação em lote também pula aulas com falha grave.
- Avisos não bloqueiam; eles aparecem para revisão humana.

## Validação

- `npm test`: 40 testes aprovados, 2 de integração ignorados sem `TEST_DATABASE_URL`, 0 falhas.
- Novos testes com aula-modelo boa, aula quebrada, cobertura e reparo automático na geração.
- Sintaxe de todos os arquivos JavaScript de `public`, `src`, `tests` e `scripts` conferida com `node --check`.
- Cache do PWA atualizado para `cc-v43`.

## Conferência manual sugerida após o deploy

1. Abrir uma aula antiga e conferir a nota e os apontamentos de layout.
2. Tentar publicar uma aula com falha grave e confirmar o bloqueio.
3. Reparar uma aula despublicada e conferir nota antes/depois.
4. Gerar uma aula nova e conferir objetivos, perguntas internas, cobertura e citações.
5. Conferir se aulas antigas boas não foram bloqueadas por avisos leves.
