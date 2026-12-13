import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { SocketContext } from '../contexts/SocketContext';
import { useExecution } from '../contexts/ExecutionContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import {
  cancelJob,
  createJob,
  draftJob,
  listJobs,
  listRuns,
  markNotificationsRead,
  pauseJob,
  resumeJob,
  runJobNow,
  updateJob
} from '../lib/jobsApi';

// JARVIS Phase 4 — scheduled jobs (proactive autonomy).
//
// A job is a durable definition separate from chat and from a single plan
// run. This panel is presentation + explicit user intent only: the server
// owns scheduling, the permission scope, and execution. Anything above
// read/reversible is deliberately not schedulable in this slice, so the UI
// never implies an unattended external side effect.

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

const Count = styled.span`
  font-size: 10px;
  font-weight: 700;
  color: var(--background);
  background: var(--primary-hex);
  border-radius: 999px;
  padding: 1px 6px;
`;

const Toggle = styled.span`
  color: var(--foreground-muted);
  font-size: var(--text-small);
`;

const Body = styled.div`
  padding: 0 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const Notice = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 8px;
  border-radius: 8px;
  border: 1px solid rgba(var(--primary-rgb), 0.22);
  background: rgba(var(--primary-rgb), 0.08);
  font-size: 10px;
  color: var(--foreground-muted);
`;

const NoticeText = styled.span`
  flex: 1;
  min-width: 0;
`;

const SmallButton = styled.button`
  appearance: none;
  border: 1px solid rgba(var(--primary-rgb), 0.35);
  background: rgba(var(--primary-rgb), 0.12);
  color: var(--foreground);
  font-size: 10px;
  font-weight: 600;
  border-radius: 7px;
  padding: 7px 8px;
  min-height: 36px;
  cursor: pointer;
  max-width: 100%;
  overflow-wrap: anywhere;

  &:hover:not(:disabled) { background: rgba(var(--primary-rgb), 0.22); }
  &:disabled { opacity: 0.55; cursor: default; }
`;

const ActionRow = styled.div`
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
`;

const JobRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px;
  border-radius: 8px;
  background: var(--surface-elevated);
  border: 1px solid var(--border);
  min-width: 0;
`;

const JobTop = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`;

const JobMain = styled.div`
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
  white-space: nowrap;
`;

const Meta = styled.span`
  font-size: 10px;
  color: var(--foreground-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Badge = styled.span`
  flex-shrink: 0;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  border-radius: 999px;
  padding: 2px 6px;
  color: ${({ $tone }) => $tone};
  border: 1px solid ${({ $tone }) => $tone};
  background: transparent;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px;
  border-radius: 8px;
  border: 1px dashed rgba(var(--primary-rgb), 0.25);
  background: var(--surface-elevated);
`;

const FieldRow = styled.div`
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
`;

const Label = styled.label`
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--foreground-muted);
  flex: 1;
  min-width: min(100%, 110px);
`;

const Control = styled.input`
  width: 100%;
  min-width: 0;
  background: var(--background);
  color: var(--foreground);
  border: 1px solid var(--border-strong);
  border-radius: 7px;
  padding: 6px 7px;
  font-size: var(--text-small);
  font-family: inherit;
  @media (max-width: 999px) { font-size: 16px; }

  &:focus { outline: 2px solid var(--focus-ring); outline-offset: -1px; }
`;

const Select = styled.select`
  width: 100%;
  min-width: 0;
  background: var(--background);
  color: var(--foreground);
  border: 1px solid var(--border-strong);
  border-radius: 7px;
  padding: 6px 7px;
  font-size: var(--text-small);
  font-family: inherit;
  @media (max-width: 999px) { font-size: 16px; }

  option { background: var(--surface); color: var(--foreground); }
`;

const Hint = styled.div`
  font-size: 10px;
  color: var(--foreground-muted);
  line-height: 1.4;
`;

const ErrorText = styled.div`
  font-size: 10px;
  color: var(--destructive);
  white-space: pre-wrap;
`;

const CheckRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: var(--foreground-muted);
`;

const Runs = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 7px;
  border-radius: 7px;
  background: var(--background);
  border: 1px solid var(--border);
`;

const RunRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border);

  &:last-child { border-bottom: 0; padding-bottom: 0; }
`;

const RunMeta = styled.span`
  font-size: 9px;
  color: var(--foreground-muted);
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
`;

