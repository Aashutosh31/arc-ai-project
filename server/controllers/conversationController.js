const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const mongoose = require('mongoose');
const { getActor, isGuestActor } = require('../lib/actor');
const { findOwnedConversation,
  isConversationOwned,
  updateOwnedConversation,
} = require('../lib/conversationAccess');
const { emitMessageAppended } = require('../lib/messageFanout');
const { recoverPendingTurns } = require('../lib/turnDelivery');
const WorkspaceRuntimeManager = require('../services/WorkspaceRuntimeManager');

const workspaceRuntime = new WorkspaceRuntimeManager({ logger: console });

// Request identity comes from the canonical actor (server/lib/actor.js), never
// from provider-specific fields. Guests own no workspaces, so any workspace
// filter they send can only be stale — it is ignored (treated as null) so
// guest conversations stay visible instead of 404ing on a foreign workspace.
const getRequestContext = (req) => {
  const actor = getActor(req);
  const rawWorkspaceId = req.query?.workspaceId || req.body?.workspaceId || null;
  return {
    actor,
    userId: actor?.id || null,
    workspaceId: actor && isGuestActor(actor) ? null : rawWorkspaceId
  };
};

const isValidObjectId = (value) => mongoose.Types.ObjectId.isValid(String(value || ''));

// Ownership lookup lives in server/lib/conversationAccess.js — ONE authoritative
// resolver shared with the Socket.IO AI path (server/index.js → AIService).
// The REST layer is the reference consumer, not a second implementation: a
// workspace-scoped miss may recover an owned legacy conversation without a
// workspace, but never one assigned to another workspace. Cross-actor and
// wrong-workspace access return the same not-found response.

const rejectInvalidWorkspace = (res, workspaceId) => {
  if (workspaceId && !isValidObjectId(workspaceId)) {
    res.status(400).json({ error: 'Invalid workspace ID.', code: 'INVALID_WORKSPACE_ID' });
    return true;
  }
  return false;
};

