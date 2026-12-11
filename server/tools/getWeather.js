module.exports = {
    // 1. Provider function-calling schema (Groq/Gemini compatible)
    schema: {
        type: "function",
        function: {
            name: "getWeather",
            description: "Get the current real-time weather for a location. If the user asks for the weather but does NOT specify a city (e.g., 'What is the weather today?'), you MUST pass 'auto' as the location to automatically detect their current city.",
            parameters: {
                type: "object",
                properties: {
                    location: {
                        type: "string",
                        description: "The city name (e.g., 'London', 'Tokyo'). Pass 'auto' if the user didn't specify a city."
                    }
                },
                required: ["location"]
            }
        }
    },
    
    // 2. Execution Logic
    execute: async (args) => {
        console.log('[Tool: getWeather] lookup requested');
        
        try {
            let lat, lon, city;
            const getJson = async (url) => {
                const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
                if (res.status === 429) {
                    const limited = new Error('Weather provider rate limited this lookup. Please wait before trying again.');
                    limited.retryable = false; limited.code = 'WEATHER_RATE_LIMITED'; throw limited;
                }
                if (!res.ok) throw new Error(`weather provider returned HTTP ${res.status}`);
                return res.json();
            };

            // Step 1: Detect Location if the user said "auto" (Zero-Click Context)
            if (!args.location || args.location.toLowerCase() === 'auto') {
                const ipData = await getJson('http://ip-api.com/json/');
                
                if (ipData.status !== 'success') throw new Error("Could not detect IP location.");
                
                lat = ipData.lat;
                lon = ipData.lon;
                city = ipData.city;
                console.log('[Tool: getWeather] automatic location resolved');
            } 
            // Step 2: Otherwise, find the coordinates for the specific city they asked for
            else {
                const geoData = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(args.location)}&count=1&language=en&format=json`);
                
                if (!geoData.results || geoData.results.length === 0) {
                     return { success: false, status: 'no_results', message: `No matching location was found for: ${args.location}.` };
                }
                
                lat = geoData.results[0].latitude;
                lon = geoData.results[0].longitude;
                city = geoData.results[0].name;
            }

            // Step 3: Fetch the highly accurate weather data using the coordinates
            const weatherData = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&temperature_unit=celsius`);
            if (!weatherData || !weatherData.current) {
                return { success: false, status: 'no_results', message: 'No current weather data was returned for this location.' };
            }

            // Helper to translate weather codes into readable text
            const wmoCodes = {
                0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
                45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Moderate drizzle',
                61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain', 71: 'Slight snow',
                73: 'Moderate snow', 75: 'Heavy snow', 95: 'Thunderstorm'
            };
            const condition = wmoCodes[weatherData.current.weather_code] || 'Unknown conditions';

            // Step 4: Return the structured data to the provider so it can speak it!
            return {
                success: true,
                location: city,
                temperature: `${weatherData.current.temperature_2m}°C`,
                feels_like: `${weatherData.current.apparent_temperature}°C`,
                condition: condition,
                wind_speed: `${weatherData.current.wind_speed_10m} km/h`,
                humidity: `${weatherData.current.relative_humidity_2m}%`
            };

        } catch (error) {
            const limited = error?.code === 'WEATHER_RATE_LIMITED' || error?.status === 429;
            console.warn('[Tool: getWeather] lookup failed', { status: limited ? 'rate_limited' : error?.name === 'TimeoutError' ? 'timeout' : 'provider_error' });
            return { success: false, status: limited ? 'rate_limited' : error?.name === 'TimeoutError' ? 'timeout' : 'provider_error', retryable: false,
                error: limited ? 'The weather provider is rate limited. Please wait a few minutes before asking again.' : error?.name === 'TimeoutError' ? 'The weather lookup timed out. Please try again later.' : 'The weather provider could not complete this lookup.' };
        }
    }
};