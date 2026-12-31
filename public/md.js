import { block } from './blocks.js';

export const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const inline = (s) => h(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const BOX = { dica: 'Dica', atencao: 'Atenção', exemplo: 'Exemplo', fluxo: 'Passo a passo' };

export function md(source) {
  const lines = String(source ?? '').split('\n');
  let out = '';
  const take = (re) => { const found = []; while (lines.length && re.test(lines[0])) found.push(lines.shift()); return found; };
  while (lines.length) {
    const line = lines[0];
    if (/^```mermaid\s*$/.test(line)) {
      lines.shift();
      const code = take(/^(?!```)/);
      lines.shift();
      out += `<pre class="mermaid">${h(code.join('\n'))}</pre>`;
    } else if (/^>/.test(line)) {
      const body = [lines.shift(), ...take(/^>(?! ?\[!)/)].map((l) => l.replace(/^> ?/, ''));
      const tag = /^\[!([a-z-]+)\] *(.*)$/i.exec(body[0]);
      const custom = tag && block(tag[1].toLowerCase(), tag[2], body.slice(1), md, inline, h);
      if (custom) { out += custom; continue; }
      const kind = /^\[!(dica|atencao|exemplo|fluxo)\]/i.exec(body[0])?.[1].toLowerCase();
      if (kind) body[0] = body[0].replace(/^\[!\w+\] */, '');
      out += `<aside class="box ${kind ?? ''}">${kind ? `<b>${BOX[kind]}</b>` : ''}${md(body.join('\n'))}</aside>`;
    } else if (/^\|/.test(line)) {
      const rows = take(/^\|/).filter((l) => !/^[|\s:-]+$/.test(l)).map((l) => l.replace(/^\||\|\s*$/g, '').split('|'));
      out += `<div class="table"><table>${rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join('')}</tr>`).join('')}</table></div>`;
    } else if (/^(- |\d+\. )/.test(line)) {
      const tag = line.startsWith('- ') ? 'ul' : 'ol';
      out += `<${tag}>${take(tag === 'ul' ? /^- / : /^\d+\. /).map((l) => `<li>${inline(l.replace(/^(- |\d+\. )/, ''))}</li>`).join('')}</${tag}>`;
    } else {
      lines.shift();
      const title = /^(#{1,3}) (.+)/.exec(line);
      const stage = /^# (Mapa|Entenda|Decida|Treine|Resumo)\s*$/.exec(line);
      if (stage) out += `<h2 class="stage" data-stage="${stage[1].toLowerCase()}">${stage[1]}</h2>`;
      else if (title) out += `<h${title[1].length === 3 ? 4 : 3}>${inline(title[2])}</h${title[1].length === 3 ? 4 : 3}>`;
      else if (line.trim()) out += `<p>${inline(line)}</p>`;
    }
  }
  return out;
}
