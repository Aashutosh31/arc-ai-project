// Explicit public GitHub release intent.
//
// Only fires when the user names BOTH a concrete owner/repository and a
// release-shaped word ("release", "version", "tag", "latest"). Ordinary
// factual prompts, product names, dates, and general GitHub questions must
// never be routed here. The result is handed to the existing fixed-host
// public adapter (lib/publicGithubRelease) — never a user-supplied URL.

const RELEASE_WORD_RE = /\b(release|releases|version|versions|tag|latest|newest|published)\b/i;
const GITHUB_WORD_RE = /\b(github|repo|repository)\b/i;

// A repo token: owner/repo. Surrounding URL prefixes are tolerated, but the
// adapter receives only the two validated segments.
const REPO_RE = /(?:^|[\s(<\["'])(?:https?:\/\/(?:www\.)?github\.com\/|(?:www\.)?github\.com\/)?([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\/([a-zA-Z0-9_.-]{1,100})(?=\s|$|[)\],.;:!?'"])/gi;

const OWNER_STOPWORDS = new Set([
  'i', 'you', 'we', 'they', 'he', 'she', 'it', 'and', 'or', 'to', 'in', 'on',
  'at', 'for', 'of', 'with', 'from', 'the', 'a', 'an', 'is', 'are', 'was',
  'were', 'be', 'been', 'being', 'my', 'your', 'his', 'her', 'their', 'our',
  'this', 'that', 'these', 'those', 'what', 'which', 'who', 'how', 'why',
  'when', 'where', 'if', 'then', 'but', 'not', 'no', 'yes', 'ok', 'okay',
]);

const isSafeSegment = (owner, repo) => {
  if (!owner || !repo) return false;
  if (OWNER_STOPWORDS.has(owner.toLowerCase())) return false;
  if (repo === '.' || repo === '..') return false;
  return true;
};

/**
 * @returns {{owner:string, repo:string, provider:'github-public'}|null}
 */
const detectPublicReleaseIntent = (text) => {
  const value = String(text || '').trim();
  if (!value) return null;
  if (!RELEASE_WORD_RE.test(value)) return null;
  if (!GITHUB_WORD_RE.test(value)) return null;

  REPO_RE.lastIndex = 0;
  let match;
  while ((match = REPO_RE.exec(value)) !== null) {
    const [, owner, repo] = match;
    if (!isSafeSegment(owner, repo)) continue;
    // A bare "release/version" slash pair is not a repository.
    if (/^(release|releases|version|versions|tag|tags)$/i.test(owner)) continue;
    return { owner, repo, provider: 'github-public' };
  }
  return null;
};

module.exports = { detectPublicReleaseIntent };
