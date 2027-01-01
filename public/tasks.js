// Fila de IA no painel: botão flutuante, lista das tarefas e aviso ao terminar.
import { ic } from '/icons.js';
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const STATUS = { paused: 'Pausada', canceled: 'Cancelada', queued: 'Na fila', running: 'Executando', done: 'Concluída', error: 'Falhou' };
const callbacks = new Map();
let control, dismiss, load, notify, explain, timer, box, panel, toggle, seen;

export function startTasks(options) {
  ({ load, notify, explain, dismiss, control } = options);
  if (box) return refresh();
  toggle = make('button', { type: 'button', className: 'task-toggle', innerHTML: ic('sparkles'), title: 'Tarefas de IA', onclick: () => { panel.hidden = !panel.hidden; if (!panel.hidden) refresh(); } });
  panel = make('div', { className: 'card task-panel', hidden: true });
  box = (document.querySelector('header > div') ?? document.body).appendChild(make('div', { className: 'task-box' }, panel, toggle));
  return refresh();
}
let last;
export function watch(id, done) {
  if (window.Notification?.permission === 'default') Notification.requestPermission();
  if (done) callbacks.set(id, done);
  seen?.add(id);
  return refresh();
}
export async function refresh() {
  clearTimeout(timer);
  let active = 0;
  let busyQueue = false;
  try {
    const { tasks, auto, autoPaused, queue = [] } = await load();
    const open = tasks.filter((t) => ['queued', 'running', 'paused'].includes(t.status));
    active = open.length;
    busyQueue = queue.some((q) => q.phase || q.status === 'running');
    // avisa a tela quando uma fase avança ou uma tarefa muda
    const state = JSON.stringify([...tasks, ...queue].map((t) => [t.id, t.status, t.phase, t.message]));
    if (last && state !== last) dispatchEvent(new Event('cc-progress'));
    last = state;
    // na primeira leitura só as pendentes serão avisadas
    seen ??= new Set(open.map((t) => t.id));
    for (const t of tasks) {
      if (!seen.has(t.id) || open.includes(t)) continue;
      seen.delete(t.id);
      const text = `${t.label} · ${explain(t.message)}`;
      notify(text, t.level);
      if (document.hidden && window.Notification?.permission === 'granted') new Notification('Curso Certo', { body: text });
      callbacks.get(t.id)?.(t);
      callbacks.delete(t.id);
    }
    for (const t of open) seen.add(t.id);
    toggle.innerHTML = ic('sparkles') + (active ? `<span>${Number(active)}</span>` : '');
    toggle.setAttribute('aria-label', `Tarefas de IA${active ? `: ${active} em andamento` : ''}`);
    const close = (id) => async () => { await dismiss(id); await refresh(); };
    const finished = tasks.some((t) => !open.includes(t));
    const act = (label, path, action, ask) => make('button', { type: 'button', className: 'ghost mini', textContent: label, onclick: async () => {
      if (ask && !window.confirm(ask)) return;
      await control(path, action);
      await refresh();
    } });
    const clock = (v) => (v ? new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
    // na tarefa: a fase atual; quando falha, onde parou e por quê
    const detail = (t) => {
      const lines = [];
      if (open.includes(t) && t.phase) lines.push(make('span', { className: 'task-phase', textContent: `Fase: ${t.phase}` }));
      if (t.status === 'error') {
        if (t.phase) lines.push(make('span', { className: 'task-phase', textContent: `Parou em: ${t.phase}` }));
        lines.push(make('span', { className: 'task-why', textContent: `Motivo: ${explain(t.message)}` }));
      } else if (t.message) lines.push(make('span', { textContent: explain(t.message) }));
      return lines;
    };
    const QUEUE = { pending: 'Na fila para gerar', running: 'Gerando', retry: 'Vai tentar de novo', failed: 'Falhou', held: 'Aguardando a sua aprovação', preparing: 'Na fila para preparar' };
    const waiting = queue.map((q) => make('div', { className: `task ${q.status === 'failed' ? 'error' : q.status === 'running' || q.phase ? 'running' : ''}` }, make('b', { textContent: q.title }),
      make('small', { textContent: `${QUEUE[q.status] ?? q.status}${q.status === 'retry' && q.next_run_at ? ` às ${clock(q.next_run_at)}` : ''}` }),
      ...(q.phase ? [make('small', { className: 'task-phase', textContent: `Fase: ${q.phase}` })] : []),
      ...(q.last_error ? [make('small', { className: 'task-why', textContent: `Motivo: ${explain(q.last_error)}` })] : [])));
    panel.replaceChildren(make('h3', { textContent: 'Tarefas de IA' }),
      ...(finished ? [make('button', { type: 'button', className: 'ghost', textContent: 'Limpar concluídas', onclick: close() })] : []),
      make('div', {}, make('p', { className: 'muted', textContent: `Geração automática${autoPaused ? ' (pausada)' : ''}: ${auto.lessons} aula(s) na fila e ${auto.preparing} em preparação.` }),
        act(autoPaused ? 'Retomar' : 'Pausar', '/ai-auto/control', autoPaused ? 'resume' : 'pause'), act('Cancelar fila', '/ai-auto/control', 'cancel', 'Cancelar toda a geração automática pendente?')),
      ...(open.length ? [make('div', {}, act('Pausar tudo', '/ai-tasks/control', 'pause'), act('Retomar tudo', '/ai-tasks/control', 'resume'), act('Cancelar tudo', '/ai-tasks/control', 'cancel', 'Cancelar todas as tarefas?'))] : []),
      ...(tasks.length ? tasks.map((t) => make('div', { className: `task ${t.status} ${t.level ?? ''}` }, make('b', { textContent: t.label }),
        ...(open.includes(t) ? [] : [make('button', { type: 'button', className: 'task-close', textContent: '×', ariaLabel: 'Fechar tarefa', onclick: close(t.id) })]),
        make('small', { textContent: `${STATUS[t.status]} · Início: ${clock(t.started_at)} · Fim: ${clock(t.finished_at)}` }), ...detail(t).map((x) => make('small', {}, x))))
        : [make('p', { className: 'muted', textContent: 'Nenhuma tarefa ainda.' })]),
      ...(waiting.length ? [make('h4', { textContent: 'Fila automática de aulas' }), ...waiting] : []));
  } catch { /* sem conexão: tenta de novo */ }
  // sem nada em andamento, não há consulta periódica: abrir a lista atualiza
  if (active || busyQueue) timer = setTimeout(refresh, document.hidden ? 15_000 : 5000);
}
