// Edital verticalizado: usado na página do concurso e na prévia do painel
import { h } from '/md.js';

const filled = (v) => Boolean(String(v ?? '').trim());
const some = (list) => (list ?? []).filter(filled);
const block = (id, title, body) => (body ? `<section class="xsec" id="s-${id}" data-nav="${h(title)}"><h2>${h(title)}</h2>${body}</section>` : '');
const bullets = (items, tag = 'ul') => (some(items).length ? `<${tag}>${some(items).map((x) => `<li>${h(x)}</li>`).join('')}</${tag}>` : '');
const facts = (items) => {
  const list = items.filter(([, v]) => filled(v));
  return list.length ? `<dl class="xfacts">${list.map(([label, value]) => `<div><dt>${h(label)}</dt><dd>${h(value)}</dd></div>`).join('')}</dl>` : '';
};
const card = (title, body) => (body ? `<div class="card"><h3>${h(title)}</h3>${body}</div>` : '');
const link = (value) => (/^(https:\/\/|www\.)\S+$/.test(value) ? `<a href="${h(value.startsWith('www.') ? `https://${value}` : value)}" target="_blank" rel="noopener">${h(value)}</a>` : h(value));

// ---- datas "dd/mm/aaaa" do cronograma ----
const today = () => new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Fortaleza' }));
const days = (date) => Math.round((date - today()) / 864e5);
export function period(value) {
  const found = [...String(value).matchAll(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/g)];
  if (!found.length) return null;
  const year = found.findLast((m) => m[3])?.[3];
  if (!year) return null; // sem ano não dá para saber se já passou
  const dates = found.map((m) => new Date(Date.UTC(Number((m[3] ?? year).padStart(4, '20')), m[2] - 1, m[1])));
  return { start: dates[0], end: dates.at(-1) };
}
function timeline(dates) {
  const list = (dates ?? []).filter((d) => filled(d.label) || filled(d.value));
  if (!list.length) return '';
  let next = false;
  return `<ol class="xtime">${list.map((d) => {
    const p = period(d.value);
    let [cls, tag] = ['', ''];
    if (p) {
      if (days(p.end) < 0) [cls, tag] = ['past', 'Encerrado'];
      else if (days(p.start) <= 0) [cls, tag] = ['now', days(p.end) === 0 ? 'É hoje' : 'Em andamento'];
      else if (!next) [cls, tag, next] = ['next', `Em ${days(p.start)} dia${days(p.start) > 1 ? 's' : ''}`, true];
    }
    return `<li class="${cls}"><span class="when">${h(d.value)}</span><span class="what">${h(d.label)}</span>${tag ? `<span class="tag">${tag}</span>` : ''}</li>`;
  }).join('')}</ol>`;
}

// seções gerais do concurso
export function overview(c) {
  if (!c) return '';
  const r = c.registration ?? {};
  const e = c.exam ?? {};
  const registration = facts([['Período', r.period], ['Isenção da taxa', r.exemption]])
    + (filled(r.site) ? `<p><b>Onde se inscrever:</b> ${link(r.site)}</p>` : '') + (filled(r.how) ? `<p>${h(r.how)}</p>` : '');
  const examDay = facts([['Data', e.date], ['Horário', e.time], ['Duração', e.duration], ['Local', e.place]])
    + (some(c.rules).length ? `<div class="card"><h3>O que levar e o que não pode</h3>${bullets(c.rules)}</div>` : '');
  const rules = card('Etapas', bullets(c.stages, 'ol')) + card('Aprovação', bullets(c.approval)) + card('Desempate', bullets(c.tiebreak, 'ol')) + card('Validade do concurso', filled(c.validity) ? `<p>${h(c.validity)}</p>` : '');
  return block('geral', 'Visão geral', (filled(c.intro) ? `<p class="xintro">${h(c.intro)}</p>` : '')
      + facts((c.info ?? []).map((x) => [x.label, x.value]))
      + (some(c.alerts).length ? `<aside class="box atencao"><b>Pontos de atenção</b>${bullets(c.alerts)}</aside>` : ''))
    + block('datas', 'Cronograma', timeline(c.dates))
    + block('inscricao', 'Inscrição', registration)
    + block('prova', 'Dia da prova', examDay)
    + block('regras', 'Etapas e critérios', rules ? `<div class="grid">${rules}</div>` : '');
}

const number = (v) => { const n = Number(String(v).trim().replace(',', '.')); return String(v).trim() && Number.isFinite(n) ? n : null; };
function tests(list) {
  const rows = (list ?? []).filter((t) => filled(t.discipline));
  if (!rows.length) return '';
  const column = (key) => rows.map((t) => number(t[key]));
  const sum = (values) => (values.every((v) => v !== null) ? values.reduce((a, b) => a + b, 0) : null);
  const questions = sum(column('questions'));
  const points = sum(column('points'));
  // peso de cada disciplina na nota: pelos pontos ou, na falta deles, pelas questões
  const base = points ?? questions;
  const key = points !== null ? 'points' : 'questions';
  return `<h3>Quadro de provas</h3><div class="table"><table class="xtests"><tr><th>Disciplina</th><th>Questões</th><th>Peso</th><th>Pontos</th>${base ? '<th>Fatia da nota</th>' : ''}</tr>
    ${rows.map((t) => { const share = base ? Math.round((100 * number(t[key])) / base) : 0; return `<tr><td>${h(t.discipline)}</td><td>${h(t.questions) || '—'}</td><td>${h(t.weight) || '—'}</td><td>${h(t.points) || '—'}</td>${base ? `<td><span class="share" style="--p:${share}%">${share}%</span></td>` : ''}</tr>`; }).join('')}
    ${questions !== null || points !== null ? `<tr class="total"><th>Total</th><th>${questions ?? '—'}</th><th></th><th>${points ?? '—'}</th>${base ? '<th></th>' : ''}</tr>` : ''}</table></div>`;
}

export const roleData = (c, roleId) => c?.roles?.find((x) => x.role_id === Number(roleId)) ?? null;

export function roleSummary(r) {
  if (!r) return '';
  return facts([['Vagas', r.vacancies], ['Cadastro reserva', r.reserve], ['Salário', r.salary], ['Carga horária', r.workload], ['Escolaridade e requisitos', r.requirements], ['Taxa de inscrição', r.fee], ['Regime', r.regime]])
    + (some(r.duties).length ? `<details class="card"><summary><b>Atribuições do cargo</b></summary>${bullets(r.duties)}</details>` : '')
    + tests(r.tests);
}

// prévia do painel: resumo do cargo e conteúdo programático
export function roleInfo(c, roleId) {
  const r = roleData(c, roleId);
  if (!r) return '';
  return `${roleSummary(r)}${r.syllabus?.length ? `<h3>Conteúdo programático</h3>${r.syllabus.map((d) => `<details class="card"><summary><b>${h(d.discipline)}</b></summary><ol>${d.topics.map((t) => `<li>${h(t)}</li>`).join('')}</ol></details>`).join('')}` : ''}`;
}

export function compare(c, roles) {
  const rows = roles.map((r) => [r, roleData(c, r.id)]).filter(([, d]) => d);
  const columns = [['Vagas', 'vacancies'], ['Salário', 'salary'], ['Carga horária', 'workload'], ['Requisitos', 'requirements'], ['Taxa', 'fee']].filter(([, k]) => rows.some(([, d]) => filled(d[k])));
  if (rows.length < 2 || !columns.length) return '';
  return `<div class="table"><table class="xcompare"><tr><th>Cargo</th>${columns.map(([t]) => `<th>${t}</th>`).join('')}</tr>
    ${rows.map(([r, d]) => `<tr><th><button type="button" class="linkbtn" data-role="${r.id}">${h(r.title)}</button></th>${columns.map(([, k]) => `<td>${h(d[k]) || '—'}</td>`).join('')}</tr>`).join('')}</table></div>`;
}
