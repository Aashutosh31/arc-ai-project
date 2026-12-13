import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from 'esbuild';
const slots=[];let cursor=0;const effects=[];const listeners=new Map();
let workspace='workspace-a',user='user-a';let pending=[];
const socket={on:(event,handler)=>listeners.set(event,handler),off:event=>listeners.delete(event)};
const hooks={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},
  useRef(initial){const i=cursor++;return slots[i]||=( {current:initial} );},useCallback:fn=>fn,
  useEffect:fn=>effects.push(fn),useContext:()=>({socket,authInfo:{userId:user}}),createContext:()=>({}),createElement:(_,props)=>props.value};
let source=fs.readFileSync(new URL('../src/contexts/ConversationContext.jsx',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
const {code}=await transform(source,{loader:'jsx'});
const inputs={React:hooks,...hooks,SocketContext:{},API_URL:'fixture',useChat:()=>({activateConversation(){}}),
  useWorkspace:()=>({activeWorkspaceId:workspace,workspaceRevision:0}),fetch:()=>new Promise(resolve=>pending.push(data=>resolve({ok:true,json:async()=>data})))};
const Provider=Function(...Object.keys(inputs),`${code};return ConversationProvider;`)(...Object.values(inputs));
const render=()=>{cursor=0;effects.length=0;return Provider({});};
let context=render();let load=context.fetchConversations();
pending.shift()([{_id:'a',title:'Persisted fallback',titleRevision:1}]);await load;
context=render();assert.equal(context.conversations[0].title,'Persisted fallback');
const clean=effects[0]();assert.ok(listeners.has('connect'));
listeners.get('ai:conversation:title')({conversationId:'a',title:'Manual',titleRevision:3,workspaceId:'workspace-a'});
pending.shift()([{_id:'a',title:'Late old model',titleRevision:2}]);await new Promise(r=>setImmediate(r));
context=render();assert.equal(context.conversations[0].title,'Manual');
context.updateConversationTitle('a','Foreign title','workspace-b',99);
assert.equal(render().conversations[0].title,'Manual');
listeners.get('connect')();pending.shift()([{_id:'a',title:'Persisted reconnect title',titleRevision:4}]);await new Promise(r=>setImmediate(r));
assert.equal(render().conversations[0].title,'Persisted reconnect title');
load=render().fetchConversations();workspace='workspace-b';user='user-b';context=render();
const fresh=context.fetchConversations();pending.pop()([{_id:'b',title:'Other account',titleRevision:1}]);await fresh;
pending.shift()([{_id:'a',title:'Stale account response',titleRevision:10}]);await load;
context=render();assert.deepEqual(context.conversations.map(c=>c._id),['b']);clean();
console.log('PASS actual title provider: refresh, reconnect, stale revisions, workspace/account hydration isolation');

// Render the actual native disclosure using local tool evidence.
const React = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { normalizeToolCalls } = await import('../src/lib/conversationHistory.js');
const cardSource = fs.readFileSync(new URL('../src/components/ToolCallCard.jsx', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/export default ToolCallList;/, '').replace(/export /g, '');
const transformed = await transform(cardSource, { loader: 'jsx' });
const styled = new Proxy({}, { get: (_, tag) => () => props => React.createElement(tag, Object.fromEntries(Object.entries(props).filter(([key]) => !key.startsWith('$')))) });
const Card = Function('React', 'memo', 'styled', `${transformed.code};return ToolCallCard;`)(React, fn => fn, styled);
const renderCard = (raw) => renderToStaticMarkup(React.createElement(Card, { call: normalizeToolCalls([raw])[0] }));
const summaryOnly = (html) => html.match(/<summary>[\s\S]*?<\/summary>/)?.[0] ?? '';

const rateLimited = renderCard({
  toolName: 'webSearch',
  status: 'failed',
  output: { provider: 'github-public', status: 'rate_limit', success: false, error: 'GitHub rate-limited the profile lookup.' },
});
assert.ok(rateLimited.startsWith('<details><summary>'), 'native keyboard disclosure starts collapsed');
assert.match(summaryOnly(rateLimited), /GitHub.*Rate limited/);
assert.doesNotMatch(summaryOnly(rateLimited), /Failed|Succeeded/);
assert.doesNotMatch(rateLimited, /<a /, 'a failed result supplies no source link');

const release = renderCard({
  toolName: 'webSearch',
  status: 'success',
  input: { summary: 'Latest release' },
  output: { source: 'GitHub Releases', status: 'completed', title: 'Release v2', url: 'https://github.com/example/project/releases/tag/v2' },
});
assert.match(summaryOnly(release), /GitHub Releases.*Succeeded/);
assert.doesNotMatch(summaryOnly(release), /Open source|Latest release/);
assert.match(release, /href="https:\/\/github.com\/example\/project\/releases\/tag\/v2".*rel="noopener noreferrer"/);
assert.match(release, /Latest release/);

const unknown = renderCard({ toolName: 'webSearch', status: 'unknown', output: { summarized: true } });
assert.match(summaryOnly(unknown), /Web Search/i);
assert.doesNotMatch(summaryOnly(unknown), /Pending|Succeeded|Failed/);
const noResults = renderCard({ toolName: 'webSearch', status: 'no_results' });
assert.match(summaryOnly(noResults), /No results/);
const pendingCard = renderCard({ toolName: 'webSearch', status: 'pending' });
assert.match(summaryOnly(pendingCard), /Pending/);

const attack = '<img src=x onerror=alert(1)><script>alert(1)</script>';
const html = renderCard({ toolName: 'webSearch', status: 'success', input: { query: attack }, output: { title: attack, summary: attack, url: 'javascript:alert(1)' } });
assert.ok(!html.includes('<script>')); assert.ok(!html.includes('<img')); assert.ok(html.includes('&lt;script&gt;'));
assert.doesNotMatch(html, /<a /);
console.log('PASS tool disclosure: evidence-based status, source links, and escaped details');
