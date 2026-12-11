const test = require('node:test');
const assert = require('node:assert/strict');
const webSearch = require('../tools/webSearch');
const { correctPublicGithubToolArgs } = require('../lib/publicGithubToolArgs');
const { detectPublicReleaseIntent } = require('../lib/publicReleaseIntent');
const { buildProviderContinuationMessages } = require('../lib/llm/utils');

const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body });

test('transcribed public profile shape uses owner-only fixed GitHub endpoint', async () => {
  let requested;
  const fixed = async (url, options) => { requested = { url, options }; return response({ type: 'User', login: 'octocat', name: 'The Octocat', bio: 'fixture', public_repos: 8, followers: 9, following: 2, created_at: '2011-01-25T18:44:36Z' }); };
  const corrected = correctPublicGithubToolArgs({ provider: 'github-public', owner: 'octocat', repo: null, query: 'GitHub profile octocat' }, 'Show GitHub profile for @octocat');
  assert.equal(corrected.ok, true); assert.equal(corrected.args.resource, 'profile');
  const result = await webSearch.execute(corrected.args, { fetcher: fixed });
  assert.equal(result.status, 'completed'); assert.equal(result.profile.publicRepos, 8);
  assert.equal(requested.url, 'https://api.github.com/users/octocat');
  assert.equal(requested.options.redirect, 'error'); assert.equal(requested.options.headers.Authorization, undefined);
});

test('release lookup keeps explicit owner/repo and follow-up cannot invent a new target', async () => {
  const releaseIntent = detectPublicReleaseIntent('What is the latest release for GitHub microsoft/vscode?');
  assert.deepEqual(releaseIntent, { owner: 'microsoft', repo: 'vscode', provider: 'github-public' });
  const urls = [];
  const result = await webSearch.execute({ provider: 'github-public', resource: 'release', owner: 'microsoft', repo: 'vscode', query: 'latest release' }, { fetcher: async url => { urls.push(url); return url.endsWith('/releases/latest') ? response({ id: 77, tag_name: 'v1.99.0', draft: false, prerelease: false }) : response({ private: false, visibility: 'public' }); } });
  assert.equal(result.version, 'v1.99.0'); assert.equal(result.url, 'https://github.com/microsoft/vscode/releases/tag/v1.99.0');
  assert.ok(urls.every(url => url.startsWith('https://api.github.com/')));
  const followup = correctPublicGithubToolArgs({ provider: 'github-public', owner: 'microsoft', repo: null }, 'When was that release published?');
  assert.equal(followup.ok, false, 'follow-up must use prior turn evidence; do not guess a new profile/repo lookup');
});


test('GitHub follow-up stays grounded in prior profile evidence', () => {
  const grounded = buildProviderContinuationMessages({
    messages: [
      { role: 'user', content: 'Show GitHub profile for @octocat' },
      { role: 'assistant', toolCalls: [{ id: 'prior-profile', function: { name: 'webSearch', arguments: { provider: 'github-public', resource: 'profile', owner: 'octocat' } } }] },
      { role: 'tool', name: 'webSearch', toolCallId: 'prior-profile', content: JSON.stringify({ success: true, profile: { login: 'octocat', publicRepos: 8 }, url: 'https://github.com/octocat' }) },
      { role: 'assistant', content: 'Octocat has 8 public repositories. Source: https://github.com/octocat' },
      { role: 'user', content: 'How many repositories does that profile have?' },
    ],
    assistantMessage: { role: 'assistant', toolCalls: [{ id: 'followup-call', function: { name: 'getTime', arguments: {} } }] },
    toolResults: [{ toolCallId: 'followup-call', name: 'getTime', content: { success: true, time: 'fixture' } }],
    provider: 'groq',
  });
  assert.ok(grounded.some(message => message.role === 'tool' && message.content.includes('"publicRepos":8')));
  assert.ok(grounded.some(message => message.role === 'user' && message.content.includes('How many repositories')));
});
