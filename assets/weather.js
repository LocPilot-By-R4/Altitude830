// LocPilot weather widget, adapted from the Au Val Kadore and Arc Immo sites.
// Forecast data from Open-Meteo (CC BY 4.0). No geolocation or access key.
(() => {
  'use strict';
  const root = document.getElementById('weather');
  if (!root) return;
  const lang = document.documentElement.lang;
  const t = {
    fr: {
      clear: 'Ensoleillé', night: 'Ciel dégagé', partly: 'Peu nuageux', cloudy: 'Couvert', fog: 'Brouillard',
      rain: 'Pluie', freezing: 'Pluie verglaçante', showers: 'Averses', snow: 'Neige', storm: 'Orages',
      variable: 'Variable', wind: 'Vent', tomorrow: 'Demain', high: 'Max.', low: 'Min.',
    },
    en: {
      clear: 'Sunny', night: 'Clear sky', partly: 'Partly cloudy', cloudy: 'Overcast', fog: 'Fog',
      rain: 'Rain', freezing: 'Freezing rain', showers: 'Showers', snow: 'Snow', storm: 'Thunderstorms',
      variable: 'Variable', wind: 'Wind', tomorrow: 'Tomorrow', high: 'High', low: 'Low',
    },
    es: {
      clear: 'Soleado', night: 'Despejado', partly: 'Parcialmente nublado', cloudy: 'Cubierto', fog: 'Niebla',
      rain: 'Lluvia', freezing: 'Lluvia helada', showers: 'Chubascos', snow: 'Nieve', storm: 'Tormentas',
      variable: 'Variable', wind: 'Viento', tomorrow: 'Mañana', high: 'Máx.', low: 'Mín.',
    },
  }[lang];
  const icons = {
    clear: '☀️', night: '🌙', partly: '🌤️', cloudy: '☁️', fog: '🌫️', rain: '🌧️',
    freezing: '🌨️', showers: '🌦️', snow: '❄️', storm: '⛈️', variable: '⛅',
  };
  function condition(code, day = true) {
    if (code === 0) return day ? 'clear' : 'night';
    if (code === 1 || code === 2) return 'partly';
    if (code === 3) return 'cloudy';
    if ([45, 48].includes(code)) return 'fog';
    if ([56, 57, 66, 67].includes(code)) return 'freezing';
    if ([51, 53, 55, 61, 63, 65].includes(code)) return 'rain';
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
    if ([80, 81, 82].includes(code)) return 'showers';
    if ([95, 96, 99].includes(code)) return 'storm';
    return 'variable';
  }

  const timeZone = 'Europe/Paris';
  const village = { latitude: Number(root.dataset.lat), longitude: Number(root.dataset.lon), elevation: 830 };
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const weekday = new Intl.DateTimeFormat(lang, { timeZone, weekday: 'long' });
  const fallback = root.querySelector('.weather-fallback');
  const message = fallback.querySelector('p');
  const unavailable = message.textContent;
  const content = root.querySelector('.weather-content');
  const days = root.querySelectorAll('.weather-day');

  function render({ current, daily, latitude, longitude, utc_offset_seconds }) {
    // The API returns Paris wall time. Compare it to the visitor's clock in UTC.
    const currentTime = Date.parse(current?.time + 'Z') - utc_offset_seconds * 1000;
    const localDate = today.format(new Date());
    if (![latitude, longitude, currentTime, current?.temperature_2m, current?.weather_code, current?.wind_speed_10m].every(Number.isFinite)
      || Math.abs(latitude - village.latitude) > 0.15 || Math.abs(longitude - village.longitude) > 0.15
      || Math.abs(Date.now() - currentTime) > 90 * 60 * 1000
      || daily?.time?.[0] !== localDate || !current.time.startsWith(localDate + 'T')) {
      throw new Error('Invalid forecast');
    }
    const now = condition(current.weather_code, current.is_day !== 0);
    const clock = root.querySelector('time');
    clock.dateTime = current.time;
    clock.textContent = current.time.slice(11, 16);
    root.querySelector('.weather-temp').textContent = Math.round(current.temperature_2m) + ' °C';
    root.querySelector('.weather-symbol').textContent = !current.is_day && now === 'partly' ? '☁️' : icons[now];
    root.querySelector('.weather-condition').textContent =
      `${t[now]} · ${t.wind} ${Math.round(current.wind_speed_10m)} km/h`;
    days.forEach((card, i) => {
      const index = i + 1;
      const date = new Date(localDate + 'T12:00:00Z');
      date.setUTCDate(date.getUTCDate() + index);
      const code = daily.weather_code[index];
      const high = daily.temperature_2m_max[index], low = daily.temperature_2m_min[index];
      if (daily.time[index] !== today.format(date) || ![high, low, code].every(Number.isFinite) || high < low) throw new Error('Invalid day');
      const key = condition(code);
      card.querySelector('strong').textContent = i === 0 ? t.tomorrow : weekday.format(date);
      const symbol = card.querySelector('.day-symbol');
      symbol.textContent = icons[key];
      symbol.setAttribute('aria-label', t[key]);
      symbol.title = t[key];
      const range = card.querySelector('.day-temp');
      range.textContent = `${Math.round(high)}° / ${Math.round(low)}°`;
      range.title = `${t.high} ${Math.round(high)} °C · ${t.low} ${Math.round(low)} °C`;
    });
    fallback.hidden = true;
    content.hidden = false;
  }

  let inView = false, loading = false, loadedAt = 0;
  async function loadWeather() {
    if (loading || !inView || document.hidden) return;
    if (Date.now() - loadedAt < 30 * 60 * 1000 && today.format(loadedAt) === today.format(Date.now())) return;
    loading = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    message.textContent = message.dataset.loading;
    try {
      const url = new URL(window.ALTITUDE_WEATHER_URL, document.baseURI);
      if (url.protocol !== 'https:') throw new Error('HTTPS required');
      const params = {
        ...village,
        current: 'temperature_2m,weather_code,wind_speed_10m,is_day',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min',
        timezone: timeZone, forecast_days: '4', temperature_unit: 'celsius', wind_speed_unit: 'kmh',
      };
      for (const [k, value] of Object.entries(params)) url.searchParams.set(k, value);
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('Weather unavailable');
      render(await response.json());
      loadedAt = Date.now();
    } catch {
      content.hidden = true;
      message.textContent = unavailable;
      fallback.hidden = false;
    } finally {
      clearTimeout(timeout);
      loading = false;
    }
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) loadWeather();
    }, { rootMargin: '280px 0px' }).observe(root);
  } else {
    inView = true;
    loadWeather();
  }
  window.addEventListener('online', loadWeather);
  document.addEventListener('visibilitychange', loadWeather);
  setInterval(loadWeather, 5 * 60 * 1000);
})();
