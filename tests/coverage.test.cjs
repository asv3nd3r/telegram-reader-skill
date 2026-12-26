'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {run}=require('../.agents/skills/telegram-reader-skill/scripts/read.cjs')
const base='https://t.me/sample_chat/'
const day='2026-08-01T18:00:00Z'
const env={peer:'p'}
const bundle=(src,ids=['10','11','12'])=>'<div class="tgme_widget_message_one_media js-message_media">'+
  ids.map(id=>'<a href="'+src+id+'?single" class="tgme_widget_message_document_wrap"></a>').join('')+'</div>'
function entry(id,{body='',peer=env.peer,published=day,quote='',url}={}){
 return '<div class="js-widget_message" data-post-id="'+id+'" data-peer="'+peer+'" '+
 (url?'':'data-post="sample_chat/'+id+'"')+'><div class="tgme_widget_message_bubble">'+quote+
 '<b class="tgme_widget_message_author_name">Test</b>'+body+
 '<a class="tgme_widget_message_date" href="'+(url?url+'?comment='+id:base+id)+'"><time datetime="'+published+'"></time></a></div></div>'
}
const text='<div class="tgme_widget_message_text">Sample</div>'
const reply=(url,id=20,parent)=>entry(id,{url,body:text,quote:parent?'<a class="js-reply_to" data-reply-to="'+parent+'"></a>':''})
function widget(url,content,count=1){
 return '<div class="tgme_post_discussion_header_wrap"><span class="js-header">'+count+
 ' comments</span><a href="'+url+'">Root</a></div>'+content+
 '<form class="js-new_message_form"><input name="peer" value="p"><input name="top_msg_id" value="10">'+
 '<input name="discussion_hash" value="fixture"></form><script>TWidgetAuth.init({"api_url":"https://t.me/api/method?api_hash=test"});</script>'
}
const play=(args,pages,calls=[])=>run(['--group',...args],async u=>{
 assert.ok(pages.length>0,'No automatic requests')
 calls.push(u)
 return pages.shift()
})
const probe=(left,right,{src=base+'11',content=reply(src),calls=[],picked={}}={})=>
 play([src,'--threads'],[entry(11,{body:left,...picked}),widget(src,content),entry(10,{body:right})],calls)
