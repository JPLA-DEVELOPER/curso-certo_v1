// Conforto de leitura: tamanho da letra e fundo sépia, lembrados no aparelho
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
let size = Number(get('cc-size')) || 1.125;
let sepia = get('cc-sepia') === '1';
const main = document.querySelector('main');

function apply() {
  document.documentElement.style.setProperty('--read-size', `${size}rem`);
  document.body.classList.toggle('sepia', sepia && !!main.querySelector('#lessonView'));
}
function button(text, label, action) {
  const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, title: label });
  b.setAttribute('aria-label', label);
  b.onclick = () => { action(); set('cc-size', size); set('cc-sepia', sepia ? '1' : '0'); apply(); };
  return b;
}
new MutationObserver(() => {
  const view = main.querySelector('#lessonView');
  if (view && !view.querySelector('.reading')) {
    const bar = Object.assign(document.createElement('div'), { className: 'reading' });
    bar.append(
      button('A−', 'Diminuir a letra', () => { size = Math.max(1, size - 0.0625); }),
      button('A+', 'Aumentar a letra', () => { size = Math.min(1.5, size + 0.0625); }),
      button('Sépia', 'Ligar ou desligar o fundo sépia', () => { sepia = !sepia; }),
    );
    const tabs = view.querySelector('.study-tabs');
    if (tabs) {
      const row = Object.assign(document.createElement('div'), { className: 'study-row' });
      tabs.before(row);
      row.append(tabs, bar);
    } else view.querySelector('h1')?.after(bar);
  }
  const at = location.hash.match(/^#\/topico\/(\d+)\/(\d+)/);
  if (view && at) set(`cc-last-${at[2]}`, at[1]);
  apply();
}).observe(main, { childList: true, subtree: true });
apply();
