// Formato do resumo do aluno e limpeza do HTML
// Antigo: só HTML. Novo: {"v":2,"html":"…","items":[…],"h":0,"paper":""} (itens = elementos soltos na folha)
export const PAGE_WIDTH = 720;
export const MAX_CONTENT = 400000;

export const FONTS = [
  ['', 'Padrão', 'system-ui, sans-serif'],
  ['serif', 'Serifada', 'Georgia, serif'],
  ['times', 'Clássica', "'Times New Roman', Times, serif"],
  ['arial', 'Arial', 'Arial, Helvetica, sans-serif'],
  ['verdana', 'Verdana', 'Verdana, Geneva, sans-serif'],
  ['mono', 'Máquina', "'Courier New', Courier, monospace"],
  ['hand', 'Manuscrita', "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive"],
];
export const fontStack = (key) => (FONTS.find((f) => f[0] === key) ?? FONTS[0])[2];

const TAGS = new Set(['P', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'H3', 'H4', 'UL', 'OL', 'LI', 'ASIDE', 'DIV', 'SPAN', 'FONT', 'HR', 'TABLE', 'TBODY', 'TR', 'TH', 'TD', 'BR']);
const CLASSES = ['box', 'dica', 'atencao', 'exemplo', 'conceito', 'lembrete', 'table', 'check', 'done'];
const STYLES = ['color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-align', 'text-decoration', 'text-decoration-line'];

export function clean(html) {
  const doc = new DOMParser().parseFromString(String(html ?? ''), 'text/html');
  doc.querySelectorAll('script,style,iframe,object,template,svg,math').forEach((e) => e.remove());
  [...doc.body.querySelectorAll('*')].reverse().forEach((e) => {
    if (!TAGS.has(e.tagName)) return e.replaceWith(...e.childNodes);
    const cls = [...e.classList].filter((c) => CLASSES.includes(c)).join(' ');
    const style = STYLES.map((p) => [p, e.style.getPropertyValue(p)])
      .filter(([, v]) => v && v !== 'transparent' && !/url|var|expression|\\/i.test(v)).map(([p, v]) => `${p}:${v}`).join(';');
    const size = e.tagName === 'FONT' && /^[1-7]$/.test(e.getAttribute('size') ?? '') ? e.getAttribute('size') : null;
    [...e.attributes].forEach((a) => e.removeAttribute(a.name));
    if (cls) e.setAttribute('class', cls);
    if (style) e.setAttribute('style', style);
    if (size) e.setAttribute('size', size);
  });
  return doc.body.innerHTML;
}

const num = (v, min, max, fallback) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(max, Math.max(min, Number(v))) : fallback);
const color = (v, fallback) => (/^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
export const SHAPES = ['rect', 'round', 'ellipse', 'line', 'arrow', 'arrow2', 'curve', 'bracket', 'star', 'bubble', 'cloud', 'check', 'cross', 'wave', 'triangle', 'diamond'];

let seq = 0;
export const uid = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`;

// só passam campos conhecidos, com valores dentro dos limites
export function item(x) {
  if (!x || !['text', 'shape', 'image', 'ink'].includes(x.t)) return null;
  const o = {
    id: /^\w{1,30}$/.test(x.id ?? '') ? x.id : uid(), t: x.t,
    x: num(x.x, -2000, 3000, 0), y: num(x.y, -2000, 60000, 0), w: num(x.w, 4, 2000, 160), h: num(x.h, 4, 4000, 60),
    r: num(x.r, -360, 360, 0), o: num(x.o, 0.1, 1, 1),
  };
  for (const flag of ['lock', 'fx', 'fy']) if (x[flag]) o[flag] = 1;
  if (/^\w{1,30}$/.test(x.g ?? '')) o.g = x.g;
  if (o.t === 'text') {
    Object.assign(o, {
      text: String(x.text ?? '').slice(0, 5000), font: FONTS.some((f) => f[0] === x.font) ? x.font : '', size: num(x.size, 8, 96, 16),
      color: color(x.color, '#0d1b2a'), fill: color(x.fill, ''), border: color(x.border, ''), align: ['left', 'center', 'right', 'justify'].includes(x.align) ? x.align : 'left',
    });
    for (const flag of ['bold', 'italic', 'underline', 'strike', 'shadow', 'pill']) if (x[flag]) o[flag] = 1;
  } else if (o.t === 'shape') {
    Object.assign(o, { kind: SHAPES.includes(x.kind) ? x.kind : 'rect', color: color(x.color, '#0d1b2a'), fill: color(x.fill, ''), sw: num(x.sw, 1, 30, 3) });
  } else if (o.t === 'image') {
    if (!/^\d{1,15}$/.test(String(x.img))) return null;
    o.img = Number(x.img);
  } else {
    const pts = Array.isArray(x.pts) ? x.pts.slice(0, 4000).map((v) => num(v, -5000, 70000, 0)) : [];
    if (pts.length < 2) return null;
    Object.assign(o, { pts, w0: num(x.w0, 1, 5000, o.w), h0: num(x.h0, 1, 60000, o.h), color: color(x.color, '#0d1b2a'), sw: num(x.sw, 1, 60, 3) });
    if (x.marker) o.marker = 1;
  }
  return o;
}

const PAPERS = ['', 'pautado', 'quadriculado', 'pontilhado', 'creme'];
export function parseDoc(content) {
  const empty = { html: '', items: [], h: 0, paper: '' };
  const raw = String(content ?? '');
  if (!raw.startsWith('{"v":2')) return { ...empty, html: clean(raw) };
  try {
    const d = JSON.parse(raw);
    return { html: clean(d.html), items: (Array.isArray(d.items) ? d.items : []).slice(0, 600).map(item).filter(Boolean), h: num(d.h, 0, 60000, 0), paper: PAPERS.includes(d.paper) ? d.paper : '' };
  } catch { return empty; }
}

export const isEmpty = (d) => !d.items.length && !d.html.replace(/<(?!hr|table)[^>]*>|&nbsp;|\s/g, '');
// sem elementos soltos nem papel, continua sendo só HTML
export function serialize(d) {
  if (!d.items.length && !d.paper && !d.h) return isEmpty(d) ? '' : d.html;
  return JSON.stringify({ v: 2, html: d.html, items: d.items, h: d.h, paper: d.paper });
}
