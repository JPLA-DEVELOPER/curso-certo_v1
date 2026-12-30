const MARK = /[ \t]*\[{1,2}\s*(c\d+(?:\s*[,;]\s*c\d+)*)\s*\]{1,2}/g;
export const strip = (text) => text.replace(MARK, '');

// confere os IDs citados e tira as marcas do texto que o aluno lê
export function extract(markdown, valid) {
  const paragraphs = [];
  for (const block of markdown.split(/\n{2,}|\n(?=[-|>] |\d+\. )/)) {
    const ids = [...block.matchAll(MARK)].flatMap((m) => m[1].split(/\s*[,;]\s*/));
    const text = strip(block).trim();
    const known = ids.filter((id) => valid.has(id));
    const unknown = ids.filter((id) => !valid.has(id));
    if (known.length || unknown.length || (text.length > 80 && !/^(#|\||```)/.test(text))) paragraphs.push({ text: text.slice(0, 300), ids: known, unknown });
  }
  return { markdown: strip(markdown), paragraphs };
}
