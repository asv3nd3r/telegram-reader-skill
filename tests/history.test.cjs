'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {run}=require('../.agents/skills/telegram-reader-skill/scripts/read.cjs');
global.fetch=async()=>{throw Error('Unexpected network call');};
const g='https://t.me/sample_chat/', f='https://t.me/sample_feed/', feed='https://t.me/s/sample_feed';
const when='2026-01-02T19:45:00Z';
const group=['--group','@sample_chat','--since','2026-01-02','--tz','Europe/Moscow'];
const base=[...group,'--via',f+42,'--deep'];
const api='https://t.me/api/method?api_hash=fixture';
const text=t=>'<div class="tgme_widget_message_text">'+t+'</div>';
const stamp=(href,date)=>'<a class="tgme_widget_message_date" href="'+href+'"><time datetime="'+date+'"></time></a>';
const link=href=>'<a href="'+href+'">jump</a>';
function row(id,url,{at=when,peer='p1',body='Repeated text',album=[],parent,extra=''}={}) {
  const markup=album.map(k=>'<a class="grouped_media_wrap" href="'+g+k+'?single"></a>').join('');
  return '<div class="js-widget_message" data-peer="'+peer+'" data-post-id="'+id+'" '+
    (url?'':'data-post="sample_chat/'+id+'"')+'><div class="tgme_widget_message_bubble">'+
    (parent?'<a class="js-reply_to" data-reply-to="'+parent+'">'+text(link(g+999))+'</a>':'')+
    '<span class="tgme_widget_message_author_name">A Tester</span>'+text(body)+markup+extra+
    stamp(url?url+'?comment='+id:g+id,at)+'</div></div>';
}
function header(url,root,items,total,latest,before='',peer='p1') {
  return '<div class="tgme_post_discussion_header_wrap"><span class="js-header">'+total+
    ' comments</span>'+link(url)+'</div>'+items+
    (before?'<div class="js-messages_more" data-before="'+before+'"></div>':'')+
    (latest?'<div class="js-messages_more autoload hide" data-after="'+latest+'"></div>':'')+
    '<form class="js-new_message_form"><input name="peer" value="'+peer+'"><input name="top_msg_id" value="'+root+'">'+
    '<input name="discussion_hash" value="not_for_output"></form>'+
    '<script>TWidgetAuth.init({"api_url":"'+api+'"});</script>';
}
const fragment=(html,n)=>JSON.stringify({ok:true,comments_cnt:n,comments_html:html});
const post=(id,at=when,body='')=>'<div data-post="sample_feed/'+id+'">'+text(body)+stamp(f+id,at)+'</div>';
const more=id=>'<a class="js-messages_more" data-before="'+id+'" href="/s/sample_feed?before='+id+'"></a>';
const page=(url,num=50)=>url+'?embed=1&discussion=1&comments_limit='+num;
function play(args,pages,calls=[]) {
  return run(args,async(url,fields)=>{
    // Only selected-post deep mode needs an extra page to inspect the exact post.
    if (url===feed+'/42' && args.includes('--deep')) return post(42);
    calls.push([url,fields]);
    assert.ok(pages.length,'Unexpected network request');
    const next=pages.shift();
    if (next instanceof Error) throw next;
    return next;
  });
}
function folder(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'reader cache '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function cacheFile(dir) {
  const files=fs.readdirSync(dir);
  assert.equal(files.length,1);
  return path.join(dir,files[0]);
}
const numbers=n=>Array.from({length:n},(_,i)=>11+i);
function listing(ids,{updates={},full=false,after,top=10}={}) {
  const url=f+42, raw=id=>row(id,url,updates[id]);
  const recent=full?ids:ids.slice(-top), older=ids.slice(0,ids.length-recent.length);
  return [header(url,10,recent.map(raw).join(''),ids.length,after??ids.at(-1),older.length?recent[0]:null),
    row(10),...(older.length?[fragment(older.map(raw).join(''),ids.length)]:[])];
}
test('reject unsupported combinations and invalid ranges before any request',async()=>{
  const calls=[];
  for (const args of [group,[...group,'--via','@sample_chat'],[...group,g+1,'--via',f+2,'--lookback','1'],
    [...group,g+1,'--lookahead','9'],[...group,'@sample_feed'],[...group,g+1,f+2],
    [...group,g+'1?comment=9'],[...group,'--via','@sample_feed','--lookback','91'],
    [...group,'--via','@sample_feed','--lookback','-1'],[...base,'--until','2026-01-01'],
    [...base,'--until','2026-02-03'],[...base,'--until','2026-02-30'],[...base,'--max-bytes','255'],
    [...base,'--changes'],[...base,'--cache-text'],[...base,'--refresh'],[...base,'--limit','1'],
    [...base,'--deep'],[...base,'--cache',''],[...base,'--cache','tmp','--changes','--summary'],
    [...base,'--via','@sample_feed'],['--group',g+1,'--since','2026-01-01','--tz','Bad/zone'],
    ['--group',g+1,'--deep'],['@sample_feed','--cache','abc']])
    await assert.rejects(play(args,[],calls));
  assert.equal(calls.length,0);
});
test('local midnight, same-text replies, actual feed links and older posts',async()=>{
  const calls=[],url=f+42;
  const data=await play([...group,'--via','@sample_feed'],[
    post(44,'2026-01-03T00:00:00Z')+more(44),
    post(42,'2025-12-26T00:00:00Z')+post(40,'2025-12-25T00:00:00Z')+more(40),
    header(url,10,row(11,url,{at:'2026-01-01T20:59:59Z'})+row(12,url,{at:'2026-01-01T21:00:00Z'})+
      row(13,url,{at:'2026-01-02T20:59:59Z'})+row(14,url,{at:'2026-01-02T21:00:00Z'}),4,14),row(10)
  ],calls);
  assert.deepEqual(calls.map(c=>c[0]),[feed,feed+'?before=44',page(url),g+'10?embed=1']);
  assert.deepEqual(data.rows.map(r=>r[0]),['12','13']);
  assert.equal(data.counts.post,2);
  assert.equal(data.sources['10'].day,'2025-12-26');
  assert.equal(data.status,'partial');
  assert.equal(data.fullGroupCount,null);
});
test('calendar selection uses IANA time zones across DST, including the repeated hour',async()=>{
  const d=['--group','@sample_chat','--via',f+42,'--since','2026-11-01','--tz','America/New_York'];
  const times=['2026-11-01T03:59:59Z','2026-11-01T04:00:00Z','2026-11-01T05:30:00Z',
    '2026-11-01T06:30:00Z','2026-11-02T04:59:59Z','2026-11-02T05:00:00Z'];
  const r=await play(d,[header(f+42,10,times.map((at,i)=>row(11+i,f+42,{at})).join(''),6,16),row(10)]);
  assert.deepEqual(r.rows.map(x=>x[0]),['12','13','14','15']);
});
test('deep search follows visible references from older pages and later conversations exactly once',async()=>{
  const calls=[],url=f+42;
  const result=await play([...group,'--via','@sample_feed','--deep'],[
    post(42,'2026-01-04T00:00:00Z'),header(url,10,row(13,url,{at:'2026-01-04T00:10:00Z'}),2,13,13),
    row(10),fragment(row(12,url,{at:'2026-01-04T00:01:00Z',body:link(g+31)+link(g+31)}),2),
    row(31),header(g+31,30,row(31,g+31),1,31),row(30,null,{body:link(g+41)}),
    row(41),header(g+41,40,row(41,g+41),1,41),row(40,null,{body:link(g+30)+link(g+13)})
  ],calls);
  assert.deepEqual(result.rows.map(r=>r[0]),['30','31','40','41']);
  assert.deepEqual(result.counts,{rows:4,ids:4,post:0,seed:0,link:4});
  assert.equal(result.sources['30'].from,'12');
  assert.equal(result.sources['40'].from,'30');
  assert.equal(calls.length,10);
  assert.equal(calls[3][0],api);
  assert.equal(calls[3][1].before_id,'13');
  assert.doesNotMatch(JSON.stringify(result),/api_hash|discussion_hash|not_for_output/);
});
test('no link traversal for quick scans, external, malformed, private, comment or quoted links',async()=>{
  const url=f+42;
  const junk=['https://example.org/sample_chat/23','https://t.me.evil/sample_chat/24','https://t.me/other/25',
    'https://t.me/c/988/26',g+'27?comment=1',g+'28/../29','https://u@t.me/sample_chat/33',
    'https://t.me/sample_chat/0','tg://resolve?domain=other&post=31','http://127.0.0.1/','javascript:alert(1)'];
  for (const deep of [true,false]) {
    const calls=[],body=junk.map(link).join('')+(deep?'':link(g+123));
    const r=await play(deep?base:base.slice(0,-1),[
      header(url,10,row(12,url,{body,parent:10}),deep?1:2,12,deep?'':12),row(10)
    ],calls);
    assert.equal(calls.length,2);
    assert.equal(r.recentOnly,deep?0:1);
    assert.equal(r.linkedTargets,0);
    assert.equal(r.rows.length,1);
  }
});
test('report media members separately without visiting photo links',async()=>{
  const url=f+42,calls=[];
  const r=await play(base,[header(url,10,row(11,url,{album:[11,12,13]})+row(14,url,{body:link(g+13)}),4,14),row(10)],calls);
  assert.equal(calls.length,2);
  assert.equal(r.counts.ids,4);
  assert.deepEqual(r.rows[0][7],['11','12','13']);
  assert.equal(r.counts.rows,2);
  assert.equal(r.issues,undefined);
});
test('metadata-only repeat checks live overlap, detects both new and edited rows and keeps the baseline',async t=>{
  const dir=folder(t), args=base.concat('--cache',dir,'--changes');
  const first=await play(args,listing(numbers(15)));
  assert.equal(first.rows.length,15);
  assert.equal(first.changes.baseline,true);
  const file=cacheFile(dir);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/Repeated text|A Tester|api_hash|not_for_output/);
  if (process.platform!=='win32') assert.equal(fs.statSync(file).mode&0o077,0);
  const updates={24:{body:'Revised'}},calls=[];
  const warm=await play(args,listing(numbers(16),{updates}),calls);
  assert.equal(calls[0][0],page(f+42,10));
  assert.equal(calls.length,2);
  assert.equal(warm.cache.reusedRows,6);
  assert.equal(warm.counts.rows,16);
  assert.deepEqual(warm.changes,{baseline:false,added:1,edited:1,editedIds:['24'],notSeen:[]});
  assert.deepEqual(warm.rows.map(r=>[r[0],r[5]]),[['24','Revised'],['26','Repeated text']]);
  const same=await play(args,listing(numbers(16),{updates}));
  assert.deepEqual(same.rows,[]);
  assert.equal(same.changes.added,0);
  assert.equal(same.changes.edited,0);
  assert.equal(same.cache.saved,true);
});
test('text cache replays the same rows and still reads the current page, metadata re-fetches bodies',async t=>{
  for (const text of [true,false]) {
    const dir=folder(t), args=base.concat('--cache',dir,text?['--cache-text']:[]);
    const x=await play(args,listing(numbers(20)));
    const y=await play(args,listing(numbers(20)));
    assert.deepEqual(y.rows,x.rows);
    assert.deepEqual(y.sources,x.sources);
    assert.equal(y.requests,text?3:4);
    assert.equal(y.cache.reusedRows,text?10:0);
    const stored=fs.readFileSync(cacheFile(dir),'utf8');
    assert.equal(stored.includes('Repeated text'),text);
    assert.doesNotMatch(stored,/not_for_output|api_hash/);
  }
});
test('cache of selected text excludes replies outside the calendar range',async t=>{
  const dir=folder(t);
  const r=await play([...base,'--cache',dir,'--cache-text'],listing(numbers(3),{
    updates:{11:{at:'2025-12-31T19:00:00Z',body:'Do not keep this'}}}));
  assert.equal(r.counts.rows,2);
  assert.doesNotMatch(fs.readFileSync(cacheFile(dir),'utf8'),/Do not keep this/);
});
test('lost cursor, count decrease and a change outside the overlap trigger safe rechecks',async t=>{
  const dir=folder(t), args=base.concat('--cache',dir,'--changes');
  await play(args,listing(numbers(15)));
  const missed=await play(args,listing(numbers(29)));
  assert.equal(missed.cache.reusedThreads,0);
  assert.equal(missed.changes.added,14);
  const items=numbers(29).slice(1);
  const dropped=await play(args,listing(items));
  assert.equal(dropped.requests,4);
  assert.deepEqual(dropped.changes.notSeen,['11']);
  const updates={12:{body:'Old correction'}};
  const refreshed=await play(args.concat('--refresh'),listing(items,{updates}));
  assert.equal(refreshed.cache.reusedRows,0);
  assert.equal(refreshed.changes.edited,1);
  assert.deepEqual(refreshed.rows.map(r=>r[0]),['12']);
});
test('summary is never used as a delivered baseline and does not swallow changes',async t=>{
  const args=base.concat('--cache',folder(t));
  const summary=await play(args.concat('--summary'),listing(numbers(16)));
  assert.equal(summary.rows,undefined);
  const first=await play(args.concat('--changes'),listing(numbers(16)));
  assert.equal(first.changes.baseline,true);
  assert.equal(first.rows.length,16);
  await play(args.concat('--summary'),listing(numbers(17)));
  const delta=await play(args.concat('--changes'),listing(numbers(17)));
  assert.equal(delta.changes.added,1);
  assert.equal(delta.rows[0][0],'27');
});
test('an unavailable discussion, aborted page or byte limit never silently advances the baseline',async t=>{
  const dir=folder(t),args=base.concat('--cache',dir,'--changes');
  await play(args,listing(numbers(15)));
  const filepath=cacheFile(dir), saved=fs.readFileSync(filepath);
  const empty=await play(args,['<html></html>']);
  assert.equal(empty.issues[0].reason,'discussion_unavailable');
  assert.equal(empty.changes.notSeen,null);
  const denied=listing(numbers(35));
  denied[2]=Error('Preview HTTP 429. No redirects followed.');
  await assert.rejects(play(args,denied),/429/);
  const short=await play(args.concat('--max-bytes','1100'),listing(numbers(35),{updates:{18:{body:'X'.repeat(3000)}}}));
  assert.ok(Buffer.byteLength(JSON.stringify(short))+1<=1100);
  assert.equal(short.output?.reason||short.reason,'max_bytes');
  assert.deepEqual(fs.readFileSync(filepath),saved);
  const final=await play(args,listing(numbers(35)));
  assert.equal(final.changes.added,20);
});
test('cache identity checks, isolation and invalid files fail before reuse',async t=>{
  const dir=folder(t),args=base.concat('--cache',dir,'--changes');
  await play(args,listing(numbers(15)));
  const file=cacheFile(dir);
  const rotated=listing(numbers(15)).map(s=>s.replaceAll('p1','other-peer'));
  await assert.rejects(play(args,rotated),/matches this cache/);
  const other=await play(args.concat('--until','2026-01-03'),listing(numbers(15)));
  assert.equal(other.cache.state,'cold');
  assert.equal(fs.readdirSync(dir).length,2);
  fs.writeFileSync(file,'{}');
  const calls=[];
  await assert.rejects(play(args,listing(numbers(15)),calls),/Invalid Telegram cache/);
  assert.equal(calls.length,0);
  assert.equal(fs.readFileSync(file,'utf8'),'{}');
});
test('invalid source, reply peer, cursor or challenge stops without following unverified URLs',async()=>{
  const bad=listing(numbers(12));
  for (const pages of [
    [bad[0].replace('value="p1"','value="other"'),row(10)],
    [bad[0].replace('data-peer="p1"','data-peer="other"'),row(10)],
    [bad[0].replace('data-before="13"','data-before="x"'),row(10)],
    [bad[0].replace('https://t.me/api/','https://evil.example/api/'),row(10)],
    [bad[0],row(10),fragment(row(15,f+42),12)],
    ['<iframe src="https://hcaptcha.com"></iframe>']]) {
    const calls=[];
    await assert.rejects(play(base,pages,calls));
    assert.ok(calls.every(([url])=>url.startsWith('https://t.me/')));
  }
});
test('direct seeds can supplement the channel. Covered IDs are never requested again',async()=>{
  const calls=[];
  const sample=await play([...base,g+11,g+31,g+32],[
    header(f+42,10,row(11,f+42),1,11),row(10),row(31),
    header(g+31,30,row(31,g+31)+row(32,g+31),2,32),row(30)
  ],calls);
  assert.equal(sample.counts.seed,3);
  assert.equal(sample.counts.post,1);
  assert.deepEqual(sample.rows.map(x=>x[0]),['11','30','31','32']);
  assert.equal(calls.length,5);
});
test('a direct seed with no visible discussion remains visible with unknown root',async()=>{
  const sample=await play([...group,g+31],[row(31),'']);
  assert.equal(sample.counts.seed,1);
  assert.equal(sample.rows[0][2],null);
  assert.equal(sample.issues[0].reason,'discussion_unavailable');
});
test('selected replies keep the direct parent across pages, fast scans and a cached comparison',async t=>{
  const url=g+12, direct=row(12,null,{extra:'<a class="tgme_widget_message_reply" href="'+g+11+'"></a>'});
  const pages=parent=>[direct,header(url,10,row(13,url),3,13,13),row(10),
    fragment(row(11,url)+row(12,url,{parent}),3)];
  for (const flags of [[],['--fast']]) {
    const args=[...group,url,'--deep','--cache',folder(t),'--changes',...flags];
    await assert.rejects(play(args,pages(10)),/parent conflicts/);
    const result=await play(args,pages());
    assert.equal(result.rows.find(r=>r[0]==='12')[3],'11');
    const next=await play(args,[direct,header(url,10,row(11,url)+row(12,url,{parent:11})+row(13,url),3,13),row(10)]);
    assert.deepEqual(next.rows,[]);
    assert.equal(next.changes.edited,0);
  }
});
test('an out-of-range direct link is verified before accepting its discussion',async()=>{
  const url=g+12,at='2026-01-05T00:00:00Z';
  const pages=[row(12,null,{at}),header(url,10,row(12,url,{at,body:'Different'})+row(13,url),2,13),row(10)];
  await assert.rejects(play([...group,url,'--deep'],pages),/message conflicts/);
});
test('read only posts with in-range dates, even when the channel has no posts that day',async()=>{
  const r=await play([...group,'--via','@sample_feed','--lookback','0'],[post(42,'2025-12-01T00:00:00Z')]);
  assert.equal(r.noPostsInWindow,true);
  assert.equal(r.fullGroupCount,null);
  assert.equal(r.requests,1);
  assert.equal(r.counts.rows,0);
});
test('visibility or renaming of an author is not an edit. A real text edit is still delivered',async t=>{
  const args=[...base,'--cache',folder(t),'--changes','--compact'];
  const original=listing(numbers(16));
  const first=await play(args,original);
  assert.deepEqual(first.authors,['A Tester']);
  assert.equal(first.rows[0][1],'22:45:00');
  assert.equal(first.rows[0][4],0);
  const noNames=listing(numbers(16)).map(x=>x.replaceAll('A Tester',''));
  const invisible=await play(args,noNames);
  assert.equal(invisible.changes.edited,0);
  assert.deepEqual(invisible.rows,[]);
  const updated=listing(numbers(16),{updates:{26:{body:'Something changed'}}}).map(x=>x.replaceAll('A Tester','Other label'));
  const changed=await play(args,updated);
  assert.equal(changed.changes.edited,1);
  assert.deepEqual(changed.authors,['Other label']);
  assert.equal(changed.rows[0][0],'26');
});
test('direct group anchors outside the recent page survive with and without a channel',async()=>{
  const pages=[row(11),header(g+11,10,row(15,g+11),5,15,15),row(10)];
  const selected=await play([...group,g+11],pages.slice());
  assert.deepEqual(selected.rows.map(r=>r[0]),['10','11','15']);
  assert.equal(selected.recentOnly,1);
  const also=await play([...group,g+11,'--via',f+42],[
    header(f+42,10,row(15,f+42),5,15,15),row(10),...pages.slice(0,2)
  ]);
  assert.deepEqual(also.rows.map(r=>r[0]),['11','15']);
  assert.equal(also.counts.seed,1);
  assert.equal(also.counts.post,1);
  assert.equal(also.sources['10'].rows,2);
});
test('an explicitly fetched old message overrides an otherwise eligible cached tail after an edit',async t=>{
  for (const text of [false,true]) {
    const args=[...group,g+11,'--deep','--cache',folder(t),'--changes',...(text?['--cache-text']:[])];
    const make=body=>[row(11,null,{body}),
      header(g+11,10,numbers(15).slice(-10).map(k=>row(k,g+11)).join(''),15,25,16),
      row(10),fragment(row(11,g+11,{body})+numbers(5).slice(1).map(k=>row(k,g+11)).join(''),15)];
    const first=await play(args,make('Initial'));
    assert.equal(first.counts.rows,16);
    const next=await play(args,make('Corrected'));
    assert.equal(next.cache.reusedRows,0);
    assert.equal(next.changes.edited,1);
    assert.deepEqual(next.rows.map(r=>[r[0],r[5]]),[['11','Corrected']]);
  }
});
test('skip a missing seed without losing valid later discussions or flushing their cache',async t=>{
  const args=[...group,g+11,g+31,'--deep','--cache',folder(t),'--changes'];
  const make=()=>['<div>Message unavailable</div>',row(31),header(g+31,30,row(31,g+31),1,31),row(30)];
  const r=await play(args,make());
  assert.equal(r.cache.saved,true);
  assert.equal(r.issues[0].reason,'message_unavailable');
  assert.equal(r.rows.length,2);
  const next=await play(args,make());
  assert.equal(next.changes.baseline,false);
  assert.equal(next.rows.length,0);
  assert.equal(next.changes.notSeen,null);
});
test('a missing widget does not turn an unchanged direct message into two edits',async t=>{
  const args=[...group,g+12,g+31,'--deep','--cache',folder(t),'--changes'];
  const make=(hidden,body='Repeated text')=>[row(12,null,{body}),
    ...(hidden?['']:[header(g+12,10,row(11,g+12)+row(12,g+12,{parent:11,body}),2,12),row(10)]),
    row(31),header(g+31,30,row(31,g+31),1,31),row(30)];
  await play(args,make(false));
  for (const hidden of [true,true,false]) {
    const result=await play(args,make(hidden));
    assert.equal(result.cache.saved,true);
    assert.deepEqual(result.changes,{baseline:false,added:0,edited:0,notSeen:hidden?null:[]});
    assert.deepEqual(result.rows,[]);
  }
  const edited=await play(args,make(true,'Updated'));
  assert.deepEqual(edited.changes.editedIds,['12']);
  assert.equal(edited.rows[0][2],null);
  assert.equal(edited.rows[0][5],'Updated');
});
test('an inactive channel discussion does not block healthy cache entries or imply deletions',async t=>{
  const args=[...group,'--via','@sample_feed','--deep','--cache',folder(t),'--changes'];
  const make=disabled=>[post(43)+post(42),header(f+43,30,row(31,f+43),1,31),row(30),
    disabled?'':header(f+42,10,row(11,f+42),1,11)];
  const first=await play(args,make(false));
  assert.equal(first.rows.length,2);
  const missing=await play(args,make(true));
  assert.equal(missing.cache.saved,true);
  assert.equal(missing.changes.notSeen,null);
  assert.deepEqual(missing.rows,[]);
  const restored=await play(args,make(false));
  assert.deepEqual(restored.rows,[]);
  assert.deepEqual(restored.changes.notSeen,[]);
});
test('source post expansion reads only its exact body and ignores neighboring posts',async()=>{
  const pages=[post(42,when,link(g+31))+post(44,when,link(g+99)),header(f+42,10,row(11,f+42),1,11),
    row(10),row(31),header(g+31,30,row(31,g+31),1,31),row(30)];
  const calls=[];
  const r=await run(base,async u=>{calls.push(u);return pages.shift();});
  assert.equal(calls[0],feed+'/42');
  assert.equal(r.counts.link,2);
  assert.equal(r.sources['30'].post,'42');
  assert.equal(r.linkedTargets,1);
  assert.equal(calls.length,6);
});
test('do not continue to an alternative seed after an access restriction',async()=>{
  const calls=[];
  await assert.rejects(play([...group,g+11,g+31],[Error('Preview HTTP 429')],calls),/429/);
  assert.equal(calls.length,1);
});
test('a busy discussion paginates to its old cursor, then reuses the older verified portion',async t=>{
  const args=[...base,'--cache',folder(t),'--changes'];
  await play(args,listing(numbers(25)));
  const ids=numbers(40), older=ids.slice(-25,-10).map(id=>row(id,f+42)).join('');
  const p=listing(ids);
  p[2]=fragment(older+'<a class="js-messages_more" data-before="26"></a>',40);
  const r=await play(args,p);
  assert.equal(r.cache.reusedRows,15);
  assert.equal(r.rows.length,15);
  assert.equal(r.changes.added,15);
  assert.equal(r.counts.rows,40);
});
test('a hard stop after a verified source is disclosed and does not poison its baseline',async t=>{
  const args=[...group,'--via','@sample_feed','--deep','--cache',folder(t),'--changes'];
  const first=await play(args,[post(43)+post(42),header(f+43,30,row(31,f+43),1,31),row(30),
    header(f+42,10,row(11,f+42),1,11)]);
  assert.equal(first.counts.rows,2);
  const next=await play(args,[post(43)+post(42),header(f+43,30,row(31,f+43),1,31),row(30),Error('Preview HTTP 403')]);
  assert.equal(next.cache.saved,false);
  assert.equal(next.changes.notSeen,null);
  assert.match(next.stopped,/403/);
});
test('truncated compact rows omit labels from the rest of the result',async t=>{
  const args=[...base,'--cache',folder(t),'--compact','--max-bytes','1400'];
  const items=row(11,f+42)+row(12,f+42,{body:'Huge '.repeat(1000)}).replace('A Tester','Second label');
  const r=await play(args,[header(f+42,10,items,2,12),row(10)]);
  assert.equal(r.output.returned,1);
  assert.deepEqual(r.authors,['A Tester']);
  assert.equal(r.cache.saved,false);
  assert.doesNotMatch(JSON.stringify(r),/Second label/);
  assert.ok(Buffer.byteLength(JSON.stringify(r))+1<=1400);
});
test('public forward and tg:resolve identify one thread without using a raw destination',async()=>{
  const origin=f+42,calls=[];
  const extra='<div class="tgme_widget_message_forwarded_from">'+
    link('tg://resolve?domain=sample_chat&amp;post=31')+link('https://telegram.me/sample_chat/31?utm_id=x')+'</div>';
  const pages=[header(origin,10,row(11,origin,{extra}),1,11),row(10),
    row(31),header(g+31,30,row(31,g+31),1,31),row(30)];
  const r=await play(base,pages,calls);
  assert.equal(r.linkedTargets,1);
  assert.equal(r.linkedThreads,1);
  assert.deepEqual(calls.map(x=>x[0]).slice(2),[g+'31?embed=1',page(g+31),g+'30?embed=1']);
});
test('reject foreign or ambiguous channel pagination',async()=>{
  for (const html of [post(42)+more(42).replace('/s/sample_feed?','https://evil.example/s/sample_feed?'),
    post(42)+more(42)+more(43)]) {
    const requests=[];
    await assert.rejects(play(group.concat('--via','@sample_feed'),[html],requests),/pagination/);
    assert.equal(requests.length,1);
  }
});
test('a conflicting second thread cannot leak its rows into verified results',async()=>{
  const result=await play(group.concat('--via','@sample_feed'),[post(42)+post(41),
    header(f+42,20,row(21,f+42),1,21),row(20),header(f+41,10,row(21,f+41)+row(22,f+41),2,22)]);
  assert.match(result.stopped,/Overlapping/);
  assert.deepEqual(result.rows.map(r=>r[0]),['21']);
});
test('symlink or junction cache directory rejected',async t=>{
  const dir=folder(t), alias=path.join(dir,'pointer');
  fs.symlinkSync(dir,alias,process.platform==='win32'?'junction':'dir');
  const calls=[];
  await assert.rejects(play(base.concat('--cache',alias),listing(numbers(3)),calls),/symlink/);
  assert.equal(calls.length,0);
});
test('24 h refresh discovers older edits',async t=>{
  const args=base.concat('--cache',folder(t),'--changes'), clock=Date.now;
  try {
    await play(args,listing(numbers(19)));
    Date.now=()=>clock()+86401000;
    const r=await play(args,listing(numbers(19),{updates:{11:{body:'Earlier edit'}}}));
    assert.equal(r.cache.reusedRows,0);
    assert.deepEqual(r.changes.editedIds,['11']);
  } finally {Date.now=clock;}
});
test('one empty successful page can be rechecked only at the same verified cursor',async()=>{
  const pages=listing(numbers(16)), calls=[];
  pages.splice(2,0,fragment('',16));
  const r=await play(base,pages,calls);
  assert.equal(r.counts.rows,16);
  assert.equal(r.rechecks,1);
  assert.equal(r.issues,undefined);
  assert.deepEqual(calls[2],calls[3]);
});
test('persistent empty fragment preserves verified rows without advancing the cache',async t=>{
  const dir=folder(t),pages=listing(numbers(16)),calls=[];
  pages.splice(2,1,fragment('',16),fragment('',16));
  const r=await play(base.concat('--cache',dir),pages,calls);
  assert.equal(calls.length,4);
  assert.equal(r.counts.rows,10);
  assert.equal(r.issues[0].reason,'page_unavailable');
  assert.equal(r.cache.saved,false);
  assert.deepEqual(fs.readdirSync(dir),[]);
});
test('a rejected page or changed counter never triggers a retry',async()=>{
  for (const error of [Error('HTTP 429'),JSON.stringify({ok:false,comments_html:'',comments_cnt:16}),fragment('',14)]){
    const pages=listing(numbers(16)),calls=[];
    pages[2]=error;
    if (typeof error==='string' && error.includes('"ok":true')) {
      const r=await play(base,pages,calls);
      assert.equal(r.issues[0].reason,'page_unavailable');
    } else await assert.rejects(play(base,pages,calls));
    assert.equal(calls.length,3);
  }
});

