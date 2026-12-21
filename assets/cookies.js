(() => {
  'use strict';
  const banner = document.getElementById('cookie-banner');
  if (!banner) return;
  const key = 'altitude830-maps-v1';
  const lifetime = 180 * 24 * 60 * 60 * 1000;
  const status = banner.querySelector('.cookie-status');
  const triggers = document.querySelectorAll('[data-cookies]');
  const frame = document.querySelector('iframe[data-map-src]');
  const plan = document.querySelector('.local-map a');
  const hint = document.querySelector('.map-status');
  const credit = document.querySelector('[data-local-credit]');
  const reject = document.getElementById('cookie-reject');
  const accept = document.getElementById('cookie-accept');
  let choice, opener, memory;

  function read() {
    let value;
    try {
      value = memory || JSON.parse(localStorage.getItem(key));
      if (typeof value?.maps === 'boolean' && Number.isFinite(value.expires)
          && value.expires > Date.now() && value.expires <= Date.now() + lifetime) return value;
      if (value) localStorage.removeItem(key);
    } catch { /* Storage is optional. Only keep the choice on this page. */ }
    memory = undefined;
    return null;
  }

  function showBanner(open) {
    banner.hidden = !open;
    status.hidden = !choice;
    if (choice) status.textContent = choice.maps ? status.dataset.on : status.dataset.off;
    for (const trigger of triggers) trigger.setAttribute('aria-expanded', String(open));
  }

  function update() {
    choice = read();
    showBanner(!choice);
    if (!frame) return;
    const enabled = choice?.maps === true;
    if (enabled && !frame.hasAttribute('src')) frame.src = frame.dataset.mapSrc;
    if (!enabled) frame.removeAttribute('src');
    frame.hidden = !enabled;
    plan.hidden = enabled;
    credit.hidden = enabled;
    hint.hidden = enabled;
  }

  function decide(maps) {
    const next = { maps, expires: Date.now() + lifetime };
    try {
      localStorage.setItem(key, JSON.stringify(next));
      memory = undefined;
    } catch { memory = next; }
    update();
    if (opener) {
      const focus = opener.closest('[hidden]') ? document.querySelector('.directions') : opener;
      focus?.focus({ preventScroll: true });
      opener = undefined;
    }
  }

  for (const trigger of triggers) {
    trigger.hidden = false;
    trigger.addEventListener('click', () => {
      opener = trigger;
      showBanner(true);
      reject.focus({ preventScroll: true });
    });
  }
  accept.addEventListener('click', () => decide(true));
  reject.addEventListener('click', () => decide(false));
  banner.addEventListener('keydown', event => {
    if (event.key === 'Escape' && choice) {
      showBanner(false);
      opener?.focus({ preventScroll: true });
      opener = undefined;
    }
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) { memory = undefined; update(); }
  });
  window.addEventListener('pageshow', event => { if (event.persisted) update(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && choice?.expires <= Date.now()) update();
  });
  update();
})();
