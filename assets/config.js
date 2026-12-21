// Set either Viviane's official booking URL or her Elloha project ID.
// Add query-parameter names only when the booking provider supports them.
window.VIVIANE_BOOKING = {
  url: '',
  widgetId: '',
  parameters: null,
};

// For commercial deployment use a self-hosted Open-Meteo endpoint or a
// licensed server-side relay. Never include a private API key in public files.
window.ALTITUDE_WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';

// Optional public GA4 measurement ID belonging to Altitude 830.
// Leave empty to record the consent choice without loading Analytics.
window.ALTITUDE_GA4_ID = '';
