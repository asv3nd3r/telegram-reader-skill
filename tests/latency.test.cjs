'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run}=require('../.agents/skills/telegram-reader-skill/scripts/read.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {setTimeout:pause}=require('node:timers/promises');
const feed='https://t.me/s/newsroom',channel='https://t.me/newsroom/',group='https://t.me/news_group/';
const day='2026-06-10T09:00:00Z';
const dates=['--group','@news_group','--via','@newsroom','--since',day.slice(0,10),'--deep'];
const api='https://t.me/api/method?api_hash=test';
const widget=(url,n=50)=>url+'?embed=1&discussion=1&comments_limit='+n;
const stamp=url=>'<a class="tgme_widget_message_date" href="'+url+'"><time datetime="'+day+'"></time></a>';
const text=v=>'<div class="tgme_widget_message_text">'+v+'</div>';
const link=id=>'<a href="'+group+id+'">Reference</a>';
const post=id=>'<div data-post="newsroom/'+id+'">'+stamp(channel+id)+'</div>';
const preview=id=>'<div data-post="news_group/'+id+'" data-peer="group" data-post-id="'+id+'">'+
  text('row '+id)+stamp(group+id)+'</div>';
const reply=(url,id,body='row '+id)=>'<div class="js-widget_message" data-post-id="'+id+'" data-peer="group">'+
  '<div class="tgme_widget_message_bubble">'+text(body)+stamp(url+'?comment='+id)+'</div></div>';
const thread=(url,root,items,total,last,before)=>'<div class="tgme_post_discussion_header_wrap"><a href="'+url+
  '">Source</a><b class="js-header">'+total+' comments</b></div>'+items+
  (before?'<a class="js-messages_more" data-before="'+before+'"></a>':'')+
  '<a class="js-messages_more autoload hide" data-after="'+last+'"></a>'+
  '<form class="js-new_message_form"><input name="peer" value="group"><input name="top_msg_id" value="'+root+
  '"><input name="discussion_hash" value="fixture"></form><script>TWidgetAuth.init({"api_url":"'+api+'"});</script>';
