const test = require('node:test');
const assert = require('node:assert/strict');
const tool = require('../tools/webSearch');
const TurnDelivery = require('../lib/turnDelivery');
const args = {query:'Latest Android release of fixture-org/webchat',provider:'github-public',owner:'fixture-org',repo:'webchat'};

test('actual public release lookup: sourced success, no result, timeout, rate limit, provider error, next-turn recovery', async () => {
  const original = global.fetch; const warn = console.warn; const logs=[];let mode='success';
  console.warn=(...values)=>logs.push(JSON.stringify(values));
  global.fetch=async(url,options)=>{
    assert.ok(url.startsWith('https://api.github.com/repos/fixture-org/webchat'));
    assert.equal(options.redirect,'error');assert.equal(options.method,'GET');assert.equal(options.headers.Authorization,undefined);
    assert.ok(options.signal instanceof AbortSignal);
    if(mode==='timeout')throw Object.assign(Error('SECRET prompt token'),{name:'TimeoutError'});
    if(mode==='provider_error')throw Error('SECRET response credentials');
    if(mode==='rate_limit')return {ok:false,status:403,headers:{get:key=>key==='x-ratelimit-remaining'?'0':null}};
    if(url.endsWith('/latest'))return mode==='no_results' ? {ok:false,status:404}
      : {ok:true,json:async()=>({id:123,tag_name:'v2.3.4',html_url:'https://evil.invalid',draft:false,prerelease:false})};
    return {ok:true,json:async()=>({private:false,visibility:'public'})};
  };
  try{
    for(mode of ['success','no_results','timeout','rate_limit','provider_error','success']) {
      const output=await tool.execute(args,{});
      assert.equal(output.status,mode==='success'?'completed':mode);
      const evidence=TurnDelivery.searchEvidence(output);
      const calls=[{toolName:'webSearch',status:output.success?'success':'failed',output:evidence}];
      let savedStatus;
      const delivery=new TurnDelivery({Message:{findByIdAndUpdate:async(_,update)=>{savedStatus=update.$set['metadata.turnStatus'];return {}; }},publish:()=>{}});
      delivery.bind(Promise.resolve({_id:'synthetic'}));delivery.complete(calls);await delivery.settle();
      assert.equal(savedStatus,output.success?'completed':'failed');
      if(mode==='success'){
        assert.equal(output.version,'v2.3.4');assert.equal(evidence.url,'https://github.com/fixture-org/webchat/releases/tag/v2.3.4');
      }
    }
    assert.ok(!logs.join('').includes('SECRET'));
    assert.ok(!logs.join('').includes(args.query));
    assert.equal((await tool.execute({query:'WebChat Android latest release'},{})).status,'repository_required');
    assert.equal((await tool.execute({...args,repo:'https://evil.invalid'},{})).status,'invalid_repository');
    mode='success';assert.equal((await tool.execute({query:args.query},{})).version,'v2.3.4');
  }finally{global.fetch=original;console.warn=warn;}
});
test('Wikipedia is labeled, no result is completed, provider errors are failed, raw markup stays text',async()=>{
  const original=global.fetch;
  try{
    global.fetch=async()=>({ok:true,json:async()=>({query:{search:[]}})});
    assert.deepEqual((await tool.execute({query:'synthetic encyclopedia'},{})).status,'no_results');
    global.fetch=async()=>({ok:true,json:async()=>({query:{search:[{title:'<img onerror=alert(1)>',snippet:'Text <script>bad()</script>'}]}})});
    const value=await tool.execute({query:'synthetic encyclopedia'},{});
    assert.equal(value.source,'Wikipedia');assert.ok(value.url.startsWith('https://en.wikipedia.org/wiki/%3C'));
    global.fetch=async()=>({ok:false,status:503});assert.equal((await tool.execute({query:'synthetic'},{})).status,'provider_error');
  }finally{global.fetch=original;}
});
test('an explicit Wikipedia provider wins over release keywords and repository-shaped text',async()=>{
  const original=global.fetch;let called='';
  try{
    global.fetch=async url=>{called=url;return {ok:true,json:async()=>({query:{search:[{title:'Python',snippet:'A language'}]}})};};
    const value=await tool.execute({query:'latest release version of fixture-org/webchat',provider:'wikipedia'},{});
    assert.equal(value.source,'Wikipedia');assert.ok(called.startsWith('https://en.wikipedia.org/'));
  }finally{global.fetch=original;}
});
