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
  return require('../publicGithubRelease').lookup(config, { fetcher });
}
module.exports = {validate,observe};

module.exports.scope = () => require('./policy').evaluateJobScope(
  {steps:[{tool:'githubPublicRelease'}],riskCeiling:'read'},
  name => name === 'githubPublicRelease' ? {scope:'read',risk:'low'} : null);
