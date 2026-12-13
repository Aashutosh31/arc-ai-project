const cheerio = require('cheerio');
const { readText } = require('../lib/boundedProviderResponse');
const { waitForSignal } = require('../lib/waitForSignal');

const GDELT_DOC_ENDPOINT = 'https://api.gdeltproject.org/api/v2/doc/doc';
const NEWS_LABEL = 'News from selected sources';
const UK_AI_SOURCE = 'UK AI Security Institute (GOV.UK)';
// Publisher-produced headlines only, with attribution and links. Terms:
// https://oceanservice.noaa.gov/disclaimer.html
// https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits
// https://www.nist.gov/pao/nist-rss-feeds
// https://www.gov.uk/help/terms-conditions (Open Government Licence v3.0)
const FEEDS = [
    { url: 'https://oceanservice.noaa.gov/rss/nosnews.xml', source: 'NOAA National Ocean Service', host: 'oceanservice.noaa.gov' },
    { url: 'https://www.usgs.gov/news/national-news-release/feed', source: 'USGS', host: 'www.usgs.gov' },
    { url: 'https://www.nist.gov/news-events/news/rss.xml', source: 'NIST', host: 'www.nist.gov', ai: true },
    { url: 'https://www.gov.uk/government/organisations/ai-security-institute.atom', source: UK_AI_SOURCE, host: 'www.gov.uk', ai: true }
];
const FRESH_MS = 5 * 60_000;
const STALE_MS = 60 * 60_000;
const MAX_ARTICLE_AGE_MS = 7 * 24 * 60 * 60_000;
const DEFAULT_QUERY = 'current news';
const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;
const MAX_QUERY_TERM_LENGTH = 100;
const MAX_TITLE_LENGTH = 300;
const MAX_URL_LENGTH = 2048;
const MAX_SOURCE_LENGTH = 120;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10000;
const TRACKING_QUERY_KEYS = new Set([
    'fbclid',
    'gclid',
    'mc_cid',
    'mc_eid',
    'ref',
    'referrer',
    'utm_campaign',
    'utm_content',
    'utm_medium',
    'utm_source',
    'utm_term'
]);
const REGION_COUNTRY_CODES = Object.freeze({
    argentina: 'AR',
    australia: 'AU',
    austria: 'AT',
    belgium: 'BE',
    brazil: 'BR',
    canada: 'CA',
    chile: 'CL',
    china: 'CN',
    colombia: 'CO',
    'czech republic': 'CZ',
    denmark: 'DK',
    egypt: 'EG',
    finland: 'FI',
    france: 'FR',
    germany: 'DE',
    greece: 'GR',
    hungary: 'HU',
    india: 'IN',
    indonesia: 'ID',
    ireland: 'IE',
    israel: 'IL',
    italy: 'IT',
    japan: 'JP',
    malaysia: 'MY',
    mexico: 'MX',
    netherlands: 'NL',
    'new zealand': 'NZ',
    nigeria: 'NG',
    norway: 'NO',
    peru: 'PE',
    philippines: 'PH',
    poland: 'PL',
    portugal: 'PT',
    qatar: 'QA',
    romania: 'RO',
    russia: 'RU',
    'russian federation': 'RU',
    'saudi arabia': 'SA',
    singapore: 'SG',
    'south africa': 'ZA',
    'south korea': 'KR',
    'republic of korea': 'KR',
    spain: 'ES',
    sweden: 'SE',
    switzerland: 'CH',
    thailand: 'TH',
    turkey: 'TR',
    ukraine: 'UA',
    'united kingdom': 'GB',
    'united states': 'US',
    'united states of america': 'US',
    'united arab emirates': 'AE',
    vietnam: 'VN',
    'great britain': 'GB',
    uk: 'GB',
    us: 'US',
    usa: 'US',
    uae: 'AE',
    ar: 'AR',
    au: 'AU',
    at: 'AT',
    be: 'BE',
    br: 'BR',
    ca: 'CA',
    cl: 'CL',
    cn: 'CN',
    co: 'CO',
    cz: 'CZ',
    dk: 'DK',
    eg: 'EG',
    fi: 'FI',
    fr: 'FR',
    de: 'DE',
    gr: 'GR',
    hu: 'HU',
    in: 'IN',
    id: 'ID',
    ie: 'IE',
    il: 'IL',
    it: 'IT',
    jp: 'JP',
    my: 'MY',
    mx: 'MX',
    nl: 'NL',
    nz: 'NZ',
    ng: 'NG',
    no: 'NO',
    pe: 'PE',
    ph: 'PH',
    pl: 'PL',
    pt: 'PT',
    qa: 'QA',
    ro: 'RO',
    ru: 'RU',
    sa: 'SA',
    sg: 'SG',
    za: 'ZA',
    kr: 'KR',
    kp: 'KP',
    es: 'ES',
    se: 'SE',
    ch: 'CH',
    th: 'TH',
    tr: 'TR',
    ua: 'UA',
    ae: 'AE',
    gb: 'GB',
    vn: 'VN'
});

