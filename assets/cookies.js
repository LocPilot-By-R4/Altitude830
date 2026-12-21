(() => {
  'use strict';
  const notice = document.getElementById('cookie-banner');
  const panel = document.getElementById('site-preferences');
  if (!notice || !panel) return;
  const triggers = document.querySelectorAll('[data-cookies]');
  const key = 'altitude-830-cookie-choice';
  const id = String(window.ALTITUDE_GA4_ID || '').trim();
  const configured = /^G-[A-Z0-9]{6,16}$/.test(id);
  const detail = panel.querySelector('[data-audience-detail]');
  const nativeDialog = typeof panel.showModal === 'function' && typeof panel.close === 'function';
  const isOpen = () => panel.hasAttribute('open');
  let opener = null;
  let memory;
  let allowed = false;
  let initialized = false;

  // A decision for an earlier feature is never consent to analytics.
  try {
    localStorage.removeItem('altitude830-guide-v1');
    localStorage.removeItem('altitude830-maps-v1');
  } catch { /* Storage is optional. */ }

  function read() {
    if (memory !== undefined) return memory;
    try {
      const value = localStorage.getItem(key);
      if (value === 'accepted' || value === 'rejected') return value;
    } catch { /* Use the current page only. */ }
    return null;
  }

  function store(value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      memory = undefined;
    } catch { memory = value; }
  }

  function gtag() { window.dataLayer.push(arguments); }
  const consent = enable => ({
    analytics_storage: enable ? 'granted' : 'denied',
    ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
  });
  const prefix = 'altitude830';
  for (const text of document.querySelectorAll('[data-analytics-text]')) text.hidden = !configured;
  for (const text of document.querySelectorAll('[data-no-analytics]')) text.hidden = configured;
  if (configured) {
    detail.textContent = detail.dataset.active;
    detail.hidden = false;
    window.dataLayer = window.dataLayer || [];
    window['ga-disable-' + id] = true;
    gtag('consent', 'default', consent(false));
  }

  function applyAnalytics(enable) {
    if (!configured || enable === allowed) return;
    allowed = enable;
    window['ga-disable-' + id] = !enable;
    gtag('consent', 'update', consent(enable));
    if (!enable) {
      // Only clear this property's host-only cookies, including on shared hosts.
      try {
        for (const pair of document.cookie.split(';')) {
          const name = pair.split('=')[0].trim();
          if (name.startsWith(prefix + '_ga')) document.cookie = name + '=; Path=/; Max-Age=0; SameSite=Lax';
        }
      } catch { /* The browser may already block cookies. */ }
      return;
    }
    if (initialized) return;
    initialized = true;
    gtag('js', new Date());
    gtag('config', id, {
      cookie_prefix: prefix, cookie_domain: 'none', cookie_path: '/',
      allow_google_signals: false, allow_ad_personalization_signals: false,
    });
    const loader = document.createElement('script');
    loader.async = true;
    loader.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.append(loader);
  }

  function sync() {
    const choice = read();
    notice.hidden = Boolean(choice) || isOpen();
    for (const button of triggers) button.setAttribute('aria-expanded', String(isOpen()));
    applyAnalytics(choice === 'accepted');
  }

  function openSettings(button) {
    opener = button;
    // Reopen the choice with analytics off, as on the other LocPilot sites.
    store(null);
    if (!isOpen()) {
      if (nativeDialog) panel.showModal();
      else panel.setAttribute('open', '');
    }
    sync();
    panel.scrollTop = 0;
    panel.querySelector('.dismiss').focus({ preventScroll: true });
  }
  function restore() {
    sync();
    opener?.focus({ preventScroll: true });
    opener = null;
  }
  function closeSettings() {
    if (nativeDialog) panel.close();
    else {
      panel.removeAttribute('open');
      restore();
    }
  }

  for (const button of triggers) {
    button.addEventListener('click', () => openSettings(button));
    button.hidden = false;
  }
  panel.addEventListener('close', restore);
  panel.querySelector('.dismiss').addEventListener('click', closeSettings);
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !nativeDialog) closeSettings();
  });
  for (const button of document.querySelectorAll('[data-decision]')) {
    button.addEventListener('click', () => {
      store(button.dataset.decision === 'yes' ? 'accepted' : 'rejected');
      if (isOpen()) closeSettings();
      sync();
    });
  }
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) { memory = undefined; sync(); }
  });
  window.addEventListener('pageshow', event => { if (event.persisted) sync(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  sync();
})();
