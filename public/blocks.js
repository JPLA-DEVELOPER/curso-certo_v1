// Blocos do layout de aula ("> [!tipo] título"), desenhados a partir do Markdown
const COLORS = ['verde', 'vermelho', 'amarelo', 'azul'];
const items = (body) => body.filter((l) => /^(- |\d+\. )/.test(l)).map((l) => l.replace(/^(- |\d+\. )/, '').split('::').map((s) => s.trim()));
const rest = (body) => body.filter((l) => !/^(- |\d+\. )/.test(l)).join('\n');
const btn = (cls, label, data = '') => `<button type="button" class="${cls}" ${data}>${label}</button>`;

export function block(kind, title, body, md, inline, h) {
  const head = title ? `<b>${inline(title)}</b>` : '';
  const list = items(body);
  const box = (name, html) => `<aside class="box ${kind}">${name ? `<b>${name}</b> ` : ''}${html}</aside>`;
  switch (kind) {
    case 'objetivos': return box('Ao final você saberá', md(body.join('\n')));
    case 'termo': return box('', `${head}: ${inline(body.join(' '))}`);
    case 'como-ler': return box('Como ler', md(body.join('\n')));
    case 'resumo': return box('Pontos-chave', md(body.join('\n')));
    case 'pergunta': case 'aquecimento': {
      const opts = body.map((l) => /^- \[( |x)\] (.+)/i.exec(l)).filter(Boolean);
      return box(kind === 'pergunta' ? 'Pergunta da etapa' : 'Antes de começar', `<p>${inline(title)}</p>${opts.map((o) => btn('opt', inline(o[2]), `data-ok="${o[1] === ' ' ? '' : 1}"`)).join('')}
        <div class="why" hidden>${md(body.filter((l) => !/^- \[/.test(l)).join('\n'))}</div>`);
    }
    case 'mapa': return `<div class="map"><div class="root">${inline(title)}</div><ul>${list.map(([color, name, leaves = ''], i) => `<li class="${COLORS.includes(color) ? color : COLORS[i % 4]}">${btn('node', `${inline(name ?? color)} ＋`)}<ul hidden>${leaves.split(';').map((x) => `<li>${inline(x.trim())}</li>`).join('')}</ul></li>`).join('')}</ul></div>`;
    case 'figura': return `<figure class="fig">${body.filter(Boolean).map((l) => `<div>${l.split('|').map((p) => `<span>${inline(p.trim())}</span>`).join('<i>→</i>')}</div>`).join('')}${title ? `<figcaption>${inline(title)}</figcaption>` : ''}</figure>`;
    case 'fluxo': return `<div class="flow">${head}<ol>${list.map(([step, no]) => `<li><span>${inline(step)}</span>${no ? `<em>${inline(no)}</em>` : ''}</li>`).join('')}</ol>${md(rest(body))}</div>`;
    case 'cartoes': return `<div class="flips">${list.map(([front, back = '']) => btn('flip', `<span><span>${inline(front)}<small>toque para virar</small></span><span>${inline(back)}</span></span>`, 'aria-pressed="false"')).join('')}</div>`;
    case 'simulador': return `<div class="box sim"><b>Simulador: ${inline(title || 'escolha um caso')}</b><div>${list.map(([name, steps = '']) => btn('case', inline(name), `data-steps="${h(steps)}"`)).join('')}</div><ol></ol>${btn('next', 'Próximo passo', 'disabled')}</div>`;
    case 'desafio': {
      const answers = [...new Set(list.map((i) => i[1]).filter(Boolean))].sort();
      return `<div class="box game"><b>Desafio: ${inline(title)}</b>${list.map(([q, a]) => `<div class="round"><span>${inline(q)}</span>${answers.map((o) => btn('pick', inline(o), `data-ok="${o === a ? 1 : ''}"`)).join('')}</div>`).join('')}</div>`;
    }
    case 'tente': return box('Sua vez', `<p>${inline(title)}</p>${btn('reveal', 'Ver resolução')}<div class="why" hidden>${md(body.join('\n'))}</div>`);
    case 'explique': return box('Explique com suas palavras', `<p>${inline(title)}</p><textarea rows="3" aria-label="Sua explicação"></textarea>${btn('note', 'Salvar nas anotações')}`);
    default: return null;
  }
}
