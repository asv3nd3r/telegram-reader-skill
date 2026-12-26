'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
globalThis.fetch = async () => { throw Error('No network in group tests') }
const {run} = require('../.agents/skills/telegram-reader-skill/scripts/read.cjs')

const base='https://t.me/sample_chat/'
const channel='https://t.me/sample_feed/42'
const api='https://t.me/api/method?api_hash=test'
const via=['@sample_chat','--via',channel]
const threaded=[base+12,'--threads']
function row(id,{url,parent,peer='p1',body='Same message'}={}) {
  const quote=parent ? (url ? '<a class="js-reply_to" data-reply-to="'+parent+'"></a>' :
    '<a class="tgme_widget_message_reply" href="'+base+parent+'"><div class="tgme_widget_message_text">quote</div></a>') : ''
  return '<div class="js-widget_message" data-post-id="'+id+'" data-peer="'+peer+'" '+
    (url?'':'data-post="sample_chat/'+id+'"')+'><div class="tgme_widget_message_bubble">'+quote+
    '<b class="tgme_widget_message_author_name">Example</b><div class="tgme_widget_message_text">'+body+'</div>'+
    '<a class="tgme_widget_message_date" href="'+(url?url+'?comment='+id:base+id)+'">'+
    '<time datetime="2026-01-01T00:00:00Z"></time></a></div></div>'
}
function widget(url,content,total=2,before='') {
  return '<div class="tgme_post_discussion_header_wrap"><span class="js-header">'+total+
    ' comments</span><a href="'+url+'">Post</a></div>'+content+
    (before?'<div class="js-messages_more" data-before="'+before+'"></div>':'')+
    '<form class="js-new_message_form"><input name="peer" value="p1"><input name="top_msg_id" value="10">'+
    '<input name="discussion_hash" value="secret"></form><script>TWidgetAuth.init({"api_url":"'+api+'"});</script>'
}
const series=(args,pages,calls=[])=>run(['--group',...args],async(url,fields)=>{
  calls.push([url,fields])
  if(!pages.length) throw Error('Unexpected request')
  return pages.shift()
})
const replies=url=>row(11,{url})+row(12,{url,parent:11})
test('only explicit public links from one group or a linked channel',async()=>{
  for(const args of [['@sample_chat'],['t.me/c/123/1'],[base+1,'t.me/other/2'],[base+'1?comment=2'],
    [base+'1','--limit','50'],[base+1,'--from','file'],[base+1,'--via',channel],['@sample_chat','--via'],
    [...via,'--limit','201'],Array(6).fill(base+1)]) {
    const calls=[]
    await assert.rejects(series(args,[],calls))
    assert.equal(calls.length,0)
  }
  await assert.rejects(run([channel,'--via',channel]),/requires --group/)
})
test('direct links retain distinct identical texts, strip quotes, preserve order and deduplicate IDs',async()=>{
  const calls=[]
  const out=await series([base+12,base+11,base+12],[row(12,{parent:11}),row(11)],calls)
  assert.deepEqual(calls,[[base+'12?embed=1',undefined],[base+'11?embed=1',undefined]])
  assert.deepEqual(out.rows.map(x=>[x.id,x.replyTo,x.text]),[['11',undefined,'Same message'],['12','11','Same message']])
  assert.equal(out.rows[1].author,'Example')
  assert.equal(out.scope,'selected_messages')
})
test('wrong permalink, hidden message, changed peer and unverified dates fail',async()=>{
  for(const html of ['',row(12),row(11).replace(base+11,base+99),row(11).replace('2026-01-01','invalid')])
    await assert.rejects(series([base+11],[html]))
  await assert.rejects(series([base+11,base+12],[row(11),row(12,{peer:'p2'})]),/identity/)
})
test('a reply expands to its actual root and covers a second anchor without extra requests',async()=>{
  const url=base+12
  const out=await series([...threaded,base+11],[row(12,{parent:11}),widget(url,replies(url)),row(10)])
  assert.equal(out.requests,3)
  assert.equal(out.status,'complete')
  assert.equal(out.scope,'selected_threads')
  assert.deepEqual(out.rows.map(x=>x.replyTo),[undefined,'10','11'])
  assert.doesNotMatch(JSON.stringify(out),/secret|api_hash/)
})
test('another link cannot extend a previously complete discussion',async()=>{
  const pages=[row(12,{parent:11}),widget(base+12,replies(base+12)),row(10),
    row(15,{parent:12}),widget(base+15,replies(base+15))]
  await assert.rejects(series([...threaded,base+15],pages),/missing from the discussion/)
})
test('a second anchor outside a limited discussion stays visible without claiming completeness',async()=>{
  const out=await series([...threaded,base+11,'--limit','1'],[
    row(12,{parent:11}),widget(base+12,row(12,{url:base+12}),2,12),row(10),
    row(11),widget(base+11,row(12,{url:base+11}),2,12)])
  assert.equal(out.status,'partial')
  assert.deepEqual(out.rows.map(x=>[x.id,x.replyTo]),[['10',undefined],['11',undefined],['12','11']])
})
test('one ID cannot be a reply or a root in two different discussions',async()=>{
  const url=base+12, next=base+25
  const first=id=>[row(12),widget(url,replies(url)+row(id,{url}),3),row(10)]
  for (const body of ['Same message','Conflicting']) {
    const second=widget(next,row(25,{url:next})+row(26,{url:next,body})).replace('value="10"','value="20"')
    await assert.rejects(series([...threaded,next],[...first(26),row(25),second,row(20)]),/across discussions/)
  }
  const second=widget(next,row(25,{url:next}),1).replace('value="10"','value="20"')
  await assert.rejects(series([...threaded,next],[...first(20),row(25),second,row(20)]),/across discussions/)
})
test('a direct preview with no visible discussion must agree with a later thread containing it',async()=>{
  await assert.rejects(series([base+11,...threaded],[row(11,{body:'Different'}),'',row(12),
    widget(base+12,replies(base+12)),row(10)]),/message conflicts/)
})
test('unavailable discussion still preserves the selected public message',async()=>{
  const out=await series(threaded,[row(12),''])
  assert.equal(out.status,'partial')
  assert.equal(out.threads[0].status,'unavailable')
  assert.equal(out.rows.length,1)
})
test('a verification page stops further selected threads even when the HTTP request succeeded',async()=>{
  const calls=[],challenge='<iframe src="https://hcaptcha.com/"></iframe>'
  await assert.rejects(series([...threaded,base+31],[row(12),challenge,row(31)],calls),/requires verification/)
  assert.equal(calls.length,2)
})
test('channel lookup selects only the latest visible post and verifies group ownership',async()=>{
  const feed='<div data-post="sample_feed/42"></div><div data-post="sample_feed/39"></div>'
  const html=widget(channel,replies(channel))
  const out=await series(['@sample_chat','--via','@sample_feed'],[feed,html,row(10)])
  assert.equal(out.via,channel)
  assert.equal(out.urlPrefix,base)
  assert.equal(out.threads[0].scanned,2)
  await assert.rejects(series(via,[html,row(10,{peer:'p2'})]),/requested group/)
  await assert.rejects(series(via,[widget(channel,row(11,{url:channel,peer:'p2'})),row(10)]),/Unverified/)
})
test('mismatched counters, explicit reply limits and byte caps are partial',async()=>{
  const one=row(12,{url:channel})
  const short=await series(via,[widget(channel,one),row(10)])
  assert.equal(short.threads[0].reason,'total_unverified')
  const cut=await series([...via,'--limit','1'],[widget(channel,one,2,12),row(10)])
  assert.equal(cut.threads[0].reason,'requested_limit')
  const small=await series([base+10,base+11,'--max-bytes','450'],[row(10),row(11,{body:'🌿'.repeat(500)})])
  assert.equal(small.status,'partial')
  assert.equal(small.output.reason,'max_bytes')
  assert.ok(Buffer.byteLength(JSON.stringify(small))+1<=450)
})
test('alternate fragment links are never followed and require same-group verification',async()=>{
  const url=base+10
  const page=widget(url,row(12,{url,parent:11}),2,12)
  const fragment=JSON.stringify({ok:true,comments_cnt:2,comments_html:row(11,{url:'https://t.me/other/42'})})
  for (const match of [true,false]) {
    const calls=[]
    const out=await series([url,'--threads'],[row(10),page,fragment,row(11,{parent:10,body:match?'Same message':'Different'})],calls)
    assert.equal(calls[2][0],api)
    assert.equal(calls[2][1].method,'loadComments')
    assert.equal(calls[3][0],base+'11?embed=1')
    assert.equal(out.status,match?'complete':'partial')
    assert.equal(out.rows.length,match?3:2)
  }
})
test('large unverified pages stop without scanning links and identify unread anchors',async()=>{
  const url=base+10
  const items=Array.from({length:11},(_,i)=>row(11+i,{url:'https://t.me/other/42'})).join('')
  const out=await series([url,base+40,'--threads'],[row(10),widget(url,row(22,{url}),12,22),
    JSON.stringify({ok:true,comments_cnt:12,comments_html:items})])
  assert.equal(out.requests,3)
  assert.equal(out.threads[0].reason,'verification_limit')
  assert.deepEqual(out.notRead,['40'])
})

