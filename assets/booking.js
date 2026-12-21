(() => {
  'use strict';

  const form = document.getElementById('booking-form');
  const status = document.getElementById('booking-status');
  if (!form || !status) return;

  const request = document.getElementById('stay-request');
  const message = document.getElementById('stay-message');
  const mail = document.getElementById('booking-email');
  const recipient = document.getElementById('booking-recipient');
  const mailto = mail.getAttribute('href');
  const copyButton = document.getElementById('copy-message');
  const initialCopy = copyButton.textContent;
  const { arrival, departure, guests } = form.elements;
  const config = window.ALTITUDE_BOOKING || {};
  const language = document.documentElement.lang.split('-')[0];
  const translations = {
    fr: {
      arrival: 'Choisissez une date d’arrivée à partir d’aujourd’hui.',
      departure: 'Choisissez une date de départ après votre arrivée.',
      guests: 'Choisissez entre 1 et 4 voyageurs.',
      subject: 'Altitude 830 – Demande de séjour',
      body: (start, end, party) => `Bonjour Jonathan,\n\nLe studio Altitude 830 à Saint-Lary-Soulan est-il disponible du ${start} au ${end} pour ${party} ? Pourriez-vous me préciser le tarif total et les conditions de réservation ?\n\nMerci !`,
      manual: 'Message sélectionné, copiez-le.',
      loading: 'Ouverture du calendrier de réservation…',
      offline: 'Le calendrier de réservation ne répond pas pour le moment.'
    },
    en: {
      arrival: 'Choose an arrival date of today or later.',
      departure: 'Choose a departure date after your arrival.',
      guests: 'Choose between 1 and 4 guests.',
      subject: 'Altitude 830 – Booking enquiry',
      body: (start, end, party) => `Hello Jonathan,\n\nIs Altitude 830 in Saint-Lary-Soulan available from ${start} to ${end} for ${party}? Could you confirm the total price and booking conditions?\n\nThank you!`,
      manual: 'Message selected. Please copy it.',
      loading: 'Opening the booking calendar…',
      offline: 'The booking calendar is currently unavailable.'
    },
    es: {
      arrival: 'Elige una fecha de llegada a partir de hoy.',
      departure: 'Elige una fecha de salida posterior a la llegada.',
      guests: 'Elige entre 1 y 4 huéspedes.',
      subject: 'Altitude 830 – Consulta de reserva',
      body: (start, end, party) => `Hola, Jonathan:\n\n¿Está disponible el estudio Altitude 830 en Saint-Lary-Soulan del ${start} al ${end} para ${party}? ¿Podrías indicarme el precio total y las condiciones de reserva?\n\n¡Gracias!`,
      manual: 'Mensaje seleccionado. Cópialo.',
      loading: 'Abriendo el calendario de reservas…',
      offline: 'El calendario de reservas no responde en este momento.'
    }
  };
  const copy = translations[language] || translations.fr;

  // The first possible arrival is today in Saint-Lary, wherever the guest is.
  const calendar = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
  }

  function validate() {
    const parts = Object.fromEntries(calendar.formatToParts(new Date()).map(({ type, value }) => [type, value]));
    const today = [parts.year, parts.month, parts.day].join('-');
    const canArrive = validDate(arrival.value) && arrival.value >= today && arrival.value < '9999-12-31';
    const next = new Date((canArrive ? arrival.value : today) + 'T00:00:00Z');
    next.setUTCDate(next.getUTCDate() + 1);
    arrival.min = today;
    departure.min = next.toISOString().slice(0, 10);
    arrival.setCustomValidity(canArrive ? '' : copy.arrival);
    departure.setCustomValidity(validDate(departure.value) && departure.value >= departure.min ? '' : copy.departure);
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

  const dayFormat = new Intl.DateTimeFormat(
    {fr: 'fr-FR', en: 'en-GB', es: 'es-ES'}[language] || 'fr-FR',
    {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}
  );
  const formatDay = value => dayFormat.format(new Date(value + 'T00:00:00Z'));

  function showRequest() {
    const body = copy.body(formatDay(arrival.value), formatDay(departure.value), guests.selectedOptions[0].textContent);
    message.textContent = body;
    copyButton.textContent = initialCopy;
    const url = mailto + '?subject=' + encodeURIComponent(copy.subject) +
      '&body=' + encodeURIComponent(body.replaceAll('\n', '\r\n'));
    mail.href = recipient.href = url;
    if (typeof request.showModal === 'function') request.showModal();
    else request.setAttribute('open', '');
    request.scrollTop = 0;
  }
  request.querySelector('.dismiss').addEventListener('click', () => {
    if (typeof request.close === 'function') request.close();
    else request.removeAttribute('open');
  });
  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(message.textContent);
      copyButton.textContent = copyButton.dataset.copied;
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(message);
      selection.removeAllRanges();
      selection.addRange(range);
      copyButton.textContent = copy.manual;
    }
  });

  for (const name of ['input', 'change']) {
    form.addEventListener(name, () => {
      status.textContent = '';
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
      showRequest();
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
    status.textContent = copy.offline;
  }
  observer.observe(widget, { childList: true, subtree: true });
  timeout = setTimeout(restoreForm, 15000);
  script.addEventListener('error', restoreForm, { once: true });
  widget.after(script);
})();
