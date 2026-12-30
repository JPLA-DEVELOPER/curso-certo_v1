// divide as fontes respeitando títulos, artigos de lei e tabelas
const HEADING = /^\s*(#{1,4}\s|(T[ÍI]TULO|CAP[ÍI]TULO|SE[ÇC][ÃA]O|Se[çc][ãa]o|Cap[íi]tulo|T[íi]tulo)\s+[IVXLC\d]+\b)/;
const ARTICLE = /^\s*Art\.?\s*\d+/;

function units(text, size) {
  const out = [];
  for (const line of text.split(/\n/)) {
    if (!line.trim()) continue;
    const last = out.at(-1);
    const table = line.trim().startsWith('|');
    if (HEADING.test(line)) out.push({ heading: true, text: line.trim() });
    else if (last && !last.heading && table === last.table && (table || !ARTICLE.test(line)) && (table || last.article)) last.text += `\n${line.trim()}`;
    else out.push({ text: line.trim(), table, article: ARTICLE.test(line) });
  }
  // só o que passa do tamanho é cortado, entre palavras; tabelas ficam inteiras até 6 mil caracteres
  return out.flatMap((u) => (u.text.length <= (u.table ? 6000 : size) ? [u]
    : u.text.match(new RegExp(`[\\s\\S]{1,${size}}(?=\\s|$)|[\\s\\S]{1,${size}}`, 'g')).map((t) => ({ text: t.trim() }))));
}

export function split(text, size = 1500) {
  const out = [];
  let title = '';
  let cur = [];
  let length = 0;
  const flush = () => {
    if (cur.length) out.push([title, ...cur].filter(Boolean).join('\n'));
    cur = []; length = 0;
  };
  for (const u of units(text, size)) {
    // cada trecho leva o título da sua parte, para não perder o contexto
    if (u.heading) { flush(); title = u.text; continue; }
    if (length + u.text.length > size) flush();
    cur.push(u.text); length += u.text.length;
  }
  flush();
  return out.length || !title ? out : [title];
}
