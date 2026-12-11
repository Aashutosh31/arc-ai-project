// Bounded tool-result evidence for persisted cards.
//
// A tool can return HTTP-200 JSON that is still a failure ("success: false").
// The streaming step status only describes execution, not the meaning of the
// result, so a weather lookup that found no data used to render a green
// "Succeeded" card while the reply correctly said no data came back.
//
// This module classifies the RESULT: success, no_results, or failed. Never
// copies provider payloads verbatim — only short, user-relevant fields.

const NO_RESULT_RE = /\b(no\s+(?:matching\s+)?(?:data|results?|release|article|forecast)|not\s+found|could(?:n't| not) find|unavailable|no\s+published)\b/i;
const RATE_LIMIT_RE = /\b(rate[\s-]?limit|too many requests|429)\b/i;
const TIMEOUT_RE = /\b(timeout|timed out|etimedout|aborted)\b/i;

const parseContent = (content) => {
  if (content == null) return null;
  if (typeof content === 'object') return content;
  if (typeof content !== 'string') return null;
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
};

const firstString = (value, max = 220) => {
  if (typeof value !== 'string') return '';
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

const summaryOf = (result) => {
  if (!result || typeof result !== 'object') return '';
  for (const key of ['summary', 'message', 'error', 'reason', 'detail']) {
    const text = firstString(result[key]);
    if (text) return text;
  }
  // Weather/time shaped results: expose a compact factual line, never the
  // whole payload.
  const parts = [];
  if (result.location) parts.push(firstString(result.location, 80));
  if (result.temperature) parts.push(firstString(String(result.temperature), 20));
  if (result.condition) parts.push(firstString(result.condition, 60));
  if (result.time) parts.push(firstString(String(result.time), 40));
  if (result.date) parts.push(firstString(String(result.date), 40));
  if (result.tag) parts.push(firstString(String(result.tag), 80));
  if (result.version) parts.push(firstString(String(result.version), 80));
  if (result.url) parts.push(firstString(String(result.url), 200));
  return parts.filter(Boolean).join(' · ').slice(0, 220);
};

/**
 * @param {string} toolName
 * @param {string|object|null} content tool result as persisted/provided
 * @returns {{success:boolean|null, status:'success'|'no_results'|'failed'|null,
 *            summary:string, source?:string, url?:string}}
 */
const classifyToolResult = (toolName, content) => {
  const result = parseContent(content);
  if (!result || typeof result !== 'object') {
    return { success: null, status: null, summary: '' };
  }
  const hay = `${result.message || ''} ${result.error || ''} ${result.summary || ''} ${result.reason || ''}`;
  const summary = summaryOf(result);

  if (result.success === false) {
    let status = 'failed';
    if (result.status === 'no_results' || NO_RESULT_RE.test(hay)) status = 'no_results';
    else if (RATE_LIMIT_RE.test(hay)) status = 'failed';
    else if (TIMEOUT_RE.test(hay)) status = 'failed';
    return {
      success: false,
      status,
      summary: summary || 'The tool did not return usable data.',
      source: firstString(result.source, 60) || undefined,
      url: firstString(result.url, 300) || undefined,
    };
  }

  if (result.success === true) {
    return {
      success: true,
      status: 'success',
      summary,
      source: firstString(result.source, 60) || undefined,
      url: firstString(result.url, 300) || undefined,
    };
  }

  // No explicit success flag: a populated result is still evidence of a real
  // call; empty/error-shaped output is not.
  if (hay && NO_RESULT_RE.test(hay)) {
    return { success: false, status: 'no_results', summary };
  }
  return { success: null, status: null, summary };
};

module.exports = { classifyToolResult };
