(() => {
  const panel = document.getElementById('filtres');
  const grid = document.getElementById('sorties');
  const choices = [...panel.querySelectorAll('button[data-filter]')];
  const order = panel.querySelector('select');
  const status = panel.querySelector('[role=status]');
  const cards = [...grid.children].map(element => ({
    element, tags: element.dataset.tags.split(' '), keys: JSON.parse(element.dataset.order),
  }));

  function filter(key) {
    let count = 0;
    for (const card of cards) {
      card.element.hidden = key !== 'all' && !card.tags.includes(key);
      if (!card.element.hidden) count++;
    }
    for (const button of choices) button.setAttribute('aria-pressed', String(button.dataset.filter === key));
    status.textContent = count + ' ' + (count === 1 ? status.dataset.singular : status.dataset.plural);
  }

  function sort() {
    const index = Number(order.value) - 1;
    const value = card => card.keys[index] ?? Infinity;
    const sorted = index < 0 ? cards : [...cards].sort((a, b) => value(a) - value(b));
    grid.append(...sorted.map(card => card.element));
  }

  // Keep the selected outing when changing language or following a shared link.
  const languages = [...document.querySelectorAll('.languages a')];
  function followLink() {
    const target = cards.find(card => '#' + card.element.id === location.hash);
    for (const link of languages) link.hash = target ? location.hash : '';
    if (!target) return;
    if (target.element.hidden) filter('all');
    target.element.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  for (const button of choices) {
    button.addEventListener('click', () => {
      filter(button.dataset.filter);
      if (cards.some(card => card.element.hidden && '#' + card.element.id === location.hash)) {
        history.replaceState(null, '', '#filtres');
        followLink();
      }
    });
  }
  order.addEventListener('change', sort);
  panel.hidden = false;
  document.querySelector('.outing-end a').hidden = false;
  window.addEventListener('hashchange', followLink);
  if (order.selectedIndex > 0) sort();
  followLink();
})();
