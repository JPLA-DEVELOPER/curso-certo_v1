// Página do concurso: cabeçalho, navegação por seções, cargos e edital verticalizado com marcação de estudo
import { h } from '/md.js';
import { toast, date } from '/ui.js';
import { roleData, period, timeline } from '/page.js';

const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const STEPS = ['Estudei', 'Revisei', 'Fiz questões'];
// identifica o assunto pelo texto, para a marcação sobreviver a mudanças de ordem
const key = (text) => { let n = 2166136261; for (const c of text) n = Math.imul(n ^ c.codePointAt(0), 16777619); return (n >>> 0).toString(36); };
const local = {
  get: (id) => { try { return JSON.parse(localStorage.getItem(`edital-${id}`)) ?? {}; } catch { return {}; } },
  set: (id, marks) => { try { localStorage.setItem(`edital-${id}`, JSON.stringify(marks)); } catch { /* sem armazenamento */ } },
};

// edital verticalizado: do edital oficial; sem ele, as aulas do curso
function syllabusOf(info, role) {
  if (info?.syllabus?.length) return info.syllabus.map((d) => ({ discipline: d.discipline, topics: d.topics.filter(Boolean) })).filter((d) => d.topics.length);
  return role.disciplines.map((d) => ({ discipline: d.discipline, topics: d.topics.map((t) => t.title) }));
}

async function checklist(box, role, groups, api, signedIn) {
  let marks = local.get(role.id);
  if (signedIn) {
    try { const saved = (await api(`/my/syllabus/${role.id}`)).marks; if (Object.keys(saved).length) marks = saved; } catch { /* fica com a cópia deste aparelho */ }
  }
  if (!box.isConnected) return;
  const ids = groups.map((d) => d.topics.map((t) => key(`${d.discipline}|${t}`)));
  box.innerHTML = `<div class="xprogress card"></div>
    <div class="xfilter"><input type="search" placeholder="Buscar assunto" aria-label="Buscar assunto"><label class="check"><input type="checkbox"> Só o que falta estudar</label></div>
    ${groups.map((d, i) => `<details class="card xdisc"${i ? '' : ' open'}><summary><b>${h(d.discipline)}</b><span class="count-of"></span><progress max="100" value="0" aria-label="Progresso em ${h(d.discipline)}"></progress></summary>
      <div class="table"><table><tr><th>Assunto</th>${STEPS.map((s) => `<th class="step">${s}</th>`).join('')}</tr>
      ${d.topics.map((t, j) => `<tr data-k="${ids[i][j]}"><td><span class="num">${i + 1}.${j + 1}</span> ${h(t)}</td>${STEPS.map((s, b) => `<td class="step"><input type="checkbox" data-b="${1 << b}"${(marks[ids[i][j]] ?? 0) & (1 << b) ? ' checked' : ''} aria-label="${s}: ${h(t)}"></td>`).join('')}</tr>`).join('')}</table></div></details>`).join('')}
    <p class="muted">${signedIn ? 'Suas marcações ficam salvas na sua conta.' : 'Suas marcações ficam salvas neste aparelho. Entre na sua conta para levar para outros.'}</p>`;
  const totals = () => {
    const all = ids.flat();
    const count = (list, bit) => list.filter((k) => (marks[k] ?? 0) & bit).length;
    box.querySelector('.xprogress').innerHTML = STEPS.map((s, b) => { const n = count(all, 1 << b); const p = all.length ? Math.round((100 * n) / all.length) : 0; return `<div><b>${p}%</b><small>${s} · ${n} de ${all.length}</small><progress max="100" value="${p}" aria-label="${s}"></progress></div>`; }).join('');
    box.querySelectorAll('.xdisc').forEach((el, i) => {
      const n = count(ids[i], 1);
      el.querySelector('.count-of').textContent = `${n}/${ids[i].length}`;
      el.querySelector('progress').value = Math.round((100 * n) / ids[i].length);
    });
  };
  const search = box.querySelector('input[type=search]');
  const pending = box.querySelector('.xfilter input[type=checkbox]');
  const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const filter = () => {
    box.querySelectorAll('.xdisc').forEach((el) => {
      let shown = 0;
      el.querySelectorAll('tr[data-k]').forEach((tr) => {
        tr.hidden = !plain(tr.cells[0].textContent).includes(plain(search.value)) || (pending.checked && Boolean((marks[tr.dataset.k] ?? 0) & 1));
        shown += tr.hidden ? 0 : 1;
      });
      el.hidden = !shown;
      if (search.value && shown) el.open = true;
    });
  };
  search.oninput = filter;
  pending.onchange = filter;
  let timer;
  box.onchange = (e) => {
    const bit = Number(e.target.dataset.b);
    if (!bit) return;
    const k = e.target.closest('tr').dataset.k;
    const value = e.target.checked ? (marks[k] ?? 0) | bit : (marks[k] ?? 0) & ~bit;
    if (value) marks[k] = value; else delete marks[k];
    local.set(role.id, marks);
    totals();
    if (pending.checked) filter();
    clearTimeout(timer);
    if (signedIn) timer = setTimeout(() => api(`/my/syllabus/${role.id}`, 'PUT', { marks }).catch((err) => toast(`Marcação não salva na conta: ${err.message}`, 'warn')), 800);
  };
  totals();
}