test('parent chain follows only explicit same-group links in chronological order',async()=>{
  const calls=[]
  const out=await series([base+98,'--parents'],[row(98,{parent:66}),row(66,{parent:12}),row(12)],calls)
  assert.equal(out.scope,'parent_chain')
  assert.deepEqual(out.rows.map(x=>x.id),['12','66','98'])
  assert.deepEqual(calls.map(x=>x[0]),[98,66,12].map(k=>base+k+'?embed=1'))
  assert.equal(out.status,'complete')
})
test('unknown or hidden parent stops the chain and preserves verified rows',async()=>{
  const link=[base+30,'--parents']
  const first=row(30,{parent:12})
  for(const foreign of [row(12,{peer:'p2'}),'']){
    const out=await series(link,[first,foreign])
    assert.equal(out.reason,'parent_unavailable')
    assert.deepEqual(out.rows.map(x=>x.id),['30'])
  }
  const out=await series(link,[first.replace(base+12,'https://t.me/other/12')])
  assert.equal(out.reason,'unknown_parent')
  assert.equal(out.requests,1)
  assert.equal(out.status,'partial')
})
test('parent chain has an independent hard stop and unambiguous arguments',async()=>{
  const out=await series([base+40,'--parents'],Array.from({length:12},(_,i)=>row(40-i,{parent:39-i})))
  assert.equal(out.reason,'parent_limit')
  assert.equal(out.requests,12)
  for(const args of [[base+12,base+13],[base+12,'--threads'],[base+12,'--limit','1'],via]){
    const calls=[]
    await assert.rejects(series([...args,'--parents'],[],calls))
    assert.equal(calls.length,0)
  }
})
const focus=channel+'?comment=11'
const input='<div data-post="sample_feed/42"><div class="tgme_widget_message_text">Original</div></div>'
const recent=widget(channel,row(201,{url:channel}),740,201)
const reply=(html,n=740)=>JSON.stringify({ok:true,comments_html:html,comments_cnt:n})
const lookup=async(args,pages,calls=[])=>{
  const out=await run(args,async(url,fields)=>{
    calls.push({url,fields})
    if(!pages.length)throw Error('Unexpected request')
    return pages.shift()
  })
  return out.posts[0]
}
test('direct lookup uses the quoted ID, retains metadata and excludes its neighbors',async()=>{
  const calls=[]
  const p=await lookup([focus,'--fields','author,date'],[input,recent,reply(replies(channel))],calls)
  assert.equal(p.text,'Original')
  assert.deepEqual(calls[2],{url:api,fields:{method:'loadComments',peer:'p1',top_msg_id:'10',discussion_hash:'secret',comment_id:'11'}})
  const c=p.comments
  assert.equal(c.found,true)
  assert.equal(c.scanned,3)
  assert.equal(c.loaded,1)
  assert.equal(c.items[0].author,'Example')
  assert.equal(c.items[0].url,focus)
  assert.equal(c.status,'partial')
  assert.equal(c.reason,'focus_reached')
  assert.doesNotMatch(JSON.stringify(p),/secret|api_hash/)
})
test('omit the post without losing the source or selecting a different discussion',async()=>{
  const calls=[]
  const p=await lookup([focus,'--no-post'],[recent,reply(replies(channel))],calls)
  assert.equal(p.url,channel)
  assert.equal(p.text,undefined)
  assert.equal(p.comments.items[0].url,focus)
  assert.equal(calls.length,2)
  assert.ok(calls[0].url.startsWith(channel+'?embed='))
  const bad=await lookup([focus,'--no-post'],[recent.replace(channel,channel+'1')])
  assert.equal(bad.comments.status,'error')
  const single=await lookup([channel+'?comment=201','--no-post'],[recent])
  assert.equal(single.comments.found,true)
  for(const flags of [[channel],[focus,'--stats'],[focus,'--html','test'],[focus,'--save','file']]){
    const log=[]
    await assert.rejects(lookup([...flags,'--no-post'],[],log))
    assert.equal(log.length,0)
  }
})
test('direct lookup rejects unverified fragments without leaking text or making more requests',async()=>{
  for(const fragment of [reply(row(11,{url:channel,peer:'other'})),reply(row(11,{url:channel+'9'})),reply(row(11,{url:channel}).replace('tgme_widget_message_date','other')),reply(row(13,{url:channel})),'{}','not json']){
    const calls=[]
    const c=(await lookup([focus],[input,recent,fragment],calls)).comments
    assert.equal(c.found,false)
    assert.equal(c.status,'partial')
    assert.deepEqual(c.items,[])
    assert.equal(calls.length,3)
  }
})
test('custom scan bounds and exhaustive branch requests never use a local window',async()=>{
  for(const flags of [['--threads'],['--comments','all'],['--comments','150']]){
    const calls=[]
    const p=await lookup([focus,...flags],[input,recent,reply(replies(channel))],calls)
    assert.equal(calls[2].fields.before_id,'201')
    assert.equal(calls[2].fields.comment_id,undefined)
    assert.equal(p.comments.found,true)
    assert.equal(p.comments.loaded,flags[0]==='--threads'?2:1)
  }
})
test('direct lookup marks a changed count and does not round 20-digit IDs',async()=>{
  const id='90071992547409930001',calls=[]
  const html=widget(channel,row('90071992547409930010',{url:channel}),740,'90071992547409930010')
  const p=await lookup([channel+'?comment='+id],[input,html,reply(row(id,{url:channel}),741)],calls)
  assert.equal(calls[2].fields.comment_id,id)
  assert.equal(p.comments.reason,'total_changed')
  assert.equal(p.comments.total,'741')
  assert.equal(p.comments.found,true)
})

