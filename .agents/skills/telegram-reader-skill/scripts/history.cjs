'use strict';

// Partial, read-only discovery from explicitly selected public Telegram sources.
// Numeric IDs are opaque strings. Only verified pagination controls advance a page.
const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const DAY = 86400000, ID = /^[1-9]\d{0,19}$/, MAX_FILE = 32*1024*1024;
const REQUEST_LIMIT=256, PAGE_LIMIT=100, BYTE_LIMIT=64*1024*1024;
const digest = value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const validId = id=>typeof id==='string' && ID.test(id);
const check = (ok,message)=>{if (!ok) throw Error(message);};
const unique = values=>[...new Set(values)];
const shift = (day,n)=>new Date(Date.parse(day)+n*DAY).toISOString().slice(0,10);

function options(v,keys,pos,target) {
  const allowed = ['group','via','since','until','tz','lookback','deep','lookahead',
    'cache','cache-text','changes','refresh','summary','compact','max-bytes','fast'];
  check(keys.every(k=>allowed.includes(k)) && keys.length===unique(keys).length && pos.length && pos.length<=21,
    'Use --group @GROUP --since YYYY-MM-DD with --via or up to 20 group links. See --help.');
  const links=pos.map(target), group=links[0].channel.toLowerCase();
  check(links.every((x,i)=>!x.focus && x.channel.toLowerCase()===group && (!i || x.id)),
    'Use one public group and its direct message links.');
  const seeds=unique(links.map(x=>x.id).filter(Boolean));
  const via=v.via===undefined ? null : target(v.via);
  if (via) via.channel=via.channel.toLowerCase();
  check((via || seeds.length) && seeds.length<=20 && !via?.focus && via?.channel!==group,
    'Supply a linked channel with --via or a public message link from this group.');
  const since=v.since, until=v.until??since, tz=v.tz??'UTC';
  for (const date of [since,until]) check(/^(?:19|20)\d\d-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) && shift(date,0)===date,'Expected a valid YYYY-MM-DD date.');
  check(until>=since && Date.parse(until)-Date.parse(since)<31*DAY,'Use 1–31 inclusive days in date order.');
  let calendar;
  try {
    calendar=new Intl.DateTimeFormat('en-US',{timeZone:tz,calendar:'iso8601',
      numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'});
  } catch {throw Error('Expected a time zone such as Europe/Moscow or UTC.');}
  const day=value=>{
    check(typeof value==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
      && Number.isFinite(Date.parse(value)) && shift(value.slice(0,10),0)===value.slice(0,10),
      'Missing or invalid Telegram timestamp.');
    const parts=Object.fromEntries(calendar.formatToParts(new Date(value)).map(x=>[x.type,x.value]));
    return parts.year+'-'+parts.month+'-'+parts.day;
  };
  const deep=!!v.deep;
  check(!v.fast || (deep && !v.refresh),'Use --fast with --deep and without --refresh.');
  const days=(n,fallback)=>{
    check(n===undefined || (/^(0|[1-9]\d?)$/.test(n) && +n<=90),'Use 0–90 days for post search windows.');
    return n===undefined ? fallback : +n;
  };
  const feed=via && !via.id;
  check((v.lookback===undefined || feed) && (v.lookahead===undefined || (feed && deep)),
    'Use --lookback with a channel feed. --lookahead also requires --deep.');
  const from=shift(since,-days(v.lookback,feed?7:0)), to=shift(until,days(v.lookahead,feed && deep?7:0));
  const cap=v['max-bytes'];
  check(cap===undefined || (/^\d{1,8}$/.test(cap) && +cap>=256 && +cap<=MAX_FILE),'Expected --max-bytes 256..33554432.');
  check((v.cache===undefined || v.cache.trim()) && (v.cache || !(v['cache-text'] || v.changes || v.refresh)),
    'Use --cache DIR with --cache-text, --changes or --refresh.');
  check(!(v.summary && (v.compact || v.changes)),'Use --summary without --compact or --changes.');
  return {history:true,group,via,seeds,deep,fast:!!v.fast,since,until,tz,from,to,day,maxBytes:+cap||0,compact:!!v.compact,
    cache:v.cache,withText:!!v['cache-text'],changes:!!v.changes,refresh:!!v.refresh,summary:!!v.summary};
}

// The cache is opt-in and scoped to a specific group, source set, date window and
// retention policy. Only the visible selection can contain text, never raw HTML,
// widget credentials or unrelated conversations. Cached IDs are validated again.
function openCache(o) {
  if (!o.cache) return {};
  const {group,via,seeds,deep,since,until,tz,from,to,withText}=o;
  // Metadata never retains display labels. Text caches do, so isolate
  // accelerated reads and start fresh for earlier, unlabelled text caches.
  const retention=withText ? (o.fast?'fast-text':'standard-text') : false;
  const key=digest([2,group,via,seeds,deep,since,until,tz,from,to,retention]);
  const storage=require('./storage.cjs');
  const dir=storage.cacheDir(o.cache);
  const identity=fs.lstatSync(dir);
  const file=path.join(dir,'telegram-range-'+key+'.json');
  function load() {
    const bytes=storage.readFile(file,MAX_FILE,'Unexpected Telegram cache file.',true);
    if (!bytes) return;
    let data;
    try { data=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes)); } catch {}
    check(data?.key===key && data.state?.threads && data.checksum===digest(data.state),
      'Invalid Telegram cache. Use an empty cache directory.');
    return data;
  }
  const old=load();
  function commit(state) {
    const bytes=JSON.stringify({key,checksum:digest(state),state});
    check(Buffer.byteLength(bytes)<=MAX_FILE,'Cache exceeds 32 MiB. Choose a smaller date window.');
    const current=fs.lstatSync(storage.cacheDir(dir,false));
    check(current.dev===identity.dev && current.ino===identity.ino,'Cache directory changed during the read.');
    const lock=file+'.lock', tmp=file+'.'+randomUUID()+'.tmp';
    let fd,ownTemp=false;
    try {
      fd=fs.openSync(lock,'wx',0o600);
      check(load()?.checksum===old?.checksum,'Another reader updated this cache. Run again.');
      const out=fs.openSync(tmp,'wx',0o600);
      ownTemp=true;
      try { fs.writeFileSync(out,bytes); } finally { fs.closeSync(out); }
      fs.renameSync(tmp,file);
      ownTemp=false;
    } finally {
      if (ownTemp) fs.unlinkSync(tmp);
      if (fd!==undefined) {fs.closeSync(fd);fs.unlinkSync(lock);}
    }
  }
  return {previous:old?.state,commit};
}

