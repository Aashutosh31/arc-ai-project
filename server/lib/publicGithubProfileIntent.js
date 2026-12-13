const SAFE_OWNER = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/;
const NON_PROFILE_PATHS = new Set([
  'about', 'apps', 'collections', 'enterprise', 'explore', 'features', 'issues', 'login',
  'marketplace', 'notifications', 'orgs', 'pricing', 'pulls', 'search', 'settings', 'signup',
  'sponsors', 'topics', 'trending', 'users'
]);
const requestsWikipedia = text => /\b(?:use|via|on|from|with|search)\s+(?:only\s+)?wikipedia\b/i.test(text);

function detectPublicGithubProfileIntent(text) {
  const value = String(text || '').trim();
  if (requestsWikipedia(value)) return null;
  // A profile URL has exactly one path segment. Never treat a repo URL or a
  // GitHub-looking substring of a different host as a profile.
  const urls = value.match(/(?:^|[\s(<\[])((?:https?:\/\/)?(?:www\.)?github\.com\/[^\s)>\]"']+)/gi) || [];
  for (const token of urls) {
    const candidate = token.trim().replace(/^[<([\s]+|[.,;!?]+$/g, '');
    let url;
    try { url = new URL(/^https?:/i.test(candidate) ? candidate : `https://${candidate}`); }
    catch { continue; }
    const match = url.pathname.match(/^\/([^/]+)\/?$/);
    if (!url.username && !url.password && !url.port &&
      ['github.com', 'www.github.com'].includes(url.hostname) && SAFE_OWNER.test(match?.[1] || '') &&
      !NON_PROFILE_PATHS.has(match[1].toLowerCase())) {
      return { resource: 'profile', owner: match[1], provider: 'github-public' };
    }
  }
  if (urls.length) return null;
  if (!/\bgithub\b/i.test(value) || !/\b(profile|user|account)\b/i.test(value)) return null;
  const handle = value.match(/@([a-zA-Z0-9][a-zA-Z0-9-]{0,38})(?![a-zA-Z0-9-])/);
  const named = value.match(/\b(?:profile|user|account)\s+(?:of|for|by)\s+([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\b(?![/.])/i);
  const owner = handle?.[1] || named?.[1] || null;
  return { resource: 'profile', owner: owner && !['the', 'a', 'an', 'my', 'me', 'user', 'profile'].includes(owner.toLowerCase()) ? owner : null, provider: 'github-public' };
}
const requestsExistingProfileResult = (text) => /\b(?:existing|previous|prior|last|saved)\s+(?:lookup|result|profile)\b|\b(?:reuse|use)\s+(?:only\s+)?(?:that|the same)\s+(?:result|profile)\b|\b(?:do not|don’t|don't)\s+(?:search|look up|fetch)\s+again\b/i.test(text);

const isExistingProfileBioQuestion = (text) =>
  !/\bwikipedia\b/i.test(text) && /\bbio(?:graphy)?\b/i.test(text) &&
  (requestsExistingProfileResult(text) || /\b(?:(?:that|this|the|its|their)\s+(?:github\s+)?(?:profile|account|bio)|(?:its|their)\s+github)\b/i.test(text));

const plainMarkdown = (text) => String(text).replace(/[^\p{L}\p{N} \t]/gu, char => `&#${char.codePointAt(0)};`);

function profileReply(evidence, { bioOnly = false } = {}) {
  const { owner, status, profile } = evidence || {};
  if (status === 'completed' && profile?.login) {
    const bio = profile.bio?.trim();
    const bioText = bio ? `GitHub returned this bio: “${plainMarkdown(bio)}”` : 'GitHub returned no bio for this profile.';
    if (bioOnly) return bioText;
    const details = [
      profile.name && `Name: ${plainMarkdown(profile.name)}`,
      profile.publicRepos != null && `Public repositories: ${profile.publicRepos}`,
      profile.followers != null && `Followers: ${profile.followers}`,
      profile.following != null && `Following: ${profile.following}`,
      profile.createdAt && `Joined: ${profile.createdAt.slice(0, 10)}`,
    ].filter(Boolean);
    return [`I verified the GitHub profile for **${profile.login}**: ${evidence.url}`, bioText, ...details].join('\n\n');
  }
  const reason = status === 'rate_limit' ? 'GitHub rate-limited the lookup. ' : '';
  if (bioOnly) return `${reason}I couldn’t verify the bio from the existing result.`;
  if (!owner) return 'I couldn’t verify a GitHub profile from the existing result.';
  const candidate = `https://github.com/${encodeURIComponent(owner)}`;
  return `${reason}I couldn’t verify the profile for **${owner}**. This URL was formed from the supplied username and is unverified: ${candidate}`;
}

module.exports = { detectPublicGithubProfileIntent, isExistingProfileBioQuestion, requestsExistingProfileResult, profileReply, plainMarkdown, requestsWikipedia, SAFE_OWNER };