test('rounded counters take their first exact count from pagination and allow safe cache reuse',async t=>{
  const args=[...base,'--cache',folder(t),'--changes'];
  const url=f+42, ids=numbers(1200), markup=batch=>batch.map(id=>row(id,url)).join('');
  const pages=[header(url,10,markup(ids.slice(-50)),'1.2K',ids.at(-1),ids.at(-50)),row(10)];
  for (let end=1150;end>0;end-=50) {
    const batch=ids.slice(end-50,end);
    const nav=end===50?'':'<div class="js-messages_more" data-before="'+batch[0]+'"></div>';
    pages.push(fragment(markup(batch)+nav,1200));
  }
  const original=await play(args,pages.slice());
  assert.equal(original.counts.rows,1200);
  assert.equal(original.issues,undefined);
  assert.equal(original.cache.saved,true);
  const next=await play(args,pages.slice(0,3));
  assert.equal(next.cache.reusedRows,1100);
  assert.deepEqual(next.rows,[]);
  assert.deepEqual(next.changes.notSeen,[]);
});
test('only safe integer counts can establish an exact total and later discrepancies prevent saving',async t=>{
  const url=f+42;
  for (const count of ['2',true,null,-1,2.5,Number.MAX_SAFE_INTEGER+1,undefined,3]) {
    const pages=[header(url,10,row(12,url),'1K',12,12),row(10),fragment(row(11,url),count)];
    const r=await play([...base,'--cache',folder(t)],pages);
    assert.equal(r.cache.saved,false);
    assert.ok(r.issues.length);
  }
  const changed=await play([...base,'--cache',folder(t)],[
    header(url,10,row(13,url),'1K',13,13),row(10),
    fragment(row(12,url)+'<div class="js-messages_more" data-before="12"></div>',3),
    fragment(row(11,url),4)]);
  assert.equal(changed.issues[0].reason,'changed_during_scan');
  assert.equal(changed.cache.saved,false);
});
test('recent-only change scans keep fingerprints for replies that leave and re-enter the first page',async t=>{
  const args=[...group,'--via',f+42,'--cache',folder(t),'--changes'];
  const recent=n=>listing(numbers(n),{top:50}).slice(0,2);
  const first=await play(args,recent(51));
  assert.equal(first.recentOnly,1);
  assert.equal(first.changes.added,50);
  const shifted=await play(args,recent(52));
  assert.equal(shifted.cache.saved,true);
  assert.deepEqual(shifted.changes,{baseline:false,added:1,edited:0,notSeen:null});
  assert.equal(shifted.rows[0][0],'62');
  const restored=await play(args,recent(51));
  assert.deepEqual(restored.rows,[]);
  assert.deepEqual(restored.changes,{baseline:false,added:0,edited:0,notSeen:null});
  const full=await play(args,listing(numbers(50).map(id=>id+1),{full:true}));
  assert.deepEqual(full.changes.notSeen,['62']);
});
if(process.platform==='win32') {
  test('reject ambiguous Windows cache destinations before any request',async t=>{
    const dir=folder(t), calls=[];
    for(const name of [path.parse(dir).root.slice(0,2)+'cache',path.join(dir,'COM1'),path.join(dir,'file:stream')]) {
      await assert.rejects(play([...base,'--cache',name],listing(numbers(3)),calls),/explicit local data path/);
    }
    assert.equal(calls.length,0);
    assert.deepEqual(fs.readdirSync(dir),[]);
  });
} else test('existing POSIX cache directories must be owned and private before requests',async t=>{
    const dir=path.resolve(folder(t)), calls=[], original=fs.lstatSync;
    const real=original(dir);
    let attributes;
    t.mock.method(fs,'lstatSync',(file,...rest)=>{
      const stat=original(file,...rest);
      if (file===dir) Object.assign(stat,attributes);
      return stat;
    });
    for (attributes of [{uid:real.uid+1},{mode:real.mode|0o040},{mode:real.mode|0o001}]) {
      await assert.rejects(play([...base,'--cache',dir],listing(numbers(3)),calls),/private cache directory/);
      assert.equal(calls.length,0);
      assert.deepEqual(fs.readdirSync(dir),[]);
      assert.equal(original(dir).mode,real.mode);
    }
  });

