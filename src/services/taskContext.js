// Pausar e cancelar: toda chamada de IA feita dentro de uma tarefa passa por aqui.
import { AsyncLocalStorage } from 'node:async_hooks';

export const context = new AsyncLocalStorage();
export const controls = new Map(); // id da tarefa -> 'pause' | 'cancel'
export class Canceled extends Error {}

export async function checkpoint() {
  const id = context.getStore();
  if (id === undefined) return;
  while (controls.get(id) === 'pause') await new Promise((r) => setTimeout(r, 2000));
  if (controls.get(id) === 'cancel') throw new Canceled('Cancelada.');
}

// fase atual de cada tarefa: quem executa só chama report(), em qualquer profundidade
export const reporters = new Map(); // id da tarefa -> grava a fase
export const live = new Map(); // fila automática (sem tarefa no painel): id da aula -> fase
export async function report(phase) {
  const id = context.getStore();
  if (id === undefined) return;
  try { await reporters.get(id)?.(phase); } catch { /* mostrar a fase nunca derruba a tarefa */ }
}
export async function inBackground(topicId, fn) {
  const id = `bg:${topicId}`;
  reporters.set(id, (phase) => live.set(topicId, phase));
  try { return await context.run(id, fn); } finally { reporters.delete(id); live.delete(topicId); }
}
