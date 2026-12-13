import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from 'esbuild';
const read = file => fs.readFileSync(new URL(file, import.meta.url),'utf8');
const requests = [];
const apiSource = read('../src/lib/jobsApi.js').replace(/^import .*;\n/gm,'').replace(/export default[\s\S]*/, '').replace(/export /g,'');
const draftJob = Function('API_URL','fetch',`${apiSource}; return draftJob;`)('synthetic-local', async (url, options) => {
  requests.push({url,options});
  assert.ok(url.endsWith('/api/jobs/draft'));
  return {ok:true,json:async()=>({draft:{title:'Synthetic preview',action:{type:'reminder'}}})};
});
let draft; let error;
const panel = read('../src/components/JobsPanel.jsx');
const body = panel.match(/const previewDraft = async \(event\) => \{([\s\S]*?)\n  \};/)[1];
const preview = Function('draftJob','draftPrompt','activeWorkspaceId','timezone','setError','setDraft','setDraftWarnings','setDrafting',`return async event => {${body}}`)(draftJob,'Remind me tomorrow','synthetic-workspace','UTC',v=>error=v,v=>draft=v,()=>{},()=>{});
await preview({preventDefault(){}});
assert.equal(error,null); assert.equal(draft.title,'Synthetic preview'); assert.equal(requests.length,1);
assert.equal(JSON.parse(requests[0].options.body).workspaceId,'synthetic-workspace');
assert.ok(!requests.some(r=>r.url.endsWith('/api/jobs/')),'preview must not create a job');
const dashboard = read('../src/pages/DashboardPage.jsx');
assert.match(dashboard,/\{showJobs && \(\s*<ActivityPanel/);
assert.match(dashboard,/<JobsPanel .* initiallyExpanded/);
assert.match(dashboard,/\{canManageJobs && \(\s*<JobsPanel/);
assert.equal((read('../src/components/Sidebar.jsx').match(/aria-label="Open Jobs"/g)||[]).length,2);
for (const file of ['../src/components/JobsPanel.jsx','../src/pages/DashboardPage.jsx','../src/components/Sidebar.jsx']) await transform(read(file),{loader:'jsx'});
console.log('PASS actual JobsPanel preview handler -> existing draft API; no live job creation; expanded and collapsed Jobs navigation wiring');

const { normalizeHistoryMessage } = await import('../src/lib/conversationHistory.js');
for (const turnStatus of ['pending','completed','failed']) {
  assert.equal(normalizeHistoryMessage({_id:'saved-user',role:'user',content:'Synthetic lookup',metadata:{turnStatus}}).turnStatus,turnStatus);
  assert.equal(normalizeHistoryMessage({_id:'saved-user',role:'user',content:'Synthetic lookup',turnStatus}).turnStatus,turnStatus);
}
console.log('PASS pending/completed/failed states survive history reload and fan-out normalization');
