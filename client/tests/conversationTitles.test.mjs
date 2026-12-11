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

// Render actual expanded tool-card JSX with a malicious fixture, never browser HTML.
const React = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const cardSource = fs.readFileSync(new URL('../src/components/ToolCallCard.jsx', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/export default ToolCallList;/, '').replace(/export /g, '');
const transformed = await transform(cardSource, { loader: 'jsx' });
const styled = new Proxy({}, { get: (_, tag) => () => props => React.createElement(tag, Object.fromEntries(Object.entries(props).filter(([key]) => !key.startsWith('$')))) });
const Card = Function('React', 'memo', 'useState', 'styled', `${transformed.code};return ToolCallCard;`)(React, fn => fn, () => [true, () => {}], styled);
const attack = '<img src=x onerror=alert(1)><script>alert(1)</script>';
const html = renderToStaticMarkup(React.createElement(Card, { call: { toolName: 'webSearch', status: 'success', input: { query: attack }, output: { title: attack, summary: attack } } }));
assert.ok(!html.includes('<script>')); assert.ok(!html.includes('<img')); assert.ok(html.includes('&lt;script&gt;'));
console.log('PASS untrusted tool evidence renders as escaped text');