// Get all conversations for a user
exports.getConversations = async (req, res) => {
  try {
    const { userId, workspaceId } = getRequestContext(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    if (rejectInvalidWorkspace(res, workspaceId)) return;

    const query = { userId, archived: false };
    if (workspaceId) query.workspaceId = workspaceId;

    const conversations = await Conversation.find(query)
      .sort({ updatedAt: -1 })
      .select('_id title titleRevision workspaceId createdAt updatedAt lastMessage pinned messageCount')
      .lean();

    res.json(conversations);
  } catch (err) {
    console.error('Error fetching conversations:', err);
    res.status(500).json({ error: 'Failed to fetch conversations', code: 'SERVER_ERROR' });
  }
};

// Create a new conversation
exports.createConversation = async (req, res) => {
  try {
    const { actor, userId, workspaceId: requestedWorkspaceId } = getRequestContext(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    if (rejectInvalidWorkspace(res, requestedWorkspaceId)) return;

    const { title = 'New Conversation' } = req.body;

    // Users always get a resolved workspace so later workspace-filtered reads
    // match what was stored (same as the Socket/AI path). Guests stay null.
    let workspaceId = requestedWorkspaceId;
    if (actor && !isGuestActor(actor)) {
      try {
        const resolved = await workspaceRuntime.resolveWorkspace({ userId, workspaceId: requestedWorkspaceId });
        workspaceId = resolved?._id || null;
      } catch (resolveErr) {
        console.warn('[Conversations] workspace auto-resolve failed, storing without workspace:', resolveErr?.message || resolveErr);
        workspaceId = null;
      }
    }

    const conversation = new Conversation({
      userId,
      workspaceId,
      title,
      titleSource: title === 'New Conversation' ? 'auto' : 'manual'
    });

    await conversation.save();
    res.status(201).json(conversation);
  } catch (err) {
    console.error('Error creating conversation:', err);
    res.status(500).json({ error: 'Failed to create conversation', code: 'SERVER_ERROR' });
  }
};

// Get a specific conversation with all messages
exports.getConversation = async (req, res) => {
  try {
    const { userId, workspaceId } = getRequestContext(req);
    const { conversationId } = req.params;

    if (!userId) return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    if (rejectInvalidWorkspace(res, workspaceId)) return;

    const conversation = await findOwnedConversation(userId, conversationId, workspaceId);

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found', code: 'CONVERSATION_NOT_FOUND' });
    }

    const msgQuery = { conversationId };
    if (workspaceId) msgQuery.workspaceId = workspaceId;

    await recoverPendingTurns(Message, msgQuery);

    const messages = await Message.find(msgQuery)
      .sort({ createdAt: 1 })
      .lean();

    res.json({
      conversation,
      messages
    });
  } catch (err) {
    console.error('Error fetching conversation:', err);
    res.status(500).json({ error: 'Failed to fetch conversation', code: 'SERVER_ERROR' });
  }
};

// Get paginated messages for a conversation
//
// Two paths (Stage 1):
//  - Legacy offset path (no `before`): byte-identical behavior —
//    sort createdAt asc + skip/limit, {messages, total, hasMore}.
//  - Cursor path (`before=<messageId>`): returns up to `limit` messages
//    strictly older than the cursor message, ascending within the page,
//    plus `page: {nextBefore, hasMore}`. `skip` is ignored when `before`
//    is present. No filtering on streaming/interrupted/state — every
//    persisted message is returned verbatim (data integrity first).
exports.getMessages = async (req, res) => {
  try {
    const { userId, workspaceId } = getRequestContext(req);
    const { conversationId } = req.params;
    const limitNum = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 500);
    const skipNum = Math.max(parseInt(req.query.skip, 10) || 0, 0);
    const beforeRaw = typeof req.query.before === 'string' ? req.query.before.trim() : '';

    if (!userId) return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    if (rejectInvalidWorkspace(res, workspaceId)) return;

    // Verify the actor owns this conversation (with workspace fallback)
    const conversation = await findOwnedConversation(userId, conversationId, workspaceId);

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found', code: 'CONVERSATION_NOT_FOUND' });
    }

    const msgQuery = { conversationId };
    if (workspaceId) msgQuery.workspaceId = workspaceId;

    // Cursor path: page strictly older than the cursor message.
    if (beforeRaw) {
      if (!isValidObjectId(beforeRaw)) {
        return res.status(400).json({ error: 'Invalid cursor.', code: 'INVALID_CURSOR' });
      }
      // Cursor is scoped to this conversation: a cursor from another
      // conversation (or a deleted message) must not leak/return data.
      const cursorDoc = await Message.findOne({ ...msgQuery, _id: beforeRaw }).lean();
      if (!cursorDoc) {
        return res.status(404).json({ error: 'Cursor message not found.', code: 'CURSOR_NOT_FOUND' });
      }
      await recoverPendingTurns(Message, msgQuery);

      // Cursor page: default 40, clamp 1-100. Independent of the legacy
      // limit clamp above so existing callers are unaffected.
      const cursorLimit = Math.min(Math.max(parseInt(req.query.limit, 10) || 40, 1), 100);

      const rangeQuery = {
        ...msgQuery,
        $or: [
          { createdAt: { $lt: cursorDoc.createdAt } },
          { createdAt: cursorDoc.createdAt, _id: { $lt: cursorDoc._id } }
        ]
      };

      // Newest-first scan (served by message_cursor_pagination), limit+1
      // probe to determine hasMore without an extra range count. Response
      // order stays ascending to match the legacy path.
      const [probed, total] = await Promise.all([
        Message.find(rangeQuery)
          .sort({ createdAt: -1, _id: -1 })
          .limit(cursorLimit + 1)
          .lean(),
        Message.countDocuments(msgQuery)
      ]);

      const hasMore = probed.length > cursorLimit;
      const pageDocs = (hasMore ? probed.slice(0, cursorLimit) : probed).reverse();

      return res.json({
        messages: pageDocs,
        total,
        hasMore,
        page: {
          nextBefore: pageDocs.length > 0 ? String(pageDocs[0]._id) : null,
          hasMore
        }
      });
    }

    await recoverPendingTurns(Message, msgQuery);
    const messages = await Message.find(msgQuery)
      .sort({ createdAt: 1 })
      .skip(skipNum)
      .limit(limitNum)
      .lean();

    const total = await Message.countDocuments(msgQuery);

    res.json({
      messages,
      total,
      hasMore: skipNum + limitNum < total
    });
  } catch (err) {
    console.error('Error fetching messages:', err);
    res.status(500).json({ error: 'Failed to fetch messages', code: 'SERVER_ERROR' });
  }
};

