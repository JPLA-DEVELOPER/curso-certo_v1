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