test('selecting a verified document of a grouped root keeps one row and all document links',async()=>{
 const calls=[]
 const r=await probe(bundle(base),bundle(base),{calls})
 assert.equal(r.scope,'selected_threads')
 assert.equal(r.status,'complete')
 assert.deepEqual(r.rows.map(x=>x.id),['10','20'])
 assert.deepEqual(r.rows[0].documentIds,['10','11','12'])
 assert.deepEqual(r.rows[0].selectedDocuments,['11'])
 assert.equal(r.rows[1].replyTo,'10')
 assert.equal(calls.length,3)
 assert.ok(!calls.some(x=>x.includes('/12?')))
 assert.doesNotMatch(JSON.stringify(r),/fixture|api_hash/)
})
test('an ordinary link to the root and an inline document are insufficient',async()=>{
 const plain='<div class="tgme_widget_message_text"><a href="'+base+'10">Reference</a></div>'
 for(const v of [plain,'',bundle(base,['11']),bundle(base).replace('js-message_media','message_text'),bundle(base).replaceAll('tgme_widget_message_document_wrap','generic_link')]){
  await assert.rejects(probe(v,v),/missing from the discussion/)
 }
})
test('mismatched group, position, duplicate, missing or differently ordered media do not authenticate an alias',async()=>{
 for(const v of [bundle(base,['10','11','13']),bundle('https://t.me/other/'),bundle(base,['10','11','11']),bundle(base,['11','10']),bundle(base,['10','12']),bundle(base,['9','10','11'])]){
  await assert.rejects(probe(v,bundle(base)),/missing from the discussion/)
 }
 await assert.rejects(probe(bundle(base),bundle(base),{picked:{published:'2026-08-01T19:00:00Z'}}),/missing from the discussion/)
 await assert.rejects(probe(bundle(base)+text,bundle(base)),/missing from the discussion/)
 await assert.rejects(probe(bundle(base),bundle(base),{picked:{quote:'<a class="tgme_widget_message_reply" href="'+base+'10"></a>'}}),/missing from the discussion/)
})
test('a document alias may not also be returned as a separate reply',async()=>{
 await assert.rejects(probe(bundle(base),bundle(base),{content:reply(base+'11',12)}),/conflicts with a reply/)
})
test('two explicitly selected documents are both attributed to a single verified root',async()=>{
 const pages=[entry(11,{body:bundle(base)}),widget(base+11,reply(base+11)),entry(10,{body:bundle(base)}),
  entry(12,{body:bundle(base)}),widget(base+12,reply(base+12))]
 const result=await play([base+11,base+12,'--threads'],pages)
 assert.deepEqual(result.rows.map(x=>x.id),['10','20'])
 assert.deepEqual(result.rows[0].selectedDocuments,['11','12'])
 assert.equal(result.requests,5)
})
test('the direct message stays unchanged when a thread was not requested',async()=>{
 const result=await play([base+11],[entry(11,{body:bundle(base)})])
 assert.equal(result.rows[0].id,'11')
 assert.equal(result.requests,1)
 assert.equal(result.rows[0].documentIds,undefined)
})
test('a selected message missing a parent marker inherits the confirmed root',async()=>{
 const url=base+20
 const result=await play([url,'--threads'],[entry(20,{body:text}),widget(url,reply(url)),entry(10)])
 assert.equal(result.rows.at(-1).replyTo,'10')
})
test('a missing parent in a direct preview is restored from the exact inner reply',async()=>{
 const url=base+20
 const result=await play([url,'--threads'],[entry(20,{body:text}),widget(url,reply(url,19)+reply(url,20,19),2),entry(10)])
 assert.equal(result.rows.at(-1).replyTo,'19')
})
test('a conflicting confirmed parent cannot silently be overwritten',async()=>{
 const url=base+20,quote='<a class="tgme_widget_message_reply" href="'+base+'18"></a>'
 await assert.rejects(play([url,'--threads'],[entry(20,{body:text,quote}),widget(url,reply(url,19)+reply(url,20,19),2),entry(10)]),/parent conflicts/)
})
test('a reply missing from a limited window does not gain an inferred parent',async()=>{
 const url=base+18
 const result=await play([url,'--threads','--limit','1'],[entry(18,{body:text}),widget(url,reply(url),2),entry(10)])
 assert.equal(result.status,'partial')
 assert.equal(result.rows.find(r=>r.id==='18').replyTo,undefined)
})

const photos=(ids=[10,11])=>ids.map(id=>'<a class="grouped_media_wrap" href="'+base+id+'?single"></a>').join('')
test('a selected photo in a root album requires two matching previews',async()=>{
 const r=await probe(photos(),photos())
 assert.deepEqual(r.rows.map(m=>m.id),['10','20'])
 assert.deepEqual(r.rows[0].albumIds,['10','11'])
 assert.deepEqual(r.rows[0].selectedMembers,['11'])
 await assert.rejects(probe(photos([10,11,12]),photos()),/missing from the discussion/)
})
test('a selected photo in a reply album resolves to one verified row',async()=>{
 const url=base+21
 const run=body=>play([url,'--threads'],[entry(21,{body}),widget(url,entry(20,{url,body:photos([20,21])})),entry(10)])
 const r=await run(photos([20,21]))
 assert.deepEqual(r.rows.map(m=>m.id),['10','20'])
 assert.deepEqual(r.rows[1].albumIds,['20','21'])
 assert.deepEqual(r.rows[1].selectedMembers,['21'])
 await assert.rejects(run(photos([20,21,22])),/Conflicting selected album/)
})
test('a second selected album member resolves to an already verified reply',async()=>{
 const url=base+10
 const r=await play([url,base+21,'--threads'],[entry(10),widget(url,entry(20,{url,body:photos([20,21])})),entry(21,{body:photos([20,21])})])
 assert.deepEqual(r.rows.map(r=>r.id),['10','20'])
 assert.deepEqual(r.rows[1].selectedMembers,['21'])
})