const ids=(start,n)=>Array.from({length:n},(_,i)=>start+i);
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'reader-update-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function stored(dir){
  const files=fs.readdirSync(dir);assert.equal(files.length,1);
  return fs.readFileSync(path.join(dir,files[0]),'utf8');
}
function fake({posts=[5,4,3,2,1],count=14,alter={},timing={},reject,blocked,order=false}={}){
  const trace={requests:[],finish:[],active:0,peak:0,aborted:0};
  async function get(url,fields,signal){
    const kind=url===feed?'feed':url===api?'page':url.startsWith(channel)?'post':url.includes('discussion=')?'thread':'direct';
    const id=Number(url.split('?')[0].split('/').at(-1));
    const name=kind+(id||'');
    const limit=Number(new URL(url).searchParams.get('comments_limit'));
    const key=fields?[url,fields.top_msg_id,fields.before_id].join(':'):url;
    trace.requests.push(key);
    trace.active++;trace.peak=Math.max(trace.peak,trace.active);
    try {
      if (timing[name]) {
        try {await pause(timing[name],null,{signal});}
        catch(e){trace.aborted++;throw e;}
      }
      if (reject===name) throw Error('Preview HTTP 429. No redirects followed.');
      if (blocked===name) return '<script src="https://invalid.example/hcaptcha"></script>';
      if (url===feed) return posts.map(post).join('');
      if (kind==='direct') return preview(id);
      if (kind==='thread'){
        const source=group+id,root=Math.floor(id/100)*100;
        return thread(source,root,reply(source,root+1)+reply(source,root+2),2,root+2);
      }
      const n=kind==='page'?Number(fields.top_msg_id)/100:id;
      const root=n*100,source=channel+n, offset=kind==='page'?Number(fields.before_id)-root-1:null;
      const values=alter[n]||{},rows=ids(root+1,values.count??count)
        .filter(k=>k!==values.omit).map(k=>reply(source,k,values[k]??'row '+k));
      if (kind==='page'){
        assert.equal(fields.method,'loadComments');
        assert.equal(fields.before_id,String(Number(fields.before_id)));
        const start=Math.max(offset-40,0);
        const previous=start?'<a class="js-messages_more" data-before="'+(root+start+1)+'"></a>':'';
        return JSON.stringify({ok:true,comments_cnt:rows.length,comments_html:previous+rows.slice(start,offset).join('')});
      }
      assert.equal(kind,'post');
      const last=root+(values.count??count);
      return thread(source,root,rows.slice(-limit).join(''),rows.length,last,rows.length>limit?last-limit+1:null);
    }finally{
      trace.active--;trace.finish.push(name);
    }
  }
  return {get,trace};
}
function datedFeed(size,dateFor,extra=()=> '') {
  const {get}=fake({count:1}), widgets=[];
  return {widgets,async read(url,...args){
    if (!url.startsWith(feed)){
      if (url.startsWith(channel)) widgets.push(Number(new URL(url).pathname.split('/').at(-1)));
      return get(url,...args);
    }
    const before=Number(new URL(url).searchParams.get('before'))||size+1;
    const first=Math.max(1,before-20);
    const more=first>1?'<a class="js-messages_more" data-before="'+first+'" href="/s/newsroom?before='+first+'"></a>':'';
    return ids(first,before-first).map(id=>post(id).replace(day,dateFor(id)+'T09:00:00Z')
      .replace('</div>',extra(id)+'</div>')).join('')+more;
  }};
}
test('a full lookahead cannot displace requested days, older sources or their links',async()=>{
  const dateFor=id=>id>15?'2026-06-12':id>12?'2026-06-11':id>10?'2026-06-10':'2026-06-09';
  const scenario=datedFeed(140,dateFor,id=>id===16?text(link(999901)):id===15?text(link(1501)):'');
  const r=await run([...dates,'--until','2026-06-11'],scenario.read);
  assert.equal(r.feedPages,7);
  assert.equal(r.posts,100);
  assert.deepEqual(scenario.widgets,[...ids(1,15).reverse(),...ids(56,85).reverse()]);
  assert.equal(r.linkedTargets,1);
  assert.equal(r.linkedThreads,0);
  assert.deepEqual(r.issues,[{reason:'post_limit'}]);
});
test('a window that fits keeps newest-first source order across dates',async()=>{
  const scenario=datedFeed(100,id=>id>15?'2026-06-11':id>10?'2026-06-10':'2026-06-09');
  const r=await run(dates,scenario.read);
  assert.deepEqual(scenario.widgets,ids(1,100).reverse());
  assert.equal(r.issues,undefined);
});
test('a ten-page feed limit cannot establish that an older window is empty',async()=>{
  const scenario=datedFeed(201,id=>id>1?'2026-06-20':'2026-06-10');
  const r=await run(dates,scenario.read);
  assert.equal(r.feedPages,10);
  assert.equal(r.requests,10);
  assert.equal(r.posts,0);
  assert.deepEqual(r.issues,[{reason:'feed_limit'}]);
  assert.equal(r.noPostsInWindow,undefined);
});
test('a warm deep read preserves all matched IDs and thread structure under out-of-order completion',async t=>{
  const dir=temp(t), args=dates.concat('--cache',dir,'--cache-text');
  const initial=fake(),cold=await run(args,initial.get);
  assert.equal(initial.trace.peak,1);
  const again=fake({timing:{post4:32,post3:2,post2:4}});
  const out=await run(args,again.get);
  assert.equal(again.trace.peak,2);
  assert.ok(again.trace.finish.indexOf('post3')<again.trace.finish.indexOf('post4'));
  assert.deepEqual(again.trace.requests,[feed,widget(channel+5,10),group+'500?embed=1',
    ...[4,3,2,1].map(n=>widget(channel+n,10))]);
  assert.equal(out.requests,again.trace.requests.length);
  assert.deepEqual(out.sources,cold.sources);
  assert.deepEqual(out.rows,cold.rows);
  assert.equal(out.cache.reusedInRange,20);
  assert.equal(out.cache.saved,true);
  assert.equal(out.fullGroupCount,null);
  assert.equal(again.trace.active,0);
});
test('live overlap keeps new replies, edits and the original first source for shared links',async t=>{
  const dir=temp(t), args=dates.concat('--cache',dir,'--changes','--compact');
  const initial=await run(args,fake().get);
  const alter={4:{count:15,415:link(701)},3:{314:link(702)},1:{count:15}};
  const later=fake({alter,timing:{post4:25,post3:1,post2:3}});
  const out=await run(args,later.get);
  assert.equal(out.cache.saved,true);
  assert.equal(out.changes.added,5);
  assert.deepEqual(out.changes.editedIds,['314']);
  assert.equal(out.counts.rows,initial.counts.rows+5);
  assert.deepEqual(out.rows.map(r=>r[0]),['115','314','415','700','701','702']);
  assert.equal(out.sources['700'].from,'415');
  assert.equal(out.linkedThreads,1);
  assert.ok(!later.trace.requests.includes(group+'702?embed=1'));
  const stable=await run(args,fake({alter}).get);
  assert.deepEqual(stable.rows,[]);
  assert.deepEqual(stable.changes,{baseline:false,added:0,edited:0,notSeen:[]});
  assert.doesNotMatch(stored(dir),/row |data-peer|api_hash|fixture/);
});
test('fall back to real cursors after a burst, keeping at most two pages in flight',async t=>{
  const dir=temp(t),args=dates.concat('--cache',dir,'--changes');
  await run(args,fake().get);
  const change=fake({alter:{4:{count:30}},timing:{post4:3,post3:40,page:4,post2:2}});
  const r=await run(args,change.get);
  assert.equal(change.trace.peak,2);
  assert.ok(change.trace.requests.includes(api+':400:421'));
  assert.equal(r.changes.added,16);
  assert.equal(r.cache.saved,true);
  assert.equal(r.rows.length,16);
  assert.equal(r.counts.rows,86);
  assert.equal(change.trace.active,0);
});
test('changed or absent sources never result in requests for stale channel links',async t=>{
  const dir=temp(t),args=dates.concat('--cache',dir,'--changes');
  await run(args,fake().get);
  const f=fake({posts:[6,5,3,2]});
  const result=await run(args,f.get);
  assert.equal(result.changes.added,14);
  assert.equal(result.changes.notSeen.length,28);
  assert.ok(!f.trace.requests.some(u=>u.includes('/newsroom/4?')||u.includes('/newsroom/1?')));
  assert.ok(f.trace.requests.includes(widget(channel+6)));
});
test('denial in a prefetched widget cancels the other request and keeps the baseline',async t=>{
  const dir=temp(t),args=dates.concat('--cache',dir,'--changes');
  await run(args,fake().get);
  const original=stored(dir);
  for (const opts of [{reject:'post3'},{blocked:'post3'},{reject:'post4'}]){
    const f=fake({...opts,timing:opts.reject==='post4'?{post4:2,post3:150}:{post4:150,post3:2}});
    const r=await run(args,f.get);
    assert.match(r.stopped,/429|verification/);
    assert.equal(f.trace.active,0);
    assert.equal(f.trace.aborted,1);
    assert.equal(f.trace.peak,2);
    assert.equal(r.cache.saved,false);
    assert.equal(r.changes.notSeen,null);
    assert.equal(stored(dir),original);
    assert.ok(!f.trace.requests.includes(widget(channel+2,10)));
  }
});
test('a first deep scan overlaps widgets while explicit refreshes and expired scans stay serial',async t=>{
  const args=dates.concat('--cache',temp(t),'--changes'), clock=Date.now;
  try{
    for(const [flags,peak] of [[[],2],[['--refresh'],1],[[],1]]){
      const f=fake({timing:{post4:4,post3:2}});
      const r=await run(args.concat(flags),f.get);
      assert.equal(f.trace.peak,peak);
      assert.equal(r.cache.reusedRows,0);
      if(flags.length)Date.now=()=>clock()+86401000;
    }
  }finally {Date.now=clock;}
});
test('a metadata-only cache keeps the first 50 if the user needs the original bodies',async t=>{
  const dir=temp(t),args=dates.concat('--cache',dir), source={count:50};
  const first=await run(args,fake(source).get);
  const probe=fake(source),again=await run(args,probe.get);
  assert.equal(again.requests,first.requests);
  assert.deepEqual(again.rows,first.rows);
  assert.equal(again.counts.rows,250);
  assert.ok(probe.trace.requests.includes(widget(channel+5,50)));
  assert.ok(!probe.trace.requests.some(key=>key.startsWith(api)));
  const changes=fake(source),delta=await run(args.concat('--changes'),changes.get);
  assert.ok(changes.trace.requests.includes(widget(channel+5,10)));
  assert.deepEqual(delta.rows,[]);
});
test('an empty service error cannot replace the last good change baseline',async t=>{
  const dir=temp(t),args=dates.concat('--cache',dir,'--changes');
  await run(args,fake().get);
  const initial=stored(dir);
  for (const empty of [Error(''),Error('   '),null,undefined]){
    const f=fake();
    const r=await run(args,async (url,...args)=>{
      if (url===widget(channel+3,10)) throw empty;
      return f.get(url,...args);
    });
    assert.ok(r.stopped?.trim());
    assert.equal(r.changes.notSeen,null);
    assert.equal(r.cache.saved,false);
    assert.equal(stored(dir),initial);
  }
  const recovered=await run(args,fake({alter:{1:{count:15}}}).get);
  assert.equal(recovered.changes.added,1);
  assert.equal(recovered.rows[0][0],'115');
});
test('delayed old references and partial failures retain the previous baseline',async t=>{
  const dir=temp(t),args=dates.concat('--cache',dir,'--changes');
  const config={alter:{1:{101:link(701)}}};
  await run(args,fake(config).get);
  const original=stored(dir);
  const out=await run(args,fake({...config,reject:'thread701',timing:{post4:5}}).get);
  assert.match(out.stopped,/429/);
  assert.equal(out.cache.saved,false);
  assert.deepEqual(stored(dir),original);
  const good=await run(args,fake(config).get);
  assert.equal(good.linkedThreads,1);
  assert.equal(good.counts.rows,73);
  assert.deepEqual(good.rows,[]);
});
test('built-in transport spaces live starts and stops a queued widget on HTTP 429',async t=>{
  const dir=temp(t),args=dates.concat('--cache',dir,'--changes');
  await run(args,fake().get);
  const before=stored(dir), previous=global.fetch;
  const starts=[],fixture=fake();
  try{
    global.fetch=async (url,init)=>{
      starts.push([url,performance.now()]);
      if (url===widget(channel+4,10)) return new Response(null,{status:429});
      const html=await fixture.get(url,undefined,init.signal);
      return new Response(html,{headers:{'content-type':'text/html'}});
    };
    const r=await run(args);
    assert.match(r.stopped,/HTTP 429/);
    assert.equal(r.changes.notSeen,null);
    assert.equal(stored(dir),before);
    assert.deepEqual(starts.map(s=>s[0]),[feed,widget(channel+5,10),group+'500?embed=1',widget(channel+4,10)]);
    for(let i=1;i<starts.length;i++)assert.ok(starts[i][1]-starts[i-1][1]>=199);
  }finally{global.fetch=previous;}
});
test('a lookahead timeout immediately stops its sibling and keeps the old baseline',async t=>{
  const dir=temp(t),args=dates.concat('--cache',dir,'--changes');
  await run(args,fake().get);
  const before=stored(dir),f=fake({timing:{post4:200}});
  const result=await run(args,async (url,...params)=>{
    if (url!==widget(channel+3,10)) return f.get(url,...params);
    await pause(2);
    throw new DOMException('Request timed out','TimeoutError');
  });
  assert.match(result.stopped,/timed out/);
  assert.equal(f.trace.active,0);
  assert.equal(f.trace.aborted,1);
  assert.equal(result.cache.saved,false);
  assert.equal(result.changes.notSeen,null);
  assert.equal(stored(dir),before);
  assert.ok(!f.trace.requests.includes(widget(channel+2,10)));
});
test('a large metadata replay leaves budget for an older linked conversation',async t=>{
  const args=dates.concat('--cache',temp(t));
  const config={posts:ids(1,90).reverse(),count:58,alter:{1:{101:link(9701)}}};
  const base=fake(config),again=fake(config);
  const first=await run(args,base.get);
  const repeat=await run(args,again.get);
  assert.equal(first.cache.saved,true);
  assert.equal(repeat.cache.saved,true);
  assert.equal(repeat.linkedThreads,1);
  assert.equal(repeat.counts.rows,5223);
  assert.equal(repeat.requests,185);
  assert.deepEqual(repeat.rows,first.rows);
  assert.equal(repeat.requests,first.requests);
  assert.deepEqual(again.trace.requests.sort(),base.trace.requests.sort());
});
test('uncached and empty-cache starts match serial rows, sources and real cursors on three-page discussions',async t=>{
  const cfg={count:96,alter:{4:{401:link(701)},3:{396:link(702)}}};
  const serial=fake(cfg);
  const original=await run(dates.concat('--cache',temp(t),'--refresh','--compact'),serial.get);
  assert.equal(original.counts.rows,483);
  assert.equal(original.sources['700'].from,'401');
  for(const flags of [[],['--cache',temp(t),'--changes']]){
    const f=fake({...cfg,timing:{post4:18,post3:2,post2:10,page:1}});
    const out=await run(dates.concat('--compact',...flags),f.get);
    assert.equal(f.trace.peak,2);
    assert.equal(f.trace.active,0);
    assert.equal(out.stopped,undefined);
    assert.equal(out.issues,undefined);
    assert.equal(out.requests,original.requests);
    assert.equal(out.fullGroupCount,null);
    assert.deepEqual(out.rows,original.rows);
    assert.deepEqual(out.sources,original.sources);
    assert.deepEqual(f.trace.requests.slice().sort(),serial.trace.requests.slice().sort());
    assert.ok(f.trace.finish.indexOf('post3')<f.trace.finish.indexOf('post4'));
    assert.deepEqual(f.trace.requests.filter(k=>k.startsWith(api+':400:')),[api+':400:447',api+':400:407']);
    assert.ok(!f.trace.requests.some(k=>k.endsWith('comments_limit=10')));
    if(flags.length){
      assert.equal(out.cache.state,'cold');
      assert.equal(out.cache.reusedRows,0);
      assert.equal(out.cache.saved,true);
      assert.equal(out.changes.baseline,true);
      const warm=await run(dates.concat(...flags),fake(cfg).get);
      assert.equal(warm.cache.state,'warm');
      assert.deepEqual(warm.rows,[]);
      assert.equal(warm.counts.rows,original.counts.rows);
    }else assert.equal(out.cache,undefined);
  }
});
test('the current group must be verified before the next cold widget can start',async()=>{
  const f=fake();
  await assert.rejects(run(dates,async(url,...args)=>{
    const html=await f.get(url,...args);
    return url===group+'500?embed=1'?html.replace('data-peer="group"','data-peer="unrelated"'):html;
  }),/does not match/);
  assert.deepEqual(f.trace.requests,[feed,widget(channel+5),group+'500?embed=1']);
});
test('cold lookahead denial cancels pending work and never creates a partial baseline',async t=>{
  for(const opts of [{reject:'post3'},{blocked:'post3'}]){
    const dir=temp(t), f=fake({...opts,timing:{post4:150,post3:2}});
    const r=await run(dates.concat('--cache',dir,'--changes'),f.get);
    assert.match(r.stopped,/429|verification/);
    assert.equal(r.cache.saved,false);
    assert.equal(r.counts.rows,14);
    assert.equal(f.trace.aborted,1);
    assert.equal(f.trace.active,0);
    assert.equal(f.trace.peak,2);
    assert.equal(f.trace.requests.length,5);
    assert.deepEqual(fs.readdirSync(dir),[]);
  }
});
test('a cold pagination error stops the other widget with no later requests',async t=>{
  const dir=temp(t),f=fake({alter:{4:{count:58}},timing:{post4:2,post3:100,page:2},reject:'page'});
  const r=await run(dates.concat('--cache',dir),f.get);
  assert.match(r.stopped,/HTTP 429/);
  assert.equal(r.cache.saved,false);
  assert.equal(f.trace.active,0);
  assert.equal(f.trace.aborted,1);
  assert.deepEqual(f.trace.requests.slice(-3),[widget(channel+4),widget(channel+3),api+':400:409']);
  assert.deepEqual(fs.readdirSync(dir),[]);
});
test('ordinary recent-only scans still run in sequence and do not follow discussion links',async()=>{
  const f=fake({alter:{4:{406:link(701)}},timing:{post4:4,post3:2}});
  const r=await run(dates.filter(key=>key!=='--deep'),f.get);
  assert.equal(f.trace.peak,1);
  assert.equal(r.mode,'recent');
  assert.equal(r.linkedThreads,0);
  assert.equal(r.counts.rows,70);
});
test('near the request cap a long current thread keeps its last page before another widget',async t=>{
  // Two long discussions use 200 requests, plus one feed and one group check.
  // The third needs exactly the 54 remaining requests. A fourth would not fit.
  const lengths=[0,1,54,100,100];
  for(const flags of [[],['--cache',temp(t),'--changes']]){
    const requests=[];
    const r=await run(dates.concat(flags),async (url,form)=>{
      requests.push(url);
      if(url===feed)return [4,3,2,1].map(post).join('');
      if(url===group+'4000?embed=1')return preview(4000);
      if(url===api){
        const root=Number(form.top_msg_id),id=Number(form.before_id)-1,n=root/1000;
        const more=id>root+1?'<a class="js-messages_more" data-before="'+id+'"></a>':'';
        return JSON.stringify({ok:true,comments_cnt:lengths[n],comments_html:reply(channel+n,id)+more});
      }
      const n=Number(new URL(url).pathname.split('/').at(-1)),root=1000*n,id=root+lengths[n];
      return thread(channel+n,root,reply(channel+n,id),lengths[n],id,id);
    });
    assert.match(r.stopped,/budget/);
    assert.equal(r.requests,256);
    assert.equal(requests.length,256);
    assert.equal(requests.at(-1),api);
    assert.ok(!requests.includes(widget(channel+1)));
    assert.equal(r.postThreads,3);
    assert.equal(r.counts.rows,254);
    assert.ok(r.rows.some(row=>row[0]==='2001'));
    if(flags.length){
      assert.equal(r.cache.saved,false);
      assert.deepEqual(fs.readdirSync(flags[1]),[]);
    }
  }
});
test('built-in transport paces a fast uncached read and stops a queued first page on denial',async()=>{
  const previous=global.fetch,starts=[],fixture=fake();
  try{
    global.fetch=async (url,init)=>{
      starts.push([url,performance.now()]);
      if(url===widget(channel+4)) return new Response(null,{status:429});
      const html=await fixture.get(url,undefined,init.signal);
      return new Response(html,{headers:{'content-type':'text/html'}});
    };
    const r=await run(dates.concat('--fast'));
    assert.match(r.stopped,/HTTP 429/);
    assert.equal(r.cache,undefined);
    assert.deepEqual(starts.map(([url])=>url),[feed,widget(channel+5),group+'500?embed=1',widget(channel+4)]);
    for(let i=1;i<starts.length;i++)assert.ok(starts[i][1]-starts[i-1][1]>=199);
  }finally{global.fetch=previous;}
});
test('fast and ordinary first reads select the same pages and surface blank display labels',async()=>{
  const settings={count:58,alter:{4:{401:link(701)}}};
  async function scan(flags){
    const fixture=fake(settings);
    const result=await run(dates.concat(flags),async(...params)=>{
      const raw=await fixture.get(...params);
      if(!params[0].startsWith(channel)) return raw;
      return raw.replace('<div class="tgme_widget_message_bubble">',
        '<div class="tgme_widget_message_bubble"><span class="tgme_widget_message_author_name">Visible</span>');
    });
    return {result,requests:fixture.trace.requests.slice().sort()};
  }
  const normal=await scan(['--compact']), fast=await scan(['--fast','--compact']);
  assert.deepEqual(fast,normal);
  assert.deepEqual(fast.result.authors,['Visible']);
  assert.equal(fast.result.missingAuthorLabels,fast.result.counts.rows-5);
  const capped=(await scan(['--fast','--compact','--max-bytes','1850'])).result;
  assert.ok(capped.output?.returned>0 && capped.output.returned<capped.output.available);
  assert.equal(capped.missingAuthorLabels,capped.rows.filter(row=>row[4]===null).length);
  const summary=(await scan(['--summary'])).result;
  assert.equal(summary.missingAuthorLabels,undefined);
  assert.deepEqual(summary.counts,fast.result.counts);
});
test('fast is a deep date search option only',async t=>{
  const dir=temp(t);
  for(const args of [dates.slice(0,-1),['@newsroom'],['--group',group+123],dates.concat('--cache',dir,'--refresh')]){
    const f=fake();
    await assert.rejects(run(args.concat('--fast'),f.get));
    assert.equal(f.trace.requests.length,0);
  }
});
test('full cold reads allow a wider start gap while summaries and fast reads use the short gap',async()=>{
  const previous=global.fetch, delay=global.setTimeout;
  const perf=Object.getOwnPropertyDescriptor(global,'performance');
  let clock=0;
  try{
    Object.defineProperty(global,'performance',{configurable:true,value:{now:()=>clock}});
    global.setTimeout=(fn,ms)=>{clock+=ms;queueMicrotask(fn);};
    for(const [flags,gap] of [[[],1000],[['--compact'],1000],[['--fast'],200],[['--summary'],200]]){
      const starts=[],fixture=fake({posts:[5]});
      global.fetch=async (url,init)=>{
        starts.push(clock);
        const html=await fixture.get(url,undefined,init.signal);
        return new Response(html,{headers:{'content-type':'text/html'}});
      };
      const out=await run(dates.concat(flags));
      assert.equal(out.counts.rows,14);
      assert.deepEqual(starts,[starts[0],starts[0]+gap,starts[0]+gap*2]);
    }
  }finally{
    Object.defineProperty(global,'performance',perf);
    global.fetch=previous;
    global.setTimeout=delay;
  }
});
