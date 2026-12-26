'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
globalThis.fetch = async () => { throw Error('No network in metadata tests') }
const {extract,discussion,run} = require('../.agents/skills/telegram-reader-skill/scripts/read.cjs')

const source='https://t.me/sample_feed/42'
const group='https://t.me/sample_chat/12'
const now='2026-01-01T00:00:00Z'
const body=text=>'<div class="tgme_widget_message_text">'+text+'</div>'
const label=(name,text)=>'<span class="tgme_widget_message_'+name+'">'+text+'</span>'
const stamp=(url,date)=>'<a class="tgme_widget_message_date" href="'+url+'"><time datetime="'+date+'"></time></a>'
const post=html=>extract('<div data-post="sample_feed/42">'+html+'</div>',
  {channel:'sample_feed',meta:true,links:true})[0]

test('Oversized names become unknown after decoding without shortening the message',()=>{
  const name='🌿'.repeat(256)
  const long=name+'庭'
  const p=post(body(long)+label('from_author','&#x1F33F;'.repeat(256))+label('forwarded_from_name',long))
  assert.equal(p.signature,name)
  assert.equal(p.forwardedFrom,null)
  assert.equal(p.text,long)
  assert.equal(post(label('from_author',long)).signature,null)
})
test('The extra link label can be omitted without changing the original text or destination',()=>{
  const name='庭'.repeat(1024), long=name+'園'
  const url='https://example.invalid/'+'x'.repeat(1100)
  const link=s=>'<a href="'+url+'">'+s+'</a>'
  const p=post(body(link(name)+link(long)))
  assert.equal(p.text,name+long)
  assert.deepEqual(p.links,[{text:name,url},{text:null,url}])
})
test('Oversized reaction labels keep their counts and custom IDs, oversize counters are unknown',()=>{
  const reaction=(icon,n)=>'<span class="tgme_reaction">'+icon+n+'</span>'
  const emoji='🌿'.repeat(32), long=emoji+'🌿', digits='1'.repeat(65)
  const p=post(label('reactions',reaction('<b>'+emoji+'</b>',1)+
    reaction('<tg-emoji emoji-id="33"><img alt="'+long+'"></tg-emoji>',2)+
    reaction('<b>☀️</b>',digits))+label('views',digits)+stamp(source,now+' '.repeat(60)))
  assert.deepEqual(p.reactions,[{emoji,count:'1'},{emoji:null,type:'custom',customId:'33',count:'2'},
    {emoji:'☀️',count:null}])
  assert.equal(p.views,null)
  assert.equal(p.date,null)
})
const message=(url,date,groupRow=false)=>'<div class="js-widget_message" data-post-id="12" '+
  (groupRow?'data-peer="sample" data-post="sample_chat/12"':'')+'>'+
  label('author_name','山'.repeat(257))+body('Hello')+stamp(url,date)+'</div>'
test('Comment metadata bounds apply even when a long counter would parse as a small number',()=>{
  const header='<div class="tgme_post_discussion_header_wrap"><span class="js-header">'+
    '0'.repeat(64)+'1 comment</span><a href="'+source+'">Post</a></div>'
  const c=discussion(header+message(source+'?comment=12',now+' '.repeat(60)),source,1,{},false,{meta:true})
  assert.equal(c.total,null)
  assert.equal(c.items[0].author,null)
  assert.equal(c.items[0].date,null)
  assert.equal(c.items[0].text,'Hello')
})
test('Group reads omit oversized author names and still require a valid bounded timestamp',async()=>{
  const read=date=>run(['--group',group],async()=>message(group,date,true))
  const out=await read(now)
  assert.equal(out.rows[0].author,null)
  assert.equal(out.rows[0].text,'Hello')
  await assert.rejects(read(now+' '.repeat(60)),/timestamp/)
})
