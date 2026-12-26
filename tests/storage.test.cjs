'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const scripts=path.resolve(__dirname,'../.agents/skills/telegram-reader-skill/scripts');
const {run}=require(path.join(scripts,'read.cjs'));
const storage=require(path.join(scripts,'storage.cjs'));
const root='TELEGRAM_READER_DATA_DIR';
const post='https://t.me/sample_feed/42';
const feed=path.join(__dirname,'preview.html'), widget=path.join(__dirname,'discussion.html');
const win=process.platform==='win32';
function setup(t,scoped=true) {
  const parent=fs.mkdtempSync(path.join(os.tmpdir(),'Reader test '));
  const dir=path.join(parent,'data'), sibling=dir+'-2';
  const previous=process.env[root];
  t.after(()=>{
    if(previous===undefined) delete process.env[root];
    else process.env[root]=previous;
    fs.rmSync(parent,{recursive:true,force:true});
  });
  for(const d of [dir,sibling]) fs.mkdirSync(d,{mode:0o700});
  if(scoped) process.env[root]=dir;
  else delete process.env[root];
  const file=path.join(dir,'données.json');
  const page=path.join(dir,'post.html'), replies=path.join(dir,'discussion.html');
  fs.copyFileSync(feed,page);
  fs.copyFileSync(widget,replies);
  const calls=[];
  const offline=args=>run(args,async url=>{calls.push(url); throw Error('Unexpected request');});
  t.after(()=>assert.equal(calls.length,0));
  return {dir,sibling,file,page,replies,offline};
}
const cache=dir=>['--group','@sample_chat','--via',post,'--since','2026-01-02','--cache',dir];
test('root-scoped HTML and widget capture is private, exclusive and readable offline',async t=>{
  const {dir,file,page,replies,offline}=setup(t);
  const args=[post,'--html',page,'--widget',replies,'--comments','3','--save',file];
  assert.equal((await offline(args)).commentCount,3);
  if(!win) assert.equal(fs.statSync(file).mode&0o777,0o600);
  const before=fs.readFileSync(file);
  await assert.rejects(offline([post,'--save',path.join(dir,'other.dat')]),/\.json snapshot/);
  await assert.rejects(offline(args),/already exists/);
  assert.deepEqual(fs.readFileSync(file),before);
  assert.equal((await offline(['--from',file])).posts[0].comments.items.length,3);
  const nested=storage.cacheDir(path.join(dir,'cache','history'));
  if(!win) assert.equal(fs.statSync(nested).mode&0o777,0o700);
});
test('a sibling with a matching prefix cannot be used as local data storage',async t=>{
  const {sibling,page,offline}=setup(t);
  const other=path.join(sibling,'outside.json');
  for(const args of [[post,'--save',other],cache(path.join(sibling,'cache'))]) {
    await assert.rejects(offline(args),/TELEGRAM_READER_DATA_DIR/);
    assert.deepEqual(fs.readdirSync(sibling),[]);
  }
  fs.copyFileSync(page,other);
  for(const args of [[post,'--html',other],['--from',other]])
    await assert.rejects(offline(args),/TELEGRAM_READER_DATA_DIR/);
  const args=[post,'--html',page,'--widget',widget,'--comments','3'];
  await assert.rejects(offline(args),/TELEGRAM_READER_DATA_DIR/);
});
test('invalid configured roots never silently revert to unrestricted paths',async t=>{
  const {dir,page,offline}=setup(t);
  for(const value of ['', 'relative', path.parse(dir).root, path.join(dir,'missing'), page]) {
    process.env[root]=value;
    await assert.rejects(offline([post,'--html',page]));
    assert.equal(fs.existsSync(path.join(dir,'missing')),false);
  }
});
test('traversal, device names and configuration destinations fail before any request',async t=>{
  const {dir,offline}=setup(t,false);
  for(const file of ['..'+path.sep+'name.json','NUL','file.json:stream','notes.','data\n.json','.env','.git/config',
      'AGENTS.md','script.ps1','test.cjs','test.cmd','test.sh','page.html']) {
    const candidate=dir+path.sep+file;
    await assert.rejects(offline([post,'--save',candidate]));
  }
  await assert.rejects(offline([post,'--save',path.join(scripts,'test.json')]),/installed skill/);
  await assert.rejects(offline(cache(path.join(scripts,'private'))),/installed skill/);
});
test('reject symlink or junction ancestors before reading, writing or creating children',async t=>{
  const {dir,sibling,offline}=setup(t);
  const alias=path.join(dir,'alias');
  fs.symlinkSync(sibling,alias,win?'junction':'dir');
  fs.copyFileSync(feed,path.join(sibling,'feed.html'));
  for(const args of [[post,'--save',path.join(alias,'test.json')],cache(path.join(alias,'cache','nested')),
    [post,'--html',path.join(alias,'feed.html')]])
    await assert.rejects(offline(args),/symlink/);
  process.env[root]=alias;
  await assert.rejects(offline([post,'--html',path.join(alias,'feed.html')]),/symlink/);
  assert.deepEqual(fs.readdirSync(sibling),['feed.html']);
});
test('neither linked inputs nor special files qualify as data',async t=>{
  const {dir,sibling,offline}=setup(t);
  const source=path.join(sibling,'external.html');
  fs.copyFileSync(feed,source);
  const other=path.join(dir,'other.html');
  fs.linkSync(source,other);
  await assert.rejects(offline([post,'--html',other]));
  if(!win) {
    const alias=path.join(dir,'alias.json');
    fs.symlinkSync(source,alias);
    await assert.rejects(offline([post,'--html',alias]));
    await assert.rejects(offline([post,'--save',alias]));
    assert.deepEqual(fs.readFileSync(source),fs.readFileSync(feed));
    delete process.env[root];
    await assert.rejects(offline([post,'--html','/dev/null']));
  }
  await assert.rejects(offline([post,'--html',dir]));
});
test('changed parents are checked again immediately before the snapshot is written',async t=>{
  const {dir,sibling}=setup(t);
  const original=path.join(dir,'snapshots');
  fs.mkdirSync(original);
  await assert.rejects(run([post,'--save',path.join(original,'post.json')],async()=>{
    fs.rmdirSync(original);
    fs.symlinkSync(sibling,original,win?'junction':'dir');
    return fs.readFileSync(feed,'utf8');
  }),/symlink/);
  assert.deepEqual(fs.readdirSync(sibling),[]);
});
// A single, entirely local fixture exercises the real openCache/commit path.
function discussion(url) {
  const item=(id,source,extra)=>'<div class="js-widget_message" data-post-id="'+id+'" data-peer="p" '+extra+'>'+
    '<div class="tgme_widget_message_bubble"><div class="tgme_widget_message_text">Hello</div>'+
    '<a class="tgme_widget_message_date" href="'+source+'"><time datetime="2026-01-02T12:00:00Z"></time></a></div></div>';
  if(url==='https://t.me/sample_chat/10?embed=1') return item(10,'https://t.me/sample_chat/10','data-post="sample_chat/10"');
  assert.ok(url.startsWith(post+'?embed='));
  return '<div class="tgme_post_discussion_header_wrap"><span class="js-header">1 comment</span><a href="'+post+'">Post</a></div>'+
    item(11,post+'?comment=11','')+'<div class="js-messages_more autoload hide" data-after="11"></div>'+
    '<form class="js-new_message_form"><input name="peer" value="p"><input name="top_msg_id" value="10">'+
    '<input name="discussion_hash" value="fixture"></form><script>TWidgetAuth.init({"api_url":"https://t.me/api/method?api_hash=fixture"});</script>';
}
test('cache files must be single-link and private, lock collisions preserve the baseline',async t=>{
  const {dir,sibling,offline}=setup(t);
  const sub=path.join(dir,'cache'), args=cache(sub);
  const result=await run(args,async url=>discussion(url));
  assert.equal(result.cache.saved,true);
  const [name]=fs.readdirSync(sub);
  const file=path.join(sub,name), saved=fs.readFileSync(file);
  const lock=file+'.lock';
  fs.writeFileSync(lock,'other process');
  await assert.rejects(run(args,async url=>discussion(url)));
  assert.deepEqual(fs.readFileSync(file),saved);
  assert.equal(fs.readFileSync(lock,'utf8'),'other process');
  fs.unlinkSync(lock);
  assert.deepEqual(fs.readdirSync(sub),[name]);
  if(!win) {
    assert.equal(fs.statSync(file).mode&0o777,0o600);
    fs.chmodSync(file,0o644);
    await assert.rejects(offline(args),/Unexpected Telegram cache/);
    fs.chmodSync(file,0o600);
  }
  fs.linkSync(file,path.join(sibling,name));
  await assert.rejects(offline(args),/Unexpected Telegram cache/);
});
test('a cache directory replaced during collection is never used to commit the run',async t=>{
  const {dir}=setup(t);
  const sub=path.join(dir,'cache');
  let moved=false;
  await assert.rejects(run(cache(sub),async url=>{
    if(!moved) {
      fs.renameSync(sub,sub+'-original');
      fs.mkdirSync(sub,{mode:0o700});
      moved=true;
    }
    return discussion(url);
  }),/Cache directory changed/);
  assert.deepEqual(fs.readdirSync(sub),[]);
  assert.deepEqual(fs.readdirSync(sub+'-original'),[]);
});

