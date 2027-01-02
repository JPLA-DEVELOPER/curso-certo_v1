// Botão flutuante de contato; o número vem da variável CONTACT_WHATSAPP
fetch('/api/site').then((r) => r.json()).then(({ whatsapp }) => {
  if (!whatsapp) return;
  const a = Object.assign(document.createElement('a'), {
    className: 'wa', target: '_blank', rel: 'noopener',
    href: `https://wa.me/${whatsapp}?text=${encodeURIComponent('Olá! Preciso de ajuda com o Curso Certo.')}`,
    innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z"/></svg>',
  });
  a.setAttribute('aria-label', 'Falar com a gente pelo WhatsApp');
  // usa o ícone oficial se existir public/whatsapp.svg; senão, mantém o balão
  fetch('/whatsapp.svg').then((r) => (r.ok ? r.text() : '')).then((text) => {
    if (!/<(path|circle|polygon)/.test(text)) return; // arquivo sem desenho: fica o balão
    a.replaceChildren(Object.assign(new Image(), { src: '/whatsapp.svg', alt: '' }));
  }).catch(() => {});
  document.body.append(a);
}).catch(() => {});
