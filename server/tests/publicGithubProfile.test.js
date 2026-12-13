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
  assert.deepEqual(detectPublicReleaseIntent('Latest release at https://github.com/microsoft/vscode'), releaseIntent);
  assert.equal(detectPublicReleaseIntent('Latest information about https://github.com/octocat'), null);
  assert.equal(detectPublicReleaseIntent('Latest GitHub release at https://example.invalid/microsoft/vscode'), null);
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

for (const status of [200, 404, 429]) {
  test(`profile and existing-result bio turns use one GitHub fetch (HTTP ${status})`, async (t) => {
    const AIService = require('../services/AIService');
    const User = require('../models/User');
    const Message = require('../models/Message');
    const Conversation = require('../models/Conversation');
    const TaskExecutor = require('../services/TaskExecutor');
    const events = [];
    const socket = { id: 'profile-fixture', emit: (...args) => events.push(args), on() {}, off() {}, isInterrupted: false };
    let fetches = 0;
    let synthesisAttempts = 0;
    const actor = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const thread = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const savedMessages = [];
    const query = (value) => ({ select() { return this; }, sort() { return this; }, limit() { return this; },
      lean: async () => value, then(resolve) { return Promise.resolve(value).then(resolve); } });
    t.mock.method(require('../models/AIMemory'), 'find', () => query([]));
    t.mock.method(require('../models/UserFact'), 'find', () => query([]));
    t.mock.method(require('../services/WorkspaceContextManager'), 'getActiveContext', async () => ({ items: [] }));
    t.mock.method(Message, 'find', () => query([]));
    t.mock.method(User, 'findOneAndUpdate', async () => ({ creditsRemaining: 10 }));
    t.mock.method(User, 'findById', () => query({ preferences: { memoryLearningEnabled: false } }));
    t.mock.method(Conversation, 'findOne', filter => query(filter.userId === actor && String(filter._id) === thread ? { _id: thread } : null));
    t.mock.method(Conversation, 'findOneAndUpdate', async () => null);
    t.mock.method(Message, 'create', async doc => {
      const saved = { ...doc, _id: String(savedMessages.length + 1) };
      savedMessages.push(saved);
      return saved;
    });
    t.mock.method(Message, 'findByIdAndUpdate', async () => null);
    t.mock.method(Message, 'findOneAndUpdate', async (filter, update, options) => {
      if (filter.role === 'ai') {
        let reply = savedMessages.find(doc => String(doc._id) === String(filter._id));
        if (!reply && options.upsert) {
          reply = { _id: filter._id, role: 'ai', conversationId: filter.conversationId, workspaceId: filter.workspaceId };
          savedMessages.push(reply);
        }
        return reply && Object.assign(reply, update.$set);
      }
      const saved = savedMessages.find(doc => doc._id === filter._id && doc.role === filter.role
        && doc.metadata?.turnStatus === filter['metadata.turnStatus']);
      if (!saved) return null;
      saved.metadata.turnStatus = update.$set['metadata.turnStatus'];
      return saved;
    });
    t.mock.method(Message, 'findOne', filter => {
      assert.equal(String(filter.conversationId), thread);
      assert.equal(filter.toolCalls.$elemMatch['output.resource'], 'profile');
      return query(savedMessages.find(doc => doc.toolCalls?.some(call => call.output.resource === 'profile')));
    });
    t.mock.method(require('../controllers/conversationController'), 'generateConversationTitle', async () => {});
    t.mock.method(AIService, 'loadRecentTurns', async () => []);
    t.mock.method(AIService, 'refreshWorkingStateFromResults', async () => {});
    t.mock.method(AIService.workspaceRuntime, 'resolveWorkspace', async () => null);
    t.mock.method(AIService.llmRouter, 'generate', async () => {
      synthesisAttempts++;
      throw Object.assign(new Error('Fixture synthesis provider timed out'), { name: 'TimeoutError' });
    });
    t.mock.method(TaskExecutor, 'executeTool', async (name, args) => {
      assert.equal(name, 'webSearch');
      return webSearch.execute(args, {
        fetcher: async url => {
          fetches++;
          assert.equal(url, 'https://api.github.com/users/octocat');
          return response({ type: 'User', login: 'octocat', bio: 'Fixture bio' }, status);
        },
      });
    });

    const first = await AIService.processQuery(actor, 'Look up the latest information about https://github.com/octocat', socket, null, null, thread);
    const second = await AIService.processQuery(actor, 'What bio did that profile show? Use only the existing result', { ...socket, id: 'reconnected' }, null, null, thread);
    const named = await AIService.processQuery(actor, 'What bio did the GitHub profile for @octocat show? Use only the existing result', socket, null, null, thread);
    assert.equal(named, second);
    const reuse = await AIService.processQuery(actor, 'Reuse the existing result for https://github.com/octocat', socket, null, null, thread);
    assert.equal(reuse, first);
    assert.equal(fetches, 1);
    assert.equal(synthesisAttempts, 0, 'profile replies remain available without model synthesis');
    const saved = savedMessages.find(doc => doc.toolCalls?.length)?.toolCalls[0].output;
    assert.equal(saved.owner, 'octocat');
    if (status === 429) {
      assert.equal(saved.status, 'rate_limit');
      assert.equal(saved.url, undefined);
      assert.match(first, /rate-limited.*couldn’t verify.*formed from the supplied username.*unverified: https:\/\/github\.com\/octocat/s);
      assert.match(second, /I couldn’t verify the bio/);
      assert.doesNotMatch(second, /username|no bio/i);
    } else if (status === 404) {
      assert.equal(saved.status, 'no_results');
      assert.match(first, /I couldn’t verify the profile/);
      assert.match(second, /I couldn’t verify the bio/);
    } else {
      assert.equal(saved.profile.bio, 'Fixture bio');
      assert.match(first, /I verified.*Fixture bio/s);
      assert.match(second, /Fixture bio/);

      events.length = 0;
      const failure = await AIService.processQuery(actor, 'Hello there', { ...socket, id: 'reconnected' }, null, null, thread);
      assert.equal(failure, 'Error');
      assert.ok(synthesisAttempts > 0, 'actually exercises provider failure');
      assert.equal(events.filter(([event]) => event === 'ai:assistant:finalized').length, 1);
      assert.equal(events.filter(([event]) => event === 'bot_error').length, 0);
      assert.equal(savedMessages.at(-2).metadata.turnStatus, 'failed');
      assert.match(savedMessages.at(-1).content, /timed out/i);
    }
  });
}
