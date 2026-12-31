import { ic } from '/icons.js';
// Resumo do aluno: recortes da aula, alternância aula/resumo, IA, editor e exclusão
import { h, md } from '/md.js';
import { toast, busy, ask } from '/ui.js';
import { createEditor } from '/editor.js';
import { mindMap } from '/templates.js';

// mantém a formatação: recoloca as "cascas" (lista, quadro, subtítulo) em volta do trecho
function formatted(range, root) {
  let node = range.cloneContents();
  for (let p = range.commonAncestorContainer; p && p !== root; p = p.parentNode) {
    if (p.nodeType !== 1) continue;
    const shell = p.cloneNode(false);
    shell.append(node);
    node = shell;
  }
  const box = document.createElement('div');
  box.append(node);
  return box.innerHTML;
}

const MODES = [
  ['resumo', 'Resumo para revisão', 'Texto curto com os pontos principais.'],
  ['esquema', 'Esquema em tópicos', 'Listas hierárquicas, fáceis de bater o olho.'],
  ['mapa', 'Mapa mental', 'Elementos soltos que você pode mover e editar.'],
  ['perguntas', 'Perguntas e respostas', 'Para testar a memória antes da prova.'],
  ['tabela', 'Tabela comparativa', 'Conceitos parecidos lado a lado.'],
  ['mnemonicos', 'Macetes e mnemônicos', 'Siglas e associações para decorar.'],
];
function chooseAi(hasContent) {
  return new Promise((resolve) => {
    const dialog = Object.assign(document.createElement('dialog'), { className: 'confirm ai' });
    dialog.innerHTML = `<form method="dialog"><h2>Gerar com IA</h2><p class="muted">A IA usa só o texto desta aula.</p>
      ${MODES.map(([v, name, hint], i) => `<label class="choice"><input type="radio" name="mode" value="${v}"${i ? '' : ' checked'}><span><b>${name}</b><small>${hint}</small></span></label>`).join('')}
      ${hasContent ? '<label class="check"><input type="checkbox" name="replace"> Apagar o resumo atual (se não marcar, o conteúdo novo entra no final)</label>' : ''}
      <div><button class="ghost" value="no">Cancelar</button><button value="yes">Gerar</button></div></form>`;
    dialog.onclose = () => {
      const form = dialog.querySelector('form');
      dialog.remove();
      resolve(dialog.returnValue === 'yes' ? { mode: new FormData(form).get('mode'), replace: Boolean(form.elements.replace?.checked) } : null);
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}

export async function mountSummary(main, id, api, color, upload) {
  const lessonView = main.querySelector('#lessonView');
  const root = main.querySelector('.lesson');
  const path = `/my/topics/${id}/summary`;
  const { content } = await api(path);
  if (!lessonView.isConnected) return;
  const view = Object.assign(document.createElement('section'), { hidden: true, className: 'summary' });
  view.innerHTML = `<div class="split"><h2>Minhas anotações</h2><small class="muted" id="state" role="status"></small></div>
    <div class="tools"><button data-a="edit">${ic('pencil')} Editar</button><button class="ghost" data-a="ai">Gerar com IA</button><button class="ghost" data-a="print">${ic('printer')} Imprimir</button><button class="ghost danger-text" data-a="del">${ic('trash-2')} Excluir</button></div>`;
  const float = Object.assign(document.createElement('button'), { type: 'button', className: 'float', innerHTML: `${ic('notebook-pen')} Minhas anotações` });
  const bar = Object.assign(document.createElement('div'), { className: 'selbar', hidden: true });
  bar.innerHTML = `<button type="button" data-f="1" title="Adicionar ao resumo com a formatação da aula" aria-label="Adicionar com formatação">${ic('paintbrush')}</button><button type="button" data-f="" title="Adicionar ao resumo só o texto" aria-label="Adicionar só o texto">${ic('type')}</button>`;
  main.append(view, float, bar);
  const state = view.querySelector('#state');
  const del = view.querySelector('[data-a=del]');

  // um salvamento por vez, na ordem em que foram pedidos
  let queue = Promise.resolve();
  const onSave = (value) => {
    state.textContent = 'Salvando…';
    queue = queue.then(() => api(path, 'PUT', { content: value })).then(
      () => { state.textContent = 'Salvo ✓'; del.disabled = !value; return true; },
      (err) => { state.textContent = 'Não salvo'; toast(`Resumo não salvo: ${err.message}`, 'error'); return false; });
    return queue;
  };
  const editor = createEditor({
    host: view, content, accent: color, onSave,
    upload: async (blob) => (await upload(`${path}/images`, blob)).id,
    imageUrl: (img) => `/api${path}/images/${img}`,
  });
  del.disabled = !content;
  const leave = () => { document.onselectionchange = null; removeEventListener('hashchange', leave); editor.destroy(); };
  addEventListener('hashchange', leave);

  lessonView.addEventListener('cc-note', async ({ detail }) => {
    if (editor.append(`<p><b>Com minhas palavras:</b> ${h(detail.text)}</p>`) && await editor.flush()) detail.button.textContent = 'Salvo nas anotações ✓';
  });
  const edit = view.querySelector('[data-a=edit]');
  const setEditing = async (on) => {
    if (on === editor.editing) return;
    edit.innerHTML = on ? `${ic('check')} Concluir edição` : `${ic('pencil')} Editar`;
    main.classList.toggle('wide', on);
    if (on) return editor.start();
    if (await editor.stop()) toast('Resumo salvo.', 'ok');
  };
  edit.onclick = () => setEditing(!editor.editing);

  const at = { lesson: 0, sum: 0 };
  float.onclick = () => {
    const toSummary = view.hidden;
    at[toSummary ? 'lesson' : 'sum'] = scrollY;
    lessonView.hidden = toSummary;
    view.hidden = !toSummary;
    bar.hidden = true;
    main.classList.toggle('wide', toSummary && editor.editing);
    float.innerHTML = toSummary ? `${ic('book-open')} Voltar à aula` : `${ic('notebook-pen')} Minhas anotações`;
    if (toSummary) editor.refresh(); else editor.flush();
    scrollTo(0, at[toSummary ? 'sum' : 'lesson']);
  };

  let range;
  document.onselectionchange = () => {
    const s = getSelection();
    if (!root.isConnected || lessonView.hidden || s.isCollapsed || !s.toString().trim() || !root.contains(s.getRangeAt(0).commonAncestorContainer)) { bar.hidden = true; return; }
    range = s.getRangeAt(0).cloneRange();
    const r = range.getBoundingClientRect();
    bar.hidden = false;
    bar.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - 50), innerWidth - 110)}px`;
    bar.style.top = `${Math.min(r.bottom + 8, innerHeight - 60)}px`; // abaixo, para não cobrir o menu do celular
  };
  bar.onpointerdown = (e) => e.preventDefault();
  bar.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const piece = b.dataset.f ? formatted(range, root) : `<p>${h(getSelection().toString().trim()).replace(/\n/g, '<br>')}</p>`;
    getSelection().removeAllRanges();
    if (editor.append(piece) && await editor.flush()) toast('Trecho adicionado ao resumo.', 'ok');
  };

  view.querySelector('[data-a=print]').onclick = async () => {
    await setEditing(false);
    print();
  };
  del.onclick = async () => {
    if (!(await ask('Excluir o resumo desta aula, com desenhos e imagens?', 'Excluir'))) return;
    await setEditing(false);
    await queue;
    try { await api(path, 'DELETE'); editor.clear(); del.disabled = true; state.textContent = ''; toast('Resumo excluído.', 'ok'); }
    catch (err) { toast(err.message, 'error'); }
  };
  const ai = view.querySelector('[data-a=ai]');
  ai.onclick = async () => {
    const choice = await chooseAi(!editor.empty);
    if (!choice) return;
    await busy(ai, 'Gerando…', async () => {
      try {
        const out = await api(`${path}/generate`, 'POST', { mode: choice.mode });
        if (choice.replace) editor.replace();
        if (out.map) editor.place((top) => mindMap(out.map, top));
        else editor.append(md(out.markdown));
        del.disabled = false;
        if (await editor.flush()) toast('Conteúdo gerado. Confira com a aula.', 'ok');
      } catch (err) { toast(err.message, 'error'); }
    });
  };
}
