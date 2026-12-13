import assert from 'node:assert/strict';
import fs from 'node:fs';
import {transform} from 'esbuild';
const source=fs.readFileSync(new URL('../src/components/JobsPanel.jsx',import.meta.url),'utf8');
const body=source.match(/const createReleaseWatch = async \(event\) => \{([\s\S]*?)\n  \};/)[1];
const requests=[];
for(const approved of [false,true]){
 const handler=Function('releaseApproved','releaseBusy','releaseOwner','releaseRepo','activeWorkspaceId','createJob','setReleaseBusy','setError','setReleaseApproved','setReleaseOwner','setReleaseRepo','setShowReleaseForm','load',`return async event=>{${body}}`)(approved,false,'fixture-org','fixture-repo','fixture-workspace',async payload=>requests.push(payload),()=>{},()=>{},()=>{},()=>{},()=>{},()=>{},async()=>{});
 await handler({preventDefault(){}});
 assert.equal(requests.length,approved?1:0);
}
assert.equal(requests[0].actionType,'releaseWatch');
assert.equal(requests[0].riskCeiling,'read');
assert.deepEqual(requests[0].releaseWatch,{provider:'github-public',owner:'fixture-org',repo:'fixture-repo',approved:true});
assert.equal(requests[0].trigger.cron,'0 * * * *');
assert.match(source,/I approve read-only hourly checks/);
await transform(source,{loader:'jsx'});
console.log('PASS actual watch form handler requires approval and selects fixed provider/repo; createJob is a fixture stub, no live watch created');
