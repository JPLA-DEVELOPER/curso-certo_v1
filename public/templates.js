// Elementos visuais prontos e modelos de revisão
import { item, uid, PAGE_WIDTH } from '/doc.js';

const text = (props) => item({ t: 'text', ...props });
const shape = (props) => item({ t: 'shape', ...props });

// ---- elementos soltos (podem ser movidos, girados e redimensionados) ----
const stamp = (label, color, fill) => ({ label, make: () => [text({ text: label, w: Math.max(110, label.length * 12 + 34), h: 38, size: 16, bold: 1, align: 'center', color, fill, border: color, pill: 1, r: -4 })] });
const sticky = (label, fill) => ({ label, swatch: fill, make: () => [text({ text: 'Anote aqui…', w: 180, h: 140, size: 17, font: 'hand', fill, shadow: 1, r: -2 })] });
const form = (kind, label, props = {}) => ({ label, make: () => [shape({ kind, w: 150, h: 90, color: '#0d1b2a', ...props })] });

export const ELEMENTS = [
  ['Selos de estudo', [
    stamp('CAI NA PROVA', '#b3261e', '#fde8e6'), stamp('DECORE', '#6d28d9', '#f1e9fe'), stamp('PEGADINHA', '#c2410c', '#fff1e6'),
    stamp('IMPORTANTE', '#007a52', '#dcf5ea'), stamp('EXCEÇÃO', '#1d4ed8', '#e6eefe'), stamp('REVISAR', '#8a6100', '#fff4cc')]],
  ['Bilhetes', [sticky('Amarelo', '#fff1a8'), sticky('Verde', '#d3f5c8'), sticky('Azul', '#cfe8ff'), sticky('Rosa', '#ffd9e6')]],
  ['Setas e linhas', [
    form('arrow', 'Seta →', { w: 160, h: 30 }), form('arrow2', 'Seta ↔', { w: 160, h: 30 }), form('curve', 'Seta curva ⤵', { w: 120, h: 80 }),
    form('line', 'Linha', { w: 180, h: 12 }), form('wave', 'Sublinhado ondulado', { w: 180, h: 16, color: '#c2410c' }), form('bracket', 'Chave {', { w: 34, h: 150 })]],
  ['Formas', [
    form('rect', 'Retângulo'), form('round', 'Cantos redondos'), form('ellipse', 'Elipse'), form('diamond', 'Losango'), form('triangle', 'Triângulo'),
    form('bubble', 'Balão', { fill: '#ffffff' }), form('cloud', 'Nuvem', { fill: '#ffffff' }), form('star', 'Estrela', { w: 60, h: 60, color: '#8a6100', fill: '#ffe066' }),
    form('check', 'Certo ✓', { w: 50, h: 50, color: '#007a52', sw: 6 }), form('cross', 'Errado ✗', { w: 50, h: 50, color: '#b3261e', sw: 6 })]],
];

// ---- blocos que entram no meio do texto ----
const box = (kind, title) => ({ label: `Quadro: ${title}`, html: `<aside class="box ${kind}"><b>${title}</b><p>Escreva aqui…</p></aside><p><br></p>` });
const table = (rows) => `<div class="table"><table><tbody>${rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join('')}</tbody></table></div><p><br></p>`;

export const BLOCKS = [
  box('conceito', 'Conceito'), box('dica', 'Dica'), box('atencao', 'Atenção'), box('exemplo', 'Exemplo'), box('lembrete', 'Lembrete'),
  { label: 'Tabela', html: table([['Item', 'Característica', 'Exemplo'], ['<br>', '<br>', '<br>'], ['<br>', '<br>', '<br>']]) },
  { label: 'Comparativo', html: table([['Critério', 'A', 'B'], ['Definição', '<br>', '<br>'], ['Quando usar', '<br>', '<br>'], ['Pegadinha', '<br>', '<br>']]) },
  { label: 'Método Cornell', html: table([['Perguntas-chave', 'Anotações'], ['O que é?', '<br>'], ['Por que importa?', '<br>'], ['Como a banca cobra?', '<br>'], ['Resumo em 1 frase', '<br>']]) },
  { label: 'Lista de revisão ☐', html: '<ul class="check"><li>Reler a aula</li><li>Refazer as questões</li><li>Explicar sem olhar</li></ul><p><br></p>' },
  { label: 'Mnemônico', html: '<aside class="box lembrete"><b>Mnemônico: SIGLA</b><ul><li><b>S</b> — …</li><li><b>I</b> — …</li><li><b>G</b> — …</li></ul></aside><p><br></p>' },
  { label: 'Separador', html: '<hr><p><br></p>' },
];

