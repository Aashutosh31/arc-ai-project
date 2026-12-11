// Deterministic local time/date intent.
//
// getTime is a native tool and is offered for time questions, but a provider
// can still answer "I don't have access to real-time data" without calling it.
// For a pure clock/date question the server already knows the answer, so route
// it through the real tool (one call, persisted evidence) instead of trusting
// model recall.

const TIME_RE = /\b(?:what(?:'s| is)?\s+the\s+time|what\s+time\s+is\s+it|current\s+time|time\s+right\s+now|tell\s+me\s+the\s+time|got\s+the\s+time)\b/i;
const DATE_RE = /\b(?:what(?:'s| is)?\s+(?:today'?s\s+)?date|what\s+day\s+is\s+(?:it|today)|today'?s\s+date|current\s+date|what(?:'s| is)?\s+the\s+date\s+today)\b/i;

// Other actions ride on a time mention ("remind me at 5", "schedule a
// meeting tomorrow", "weather today"); those must keep their own path.
const OTHER_INTENT_RE = /\b(?:remind|reminder|schedule|meeting|appointment|calendar|weather|forecast|temperature|news|release|version|github|email|whatsapp|message|play|search|find|open|scrape|research)\b/i;
// "what time is it in New Delhi" is a timezone question, not the server's
// local clock; leave it to the model rather than answering with the wrong time.
const OTHER_PLACE_RE = /\b(?:in|for)\s+[A-Z][a-z]+/;

const detectLocalTimeIntent = (text) => {
  const value = String(text || '').trim();
  if (!value || value.length > 160) return false;
  if (!TIME_RE.test(value) && !DATE_RE.test(value)) return false;
  if (OTHER_INTENT_RE.test(value)) return false;
  if (OTHER_PLACE_RE.test(value)) return false;
  return true;
};

module.exports = { detectLocalTimeIntent };
