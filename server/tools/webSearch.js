const github = require('../lib/publicGithubRelease');
const { SAFE_OWNER, detectPublicGithubProfileIntent } = require('../lib/publicGithubProfileIntent');
const { readJson } = require('../lib/boundedProviderResponse');
const result = (provider, status, extra = {}) => ({ success: status === 'completed' || status === 'no_results',
  provider, status, ...extra });
module.exports = {
  schema: { type: 'function', function: { name: 'webSearch',
    description: 'Read-only lookup. GitHub public profile: provider=github-public, resource=profile, owner only; omit repo and never send null. Latest stable repository release: provider=github-public, resource=release, owner and repo. Otherwise Wikipedia article search. Never use a guessed owner/repo. Wikipedia is not general web search. No broader provider is configured.',
    parameters: { type: 'object', properties: {
      query: { type: 'string', description: 'Topic or release question. Do not include credentials or private data.' },
      provider: { type: 'string', enum: ['github-public', 'wikipedia'] },
      resource: { type: 'string', enum: ['profile', 'release'], description: 'GitHub resource. Profile requires owner only; release requires owner and repo.' },
      owner: { type: 'string', description: 'Explicit GitHub username or repository owner.' },
      repo: { type: 'string', description: 'Repository name for release lookup only; omit it for profiles. Omit for profiles; do not send null.' }
    }, required: ['query'] } } },
  execute: async (args, context = {}) => {
    const query = typeof args?.query === 'string' ? args.query.trim().slice(0, 1000) : '';
    // Also route legacy query-only calls when the question contains an explicit repository.
    const selection = query.match(/(?:https:\/\/github\.com\/|\b)([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\/([a-zA-Z0-9_.-]{1,100})(?=\/|\s|$)/);
    const profileOwner = detectPublicGithubProfileIntent(query)?.owner;
    const profileIntent = profileOwner || args?.resource === 'profile' || /\b(profile|user|account)\b/i.test(query);
    const inferredRepo = selection ? { owner: selection[1], repo: selection[2] } : null;
    const releaseQuestion = args?.resource === 'release' || /\b(release|version|tag|latest)\b/i.test(query);
    const provider = args?.provider || ((args?.owner || args?.repo || profileIntent || releaseQuestion) ? 'github-public' : 'wikipedia');
    let profileTarget;
    try {
      if (!query) return result(provider, 'invalid_query', { error: 'A query is required.' });
      if (args.provider && !['github-public', 'wikipedia'].includes(args.provider))
        return result(provider, 'invalid_provider', { error: 'Unsupported lookup provider.' });
      if (provider === 'github-public') {
        const owner = typeof args.owner === 'string' ? args.owner.trim() : (profileOwner || inferredRepo?.owner || '');
        const repo = typeof args.repo === 'string' ? args.repo.trim() : (args.repo == null ? (!profileOwner && inferredRepo?.repo || '') : null);
        const profileLookup = args.resource === 'profile' || (args.resource !== 'release' && (profileOwner || (profileIntent && !releaseQuestion)));
        if (!owner) return result(provider, profileLookup ? 'username_required' : 'repository_required', { error: profileLookup ? 'Specify the GitHub username to look up.' : 'Specify the public GitHub owner/repository.' });
        if (profileLookup) {
          if (repo) return result(provider, 'invalid_profile_arguments', { error: 'A GitHub profile lookup takes an owner only; omit the repository.' });
          if (!SAFE_OWNER.test(owner)) return result(provider, 'invalid_profile', { error: 'Specify a valid GitHub username.' });
          profileTarget = { resource: 'profile', owner };
          const profile = await github.lookupProfile({ owner }, { signal: context.signal, fetcher: context.fetcher || fetch });
          const summary = [profile.name, profile.bio, profile.publicRepos == null ? null : `${profile.publicRepos} public repositories`, profile.followers == null ? null : `${profile.followers} followers`, profile.createdAt ? `joined ${profile.createdAt.slice(0, 10)}` : null].filter(Boolean).join(' · ');
          return result(provider, 'completed', { ...profileTarget, title: `GitHub profile: ${profile.login}`, source: 'GitHub', url: profile.url, summary, profile });
        }
        if (!repo) return result(provider, 'repository_required', { error: 'Specify the public GitHub owner/repository.' });
        if (repo === null) return result(provider, 'invalid_repository', { error: 'Repository must be a name or omitted for a profile.' });
        const release = await github.lookup({ owner, repo }, { signal: context.signal, fetcher: context.fetcher || fetch });
        if (release.id === 'none') return result(provider, 'no_results', { source: 'GitHub Releases', summary: 'No published stable release was found for the selected repository.' });
        return result(provider, 'completed', { title: `${owner}/${repo} ${release.tag}`, version: release.tag,
          source: 'GitHub Releases', url: release.url, summary: `Latest published stable release: ${release.tag}` });
      }
      const timeout = AbortSignal.timeout(15000);
      const response = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json`, {
        redirect: 'error', headers: { 'User-Agent': 'ARC-Bot/1.0 (Wikipedia lookup)' },
        signal: context.signal ? AbortSignal.any([context.signal, timeout]) : timeout });
      if (!response.ok) throw Object.assign(new Error('provider error'), { code: response.status === 429 ? 'rate_limit' : 'provider_error', status: response.status });
      const data = await readJson(response);
      if (!Array.isArray(data?.query?.search)) throw Object.assign(new Error('invalid response'), { code: 'provider_error' });
      if (!data.query.search.length) return result(provider, 'no_results', { source: 'Wikipedia', summary: 'No matching Wikipedia article was found. General web search is not configured.' });
      const first = data.query.search[0];
      return result(provider, 'completed', { title: String(first.title).slice(0, 300),
        summary: String(first.snippet || '').replace(/<[^>]*>/g, '').slice(0, 1000), source: 'Wikipedia',
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(first.title)}` });
    } catch (error) {
      const status = context.signal?.aborted ? 'cancelled' : error?.name === 'TimeoutError' ? 'timeout'
        : ['no_results', 'rate_limit', 'invalid_repository', 'public_repository_required', 'invalid_profile', 'repository_required', 'username_required'].includes(error.code) ? error.code : 'provider_error';
      // Only allowlisted metadata: never query, raw exception, response body, credentials or URLs.
      console.warn('[Lookup]', { provider, status, httpStatus: Number.isInteger(error.status) ? error.status : null });
      if (profileTarget) return { ...result(provider, status, profileTarget), success: false,
        error: status === 'rate_limit' ? 'GitHub rate-limited the profile lookup.' : 'GitHub profile could not be verified.',
        retryable: false };
      return result(provider, status, status === 'no_results'
        ? { source: 'GitHub Releases', summary: 'No public repository or release found.' }
        : { error: `Lookup ${status}.`, retryable: ['timeout', 'rate_limit', 'provider_error'].includes(status) });
    }
  }
};