// ---- modelos montados com vários elementos agrupados ----
const node = (x, y, w, h, value, fill, border, extra = {}) => text({ x, y, w, h, text: value, fill, border, size: 15, align: 'center', pill: 1, ...extra });
// linha ou seta ligando dois pontos
const link = (x1, y1, x2, y2, kind = 'line') => shape({ kind, x: (x1 + x2 - Math.hypot(x2 - x1, y2 - y1)) / 2, y: (y1 + y2) / 2 - 8, w: Math.hypot(x2 - x1, y2 - y1), h: 16, r: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI, color: '#526373', sw: 2 });
const COLORS = [['#dcf5ea', '#007a52'], ['#e6eefe', '#1d4ed8'], ['#fff1e6', '#c2410c'], ['#f1e9fe', '#6d28d9'], ['#fff4cc', '#8a6100'], ['#fde8e6', '#b3261e']];
const heightFor = (value, width) => 22 + value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 8) / (width - 24))), 0) * 21;

export function mindMap({ titulo, ramos }, top = 20) {
  const g = uid();
  const out = [];
  const sides = [[], []];
  ramos.slice(0, 8).forEach((r, i) => {
    const value = [r.nome, ...(r.itens ?? []).slice(0, 6).map((v) => `• ${v}`)].join('\n');
    sides[i % 2].push({ value, h: heightFor(value, 230), color: COLORS[i % COLORS.length] });
  });
  const total = Math.max(90, ...sides.map((s) => s.reduce((n, b) => n + b.h + 18, 0)));
  const cy = top + total / 2;
  const ch = Math.max(70, heightFor(titulo, 180));
  sides.forEach((list, side) => {
    let y = top + (total - list.reduce((n, b) => n + b.h + 18, -18)) / 2;
    for (const b of list) {
      const x = side ? 14 : PAGE_WIDTH - 244;
      out.push(link(PAGE_WIDTH / 2 + (side ? -90 : 90), cy, side ? x + 230 : x, y + b.h / 2), node(x, y, 230, b.h, b.value, b.color[0], b.color[1], { pill: 0 }));
      y += b.h + 18;
    }
  });
  out.push(node(PAGE_WIDTH / 2 - 90, cy - ch / 2, 180, ch, titulo, '#0d1b2a', '#0d1b2a', { color: '#ffffff', bold: 1 }));
  return out.map((i) => ({ ...i, g }));
}

function flowchart(top) {
  const g = uid();
  const out = [];
  ['Início', 'Passo 1', 'Passo 2', 'Resultado'].forEach((label, i) => {
    const y = top + i * 96;
    if (i) out.push(link(360, y - 46, 360, y, 'arrow'));
    out.push(node(260, y, 200, 50, label, COLORS[i][0], COLORS[i][1]));
  });
  return out.map((x) => ({ ...x, g }));
}
function timeline(top) {
  const g = uid();
  const out = [link(20, top + 80, 700, top + 80, 'arrow')];
  [0, 1, 2, 3].forEach((i) => {
    const x = 30 + i * 170;
    out.push(shape({ kind: 'ellipse', x: x + 62, y: top + 70, w: 20, h: 20, color: COLORS[i][1], fill: COLORS[i][0] }),
      node(x, i % 2 ? top + 110 : top, 145, 50, `Data ${i + 1}\nAcontecimento`, COLORS[i][0], COLORS[i][1], { pill: 0, size: 13 }));
  });
  return out.map((x) => ({ ...x, g }));
}
function flashcards(top) {
  return [0, 1].flatMap((i) => {
    const g = uid();
    return [node(20, top + i * 120, 330, 100, 'PERGUNTA\nEscreva aqui', '#fff4cc', '#8a6100', { pill: 0 }), node(370, top + i * 120, 330, 100, 'RESPOSTA\nEscreva aqui', '#dcf5ea', '#007a52', { pill: 0 })].map((x) => ({ ...x, g }));
  });
}

export const MODELS = [
  { label: '🧠 Mapa mental', make: (top) => mindMap({ titulo: 'Tema central', ramos: ['Conceito', 'Características', 'Exemplos', 'Exceções'].map((nome) => ({ nome, itens: ['…'] })) }, top) },
  { label: '🔀 Fluxograma', make: flowchart },
  { label: '📅 Linha do tempo', make: timeline },
  { label: '🃏 Cartões pergunta e resposta', make: flashcards },
];
