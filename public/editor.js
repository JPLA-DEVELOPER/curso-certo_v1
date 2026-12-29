import { ic } from '/icons.js';
// Editor do resumo: texto formatado + elementos soltos (caixas, formas, imagens, desenhos)
import { h } from '/md.js';
import { toast } from '/ui.js';
import { clean, parseDoc, serialize, isEmpty, item, uid, FONTS, fontStack, PAGE_WIDTH, MAX_CONTENT } from '/doc.js';
import { ELEMENTS, BLOCKS, MODELS } from '/templates.js';

const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const INK = ['#0d1b2a', '#b3261e', '#1d4ed8', '#007a52', '#c2410c', '#6d28d9', '#ffffff'];
const MARK = ['#ffe566', '#a7f3b0', '#a9d8ff', '#ffc2d6', '#ffd199'];
const FILLS = ['#ffffff', '#fff1a8', '#d3f5c8', '#cfe8ff', '#ffd9e6', '#0d1b2a'];
const SIZES = [12, 14, 16, 18, 20, 24, 30, 36, 48, 64];
const EMPTY = '<p class="muted">Seu resumo está vazio. Clique em “Editar” para escrever, desenhar e montar mapas, selecione um trecho da aula ou gere com a IA.</p>';

// ---- desenho das formas em SVG (esticadas sem engrossar o traço) ----
function shapeSvg(o) {
  const { w, h: hh, sw } = o;
  const p = sw / 2 + 1;
  const a = Math.min(14, w / 3);
  const m = hh / 2;
  const head = (x, dir) => `M${x - dir * a} ${m - a * 0.6}L${x} ${m}L${x - dir * a} ${m + a * 0.6}`;
  const rect = `M${p} ${p}H${w - p}V${hh - p}H${p}Z`;
  const rad = Math.min(18, w / 4, hh / 4);
  const rx = w / 2 - p;
  const ry = hh / 2 - p;
  const d = {
    rect,
    round: `M${p + rad} ${p}H${w - p - rad}Q${w - p} ${p} ${w - p} ${p + rad}V${hh - p - rad}Q${w - p} ${hh - p} ${w - p - rad} ${hh - p}H${p + rad}Q${p} ${hh - p} ${p} ${hh - p - rad}V${p + rad}Q${p} ${p} ${p + rad} ${p}Z`,
    ellipse: `M${p} ${m}A${rx} ${ry} 0 1 0 ${w - p} ${m}A${rx} ${ry} 0 1 0 ${p} ${m}Z`,
    line: `M${p} ${m}H${w - p}`,
    arrow: `M${p} ${m}H${w - p}${head(w - p, 1)}`,
    arrow2: `M${p} ${m}H${w - p}${head(w - p, 1)}${head(p, -1)}`,
    curve: `M${p} ${p}Q${w - p} ${p} ${w - a} ${hh - p}M${w - a * 1.9} ${hh - p - a}L${w - a} ${hh - p}L${w - p} ${hh - p - a}`,
    bracket: `M${w - p} ${p}Q${w / 2} ${p} ${w / 2} ${hh * 0.2}V${hh * 0.4}Q${w / 2} ${m} ${p} ${m}Q${w / 2} ${m} ${w / 2} ${hh * 0.6}V${hh * 0.8}Q${w / 2} ${hh - p} ${w - p} ${hh - p}`,
    star: `M${[...Array(10)].map((_, i) => { const k = i % 2 ? 0.45 : 1; const t = (Math.PI * i) / 5 - Math.PI / 2; return `${w / 2 + Math.cos(t) * rx * k} ${m + Math.sin(t) * ry * k}`; }).join('L')}Z`,
    bubble: `M${p + rad} ${p}H${w - p - rad}Q${w - p} ${p} ${w - p} ${p + rad}V${hh * 0.72 - rad}Q${w - p} ${hh * 0.72} ${w - p - rad} ${hh * 0.72}H${w * 0.4}L${w * 0.18} ${hh - p}L${w * 0.24} ${hh * 0.72}H${p + rad}Q${p} ${hh * 0.72} ${p} ${hh * 0.72 - rad}V${p + rad}Q${p} ${p} ${p + rad} ${p}Z`,
    cloud: `M${w * 0.22} ${hh * 0.82}C${-w * 0.04} ${hh * 0.82} ${-w * 0.02} ${hh * 0.38} ${w * 0.2} ${hh * 0.4}C${w * 0.18} ${p} ${w * 0.56} ${-hh * 0.02} ${w * 0.62} ${hh * 0.24}C${w * 0.86} ${hh * 0.08} ${w * 1.02} ${hh * 0.36} ${w * 0.86} ${hh * 0.48}C${w * 1.06} ${hh * 0.64} ${w * 0.9} ${hh * 0.94} ${w * 0.68} ${hh * 0.82}C${w * 0.56} ${hh * 1.02} ${w * 0.32} ${hh * 1.02} ${w * 0.22} ${hh * 0.82}Z`,
    check: `M${p} ${hh * 0.55}L${w * 0.38} ${hh - p}L${w - p} ${p}`,
    cross: `M${p} ${p}L${w - p} ${hh - p}M${w - p} ${p}L${p} ${hh - p}`,
    wave: `M${p} ${m}${[...Array(Math.max(2, Math.round(w / 20)))].map((_, i, all) => { const step = (w - 2 * p) / all.length; return `q${step / 2} ${i % 2 ? m * 0.9 : -m * 0.9} ${step} 0`; }).join('')}`,
    triangle: `M${w / 2} ${p}L${w - p} ${hh - p}H${p}Z`,
    diamond: `M${w / 2} ${p}L${w - p} ${m}L${w / 2} ${hh - p}L${p} ${m}Z`,
  }[o.kind];
  const closed = d.endsWith('Z');
  return `<svg width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}"><path d="${d}" fill="${closed && o.fill ? o.fill : 'none'}" stroke="${o.color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/><path class="hit" d="${d}" fill="none" stroke="transparent" stroke-width="${Math.max(18, sw + 12)}"/></svg>`;
}
const inkPath = (pts) => (pts.length === 2 ? `M${pts[0]} ${pts[1]}h.1` : `M${pts[0]} ${pts[1]}L${pts.slice(2).join(' ')}`);
const inkSvg = (o) => `<svg width="${o.w}" height="${o.h}" viewBox="0 0 ${o.w0} ${o.h0}" preserveAspectRatio="none"><path d="${inkPath(o.pts)}" fill="none" stroke="${o.color}" stroke-width="${o.sw}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><path class="hit" d="${inkPath(o.pts)}" fill="none" stroke="transparent" stroke-width="${Math.max(16, o.sw)}" vector-effect="non-scaling-stroke"/></svg>`;

// reduz pontos do traço sem mudar o desenho (Ramer-Douglas-Peucker)
function simplify(points, eps = 0.8) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points.at(-1);
  const len = Math.hypot(bx - ax, by - ay);
  let max = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const dist = len ? Math.abs((by - ay) * x - (bx - ax) * y + bx * ay - by * ax) / len : Math.hypot(x - ax, y - ay);
    if (dist > max) { max = dist; at = i; }
  }
  if (max <= eps) return [points[0], points.at(-1)];
  return [...simplify(points.slice(0, at + 1), eps).slice(0, -1), ...simplify(points.slice(at), eps)];
}

const rotate = (x, y, deg) => { const t = (deg * Math.PI) / 180; return [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]; };
// caixa ocupada na folha, considerando o giro
function bounds(o) {
  const cx = o.x + o.w / 2;
  const cy = o.y + o.h / 2;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => rotate((i * o.w) / 2, (j * o.h) / 2, o.r));
  const xs = corners.map((c) => c[0] + cx);
  const ys = corners.map((c) => c[1] + cy);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}
const union = (list) => list.map(bounds).reduce((a, b) => ({ left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) }));

