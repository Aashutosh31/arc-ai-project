const { readJson } = require('../lib/boundedProviderResponse');

const conditions = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Moderate drizzle',
    55: 'Heavy drizzle', 61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
    71: 'Slight snow', 73: 'Moderate snow', 75: 'Heavy snow', 95: 'Thunderstorm'
};
const failure = (status, error) => ({ success: false, status, retryable: false, error });

module.exports = {
    schema: {
        type: 'function',
        function: {
            name: 'getWeather',
            description: 'Get current weather for a city explicitly named by the user. If no city is named, ask which city to check. Never guess or auto-detect a location.',
            parameters: {
                type: 'object',
                properties: { location: { type: 'string', description: 'Explicit city name, e.g. London.' } },
                required: ['location']
            }
        }
    },
    execute: async (args, { signal, fetcher = fetch } = {}) => {
        const location = typeof args?.location === 'string' ? args.location.trim().slice(0, 100) : '';
        if (!location || /^(?:auto|here|near me|current location|my (?:current )?(?:city|location))$/i.test(location)) {
            return failure('location_required', 'Which city should I check the weather for?');
        }
        const deadline = AbortSignal.timeout(8000);
        const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
        const getJson = async (host, path, params) => {
            const url = new URL(path, `https://${host}`);
            url.search = new URLSearchParams(params).toString();
            const response = await fetcher(url.toString(), { signal: requestSignal, redirect: 'error' });
            if (!response.ok) throw Object.assign(new Error('Weather provider unavailable'), { status: response.status });
            return readJson(response);
        };
        try {
            const geo = await getJson('geocoding-api.open-meteo.com', '/v1/search', { name: location, count: 1, language: 'en', format: 'json' });
            const city = geo?.results?.[0];
            if (!city || !Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)) {
                return failure('no_results', 'Open-Meteo found no matching city.');
            }
            const data = await getJson('api.open-meteo.com', '/v1/forecast', {
                latitude: city.latitude, longitude: city.longitude,
                current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m',
                temperature_unit: 'celsius'
            });
            const current = data?.current;
            if (!Number.isFinite(current?.temperature_2m)) return failure('no_results', 'Open-Meteo returned no current weather data for this city.');
            return {
                success: true,
                location: String(city.name || location).slice(0, 100),
                temperature: `${current.temperature_2m}°C`,
                ...(Number.isFinite(current.apparent_temperature) && { feels_like: `${current.apparent_temperature}°C` }),
                condition: conditions[current.weather_code] || 'Unknown conditions',
                ...(Number.isFinite(current.wind_speed_10m) && { wind_speed: `${current.wind_speed_10m} km/h` }),
                ...(Number.isFinite(current.relative_humidity_2m) && { humidity: `${current.relative_humidity_2m}%` })
            };
        } catch (error) {
            if (signal?.aborted) return failure('cancelled', 'Weather lookup was cancelled.');
            if (deadline.aborted || error?.name === 'TimeoutError') return failure('timeout', 'Open-Meteo timed out. Please try again later.');
            if (error?.status === 429) return failure('rate_limited', 'Open-Meteo is rate limited. Please wait a few minutes before trying again.');
            return failure('provider_error', 'Open-Meteo could not complete the lookup.');
        }
    }
};
