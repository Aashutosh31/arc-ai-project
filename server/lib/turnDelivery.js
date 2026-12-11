// Durable outcome of an accepted prompt; tool evidence stays on assistant.toolCalls.
class TurnDelivery {
  constructor({ Message, publish }) {
    this.Message = Message;
    this.publish = publish;
    this.userWrite = null;
    this.status = 'failed'; // completion must be explicitly confirmed
  }
  bind(write) { this.userWrite = write; }
  complete(toolCalls = []) {
    this.status = toolCalls.some(call => call.status === 'failed') ? 'failed' : 'completed';
  }
  async settle() {
    const user = await this.userWrite;
    if (!user?._id) return;
    const saved = await this.Message.findByIdAndUpdate(user._id,
      { $set: { 'metadata.turnStatus': this.status } }, { new: true });
    if (saved) this.publish(saved);
  }
}
module.exports = TurnDelivery;

// Bounded web-search evidence is stored in toolCalls, never appended to model text.
module.exports.searchEvidence = (raw) => {
  let result = raw;
  try { if (typeof result === 'string') result = JSON.parse(result); } catch { return null; }
  if (!result || typeof result !== 'object') return null;
  return {
    success: result.success === true,
    ...(['completed', 'no_results', 'timeout', 'rate_limit', 'provider_error', 'repository_required', 'cancelled'].includes(result.status) ? { status: result.status } : {}),
    ...(result.version ? { version: String(result.version).slice(0, 200) } : {}),
    ...(typeof result.url === 'string' && /^https:\/\/(github\.com|en\.wikipedia\.org)\//.test(result.url) ? { url: result.url.slice(0, 1000) } : {}),
    ...(result.title ? { title: String(result.title).slice(0, 300) } : {}),
    ...(result.source ? { source: String(result.source).slice(0, 120) } : {}),
    ...(result.summary ? { summary: String(result.summary).slice(0, 1000) } : {}),
    ...(result.success === false ? { error: 'Lookup did not complete successfully.' } : {}),
  };
};
