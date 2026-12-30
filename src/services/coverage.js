import * as prompts from '../repositories/promptRepository.js';

// o que existe de fonte para a aula: específicas (sem contar o trecho do edital) e gerais da disciplina
export async function sourceScope(topicId) {
  const all = await prompts.allSources(topicId);
  return { own: all.filter((s) => !s.discipline && s.title !== 'Trecho do edital').length, general: all.filter((s) => s.discipline).length };
}