test('the authorized directory itself supports private cache use across macOS temp aliases',async t=>{
  const {dir}=setup(t);
  const alias=process.platform==='darwin'?fs.realpathSync.native(dir):dir;
  const first=await run(cache(alias),async url=>discussion(url));
  assert.equal(first.cache.saved,true);
  process.env[root]=alias;
  const repeat=await run(cache(dir),async url=>discussion(url));
  assert.equal(repeat.cache.state,'warm');
  assert.equal(repeat.cache.saved,true);
  assert.equal(fs.readdirSync(dir).filter(name=>name.endsWith('.json')).length,1);
});
test('unscoped relative paths and hidden output directories fail before any fetch',async t=>{
  const {dir,offline}=setup(t,false);
  await assert.rejects(offline([post,'--html','page.html']),/absolute/);
  await assert.rejects(offline(['--from','input.json']),/absolute/);
  await assert.rejects(offline([post,'--save','output.json']),/absolute/);
  await assert.rejects(offline(cache('cache')),/absolute/);
  for(const name of ['.config','.vscode','.settings']){
    const hidden=path.join(dir,name);fs.mkdirSync(hidden);
    await assert.rejects(offline([post,'--save',path.join(hidden,'settings.json')]));
    await assert.rejects(offline(cache(path.join(hidden,'cache'))));
    assert.deepEqual(fs.readdirSync(hidden),[]);
  }
});
test('a different spelling of the configured root fails closed even on a case-insensitive volume',async t=>{
  const {dir,page,offline}=setup(t);
  await assert.rejects(offline([post,'--html',page.replace(dir,dir.toUpperCase())]),/TELEGRAM_READER_DATA_DIR/);
});
