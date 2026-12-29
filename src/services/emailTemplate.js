const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function email({ base, title, lines, button, url, note }) {
  const text = [title, ...lines, url && `${button}: ${url}`, note, 'Equipe Curso Certo'].filter(Boolean).join('\n\n');
  const p = (v, style = '') => `<p style="margin:0 0 14px;line-height:1.6;${style}">${esc(v)}</p>`;
  const html = `<div style="background:#f2f5f7;padding:24px 12px;font-family:Arial,sans-serif;color:#0d1b2a">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;border-top:6px solid #007a52;padding:28px">
${base ? `<img src="${esc(base)}/logo.png" alt="Curso Certo" height="44" style="display:block;margin:0 auto 20px">` : p('Curso Certo', 'font-weight:bold')}
<h1 style="font-size:21px;margin:0 0 16px">${esc(title)}</h1>${lines.map((l) => p(l)).join('')}
${url ? `<p style="text-align:center;margin:24px 0"><a href="${esc(url)}" style="background:#007a52;color:#fff;text-decoration:none;padding:13px 26px;border-radius:10px;font-weight:bold;display:inline-block">${esc(button)}</a></p>${p(`Se o botão não funcionar, copie este endereço: ${url}`, 'font-size:12px;color:#5b6b7a;word-break:break-all')}` : ''}
${note ? p(note, 'font-size:13px;color:#5b6b7a') : ''}</div></div>`;
  return { text, html };
}
