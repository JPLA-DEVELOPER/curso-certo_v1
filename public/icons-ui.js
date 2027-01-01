// Ícones padronizados (Lucide) em botões, abas e títulos, escolhidos pelo texto
import { ic } from '/icons.js';
const extra = {
  plus: 'M12 5v14M5 12h14', save: 'M5 3h11l3 3v15H5zM8 3v5h7M8 21v-7h8v7', gauge: 'M4 13h6V4H4zM14 9h6V4h-6zM14 20h6v-7h-6zM4 20h6v-3H4z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-8 14-8 14 0M17 4a4 4 0 0 1 0 7M18 15c3 1 4 3 4 6', upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  money: 'M12 2v20M17 5H9a4 3.5 0 0 0 0 7h6a4 3.5 0 0 1 0 7H6', gear: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M16 4v4M8 10v4M18 16v4',
  help: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01', home: 'M3 11l9-8 9 8M5 10v10h14V10',
};
const svg = (n) => (extra[n] ? `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${extra[n]}"/></svg>` : ic(n));
const RULES = [
  [/^(excluir|apagar|remover)/, 'trash-2'], [/^(salvar|gravar)/, 'save'], [/^(novo|nova|adicionar|criar|\+)/, 'plus'], [/^(editar|alterar|renomear)/, 'pencil'],
  [/gerar|\bia\b/, 'sparkles'], [/^(enviar|importar|anexar)/, 'upload'], [/^(copiar|duplicar)/, 'copy'], [/^imprimir/, 'printer'], [/^(publicar|concluir|aprovar|confirmar)/, 'check'],
  [/^(refazer|tentar|atualizar|reprocessar)/, 'rotate-cw'], [/^(ver|visualizar|pré)/, 'eye'], [/^sair/, 'log-out'],
  [/visão geral/, 'gauge'], [/^início/, 'home'], [/alunos|usuários/, 'users'], [/vendas|pagamentos|reembolso|estorno|receita/, 'money'],
  [/concursos|cursos|aulas|disciplinas|fontes|conteúdo/, 'book-open'], [/questões|revis/, 'notebook-pen'], [/materiais|arquivos|texto/, 'file'], [/config|ajustes|controle/, 'gear'], [/sobre|contato/, 'help'],
];
const SKIP = '.lesson,.ed-bar,.opt,.timeline,.tabbar,.reading,.x,.help,.icon,.wait,.busy';
function paint() {
  for (const node of document.querySelectorAll('main button, main .btn, main h2, details>summary, header nav a')) {
    if (node.closest(SKIP) || node.querySelector('svg,img,input,div')) continue;
    const text = node.textContent.trim().toLowerCase();
    const rule = text && RULES.find(([re]) => re.test(text));
    if (rule) node.insertAdjacentHTML('afterbegin', svg(rule[1]));
  }
}
new MutationObserver(paint).observe(document.body, { childList: true, subtree: true });
paint();
