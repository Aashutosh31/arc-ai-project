const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const LLMRouter = require('./llm/LLMRouter');

const fallback = text => String(text || '').replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ').trim().split(' ').slice(0, 7).join(' ').slice(0, 80) || 'Attachment conversation';
const notify = conversation => {
  if (!conversation) return;
  const payload = { conversationId: String(conversation._id), title: conversation.title,
    titleRevision: conversation.titleRevision || 0,
    workspaceId: conversation.workspaceId ? String(conversation.workspaceId) : null };
  global.connectedSockets?.get(String(conversation.userId))?.forEach(socket => {
    try { socket.emit('ai:conversation:title', payload); } catch { /* reconnect hydrates from DB */ }
  });
};

async function enrich(conversation, seed, { generate = request => new LLMRouter().generate(request), timeoutMs = 5000 } = {}) {
  const abort = new AbortController();
  let timer;
  try {
    const result = await Promise.race([
      generate({ preferredProvider: 'groq', stream: false, temperature: 0.2, maxTokens: 24,
        signal: abort.signal, systemPrompt: 'Return only a concise conversation title, at most seven words.',
        messages: [{ role: 'user', content: seed.slice(0, 220) }], tools: [] }),
      new Promise((_, reject) => { timer = setTimeout(() => { abort.abort(); reject(new Error('timeout')); }, timeoutMs); })
    ]);
    const title = String(result?.text || '').replace(/[\r\n]/g, ' ').replace(/^["'`]+|["'`]+$/g, '').trim();
    if (title.length < 3 || title.length > 100 || title === 'New Conversation') return;
    const updated = await Conversation.findOneAndUpdate({ _id: conversation._id, userId: conversation.userId,
      workspaceId: conversation.workspaceId || null, titleSource: 'auto', title: conversation.title,
      titleRevision: conversation.titleRevision },
    { $set: { title }, $inc: { titleRevision: 1 } }, { new: true });
    notify(updated);
  } catch { console.warn('[ConversationTitle] enrichment unavailable; persisted fallback retained'); }
  finally { clearTimeout(timer); }
}

async function initialize(userId, conversationId) {
  try {
    const owned = await Conversation.findOne({ _id: conversationId, userId, title: 'New Conversation', titleSource: { $ne: 'manual' } });
    if (!owned) return;
    const first = await Message.findOne({ conversationId: owned._id, role: 'user' }).sort({ createdAt: 1, _id: 1 }).lean();
    if (!first) return;
    const seed = String(first.content || 'Attachment conversation');
    const updated = await Conversation.findOneAndUpdate({ _id: owned._id, userId,
      workspaceId: owned.workspaceId || null, title: 'New Conversation', titleSource: { $ne: 'manual' } },
    { $set: { title: fallback(seed), titleSource: 'auto' }, $inc: { titleRevision: 1 } }, { new: true });
    if (!updated) return;
    notify(updated);
    setImmediate(() => { void enrich(updated, seed); });
  } catch { console.warn('[ConversationTitle] initial title persistence failed'); }
}
module.exports = { initialize, enrich, fallback, notify };
