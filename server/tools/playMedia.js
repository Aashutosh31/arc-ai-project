const ytSearch = require('yt-search');

// YouTube serves a very large (and sometimes broken) response to the
// library's default Googlebot user-agent. A normal browser UA gets the same
// public search page without the header overflow that broke media playback.
const SEARCH_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

module.exports = {
    // 1. Provider function-calling schema (Groq/Gemini compatible)
    schema: {
        type: "function",
        function: {
            name: "playMedia",
            description: "Play music, songs, videos, or podcasts requested by the user. Use this when the user says 'play [song]', 'listen to [music]', or 'show me a video of [topic]'.",
            parameters: {
                type: "object",
                properties: {
                    searchQuery: {
                        type: "string",
                        description: "The name of the song, artist, or video to search for."
                    }
                },
                required: ["searchQuery"]
            }
        }
    },
    
    // 2. Execution Logic
    execute: async (args) => {
        const query = String(args?.searchQuery || args?.query || '').trim();
        if (!query) {
            return { success: false, error: "Tell me what song, artist, or video to play." };
        }

        console.log(`[Tool: playMedia] Searching YouTube for: ${query}`);
        
        try {
            // Search YouTube without an API key! The explicit browser UA is
            // required: the package default (Googlebot) can return headers
            // larger than Node's client limit ("Header overflow").
            const result = await ytSearch({
                query,
                userAgent: SEARCH_USER_AGENT,
                hl: 'en',
                gl: 'US'
            });
            const videos = Array.isArray(result?.videos) ? result.videos.slice(0, 1) : [];
            
            if (videos.length > 0) {
                const video = videos[0];
                console.log(`[Tool: playMedia] Found: ${video.title}`);
                
                return {
                    success: true,
                    // Truthful wording: the tool can only hand the result to the
                    // client player; it must not assert audible playback started.
                    message: `Found "${video.title}" — sending it to your media player now.`,
                    // 🚀 Trigger the floating Mini-Player on the frontend!
                    clientAction: {
                        type: 'PLAY_MEDIA',
                        videoId: video.videoId,
                        title: video.title
                    }
                };
            } else {
                return { success: false, error: "I couldn't find any videos matching that request." };
            }
        } catch (error) {
            console.error(`[Tool: playMedia] Error:`, error?.stack || error?.message || error);
            return {
                success: false,
                error: "I couldn't search YouTube right now. Please try that request again in a moment."
            };
        }
    }
};
