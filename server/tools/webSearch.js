const github = require('../lib/publicGithubRelease');
const result = (provider, status, extra = {}) => ({ success: status === 'completed' || status === 'no_results',
  provider, status, ...extra });
module.exports = {
  schema: { type: 'function', function: { name: 'webSearch',
    description: 'Read-only lookup: latest stable public GitHub release for an explicitly selected owner/repo, or Wikipedia article search. For a GitHub release request use provider github-public and the exact repository from the user/context; ask for owner/repo if unknown. Wikipedia is not general web search or a software release index. No broader search provider is configured.',
    parameters: { type: 'object', properties: {
      query: { type: 'string', description: 'Topic or release question. Do not include credentials or private data.' },
      provider: { type: 'string', enum: ['github-public', 'wikipedia'] },
      owner: { type: 'string', description: 'Explicitly selected GitHub repository owner.' },
      repo: { type: 'string', description: 'Explicitly selected GitHub repository name, never a URL.' }
    }, required: ['query'] } } },
  execute: async (args, context = {}) => {
    const query = typeof args?.query === 'string' ? args.query.trim().slice(0, 1000) : '';
    // Also route legacy query-only calls when the question contains an explicit repository.
    const selection = query.match(/(?:https:\/\/github\.com\/|\b)([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\/([a-zA-Z0-9_.-]{1,100})(?=\/|\s|$)/);
    const releaseQuestion = /\b(release|version|github)\b/i.test(query);
    const provider = args?.provider || ((args?.owner || args?.repo || releaseQuestion) ? 'github-public' : 'wikipedia');
    try {
      if (!query) return result(provider, 'invalid_query', { error: 'A query is required.' });
      if (args.provider && !['github-public', 'wikipedia'].includes(args.provider))
        return result(provider, 'invalid_provider', { error: 'Unsupported lookup provider.' });
      if (provider === 'github-public') {
        const owner = args.owner || selection?.[1]; const repo = args.repo || selection?.[2];
        if (!owner || !repo) return result(provider, 'repository_required', { error: 'Specify the public GitHub owner/repository; a project name alone is ambiguous.' });
        const release = await github.lookup({ owner, repo }, { signal: context.signal });
        if (release.id === 'none') return result(provider, 'no_results', { source: 'GitHub Releases', summary: 'No published stable release was found for the selected repository.' });
        return result(provider, 'completed', { title: `${owner}/${repo} ${release.tag}`, version: release.tag,
          source: 'GitHub Releases', url: release.url, summary: `Latest published stable release: ${release.tag}` });
      }
      const timeout = AbortSignal.timeout(15000);
      const response = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json`, {
        redirect: 'error', headers: { 'User-Agent': 'ARC-Bot/1.0 (Wikipedia lookup)' },
        signal: context.signal ? AbortSignal.any([context.signal, timeout]) : timeout });
      if (!response.ok) throw Object.assign(new Error('provider error'), { code: response.status === 429 ? 'rate_limit' : 'provider_error', status: response.status });
      const data = await response.json();
      if (!Array.isArray(data?.query?.search)) throw Object.assign(new Error('invalid response'), { code: 'provider_error' });
      if (!data.query.search.length) return result(provider, 'no_results', { source: 'Wikipedia', summary: 'No matching Wikipedia article was found. General web search is not configured.' });
      const first = data.query.search[0];
      return result(provider, 'completed', { title: String(first.title).slice(0, 300),
        summary: String(first.snippet || '').replace(/<[^>]*>/g, '').slice(0, 1000), source: 'Wikipedia',
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(first.title)}` });
    } catch (error) {
      const status = context.signal?.aborted ? 'cancelled' : error?.name === 'TimeoutError' ? 'timeout'
        : ['no_results', 'rate_limit', 'invalid_repository', 'public_repository_required'].includes(error.code) ? error.code : 'provider_error';
      // Only allowlisted metadata: never query, raw exception, response body, credentials or URLs.
      console.warn('[Lookup]', { provider, status, httpStatus: Number.isInteger(error.status) ? error.status : null });
      return result(provider, status, status === 'no_results'
        ? { source: 'GitHub Releases', summary: 'No public repository or release found.' }
        : { error: `Lookup ${status}.`, retryable: ['timeout', 'rate_limit', 'provider_error'].includes(status) });
    }
  }
};
