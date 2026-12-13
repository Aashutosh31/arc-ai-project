import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from 'esbuild';

const read = (path) => fs.readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const text = (node) => Array.isArray(node) ? node.map(text).join('') : node?.props
  ? text(node.children) : typeof node === 'string' ? node : '';
const visit = (nodes, predicate) => {
  for (const node of [nodes].flat(Infinity)) {
    if (node?.props && predicate(node)) return node;
    if (node?.children) {
      const found = visit(node.children, predicate);
      if (found) return found;
    }
  }
};
const button = (tree, label) => visit(tree, (node) =>
  (node.props.type === 'button' || node.props.type === 'submit') && text(node) === label);

async function mount(path, name, imports) {
  const slots = [];
  let cursor = 0;
  const effects = [];
  const React = { createElement: (tag, props, ...children) => ({ tag, props: props || {}, children }) };
  const styled = new Proxy(() => styled.div, {
    get: (_, name) => (parts, ...values) => Object.assign(() => {}, { nameHint: name, parts, values })
  });
  const hooks = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], (value) => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef(initial) {
      const i = cursor++;
      return slots[i] ||= { current: initial };
    },
    useEffect(effect, dependencies) {
      const i = cursor++;
      if (!slots[i] || dependencies.some((value, index) => value !== slots[i].dependencies[index])) {
        effects.push(() => {
          slots[i]?.cleanup?.();
          slots[i] = { dependencies, cleanup: effect() };
        });
      }
    },
    useCallback: (fn, deps) => hooks.useMemo(() => fn, deps),
    useMemo(fn, dependencies) {
      const i = cursor++;
      if (!slots[i] || dependencies.some((value, index) => value !== slots[i].dependencies[index])) {
        slots[i] = { value: fn(), dependencies };
      }
      return slots[i].value;
    },
    useContext: () => ({}),
  };
  const source = read(path).replace(/^import\b[\s\S]*?from ['"][^'"]+['"];?\n/gm, '')
    .replace(/^export default .*$/gm, '').replaceAll('import.meta.env.DEV', 'false');
  const { code } = await transform(source, { loader: 'jsx' });
  const args = { React, styled, ...hooks, ...imports };
  const Component = Function(...Object.keys(args), `${code}\nreturn ${name};`)(...Object.values(args));
  return { render(props = {}) { cursor = 0; return Component(props); }, flush() { effects.splice(0).forEach((fn) => fn()); } };
}

const dispatchTarget = { addEventListener() {}, removeEventListener() {} };
const titleOf = (node) => text(node);
const sidebar = () => {};
const signInLink = () => {};
const components = Object.fromEntries([
  'Icon', 'ChatInterface', 'ExecutionPanel', 'TaskHistory', 'JobsPanel', 'TestUserAccessModal',
  'WhatsAppModal', 'WhatsAppConnectModal', 'WorkspaceMemoryModal', 'CommandPalette',
  'VoiceDock', 'MediaPlayer', 'VisionCard', 'ToolsPanel', 'SettingsModal', 'AccountMenu',
].map((name) => [name, () => {}]));

