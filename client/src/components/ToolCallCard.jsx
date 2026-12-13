import React, { memo } from 'react';
import styled from 'styled-components';

const MAX_DETAIL = 4000;

const asRecord = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : null;

const pretty = (value) => {
  if (value === null || value === undefined) return '—';
  try {
    const json = JSON.stringify(value, null, 2);
    if (!json) return String(value);
    return json.length > MAX_DETAIL ? `${json.slice(0, MAX_DETAIL)}\n…` : json;
  } catch {
    return String(value);
  }
};

/** Display name for a tool id: `create_calendar_event` → `Create calendar event`. */
const toolTitle = (name) => {
  const cleaned = String(name || 'tool')
    .replace(/[_.]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'Tool';
};

const hasResult = (output) => {
  if (output === null || output === undefined) return false;
  const record = asRecord(output);
  if (record) {
    if (record.summarized === true) return false;
    return Object.keys(record).length > 0;
  }
  if (Array.isArray(output)) return output.length > 0;
  return String(output).trim().length > 0;
};

// Use explicit tool evidence before the execution status. An HTTP success
// can still carry a rate limit or no results in the recorded tool outcome.
const RESULT_STATUS = new Map([
  ['rate_limit', ['Rate limited', 'var(--tool-warning)']],
  ['rate_limited', ['Rate limited', 'var(--tool-warning)']],
  ['cached', ['Cached results', 'var(--tool-warning)']],
  ['location_required', ['City required', 'var(--foreground-muted)']],
  ['timeout', ['Timed out', 'var(--tool-warning)']],
  ['no_results', ['No results', 'var(--foreground-muted)']],
  ['cancelled', ['Cancelled', 'var(--foreground-muted)']],
  ['provider_error', ['Provider error', 'var(--tool-error)']],
  ['failed', ['Failed', 'var(--tool-error)']],
  ['blocked', ['Blocked', 'var(--tool-warning)']],
]);

const CALL_STATUS = new Map([
  ['pending', ['Pending', 'var(--foreground-muted)']],
  ['success', ['Succeeded', 'var(--tool-success)']],
  ['failed', RESULT_STATUS.get('failed')],
  ['no_results', RESULT_STATUS.get('no_results')],
  ['cancelled', RESULT_STATUS.get('cancelled')],
]);

const getStatus = (call, output) => {
  const outcome = RESULT_STATUS.get(output?.status);
  if (outcome) return outcome;
  if (output?.success === false) return CALL_STATUS.get('failed');
  if (output?.success === true || ['completed', 'success'].includes(output?.status)) {
    return CALL_STATUS.get('success');
  }
  return CALL_STATUS.get(call?.status) || [];
};

const getSourceUrl = (value) => {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
};

const List = styled.div`
  display: grid;
  margin: 0 0 12px;
  color: var(--foreground);
`;

const Card = styled.details`
  border-bottom: 1px solid var(--border);
  &:first-child { border-top: 1px solid var(--border); }
`;

const Header = styled.summary`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 6px 8px;
  cursor: pointer;
  list-style: none;
  font-size: 13px;
  line-height: 1.4;
  overflow-wrap: anywhere;

  &::-webkit-details-marker { display: none; }
  &:hover { background: var(--surface); }
  &:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: -2px; }
  [open] > & svg { transform: rotate(90deg); }
`;

const SourceName = styled.span`
  font-weight: 650;
`;

const Status = styled.span`
  color: ${({ $tone }) => $tone};
`;

const Chevron = styled.svg`
  flex: none;
  margin-inline-start: auto;
  color: var(--foreground-subtle);
`;

const Details = styled.div`
  display: grid;
  gap: 7px;
  padding: 4px 8px 14px;
  min-width: 0;
  color: var(--foreground-muted);
  font-size: 13px;
  overflow-wrap: anywhere;

  a {
    width: fit-content;
    color: var(--accent-soft);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`;

const DetailLabel = styled.span`
  color: var(--foreground-subtle);
  font-size: 12px;
  font-weight: 600;
`;

const Code = styled.pre`
  margin: 0;
  padding: 8px;
  background: var(--surface);
  border-radius: var(--radius-sm);
  color: var(--foreground);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 220px;
  overflow: auto;
`;

const ToolCallCard = memo(({ call }) => {
  const output = asRecord(call?.output);
  const name = toolTitle(call?.toolName);
  const source = typeof output?.source === 'string' ? output.source.trim() : '';
  const label = source || (output?.provider === 'github-public' ? 'GitHub' : name);
  const [status, tone] = getStatus(call, output);
  const sourceUrl = getSourceUrl(output?.url);
  const hasDetails = hasResult(call?.output);
  const title = typeof output?.title === 'string' ? output.title : '';
  const summary = typeof output?.summary === 'string' ? output.summary : output?.error;
  const extra = output && Object.fromEntries(Object.entries(output).filter(([key]) =>
    !['source', 'provider', 'status', 'success', 'title', 'summary', 'url', 'error'].includes(key)));

  return (
    <Card>
      <Header>
        <SourceName>{label}</SourceName>
        {status && <><span aria-hidden="true">·</span><Status $tone={tone}>{status}</Status></>}
        <Chevron width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path d="m6 4 4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </Chevron>
      </Header>
      <Details>
        {label !== name && <DetailLabel>{name}</DetailLabel>}
        {title && <strong>{title}</strong>}
        {typeof summary === 'string' && summary && <p>{summary}</p>}
        {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer">Open source <span aria-hidden="true">↗</span></a>}
        {hasDetails && (!extra || Object.keys(extra).length > 0) && <Code>{pretty(extra || call.output)}</Code>}
        {!hasDetails && call?.status !== 'pending' && <p>No result details available.</p>}
        {call?.input != null && (
          <>
            <DetailLabel>Arguments</DetailLabel>
            <Code>{pretty(call.input)}</Code>
          </>
        )}
      </Details>
    </Card>
  );
});

ToolCallCard.displayName = 'ToolCallCard';

export const ToolCallList = memo(({ calls }) => {
  if (!Array.isArray(calls) || calls.length === 0) return null;
  return (
    <List>
      {calls.map((call, index) => (
        <ToolCallCard key={`${call?.toolName || 'tool'}-${index}`} call={call} />
      ))}
    </List>
  );
});

ToolCallList.displayName = 'ToolCallList';

export default ToolCallList;
