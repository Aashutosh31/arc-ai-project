const mongoose = require('mongoose');

// Attachments are stored as subdocuments. This MUST be an explicit subschema:
// inside an inline array-of-objects literal, a `type` key is the reserved
// SchemaType declaration, so `attachments: [{ type: String, url, ... }]` is
// interpreted as an array of STRINGS (everything else becomes ignored options)
// — every object attachment then fails with
// "Cast to [string] failed ... at path attachments.0". Declaring `type` as a
// real field on its own schema removes the collision.
const AttachmentSchema = new mongoose.Schema(
  {
    type: { type: String },
    url: String,
    mimeType: String,
    size: Number,
    // Client-supplied display name (documents) — previously stripped by the
    // schema, so plain filenames were lost between sessions (bug B-06).
    name: String,
  },
  { _id: false },
);

const MessageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true,
    index: true
  },
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', default: null, index: true },
  role: {
    type: String,
    enum: ['user', 'ai'],
    required: true
  },
  content: {
    type: String,
    required: true
  },
  attachments: [AttachmentSchema],
  toolCalls: [
    {
      toolName: String,
      input: mongoose.Schema.Types.Mixed,
      output: mongoose.Schema.Types.Mixed,
      status: {
        type: String,
        enum: ['pending', 'success', 'failed'],
        default: 'pending'
      }
    }
  ],
  provider: {
    type: String,
    default: null
  },
  model: {
    type: String,
    default: null
  },
  metadata: {
    turnStatus: { type: String, enum: ['pending', 'completed', 'failed', 'cancelled'], default: undefined },
    turnReplyId: { type: mongoose.Schema.Types.ObjectId, default: undefined },
    turnLeaseUntil: { type: Date, default: undefined },
    turnOutcome: { type: String, enum: ['completed', 'failed', 'cancelled'], default: undefined },
    tokens: {
      input: { type: Number, default: 0 },
      output: { type: Number, default: 0 }
    },
    streaming: {
      type: Boolean,
      default: false
    },
    interrupted: {
      type: Boolean,
      default: false
    },
    partial: {
      type: Boolean,
      default: false
    },
    state: {
      type: String,
      default: 'final'
    }
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

MessageSchema.index({ content: 'text' }, {
  weights: {
    content: 10
  },
  name: 'message_text_search'
});

// Index for conversation querying (legacy offset path: sort createdAt asc + skip)
MessageSchema.index({ conversationId: 1, createdAt: 1 });

// Index for cursor pagination (Stage 1): latest-page and `before` range scans
// sort on (createdAt desc, _id desc). Keeps the legacy index above intact
// until all skip/limit consumers are migrated and verified.
MessageSchema.index(
  { conversationId: 1, createdAt: -1, _id: -1 },
  { name: 'message_cursor_pagination' }
);

// Auto-update timestamp on save
MessageSchema.pre('save', function () {
  this.updatedAt = Date.now();
});

module.exports = mongoose.model('Message', MessageSchema);