// só o essencial: cargos do edital, inscrição, prova e etapas
function mainInfo(c, all) {
  const cols = [['title', 'Cargo'], ['vacancies', 'Vagas'], ['reserve', 'Cadastro reserva'], ['salary', 'Salário'], ['education', 'Escolaridade'], ['workload', 'Carga horária']]
    .filter(([k]) => all.some((r) => String(r[k] ?? '').trim()));
  const facts = [['Inscrições', c?.registration?.period], ['Site de inscrição', c?.registration?.site], ['Data da prova', c?.exam?.date], ['Etapas', c?.stages?.join(', ')], ['Taxa de inscrição', [...new Set((c?.roles ?? []).map((r) => r.fee).filter(Boolean))].join(' · ')]].filter(([, v]) => v);
  const schedule = timeline(c?.dates);
  return `${all.length ? `<section class="xsec" id="s-vagas" data-nav="Cargos e vagas"><h2>Cargos e vagas</h2>${c?.intro ? `<p class="xintro">${h(c.intro)}</p>` : ''}<div class="table card"><table><tr>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr>${all.map((r) => `<tr>${cols.map(([k]) => `<td>${h(r[k] || '—')}</td>`).join('')}</tr>`).join('')}</table></div></section>` : ''}
    ${facts.length ? `<section class="xsec" id="s-datas" data-nav="Inscrição e prova"><h2>Inscrição e prova</h2><dl class="xfacts">${facts.map(([l, v]) => `<div><dt>${l}</dt><dd>${h(v)}</dd></div>`).join('')}</dl></section>` : ''}
    ${schedule ? `<section class="xsec" id="s-cronograma" data-nav="Cronograma"><h2>Cronograma</h2>${schedule}</section>` : ''}`;
}

