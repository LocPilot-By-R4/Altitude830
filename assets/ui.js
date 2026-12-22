(() => {
  function setupMenu() {
    const toggle = document.getElementById('menu-toggle');
    const nav = document.getElementById('primary-nav');
    if (!toggle || !nav) return;

    function setOpen(open) {
      nav.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    }

    toggle.addEventListener('click', () => setOpen(!nav.classList.contains('is-open')));
    nav.addEventListener('click', (event) => {
      if (event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('click', (event) => {
      if (!nav.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && nav.classList.contains('is-open') && !document.querySelector('dialog[open]')) {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  function setupLanguages() {
    const links = document.querySelectorAll('.languages a[lang], .directory-langs a[lang]');
    function sync() {
      // Only carry real content anchors, never modal or cookie controls.
      const target = document.getElementById(location.hash.slice(1));
      const anchor = target?.closest('main,footer') ? location.hash : '';
      for (const link of links) link.hash = anchor;
    }
    window.addEventListener('hashchange', sync);
    window.addEventListener('pageshow', sync);
    // Filtering may replace the active outing with #filtres via replaceState.
    document.getElementById('filtres')?.addEventListener('click', sync);
    sync();
  }

  function setupDeferredMedia() {
    const slots = document.querySelectorAll('[data-defer-media]');
    if (!slots.length) return;
    let observer;
    function show(slot) {
      if (!slot.isConnected) return;
      observer?.unobserve(slot);
      slot.replaceWith(slot.querySelector('template').content);
    }
    if (!('IntersectionObserver' in window)) {
      slots.forEach(show);
      return;
    }
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) show(entry.target);
    }, {rootMargin: '720px 0px'});
    slots.forEach(slot => observer.observe(slot));
    window.addEventListener('beforeprint', () => slots.forEach(show), {once: true});
  }

  function setupTour() {
    const files = document.getElementById('tour-files')?.content;
    const dialog = document.getElementById('tour360');
    if (!files || !dialog || typeof dialog.showModal !== 'function') return;
    const hash = '#visite-360';
    const dependencies = new Map();
    function load(tag, attribute) {
      if (!dependencies.has(tag)) {
        const element = document.createElement(tag);
        if (tag === 'link') element.rel = 'stylesheet';
        element.setAttribute(attribute, files.querySelector(tag).getAttribute(attribute));
        dependencies.set(tag, new Promise((resolve, reject) => {
          element.onload = resolve;
          element.onerror = () => {
            element.remove();
            dependencies.delete(tag);
            reject();
          };
          document.head.append(element);
        }));
      }
      return dependencies.get(tag);
    }
    let pending = false;
    async function launch(trigger) {
      if (pending || dialog.open) return;
      pending = true;
      const link = trigger || document.getElementById('visite-360');
      link.setAttribute('aria-busy', 'true');
      try {
        await Promise.all([load('link','href'), load('script','src')]);
        if (trigger || location.hash === hash) {
          dialog.dispatchEvent(new CustomEvent('tour-open', {detail: trigger}));
        }
      } catch {
        document.querySelector('.gallery-link')?.click();
      } finally {
        link.removeAttribute('aria-busy');
        pending = false;
      }
    }
    for (const link of document.querySelectorAll('a[href$="#visite-360"]')) {
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
        event.preventDefault();
        launch(link);
      });
    }
    const sync = () => { if (location.hash === hash) launch(); };
    window.addEventListener('hashchange', sync);
    sync();
  }

  function setupGallery() {
    const dialog = document.getElementById('gallery');
    if (!dialog || typeof dialog.showModal !== 'function') return;

    const entries = Array.from(document.querySelectorAll('a[data-photo]'))
      .sort((left, right) => Number(left.dataset.photo) - Number(right.dataset.photo));
    const photo = document.getElementById('gallery-photo');
    const caption = document.getElementById('gallery-caption');
    const count = document.getElementById('gallery-count');
    if (!entries.length || !photo || !caption || !count) return;

    let active = 0;
    let opener;
    function show(index) {
      active = (index + entries.length) % entries.length;
      const link = entries[active];
      photo.alt = link.dataset.alt || '';
      photo.src = link.href;
      caption.textContent = link.dataset.caption || '';
      count.textContent = (active + 1) + ' / ' + entries.length;
    }

    entries.forEach((link, index) => {
      link.addEventListener('click', (event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        opener = link;
        show(index);
        dialog.showModal();
      });
    });
    dialog.querySelector('[data-prev]')?.addEventListener('click', () => show(active - 1));
    dialog.querySelector('[data-next]')?.addEventListener('click', () => show(active + 1));
    dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        show(active + (event.key === 'ArrowLeft' ? -1 : 1));
      }
    });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => opener?.focus({ preventScroll: true }));

    let touchStart;
    photo.addEventListener('touchstart', (event) => {
      touchStart = event.touches.length === 1 ? event.touches[0] : null;
    }, { passive: true });
    photo.addEventListener('touchcancel', () => { touchStart = null; });
    photo.addEventListener('touchend', (event) => {
      if (!touchStart) return;
      const end = event.changedTouches[0];
      const dx = end.clientX - touchStart.clientX;
      const dy = end.clientY - touchStart.clientY;
      touchStart = null;
      if (Math.abs(dx) >= 55 && Math.abs(dx) > 1.5 * Math.abs(dy)) show(active + (dx < 0 ? 1 : -1));
    }, { passive: true });
  }

  function setupDates() {
    const inputs = document.querySelectorAll('.date-field input[type="date"]');
    function sync(input) {
      input.closest('.date-field').classList.toggle('has-value', Boolean(input.value));
    }
    inputs.forEach((input) => {
      sync(input);
      input.addEventListener('input', () => sync(input));
      input.addEventListener('change', () => sync(input));
      input.addEventListener('click', (event) => {
        if (!event.detail || !input.showPicker || input.disabled || input.readOnly) return;
        try {
          input.showPicker();
        } catch {
          // Embedded browsers can restrict showPicker while retaining the native control.
        }
      });
    });
    window.addEventListener('pageshow', () => inputs.forEach(sync));
  }

  function init() {
    // A folder opened directly from the extracted ZIP has no HTTP directory index.
    if (location.protocol === 'file:') {
      for (const link of document.querySelectorAll('a[href]')) {
        if (link.protocol === 'file:' && link.pathname.endsWith('/')) link.pathname += 'index.html';
      }
    }
    setupMenu();
    setupLanguages();
    setupGallery();
    setupDeferredMedia();
    setupTour();
    setupDates();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
