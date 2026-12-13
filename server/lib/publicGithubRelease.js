const { readJson } = require('./boundedProviderResponse');
// Shared read-only provider. No credentials, redirects, arbitrary hosts, or job approval here.
const fail = (code, status = null) => Object.assign(new Error(`GitHub lookup: ${code}`), { code, status });
const validateRepository = ({ owner, repo } = {}) => {
  if (typeof owner !== 'string' || typeof repo !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/.test(owner) ||
      !/^[a-zA-Z0-9_.-]{1,100}$/.test(repo) || repo === '.' || repo === '..')
    throw fail('invalid_repository');
  return { owner, repo };
};
const check = response => {
  if (response.ok) return;
  const status = response.status;
  throw fail(status === 404 ? 'no_results' : status === 429 ||
    (status === 403 && (response.headers?.get('x-ratelimit-remaining') === '0' || response.headers?.get('retry-after')))
    ? 'rate_limit' : 'provider_error', status);
};
async function lookupProfile(selection, { fetcher = fetch, signal } = {}) {
  const { owner } = validateRepository({ owner: selection?.owner, repo: 'profile' });
  const timeout = AbortSignal.timeout(10000);
  const response = await fetcher(`https://api.github.com/users/${encodeURIComponent(owner)}`, {
    method: 'GET', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ARC-AI-public-profile' }
  });
  check(response);
  const profile = await readJson(response);
  if (profile.type !== 'User' || profile.login?.toLowerCase() !== owner.toLowerCase() || profile.site_admin === true)
    throw fail('invalid_profile');
  return {
    login: String(profile.login).slice(0, 39),
    name: typeof profile.name === 'string' ? profile.name.slice(0, 120) : null,
    bio: typeof profile.bio === 'string' ? profile.bio.slice(0, 500) : null,
    publicRepos: Number.isSafeInteger(profile.public_repos) ? profile.public_repos : null,
    followers: Number.isSafeInteger(profile.followers) ? profile.followers : null,
    following: Number.isSafeInteger(profile.following) ? profile.following : null,
    createdAt: typeof profile.created_at === 'string' && !Number.isNaN(Date.parse(profile.created_at)) ? new Date(profile.created_at).toISOString() : null,
    url: `https://github.com/${encodeURIComponent(profile.login)}`
  };
}

async function lookup(selection, { fetcher = fetch, signal } = {}) {
  const { owner, repo } = validateRepository(selection);
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const timeout = AbortSignal.timeout(10000);
  const options = { method: 'GET', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ARC-AI-public-release' } };
  const repository = await fetcher(base, options); check(repository);
  const info = await readJson(repository);
  if (info.private !== false || (info.visibility && info.visibility !== 'public')) throw fail('public_repository_required');
  const response = await fetcher(`${base}/releases/latest`, options);
  if (response.status === 404) return { id: 'none', tag: 'No published release' };
  check(response);
  const release = await readJson(response);
  if (!Number.isSafeInteger(release.id) || release.id <= 0 || typeof release.tag_name !== 'string' ||
      !release.tag_name || release.tag_name.length > 200 || release.draft || release.prerelease) throw fail('provider_error');
  return { id: String(release.id), tag: release.tag_name,
    url: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/tag/${encodeURIComponent(release.tag_name)}` };
}
module.exports = { lookup, lookupProfile, validateRepository };
