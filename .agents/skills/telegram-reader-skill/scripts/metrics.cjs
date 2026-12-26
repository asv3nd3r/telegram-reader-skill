'use strict';

// Construct a new result, never redact or spread a post, a cache or a snapshot.
// Static keys only. All values at the leaves are numbers, booleans or null.
const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const id=x=>typeof x==='string' && /^[1-9]\d{0,19}$/.test(x) ? count(Number(x)) : null;
const postId=post=>id(post?.url?.split('/').pop());
function check(ok) {if (!ok) throw Error('Invalid metrics request.');}

function configure(args,parse) {
  check(args.filter(x=>x==='--metrics-only').length===1 && !args.includes('--'));
  const flags=args.filter(x=>x!=='--metrics-only');
  // Never accept options which return or store text. Parsing the remaining
  // arguments again through the normal validators preserves all scope limits.
  const allowed=['limit','before','comment-count','comments','top-threads','threads',
    'table','summary','max-bytes','html','widget','from','index','group','via','parents',
    'since','until','tz','lookback','lookahead','deep','fast','cache','refresh'];
  for (const x of flags) if (x.startsWith('--')) check(allowed.includes(x.slice(2).split('=')[0]));
  const has=k=>flags.some(x=>x==='--'+k||x.startsWith('--'+k+'='));
  if (has('group')) {
    if (has('since') && !has('summary')) flags.push('--summary');
  } else {
    check(!has('since')&&!has('until')&&!has('tz'));
    if (!has('from')&&!has('table')&&!has('comments')&&!has('summary')) flags.push('--summary');
  }
  const opt=parse(flags);
  check(!opt.focus && !opt.save && !opt.withText && !opt.changes);
  if (opt.from) check(!opt.threads && !opt.top);
  if (opt.comments>0) opt.threads=true; // retain reply IDs for local ranking
  const cap=opt.maxBytes;
  opt.maxBytes=0; // apply to the final projection, never to raw rows
  return {...opt,metrics:true,only:true,cap};
}

function metric(m) {
  return {known:count(m.known),unknown:count(m.unknown),rounded:count(m.rounded),
    sum:count(m.sum),median:Number.isFinite(m.median)?m.median:null,topId:postId(m.top),top:count(m.top?.value)};
}
function feed(data,opt,{summarize}) {
  const s=summarize(data.posts);
  const out={partial:!!(data.warning||s.commentErrors),posts:s.posts,excludedService:s.excludedService};
  if (opt.table) {
    out.hasStars=!!s.stars;
    out.withComments=!!s.comments;
    out.rows=data.posts.filter(p=>!p.service).map(p=>{
      const m=summarize([p]);
      const keys=['views','reactions','stars','comments'];
      const row=[postId(p),...keys.map(k=>count(m[k]?.sum))];
      const mask=keys.reduce((n,k,i)=>m[k]?.rounded?n|(1<<i):n,0);
      if (mask) row.push(mask);
      return row;
    });
  } else {
    out.views=metric(s.views);
    out.reactions=metric(s.reactions);
    if (s.stars) out.stars=metric(s.stars);
    if (s.comments) out.comments=metric(s.comments);
  }
  if (s.commentErrors) out.errors=s.commentErrors.length;
  return out;
}

function discussion(data,opt,{ranked,numeric}) {
  const post=data.posts[0], c=post.comments;
  check(c && c.status!=='error' && c.status!=='skipped');
  const total=numeric(c.total);
  const out={partial:!!data.warning||c?.status!=='complete',postId:postId(post),
    total:total?.n??null,rounded:!!total?.rounded,scanned:c?.items?.length??null};
  if (c?.pages!==undefined) out.pages=count(c.pages);
  const n=opt.index||opt.top;
  if (n && c?.items) {
    const {ids,sizes}=ranked(c.items,n);
    out.branches=ids.map(k=>({id:id(k),size:count(sizes.get(k))}));
  }
  return out;
}

function group(data,opt,{numeric}) {
  const out={partial:true,fullGroupCount:null,requests:count(data.requests)};
  if (opt.history) {
    const c=data.counts;
    out.rows=count(c.rows);
    out.ids=count(c.ids);
    out.post=count(c.post);
    out.link=count(c.link);
    out.seed=count(c.seed);
    out.recentOnly=count(data.recentOnly);
    out.issues=data.issues?.length??0;
    out.stopped=!!data.stopped;
    if (data.cache) out.cacheSaved=!!data.cache.saved;
  } else {
    out.rows=data.rows.length;
    out.selectionPartial=data.status!=='complete';
    if (data.threads) out.threads=data.threads.map(t=>{
      const total=numeric(t.total);
      return {id:id(t.root??t.selected),scanned:count(t.scanned),partial:t.status!=='complete',
        unavailable:t.status==='unavailable',total:total?.n??null,rounded:!!total?.rounded};
    });
  }
  return out;
}

function result(data,opt,helpers) {
  const out=opt.group?group(data,opt,helpers):
    (data.scope==='comments'||opt.comments>0)?discussion(data,opt,helpers):feed(data,opt,helpers);
  // Fail closed on future shape regressions, including nonfinite numbers.
  function validate(x) {
    if (x===null || typeof x==='boolean' || Number.isFinite(x)) return;
    check(x && typeof x==='object');
    for (const v of Object.values(x)) validate(v);
  }
  validate(out);
  if (opt.cap && Buffer.byteLength(JSON.stringify(out))+1>opt.cap)
    return {partial:true,truncated:true,maxBytes:opt.cap};
  return out;
}
module.exports={configure,result};
