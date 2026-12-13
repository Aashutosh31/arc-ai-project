const assert = require('node:assert/strict');
const test = require('node:test');
const { createNewsLookup } = require('../tools/getTopNews');
const { readText } = require('../lib/boundedProviderResponse');

test('news makes one bounded attempt per source, uses aged cache and reports empty when out of scope', async () => {
    let time = Date.parse('2026-12-13T12:00:00Z');
    const lookUp = createNewsLookup({ now: () => time, overallMs: 80, feedMs: 15 });
    const urls = [];
    let unavailable = false;
    const fetcher = async (url, { redirect }) => {
        const host = new URL(url).hostname;
        urls.push(host);
        assert.equal(redirect, 'error');
        if (unavailable) return new Promise(() => {});
        assert.notEqual(host, 'api.gdeltproject.org');
        const current = new Date(time - 1000).toUTCString();
        return new Response(`<rss><channel>
          <item><title>Ocean currents report</title><link>https://${host}/article</link><pubDate>${current}</pubDate></item>
          <item><title>Ocean old release</title><link>https://${host}/old</link><pubDate>2020-01-01</pubDate></item>
          <item><title>Ocean foreign report</title><link>https://unapproved.invalid/article</link><pubDate>${current}</pubDate></item>
          <item><title>Other topic</title><link>https://${host}/other</link><pubDate>${current}</pubDate></item>
        </channel></rss>`);
    };
    const live = await lookUp({ topic: 'ocean' }, { fetcher });
    assert.equal(live.source, 'News from selected sources');
    assert.equal(live.status, 'completed');
    assert.equal(live.articles.length, 1);
    assert.equal(urls.length, 2);
    const freshCache = await lookUp({ topic: 'ocean' }, { fetcher });
    assert.equal(freshCache.status, 'cached');
    assert.equal(urls.length, 2);
    time += 12 * 60_000;
    unavailable = true;
    // AbortSignal.timeout uses unref'd timers. Keep the fixture process alive
    // just long enough to observe the simulated timeouts.
    const hold = setTimeout(() => {}, 1000);
    try {
        const cached = await lookUp({ topic: 'ocean' }, { fetcher });
        assert.equal(cached.status, 'cached');
        assert.equal(cached.cacheAgeMinutes, 12);
        assert.equal(cached.articles[0].title, 'Ocean currents report');
        assert.deepEqual(urls.slice(2).sort(), ['api.gdeltproject.org', 'oceanservice.noaa.gov', 'www.usgs.gov']);
        const empty = await lookUp({ topic: 'unrelated' }, { fetcher });
        assert.equal(empty.success, false);
        assert.equal(empty.status, 'no_results');
        assert.match(empty.error, /no relevant recent news/i);
    } finally {
        clearTimeout(hold);
    }
});

test('provider response limit applies to streamed bytes without Content-Length', async () => {
    await assert.rejects(readText(new Response('0123456789'), 8), RangeError);
});

test('a chat AI-news request returns dated AI headlines from RSS and Atom or a clear empty result', async () => {
    const AIService = require('../services/AIService');
    const { args } = AIService.resolveNewsIntent('Latest AI news');
    assert.equal(args.topic, 'ai');
    const now = Date.parse('2026-12-13T12:00:00Z');
    const lookup = createNewsLookup({ now: () => now });
    const date = '2026-12-12T14:00:00Z';
    const rss = (host, titles) => `<rss><channel>${titles.map(([title, published = date], i) =>
        `<item><title>${title}</title><link>https://${host}/article-${i}</link><pubDate>${published}</pubDate></item>`).join('')}</channel></rss>`;
    const hosts = [];
    const fetcher = async (url, { redirect }) => {
        const host = new URL(url).hostname;
        hosts.push(host);
        assert.equal(redirect, 'error');
        if (host === 'www.gov.uk') return new Response(`<feed><entry>
            <title>New guidance on large language models</title><updated>${date}</updated>
            <link rel="self" href="https://www.gov.uk/entry.atom"/>
            <link rel="alternate" href="https://www.gov.uk/government/news/model-guidance"/>
            </entry></feed>`);
        if (host === 'www.nist.gov') return new Response(rss(host, [
            ['Artificial intelligence evaluation standards'], ['New quantum sensor'], ['AI event', '2024-12-12']
        ]));
        return new Response(rss(host, [['Ocean currents update']]));
    };
    const result = await lookup(args, { fetcher });
    assert.equal(result.source, 'News from selected sources');
    assert.deepEqual(result.articles.map(article => article.title).sort(), [
        'Artificial intelligence evaluation standards', 'New guidance on large language models'
    ]);
    assert.ok(result.articles.every(article => article.publishedAt === '2026-12-12T14:00:00.000Z'));
    assert.ok(result.articles.some(article => article.url === 'https://www.gov.uk/government/news/model-guidance'));
    assert.ok(!hosts.includes('api.gdeltproject.org'));

    const empty = await createNewsLookup({ now: () => now })(args, { fetcher: async url =>
        new Response(rss(new URL(url).hostname, [['Ocean currents update']])) });
    assert.equal(empty.success, false);
    assert.equal(empty.status, 'no_results');
    assert.match(empty.error, /no relevant recent news/i);
});
