'use strict';

// Local data only. Paths come from the host, never from Telegram. The optional
// root narrows explicit CLI paths. The host must protect that root and its
// parents from concurrent modification (Node has no portable openat API).
const fs=require('node:fs');
const path=require('node:path');
const win=process.platform==='win32';
const skill=path.resolve(__dirname,'..');
const check=(ok,message)=>{if(!ok) throw Error(message);};
const unsafe='Use an explicit local data path without traversal, links or device names.';
const symlink='Use an existing local path without symlinks.';
const scope='Keep local data inside TELEGRAM_READER_DATA_DIR.';
const absolute=input=>{
  check(typeof input==='string' && input.trim() && !/[\0-\x1f\x7f]/.test(input) &&
    !/^[\\/]{2}/.test(input) && (!win || !/^(?:[A-Za-z]:(?![\\/])|[\\/])/.test(input)),unsafe);
  const rest=win?input.slice(path.parse(input).root.length):input;
  for(const part of rest.split(/[\\/]/)) {
    if(!part || part==='.') continue;
    check(!/[. ]$|:/.test(part) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),unsafe);
  }
  return path.resolve(input);
};
// macOS temporary directories normally start with /var or /tmp.
const normalized=p=>process.platform==='darwin'?p.replace(/^\/(tmp|var)(?=\/|$)/,'/private/$1'):p;
function canonical(p) {
  const actual=fs.realpathSync.native(p);
  check(win ? path.relative(p,actual)==='' : actual===normalized(p),symlink);
  return actual;
}
// Use an exact-case match even on volumes where case variants may alias.
// Folding an allowlist could grant a sibling on a case-sensitive volume.
function inside(root,p) {
  return p===root || p.startsWith(root+path.sep);
}
function local(input,write=false) {
  const p=absolute(input), root=process.env.TELEGRAM_READER_DATA_DIR;
  if(root===undefined) check(path.isAbsolute(input),'Use absolute paths or configure TELEGRAM_READER_DATA_DIR.');
  else {
    check(path.isAbsolute(root),scope);
    const dir=absolute(root);
    check(path.dirname(dir)!==dir && inside(normalized(dir),normalized(p)),scope);
    canonical(dir);
    check(fs.lstatSync(dir).isDirectory(),scope);
  }
  if(write) {
    const target=normalized(p).toLowerCase();
    check(!inside(normalized(skill).toLowerCase(),target) &&
      !/(?:^|[\\/])\./.test(p),
      'Choose a private destination outside the installed skill and configuration folders.');
  }
  return p;
}
function readFile(file,maxBytes,message,cache=false) {
  const p=local(file);
  const stat=fs.lstatSync(p,{throwIfNoEntry:false});
  if(!stat && cache) return;
  check(stat?.isFile() && stat.nlink===1 && stat.size<=maxBytes,message);
  canonical(p);
  const {O_RDONLY,O_NOFOLLOW=0,O_NONBLOCK=0}=fs.constants;
  const fd=fs.openSync(p,O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
  try {
    const now=fs.fstatSync(fd);
    check(now.isFile() && now.nlink===1 && now.dev===stat.dev && now.ino===stat.ino &&
      now.size===stat.size,message);
    if(cache && !win) check((now.mode&0o077)===0 && now.uid===process.geteuid(),message);
    // Read exactly the checked size even if the file subsequently grows.
    const bytes=Buffer.alloc(now.size);
    for(let offset=0;offset<bytes.length;) {
      const n=fs.readSync(fd,bytes,offset,bytes.length-offset,null);
      check(n>0,message);
      offset+=n;
    }
    check(fs.fstatSync(fd).size===now.size,message);
    return bytes;
  } finally { fs.closeSync(fd); }
}
function checkSave(file) {
  const p=local(file,true), base=path.basename(p);
  check(process.env.TELEGRAM_READER_DATA_DIR===undefined || /\.json$/i.test(base),
    'Use a .json snapshot in the configured data directory.');
  check(!base.startsWith('.') && !/\.(?:[cm]?js|ts|py|exe|sh|zsh|bash|ps1|com|bat|cmd|vbs|html?|svg|lnk|url|app|desktop|md|ya?ml)$/i.test(base),
    'Choose a new data file for the snapshot.');
  canonical(path.dirname(p));
  check(!fs.lstatSync(p,{throwIfNoEntry:false}),'Snapshot path already exists. Choose a new file.');
  return p;
}
function save(file,bytes) {
  const p=checkSave(file);
  fs.writeFileSync(p,bytes,{encoding:'utf8',flag:'wx',mode:0o600});
}
function cacheDir(input,create=true) {
  const dir=local(input,true);
  // Check the nearest existing ancestor before creating any child.
  let parent=dir;
  const missing=[];
  while(create && !fs.lstatSync(parent,{throwIfNoEntry:false})) {
    check(parent!==path.dirname(parent),unsafe);
    missing.push(parent);
    parent=path.dirname(parent);
  }
  canonical(parent);
  for(const part of missing.reverse()) {
    fs.mkdirSync(part,{mode:0o700});
    canonical(part);
  }
  const stat=fs.lstatSync(dir);
  check(stat.isDirectory(),symlink);
  if(!win) check(stat.uid===process.geteuid() && (stat.mode&0o777)===0o700,
    'Use a private cache directory owned by the current user with mode 0700.');
  return dir;
}
module.exports={readFile,checkSave,save,cacheDir};