const normalizeText = (value, maxLength) => {
    if (value === undefined || value === null) return '';

    return String(value)
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLength)
        .trim();
};

const normalizeLimit = (value) => {
    if (value === undefined || value === null || value === '') return DEFAULT_LIMIT;
    if (typeof value !== 'number' && typeof value !== 'string') return DEFAULT_LIMIT;
    if (typeof value === 'string' && !value.trim()) return DEFAULT_LIMIT;

    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;

    return Math.min(MAX_LIMIT, Math.max(1, Math.trunc(parsed)));
};

const quotePhrase = (value) => {
    const phrase = normalizeText(value, MAX_QUERY_TERM_LENGTH)
        .replace(/["\\]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    return phrase ? `"${phrase}"` : '';
};

const normalizeRegionKey = (value) => normalizeText(value, MAX_QUERY_TERM_LENGTH)
    .toLowerCase()
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normalizeUrl = (value) => {
    const candidate = normalizeText(value, MAX_URL_LENGTH);
    if (!candidate) return '';

    try {
        const parsed = new URL(candidate);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return '';
        return parsed.href;
    } catch {
        return '';
    }
};

const normalizeLinkKey = (value) => {
    try {
        const parsed = new URL(value);
        parsed.hash = '';
        parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';

        for (const key of [...parsed.searchParams.keys()]) {
            if (TRACKING_QUERY_KEYS.has(key.toLowerCase())) parsed.searchParams.delete(key);
        }

        const queryEntries = [...parsed.searchParams.entries()]
            .sort(([leftKey, leftValue], [rightKey, rightValue]) => {
                const left = `${leftKey}=${leftValue}`;
                const right = `${rightKey}=${rightValue}`;
                return left < right ? -1 : left > right ? 1 : 0;
            });
        parsed.search = '';
        for (const [key, value] of queryEntries) parsed.searchParams.append(key, value);

        return parsed.href;
    } catch {
        return normalizeText(value, MAX_URL_LENGTH).toLowerCase();
    }
};

const normalizeTitleKey = (value) => normalizeText(value, MAX_TITLE_LENGTH)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const getArticleSource = (item, url) => {
    const source = normalizeText(item.find('source').first().text(), MAX_SOURCE_LENGTH);
    if (source) return source;

    try {
        return new URL(url).hostname.replace(/^www\./i, '').slice(0, MAX_SOURCE_LENGTH);
    } catch {
        return 'Unknown source';
    }
};

const AI_TERMS = /\b(?:artificial intelligence|machine learning|large language models?|llms?|super intelligence|superintelligence)\b/g;
const topicKey = value => normalizeTitleKey(value).replace(AI_TERMS, 'ai');
const matchesWords = (title, query, normalize = normalizeTitleKey) => {
    const words = normalize(query).split(' ').filter(Boolean);
    const titleWords = new Set(normalize(title).split(' '));
    return words.every(word => titleWords.has(word) || titleWords.has(`${word}s`));
};

function parseArticles(xml, now, feed) {
    const $ = cheerio.load(xml, { xmlMode: true });
    if (!$('rss, channel, feed').length) throw new Error('Invalid news feed');
    return $('item, entry').slice(0, 100).toArray().flatMap(element => {
        const item = $(element);
        const title = normalizeText(item.find('title').first().text(), MAX_TITLE_LENGTH);
        const alternate = item.find('link[rel="alternate"]').first();
        const link = alternate.length ? alternate : item.find('link:not([rel="self"])').first();
        const url = normalizeUrl(link.attr('href') || link.text());
        const date = Date.parse(item.find('pubDate, published').first().text() || item.find('updated').first().text());
        if (!title || !url || !Number.isFinite(date) || date > now || now - date > MAX_ARTICLE_AGE_MS) return [];
        if (feed && new URL(url).hostname !== feed.host) return [];
        return [{ title, headline: title, url, publishedAt: new Date(date).toISOString(), source: feed?.source || getArticleSource(item, url) }];
    });
}

function uniqueArticles(articles, limit) {
    const titles = new Set();
    const links = new Set();
    return [...articles].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).filter(article => {
        const title = normalizeTitleKey(article.title);
        const link = normalizeLinkKey(article.url);
        if (titles.has(title) || links.has(link)) return false;
        titles.add(title);
        links.add(link);
        return true;
    }).slice(0, limit);
}

function createNewsLookup({ now = Date.now, overallMs = REQUEST_TIMEOUT_MS, feedMs = 2500 } = {}) {
    // Shared by all turns on this worker. Fixed keys, bounded items, no user data.
    const cache = new Map();
    const inFlight = new Map();

    async function fetchArticles(url, fetcher, signal, feed) {
        return waitForSignal(async () => {
            const response = await fetcher(url, {
                signal, redirect: 'error', headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }
            });
            if (!response?.ok) throw new Error('News service unavailable');
            return parseArticles(await readText(response, MAX_RESPONSE_BYTES), now(), feed);
        }, signal);
    }

    function refresh(feed, fetcher) {
        if (!inFlight.has(feed.url)) {
            const pending = fetchArticles(feed.url, fetcher, AbortSignal.timeout(Math.min(feedMs, overallMs)), feed)
                .then(articles => {
                    const entry = { articles, fetchedAt: now() };
                    if (articles.length || !cache.has(feed.url)) cache.set(feed.url, entry);
                    return entry;
                }).catch(() => null).finally(() => inFlight.delete(feed.url));
            inFlight.set(feed.url, pending);
        }
        return inFlight.get(feed.url);
    }

    return async (args = {}, { signal, fetcher = fetch } = {}) => {
        const input = args && typeof args === 'object' ? args : {};
        const topic = normalizeText(input.topic, MAX_QUERY_TERM_LENGTH);
        const aiTopic = /\bai\b/.test(topicKey(topic));
        const feeds = FEEDS.filter(feed => !feed.ai || aiTopic);
        const region = normalizeText(input.region, MAX_QUERY_TERM_LENGTH);
        const limit = normalizeLimit(input.limit);
        const deadline = AbortSignal.timeout(overallMs);
        const requestSignal = signal ? AbortSignal.any([deadline, signal]) : deadline;
        const matches = articles => uniqueArticles(articles.filter(article =>
            now() - Date.parse(article.publishedAt) <= MAX_ARTICLE_AGE_MS &&
            matchesWords(article.title, topic, topicKey) && matchesWords(article.title, region)), limit);
        const base = { source: NEWS_LABEL, region: region || null, topic: topic || null, retryable: false };
        const unavailable = () => ({ ...base, success: false, status: 'no_results', error: 'No relevant recent news from selected sources was available.' });

        const live = await Promise.all(feeds.map(feed => {
            const entry = cache.get(feed.url);
            return entry && now() - entry.fetchedAt <= FRESH_MS ? { ...entry, cached: true } : refresh(feed, fetcher);
        }));
        if (signal?.aborted) return { ...base, success: false, status: 'cancelled', error: 'News lookup cancelled.' };
        const primary = matches(live.flatMap(entry => entry?.articles || []));
        if (primary.length) {
            const included = new Set(primary.map(article => article.url));
            const used = live.filter(entry => entry?.articles.some(article => included.has(article.url)));
            const cached = used.every(entry => entry.cached);
            const ageMs = Math.max(...used.map(entry => now() - entry.fetchedAt));
            return { ...base, success: true, status: cached ? 'cached' : 'completed', articles: primary,
                ...(cached ? { cacheAgeMinutes: Math.ceil(ageMs / 60_000) } : {}) };
        }

        const clauses = [topicKey(topic) === 'ai'
            ? '("artificial intelligence" OR "AI" OR "machine learning" OR "large language model")'
            : quotePhrase(topic) || DEFAULT_QUERY];
        if (region) {
            const regionKey = normalizeRegionKey(region);
            const code = Object.hasOwn(REGION_COUNTRY_CODES, regionKey) ? REGION_COUNTRY_CODES[regionKey] : null;
            clauses.push(code ? `sourcecountry:${code}` : quotePhrase(region));
        }
        const query = clauses.join(' AND ');
        if (!requestSignal.aborted) {
            try {
                const params = new URLSearchParams({
                    query, mode: 'ArtList', format: 'rss', timespan: '1d', sort: 'DateDesc', maxrecords: String(limit)
                });
                const articles = uniqueArticles((await fetchArticles(`${GDELT_DOC_ENDPOINT}?${params}`, fetcher, requestSignal))
                    .filter(article => matchesWords(article.title, topic, topicKey)), limit);
                if (articles.length) return { ...base, success: true, status: 'completed', secondary: 'GDELT', articles };
            } catch {
                // Fixed fallback is best-effort within the original deadline.
            }
        }
        if (signal?.aborted) return { ...base, success: false, status: 'cancelled', error: 'News lookup cancelled.' };
        const stale = feeds.map(feed => cache.get(feed.url)).filter(entry => entry && now() - entry.fetchedAt <= STALE_MS);
        const articles = matches(stale.flatMap(entry => entry.articles));
        if (!articles.length) return unavailable();
        const included = new Set(articles.map(article => article.url));
        const ageMs = Math.max(...stale.filter(entry => entry.articles.some(article => included.has(article.url)))
            .map(entry => now() - entry.fetchedAt));
        return { ...base, success: true, status: 'cached', cacheAgeMinutes: Math.ceil(ageMs / 60_000), articles };
    };
}

module.exports = {
    schema: {
        type: 'function',
        function: {
            name: 'getTopNews',
            description: "Read recent news headlines from selected publishers, with GDELT as a secondary index. Use for current news requests. This is not general web search.",
            parameters: {
                type: 'object',
                properties: {
                    topic: {
                        type: 'string',
                        description: 'Optional news topic or subject to search for.',
                        maxLength: MAX_QUERY_TERM_LENGTH
                    },
                    region: {
                        type: 'string',
                        description: 'Optional country or region to focus the news search on.',
                        maxLength: MAX_QUERY_TERM_LENGTH
                    },
                    limit: {
                        type: 'integer',
                        description: 'Maximum number of news articles to return.',
                        minimum: 1,
                        maximum: MAX_LIMIT,
                        default: DEFAULT_LIMIT
                    }
                },
                required: []
            }
        }
    },

    execute: createNewsLookup(),
    createNewsLookup,
    UK_AI_SOURCE
};