for (const [width, authType] of [[320, 'guest'], [320, 'web'], [360, 'web'], [390, 'web'], [Math.floor(1440 / 1.1), 'web']]) {
  const desktop = width >= 1000;
  const signedIn = authType !== 'guest';
  let focus = '';
  const viewport = { ...dispatchTarget, height: 360 };
  const dashboard = await mount('pages/DashboardPage.jsx', 'DashboardPageContent', {
    ...components, Sidebar: sidebar, Link: signInLink, API_URL: '', window: { ...dispatchTarget, visualViewport: viewport },
    fetch: async () => ({ ok: false }),
    getComposerState: () => ({ connection: 'Online' }),
    useSocket: () => ({ authInfo: { ready: true, authType } }),
    useConversation: () => ({ conversations: [] }),
    useWorkspace: () => ({}),
    useWorkspaceViewport: () => ({ isDesktopWide: false, isDesktopCompact: desktop }),
  });
  let tree = dashboard.render();
  const chat = () => visit(tree, (node) => node.props.className === 'arc-chat-chrome' && '$activityOpen' in node.props);
  assert.equal(chat().props.$activityOpen, false);
  const hamburger = visit(tree, (node) => node.props['aria-label'] === 'Toggle sidebar');
  hamburger.props.ref.current = { focus: () => { focus = 'navigation'; } };
  dashboard.flush();
  visit(tree, (node) => node.tag === sidebar).props.onOpenJobs({
    currentTarget: { isConnected: true, focus: () => { focus = 'navigation'; } }
  });
  tree = dashboard.render();
  const panel = visit(tree, (node) => node.props['aria-labelledby'] === 'activity-title');
  const close = button(tree, desktop ? 'Close' : 'Back to chat');
  assert.ok(panel && close, `${width}: reachable close action`);
  close.props.ref.current = { focus: () => { focus = 'close'; } };
  let keyboardHeight;
  panel.props.ref.current = { style: { setProperty: (_, value) => { keyboardHeight = value; }, removeProperty() {} } };
  dashboard.flush();
  assert.equal(focus, 'close');
  assert.equal(chat().props.$activityOpen, true);
  assert.equal(chat().tag.values[0]({ $activityOpen: true }), 'display: none;');
  assert.match(chat().tag.parts.join(''), /@media \(max-width: 999px\)/);
  assert.match(panel.tag.parts.join(''), /flex: 0 0 clamp\(/);
  assert.doesNotMatch(panel.tag.parts.join(''), /position: fixed/);
  assert.equal(!!visit(panel, (node) => node.tag === components.JobsPanel), signedIn);
  assert.equal(visit(panel, (node) => node.tag === components.TaskHistory).props.allowSchedule, signedIn);
  if (signedIn) {
    assert.doesNotMatch(text(panel), /Sign in to schedule and manage jobs/);
  } else {
    assert.match(text(panel), /Sign in to schedule and manage jobs/);
    assert.equal(visit(panel, (node) => node.tag === signInLink).props.to, '/login');
    assert.match(read('App.jsx'), /path="\/login"/);
  }
  assert.equal(keyboardHeight, desktop ? undefined : '360px');
  close.props.onClick();
  tree = dashboard.render();
  dashboard.flush();
  assert.equal(focus, 'navigation');
  assert.ok(!visit(tree, (node) => node.props['aria-labelledby'] === 'activity-title'));
}
assert.equal((read('pages/DashboardPage.jsx').match(/overflow-y: auto/g) || []).length, 1);
for (const file of ['JobsPanel', 'ExecutionPanel', 'TaskHistory']) {
  assert.doesNotMatch(read(`components/${file}.jsx`), /overflow-y:\s*auto|max-height:\s*\d+px/);
}

const plan = { executionId: 'failed', title: 'Fixture task', status: 'FAILED', stepCount: 0, resumable: true, schedulable: true };
const tasks = await mount('components/TaskHistory.jsx', 'TaskHistory', {
  useExecution: () => ({ plans: [plan], executions: [] }),
});
const history = tasks.render({ allowSchedule: true });
assert.match(titleOf(history), /failed · no steps.*No resumable checkpoint/);
assert.equal(button(history, 'Resume'), undefined);
assert.equal(button(history, 'Schedule'), undefined);

const eligibleTasks = await mount('components/TaskHistory.jsx', 'TaskHistory', {
  useExecution: () => ({
    plans: [
      { executionId: 'completed', status: 'COMPLETED', stepCount: 1, schedulable: true },
      { executionId: 'checkpoint', status: 'FAILED', stepCount: 1, resumable: true },
    ],
  }),
});
const guestHistory = eligibleTasks.render({ allowSchedule: false });
assert.equal(button(guestHistory, 'Schedule'), undefined);
assert.ok(button(guestHistory, 'Resume'), 'guest activity still exposes an eligible checkpoint');
assert.ok(button(eligibleTasks.render({ allowSchedule: true }), 'Schedule'));

let saved = { jobId: 'fixture', title: 'Fixture job', status: 'ACTIVE' };
let requests = 0;
let finish;
let creates = 0;
const imports = {
  SocketContext: {}, window: dispatchTarget, useExecution: () => ({ plans: [plan] }),
  useWorkspace: () => ({ activeWorkspaceId: 'fixture-workspace' }),
  listJobs: async () => ({ jobs: [saved] }),
  createJob: async () => { creates++; },
  listRuns: async () => ({ runs: [] }),
  cancelJob: async (id, workspace) => {
    assert.equal(id, saved.jobId);
    assert.equal(workspace, 'fixture-workspace');
    requests++;
    await new Promise((resolve) => { finish = resolve; });
    saved = { ...saved, status: 'CANCELLED' };
    return { job: saved };
  },
};
const jobsPath = 'components/JobsPanel.jsx';
const jobs = await mount(jobsPath, 'JobsPanel', imports);
const renderJobs = () => jobs.render({ initiallyExpanded: true });
let jobTree = renderJobs();
jobs.flush();
await Promise.resolve();
jobTree = renderJobs();
button(jobTree, 'Describe a job').props.onClick();
jobTree = renderJobs();
const prompt = (tree) => visit(tree, (node) => node.props.placeholder?.startsWith('e.g.'));
prompt(jobTree).props.onChange({ target: { value: 'Fixture draft' } });
button(renderJobs(), 'Discard draft').props.onClick();
assert.equal(prompt(renderJobs()), undefined);
button(renderJobs(), 'Describe a job').props.onClick();
assert.equal(prompt(renderJobs()).props.value, '');
assert.equal(creates, 0);
button(renderJobs(), 'Cancel schedule').props.onClick();
const confirm = button(renderJobs(), 'Confirm cancellation').props.onClick;
const first = confirm();
await confirm();
assert.equal(requests, 1);
assert.ok(button(renderJobs(), 'Cancelling…').props.disabled);
finish();
await first;
assert.match(text(renderJobs()), /Future runs cancelled.*may finish/);
const reopened = await mount(jobsPath, 'JobsPanel', imports);
reopened.render({ initiallyExpanded: true });
reopened.flush();
await Promise.resolve();
const reloaded = reopened.render({ initiallyExpanded: true });
assert.match(text(reloaded), /CANCELLED/);
assert.ok(button(reloaded, 'History'));
assert.equal(button(reloaded, 'Cancel schedule'), undefined);
console.log('PASS Activity layout contracts at 320/360/390px and 1440px at 110%, focus return, failed task, discard, and cancellation/reload');