export function createEditor({ host, content, accent, onSave, upload, imageUrl }) {
  let doc = parseDoc(content);
  let editing = false;
  let tool = 'write';
  let panel = '';
  let zoom = 0; // 0 = ajustar à tela
  let scale = 1;
  let selected = new Set();
  let typing = null; // id da caixa de texto sendo digitada
  let clipboard = [];
  let range = null;
  let saveTimer;
  let historyTimer;
  let dirty = false;
  const pen = { color: '#0d1b2a', sw: 3 };
  const marker = { color: MARK[0], sw: 16 };
  let history = [JSON.stringify(doc)];
  let step = 0;
  const nodes = new Map();
  const life = new AbortController();

  const bar = make('div', { className: 'ed-bar', hidden: true });
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Ferramentas do resumo');
  const viewport = make('div', { className: 'ed-viewport' });
  const sizer = make('div', { className: 'ed-sizer' });
  const page = make('div', { className: 'ed-page lesson' });
  const text = make('div', { className: 'ed-text', spellcheck: true });
  text.setAttribute('aria-label', 'Texto do resumo');
  const layer = make('div', { className: 'ed-layer' });
  const ui = make('div', { className: 'ed-ui' });
  const capture = make('div', { className: 'ed-capture', hidden: true });
  const file = make('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
  page.append(text, layer, capture, ui);
  sizer.append(page);
  viewport.append(sizer);
  const root = make('div', { className: 'ed' }, bar, viewport, file);
  if (accent) page.style.setProperty('--accent', accent);
  host.append(root);

  const selection = () => doc.items.filter((o) => selected.has(o.id));
  const movable = () => selection().filter((o) => !o.lock);

  // ================= salvar e histórico =================
  let tooBig = false;
  // cada ação vira um passo do "desfazer"; a digitação é agrupada
  function changed({ record = true, grouped = false } = {}) {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 1500);
    if (!record) return;
    clearTimeout(historyTimer);
    if (grouped) historyTimer = setTimeout(record_, 500); else record_();
  }
  function record_() {
    clearTimeout(historyTimer);
    historyTimer = null;
    const now = JSON.stringify(doc);
    if (now === history[step]) return;
    history = [...history.slice(0, step + 1), now].slice(-80);
    step = history.length - 1;
    historyButtons();
  }
  async function flush() {
    clearTimeout(saveTimer);
    if (!dirty) return true;
    const value = serialize(doc);
    if (value.length > MAX_CONTENT) {
      if (!tooBig) toast('O resumo chegou ao tamanho máximo e não está sendo salvo. Apague parte dos desenhos ou do texto.', 'warn');
      tooBig = true;
      return false;
    }
    tooBig = false;
    dirty = false;
    const ok = await onSave(value);
    if (!ok) dirty = true;
    return ok;
  }
  function travel(delta) {
    if (historyTimer) record_();
    if (!history[step + delta]) return;
    step += delta;
    doc = JSON.parse(history[step]);
    selected = new Set();
    typing = null;
    draw();
    changed({ record: false });
    renderBar();
  }
  const historyButtons = () => {
    const u = bar.querySelector('[data-act=undo]');
    if (u) { u.disabled = step === 0; bar.querySelector('[data-act=redo]').disabled = step === history.length - 1; }
  };

  // ================= desenho da folha =================
  let flowEnd = 0; // onde o texto corrido termina
  const textEnd = () => (doc.html && text.lastElementChild ? text.lastElementChild.offsetTop + text.lastElementChild.offsetHeight : 0);
  // force: trecho novo colado ao fim empurra até o que estava numa folha ainda sem texto
  function follow(force = false) {
    const end = textEnd();
    const delta = end - flowEnd;
    if ((flowEnd || force) && delta) doc.items.filter((o) => !o.lock && bounds(o).top >= flowEnd - 4).forEach((o) => { o.y += delta; apply(o); });
    flowEnd = end;
  }
  function draw() {
    text.innerHTML = doc.html || (editing ? '<p><br></p>' : (doc.items.length ? '' : EMPTY));
    drawItems();
    flowEnd = textEnd();
  }
  function drawItems() {
    nodes.clear();
    layer.replaceChildren(...doc.items.map((o) => {
      const el = make('div', { className: `it it-${o.t}` });
      el.dataset.id = o.id;
      if (o.t === 'text') el.append(make('div', { className: 'it-body' }));
      if (o.t === 'image') el.append(make('img', { src: imageUrl(o.img), alt: 'Imagem do resumo', draggable: false }));
      nodes.set(o.id, el);
      apply(o);
      return el;
    }));
    layout();
  }
  function apply(o) {
    const el = nodes.get(o.id);
    if (!el) return;
    Object.assign(el.style, { left: `${o.x}px`, top: `${o.y}px`, width: `${o.w}px`, height: `${o.h}px`, transform: `rotate(${o.r}deg)`, opacity: o.o });
    el.classList.toggle('on', selected.has(o.id));
    el.classList.toggle('locked', Boolean(o.lock));
    el.classList.toggle('marker', Boolean(o.marker));
    const flip = o.fx || o.fy ? `scale(${o.fx ? -1 : 1},${o.fy ? -1 : 1})` : '';
    if (o.t === 'text') {
      const body = el.firstChild;
      if (typing !== o.id) body.textContent = o.text;
      el.classList.toggle('shadow', Boolean(o.shadow));
      Object.assign(el.style, { background: o.fill || 'transparent', border: o.border ? `2px solid ${o.border}` : '0', borderRadius: o.pill ? '18px' : '4px' });
      Object.assign(body.style, { fontFamily: fontStack(o.font), fontSize: `${o.size}px`, color: o.color, textAlign: o.align, fontWeight: o.bold ? 700 : 400, fontStyle: o.italic ? 'italic' : 'normal',
        textDecoration: [o.underline && 'underline', o.strike && 'line-through'].filter(Boolean).join(' ') || 'none' });
    } else if (o.t === 'image') el.firstChild.style.transform = flip;
    else {
      el.innerHTML = o.t === 'shape' ? shapeSvg(o) : inkSvg(o);
      el.firstChild.style.transform = flip;
    }
  }
  // altura e escala da folha
  function layout() {
    const header = document.querySelector('header');
    root.style.setProperty('--top', header && getComputedStyle(header).position === 'sticky' ? `${header.offsetHeight}px` : '0px');
    const free = editing || doc.items.length > 0 || Boolean(doc.paper) || doc.h > 0;
    page.className = `ed-page lesson${free ? ' free' : ''}${doc.paper ? ` paper-${doc.paper}` : ''}${editing ? ' editing' : ''}`;
    page.dataset.tool = editing ? tool : 'view';
    if (!free) { scale = 1; page.style.cssText += ';width:auto;height:auto;transform:none'; sizer.style.cssText = ''; return; }
    const avail = viewport.clientWidth || PAGE_WIDTH;
    scale = zoom || Math.min(1, Math.max(0.6, avail / PAGE_WIDTH));
    page.style.width = `${PAGE_WIDTH}px`;
    page.style.height = 'auto';
    const bottom = doc.items.reduce((n, o) => Math.max(n, bounds(o).bottom), 0);
    const height = Math.ceil(Math.max(editing ? 520 : 200, text.offsetHeight + 40, bottom + 30, doc.h));
    page.style.height = `${height}px`;
    page.style.transform = `scale(${scale})`;
    sizer.style.width = `${PAGE_WIDTH * scale}px`;
    sizer.style.height = `${height * scale}px`;
    drawHandles();
  }
  const resize = new ResizeObserver(() => layout());
  resize.observe(viewport);

  function drawHandles() {
    ui.querySelectorAll('.ed-box').forEach((e) => e.remove());
    const list = selection();
    if (!editing || !list.length || typing) return;
    const one = list.length === 1 ? list[0] : null;
    const b = one ? null : union(list);
    const frame = make('div', { className: `ed-box${one ? '' : ' multi'}` });
    Object.assign(frame.style, one ? { left: `${one.x}px`, top: `${one.y}px`, width: `${one.w}px`, height: `${one.h}px`, transform: `rotate(${one.r}deg)` }
      : { left: `${b.left}px`, top: `${b.top}px`, width: `${b.right - b.left}px`, height: `${b.bottom - b.top}px` });
    frame.style.setProperty('--u', `${1 / scale}`);
    if (!list.some((o) => o.lock)) {
      for (const [hx, hy] of one ? [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]] : [[1, 1]]) {
        const knob = make('i', { className: 'knob' });
        knob.dataset.hx = hx;
        knob.dataset.hy = hy;
        Object.assign(knob.style, { left: `${50 + hx * 50}%`, top: `${50 + hy * 50}%` });
        frame.append(knob);
      }
      frame.append(make('i', { className: 'knob turn', title: 'Girar' }), make('i', { className: 'knob grab', title: 'Arrastar', textContent: '✥' }));
    }
    ui.append(frame);
  }
  function select(ids, { keep = false } = {}) {
    const next = new Set(keep ? selected : []);
    for (const id of ids) {
      const o = doc.items.find((x) => x.id === id);
      if (!o) continue;
      const family = o.g ? doc.items.filter((x) => x.g === o.g).map((x) => x.id) : [id];
      if (keep && selected.has(id)) family.forEach((f) => next.delete(f)); else family.forEach((f) => next.add(f));
    }
    selected = next;
    nodes.forEach((el, id) => el.classList.toggle('on', selected.has(id)));
    drawHandles();
    renderBar();
  }

  // ================= ponteiro: mover, redimensionar, girar, selecionar =================
  const point = (e) => { const r = page.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; };
  function drag(e, move, end) {
    const target = e.target;
    const id = e.pointerId;
    try { page.setPointerCapture(id); } catch { /* ponteiro já liberado */ }
    const ctl = new AbortController();
    const mine = (fn) => (ev) => { if (ev.pointerId === id) fn(ev); };
    page.addEventListener('pointermove', mine(move), { signal: ctl.signal });
    const stop = mine((ev) => { ctl.abort(); end?.(ev, target); });
    page.addEventListener('pointerup', stop, { signal: ctl.signal });
    page.addEventListener('pointercancel', stop, { signal: ctl.signal });
  }
  function guides(x, y) {
    ui.querySelectorAll('.guide').forEach((g) => g.remove());
    if (x !== null && x !== undefined) ui.append(make('div', { className: 'guide v', style: `left:${x}px` }));
    if (y !== null && y !== undefined) ui.append(make('div', { className: 'guide hz', style: `top:${y}px` }));
  }
  // encaixe: bordas e centro da folha e dos outros elementos (Alt desliga)
  function snap(box, others) {
    const xs = [0, 32, PAGE_WIDTH / 2, PAGE_WIDTH - 32, PAGE_WIDTH];
    const ys = [];
    for (const o of others) { const b = bounds(o); xs.push(b.left, (b.left + b.right) / 2, b.right); ys.push(b.top, (b.top + b.bottom) / 2, b.bottom); }
    const near = (values, targets) => {
      let best = null;
      for (const v of values) for (const t of targets) if (Math.abs(t - v) < 6 / scale && (!best || Math.abs(t - v) < Math.abs(best.d))) best = { d: t - v, at: t };
      return best;
    };
    return [near([box.left, (box.left + box.right) / 2, box.right], xs), near([box.top, (box.top + box.bottom) / 2, box.bottom], ys)];
  }
  function startMove(e, onTap) {
    const list = movable();
    const [px, py] = point(e);
    const from = list.map((o) => [o.x, o.y]);
    const box = list.length ? union(list) : null;
    const others = doc.items.filter((o) => !selected.has(o.id) && o.t !== 'ink');
    let moved = false;
    drag(e, (ev) => {
      if (!box) return;
      let [dx, dy] = point(ev);
      dx -= px; dy -= py;
      if (!moved && Math.hypot(dx, dy) * scale < 4) return;
      moved = true;
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      dx = Math.max(dx, -box.left); dy = Math.max(dy, -box.top);
      dx = Math.min(dx, PAGE_WIDTH - box.right);
      if (!ev.altKey) {
        const [sx, sy] = snap({ left: box.left + dx, right: box.right + dx, top: box.top + dy, bottom: box.bottom + dy }, others);
        dx += sx?.d ?? 0; dy += sy?.d ?? 0;
        guides(sx?.at, sy?.at);
      }
      list.forEach((o, i) => { o.x = from[i][0] + dx; o.y = from[i][1] + dy; apply(o); });
      drawHandles();
    }, () => { guides(); if (moved) { layout(); changed(); renderBar(); } else onTap?.(); });
  }
  function startResize(e, knob) {
    const hx = Number(knob.dataset.hx);
    const hy = Number(knob.dataset.hy);
    const list = movable();
    if (list.length > 1) { // escala proporcional do conjunto
      const b = union(list);
      const from = list.map((o) => ({ ...o }));
      drag(e, (ev) => {
        const [px, py] = point(ev);
        const k = Math.max(0.2, Math.min((PAGE_WIDTH - b.left) / (b.right - b.left), Math.max((px - b.left) / (b.right - b.left), (py - b.top) / (b.bottom - b.top))));
        list.forEach((o, i) => {
          const s = from[i];
          Object.assign(o, { x: b.left + (s.x - b.left) * k, y: b.top + (s.y - b.top) * k, w: s.w * k, h: s.h * k });
          if (o.t === 'text') o.size = Math.min(96, Math.max(8, Math.round(s.size * k)));
          apply(o);
        });
        drawHandles();
      }, () => { layout(); changed(); renderBar(); });
      return;
    }
    const o = list[0];
    const s = { ...o };
    const cx = s.x + s.w / 2;
    const cy = s.y + s.h / 2;
    drag(e, (ev) => {
      const [px, py] = point(ev);
      const [lx, ly] = rotate(px - cx, py - cy, -s.r);
      const ax = (-hx * s.w) / 2;
      const ay = (-hy * s.h) / 2;
      let w = hx ? Math.max(12, (lx - ax) * hx) : s.w;
      let hh = hy ? Math.max(8, (ly - ay) * hy) : s.h;
      // imagem mantém a proporção pelos cantos; Shift inverte o comportamento
      if (hx && hy && ((o.t === 'image') !== ev.shiftKey)) { const k = Math.max(w / s.w, hh / s.h); w = s.w * k; hh = s.h * k; }
      const [ncx, ncy] = rotate(hx ? ax + (hx * w) / 2 : 0, hy ? ay + (hy * hh) / 2 : 0, s.r);
      Object.assign(o, { w, h: hh, x: cx + ncx - w / 2, y: cy + ncy - hh / 2 });
      apply(o);
      drawHandles();
    }, () => { layout(); changed(); renderBar(); });
  }
  function startTurn(e) {
    const list = movable();
    const b = union(list);
    const cx = (b.left + b.right) / 2;
    const cy = (b.top + b.bottom) / 2;
    const angle = (ev) => { const [x, y] = point(ev); return (Math.atan2(y - cy, x - cx) * 180) / Math.PI; };
    const start = angle(e);
    const from = list.map((o) => ({ ...o }));
    drag(e, (ev) => {
      let delta = angle(ev) - start;
      if (list.length === 1) { // gruda em 0, 45, 90…
        const total = from[0].r + delta;
        const near = Math.round(total / 45) * 45;
        if (ev.shiftKey) delta = Math.round(total / 15) * 15 - from[0].r;
        else if (Math.abs(total - near) < 4) delta = near - from[0].r;
      }
      list.forEach((o, i) => turn(o, from[i], delta, cx, cy));
      drawHandles();
    }, () => { changed(); renderBar(); });
  }
  function turn(o, s, delta, cx, cy) {
    const [x, y] = rotate(s.x + s.w / 2 - cx, s.y + s.h / 2 - cy, delta);
    Object.assign(o, { x: cx + x - o.w / 2, y: cy + y - o.h / 2, r: ((s.r + delta + 540) % 360) - 180 });
    apply(o);
  }
  function startMarquee(e) {
    const [x0, y0] = point(e);
    const rect = make('div', { className: 'marquee' });
    ui.append(rect);
    const keep = e.shiftKey;
    if (!keep) select([]);
    let box;
    drag(e, (ev) => {
      const [x, y] = point(ev);
      box = { left: Math.min(x, x0), top: Math.min(y, y0), right: Math.max(x, x0), bottom: Math.max(y, y0) };
      Object.assign(rect.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
    }, () => {
      rect.remove();
      if (box) select(doc.items.filter((o) => { const b = bounds(o); return b.left < box.right && b.right > box.left && b.top < box.bottom && b.bottom > box.top; }).map((o) => o.id), { keep });
    });
  }

  // ---- caneta, marca-texto e borracha ----
  function startInk(e) {
    const brush = tool === 'marker' ? marker : pen;
    const raw = [point(e)];
    const live = make('div', { className: `ed-live${tool === 'marker' ? ' marker' : ''}` });
    live.innerHTML = `<svg width="100%" height="100%"><path fill="none" stroke="${brush.color}" stroke-width="${brush.sw}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    ui.append(live);
    const path = live.querySelector('path');
    drag(e, (ev) => {
      for (const c of ev.getCoalescedEvents?.() ?? [ev]) raw.push(point(c));
      path.setAttribute('d', inkPath(raw.flat()));
    }, () => {
      live.remove();
      const pts = simplify(raw);
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const w = Math.max(4, Math.max(...xs) - x);
      const hh = Math.max(4, Math.max(...ys) - y);
      const round = (v) => Math.round(v * 10) / 10;
      doc.items.push(item({ t: 'ink', x: round(x), y: round(y), w: round(w), h: round(hh), w0: round(w), h0: round(hh), pts: pts.flatMap(([px, py]) => [round(px - x), round(py - y)]), color: brush.color, sw: brush.sw, marker: tool === 'marker' }));
      drawItems();
      changed();
    });
  }
  function erase(e) {
    const rub = (ev) => {
      const [px, py] = point(ev);
      const hit = doc.items.filter((o) => o.t === 'ink' && !o.lock).find((o) => {
        let [x, y] = rotate(px - o.x - o.w / 2, py - o.y - o.h / 2, -o.r);
        x = (o.fx ? -x : x) + o.w / 2; y = (o.fy ? -y : y) + o.h / 2;
        const kx = o.w / o.w0;
        const ky = o.h / o.h0;
        const reach = o.sw / 2 + 8;
        for (let i = 0; i < o.pts.length; i += 2) {
          const ax = o.pts[i] * kx;
          const ay = o.pts[i + 1] * ky;
          const bx = (o.pts[i + 2] ?? o.pts[i]) * kx;
          const by = (o.pts[i + 3] ?? o.pts[i + 1]) * ky;
          const len = (bx - ax) ** 2 + (by - ay) ** 2;
          const t = len ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len)) : 0;
          if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= reach) return true;
        }
        return false;
      });
      if (hit) { doc.items = doc.items.filter((o) => o !== hit); drawItems(); changed(); }
    };
    rub(e);
    drag(e, rub);
  }

  page.addEventListener('pointerdown', (e) => {
    if (!editing || e.button > 0) return;
    if (['pen', 'marker', 'eraser'].includes(tool)) { e.preventDefault(); return tool === 'eraser' ? erase(e) : startInk(e); }
    const knob = e.target.closest('.knob');
    if (knob) {
      e.preventDefault();
      if (knob.classList.contains('turn')) return startTurn(e);
      return knob.classList.contains('grab') ? startMove(e) : startResize(e, knob);
    }
    const el = e.target.closest('.it');
    if (el) {
      const id = el.dataset.id;
      if (typing === id) return undefined; // deixa posicionar o cursor no texto
      e.preventDefault();
      finishTyping();
      getSelection().removeAllRanges();
      text.blur();
      const o = doc.items.find((x) => x.id === id);
      const again = selected.size === 1 && selected.has(id);
      if (e.shiftKey || e.ctrlKey || e.metaKey) return select([id], { keep: true });
      if (!selected.has(id)) select([id]);
      // segundo toque numa caixa já selecionada abre a digitação
      return startMove(e, () => { if (again && o.t === 'text' && !o.lock) typeIn(o); });
    }
    finishTyping();
    if (tool === 'select') { e.preventDefault(); return startMarquee(e); }
    if (selected.size) select([]);
    return undefined;
  });
  page.addEventListener('dblclick', (e) => {
    if (!editing) return;
    const o = doc.items.find((x) => x.id === e.target.closest('.it')?.dataset.id);
    if (o?.t === 'text' && !o.lock) { select([o.id]); typeIn(o); }
    // Alt não existe no celular: o duplo toque escolhe um só elemento do grupo
    else if (o?.g) { selected = new Set([o.id]); drawItems(); renderBar(); }
  });

  function typeIn(o) {
    if (typing === o.id) return;
    typing = o.id;
    const el = nodes.get(o.id);
    const body = el.firstChild;
    el.classList.add('typing');
    body.contentEditable = 'plaintext-only';
    if (body.contentEditable !== 'plaintext-only') body.contentEditable = 'true';
    body.focus();
    getSelection().selectAllChildren(body);
    body.oninput = () => {
      o.text = body.innerText.slice(0, 5000);
      if (body.scrollHeight > o.h) { o.h = body.scrollHeight; el.style.height = `${o.h}px`; layout(); }
      changed({ grouped: true });
    };
    body.onpaste = (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); };
    drawHandles();
  }
  function finishTyping() {
    if (!typing) return;
    const el = nodes.get(typing);
    typing = null;
    if (el) { el.classList.remove('typing'); el.firstChild.contentEditable = 'false'; }
    getSelection().removeAllRanges();
    drawHandles();
  }

  // ================= operações com elementos =================
  const visibleTop = () => { const r = page.getBoundingClientRect(); return Math.max(20, (Math.max(bar.getBoundingClientRect().bottom, 0) - r.top) / scale + 24); };
  const contentBottom = () => Math.max(doc.html ? text.offsetHeight : 0, ...doc.items.map((o) => bounds(o).bottom));
  // itens pequenos vão para a parte visível; modelos e imagens, abaixo do que já existe (below)
  function add(list, { center = true, below = false } = {}) {
    if (doc.items.length + list.length > 600) return toast('Limite de elementos atingido.', 'warn');
    if (center) {
      const b = union(list);
      const dx = PAGE_WIDTH / 2 - (b.left + b.right) / 2;
      const nudge = (doc.items.length % 6) * 12;
      const dy = (below ? contentBottom() + 24 : visibleTop() + nudge) - b.top;
      list.forEach((o) => { o.x += dx + (list.length === 1 ? nudge : 0); o.y += dy; });
    }
    doc.items.push(...list);
    if (tool !== 'write') tool = 'select';
    drawItems();
    select(list.map((o) => o.id));
    changed();
    if (below) nodes.get(list.at(-1).id)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return undefined;
  }
  function duplicate(list) {
    if (!list.length) return;
    const groups = new Map();
    add(list.map((o) => {
      if (o.g && !groups.has(o.g)) groups.set(o.g, uid());
      return { ...structuredClone(o), id: uid(), x: o.x + 18, y: o.y + 18, lock: 0, ...(o.g ? { g: groups.get(o.g) } : {}) };
    }), { center: false });
  }
  function removeSelected() {
    const gone = new Set(movable().map((o) => o.id));
    if (!gone.size) return;
    doc.items = doc.items.filter((o) => !gone.has(o.id));
    selected = new Set();
    drawItems();
    renderBar();
    changed();
  }
  function update(fn, only = () => true) {
    selection().filter((o) => !o.lock && only(o)).forEach((o) => { fn(o); apply(o); });
    drawHandles();
    layout();
    changed();
  }
  function reorder(how) {
    const on = doc.items.filter((o) => selected.has(o.id));
    const off = doc.items.filter((o) => !selected.has(o.id));
    if (how === 'front') doc.items = [...off, ...on];
    else if (how === 'back') doc.items = [...on, ...off];
    else {
      const list = [...doc.items];
      const dir = how === 'up' ? 1 : -1;
      for (let i = dir > 0 ? list.length - 2 : 1; i >= 0 && i < list.length; i -= dir) {
        if (selected.has(list[i].id) && !selected.has(list[i + dir].id)) [list[i], list[i + dir]] = [list[i + dir], list[i]];
      }
      doc.items = list;
    }
    drawItems();
    changed();
  }
  // um elemento (ou grupo) alinha na folha; vários alinham entre si
  function units() {
    const map = new Map();
    for (const o of movable()) { const k = o.g ?? o.id; map.set(k, [...(map.get(k) ?? []), o]); }
    return [...map.values()].map((list) => ({ list, ...union(list) }));
  }
  const shift = (unit, dx, dy) => unit.list.forEach((o) => { o.x += dx; o.y += dy; apply(o); });
  function align(mode) {
    const groups = units();
    if (!groups.length) return;
    const view = viewport.getBoundingClientRect();
    const frame = groups.length > 1 ? union(movable()) : { left: 0, right: PAGE_WIDTH, top: visibleTop(), bottom: visibleTop() - 24 + Math.min(view.height, innerHeight - bar.offsetHeight - 80) / scale };
    for (const u of groups) {
      if (mode === 'left') shift(u, frame.left - u.left, 0);
      if (mode === 'center') shift(u, (frame.left + frame.right - u.left - u.right) / 2, 0);
      if (mode === 'right') shift(u, frame.right - u.right, 0);
      if (mode === 'top') shift(u, 0, frame.top - u.top);
      if (mode === 'middle') shift(u, 0, (frame.top + frame.bottom - u.top - u.bottom) / 2);
      if (mode === 'bottom') shift(u, 0, frame.bottom - u.bottom);
    }
    layout();
    changed();
  }
  function distribute(axis) {
    const [a, b] = axis === 'x' ? ['left', 'right'] : ['top', 'bottom'];
    const groups = units().sort((p, q) => p[a] + p[b] - q[a] - q[b]);
    if (groups.length < 3) return toast('Selecione pelo menos três elementos para distribuir.', 'info');
    const span = groups.at(-1)[b] - groups[0][a];
    const gap = (span - groups.reduce((n, u) => n + u[b] - u[a], 0)) / (groups.length - 1);
    let at = groups[0][a];
    for (const u of groups) { const size = u[b] - u[a]; shift(u, axis === 'x' ? at - u.left : 0, axis === 'y' ? at - u.top : 0); at += size + gap; }
    drawHandles();
    changed();
  }
  function rotateBy(deg) {
    const list = movable();
    if (!list.length) return;
    const b = union(list);
    list.forEach((o) => turn(o, { ...o }, deg, (b.left + b.right) / 2, (b.top + b.bottom) / 2));
    drawHandles();
    changed();
  }

  // ---- imagens ----
  async function addImage(blob, at) {
    if (!blob?.type.startsWith('image/')) return;
    const close = toast('Enviando imagem…', 'info', { sticky: true });
    try {
      const bitmap = await createImageBitmap(blob).catch(() => { throw new Error('Não consegui abrir essa imagem.'); });
      let side = 1400;
      let out;
      let size;
      do {
        const k = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
        const canvas = make('canvas', { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) });
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        size = [canvas.width, canvas.height];
        const encode = (type) => new Promise((r) => canvas.toBlob(r, type, 0.82));
        out = await encode('image/webp');
        if (out.type !== 'image/webp') out = await encode(blob.type === 'image/png' ? 'image/png' : 'image/jpeg');
        side = Math.round(side * 0.75);
      } while (out.size > 600 * 1024 && side > 300);
      const id = await upload(out);
      const w = Math.min(360, size[0]);
      const o = item({ t: 'image', img: id, x: 0, y: 0, w, h: (w * size[1]) / size[0] });
      if (at) Object.assign(o, { x: Math.max(0, Math.min(PAGE_WIDTH - w, at[0] - w / 2)), y: Math.max(0, at[1] - o.h / 2) });
      add([o], { center: !at, below: true });
    } catch (err) { toast(err.message, 'error'); } finally { close(); }
  }
  file.onchange = () => { addImage(file.files[0]); file.value = ''; };
  viewport.addEventListener('dragover', (e) => { if (editing) e.preventDefault(); });
  viewport.addEventListener('drop', (e) => { if (!editing) return; e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) addImage(f, point(e)); });

  // ================= texto corrido =================
  const inText = (node) => node && text.contains(node);
  function restoreRange() {
    text.focus({ preventScroll: true });
    const s = getSelection();
    if (range && inText(range.commonAncestorContainer)) { s.removeAllRanges(); s.addRange(range); }
    else { s.selectAllChildren(text); s.collapseToEnd(); }
  }
  function exec(command, value) {
    restoreRange();
    document.execCommand('styleWithCSS', false, true);
    if (historyTimer) record_();
    document.execCommand(command, false, value);
    syncText();
    record_();
  }
  function syncText() {
    doc.html = clean(text.innerHTML);
    if (doc.html === '<p><br></p>') doc.html = '';
    follow();
    layout();
    changed({ grouped: true });
  }
  const closest = (selector) => {
    const node = range?.startContainer;
    const el = node?.nodeType === 1 ? node : node?.parentElement;
    const found = el?.closest(selector);
    return found && text.contains(found) && found !== text ? found : null;
  };
  // bloco de primeiro nível onde está o cursor
  function block() {
    let node = range?.startContainer;
    if (!inText(node) || node === text) return null;
    while (node.parentNode !== text) node = node.parentNode;
    return node;
  }
  function moveBlock(dir) {
    const b = block();
    const other = dir < 0 ? b?.previousSibling : b?.nextSibling;
    if (!b || !other) return toast(b ? 'O bloco já está na ponta.' : 'Clique no parágrafo ou quadro que quer mover.', 'info');
    const { startContainer, startOffset } = range;
    text.insertBefore(b, dir < 0 ? other : other.nextSibling);
    range.setStart(startContainer, startOffset);
    range.collapse(true);
    restoreRange();
    syncText();
    return undefined;
  }
  function insertBlock(html) {
    const template = make('template', { innerHTML: html });
    const added = [...template.content.childNodes];
    const b = block();
    if (b) b.after(...added); else text.append(...added);
    text.querySelectorAll(':scope > p.muted').forEach((p) => p.remove());
    const first = added[0].querySelector?.('p,li,td') ?? added[0];
    range = document.createRange();
    range.selectNodeContents(first);
    restoreRange();
    added[0].scrollIntoView?.({ block: 'center' });
    syncText();
  }
  function tableEdit(what) {
    const cell = closest('td,th');
    if (!cell) return;
    const row = cell.parentElement;
    const tableEl = row.closest('table');
    const at = [...row.children].indexOf(cell);
    const blank = (tag) => make(tag, { innerHTML: '<br>' });
    if (what === 'row+') row.after(make('tr', {}, ...[...row.children].map(() => blank('td'))));
    if (what === 'row-' && tableEl.rows.length > 1) row.remove();
    if (what === 'col+') [...tableEl.rows].forEach((r) => r.cells[at]?.after(blank(r.cells[at].tagName.toLowerCase())));
    if (what === 'col-' && row.cells.length > 1) [...tableEl.rows].forEach((r) => r.cells[at]?.remove());
    syncText();
    renderBar();
  }
  text.addEventListener('input', syncText);
  text.addEventListener('paste', (e) => {
    const picture = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    e.preventDefault();
    if (picture) return addImage(picture);
    const html = e.clipboardData.getData('text/html');
    return document.execCommand(html ? 'insertHTML' : 'insertText', false, html ? clean(html) : e.clipboardData.getData('text/plain'));
  });
  // lista de revisão: clicar no quadradinho marca o item (também fora da edição)
  text.addEventListener('click', (e) => {
    const li = e.target.closest('ul.check > li');
    if (!li || e.clientX - li.getBoundingClientRect().left > 28 * scale) return;
    li.classList.toggle('done');
    syncText();
    if (!editing) flush();
  });
  let inTable = false;
  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    if (!editing || !s.rangeCount || !inText(s.getRangeAt(0).commonAncestorContainer)) return;
    range = s.getRangeAt(0).cloneRange();
    if (Boolean(closest('td,th')) !== inTable) renderBar();
  }, { signal: life.signal });

  // ================= barra de ferramentas =================
  const btn = (act, label, title, { arg = '', on = false, cls = '' } = {}) => `<button type="button" data-act="${act}" data-arg="${h(arg)}" title="${h(title)}" aria-label="${h(title)}"${on ? ' aria-pressed="true"' : ''} class="${cls}">${label}</button>`;
  const swatches = (act, colors, current, title, extra = '') => `<span class="ed-group" role="group" aria-label="${title}"><small>${title}</small>${extra}${colors.map((c) => btn(act, '', `${title}: ${c}`, { arg: c, on: c === current, cls: 'swatch' }).replace('<button', `<button style="--c:${c}"`)).join('')}<input type="color" data-color="${act}" title="${title}: outra cor" aria-label="${title}: outra cor" value="${/^#[0-9a-f]{6}$/i.test(current) ? current : '#000000'}"></span>`;
  const group = (...items) => `<span class="ed-group">${items.join('')}</span>`;
  const picker = (name, label, options, value) => `<select data-pick="${name}" aria-label="${label}" title="${label}">${options.map(([v, t]) => `<option value="${h(v)}"${String(v) === String(value) ? ' selected' : ''}>${h(t)}</option>`).join('')}</select>`;
  const numeric = (key, label, value) => `<label class="ed-num">${label}<input type="number" data-num="${key}" value="${Math.round(value)}"></label>`;
  const fontOptions = FONTS.map(([k, name]) => [k, name]);

  function writeRow() {
    inTable = Boolean(closest('td,th'));
    return [
      inTable ? group(btn('table', '+ Linha', 'Inserir linha', { arg: 'row+' }), btn('table', '− Linha', 'Excluir linha', { arg: 'row-' }), btn('table', '+ Coluna', 'Inserir coluna', { arg: 'col+' }), btn('table', '− Coluna', 'Excluir coluna', { arg: 'col-' })) : '',
      swatches('hilite', MARK, '', 'Grifar', btn('hilite', ic('eraser'), 'Tirar o grifo', { arg: 'transparent' })),
      group(btn('cmd', '<b>N</b>', 'Negrito (Ctrl+B)', { arg: 'bold' }), btn('cmd', '<i>I</i>', 'Itálico (Ctrl+I)', { arg: 'italic' }), btn('cmd', '<u>S</u>', 'Sublinhado (Ctrl+U)', { arg: 'underline' }), btn('cmd', '<s>T</s>', 'Riscado', { arg: 'strikeThrough' })),
      swatches('fore', INK.slice(0, 6), '', 'Cor'),
      group(picker('block', 'Estilo do parágrafo', [['', 'Estilo…'], ['P', 'Texto normal'], ['H3', 'Título'], ['H4', 'Subtítulo']], ''),
        picker('font', 'Fonte', [['-', 'Fonte…'], ...fontOptions], '-'),
        picker('fontSize', 'Tamanho', [['', 'Tamanho…'], [2, 'Pequeno'], [3, 'Normal'], [4, 'Médio'], [5, 'Grande'], [6, 'Enorme']], '')),
      group(btn('cmd', ic('list'), 'Lista com marcadores', { arg: 'insertUnorderedList' }), btn('cmd', ic('list-ordered'), 'Lista numerada', { arg: 'insertOrderedList' }), btn('cmd', ic('indent-increase'), 'Aumentar recuo', { arg: 'indent' }), btn('cmd', ic('indent-decrease'), 'Diminuir recuo', { arg: 'outdent' })),
      group(btn('cmd', ic('align-left'), 'Alinhar à esquerda', { arg: 'justifyLeft' }), btn('cmd', ic('align-center'), 'Centralizar', { arg: 'justifyCenter' }), btn('cmd', ic('align-right'), 'Alinhar à direita', { arg: 'justifyRight' }), btn('cmd', ic('align-justify'), 'Justificar', { arg: 'justifyFull' })),
      group(btn('block-up', ic('arrow-up') + ' Bloco', 'Mover o parágrafo ou quadro para cima'), btn('block-down', ic('arrow-down') + ' Bloco', 'Mover o parágrafo ou quadro para baixo'), btn('cmd', ic('remove-formatting'), 'Limpar formatação', { arg: 'removeFormat' })),
    ].join('');
  }
  function itemRow(list) {
    const o = list[0];
    const texts = list.filter((x) => x.t === 'text');
    const t = texts[0];
    const lines = list.find((x) => x.t === 'shape' || x.t === 'ink');
    const locked = list.every((x) => x.lock);
    if (locked) return group(btn('lock', ic('lock-open') + ' Destravar', 'Destravar', { on: true }), btn('order', 'Para frente', 'Trazer para frente', { arg: 'front' }), btn('order', 'Para trás', 'Enviar para trás', { arg: 'back' }));
    return [
      t ? group(btn('type', ic('keyboard') + ' Digitar', 'Editar o texto da caixa'), picker('itemFont', 'Fonte', fontOptions, t.font), picker('itemSize', 'Tamanho', [...new Set([...SIZES, t.size])].sort((a, b) => a - b).map((v) => [v, `${v}`]), t.size),
        btn('flag', '<b>N</b>', 'Negrito', { arg: 'bold', on: t.bold }), btn('flag', '<i>I</i>', 'Itálico', { arg: 'italic', on: t.italic }), btn('flag', '<u>S</u>', 'Sublinhado', { arg: 'underline', on: t.underline }), btn('flag', '<s>T</s>', 'Riscado', { arg: 'strike', on: t.strike }),
        ...['left', 'center', 'right', 'justify'].map((v) => btn('textAlign', ic(`align-${v}`), { left: 'Texto à esquerda', center: 'Texto centralizado', right: 'Texto à direita', justify: 'Texto justificado' }[v], { arg: v, on: t.align === v }))) : '',
      t || lines ? swatches('itemColor', INK, (t ?? lines).color, t ? 'Cor da letra' : 'Cor do traço') : '',
      t || list.some((x) => x.t === 'shape') ? swatches('itemFill', FILLS, (t ?? list.find((x) => x.t === 'shape')).fill, 'Fundo', btn('itemFill', ic('ban'), 'Sem fundo', { arg: '' })) : '',
      lines ? group('<small>Espessura</small>', picker('sw', 'Espessura', [...new Set([1, 2, 3, 5, 8, 12, 16, 24, lines.sw])].sort((a, b) => a - b).map((v) => [v, `${v}`]), lines.sw)) : '',
      group('<small>Alinhar</small>', btn('align', '⇤', 'Alinhar à esquerda', { arg: 'left' }), btn('align', '↔', 'Centralizar na horizontal', { arg: 'center' }), btn('align', '⇥', 'Alinhar à direita', { arg: 'right' }),
        btn('align', '⤒', 'Alinhar no topo', { arg: 'top' }), btn('align', '↕', 'Centralizar na vertical', { arg: 'middle' }), btn('align', '⤓', 'Alinhar embaixo', { arg: 'bottom' }),
        list.length > 2 ? btn('distribute', '⋯', 'Distribuir na horizontal', { arg: 'x' }) + btn('distribute', '⋮', 'Distribuir na vertical', { arg: 'y' }) : ''),
      group('<small>Camada</small>', btn('order', 'Frente', 'Trazer para frente', { arg: 'front' }), btn('order', '↑', 'Avançar uma camada', { arg: 'up' }), btn('order', '↓', 'Recuar uma camada', { arg: 'down' }), btn('order', 'Fundo', 'Enviar para trás', { arg: 'back' })),
      group(btn('turn', ic('rotate-ccw') + ' 15°', 'Girar para a esquerda', { arg: -15 }), btn('turn', ic('rotate-cw') + ' 15°', 'Girar para a direita', { arg: 15 }), btn('flip', ic('flip-horizontal-2'), 'Espelhar na horizontal', { arg: 'fx' }), btn('flip', ic('flip-vertical-2'), 'Espelhar na vertical', { arg: 'fy' })),
      group('<small>Opacidade</small>', picker('opacity', 'Opacidade', [1, 0.8, 0.6, 0.4, 0.2].map((v) => [v, `${v * 100}%`]), o.o)),
      list.length === 1 ? group(numeric('x', 'X', o.x), numeric('y', 'Y', o.y), numeric('w', 'Larg.', o.w), numeric('h', 'Alt.', o.h), numeric('r', 'Giro', o.r)) : '',
      group(list.length > 1 && !list.every((x) => x.g && x.g === o.g) ? btn('group', 'Agrupar', 'Agrupar (Ctrl+G)') : '', list.some((x) => x.g) ? btn('ungroup', 'Desagrupar', 'Desagrupar') : '',
        btn('lock', ic('lock'), 'Travar no lugar'), btn('dup', ic('copy') + ' Duplicar', 'Duplicar (Ctrl+D)'), btn('del', ic('trash-2') + ' Excluir', 'Excluir (Delete)', { cls: 'red' })),
    ].join('');
  }
  function toolRow() {
    if (selected.size) return itemRow(selection());
    if (tool === 'write') return writeRow();
    if (tool === 'pen') return swatches('penColor', INK, pen.color, 'Cor') + group('<small>Espessura</small>', ...[2, 3, 5, 9].map((v) => btn('penSize', `<span class="dot" style="--s:${v + 2}px"></span>`, `Espessura ${v}`, { arg: v, on: pen.sw === v }))) + '<span class="ed-hint">Desenhe na folha. Depois, use “Selecionar” para mover os traços.</span>';
    if (tool === 'marker') return swatches('markColor', MARK, marker.color, 'Cor') + group('<small>Espessura</small>', ...[10, 16, 24].map((v) => btn('markSize', `<span class="dot" style="--s:${v / 2 + 4}px"></span>`, `Espessura ${v}`, { arg: v, on: marker.sw === v })));
    if (tool === 'eraser') return `<span class="ed-hint">Passe sobre um traço para apagá-lo.</span>${group(btn('wipe', 'Apagar todos os desenhos', 'Apagar todos os desenhos', { cls: 'red' }))}`;
    return `<span class="ed-hint">Toque num elemento para selecionar ou arraste na folha para pegar vários.</span>${doc.items.length ? group(btn('all', 'Selecionar tudo', 'Selecionar tudo (Ctrl+A)')) : ''}`;
  }
  function panelRow() {
    if (panel === 'elements') {
      return ELEMENTS.map(([title, list], gi) => `<div class="ed-set"><small>${title}</small>${list.map((x, i) => btn('element', x.swatch ? `<span class="dot" style="--s:14px;background:${x.swatch}"></span> ${x.label}` : x.label, `Inserir: ${x.label}`, { arg: `${gi}.${i}` })).join('')}</div>`).join('');
    }
    if (panel === 'blocks') return `<div class="ed-set"><small>Entram no meio do texto</small>${BLOCKS.map((x, i) => btn('insert', x.label, `Inserir: ${x.label}`, { arg: i })).join('')}</div>`;
    if (panel === 'models') return `<div class="ed-set"><small>Modelos prontos para preencher</small>${MODELS.map((x, i) => btn('model', x.label, `Inserir: ${x.label}`, { arg: i })).join('')}</div>`;
    if (panel === 'paper') return `<div class="ed-set"><small>Tipo de papel</small>${[['', 'Branco'], ['creme', 'Creme'], ['pautado', 'Pautado'], ['quadriculado', 'Quadriculado'], ['pontilhado', 'Pontilhado']].map(([v, t]) => btn('paper', t, `Papel ${t}`, { arg: v, on: doc.paper === v })).join('')}</div>`;
    return '';
  }
  function renderBar() {
    if (!editing) return;
    const focused = document.activeElement?.dataset?.num;
    const scroll = bar.querySelector('.ed-context')?.scrollLeft ?? 0;
    const scrollMain = bar.querySelector('.ed-main')?.scrollLeft ?? 0;
    const t = (name, icon, label, title) => btn('tool', `<span>${icon}</span><small>${label}</small>`, title, { arg: name, on: tool === name });
    const p = (name, icon, label, title) => btn('panel', `<span>${icon}</span><small>${label}</small>`, title, { arg: name, on: panel === name });
    bar.innerHTML = `<div class="ed-row ed-main">
      ${group(t('write', ic('pencil-line'), 'Escrever', 'Escrever e formatar o texto'), t('marker', ic('highlighter'), 'Marca-texto', 'Marca-texto à mão livre'), t('pen', ic('pen-tool'), 'Caneta', 'Rabiscar'), t('eraser', ic('eraser'), 'Borracha', 'Apagar desenhos'))}
      ${group(btn('undo', `<span>${ic('undo-2')}</span><small>Desfazer</small>`, 'Desfazer (Ctrl+Z)'), btn('redo', `<span>${ic('redo-2')}</span><small>Refazer</small>`, 'Refazer (Ctrl+Y)'), t('select', ic('mouse-pointer-2'), 'Mover', 'Selecionar e mover elementos'))}
      ${group(btn('textbox', `<span>${ic('type')}</span><small>Caixa</small>`, 'Inserir caixa de texto'), btn('image', `<span>${ic('image')}</span><small>Imagem</small>`, 'Inserir imagem'), p('elements', ic('shapes'), 'Elementos', 'Selos, bilhetes, setas e formas'), p('blocks', ic('layout-grid'), 'Quadros', 'Quadros, tabelas e listas'), p('models', ic('brain'), 'Modelos', 'Mapa mental, fluxograma e outros'), p('paper', ic('file'), 'Papel', 'Tipo de papel'))}
      ${group(btn('zoom', ic('zoom-out'), 'Diminuir zoom', { arg: -1 }), btn('zoom', `${Math.round(scale * 100)}%`, 'Ajustar à tela', { arg: 0 }), btn('zoom', ic('zoom-in'), 'Aumentar zoom', { arg: 1 }), btn('space', `<span>${ic('move-vertical')}</span><small>+ Espaço</small>`, 'Aumentar a folha'))}
    </div>${panel ? `<div class="ed-panel">${panelRow()}</div>` : ''}<div class="ed-row ed-context">${toolRow()}</div>`;
    bar.querySelector('.ed-context').scrollLeft = scroll;
    bar.querySelector('.ed-main').scrollLeft = scrollMain;
    historyButtons();
    if (focused) bar.querySelector(`[data-num=${focused}]`)?.focus();
    capture.hidden = !['pen', 'marker', 'eraser'].includes(tool);
  }
  function setTool(name) {
    finishTyping();
    tool = name;
    panel = '';
    if (name !== 'write') { getSelection().removeAllRanges(); text.blur(); }
    if (name !== 'select') selected = new Set();
    text.contentEditable = String(name === 'write');
    nodes.forEach((el, id) => el.classList.toggle('on', selected.has(id)));
    layout();
    renderBar();
  }
  const ACTIONS = {
    undo: () => travel(-1), redo: () => travel(1),
    tool: setTool,
    panel: (name) => { panel = panel === name ? '' : name; renderBar(); },
    textbox: () => {
      const o = item({ t: 'text', text: 'Digite aqui', w: 220, h: 56, size: 18, fill: '#ffffff', border: '#0d1b2a' });
      add([o]);
      typeIn(o);
    },
    image: () => file.click(),
    element: (arg) => { const [g, i] = arg.split('.'); panel = ''; add(ELEMENTS[g][1][i].make()); },
    insert: (i) => { panel = ''; setTool('write'); insertBlock(BLOCKS[i].html); },
    model: (i) => { panel = ''; tool = 'select'; text.contentEditable = 'false'; add(MODELS[i].make(0), { below: true }); },
    paper: (v) => { doc.paper = v; layout(); renderBar(); changed(); },
    zoom: (dir) => { zoom = Number(dir) ? Math.min(2, Math.max(0.4, Math.round((scale + 0.15 * Number(dir)) * 100) / 100)) : 0; layout(); renderBar(); },
    space: () => { doc.h = Math.min(60000, Math.round(page.offsetHeight + 300)); layout(); changed(); },
    cmd: (c) => exec(c),
    hilite: (c) => exec('hiliteColor', c),
    fore: (c) => exec('foreColor', c),
    'block-up': () => moveBlock(-1), 'block-down': () => moveBlock(1),
    table: tableEdit,
    type: () => { const o = selection().find((x) => x.t === 'text' && !x.lock); if (o) typeIn(o); },
    flag: (k) => { const on = !selection().find((o) => o.t === 'text')?.[k]; update((o) => { o[k] = on ? 1 : 0; }, (o) => o.t === 'text'); renderBar(); },
    textAlign: (v) => { update((o) => { o.align = v; }, (o) => o.t === 'text'); renderBar(); },
    itemColor: (c) => { update((o) => { o.color = c; }, (o) => o.t !== 'image'); renderBar(); },
    itemFill: (c) => { update((o) => { o.fill = c; }, (o) => o.t === 'text' || o.t === 'shape'); renderBar(); },
    align, distribute, order: reorder, turn: (d) => rotateBy(Number(d)),
    flip: (k) => update((o) => { o[k] = o[k] ? 0 : 1; }, (o) => o.t !== 'text'),
    group: () => { const g = uid(); selection().forEach((o) => { o.g = g; }); changed(); renderBar(); },
    ungroup: () => { selection().forEach((o) => { delete o.g; }); changed(); renderBar(); },
    lock: () => { const on = !selection().every((o) => o.lock); selection().forEach((o) => { if (on) o.lock = 1; else delete o.lock; apply(o); }); drawHandles(); renderBar(); changed(); },
    dup: () => duplicate(selection()), del: removeSelected,
    all: () => select(doc.items.map((o) => o.id)),
    penColor: (c) => { pen.color = c; renderBar(); }, penSize: (v) => { pen.sw = Number(v); renderBar(); },
    markColor: (c) => { marker.color = c; renderBar(); }, markSize: (v) => { marker.sw = Number(v); renderBar(); },
    wipe: () => { doc.items = doc.items.filter((o) => o.t !== 'ink' || o.lock); drawItems(); changed(); toast('Desenhos apagados. Use “Desfazer” se foi sem querer.', 'info'); },
  };
  // o botão não pode tirar o cursor do texto
  bar.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  bar.addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b) ACTIONS[b.dataset.act](b.dataset.arg); });
  bar.addEventListener('change', (e) => {
    const { pick, color: act, num: key } = e.target.dataset;
    const v = e.target.value;
    if (act) return ACTIONS[act](v);
    if (key) return update((o) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return;
      o[key] = key === 'w' || key === 'h' ? Math.min(2000, Math.max(8, n)) : key === 'r' ? n % 360 : Math.min(key === 'x' ? PAGE_WIDTH : 60000, Math.max(0, n));
    });
    if (pick === 'block' && v) exec('formatBlock', v);
    if (pick === 'font' && v !== '-') exec('fontName', fontStack(v));
    if (pick === 'fontSize' && v) exec('fontSize', v);
    if (pick === 'block' || pick === 'font' || pick === 'fontSize') e.target.selectedIndex = 0;
    if (pick === 'itemFont') update((o) => { o.font = v; }, (o) => o.t === 'text');
    if (pick === 'itemSize') update((o) => { o.size = Number(v); }, (o) => o.t === 'text');
    if (pick === 'sw') update((o) => { o.sw = Number(v); }, (o) => o.t === 'shape' || o.t === 'ink');
    if (pick === 'opacity') update((o) => { o.o = Number(v); });
    return undefined;
  });

  // ================= teclado =================
  document.addEventListener('keydown', (e) => {
    if (!editing || !root.offsetParent || document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (key === 'escape') { if (typing) finishTyping(); else if (selected.size) select([]); else if (panel) { panel = ''; renderBar(); } return; }
    if (e.target.closest?.('input,select,textarea') || typing) return;
    if (mod && key === 'z') { e.preventDefault(); travel(e.shiftKey ? 1 : -1); return; }
    if (mod && key === 'y') { e.preventDefault(); travel(1); return; }
    if (e.target.isContentEditable) return;
    const step_ = e.shiftKey ? 10 : 1;
    const move = { arrowleft: [-step_, 0], arrowright: [step_, 0], arrowup: [0, -step_], arrowdown: [0, step_] }[key];
    if (move && selected.size) { e.preventDefault(); update((o) => { o.x += move[0]; o.y = Math.max(0, o.y + move[1]); }); renderBar(); }
    else if ((key === 'delete' || key === 'backspace') && selected.size) { e.preventDefault(); removeSelected(); }
    else if (mod && key === 'd' && selected.size) { e.preventDefault(); duplicate(selection()); }
    else if (mod && key === 'g' && selected.size) { e.preventDefault(); ACTIONS[e.shiftKey ? 'ungroup' : 'group'](); }
    else if (mod && key === 'a' && doc.items.length) { e.preventDefault(); setTool('select'); ACTIONS.all(); }
    else if (mod && key === 'c' && selected.size) { e.preventDefault(); clipboard = structuredClone(selection()); }
    else if (mod && key === 'v' && clipboard.length) { e.preventDefault(); duplicate(clipboard); }
  }, { signal: life.signal });
  // não perder o que foi feito ao sair da tela
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); }, { signal: life.signal });

  draw();
  return {
    get editing() { return editing; },
    get empty() { return isEmpty(doc); },
    start() {
      editing = true;
      tool = 'write';
      bar.hidden = false;
      text.contentEditable = 'true';
      draw();
      renderBar();
      historyButtons();
      text.focus({ preventScroll: true });
    },
    async stop() {
      finishTyping();
      editing = false;
      selected = new Set();
      panel = '';
      bar.hidden = true;
      capture.hidden = true;
      text.contentEditable = 'false';
      guides();
      draw();
      return flush();
    },
    flush,
    // acrescenta trechos (aula ou IA) ao fim do texto
    append(html) {
      const next = doc.html + clean(html);
      if (next.length > MAX_CONTENT / 2) { toast('O resumo chegou ao tamanho máximo.', 'warn'); return false; }
      const hidden = host.hidden; // mede a folha mesmo com a aula na tela
      host.hidden = false;
      layout();
      const before = textEnd();
      doc.html = next;
      draw();
      flowEnd = before;
      follow(true);
      layout();
      host.hidden = hidden;
      changed();
      return true;
    },
    // monta elementos abaixo do que já existe (mapa mental da IA)
    place(build) {
      doc.items.push(...build(contentBottom() + 30));
      draw();
      changed();
    },
    clear() { doc = parseDoc(''); selected = new Set(); history = [JSON.stringify(doc)]; step = 0; dirty = false; clearTimeout(saveTimer); clearTimeout(historyTimer); draw(); renderBar(); },
    // apaga o conteúdo, mas deixa o "Desfazer" funcionando
    replace() { doc = parseDoc(''); selected = new Set(); draw(); changed(); renderBar(); },
    refresh() { layout(); flowEnd = textEnd(); },
    destroy() { life.abort(); resize.disconnect(); return flush(); },
  };
}