test('a verified member of a channel post album stays excluded from the group sample',async()=>{
  for (const deep of [true,false]) {
    const args=[...group,g+11,'--via',f+42,...deep?['--deep']:[]]
    const pages=[header(f+42,10,row(20,f+42),1,20),row(10,null,{album:[10,11]}),
      row(11,null,{album:[10,11]}),header(g+11,10,row(20,g+11),1,20)]
    const r=await play(args,pages)
    assert.equal(r.issues,undefined)
    assert.deepEqual(r.rows.map(row=>row[0]),['20'])
  }
})
test('bounded changes retain only the returned edited IDs and their sources',async t=>{
  const args=[...group,'--via','@sample_feed','--deep','--cache',folder(t),'--changes']
  const pages=(a,b)=>[post(43)+post(42),header(f+43,30,row(31,f+43,{body:b}),1,31),row(30),header(f+42,10,row(11,f+42,{body:a}),1,11)]
  await play(args,pages('first','second'))
  const r=await play([...args,'--max-bytes','1350'],pages('changed','huge'.repeat(1500)))
  assert.equal(r.output.returned,1)
  assert.equal(r.changes.edited,2)
  assert.deepEqual(r.changes.editedIds,['11'])
  assert.deepEqual(Object.keys(r.sources),['10'])
  assert.equal(r.cache.saved,false)
})

test('a fast text cache cannot supply labels to a normal scan',async t=>{
  const dir=folder(t), args=base.concat('--cache',dir,'--cache-text')
  await play(args.concat('--fast'),listing(numbers(20)).map(s=>s.replaceAll('A Tester','Fast Label')))
  const r=await play(args,listing(numbers(20)))
  assert.equal(r.cache.state,'cold')
  assert.doesNotMatch(JSON.stringify(r),/Fast Label/)
  assert.equal(fs.readdirSync(dir).length,2)
})
test('inconclusive alternate media links leave other sources readable and the baseline unchanged',async t=>{
  const args=[...group,'--via','@sample_feed','--deep','--cache',folder(t),'--changes']
  const r=await play(args,[post(43)+post(42),header(f+43,30,row(32,f+43),2,32,32),row(30),
    fragment(row(31,'https://t.me/other/42',{body:''}),2),row(31,null,{body:''}),header(f+42,10,row(11,f+42),1,11)])
  assert.equal(r.cache.saved,false)
  assert.equal(r.issues[0].reason,'reply_unverified')
  assert.deepEqual(r.rows.map(r=>r[0]),['11','32'])
})