// o cronograma entra item a item ao aparecer na tela; os números do topo contam até o valor
function animate(main) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const line = main.querySelector('.xtime');
  if (line && 'IntersectionObserver' in window) {
    line.classList.add('wait-view');
    new IntersectionObserver(([entry], observer) => {
      if (!entry.isIntersecting) return;
      line.classList.replace('wait-view', 'enter');
      observer.disconnect();
    }, { threshold: 0.1 }).observe(line);
  }
  for (const value of main.querySelectorAll('.xstats b')) {
    const end = Number(value.textContent);
    if (!Number.isInteger(end) || end < 2) continue;
    const start = performance.now();
    const step = (now) => {
      const part = Math.min(1, Math.max(0, (now - start) / 900));
      value.textContent = Math.round(end * (1 - (1 - part) ** 3));
      if (part < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

export function mountExam(main, { edital, roles, content, api, signedIn }) {
  // aparecem os cargos com curso pronto ou com informações do edital
  const shown = roles.filter((r) => r.disciplines.length || roleData(content, r.id));
  const when = edital.exam_date ? new Date(`${String(edital.exam_date).slice(0, 10)}T00:00:00Z`) : period(content?.exam?.date ?? '')?.start;
  const left = when ? Math.round((when - new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Fortaleza' }))) / 864e5) : null;
  const all = content?.all_roles?.length ? content.all_roles : roles.map((r) => ({ title: r.title, ...roleData(content, r.id), education: '' }));
  const total = all.length;
  const pay = Math.max(0, ...[...all, ...(content?.roles ?? [])].flatMap((r) => String(r.salary ?? '').match(/\d{1,3}(\.\d{3})+(,\d{2})?|\d+(,\d{2})?/g) ?? []).map((n) => Number(n.replace(/\./g, '').replace(',', '.'))).filter((n) => n >= 500));
  const stats = [
    left === null ? null : left > 0 ? [left, left === 1 ? 'dia para a prova' : 'dias para a prova'] : left === 0 ? ['Hoje', 'é o dia da prova'] : [date(when.getTime() + 12 * 36e5), 'prova realizada'],
    total ? [total, total === 1 ? 'cargo' : 'cargos'] : null,
    pay ? [money(Math.round(pay * 100)), 'salário de até'] : null,
  ].filter(Boolean);
  main.innerHTML = `<div class="xpage"><a class="back" href="#/concursos">‹ Concursos</a>
    <div class="xhero">${edital.has_image ? `<img src="/api/exams/${h(edital.slug)}/image" alt="">` : ''}<div>
      <p class="xchips"><span>${h(edital.city)}/${h(edital.state)}</span><span>Banca: ${h(edital.board ?? 'a definir')}</span>${edital.notice_number ? `<span>Edital ${h(edital.notice_number)}</span>` : ''}${when ? `<span>Prova: ${date(when.getTime() + 12 * 36e5)}</span>` : ''}</p>
      <h1>${h(edital.title)}</h1>
      ${stats.length ? `<div class="xstats">${stats.map(([v, l]) => `<div><b>${h(v)}</b><span>${h(l)}</span></div>`).join('')}</div>` : ''}
      <p class="xactions">${edital.has_notice ? `<a class="btn" href="/api/exams/${h(edital.slug)}/edital" download>Baixar edital (PDF)</a>` : ''}
        ${edital.notice_url?.startsWith('https://') ? `<a class="btn ghost" href="${h(edital.notice_url)}" rel="noopener" target="_blank">Edital oficial</a>` : ''}
        <button type="button" class="ghost" id="print">Imprimir</button></p></div></div>
    <nav class="xnav" aria-label="Seções do concurso"></nav>
    ${mainInfo(content, all)}
    ${shown.length ? `<section class="xsec" id="s-cargos" data-nav="Cargos"><h2>Curso por cargo</h2>
        <p>Para qual cargo você vai concorrer?</p><div class="xroles" role="tablist">${shown.map((r) => `<button type="button" role="tab" data-role="${r.id}">${h(r.title)}</button>`).join('')}</div><div id="info"></div></section>
      <section class="xsec" id="s-edital" data-nav="Edital verticalizado"><details><summary><b>Edital verticalizado</b> · marque o que já estudou</summary><div id="checklist"></div></details></section>
      <section class="xsec" id="s-curso" data-nav="Curso"><h2>Curso</h2><div id="course"></div></section>`
    : '<p class="card">Os cursos deste concurso serão publicados em breve.</p>'}
    <p class="muted">Material de apoio. Confira sempre o edital oficial e suas retificações.</p></div>`;

  animate(main);
  const nav = main.querySelector('.xnav');
  nav.innerHTML = [...main.querySelectorAll('.xsec')].map((s) => `<button type="button" data-to="${s.id}">${h(s.dataset.nav)}</button>`).join('');
  const show = async (id) => {
    const r = shown.find((x) => String(x.id) === String(id));
    const info = roleData(content, r.id);
    main.querySelectorAll('.xroles button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.role === String(r.id))));
    main.querySelector('#info').innerHTML = '';
    const groups = syllabusOf(info, r);
    const box = main.querySelector('#checklist');
    box.replaceWith(Object.assign(document.createElement('div'), { id: 'checklist' }));
    if (groups.length) checklist(main.querySelector('#checklist'), r, groups, api, signedIn);
    else main.querySelector('#checklist').innerHTML = '<p class="card">O conteúdo programático deste cargo ainda não foi publicado.</p>';
    const free = r.disciplines.flatMap((d) => d.topics).filter((t) => t.is_free_sample).length;
    const total = r.disciplines.reduce((n, d) => n + d.topics.length, 0);
    const mine = await fetch('/api/my/courses').then((x) => (x.ok ? x.json() : { data: [] })).catch(() => ({ data: [] }));
    if (main.querySelector('.xroles [aria-selected=true]')?.dataset.role !== String(r.id)) return; // o cargo mudou enquanto carregava
    const owned = mine.data.some((c) => c.role_id == r.id);
    main.querySelector('#course').innerHTML = owned ? `<p class="card"><b>Você já tem este curso.</b> <a href="#/curso/${r.id}">Acessar</a></p>` : total ? `<div class="buy"><div><b>Curso para ${h(r.title)}</b><span>${money(r.price_cents)}</span><small>${total} aula${total > 1 ? 's' : ''} em ${r.disciplines.length} disciplina${r.disciplines.length > 1 ? 's' : ''}${free ? ` · ${free} grátis` : ''}</small></div><a class="btn" href="#/comprar/${r.id}">Comprar este curso</a></div>
      ${r.disciplines.map((d) => `<div class="card"><h3>${h(d.discipline)}</h3><ol class="lessons">${d.topics.map((t) => `<li><a href="#/topico/${t.id}/${r.id}"><span class="num">${t.num}</span><span class="grow"><b>Aula ${t.num}: ${h(t.title)}</b>${t.published_at ? `<small class="muted">Postada em ${date(t.published_at)}</small>` : ''}</span>${t.is_free_sample ? '<span class="tag done">Grátis</span>' : '<span class="tag">🔒 No curso completo</span>'}</a></li>`).join('')}</ol></div>`).join('')}`
      : '<p class="card">O curso deste cargo será publicado em breve.</p>';
  };
  main.querySelector('.xpage').addEventListener('click', (e) => {
    const to = e.target.closest('[data-to]')?.dataset.to;
    if (to) main.querySelector(`#${to}`).scrollIntoView({ behavior: 'smooth' });
    const role = e.target.closest('[data-role]')?.dataset.role;
    if (role) { show(role); if (!e.target.closest('.xroles')) main.querySelector('.xroles').scrollIntoView({ behavior: 'smooth' }); }
  });
  main.querySelector('#print').onclick = () => {
    main.querySelectorAll('details').forEach((d) => { d.open = true; });
    print();
  };
  if (shown.length) show((shown.find((r) => r.disciplines.length) ?? shown[0]).id);
}
