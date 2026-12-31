# Etapa 53 — editores estruturados

Base: etapa 52 de usabilidade. Não há migração de banco nem mudança no formato JSON salvo. Segurança e produção ficam para a etapa seguinte.

## Página do concurso

Os campos que exigiam linhas com `|`, `Nome: valor`, uma etapa por linha ou `## Disciplina` viraram listas editáveis com **adicionar, remover e reordenar**:

- todos os cargos do edital, com cargo, vagas, cadastro reserva, salário, escolaridade e carga horária;
- destaques, com nome e valor;
- cronograma, com evento e data/período;
- etapas do concurso;
- pontos de atenção, regras, critérios de aprovação e critérios de desempate;
- atribuições de cada cargo;
- quadro de provas, com disciplina, questões, peso e pontos;
- conteúdo programático, com disciplinas e assuntos aninhados.

## Página de vendas

- Benefícios viraram lista editável.
- Perguntas frequentes viraram blocos com pergunta e resposta separadas.
- Botão para copiar o endereço aparece sempre, mesmo antes de salvar/publicar.
- Prévia local mostra alterações ainda não salvas; a prévia salva continua disponível quando já existe página.

## Prévia e segurança de edição

- Prévia ao digitar na página do concurso e na página de vendas.
- Aviso ao voltar ou fechar com alterações não salvas.
- Endereços diretos:
  - página do concurso: `#/concursos/pagina/ID`
  - página de vendas: `#/cargos-e-precos/vendas/ID`
- Linhas completamente vazias são descartadas ao salvar; itens parcialmente preenchidos são mantidos para não apagar dados sem querer.

## Validação

- `npm test`: 36 testes aprovados, 2 de integração ignorados sem `TEST_DATABASE_URL`, 0 falhas.
- Sintaxe de todos os arquivos JavaScript de `public`, `src`, `tests` e `scripts` conferida com `node --check`.
- Cache do PWA atualizado para `cc-v42`.

## Conferência manual sugerida após o deploy

1. Abrir a página de um concurso já preenchida e conferir se cargos, cronograma, provas e conteúdo programático carregam nos blocos certos.
2. Adicionar, reordenar e remover itens em cada lista.
3. Digitar sem salvar e conferir a prévia e o aviso ao voltar.
4. Salvar, atualizar a página pelo endereço direto e conferir os dados.
5. Repetir benefícios e FAQ na página de vendas e copiar o endereço.
