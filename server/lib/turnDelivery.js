const { SAFE_OWNER } = require('./publicGithubProfileIntent');
const { Types } = require('mongoose');

const LEASE_MS = 90_000;
const terminalOutcomes = new Set(['completed', 'failed', 'cancelled']);
const leaseDeadline = () => new Date(Date.now() + LEASE_MS);
const pendingTurn = user => ({ _id: user._id, conversationId: user.conversationId,
  workspaceId: user.workspaceId || null, role: 'user', 'metadata.turnStatus': 'pending' });

const updateOutcome = (Message, user, outcome) => Message.findOneAndUpdate(pendingTurn(user),
  { $set: { 'metadata.turnStatus': outcome }, $unset: { 'metadata.turnLeaseUntil': 1 } }, { returnDocument: 'after' });

async function writeReply(Message, user, fields, outcome) {
  const identity = { _id: user.metadata.turnReplyId, conversationId: user.conversationId,
    workspaceId: user.workspaceId || null, role: 'ai' };
  const metadata = { ...fields.metadata, ...(outcome ? { turnOutcome: outcome } : {}) };
  const filter = { ...identity, 'metadata.turnOutcome': { $exists: false } };
  const update = { $set: { ...fields, metadata } };
  const options = { returnDocument: 'after', runValidators: true };
  try {
    return await Message.findOneAndUpdate(filter, update, { ...options, upsert: true });
  } catch (error) {
    // The primary key arbitrates between the live writer and a recovering reader.
    if (error?.code !== 11000) throw error;
    const unfinished = await Message.findOneAndUpdate(filter, update, options);
    if (unfinished) return unfinished;
    const winner = await Message.findOne(identity).lean();
    if (!terminalOutcomes.has(winner?.metadata?.turnOutcome)) throw error;
    return outcome ? winner : null;
  }
}

// Durable outcome of an accepted prompt; tool evidence stays on assistant.toolCalls.
class TurnDelivery {
  constructor({ Message, publish }) {
    this.Message = Message;
    this.publish = publish;
    this.userWrite = null;
    this.status = 'failed'; // completion must be explicitly confirmed
    this.stopped = false;
    this.settlement = null;
    this.heartbeat = null;
  }
  static pendingMetadata() {
    return { streaming: false, turnStatus: 'pending', turnReplyId: new Types.ObjectId(), turnLeaseUntil: leaseDeadline() };
  }
  bind(write) {
    this.userWrite = write;
    this.heartbeat = setInterval(async () => {
      try {
        const user = await write;
        if (!this.settlement && user?.metadata?.turnReplyId) {
          await this.Message.updateOne(pendingTurn(user), { $set: { 'metadata.turnLeaseUntil': leaseDeadline() } });
        }
      } catch { /* An interrupted heartbeat expires naturally. */ }
    }, LEASE_MS / 3);
    this.heartbeat.unref();
  }
  async writeReply(fields, { draft = false } = {}) {
    const user = await this.userWrite;
    if (!user?.metadata?.turnReplyId) return null;
    const reply = await writeReply(this.Message, user, fields, draft ? null : this.status);
    if (!draft && reply) this.status = reply.metadata.turnOutcome;
    return reply;
  }
  complete(toolCalls = []) {
    // An explicit Stop is terminal: a late provider round that finishes after
    // the abort must not rewrite the user's intentional outcome.
    if (this.stopped) return;
    this.status = toolCalls.some(call => call.status === 'failed') ? 'failed' : 'completed';
  }
  // Explicit user Stop: an intentional terminal state, not a generic failure.
  // Late provider chunks are already gated client-side and the in-flight
  // request is aborted; this persists the truthful outcome across reloads.
  stop() {
    this.stopped = true;
    this.status = 'cancelled';
  }
  settle() {
    clearInterval(this.heartbeat);
    this.settlement ||= this.commitOutcome();
    return this.settlement;
  }
  async commitOutcome() {
    const user = await this.userWrite;
    if (!user?._id) return;
    const saved = await updateOutcome(this.Message, user, this.status);
    if (saved) this.publish(saved);
  }
}
module.exports = TurnDelivery;

// Called only after the history route verifies ownership and workspace scope.
// Lookup uses the reserved reply identity rather than chronology, so concurrent
// turns and cursor pages cannot associate an answer with the wrong prompt.
module.exports.recoverPendingTurns = async (Message, scope, now = new Date()) => {
  const users = await Message.find({ ...scope, role: 'user', 'metadata.turnStatus': 'pending',
    'metadata.turnReplyId': { $exists: true } }).select('conversationId workspaceId metadata').lean();
  if (!users.length) return;
  const replies = await Message.find({ ...scope, _id: { $in: users.map(user => user.metadata.turnReplyId) },
    role: 'ai', 'metadata.turnOutcome': { $exists: true } }).select('workspaceId metadata.turnOutcome').lean();
  const known = new Map(replies.map(reply => [String(reply._id), reply]));

  for (const user of users) {
    const reply = known.get(String(user.metadata.turnReplyId));
    if (reply && String(reply.workspaceId || '') === String(user.workspaceId || '')) {
      await updateOutcome(Message, user, reply.metadata.turnOutcome);
    } else if (user.metadata.turnLeaseUntil <= now) {
      const stillExpired = await Message.findOne({ ...pendingTurn(user), 'metadata.turnLeaseUntil': { $lte: now } }).select('_id').lean();
      if (!stillExpired) continue;
      const recovered = await writeReply(Message, user, { content: 'This response was interrupted before it could be saved. Please try again.',
        metadata: { streaming: false, state: 'failed' } }, 'failed');
      await updateOutcome(Message, user, recovered.metadata.turnOutcome);
    }
  }
};

// Bounded web-search evidence is stored in toolCalls, never appended to model text.
module.exports.searchEvidence = (raw) => {
  let result = raw;
  try { if (typeof result === 'string') result = JSON.parse(result); } catch { return null; }
  if (!result || typeof result !== 'object') return null;
  return {
    success: result.success === true,
    ...(result.resource === 'profile' && result.provider === 'github-public' &&
      typeof result.owner === 'string' && SAFE_OWNER.test(result.owner)
      ? { resource: 'profile', provider: 'github-public', owner: result.owner } : {}),
    ...(['completed', 'no_results', 'timeout', 'rate_limit', 'provider_error', 'repository_required', 'cancelled', 'invalid_profile', 'blocked'].includes(result.status) ? { status: result.status } : {}),
    ...(result.title ? { title: String(result.title).slice(0, 300) } : {}),
    ...(result.source ? { source: String(result.source).slice(0, 120) } : {}),
    ...(result.version ? { version: String(result.version).slice(0, 120) } : {}),
    ...(result.url && /^https:\/\/github\.com\//.test(String(result.url)) ? { url: String(result.url).slice(0, 500) } : {}),
    ...(result.profile && typeof result.profile === 'object' ? { profile: { login: String(result.profile.login || '').slice(0, 39), name: String(result.profile.name || '').slice(0, 120), bio: String(result.profile.bio || '').slice(0, 500), publicRepos: Number.isSafeInteger(result.profile.publicRepos) ? result.profile.publicRepos : null, followers: Number.isSafeInteger(result.profile.followers) ? result.profile.followers : null, following: Number.isSafeInteger(result.profile.following) ? result.profile.following : null, createdAt: result.profile.createdAt || null } } : {}),
    ...(result.summary ? { summary: String(result.summary).slice(0, 1000) } : {}),
    ...(result.success === false ? { error: 'Lookup did not complete successfully.' } : {}),
  };
};
