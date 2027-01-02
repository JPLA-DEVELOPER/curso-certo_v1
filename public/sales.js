// animações da página de vendas; sem este arquivo, todo o conteúdo continua visível
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  const count = (el) => {
    const end = Number(el.textContent);
    if (!Number.isInteger(end) || end < 2) return;
    const start = performance.now();
    const step = (now) => {
      const part = Math.min(1, Math.max(0, (now - start) / 1000));
      el.textContent = Math.round(end * (1 - (1 - part) ** 3));
      if (part < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.classList.add('in');
      target.querySelectorAll('.numbers b, [data-count]').forEach(count);
      seen.unobserve(target);
    }
  }, { threshold: 0.12 });
  document.querySelectorAll('main > h2, .content details, .numbers, .countdown, .compare > div, .features > article, .path > li, .subjects, .offer, .guarantee, .final').forEach((el, i) => {
    el.classList.add('rv');
    el.style.transitionDelay = `${(i % 3) * 90}ms`;
    seen.observe(el);
  });
}
