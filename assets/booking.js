(() => {
  'use strict';

  const form = document.getElementById('booking-form');
  const status = document.getElementById('booking-status');
  if (!form || !status) return;

  const alternative = document.getElementById('booking-alternative');
  const alternativeHref = alternative?.getAttribute('href');
  const { arrival, departure, guests } = form.elements;
  const config = window.VIVIANE_BOOKING || {};
  const language = document.documentElement.lang.split('-')[0];
  const translations = {
    fr: {
      arrival: 'Choisissez une date d’arrivée à partir d’aujourd’hui.',
      departure: 'Choisissez une date de départ après votre arrivée.',
      guests: 'Choisissez entre 1 et 4 voyageurs.',
      unavailable: 'Le calendrier de réservation directe ouvrira prochainement.',
      alternative: 'Consultez les disponibilités sur Airbnb et précisez la composition de votre groupe.',
      loading: 'Ouverture du calendrier de réservation…',
      offline: 'Le calendrier de réservation ne répond pas pour le moment.'
    },
    en: {
      arrival: 'Choose an arrival date of today or later.',
      departure: 'Choose a departure date after your arrival.',
      guests: 'Choose between 1 and 4 guests.',
      unavailable: 'The direct booking calendar will open soon.',
      alternative: 'Check availability on Airbnb and specify who will be travelling.',
      loading: 'Opening the booking calendar…',
      offline: 'The booking calendar is currently unavailable.'
    },
    es: {
      arrival: 'Elige una fecha de llegada a partir de hoy.',
      departure: 'Elige una fecha de salida posterior a la llegada.',
      guests: 'Elige entre 1 y 4 huéspedes.',
      unavailable: 'Próximamente podrás consultar la disponibilidad en este sitio.',
      alternative: 'Consulta la disponibilidad en Airbnb e indica quiénes viajan.',
      loading: 'Abriendo el calendario de reservas…',
      offline: 'El calendario de reservas no responde en este momento.'
    }
  };
  const copy = translations[language] || translations.fr;

  // Use local calendar days so a change of time zone or a DST transition
  // cannot move the minimum stay date forward or back a day.
  function localDateString(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return [date.getFullYear(), month, day].join('-');
  }

  function followingDay(value) {
    const [year, month, day] = value.split('-').map(Number);
    return localDateString(new Date(year, month - 1, day + 1, 12));
  }

  function validate() {
    const today = localDateString(new Date());
    arrival.min = today;
    departure.min = followingDay(arrival.value >= today ? arrival.value : today);
    arrival.setCustomValidity(!arrival.value || arrival.value < today ? copy.arrival : '');
    departure.setCustomValidity(!departure.value || departure.value < departure.min ? copy.departure : '');
    guests.setCustomValidity(/^[1-4]$/.test(guests.value) ? '' : copy.guests);
  }

  function bookingUrl() {
    if (!config.url) return null;
    try {
      const target = new URL(config.url);
      if (target.protocol !== 'https:' || target.username || target.password) return null;
      const values = { arrival: arrival.value, departure: departure.value, guests: guests.value };
      for (const [field, parameter] of Object.entries(config.parameters || {})) {
        if (Object.hasOwn(values, field) && typeof parameter === 'string' && parameter.trim()) {
          target.searchParams.set(parameter, values[field]);
        }
      }
      return target;
    } catch {
      return null;
    }
  }

  function showAlternative() {
    if (!alternativeHref) return false;
    const url = new URL(alternativeHref, document.baseURI);
    if (url.protocol !== 'https:' || !['www.airbnb.fr', 'www.airbnb.com', 'www.airbnb.es'].includes(url.hostname)) return false;
    if (arrival.value && departure.value && form.checkValidity()) {
      url.searchParams.set('check_in', arrival.value);
      url.searchParams.set('check_out', departure.value);
    }
    alternative.href = url.href;
    alternative.hidden = false;
    return true;
  }

  for (const name of ['input', 'change']) {
    form.addEventListener(name, () => {
      status.textContent = '';
      if (alternativeHref) {
        alternative.hidden = true;
        alternative.setAttribute('href', alternativeHref);
      }
      validate();
    });
  }
  // Recompute dates when a page is restored from the browser's back/forward
  // cache and on submit, including for a tab that stayed open past midnight.
  window.addEventListener('pageshow', validate);
  form.noValidate = true;
  validate();

  form.addEventListener('submit', event => {
    event.preventDefault();
    validate();
    if (!form.reportValidity()) return;
    const target = bookingUrl();
    if (target) {
      window.location.assign(target.href);
    } else {
      status.textContent = showAlternative() ? copy.alternative : copy.unavailable;
    }
  });

  // The provider generates a div named elloha_<UUID> with data-id-projet.
  // Leave the local form available if the provider cannot render its widget.
  const widgetId = typeof config.widgetId === 'string' ? config.widgetId.trim() : '';
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(widgetId)) return;

  const widget = document.createElement('div');
  widget.id = 'elloha_' + widgetId;
  widget.dataset.idProjet = widgetId;
  widget.className = 'booking-widget';
  widget.title = form.getAttribute('aria-label') || document.title;
  widget.textContent = copy.loading;
  form.before(widget);
  form.hidden = true;

  const script = document.createElement('script');
  script.src = 'https://widgets.elloha.com/js/widget-loader.js';
  let timeout;
  const observer = new MutationObserver(() => {
    if (widget.querySelector('iframe, form, input, select, button, a[href]')) {
      clearTimeout(timeout);
      observer.disconnect();
    }
  });
  function restoreForm() {
    observer.disconnect();
    clearTimeout(timeout);
    widget.remove();
    form.hidden = false;
    const offerAlternative = !bookingUrl() && showAlternative();
    status.textContent = offerAlternative ? copy.offline + ' ' + copy.alternative : copy.offline;
  }
  observer.observe(widget, { childList: true, subtree: true });
  timeout = setTimeout(restoreForm, 15000);
  script.addEventListener('error', restoreForm, { once: true });
  widget.after(script);
})();
