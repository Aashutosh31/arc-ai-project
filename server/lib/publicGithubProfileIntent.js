const SAFE_OWNER = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/;
function detectPublicGithubProfileIntent(text) {
  const value=String(text||'').trim();
  if(!/\bgithub\b/i.test(value)||!(/\b(profile|user|account)\b/i.test(value)))return null;
  let owner=null;
  const url=value.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9][a-zA-Z0-9-]{0,38})(?![a-zA-Z0-9-])/i);
  const handle=value.match(/@([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\b/);
  const named=value.match(/\b(?:profile|user|account)\s+(?:of|for|by)\s+([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\b/i);
  owner=(url&&url[1])||(handle&&handle[1])||(named&&named[1])||null;
  if (owner && ['the','a','an','my','me','user','profile'].includes(owner.toLowerCase())) owner=null;
  return {resource:'profile',owner:owner&&SAFE_OWNER.test(owner)?owner:null,provider:'github-public'};
}
const requestsExistingProfileResult = (text) => /\b(?:existing|previous|prior|last)\s+(?:lookup|result|profile)\b/i.test(text);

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
  const candidate = `https://github.com/${encodeURIComponent(owner)}`;
  return `${reason}I couldn’t verify the profile for **${owner}**. This URL was formed from the supplied username and is unverified: ${candidate}`;
}

module.exports = { detectPublicGithubProfileIntent, isExistingProfileBioQuestion, requestsExistingProfileResult, profileReply, SAFE_OWNER };
