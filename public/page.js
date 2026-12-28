import { h } from '/md.js';

const facts = (items) => `<div class="grid facts">${items.filter((x) => x.value).map((x) => `<div class="card"><small>${h(x.label)}</small><b>${h(x.value)}</b></div>`).join('')}</div>`;

export const overview = (c) => (!c ? '' : `<p class="intro">${h(c.intro)}</p>${facts(c.info)}
  ${c.dates.length ? `<h2>Cronograma</h2><div class="table"><table>${c.dates.map((d) => `<tr><th>${h(d.label)}</th><td>${h(d.value)}</td></tr>`).join('')}</table></div>` : ''}
  ${c.stages.length ? `<h2>Etapas</h2><ol>${c.stages.map((x) => `<li>${h(x)}</li>`).join('')}</ol>` : ''}`);

export function roleInfo(c, roleId) {
  const r = c?.roles.find((x) => x.role_id === Number(roleId));
  if (!r) return '';
  return `${facts([['Vagas', r.vacancies], ['Salário', r.salary], ['Carga horária', r.workload], ['Requisitos', r.requirements]].map(([label, value]) => ({ label, value })))}
    ${r.syllabus.length ? `<h2>Conteúdo programático</h2>${r.syllabus.map((d) => `<details class="card"><summary><b>${h(d.discipline)}</b></summary><ul>${d.topics.map((t) => `<li>${h(t)}</li>`).join('')}</ul></details>`).join('')}` : ''}`;
}
