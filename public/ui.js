import { ic } from '/icons.js';
// Peças comuns ao site e ao painel: avisos, "processando", confirmação e ícones de ajuda
import { h } from '/md.js';

const make = (tag, props) => Object.assign(document.createElement(tag), props);

// ---- avisos no canto da tela ----
let stack;
export function toast(text, type = 'info', { sticky = false } = {}) {
  stack ??= document.body.appendChild(make('div', { className: 'toasts' }));
  const box = make('div', { className: `toast ${type}` });
  box.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const close = make('button', { type: 'button', className: 'x', textContent: '×' });
  close.setAttribute('aria-label', 'Fechar aviso');
  close.onclick = () => box.remove();
  box.append(make('span', { textContent: text }), close);
  [...stack.children].filter((t) => t.textContent === box.textContent).forEach((t) => t.remove()); // sem repetidos
  stack.append(box);
  if (!sticky) setTimeout(() => box.remove(), type === 'error' || type === 'warn' ? 9000 : 4500);
  return () => box.remove();
}

// ---- barra no topo enquanto há requisição em andamento ----
let running = 0;
export async function track(promise) {
  if (!running++) document.documentElement.classList.add('loading');
  try { return await promise; } finally { if (!--running) document.documentElement.classList.remove('loading'); }
}

// ---- botão em processamento: trava, gira e explica o que está acontecendo ----
export async function busy(button, label, task) {
  if (!button) return task();
  if (button.disabled) return undefined; // evita clique duplo
  const before = [...button.childNodes];
  button.disabled = true;
  button.classList.add('busy');
  button.textContent = label;
  try { return await task(); } finally {
    // se a tarefa trocou o texto do botão, não desfaz
    if (button.textContent === label) button.replaceChildren(...before);
    button.disabled = false;
    button.classList.remove('busy');
  }
}

export function ask(message, action = 'Confirmar') {
  return new Promise((resolve) => {
    const dialog = make('dialog', { className: 'confirm' });
    dialog.innerHTML = `<p>${h(message)}</p><div><button type="button" class="ghost" value="no">Cancelar</button><button type="button" class="danger" value="yes">${h(action)}</button></div>`;
    dialog.onclick = (e) => { if (e.target.value) dialog.close(e.target.value); };
    dialog.onclose = () => { dialog.remove(); resolve(dialog.returnValue === 'yes'); };
    document.body.append(dialog);
    dialog.showModal();
  });
}

// ---- ícone "?" com explicação ao passar o mouse, focar ou tocar ----
export const tip = (text) => `<button type="button" class="help" data-tip="${h(text)}" aria-label="Ajuda: ${h(text)}">?</button>`;
export const tipEl = (text) => { const t = make('template', { innerHTML: tip(text) }); return t.content.firstChild; };