// Update conversation (title, pinned status)
exports.updateConversation = async (req, res) => {
  try {
    const { userId, workspaceId } = getRequestContext(req);
    const { conversationId } = req.params;
    const { title, pinned } = req.body;

    if (!userId) return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    if (rejectInvalidWorkspace(res, workspaceId)) return;

    const conversation = await findOwnedConversation(userId, conversationId, workspaceId);

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found', code: 'CONVERSATION_NOT_FOUND' });
    }

    const changes = {};
    if (typeof title === 'string') {
      changes.title = title.trim().slice(0, 100) || 'New Conversation';
      changes.titleSource = 'manual';
    }
    if (typeof pinned === 'boolean') changes.pinned = pinned;
    const updated = await Conversation.findOneAndUpdate(
      { _id: conversation._id, userId, workspaceId: conversation.workspaceId || null },
      { $set: changes, ...(typeof title === 'string' ? { $inc: { titleRevision: 1 } } : {}) },
      { new: true });
    if (typeof title === 'string') require('../lib/conversationTitle').notify(updated);
    res.json(updated);
  } catch (err) {
    console.error('Error updating conversation:', err);
    res.status(500).json({ error: 'Failed to update conversation', code: 'SERVER_ERROR' });
  }
};

// Delete/archive a conversation
exports.deleteConversation = async (req, res) => {
  try {
    const { userId, workspaceId } = getRequestContext(req);
    const { conversationId } = req.params;

    if (!userId) return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    if (rejectInvalidWorkspace(res, workspaceId)) return;

    const conversation = await findOwnedConversation(userId, conversationId, workspaceId);

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found', code: 'CONVERSATION_NOT_FOUND' });
    }

    // Soft delete (archive)
    conversation.archived = true;
    await conversation.save();

    res.json({ success: true, message: 'Conversation archived' });
  } catch (err) {
    console.error('Error deleting conversation:', err);
    res.status(500).json({ error: 'Failed to delete conversation', code: 'SERVER_ERROR' });
  }
};

// Add a message to a conversation (used by AIService). Owner-scoped: the
// conversation update can only land on a conversation the actor owns.
exports.addMessage = async (userId, conversationId, role, content, metadata = {}, workspaceId = null) => {
  try {
    const owned = await findOwnedConversation(userId, conversationId, workspaceId);
    if (!owned) throw new Error('Conversation not found');
    const message = new Message({
      conversationId: owned._id,
      workspaceId: owned.workspaceId || null,
      role,
      content,
      provider: metadata.provider || null,
      model: metadata.model || null,
      metadata: {
        tokens: metadata.tokens || { input: 0, output: 0 },
        streaming: metadata.streaming || false,
        interrupted: metadata.interrupted || false
      },
      attachments: metadata.attachments || [],
      toolCalls: metadata.toolCalls || []
    });

    await message.save();
    if (role === 'user') await exports.generateConversationTitle(userId, conversationId);

    // Sync Phase A ([planning 05]): durable messages from the REST primitive
    // fan out to the actor's other devices too (no origin socket to exclude).
    emitMessageAppended(String(userId), conversationId, message, null);

    // Update conversation's lastMessage and messageCount (owner-scoped)
    await updateOwnedConversation(userId, conversationId, {
      lastMessage: {
        content: content.substring(0, 100),
        role,
        timestamp: new Date()
      },
      $inc: { messageCount: 1 }
    });

    return message;
  } catch (err) {
    console.error('Error adding message:', err);
    throw err;
  }
};

// Persist a fallback on acceptance; bounded enrichment cannot overwrite a rename.
exports.generateConversationTitle = require('../lib/conversationTitle').initialize;