const RUN_STATUS_TONE = {
  SUCCEEDED: 'var(--success)',
  FAILED: 'var(--destructive)',
  BLOCKED: 'var(--warning)',
  CANCELLED: 'var(--foreground-subtle)',
  RUNNING: 'var(--primary-hex)'
};

const JOB_STATUS_TONE = {
  ACTIVE: 'var(--success)',
  PAUSED: 'var(--warning)',
  FAILED: 'var(--destructive)',
  COMPLETED: 'var(--success)',
  CANCELLED: 'var(--foreground-subtle)'
};

const PRESETS = [
  { key: 'daily', label: 'Daily · 09:00', cron: '0 9 * * *' },
  { key: 'weekdays', label: 'Weekdays · 08:00', cron: '0 8 * * 1-5' },
  { key: 'hourly', label: 'Hourly', cron: '0 * * * *' },
  { key: 'weekly', label: 'Weekly · Mon 09:00', cron: '0 9 * * 1' },
  { key: 'custom', label: 'Custom cron', cron: '' }
];

const pad = (n) => String(n).padStart(2, '0');

const toLocalInput = (value) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return defaultOnceValue();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const defaultOnceValue = () => {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const formatWhen = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const formatDuration = (start, end) => {
  if (!start || !end) return '';
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${Math.round(ms / 1000)}s`;
  return `${Math.round(ms / 60000)}m`;
};

const defaultTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

const JobsPanel = ({ initiallyExpanded = false }) => {
  const { socket } = useContext(SocketContext) || {};
  const { activeWorkspaceId } = useWorkspace();
  const { plans = [] } = useExecution();

  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [jobs, setJobs] = useState([]);
  const [releaseOwner, setReleaseOwner] = useState('');
  const [releaseRepo, setReleaseRepo] = useState('');
  const [releaseApproved, setReleaseApproved] = useState(false);
  const [releaseBusy, setReleaseBusy] = useState(false);
  const [showReleaseForm, setShowReleaseForm] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const jobActionPending = useRef(false);
  const planFormRef = useRef(null);
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [cancelError, setCancelError] = useState(null);
  const [runsByJob, setRunsByJob] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [showDraftForm, setShowDraftForm] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draft, setDraft] = useState(null);
  const [draftWarnings, setDraftWarnings] = useState([]);
  const [drafting, setDrafting] = useState(false);
  const [draftCreating, setDraftCreating] = useState(false);

  const [editJobId, setEditJobId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMode, setEditMode] = useState('schedule');
  const [editCron, setEditCron] = useState(PRESETS[0].cron);
  const [editRunAt, setEditRunAt] = useState(defaultOnceValue);
  const [editTimezone, setEditTimezone] = useState(defaultTimezone);
  const [editNotifySuccess, setEditNotifySuccess] = useState(true);
  const [editNotifyFailure, setEditNotifyFailure] = useState(true);

  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState('schedule');
  const [preset, setPreset] = useState('daily');
  const [cron, setCron] = useState(PRESETS[0].cron);
  const [runAt, setRunAt] = useState(defaultOnceValue);
  const [timezone, setTimezone] = useState(defaultTimezone);
  const [notifySuccess, setNotifySuccess] = useState(true);
  const [notifyFailure, setNotifyFailure] = useState(true);
  const [creating, setCreating] = useState(false);

  const planOptions = useMemo(
    () => plans.filter((plan) => plan?.executionId && plan.schedulable === true && plan.stepCount > 0),
    [plans]
  );

  const selectedPlan = useMemo(
    () => planOptions.find((plan) => plan.executionId === selectedPlanId) || null,
    [planOptions, selectedPlanId]
  );

  const load = useCallback(async () => {
    try {
      const data = await listJobs(activeWorkspaceId || undefined);
      setJobs(Array.isArray(data.jobs) ? data.jobs : []);
      setUnreadCount(Number(data.unreadCount) || 0);
    } catch (err) {
      setError(err?.message || 'Could not load scheduled jobs.');
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    setRunsByJob({});
    void load();
  }, [load]);

  useEffect(() => {
    if (!socket) return undefined;
    const onUpdated = (payload) => {
      const job = payload?.job;
      if (!job || String(job.workspaceId || 'global') !== String(activeWorkspaceId || 'global')) return;
      setJobs((prev) => {
        const index = prev.findIndex((item) => item.jobId === job.jobId);
        if (index === -1) return [job, ...prev];
        const next = [...prev];
        next[index] = { ...next[index], ...job };
        return next;
      });
    };
    const onNotification = (payload) => {
      if (!payload) return;
      if (String(payload.workspaceId || 'global') !== String(activeWorkspaceId || 'global')) return;
      setUnreadCount((count) => count + (payload.unread === false ? 0 : 1));
      setNotice({
        title: payload.title || 'Scheduled job',
        status: payload.status || 'SUCCEEDED',
        summary: payload.summary || '',
        error: payload.error || ''
      });
      void load();
    };
    socket.on('job.updated', onUpdated);
    socket.on('job.notification', onNotification);
    return () => {
      socket.off('job.updated', onUpdated);
      socket.off('job.notification', onNotification);
    };
  }, [socket, activeWorkspaceId, load]);

  useEffect(() => {
    const onScheduleRequest = (event) => {
      const executionId = event?.detail?.executionId;
      const plan = planOptions.find((item) => item.executionId === executionId);
      if (!plan) return;
      setSelectedPlanId(executionId);
      setTitle(plan.title || 'Scheduled job');
      setShowForm(true);
      setExpanded(true);
      requestAnimationFrame(() => planFormRef.current?.focus());
    };
    window.addEventListener('arc:schedule-plan', onScheduleRequest);
    return () => window.removeEventListener('arc:schedule-plan', onScheduleRequest);
  }, [planOptions]);

  const handleMarkRead = async () => {
    try {
      await markNotificationsRead(activeWorkspaceId || undefined);
      setUnreadCount(0);
    } catch {
      // Non-critical; the badge simply stays until the next load.
    }
  };

  const handleJobAction = async (job, action) => {
    if (jobActionPending.current) return;
    jobActionPending.current = true;
    setBusyId(job.jobId);
    setError(null);
    setCancelError(null);
    setNotice(null);
    try {
      if (action === 'pause') await pauseJob(job.jobId, activeWorkspaceId || undefined);
      else if (action === 'resume') await resumeJob(job.jobId, activeWorkspaceId || undefined);
      else if (action === 'cancel') {
        const { job: saved } = await cancelJob(job.jobId, activeWorkspaceId || undefined);
        setJobs((items) => items.map((item) => item.jobId === saved.jobId ? saved : item));
        setNotice({
          title: saved.status === 'CANCELLED' ? 'Future runs cancelled' : 'Schedule already ended',
          summary: 'A run that already started may finish. Run history is kept.'
        });
        setConfirmCancelId(null);
        if (editJobId === job.jobId) setEditJobId(null);
      }
      else if (action === 'run') {
        const result = await runJobNow(job.jobId, activeWorkspaceId || undefined);
        if (result?.blocked) {
          setError(result?.run?.error || 'This job was blocked by its permission scope.');
        }
      }
      if (action !== 'cancel') await load();
    } catch (err) {
      if (action === 'cancel') setCancelError(err?.message || 'Could not cancel this schedule.');
      else setError(err?.message || 'Could not update this job.');
    } finally {
      setBusyId(null);
      jobActionPending.current = false;
    }
  };

  const toggleRuns = async (job) => {
    if (runsByJob[job.jobId]) {
      setRunsByJob((prev) => {
        const next = { ...prev };
        delete next[job.jobId];
        return next;
      });
      return;
    }
    setBusyId(job.jobId);
    setError(null);
    try {
      const data = await listRuns(job.jobId, activeWorkspaceId || undefined);
      setRunsByJob((prev) => ({ ...prev, [job.jobId]: Array.isArray(data.runs) ? data.runs : [] }));
    } catch (err) {
      setError(err?.message || 'Could not load run history.');
    } finally {
      setBusyId(null);
    }
  };

  const discardDraft = () => {
    setShowDraftForm(false);
    setDraftPrompt('');
    setDraft(null);
    setDraftWarnings([]);
    setTimezone(defaultTimezone());
    setError(null);
  };

  const discardReleaseDraft = () => {
    setShowReleaseForm(false);
    setReleaseApproved(false);
    setReleaseOwner('');
    setReleaseRepo('');
    setError(null);
  };

  const createReleaseWatch = async (event) => {
    event.preventDefault();
    if (!releaseApproved || releaseBusy) return;
    setReleaseBusy(true); setError(null);
    try {
      await createJob({workspaceId:activeWorkspaceId || undefined,
        actionType:'releaseWatch',riskCeiling:'read',
        releaseWatch:{provider:'github-public',owner:releaseOwner.trim(),repo:releaseRepo.trim(),approved:true},
        trigger:{type:'schedule',cron:'0 * * * *',timezone:'UTC'}});
      setReleaseApproved(false); setReleaseOwner(''); setReleaseRepo('');
      setShowReleaseForm(false);
      await load();
    } catch (err) { setError(err?.message || 'Could not create release watch.'); }
    finally { setReleaseBusy(false); }
  };

  const previewDraft = async (event) => {
    event.preventDefault();
    setError(null);
    setDraft(null);
    setDraftWarnings([]);
    if (!draftPrompt.trim()) {
      setError('Describe the job you want to schedule.');
      return;
    }
    setDrafting(true);
    try {
      const data = await draftJob({
        workspaceId: activeWorkspaceId || undefined,
        prompt: draftPrompt.trim(),
        timezone
      });
      setDraft(data?.draft || null);
      setDraftWarnings(Array.isArray(data?.warnings) ? data.warnings : []);
    } catch (err) {
      setError(err?.message || 'Could not build that job draft.');
    } finally {
      setDrafting(false);
    }
  };

  const confirmDraft = async () => {
    if (!draft) return;
    setDraftCreating(true);
    setError(null);
    try {
      const trigger = {
        type: draft.trigger?.type === 'once' ? 'once' : 'schedule',
        timezone: draft.trigger?.timezone || timezone,
        ...(draft.trigger?.type === 'once'
          ? { runAt: draft.trigger?.runAt }
          : { cron: draft.trigger?.cron })
      };
      await createJob({
        workspaceId: activeWorkspaceId || undefined,
        title: draft.title,
        prompt: draft.prompt,
        trigger,
        steps: draft.action?.type === 'plan' ? (draft.action?.steps || []) : [],
        actionType: draft.action?.type === 'reminder' ? 'reminder' : 'plan',
        reminderText: draft.action?.reminderText || '',
        notifyOn: { success: true, failure: true }
      });
      setDraft(null);
      setDraftWarnings([]);
      setDraftPrompt('');
      setShowDraftForm(false);
      setNotice({
        title: 'Scheduled job created',
        status: 'SUCCEEDED',
        summary: 'It will run inside its read/reversible permission scope.',
        error: ''
      });
      await load();
    } catch (err) {
      setError(err?.message || 'Could not create the scheduled job.');
    } finally {
      setDraftCreating(false);
    }
  };

  const startEdit = (job) => {
    setEditJobId(job.jobId);
    setEditTitle(job.title || '');
    setEditMode(job.trigger?.type === 'once' ? 'once' : 'schedule');
    setEditCron(job.trigger?.cron || PRESETS[0].cron);
    setEditRunAt(job.trigger?.runAt ? toLocalInput(job.trigger.runAt) : defaultOnceValue());
    setEditTimezone(job.trigger?.timezone || defaultTimezone());
    setEditNotifySuccess(job.notifyOn?.success !== false);
    setEditNotifyFailure(job.notifyOn?.failure !== false);
    setError(null);
  };

  const submitEdit = async (event, job) => {
    event.preventDefault();
    if (!job) return;
    setError(null);
    if (editMode === 'schedule' && !editCron.trim()) {
      setError('Enter a cron expression or choose a preset.');
      return;
    }
    if (editMode === 'once') {
      const parsed = new Date(editRunAt);
      if (!Number.isFinite(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        setError('Enter a future date/time for a one-time job.');
        return;
      }
    }
    setBusyId(job.jobId);
    try {
      const trigger = editMode === 'once'
        ? { type: 'once', runAt: new Date(editRunAt).toISOString(), timezone: editTimezone }
        : { type: 'schedule', cron: editCron.trim(), timezone: editTimezone };
      await updateJob(job.jobId, {
        workspaceId: activeWorkspaceId || undefined,
        title: editTitle.trim() || job.title,
        trigger,
        notifyOn: { success: editNotifySuccess, failure: editNotifyFailure }
      });
      setEditJobId(null);
      setNotice({ title: 'Scheduled job updated', status: 'SUCCEEDED', summary: 'Title, trigger, and notifications were updated.', error: '' });
      await load();
    } catch (err) {
      setError(err?.message || 'Could not update the scheduled job.');
    } finally {
      setBusyId(null);
    }
  };

  const startForm = () => {
    setShowForm(true);
    setError(null);
    if (!selectedPlanId && planOptions[0]) {
      setSelectedPlanId(planOptions[0].executionId);
      setTitle(planOptions[0].title || 'Scheduled job');
    }
  };

  const discardPlanDraft = () => {
    setShowForm(false);
    setSelectedPlanId('');
    setTitle('');
    setMode('schedule');
    setPreset('daily');
    setCron(PRESETS[0].cron);
    setRunAt(defaultOnceValue());
    setTimezone(defaultTimezone());
    setNotifySuccess(true);
    setNotifyFailure(true);
    setError(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    if (!selectedPlan) {
      setError('Choose a recent plan to schedule.');
      return;
    }
    if (mode === 'schedule' && !cron.trim()) {
      setError('Enter a cron expression or choose a preset.');
      return;
    }
    if (mode === 'once' && !runAt) {
      setError('Choose when the one-time job should run.');
      return;
    }

    setCreating(true);
    try {
      const trigger = mode === 'once'
        ? { type: 'once', runAt: new Date(runAt).toISOString(), timezone }
        : { type: 'schedule', cron: cron.trim(), timezone };
      await createJob({
        workspaceId: activeWorkspaceId || undefined,
        sourceExecutionId: selectedPlan.executionId,
        title: title.trim() || selectedPlan.title || 'Scheduled job',
        trigger,
        notifyOn: { success: notifySuccess, failure: notifyFailure }
      });
      discardPlanDraft();
      setNotice({ title: 'Scheduled job created', status: 'SUCCEEDED', summary: 'It will run inside its read/reversible permission scope.', error: '' });
      await load();
    } catch (err) {
      setError(err?.message || 'Could not create the scheduled job.');
    } finally {
      setCreating(false);
    }
  };

  const activeCount = jobs.filter((job) => job.status === 'ACTIVE').length;
  const headerText = jobs.length
    ? `Scheduled jobs · ${activeCount} active`
    : 'Scheduled jobs';

  return (
    <Wrap aria-label="Scheduled jobs">
      <Header type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
        <span aria-hidden="true">◷</span>
        <HeaderText>{headerText}</HeaderText>
        {unreadCount > 0 && <Count>{unreadCount}</Count>}
        <Toggle>{expanded ? '▾' : '▸'}</Toggle>
      </Header>

      {expanded && (
        <Body>
          {error && <ErrorText role="alert">{error}</ErrorText>}
          <Notice>
            <NoticeText>
              Scheduled jobs run unattended only for read/reversible capabilities. Consequential actions stay interactive.
            </NoticeText>
            {unreadCount > 0 && (
              <SmallButton type="button" onClick={handleMarkRead}>Mark read</SmallButton>
            )}
          </Notice>

          {notice && (
            <Notice role="status">
              <NoticeText>
                <strong>{notice.title}</strong>
                {notice.summary ? ` — ${notice.summary}` : ''}
                {notice.error ? ` — ${notice.error}` : ''}
              </NoticeText>
              <SmallButton type="button" onClick={() => setNotice(null)}>Dismiss</SmallButton>
            </Notice>
          )}

          {!jobs.length && (
            <Hint>
              No scheduled jobs yet. Describe one below, or run a multi-step task and schedule its plan.
            </Hint>
          )}

          {jobs.map((job) => {
            const tone = JOB_STATUS_TONE[job.status] || 'var(--foreground-subtle)';
            const runs = runsByJob[job.jobId];
            const isBusy = busyId === job.jobId;
            return (
              <JobRow key={job.jobId}>
                <JobTop>
                  <JobMain>
                    <Title title={job.title}>{job.title}</Title>
                    <Meta title={job.trigger?.description}>
                      {job.trigger?.description} · next {formatWhen(job.nextRunAt)}
                      {job.lastRunStatus ? ` · last ${String(job.lastRunStatus).toLowerCase()}` : ''}
                    </Meta>
                    <Meta title={job.action?.type === 'reminder' ? job.action?.reminderText : undefined}>
                      {job.action?.type === 'reminder'
                        ? `Reminder · ${job.action?.reminderText || job.prompt || ''}`
                        : job.action?.type === 'releaseWatch'
                          ? `GitHub releases · ${job.action.releaseWatch?.owner}/${job.action.releaseWatch?.repo} · read only`
                          : `Plan · ${job.action?.stepCount || 0} step${job.action?.stepCount === 1 ? '' : 's'}`}
                    </Meta>
                    {job.lastError ? <Meta title={job.lastError}>⚠ {job.lastError}</Meta> : null}
                  </JobMain>
                  <Badge $tone={tone}>{job.status}</Badge>
                </JobTop>

                <ActionRow>
                  {job.status === 'ACTIVE' && (
                    <SmallButton type="button" disabled={isBusy} onClick={() => handleJobAction(job, 'pause')}>
                      Pause
                    </SmallButton>
                  )}
                  {(job.status === 'PAUSED' || (job.status === 'FAILED' && job.trigger?.type !== 'once')) && (
                    <SmallButton type="button" disabled={isBusy} onClick={() => handleJobAction(job, 'resume')}>
                      Resume
                    </SmallButton>
                  )}
                  {!['CANCELLED', 'COMPLETED'].includes(job.status) && (
                    <SmallButton type="button" disabled={isBusy || job.lastRunStatus === 'RUNNING'} onClick={() => handleJobAction(job, 'run')}>
                      Run now
                    </SmallButton>
                  )}
                  <SmallButton type="button" disabled={isBusy} onClick={() => toggleRuns(job)}>
                    {runs ? 'Hide history' : 'History'}
                  </SmallButton>
                  {!['CANCELLED', 'COMPLETED'].includes(job.status) && (
                    <SmallButton type="button" disabled={isBusy} onClick={() => startEdit(job)}>
                      Edit
                    </SmallButton>
                  )}
                  {['ACTIVE', 'PAUSED', 'FAILED'].includes(job.status) && confirmCancelId !== job.jobId && (
                    <SmallButton type="button" disabled={isBusy} onClick={() => { setCancelError(null); setConfirmCancelId(job.jobId); }}>
                      Cancel schedule
                    </SmallButton>
                  )}
                </ActionRow>

                {confirmCancelId === job.jobId && (
                  <Notice role="group" aria-label={`Cancel schedule: ${job.title}`}>
                    <NoticeText>Cancel future runs? A run that already started may finish. History is kept.</NoticeText>
                    {cancelError && <ErrorText role="alert">{cancelError}</ErrorText>}
                    <ActionRow>
                      <SmallButton type="button" disabled={isBusy} onClick={() => setConfirmCancelId(null)}>Keep schedule</SmallButton>
                      <SmallButton type="button" disabled={isBusy} onClick={() => handleJobAction(job, 'cancel')}>
                        {isBusy ? 'Cancelling…' : 'Confirm cancellation'}
                      </SmallButton>
                    </ActionRow>
                  </Notice>
                )}
                {runs && (
                  <Runs>
                    {!runs.length && <Hint>No runs yet.</Hint>}
                    {runs.slice(0, 6).map((run) => (
                      <RunRow key={run.runId}>
                        <RunMeta>
                          <span style={{ color: RUN_STATUS_TONE[run.status] || 'inherit', fontWeight: 700 }}>
                            {run.status}
                          </span>
                          <span>{formatWhen(run.startedAt)}</span>
                          <span>{formatDuration(run.startedAt, run.finishedAt)}</span>
                          <span>{run.trigger}</span>
                        </RunMeta>
                        {run.summary ? <Meta title={run.summary}>{run.summary}</Meta> : null}
                        {run.error ? <Meta title={run.error}>⚠ {run.error}</Meta> : null}
                        {(run.evidence || []).map((item, index) => (
                          <Meta key={`${run.runId}-${index}`} title={`${item.label}: ${item.value}`}>
                            {item.label}: {item.value}
                          </Meta>
                        ))}
                      </RunRow>
                    ))}
                  </Runs>
                )}
              </JobRow>
            );
          })}

          {!showForm && planOptions.length > 0 && (
            <SmallButton type="button" onClick={startForm}>
              New schedule from plan
            </SmallButton>
          )}

          {showForm && planOptions.length > 0 && (
            <Form ref={planFormRef} tabIndex={-1} onSubmit={submit}>
              <FieldRow>
                <Label>
                  Plan
                  <Select
                    value={selectedPlanId}
                    onChange={(event) => {
                      const nextId = event.target.value;
                      setSelectedPlanId(nextId);
                      const plan = planOptions.find((item) => item.executionId === nextId);
                      if (plan?.title) setTitle(plan.title);
                    }}
                  >
                    {planOptions.map((plan) => (
                      <option key={plan.executionId} value={plan.executionId}>
                        {plan.title || 'Autonomous plan'}
                      </option>
                    ))}
                  </Select>
                </Label>
                <Label>
                  Title
                  <Control
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Scheduled job title"
                    maxLength={140}
                  />
                </Label>
              </FieldRow>

              <FieldRow>
                <Label>
                  Runs
                  <Select value={mode} onChange={(event) => setMode(event.target.value)}>
                    <option value="schedule">Recurring schedule</option>
                    <option value="once">Once</option>
                  </Select>
                </Label>
                {mode === 'schedule' ? (
                  <Label>
                    Preset
                    <Select
                      value={preset}
                      onChange={(event) => {
                        const key = event.target.value;
                        setPreset(key);
                        const found = PRESETS.find((item) => item.key === key);
                        if (found) setCron(found.cron);
                      }}
                    >
                      {PRESETS.map((item) => (
                        <option key={item.key} value={item.key}>{item.label}</option>
                      ))}
                    </Select>
                  </Label>
                ) : (
                  <Label>
                    Run at
                    <Control
                      type="datetime-local"
                      value={runAt}
                      onChange={(event) => setRunAt(event.target.value)}
                    />
                  </Label>
                )}
                <Label>
                  Timezone
                  <Control
                    value={timezone}
                    onChange={(event) => setTimezone(event.target.value)}
                    placeholder="UTC"
                  />
                </Label>
              </FieldRow>

              {mode === 'schedule' && (
                <FieldRow>
                  <Label>
                    Cron
                    <Control
                      value={cron}
                      onChange={(event) => {
                        setCron(event.target.value);
                        setPreset('custom');
                      }}
                      placeholder="0 9 * * *"
                    />
                  </Label>
                </FieldRow>
              )}

              <CheckRow>
                <input
                  type="checkbox"
                  checked={notifySuccess}
                  onChange={(event) => setNotifySuccess(event.target.checked)}
                />
                Notify on success
                <input
                  type="checkbox"
                  checked={notifyFailure}
                  onChange={(event) => setNotifyFailure(event.target.checked)}
                />
                Notify on failure
              </CheckRow>

              <Hint>
                Only read/reversible steps can run unattended. If this plan contains a consequential tool, scheduling is rejected.
              </Hint>

              <ActionRow>
                <SmallButton type="button" disabled={creating} onClick={discardPlanDraft}>Discard draft</SmallButton>
                <SmallButton type="submit" disabled={creating}>
                  {creating ? 'Scheduling…' : 'Schedule job'}
                </SmallButton>
              </ActionRow>
            </Form>
          )}

          {jobs.length === 0 && planOptions.length === 0 && (
            <Hint>
              You can describe a job in plain language below, or run a multi-step task and schedule its plan.
            </Hint>
          )}

          {!showReleaseForm && <SmallButton type="button" onClick={() => setShowReleaseForm(true)}>New GitHub release watch</SmallButton>}
          {showReleaseForm && <Form onSubmit={createReleaseWatch}>
            <strong>Public GitHub release watch</strong>
            <p>Check hourly. The first observation is quiet; notify once when the latest published release changes.</p>
            <Label>GitHub owner<Control required value={releaseOwner} onChange={e => {setReleaseOwner(e.target.value); setReleaseApproved(false);}} /></Label>
            <Label>Repository name<Control required value={releaseRepo} onChange={e => {setReleaseRepo(e.target.value); setReleaseApproved(false);}} /></Label>
            <Label><input type="checkbox" checked={releaseApproved} onChange={e => setReleaseApproved(e.target.checked)} required />I approve read-only hourly checks of this public repository and in-app release alerts.</Label>
            <ActionRow>
              <SmallButton type="button" disabled={releaseBusy} onClick={discardReleaseDraft}>Discard draft</SmallButton>
              <SmallButton type="submit" disabled={!releaseApproved || releaseBusy}>Approve and create release watch</SmallButton>
            </ActionRow>
          </Form>}

          {!showDraftForm && <SmallButton type="button" onClick={() => setShowDraftForm(true)}>Describe a job</SmallButton>}

          {showDraftForm && (
            <Form onSubmit={previewDraft}>
              <FieldRow>
                <Label>
                  Describe what to schedule
                  <Control
                    value={draftPrompt}
                    onChange={(event) => setDraftPrompt(event.target.value)}
                    placeholder="e.g. Summarize my calendar every weekday at 9am"
                  />
                </Label>
              </FieldRow>
              <FieldRow>
                <Label>
                  Timezone
                  <Control
                    value={timezone}
                    onChange={(event) => setTimezone(event.target.value)}
                    placeholder="UTC"
                  />
                </Label>
              </FieldRow>
              <ActionRow>
                <SmallButton type="button" disabled={drafting || draftCreating} onClick={discardDraft}>Discard draft</SmallButton>
                <SmallButton type="submit" disabled={drafting}>
                  {drafting ? 'Drafting…' : 'Preview'}
                </SmallButton>
              </ActionRow>
            </Form>
          )}

          {draft && (
            <Form style={{ borderStyle: 'solid' }} onSubmit={(e) => { e.preventDefault(); confirmDraft(); }}>
              <FieldRow>
                <Label>
                  Title
                  <Control value={draft.title} onChange={() => {}} maxLength={140} readOnly />
                </Label>
                <Label>
                  Kind
                  <Control value={draft.action?.type === 'reminder' ? 'Reminder' : 'Scheduled job'} onChange={() => {}} readOnly />
                </Label>
              </FieldRow>
              <FieldRow>
                <Label>
                  Trigger
                  <Control value={draft.trigger?.description || draft.trigger?.cron || draft.trigger?.runAt || '—'} onChange={() => {}} readOnly />
                </Label>
              </FieldRow>
              <Label>
                Draft will do
                <Control value={draft.prompt || ''} onChange={() => {}} readOnly style={{ minHeight: 60 }} />
              </Label>
              {draft.action?.steps?.length > 0 && (
                <FieldRow>
                  <Label>
                    Steps
                    <Control value={draft.action.steps.map((s) => s.tool).join(', ')} onChange={() => {}} readOnly />
                  </Label>
                </FieldRow>
              )}
              {draftWarnings.length > 0 && (
                <ErrorText>Warning: {draftWarnings.join(' ')}</ErrorText>
              )}
              <ActionRow>
                <SmallButton type="submit" disabled={draftCreating}>
                  {draftCreating ? 'Creating…' : 'Create job'}
                </SmallButton>
              </ActionRow>
            </Form>
          )}

          {editJobId && (
            <Form style={{ borderStyle: 'solid' }} onSubmit={(event) => submitEdit(event, jobs.find((job) => job.jobId === editJobId) || null)}>
              <FieldRow>
                <Label>
                  Title
                  <Control value={editTitle} onChange={(event) => setEditTitle(event.target.value)} maxLength={140} />
                </Label>
              </FieldRow>
              <FieldRow>
                <Label>
                  Runs
                  <Select value={editMode} onChange={(event) => setEditMode(event.target.value)}>
                    <option value="schedule">Recurring schedule</option>
                    <option value="once">Once</option>
                  </Select>
                </Label>
                {editMode === 'schedule' ? (
                  <FieldRow>
                    <Label>
                      Preset
                      <Select
                        value={PRESETS.find((item) => item.cron === editCron)?.key || 'custom'}
                        onChange={(event) => {
                          const key = event.target.value;
                          const found = PRESETS.find((item) => item.key === key);
                          if (found) setEditCron(found.cron);
                        }}
                      >
                        {PRESETS.map((item) => (
                          <option key={item.key} value={item.key}>{item.label}</option>
                        ))}
                      </Select>
                    </Label>
                    <Label>
                      Cron
                      <Control
                        value={editCron}
                        onChange={(event) => setEditCron(event.target.value)}
                        placeholder="0 9 * * *"
                      />
                    </Label>
                  </FieldRow>
                ) : (
                  <Label>
                    Run at
                    <Control type="datetime-local" value={editRunAt} onChange={(event) => setEditRunAt(event.target.value)} />
                  </Label>
                )}
                <Label>
                  Timezone
                  <Control value={editTimezone} onChange={(event) => setEditTimezone(event.target.value)} placeholder="UTC" />
                </Label>
              </FieldRow>
              <CheckRow>
                <input type="checkbox" checked={editNotifySuccess} onChange={(event) => setEditNotifySuccess(event.target.checked)} />
                Notify on success
                <input type="checkbox" checked={editNotifyFailure} onChange={(event) => setEditNotifyFailure(event.target.checked)} />
                Notify on failure
              </CheckRow>
              <ActionRow>
                <SmallButton type="button" disabled={busyId === editJobId} onClick={() => setEditJobId(null)}>
                  Discard edits
                </SmallButton>
                <SmallButton type="submit" disabled={busyId === editJobId}>
                  {busyId === editJobId ? 'Updating…' : 'Update job'}
                </SmallButton>
              </ActionRow>
            </Form>
          )}

        </Body>
      )}
    </Wrap>
  );
};

export default JobsPanel;
