import React, { useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useExecution } from '../contexts/ExecutionContext';

// Durable plan history. Plans are persisted server-side, so this list
// survives refreshes and reconnects. Resume is explicit and only offered for
// plans that still have work left (failed/blocked/crashed/cancelled).
//
// Presentation-only: this panel never executes work itself — it asks the
// execution context, which drives the authenticated socket resume path.
const Wrap = styled.section`
  background: var(--surface);
  border: 1px solid rgba(var(--primary-rgb), 0.14);
  border-radius: 12px;
  box-shadow: var(--shadow-lg);
  overflow: hidden;
  min-width: 0;
  max-width: 100%;
`;

const Header = styled.button`
  appearance: none;
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--foreground);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 10px;
  font-size: var(--text-small);
  font-weight: 600;
  cursor: pointer;
  text-align: left;

  &:hover { background: var(--surface-elevated); }
`;

const HeaderText = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Toggle = styled.span`
  color: var(--foreground-muted);
  font-size: var(--text-small);
`;

const List = styled.div`
  padding: 0 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 7px 8px;
  border-radius: 8px;
  background: var(--surface-elevated);
  border: 1px solid var(--border);
  min-width: 0;
`;

const RowMain = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const Title = styled.span`
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  overflow-wrap: anywhere;
`;

const Meta = styled.span`
  font-size: 10px;
  color: var(--foreground-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  overflow-wrap: anywhere;
`;

const ResumeButton = styled.button`
  appearance: none;
  flex-shrink: 0;
  border: 1px solid rgba(var(--primary-rgb), 0.35);
  background: rgba(var(--primary-rgb), 0.12);
  color: var(--foreground);
  font-size: 10px;
  font-weight: 600;
  border-radius: 7px;
  padding: 4px 8px;
  cursor: pointer;

  &:hover:not(:disabled) { background: rgba(var(--primary-rgb), 0.22); }
  &:disabled { opacity: 0.55; cursor: default; }
`;

const ScheduleButton = styled(ResumeButton)`
  border-color: rgba(255, 255, 255, 0.18);
  background: var(--surface-elevated);
`;

const ErrorText = styled.div`
  padding: 0 10px 8px;
  font-size: 10px;
  color: var(--destructive);
`;

const statusLabel = (status) => {
  switch (String(status || '').toUpperCase()) {
    case 'RUNNING': return 'running';
    case 'COMPLETED': return 'completed';
    case 'FAILED': return 'failed';
    case 'BLOCKED': return 'blocked';
    case 'CANCELLED': return 'cancelled';
    default: return 'planned';
  }
};

const TaskHistory = ({ allowSchedule }) => {
  const { plans = [], resumeExecution, executions = [] } = useExecution();
  const [expanded, setExpanded] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);
  const resumePending = useRef(false);

  const visible = useMemo(
    () => plans.filter((plan) => plan && plan.executionId),
    [plans]
  );

  const handleResume = async (plan) => {
    if (resumePending.current) return;
    resumePending.current = true;
    setBusyId(plan.executionId);
    setError(null);
    try {
      const result = await resumeExecution(plan);
      if (!result?.ok) setError(result?.error || 'Could not resume this task.');
    } finally {
      resumePending.current = false;
      setBusyId(null);
    }
  };

  return (
    <Wrap aria-label="Recent task history">
      <Header type="button" aria-expanded={expanded} onClick={() => setExpanded((prev) => !prev)}>
        <span aria-hidden="true">☰</span>
        <HeaderText>Recent tasks ({visible.length})</HeaderText>
        <Toggle>{expanded ? '▾' : '▸'}</Toggle>
      </Header>

      {expanded && (
        <List>
          {!visible.length && <Meta>No recent tasks.</Meta>}
          {visible.map((plan) => {
            const live = executions.find((execution) => execution.executionId === plan.executionId);
            const status = live?.status || plan.status;
            const isLive = ['PLANNED', 'RUNNING'].includes(live?.status);
            const canResume = plan.resumable === true && plan.stepCount > 0 && !isLive && status !== 'COMPLETED';
            const canSchedule = allowSchedule && plan.schedulable === true && plan.stepCount > 0 && status === 'COMPLETED';
            const stepSummary = plan.stepCount
              ? `${plan.succeeded || 0}/${plan.stepCount} steps`
              : 'no steps';
            return (
              <Row key={plan.executionId}>
                <RowMain>
                  <Title title={plan.title}>{plan.title || 'Autonomous plan'}</Title>
                  <Meta>
                    {statusLabel(status)} · {stepSummary}
                    {plan.resumeCount ? ` · resumed ${plan.resumeCount}×` : ''}
                    {plan.lastError ? ` · ${plan.lastError}` : ''}
                  </Meta>
                  {['FAILED', 'BLOCKED', 'CANCELLED'].includes(status) && !canResume && (
                    <Meta>{plan.scheduledJob ? 'Open its schedule to view run history.' : 'No resumable checkpoint. Start a new request in chat.'}</Meta>
                  )}
                </RowMain>
                {canResume && (
                  <ResumeButton
                    type="button"
                    disabled={busyId !== null}
                    title="Continue this plan without re-running completed steps"
                    onClick={() => handleResume(plan)}
                  >
                    {busyId === plan.executionId ? 'Resuming…' : 'Resume'}
                  </ResumeButton>
                )}
                {canSchedule && <ScheduleButton
                  type="button"
                  title="Schedule this plan as a durable job"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('arc:schedule-plan', {
                      detail: { executionId: plan.executionId }
                    }));
                  }}
                >
                  Schedule
                </ScheduleButton>}
              </Row>
            );
          })}
        </List>
      )}

      {error && <ErrorText role="alert">{error}</ErrorText>}
    </Wrap>
  );
};

export default TaskHistory;
