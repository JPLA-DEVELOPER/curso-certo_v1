// Baralho de flashcards: um cartão por vez, com avaliação e repetição dos que faltaram.
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };

export function deck(box, cards, grade = () => {}) {
  let queue = [...cards];
  let known = 0;
  let missed = [];
  const restart = (list) => { queue = [...list]; known = 0; missed = []; draw(list.length); };
  function draw(total) {
    const card = queue[0];
    if (!card) {
      box.replaceChildren(make('div', { className: 'card deck-end' }, make('h3', { textContent: 'Rodada concluída 🎉' }),
        make('p', { textContent: `Você já sabia ${known} de ${total}. ${missed.length ? `Vale repetir ${missed.length}.` : 'Excelente!'}` }),
        missed.length && make('button', { type: 'button', textContent: 'Repetir os que errei', onclick: () => restart(missed) }),
        make('button', { type: 'button', className: 'ghost', textContent: 'Recomeçar', onclick: () => restart(cards) })));
      return;
    }
    let back = false;
    const label = make('small');
    const text = make('p');
    const tip = make('small', { className: 'deck-tip' });
    const face = make('button', { type: 'button', className: 'deck-card' }, label, text, tip);
    const answer = (knew) => () => {
      grade(card, knew);
      queue.shift();
      if (knew) known += 1; else missed.push(card);
      draw(total);
      box.querySelector('.deck-card, button')?.focus({ preventScroll: true });
    };
    const rate = make('div', { className: 'deck-rate', hidden: true },
      make('button', { type: 'button', className: 'deck-no', textContent: '✗ Ainda não sei', onclick: answer(false) }),
      make('button', { type: 'button', textContent: '✓ Já sei', onclick: answer(true) }));
    const paint = () => {
      face.classList.toggle('is-back', back);
      label.textContent = back ? 'Resposta' : card.discipline ? `${card.discipline} · Pergunta` : 'Pergunta';
      text.textContent = back ? card.back : card.front;
      tip.textContent = back ? 'Toque para rever a pergunta' : card.hint ? `Dica: ${card.hint}` : 'Toque para ver a resposta';
    };
    face.onclick = () => {
      back = !back;
      paint();
      if (back) rate.hidden = false;
      face.classList.remove('turn');
      void face.offsetWidth; // reinicia a animação
      face.classList.add('turn');
    };
    paint();
    const done = total - queue.length;
    box.replaceChildren(make('div', { className: 'deck' },
      make('div', { className: 'deck-head' }, make('span', { textContent: `Cartão ${done + 1} de ${total}` }), make('span', { textContent: `✓ ${known}   ✗ ${missed.length}` })),
      make('progress', { max: total, value: done }), face, rate));
  }
  restart(cards);
}
