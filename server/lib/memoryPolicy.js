// Explicit "do not remember this" handling.
//
// The transcript is ALWAYS persisted (normal chat/history behavior). This
// policy only governs DURABLE recall writes: AIMemory records and the vector
// index used for retrieval. A user who says "don't save this to memory" must
// not later find that turn surfaced as a remembered fact.
//
// Deliberately conservative: only an explicit no-save instruction in the
// CURRENT user message suppresses durable writes. A turn that merely mentions
// saving ("how do I save a file?") is untouched.

const NO_SAVE_PATTERNS = [
  /\b(?:do\s+not|don't|dont|never)\s+(?:save|store|remember|memorize|memorise|keep|add|record)\b[^.!?\n]{0,80}\b(?:this|that|it|anything|this\s+(?:chat|conversation|turn|message)|to\s+(?:your\s+)?memory|in\s+(?:your\s+)?memory|for\s+later)\b/i,
  /\b(?:no\s+need|you\s+don't\s+need|you\s+do\s+not\s+need)\s+to\s+(?:save|store|remember|memorize|memorise|record)\b/i,
  /\b(?:keep|leave)\s+this\s+(?:off\s+the\s+record|private|out\s+of\s+(?:your\s+)?memory)\b/i,
  /\boff\s+the\s+record\b/i,
  /\b(?:don't|do\s+not|dont|never)\s+(?:bring|mention)\s+(?:this|that)\s+(?:up\s+)?(?:again|later)\b/i,
  /\b(?:no|no\s+lo)\s+(?:guardes|recuerdes|almacenes|memorices)\b/i,
];

const isExplicitNoSave = (text) => {
  const value = String(text || '').trim();
  if (!value) return false;
  return NO_SAVE_PATTERNS.some((re) => re.test(value));
};

// memoryLearningEnabled is the existing user preference. An explicit no-save
// instruction overrides it for this turn only; it never mutates the
// preference and never affects transcript persistence.
const shouldPersistDurableMemory = (text, memoryLearningEnabled = true) => {
  if (memoryLearningEnabled === false) return false;
  return !isExplicitNoSave(text);
};

module.exports = { isExplicitNoSave, shouldPersistDurableMemory };
