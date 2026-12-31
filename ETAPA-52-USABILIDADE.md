# Etapa 52 — próxima etapa de usabilidade

Base: etapa 51 de usabilidade. Não há migração de banco nem endpoint novo nesta etapa. Segurança e produção ficam para a etapa seguinte.

## Aluno

- Barra inferior no celular para aluno logado: **Hoje, Cursos, Revisões e Conta**, com contador de revisões.
- Nova rota `#/cursos`, que abre a área do aluno já posicionada em **Meus cursos**.
- Questões com seleção antes do envio: tocar numa alternativa não responde mais na hora.
- Confiança em botões segmentados: **Chutei, Dúvida e Certeza**, com Dúvida como padrão.
- Botão **Responder** só habilita depois de escolher uma alternativa.
- Revisões e caderno de erros viraram sessão guiada, uma questão por vez, com progresso, acertos e resultado final.
- Preferências de revisão recolhidas para não competir com a tarefa do dia.

## Administrativo

- Navegação agrupada em **Operação, Conteúdo, Inteligência artificial e Sistema**.
- No desktop, menu lateral fixo; no celular, grupos em faixa rolável.
- Endereço do painel guarda a seção, por exemplo `#/aulas`, `#/alunos` e `#/reembolsos`.
- Aula aberta também tem endereço próprio, por exemplo `#/aulas/aula/123`, e voltar/atualizar preserva o contexto.
- Aba Aulas dividida em **Produção, Revisão, Aulas e Nova aula**.
- Revisão abre direto nos rascunhos aguardando aprovação, com contador na subaba.
- Editor da aula com **checklist de publicação**: fontes, texto, fonte oficial, questões, flashcards, referências, revisão por IA e amostra grátis.
- **Prévia completa como aluno**, incluindo texto atual, materiais, questões, flashcards e referências.
- Aviso ao tentar voltar ou fechar com alterações não salvas no texto da aula.

## Ficou para depois

- Editores estruturados da página do concurso, substituindo campos com `|`.
- Segurança e produção: configuração fail-fast, admin mais protegido, CSRF/Origin, webhook rígido, CI com banco, alertas e backup/restauração.

## Validação

- `npm test`: 35 testes aprovados, 2 de integração ignorados sem `TEST_DATABASE_URL`, 0 falhas.
- Sintaxe de todos os arquivos JavaScript de `public`, `src`, `tests` e `scripts` conferida com `node --check`.
- Cache do PWA atualizado para `cc-v41`.

## Conferência manual sugerida após o deploy

1. No celular logado, conferir Hoje/Cursos/Revisões/Conta e a barra da aula acima da navegação inferior.
2. Responder uma questão trocando a alternativa antes de confirmar.
3. Fazer uma revisão completa e conferir progresso e resultado.
4. No admin desktop e celular, navegar pelos grupos e atualizar a página numa seção.
5. Abrir Aulas > Revisão e uma aula pelo endereço direto.
6. Conferir checklist, prévia completa e aviso de alterações não salvas.
