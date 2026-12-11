// Fixed, unauthenticated, read-only public GitHub provider. Never accepts URLs.
const validate = (watch) => {
  if (watch?.provider !== 'github-public' || watch?.approved !== true)
    throw new Error('Explicit approval of the GitHub public release watch is required.');
  const owner = String(watch.owner || '');
  const repo = String(watch.repo || '');
  if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/.test(owner) ||
      !/^[a-zA-Z0-9_.-]{1,100}$/.test(repo) || repo === '.' || repo === '..')
    throw new Error('Select a GitHub owner and repository name, not a URL.');
  return {provider:'github-public', owner, repo, approved:true};
};
async function observe(watch, fetcher = fetch) {
  const config = validate(watch);
  const base = `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const options = { method:'GET', redirect:'error', signal:AbortSignal.timeout(10000),
    headers:{Accept:'application/vnd.github+json','User-Agent':'ARC-AI-release-watch'} };
  const repository = await fetcher(base, options);
  if (!repository.ok) throw new Error(`GitHub repository lookup failed (${repository.status}).`);
  const info = await repository.json();
  if (info.private !== false || info.visibility && info.visibility !== 'public')
    throw new Error('Only public GitHub repositories are supported.');
  const response = await fetcher(`${base}/releases/latest`, options);
  if (response.status === 404) return {id:'none', tag:'No published release'};
  if (!response.ok) throw new Error(`GitHub release lookup failed (${response.status}).`);
  const release = await response.json();
  if (!Number.isSafeInteger(release.id) || release.id <= 0 || typeof release.tag_name !== 'string' ||
      !release.tag_name || release.draft || release.prerelease)
    throw new Error('Invalid latest published release response.');
  return {id:String(release.id),tag:release.tag_name.slice(0,200)};
}
module.exports = {validate,observe};

module.exports.scope = () => require('./policy').evaluateJobScope(
  {steps:[{tool:'githubPublicRelease'}],riskCeiling:'read'},
  name => name === 'githubPublicRelease' ? {scope:'read',risk:'low'} : null);