// Parse a literal same-group link, then construct a fresh URL from the trusted
// handle and validated ID. Never request a user-supplied destination verbatim.
function reference(href,group) {
  if (!href || href.length>4096 || /[\s\\\x00-\x1f\x7f]/.test(href)) return;
  const m=/^(?:https?:)?\/\/(?:t\.me|telegram\.me)\/(?:s\/)?(\w+)\/(?:[1-9]\d{0,19}\/)?([1-9]\d{0,19})\/?(?:[?#].*)?$/i.exec(href);
  if (m && m[1].toLowerCase()===group && !/[?&]comment=/i.test(href)) return m[2];
  if (/^tg:\/\/resolve\?/i.test(href)) {
    const p=new URLSearchParams(href.slice(href.indexOf('?')+1));
    if (p.getAll('domain').length===1 && p.get('domain').toLowerCase()===group &&
        p.getAll('post').length===1 && validId(p.get('post')) && !p.has('comment')) return p.get('post');
  }
}

function links(node,o,d) {
  if (!o.deep) return [];
  const areas=[...d.by(node,'tgme_widget_message_text'),...d.by(node,'tgme_widget_message_forwarded_from')];
  return unique(areas.flatMap(area=>d.find(area,n=>n.tag==='a' && n.closed)
    .map(n=>reference(n.a.href,o.group)).filter(Boolean)));
}
function album(node,group,id,d) {
  return d.photoMembers(node,group,id) || d.documentMembers(node,group,id) || [id];
}
function record(item,id,root,node,o,d) {
  const local=o.day(item.date), selected=local>=o.since && local<=o.until;
  const members=album(node,o.group,id,d);
  const refs=links(node,o,d);
  const body=[item.date,item.replyTo || (id===root?null:root),item.author??null,item.text,item.media??null];
  // Telegram can hide or restore display labels between two identical reads.
  // Author visibility is metadata and does not constitute a message edit.
  // Out-of-range replies retain IDs and edges only.
  return {id,...(members.length>1?{members}:{}),...(refs.length?{refs}:{}),
    ...(selected?{day:local,hash:digest([root,Date.parse(item.date),body[1],body[3],body[4],members,refs]),body}:{})};
}
const memberIds=r=>r.members || [r.id];
const matches=(a,b)=>a.id===b.id && memberIds(a).join(',')===memberIds(b).join(',');
const idsOf=rows=>new Set(rows.flatMap(memberIds));
const needsBody=(r,o,baseline)=>r.day && !r.body && !o.summary &&
  !(o.changes && baseline?.[r.id]===r.hash);

// A fresh newest page must overlap the last verified cursor. Only reuse the
// suffix if order, member IDs and the exact Telegram count all agree. The ten
// newest replies are re-read on every hit. A full recheck is due after 24 h.
function merge(old,fresh,total,ctx) {
  if (!old?.rows.length || !Number.isSafeInteger(total)) return;
  const start=fresh.findIndex(r=>r.id===old.latest);
  if (start<0) return;
  const overlap=fresh.slice(start);
  if (!overlap.every((r,i)=>old.rows[i] && matches(r,old.rows[i]))) return;
  const tail=old.rows.slice(overlap.length);
  if (!tail.length) return;
  const all=fresh.concat(tail);
  if (idsOf(all).size!==total || all.length>2000) return;
  const {o,baseline}=ctx;
  if (tail.some(r=>needsBody(r,o,baseline))) return;
  return {all,reused:tail.length};
}

async function pages(ctx,url,html,route,old,picked) {
  const {o,d,request,message}=ctx;
  const {endpoint,fields}=route, root=fields.top_msg_id;
  const options={fields:['date','author'],threads:true,groupPeer:fields.peer,groupRoot:root,checkReply:true};
  const list=[], seen=new Set();
  let cursor, total, changed=false, polls=true;
  for (let page=1; page<=PAGE_LIMIT; page++) {
    const meta={};
    const parsed=d.discussion(html,url,2000,meta,page>1,options);
    if (!parsed.items) return {rows:list,total,reason:'page_unavailable'};
    const nodes=new Map(d.by(meta.root,'js-widget_message').filter(n=>n.a['data-post-id']).map(n=>[n.a['data-post-id'],n]));
    check(nodes.size===parsed.items.length,'Unexpected discussion page size.');
    if (page===1) {
      total=d.exactTotal(parsed.total);
      const after=d.by(meta.root,'js-messages_more').filter(n=>'data-after' in n.a);
      polls=parsed.items.length===0 || (after.length===1 && after[0].classes.includes('autoload') &&
        after[0].a['data-after']===d.idOf(parsed.items[0]));
    }
    // Do not commit a page with a mismatched permalink. Inconclusive
    // metadata stops this thread only. Transport and identity errors still stop the run.
    for (const item of parsed.items) {
      const id=d.idOf(item);
      if (meta.recheck?.has(id)) {
        const direct=(await message(id)).item;
        if (!direct.text || !validId(direct.replyTo))
          return {rows:list,total,reason:'reply_unverified'};
        check(direct.date===item.date && direct.text && direct.text===item.text &&
          direct.replyTo===(item.replyTo||root),'Unverified alternate reply permalink.');
      }
    }
    for (const item of parsed.items) {
      const id=d.idOf(item);
      check(!seen.has(id) && (!list.length || d.newest(list.at(-1).id,id)<0),'Non-decreasing reply page.');
      if (list.length===2000) return {rows:list,total,reason:'reply_limit'};
      // Check the selected permalink even outside the date window. Resolve its
      // parent before computing the fingerprint or dropping the reply body.
      if (picked?.id===id) {
        check(item.date===picked.date && item.text===picked.text,'Linked message conflicts with its discussion.');
        if (validId(picked.replyTo) && validId(item.replyTo))
          check(picked.replyTo===item.replyTo,'Selected parent conflicts with discussion.');
        if (!validId(item.replyTo)) item.replyTo=picked.replyTo || item.replyTo;
      }
      const row=record(item,id,root,nodes.get(id),o,d);
      for (const member of memberIds(row)) {
        check(!seen.has(member) && BigInt(member)>BigInt(root),'Overlapping group media.');
        seen.add(member);
      }
      list.push(row);
    }
    if (meta.unresolved) return {rows:list,total,reason:'unknown_navigation'};
    if (!meta.before) {
      const reason=changed?'changed_during_scan':seen.size!==total?'counter_mismatch':undefined;
      return {rows:list,total,reason,verified:!reason && polls};
    }
    if (!o.deep) return {rows:list,total,reason:'recent_page'};
    if (polls && !changed && old) {
      const hit=merge(old,list,total,ctx);
      if (hit) return {rows:hit.all,total,reused:hit.reused,verified:true};
    }
    if (list.length>=2000 || page===PAGE_LIMIT) return {rows:list,total,reason:'reply_limit'};
    check(validId(meta.before) && parsed.items.length && (!cursor || BigInt(meta.before)<BigInt(cursor)),
      'Invalid discussion pagination cursor.');
    cursor=meta.before;
    const more=async()=>{
      const raw=await request(endpoint,{method:'loadComments',...fields,before_id:cursor});
      let next;
      try { next=JSON.parse(raw); } catch {}
      check(next?.ok===true && typeof next.comments_html==='string','Telegram did not return a discussion page.');
      return next;
    };
    let next=await more();
    // One recheck of an empty, successful response at the exact same cursor.
    // Never retry a transport error, rejection, challenge or changed count.
    if (!next.comments_html.trim() && next.comments_cnt===total && total>seen.size &&
        !next.error && !ctx.info.rechecks) {
      ctx.info.rechecks=1;
      next=await more();
    }
    // A rounded heading such as 1.2K has no exact value to compare yet.
    const count=next.comments_cnt;
    if (count!==undefined) {
      if (!Number.isSafeInteger(count) || count<0) changed=true;
      else if (total===null) total=count;
      else if (count!==total) changed=true;
    }
    html=next.comments_html;
  }
}

// Follow the feed's own "more" links. The date window applies to source posts
// only here. Every reply is independently filtered in the user's time zone.
async function posts(ctx) {
  const {o,d,request,info,enqueue,issue}=ctx;
  if (!o.via) return [];
  const handle=o.via.channel;
  if (o.via.id) {
    const id=o.via.id;
    if (!o.deep) return [{id}];
    const html=await request('https://t.me/s/'+handle+'/'+id);
    info.feedPages++;
    const [p]=d.extract(html,{channel:handle,id,limit:1,only:true});
    const nodes=d.find(d.tree(html),n=>n.a['data-post']?.toLowerCase()===handle+'/'+id);
    if (!p || nodes.length!==1) {
      issue('post_body_unavailable','p'+id);
      return [{id}];
    }
    for (const ref of links(nodes[0],o,d)) enqueue(ref,{post:id});
    return [{id,day:o.day(p.date)}];
  }
  const list=[], seen=new Set();
  const priority=p=>p.day>o.until?2:p.day<o.since?1:0;
  let before,overflow=false;
  for (let page=0;page<10;page++) {
    const html=await request('https://t.me/s/'+handle+(before?'?before='+before:''));
    const dom=d.tree(html);
    const rows=d.extract(html,{channel:handle,limit:100,only:true,before});
    info.feedPages++;
    check(rows.length,'No verified public posts on the requested channel page.');
    let older=false;
    const nodes=new Map(d.find(dom,n=>'data-post' in n.a).map(n=>[n.a['data-post'].toLowerCase(),n]));
    for (const p of rows) {
      const id=p.url.split('/').at(-1), day=o.day(p.date);
      if (day<o.from) {older=true;continue;}
      if (day>o.to || seen.has(id)) continue;
      seen.add(id);
      list.push({id,day,refs:links(nodes.get(handle+'/'+id),o,d)});
    }
    // Keep feed order unless the budget overflows. A later page may still
    // replace lookahead posts with requested dates or earlier discussions.
    if (list.length>100) {
      if (!overflow) issue('post_limit');
      overflow=true;
      list.sort((a,b)=>priority(a)-priority(b));
      list.length=100;
      if (list.at(-1).day<=o.until) break;
    }
    if (older) break;
    const nav=d.by(dom,'js-messages_more').filter(n=>'data-before' in n.a);
    if (!nav.length) break;
    const next=nav[0].a['data-before'];
    check(nav.length===1 && validId(next) && (!before || BigInt(next)<BigInt(before)) &&
      nav[0].a.href?.toLowerCase()==='/s/'+handle+'?before='+next,'Invalid channel pagination link.');
    before=next;
    if (page===9) issue('feed_limit');
  }
  // References from displaced posts must not spend the group link budget.
  for (const {id,refs} of list) for (const ref of refs) enqueue(ref,{post:id});
  return list.map(({id,day})=>({id,day}));
}

function failure(err) {
  return typeof err?.message==='string' && err.message.trim() ? err : Error('Group discovery stopped.');
}

// A deep scan can start one independent widget ahead in collect().
// All requests share the same clock, budgets and stop signal.
function transport(get,live,startGap,info,checkedPreview) {
  const cancel=new AbortController();
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  let gate=Promise.resolve(),nextStart=0;
  function stop(err) {
    if (!cancel.signal.aborted) cancel.abort(failure(err));
    return cancel.signal.reason;
  }
  async function start(url,fields) {
    cancel.signal.throwIfAborted();
    if (live && info.requests) {
      if (!startGap) await wait(1000);
      else while (performance.now()<nextStart)
        await wait(Math.ceil(nextStart-performance.now()));
    }
    cancel.signal.throwIfAborted();
    check(info.requests<REQUEST_LIMIT && info.bytes<BYTE_LIMIT,'Group discovery budget reached.');
    info.requests++;
    const response=get(url,fields,cancel.signal);
    nextStart=performance.now()+startGap;
    // Release the gate after dispatch. Reading the response can overlap.
    return {response};
  }
  async function request(url,fields) {
    try {
      gate=gate.then(()=>start(url,fields));
      const {response}=await gate;
      const html=await response;
      info.bytes+=Buffer.byteLength(html);
      check(info.bytes<=BYTE_LIMIT,'Group discovery budget reached.');
      checkedPreview(html);
      cancel.signal.throwIfAborted();
      return html;
    } catch (err) {throw stop(err);}
  }
  return {request,stop};
}

function reader(o,get,d,previous) {
  const prefix='https://t.me/'+o.group+'/';
  const info={feedPages:0,posts:0,postThreads:0,linkedThreads:0,seedThreads:0,linkedTargets:0,
    recentOnly:0,requests:0,bytes:0};
  const direct=new Map(), threads=new Map(), queue=new Map(), covered=new Set(), selected=new Map();
  const issues=[], saved={}, now=Date.now();
  const baseline=previous?.baseline;
  let peer;
  const issue=(reason,source)=>issues.push(source?{reason,source}:{reason});
  function enqueue(id,via) {
    check(validId(id),'Invalid public group reference.');
    if (!queue.has(id)) queue.set(id,via);
  }
  for (const id of o.seeds) enqueue(id,{seed:id});
  const recent=t=>t && now>=t.rebuilt && now-t.rebuilt<DAY;
  const warm=o.deep && !o.refresh && previous && Object.values(previous.threads).some(recent);
  // Scheduling is independent of cache eligibility. A first read must still
  // fetch full pages and follow every verified cursor, even with no cache.
  const cold=o.deep && !o.refresh && !previous;
  // Fast public previews sometimes omit display labels. Keep a wider gap
  // for the initial transcript unless speed was requested or names are unused.
  const fast=o.fast || (o.summary && !o.withText);
  const startGap=cold && !fast ? 1000 : (cold || warm ? 200 : 0);
  const {request,stop}=transport(get,d.live,startGap,info,d.checkedPreview);
  function prior(key,anchorHash) {
    const t=previous?.threads[key];
    return warm && recent(t) && t.anchorHash===anchorHash ? t : null;
  }
  async function message(id,optional=false) {
    check(validId(id),'Invalid direct message ID.');
    if (!direct.has(id)) {
      const html=await request(prefix+id+'?embed=1');
      const dom=d.tree(html);
      const nodes=d.find(dom,n=>n.a['data-post']?.toLowerCase()===o.group+'/'+id);
      if (optional && !nodes.length) return null;
      const data=d.groupMessage(html,o.group,id);
      peer??=data.peer;
      check(peer===data.peer,'Group identity changed.');
      check(!previous || previous.peer===digest(peer),'Group no longer matches this cache.');
      data.node=nodes[0];
      direct.set(id,data);
    }
    return direct.get(id);
  }
  const ctx={o,d,request,message,info,enqueue,issue,baseline};
  const cache={reusedThreads:0,reusedRows:0,reusedInRange:0};
  function addRows(rows,root,source) {
    for (const row of rows) {
      for (const member of memberIds(row)) {
        check(validId(member) && !covered.has(member),'Conflicting message identities across discussions.');
        covered.add(member);
      }
      for (const id of row.refs||[]) enqueue(id,{from:row.id});
      if (!row.day) continue;
      if (!row.body || row.cached) cache.reusedInRange++;
      selected.set(row.id,{...row,root,source});
    }
  }

  const postUrl=p=>'https://t.me/'+o.via.channel+'/'+p.id;
  function widget(url,old) {
    // Metadata alone cannot reproduce requested text. Keep the full first
    // page in this case so a repeat cannot cost an extra page per thread.
    const reuse=old && old.rows.length>10 && !old.rows.some(r=>needsBody(r,o,baseline));
    return request(url+'?embed=1&discussion=1&comments_limit='+(reuse?10:50));
  }
  async function visit(post,id,via,preloaded) {
    const source=post?'post':via.seed?'seed':'link';
    const url=post?postUrl(post):prefix+id;
    const key=post?'p'+post.id:'g'+id;
    const picked=id && await message(id,true);
    if (id && !picked) {issue('message_unavailable',key);return;}
    const anchorHash=picked?digest(['verified-parent',picked.item.date,picked.item.text,picked.item.replyTo,
      picked.item.media,links(picked.node,o,d)]):undefined;
    const old=prior(key,anchorHash);
    const html=preloaded??await widget(url,old);
    const dom=d.tree(html);
    if (!d.verifiedHeader(dom,url) || d.by(dom,'js-new_message_form').length!==1) {
      issue('discussion_unavailable',key);
      if (picked) {
        const row=record(picked.item,id,id,picked.node,o,d);
        const priorThread=previous?.threads[key];
        const anchor=priorThread?.anchorHash===anchorHash && priorThread?.rows.find(r=>r.id===id);
        // Losing the widget is not a message edit. Keep only the matching
        // fingerprint for comparison, never present a stale root or body.
        if (row.day && anchor?.hash && matches(row,anchor)) {
          row.hash=anchor.hash;
          saved[key]={root:priorThread.root,anchorHash,rebuilt:0,rows:[{id,hash:row.hash,members:row.members}]};
        }
        addRows([row],null,source);
      }
      return;
    }
    const route=d.widgetRequest(dom,html), {peer:owner,top_msg_id:root}=route.fields;
    if (!peer) await message(root);
    check(owner===peer && (!id || BigInt(root)<=BigInt(id)),'Discussion does not match the requested group.');
    if (threads.has(root)) {
      const known=threads.get(root);
      if (picked && !covered.has(id)) {
        // A link to another member of the mirrored post is still the post.
        // Require matching group, member list, timestamp and caption.
        const members=album(picked.node,o.group,id,d);
        if (known.post && members[0]===root && id!==root) {
          const head=await message(root);
          check(album(head.node,o.group,root,d).join(',')===members.join(',') &&
            !picked.item.replyTo && !head.item.replyTo && picked.item.date===head.item.date &&
            picked.item.text===head.item.text && members.slice(1).every(k=>!covered.has(k)),
            'Conflicting group post album.');
          for (const member of members) covered.add(member);
          return;
        }
        if (known.short) {
          const directRow=record(picked.item,id,root,picked.node,o,d);
          addRows([directRow],root,source);
          if (directRow.day) known.found++;
        } else issue('target_outside_scan',key);
      }
      return;
    }
    const head=picked && await message(root);
    const result=await pages(ctx,url,html,route,old?.root===root?old:null,picked?.item);
    const {rows,reused,reason}=result;
    if (reused) {
      cache.reusedThreads++;
      cache.reusedRows+=reused;
      for (const r of rows.slice(-reused)) r.cached=true;
    }
    if (reason==='recent_page') info.recentOnly++;
    else if (reason) issue(reason,key);
    let first;
    if (picked) {
      first=record(head.item,root,root,head.node,o,d);
      const anchor=rows.find(r=>r.id===id);
      if (id!==root && !anchor) {
        const group=memberIds(first), other=album(picked.node,o.group,id,d);
        const same=group[0]===root && group.includes(id) && group.join(',')===other.join(',') &&
          picked.item.date===head.item.date && picked.item.text===head.item.text &&
          !picked.item.replyTo && !head.item.replyTo;
        const replyAlbum=rows.find(r=>r.members?.includes(id) && r.members.join(',')===other.join(','));
        if (!same && !replyAlbum && ['recent_page','reply_limit','page_unavailable','reply_unverified'].includes(reason))
          rows.push(record(picked.item,id,root,picked.node,o,d));
        else check(same || replyAlbum,'Linked message is missing from its discussion.');
      }
    }
    // Reject conflicts before committing any portion of this conversation.
    const batch=[...(first?memberIds(first):[root]),...rows.flatMap(memberIds)];
    check(unique(batch).length===batch.length && batch.every(k=>validId(k) && !covered.has(k)),
      'Overlapping messages across discussions.');
    if (first) addRows([first],root,source);
    else covered.add(root);
    addRows(rows,root,source);
    info[source==='post'?'postThreads':source==='seed'?'seedThreads':'linkedThreads']++;
    const found=rows.filter(r=>r.day).length+(picked && selected.has(root)?1:0);
    threads.set(root,{source,post:post?.id,posted:post?.day,via,found,
      short:['recent_page','reply_limit','page_unavailable','reply_unverified'].includes(reason)});
    if (o.cache && result.verified) {
      saved[key]={root,anchorHash,latest:rows[0]?.id??null,rebuilt:reused?old.rebuilt:now,
        rows:rows.map(({cached,body,...r})=>o.withText && body?{...r,body}:r)};
    }
  }
  async function collect() {
    const sources=await posts(ctx);
    info.posts=sources.length;
    // After verifying the group, overlap only a first page from this feed.
    // Apply results in feed order so ownership, link discovery and deduplication
    // cannot depend on network timing. Never speculate on cursors or group IDs.
    const load=p=>widget(postUrl(p),prior('p'+p.id)).then(html=>({html}),error=>({error}));
    let pending;
    try {
      for (const [i,p] of sources.entries()) {
        const current=pending||load(p), next=sources[i+1];
        const ahead=peer && next && (cold || (prior('p'+p.id) && prior('p'+next.id)));
        // Leave room for a full current discussion and one empty-page recheck.
        // A lookahead must not take its last available pagination request.
        const room=info.requests+PAGE_LIMIT+2<=REQUEST_LIMIT && info.bytes+8*1024*1024<=BYTE_LIMIT;
        pending=ahead && room ? load(next) : null;
        const page=await current;
        if (page.error) throw page.error;
        await visit(p,null,null,page.html);
      }
    } catch (err) {
      stop(err);
      await pending;
      throw err;
    }
    let checks=0;
    for (const [id,via] of queue) {
      if (covered.has(id)) continue;
      if (checks>=32) {issue('link_limit');break;}
      checks++;
      await visit(null,id,via);
    }
    info.linkedTargets=[...queue.values()].filter(v=>!v.seed).length;
  }
  return {collect,info,selected,threads,issues,saved,cache,baseline,now,peer:()=>peer && digest(peer)};
}

async function read(o,get,d) {
  const {previous,commit}=openCache(o);
  const c=reader(o,get,d,previous);
  let stopped;
  try { await c.collect(); }
  catch (e) {
    if (!c.threads.size) throw failure(e);
    stopped=failure(e).message.trim();
  }
  const all=[...c.selected.values()].sort((a,b)=>d.newest(b.id,a.id));
  const comparison=o.changes && c.baseline;
  const incomplete=!!(c.issues.length || c.info.recentOnly);
  const sent=comparison?all.filter(r=>c.baseline[r.id]!==r.hash):all;
  const counts={rows:all.length,ids:idsOf(all).size,post:0,link:0,seed:0};
  for (const r of all) counts[r.source]++;
  const data={
    scope:'public_group_sample',status:'partial',fullGroupCount:null,urlPrefix:'https://t.me/'+o.group+'/',
    since:o.since,until:o.until,tz:o.tz,mode:o.deep?'deep':'recent',
    ...(o.via?{via:'https://t.me/'+o.via.channel+(o.via.id?'/'+o.via.id:''),
      ...(!o.via.id?{postWindow:[o.from,o.to]}:{})}:{}),
    ...c.info,counts
  };
  if (!c.info.posts && o.via && !stopped && !c.issues.some(x=>x.reason==='feed_limit')) data.noPostsInWindow=true;
  if (c.issues.length) data.issues=c.issues;
  if (stopped) data.stopped=stopped;
  if (o.cache) data.cache={state:!previous?'cold':o.refresh?'refresh':'warm',text:o.withText,...c.cache,saved:false};
  if (o.changes) {
    data.changes={baseline:!comparison,added:sent.filter(r=>!c.baseline?.[r.id]).length,
      edited:sent.filter(r=>c.baseline?.[r.id]).length};
    if (data.changes.edited) data.changes.editedIds=sent.filter(r=>c.baseline?.[r.id]).map(r=>r.id);
    if (comparison) data.changes.notSeen=stopped || incomplete ? null :
      Object.keys(c.baseline).filter(id=>!c.selected.has(id));
  }
  const sources={};
  for (const root of unique((o.summary?all:sent).map(r=>r.root))) {
    const t=c.threads.get(root);
    if (t) sources[root]=t.post ? {post:t.post,day:t.posted,rows:t.found} : {...t.via,rows:t.found};
  }
  if (Object.keys(sources).length) data.sources=sources;
  if (!o.summary) {
    const names=new Map();
    const clock=o.compact && new Intl.DateTimeFormat('en-GB',{
      timeZone:o.tz,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    if (sent.length) data.columns=['id',o.compact?'localTime':'date','root','replyTo',
      o.compact?'authorIndex':'author','text','media','albumIds'];
    data.rows=sent.map(r=>{
      check(r.body,'Missing cached message text. Retry with --refresh.');
      const [date,parent,author,text,media]=r.body;
      const time=clock?(o.since===o.until?'':r.day+' ')+clock.format(new Date(date)):date;
      if (clock && author!==null && !names.has(author)) names.set(author,names.size);
      const row=[r.id,time,r.root,parent,clock && author!==null?names.get(author):author,text];
      if (r.members || media) row.push(media);
      if (r.members) row.push(r.members);
      return row;
    });
    if (names.size) data.authors=[...names.keys()];
    const missing=data.rows.filter(row=>row[4]===null).length;
    if (missing) data.missingAuthorLabels=missing;
  }
  // One unavailable link must not prevent every healthy thread from being
  // cached. Preserve previous fingerprints when some sources are missing.
  const soft=c.issues.every(x=>['message_unavailable','discussion_unavailable','post_body_unavailable'].includes(x.reason));
  if (commit && !stopped && soft && c.threads.size && c.peer()) {
    const state={threads:c.saved,peer:c.peer(),checked:c.now,
      baseline:o.summary?c.baseline:{...(incomplete?c.baseline:{}),...Object.fromEntries(all.map(r=>[r.id,r.hash]))}};
    // Never advance the change baseline past a truncated response.
    data.cache.saved=true;
    if (o.maxBytes && Buffer.byteLength(JSON.stringify(data))+1>o.maxBytes) data.cache.saved=false;
    else commit(state);
  }
  return d.bounded(data,o.maxBytes);
}
module.exports={options,read};
