// Linha do tempo, Aula | Resumo e interações do layout de aula
const STAGES = ['mapa', 'entenda', 'decida', 'treine', 'resumo'];
const el = (tag, props) => Object.assign(document.createElement(tag), props);

export function mountLesson(lesson, { questions = [], card, conclude }) {
  if (!lesson.querySelector('h2.stage')) return false;
  let section = null;
  for (const node of [...lesson.childNodes]) {
    if (node.matches?.('h2.stage')) { section = el('section', { className: 'step' }); section.dataset.stage = node.dataset.stage; node.before(section); }
    section?.append(node);
  }
  const stage = (name) => lesson.querySelector(`[data-stage="${name}"]`);
  const nav = el('nav', { className: 'timeline', ariaLabel: 'Etapas da aula' });
  const dot = {};
  STAGES.filter(stage).forEach((name, i) => {
    dot[name] = el('button', { type: 'button', innerHTML: `<span>${i + 1}</span>${name[0].toUpperCase()}${name.slice(1)}` });
    dot[name].onclick = () => stage(name).scrollIntoView({ behavior: 'smooth' });
    nav.append(dot[name]);
  });
  const mode = el('div', { className: 'mode tabs' });
  for (const [label, compact] of [['Aula completa', false], ['Versão resumida', true]]) {
    const b = el('button', { type: 'button', textContent: label });
    b.setAttribute('aria-pressed', !compact);
    b.onclick = () => { lesson.classList.toggle('compact', compact); for (const x of mode.children) x.setAttribute('aria-pressed', x === b); };
    mode.append(b);
  }
  const top = el('div', { className: 'lesson-top' });
  top.append(mode, nav);
  lesson.before(top);
  const header = document.querySelector('header');
  new ResizeObserver(() => { top.style.top = `${header.offsetHeight}px`; }).observe(header);

  const done = (node) => { const name = node.closest('[data-stage]')?.dataset.stage; if (dot[name]) { dot[name].classList.add('done'); dot[name].firstChild.textContent = '✓'; } };
  if (stage('treine') && questions.length) stage('treine').append(el('h3', { textContent: 'Questões comentadas no estilo da banca' }), ...questions.slice(0, 3).map(card));
  if (stage('resumo')) {
    const end = el('button', { type: 'button', textContent: 'Concluir aula' });
    end.onclick = async () => { end.disabled = true; const text = await conclude(); end.disabled = !text; if (text) { done(end); end.textContent = text; } };
    stage('resumo').append(end);
  }
  lesson.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const has = (c) => b.classList.contains(c);
    const box = b.closest('.box');
    if (has('flip')) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    else if (has('node')) b.nextElementSibling.hidden = !b.nextElementSibling.hidden;
    else if (has('opt') && box) { // só os blocos do layout; as questões têm correção própria
      if (!box.querySelector('.why')) return;
      box.querySelectorAll('.opt').forEach((o) => { o.disabled = true; if (o.dataset.ok) o.classList.add('right'); });
      if (!b.dataset.ok) b.classList.add('wrong');
      box.querySelector('.why').hidden = false;
    } else if (has('pick')) {
      b.parentElement.querySelectorAll('button').forEach((o) => { o.disabled = true; if (o.dataset.ok) o.classList.add('right'); });
      if (!b.dataset.ok) b.classList.add('wrong');
    } else if (has('reveal')) b.nextElementSibling.hidden = false;
    else if (has('case')) {
      const sim = b.closest('.sim');
      sim.steps = b.dataset.steps.split(';');
      sim.querySelector('ol').replaceChildren();
      sim.querySelector('.next').disabled = false;
    } else if (has('next')) {
      const sim = b.closest('.sim');
      sim.querySelector('ol').append(el('li', { textContent: sim.steps.shift().replace(/\*\*/g, '').trim() }));
      b.disabled = !sim.steps.length;
    } else if (has('note')) {
      const text = b.previousElementSibling.value.trim();
      if (!text) return;
      b.dispatchEvent(new CustomEvent('cc-note', { bubbles: true, detail: { text, button: b } }));
    }
    done(b);
  });
  return true;
}
