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
