'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {spawnSync}=require('node:child_process');
const cli=path.resolve(__dirname,'../.agents/skills/telegram-reader-skill/scripts/read.cjs');
const {run}=require(cli);
const post='https://t.me/sample_feed/42';
const fixture=path.join(__dirname,'preview.html'), discussion=path.join(__dirname,'discussion.html');
const html=fs.readFileSync(fixture,'utf8'), widget=fs.readFileSync(discussion,'utf8');
const flag='--metrics-only';
global.fetch=async()=>{throw Error('Unexpected network');};
const denied=async()=>{throw Error('UNTRUSTED');};
function numeric(x) {
  if(x===null || typeof x==='boolean'||Number.isFinite(x))return;
  assert.equal(typeof x,'object');
  for(const v of Object.values(x))numeric(v);
}
async function stats(args,get=denied) {
  const out=await run([...args,flag],get);
  numeric(out);
  assert.ok(!JSON.stringify(out).includes('UNTRUSTED'));
  return out;
}
function temp(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Reader metrics '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return path.join(dir,'input.json');
}
test('strict aggregate keeps rounded, unknown, zero, medians and safe IDs separate',async()=>{
  const feed=html.replace('Yesterday’s announcement.','UNTRUSTED</div><div class="tgme_widget_message_views">0');
  const a=await stats(['@sample_feed','--limit','2'],async()=>feed);
  assert.deepEqual(a,{partial:false,posts:2,excludedService:0,
    views:{known:2,unknown:0,rounded:1,sum:12300,median:6150,topId:42,top:12300},
    reactions:{known:1,unknown:1,rounded:0,sum:42,median:42,topId:42,top:42}});
  const table=await stats(['@sample_feed','--limit','2','--table'],async()=>feed);
  assert.deepEqual(table.rows,[[42,12300,42,null,null,1],[41,0,null,null,null]]);
  const large=await stats(['@sample_feed','--limit','1'],async()=>feed.replaceAll('sample_feed/42','sample_feed/9007199254740993'));
  assert.equal(large.views.topId,null);
});
test('counter rows reserve slots for stars and comment totals and mark individual rounding',async()=>{
  const paid=html.replace('tgme_reaction"','tgme_reaction tgme_reaction_paid"').replace('18</span>','1K</span>');
  const w=widget.replace('73 comments','2K comments');
  const row=await stats([post,'--table','--comment-count'],async u=>u.includes('?')?w:paid);
  assert.equal(row.hasStars,true);assert.equal(row.withComments,true);
  assert.deepEqual(row.rows,[[42,12300,24,1000,2000,13]]);
});
test('summary includes up to 20 comment counters, zero stays known and failed reads stay partial',async()=>{
  const feed=Array.from({length:20},(_,i)=>'<div data-post="sample_feed/'+(i+1)+'"></div>').join('');
  let n=0;
  const a=await stats(['@sample_feed','--limit','20','--comment-count'],async u=>{
    if(!n++)return feed;
    if(n===3)throw Error('UNTRUSTED');
    return '<div class="tgme_post_discussion_header_wrap"><span class="js-header">0 comments</span><a href="'+u.split('?')[0]+'">View</a></div>';
  });
  assert.equal(n,3);assert.equal(a.errors,19);assert.equal(a.partial,true);
  assert.equal(a.comments.known,1);assert.equal(a.comments.sum,0);assert.equal(a.comments.unknown,19);
});
test('branch ranking retains real IDs and sampled sizes, never previews',async()=>{
  const x=await stats([post,'--html',fixture,'--widget',discussion,'--comments','all','--top-threads','2']);
  assert.deepEqual(x,{partial:true,postId:42,total:73,rounded:false,scanned:3,pages:1,branches:[{id:1011,size:2}]});
  const y=await stats([post,'--comments','3'],async u=>u.includes('?')?'<html></html>':html);
  assert.equal(y.partial,true);assert.equal(y.total,null);assert.equal(y.scanned,null);
});
test('strict output is invariant to multilingual non-metric text and Unicode',async()=>{
  for(const label of ['Летний сад 🌿','庭園の開園','حديقة عامة','Open on Saturday','Parque abierto','Jardin public']){
    const input=html.replace('Garden opening',label).replace('🔥',label);
    const replies=widget.replace('Opening on Friday?',label).replace('>A</span>','>'+label+'</span>');
    for(const flags of [[],['--table'],['--comments','3','--top-threads','1']]){
      const p=await stats([post,...flags],async u=>u.includes('?')?replies:input);
      const q=await stats([post,...flags],async u=>u.includes('?')?widget:html);
      assert.deepEqual(p,q);
    }
  }
});
test('snapshot metadata and diagnostics are not passed through, original files stay unchanged',async t=>{
  const file=temp(t);
  await run([post,'--html',fixture,'--save',file],denied);
  const snap=JSON.parse(fs.readFileSync(file));
  snap.warning='UNTRUSTED';snap.extra={UNTRUSTED:true};snap.posts[0].views='UNTRUSTED';
  snap.posts[0].reactions[0].emoji='UNTRUSTED';
  fs.writeFileSync(file,JSON.stringify(snap));
  const x=await stats(['--from',file]);
  assert.equal(x.partial,true);assert.equal(x.views.sum,null);assert.equal(x.reactions.sum,42);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),snap);
});
test('saved discussions use validated items rather than declared counts or previews',async t=>{
  const file=temp(t);
  await run([post,'--html',fixture,'--widget',discussion,'--comments','3','--save',file],denied);
  const snap=JSON.parse(fs.readFileSync(file));
  Object.assign(snap.posts[0].comments,{pages:'UNTRUSTED',reason:'UNTRUSTED',scanned:700});
  fs.writeFileSync(file,JSON.stringify(snap));
  const x=await stats(['--from',file,'--index','2']);
  assert.equal(x.scanned,3);assert.equal(x.pages,null);assert.deepEqual(x.branches,[{id:1011,size:2}]);
  await assert.rejects(stats(['--from',file,'--table']),/^Error: 2$/);
});
test('group metrics hide sender, time zone, URLs and text, and never imply full history',async()=>{
  const url='https://t.me/sample_chat/10';
  const item=(id,link)=>'<div class="js-widget_message" data-post-id="'+id+'" data-peer="p" data-post="sample_chat/'+id+'">'+
    '<div class="tgme_widget_message_bubble"><div class="tgme_widget_message_author_name">UNTRUSTED</div>'+
    '<div class="tgme_widget_message_text">UNTRUSTED</div><a class="tgme_widget_message_date" href="'+link+
    '"><time datetime="2026-01-02T01:00:00Z"></time></a></div></div>';
  const get=async u=>u.startsWith(url+'?')?item(10,url):
    '<div class="tgme_post_discussion_header_wrap"><span class="js-header">1 comment</span><a href="'+post+'">View</a></div>'+
    item(11,post+'?comment=11')+'<div class="js-messages_more autoload hide" data-after="11"></div>'+
    '<form class="js-new_message_form"><input name="peer" value="p"><input name="top_msg_id" value="10">'+
    '<input name="discussion_hash" value="fixture"></form><script>TWidgetAuth.init({"api_url":"https://t.me/api/method?api_hash=fixture"});</script>';
  const direct=await stats(['--group',url],get);
  assert.deepEqual(direct,{partial:true,fullGroupCount:null,requests:1,rows:1,selectionPartial:false});
  const day=await stats(['--group','@sample_chat','--via',post,'--since','2026-01-02'],get);
  assert.equal(day.partial,true);assert.equal(day.fullGroupCount,null);assert.equal(day.rows,1);assert.equal(day.post,1);
});
test('the byte cap applies to the completed numeric result and never emits part of a row',async()=>{
  const x=await stats([post,'--comment-count','--html',fixture,'--widget',discussion,'--max-bytes','256']);
  assert.deepEqual(x,{partial:true,truncated:true,maxBytes:256});
});
test('incompatible options fail before file creation, cache changes or downloads',async t=>{
  const target=temp(t);
  let calls=0;
  for(const flags of [['--meta'],['--links'],['--save',target],['--fields','views'],['--compact'],['--stats-only'],
    ['--search','UNTRUSTED'],['--cache-text'],['--changes'],['--no-post'],['--thread','1'],[flag],['--'],['--unknown']]){
    await assert.rejects(stats([post,...flags],async()=>{calls++;return html}),/^Error: 1$/);
  }
  assert.equal(calls,0);assert.ok(!fs.existsSync(target));
});
const exec=(args,env={},node=[])=>spawnSync(process.execPath,[...node,cli,...args],{encoding:'utf8',env:{...process.env,...env},timeout:8000});
test('CLI errors and a host-enforced metrics-only policy return fixed numeric codes',()=>{
  const env={TELEGRAM_READER_METRICS_ONLY:'1'};
  for(const [args,code] of [[['--help'],1],[[post,'--html',fixture],1],[[flag,'--UNTRUSTED'],1],
      [[flag,post,'--html',fixture+'.UNTRUSTED'],2],[[flag+'=UNTRUSTED',post],1]]){
    const p=exec(args,env);assert.equal(p.status,1);assert.equal(p.stdout,'');assert.deepEqual(p.stderr.trim(),JSON.stringify({error:code}));
  }
  const ok=exec([flag,post,'--html',fixture],env);
  assert.equal(ok.status,0);numeric(JSON.parse(ok.stdout));
});
test('strict malformed requests redact diagnostics without an environment policy',()=>{
  const p=exec([flag,'--UNTRUSTED']);assert.equal(p.status,1);assert.deepEqual(p.stderr.trim(),'{"error":1}');
});
const [major,minor]=process.versions.node.split('.').map(Number);
if(major>=23 || major===22&&minor>=13) test('restricted Node process reads only approved inputs and cannot save a new file',t=>{
  const file=temp(t);
  const args=[post,'--html',fixture,'--widget',discussion,'--comments','3','--threads'];
  const scope=['--permission','--allow-fs-read='+path.dirname(cli),'--allow-fs-read='+fixture,'--allow-fs-read='+discussion];
  const normal=exec(args),restricted=exec(args,{},scope);
  assert.equal(normal.status,0);assert.equal(restricted.status,0,restricted.stderr);assert.equal(normal.stdout,restricted.stdout);
  const out=exec([...args,flag],{},scope);assert.equal(out.status,0,out.stderr);numeric(JSON.parse(out.stdout));
  const miss=exec([...args,flag],{},scope.slice(0,-1));
  assert.equal(miss.status,1);assert.equal(miss.stderr.trim(),'{"error":2}');
  scope.push('--allow-fs-read='+path.dirname(file));
  const save=[post,'--html',fixture,'--save',file];
  assert.equal(exec(save,{},scope).status,1);assert.equal(fs.existsSync(file),false);
  assert.equal(exec(save,{},[...scope,'--allow-fs-write='+file]).status,0);
});
test('an unavailable discussion stays distinct from a failed widget in strict mode',async()=>{
  const unavailable=await stats([post,'--comments','3'],async u=>u.includes('?')?'<div></div>':html);
  assert.equal(unavailable.total,null);assert.equal(unavailable.scanned,null);assert.equal(unavailable.partial,true);
  await assert.rejects(stats([post,'--comments','3'],async u=>u.includes('?')?denied():html),/^Error: 2$/);
  await assert.rejects(stats([post,'--comments','3'],async u=>u.includes('?')?'<iframe src="/hcaptcha"></iframe>':html),/^Error: 2$/);
});