let bubble;
let owner;
const hide = () => { bubble?.remove(); bubble = owner = null; };
function show(target) {
  if (owner === target) return;
  hide();
  owner = target;
  bubble = make('div', { className: 'bubble', textContent: target.dataset.tip });
  bubble.setAttribute('role', 'tooltip');
  (target.closest('dialog') ?? document.body).append(bubble);
  const r = target.getBoundingClientRect();
  const width = bubble.offsetWidth;
  const left = Math.min(Math.max(8, r.left + r.width / 2 - width / 2), document.documentElement.clientWidth - width - 8);
  const above = r.top - bubble.offsetHeight - 8;
  bubble.style.left = `${left}px`;
  bubble.style.top = `${above > 8 ? above : r.bottom + 8}px`;
}
const helpOf = (e) => e.target.closest?.('.help');
addEventListener('mouseover', (e) => { if (helpOf(e)) show(helpOf(e)); });
addEventListener('mouseout', (e) => { if (helpOf(e)) hide(); });
addEventListener('focusin', (e) => { if (helpOf(e)) show(helpOf(e)); });
addEventListener('focusout', hide);
addEventListener('click', (e) => { const t = helpOf(e); if (t) { e.preventDefault(); e.stopPropagation(); show(t); } else hide(); }, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
addEventListener('scroll', hide, { passive: true });
addEventListener('hashchange', hide);

export const date = (v) => (v ? new Date(v).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' }) : '');

new MutationObserver(() => document.querySelectorAll('input[type=password]:not([data-eye])').forEach((input) => {
  input.dataset.eye = '1';
  const box = Object.assign(document.createElement('span'), { className: 'pw' });
  const eye = Object.assign(document.createElement('button'), { type: 'button', className: 'eye' });
  const paint = () => { const hidden = input.type === 'password'; eye.innerHTML = ic(hidden ? 'eye' : 'eye-off'); eye.title = hidden ? 'Exibir senha' : 'Ocultar senha'; eye.setAttribute('aria-label', eye.title); };
  eye.onclick = () => { input.type = input.type === 'password' ? 'text' : 'password'; paint(); };
  paint();
  input.replaceWith(box);
  box.append(input, eye);
})).observe(document.body, { childList: true, subtree: true });

// diagramas: a biblioteca (hospedada no próprio site) só é baixada quando há um diagrama na tela
let mermaidReady;
function drawDiagrams() {
  const nodes = [...document.querySelectorAll('pre.mermaid:not([data-seen])')];
  if (!nodes.length) return;
  for (const n of nodes) n.dataset.seen = '1';
  mermaidReady ??= new Promise((resolve, reject) => {
    const script = Object.assign(document.createElement('script'), { src: '/vendor/mermaid.min.js', onerror: reject });
    script.onload = () => { window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' }); resolve(window.mermaid); };
    document.head.append(script);
  });
  mermaidReady.then((m) => m.run({ nodes, suppressErrors: true })).catch(() => {});
}

// marca o que usa IA e consome a cota
const AI = {
  'Separar em aulas': '1 pedido ao Gemini por disciplina',
  'Criar e gerar automaticamente': 'Por aula: busca, geração (1 ou 2) e revisão; verificação do edital e OCR quando houver',
  'Buscar fontes': '1 pedido ao modelo de busca',
  'Verificar agora': '1 pedido ao modelo de revisão',
  'Verificar de novo': '1 pedido ao modelo de geração',
  'Aprovar e gerar': '1 ou 2 pedidos de geração e 1 de revisão',
  'Gerar sem os itens em falta': '1 ou 2 pedidos de geração e 1 de revisão',
  'Gerar texto e questões': '1 ou 2 pedidos de geração e 1 de revisão',
  'Gerar agora': '1 ou 2 pedidos de geração',
  'Gerar flashcards': '1 pedido de geração',
  'Sugerir pelas fontes citadas': '1 pedido de geração',
  'Gerar com IA': 'Usa 1 pedido de geração',
  'Gerar rascunho com IA': '1 pedido de geração',
  'Gerar de novo com IA': '1 pedido de geração',
};
function markAi() {
  for (const button of document.querySelectorAll('button')) {
    const cost = AI[button.textContent.trim()];
    if (!cost || button.querySelector('.ai')) continue;
    const mark = Object.assign(document.createElement('span'), { className: 'ai', title: `Usa IA. ${cost}` });
    mark.innerHTML = ic('sparkles');
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', 'usa IA');
    button.append(' ', mark);
  }
  // atalho discreto no fim do painel lateral; a lista abre numa janela
  const tabs = location.pathname === '/admin.html' && document.querySelector('main > .tabs');
  if (tabs && !tabs.querySelector('.ai-info')) {
    let legend = document.querySelector('#aiLegend');
    if (!legend) {
      legend = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'aiLegend' }));
      legend.innerHTML = `<h2>Onde a IA é usada</h2><ul>${Object.entries(AI).map(([name, cost]) => `<li><b>${name}</b>: ${cost}</li>`).join('')}</ul><form method="dialog"><button>Fechar</button></form>`;
    }
    const open = Object.assign(document.createElement('button'), { type: 'button', className: 'ai-info', innerHTML: `${ic('sparkles')} Uso da IA` });
    open.onclick = () => legend.showModal();
    tabs.append(open);
  }
}
new MutationObserver(() => { markAi(); drawDiagrams(); }).observe(document.body, { childList: true, subtree: true });
markAi();
drawDiagrams();