test('cap keeps the explicitly requested message in a parent chain and thread',async()=>{
  const limit=['--max-bytes','550']
  const parents=await series([base+98,'--parents',...limit],[row(98,{parent:66}),row(66,{parent:12,body:'a'.repeat(2000)}),row(12)])
  assert.equal(parents.status,'partial')
  assert.deepEqual(parents.rows.map(r=>r.id),['98'])
  const thread=await series([...threaded,...limit],[row(12),widget(base+12,replies(base+12)),row(10,{body:'b'.repeat(2000)})])
  assert.equal(thread.status,'partial')
  assert.deepEqual(thread.rows.map(r=>r.id),['12'])
})
test('a missing public page in a batch does not drop another verified message',async()=>{
  const r=await series([base+10,base+15,base+20],[row(10),'',row(20)])
  assert.equal(r.status,'partial')
  assert.deepEqual(r.notRead,['15'])
  assert.deepEqual(r.rows.map(m=>m.id),['10','20'])
  await assert.rejects(series([base+10,base+15],[row(10),row(999)]))
})
test('strict group metrics retain the selected ID for unavailable threads and rounded totals for verified roots',async()=>{
  const unavailable=await series([...threaded,'--metrics-only'],[row(12),'']);
  assert.deepEqual(unavailable.threads,[{id:12,partial:true,unavailable:true,total:null,rounded:false,scanned:null}]);
  const out=await series([...via,'--metrics-only'],[widget(channel,replies(channel),'1.2K'),row(10)]);
  assert.deepEqual(out.threads,[{id:10,partial:true,unavailable:false,total:1200,rounded:true,scanned:2}]);
});
