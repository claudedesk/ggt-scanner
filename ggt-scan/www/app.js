{
const VERSION='1.0.0';
const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const Cap=window.Capacitor,native=!!(Cap&&Cap.isNativePlatform&&Cap.isNativePlatform()),desk=window.ggtscan||null;
const inFrame=(()=>{try{return window.self!==window.top}catch(e){return true}})();
const icon=d=>`<svg class="i" viewBox="0 0 24 24">${d}</svg>`;

/* ---------- worker ---------- */
let worker=null,seq=0;const waits=new Map();
try{worker=new Worker('core.js');worker.onmessage=e=>{const w=waits.get(e.data.id);if(!w)return;waits.delete(e.data.id);e.data.ok?w.res(e.data.r):w.rej(e.data.err)};
  worker.onerror=ev=>{ev.preventDefault&&ev.preventDefault();worker=null;for(const[id,w]of waits){waits.delete(id);handle(w.m).then(w.res,w.rej)}}}catch(e){worker=null}
let mainQ=Promise.resolve();
function proc(m,tr){
  if(worker){m.id=++seq;return new Promise((res,rej)=>{waits.set(m.id,{res,rej,m});try{worker.postMessage(m,tr||[])}catch(e){waits.delete(m.id);worker=null;proc(m).then(res,rej)}})}
  const p=mainQ.then(()=>sleep(0)).then(()=>handle(m));mainQ=p.catch(()=>{});return p;
}
let busyN=0;const busy=on=>{busyN=Math.max(0,busyN+(on?1:-1));$('busy').classList.toggle('on',busyN>0)};

/* ---------- storage ---------- */
let db=null;
const idb=()=>new Promise(res=>{try{const r=indexedDB.open('ggtscan',1);r.onupgradeneeded=()=>{r.result.createObjectStore('files',{keyPath:'id'});r.result.createObjectStore('meta')};r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)}catch(e){res(null)}});
const tx=(st,fn)=>db?new Promise(res=>{try{const t=db.transaction(st,'readwrite');fn(t.objectStore(st));t.oncomplete=res;t.onerror=res;t.onabort=res}catch(e){res()}}):Promise.resolve();
const getAll=st=>db?new Promise(res=>{try{const r=db.transaction(st).objectStore(st).getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>res([])}catch(e){res([])}}):Promise.resolve([]);
const getMeta=k=>db?new Promise(res=>{try{const r=db.transaction('meta').objectStore('meta').get(k);r.onsuccess=()=>res(r.result);r.onerror=()=>res()}catch(e){res()}}):Promise.resolve();
const putMeta=(k,v)=>tx('meta',s=>s.put(v,k));
const putFile=f=>tx('files',s=>s.put(f));
const delFiles=ids=>tx('files',s=>ids.forEach(id=>s.delete(id)));

/* ---------- settings ---------- */
const S={color:'color',mode:'single',auto:false,sound:false,vol:80,backup:'ask',dpi:300,fmt:'jpg',vfmt:'mp4',q:95,paper:'a4',autoSave:true,dateF:true,pre:'img',start:1,len:4,inc:1,next:1,vnext:1,key:'Space',snapKey:'Space',recKey:'KeyR',res:'1920x1080',volKeys:true,lang:'eng',folders:[],mic:false};
const saveS=()=>putMeta('settings',{...S});
const today=()=>{const d=new Date();return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const curFolder=()=>S.dateF?today():(S.target||'Scans');
const nextName=kind=>{if(kind==='video'){const n='vid'+String(S.vnext).padStart(S.len,'0');S.vnext++;saveS();return n}const n=S.pre+String(S.next).padStart(S.len,'0');S.next+=S.inc;saveS();return n};
const extOf=f=>f.kind==='video'?f.fmt:f.kind==='doc'?f.fmt:f.fmt;
const fullName=f=>`${f.name}.${extOf(f)}`;
const MIME={jpg:'image/jpeg',png:'image/png',tiff:'image/tiff',bmp:'image/bmp',pdf:'application/pdf',txt:'text/plain',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',zip:'application/zip',mp4:'video/mp4',webm:'video/webm'};

/* ---------- toast & sound ---------- */
let tt=0,tAct=null;
function toast(t,act,fn){$('toastT').textContent=t;const b=$('toastB');b.classList.toggle('hide',!act);if(act){b.textContent=act;tAct=fn}$('toast').classList.add('on');clearTimeout(tt);tt=setTimeout(()=>$('toast').classList.remove('on'),act?7000:3200)}
$('toastB').onclick=()=>{$('toast').classList.remove('on');tAct&&tAct()};
let actx=null;
function beep(){if(!S.sound)return;try{actx=actx||new(window.AudioContext||window.webkitAudioContext)();const n=actx.sampleRate*.09,b=actx.createBuffer(1,n,actx.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,3);
  const s=actx.createBufferSource(),g=actx.createGain();g.gain.value=S.vol/100;s.buffer=b;s.connect(g);g.connect(actx.destination);s.start()}catch(e){}}

/* ---------- device folders ---------- */
const sub=f=>f.kind==='video'?'video':f.kind==='doc'?'document':'photo';
const relPath=f=>`${sub(f)}/${f.folder&&f.kind!=='doc'?f.folder.replace(/[\\/:*?"<>|]+/g,'_')+'/':''}${fullName(f).replace(/[\\/:*?"<>|]+/g,'_')}`;
const b64=blob=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]);r.onerror=rej;r.readAsDataURL(blob)});
async function writeDevice(rel,blob){
  if(native){const{Filesystem}=Cap.Plugins;await Filesystem.writeFile({path:'GGT Scan/'+rel,data:await b64(blob),directory:'DOCUMENTS',recursive:true});return'Documents/GGT Scan/'+rel}
  if(desk&&desk.saveFile)return desk.saveFile(rel,new Uint8Array(await blob.arrayBuffer()));
  return null;
}
const canAuto=()=>native||!!(desk&&desk.saveFile);
async function exportBlob(f){if(f.kind!=='image'||f.fmt==='jpg'&&f.blob.type==='image/jpeg'||f.fmt==='png'&&f.blob.type==='image/png')return f.blob;return(await proc({op:'encode',blob:f.blob,fmt:f.fmt,q:S.q/100,dpi:S.dpi})).blob}
async function autoSave(f){if(!S.autoSave||!canAuto())return;try{await writeDevice(relPath(f),await exportBlob(f))}catch(e){toast('Could not save to the device folder.')}}
let dl=null;try{if(typeof claude!=='undefined'&&claude.use)claude.use('downloads').then(d=>{dl=d}).catch(()=>{})}catch(e){}
async function deliver(name,blob,rel){
  name=name.replace(/[\\/:*?"<>|]+/g,'_');
  if(native){const{Filesystem,Share}=Cap.Plugins;const data=await b64(blob);let where='';try{await Filesystem.writeFile({path:'GGT Scan/'+(rel||'export/'+name),data,directory:'DOCUMENTS',recursive:true});where='Saved to Documents/GGT Scan. '}catch(e){}
    const c=await Filesystem.writeFile({path:name,data,directory:'CACHE'});toast(where+'Choose where to send it.');try{await Share.share({title:name,files:[c.uri],dialogTitle:'Save, send or print'})}catch(e){}return}
  if(desk&&desk.saveFile){const p=await desk.saveFile(rel||'export/'+name,new Uint8Array(await blob.arrayBuffer()));toast('Saved to '+p,'Open folder',()=>desk.openFolder(p));return}
  if(dl){try{await dl.save({filename:name,data:blob});toast('Saved.')}catch(e){toast('Not saved.')}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('Saved to your downloads.');
}

/* ---------- files state ---------- */
let files=[];const urls=new Map();let view='scan',folderSel='*',sel=new Set(),focusId=null,sessionN=0;
const turl=(f,k='thumb')=>{const key=f.id+':'+k+':'+(f.v||0);if(!urls.has(key)){if(!f[k])return'';urls.set(key,URL.createObjectURL(f[k]))}return urls.get(key)};
function dropUrls(f){for(const[k,u]of urls)if(k.startsWith(f.id+':')){URL.revokeObjectURL(u);urls.delete(k)}}
const shown=()=>files.filter(f=>folderSel==='*'||f.folder===folderSel);
async function addFile(o){
  const f={id:Date.now()+Math.random(),created:Date.now(),v:0,folder:curFolder(),...o};
  files.push(f);await putFile(f);if(f.kind==='image'||f.kind==='video'){sessionN++;showLast(f)}autoSave(f);
  if(view==='files')drawFiles();else fillFolders();return f;
}
function showLast(f){for(const id of['lastT','lastT2']){const b=$(id);b.style.backgroundImage=f.thumb?`url("${turl(f)}")`:'none'}$('lastN').textContent=sessionN;$('lastN').classList.toggle('hide',!sessionN)}
function fillFolders(){
  const set=new Set([...files.map(f=>f.folder),...S.folders]),list=[...set].filter(Boolean).sort().reverse(),s=$('folder');
  s.innerHTML=`<option value="*">All files (${files.length})</option>`+list.map(n=>`<option value="${esc(n)}">${esc(n)} (${files.filter(f=>f.folder===n).length})</option>`).join('');
  if(folderSel!=='*'&&!set.has(folderSel))folderSel='*';s.value=folderSel;
}
function drawFiles(){
  fillFolders();const list=shown(),g=$('grid');
  [...sel].forEach(id=>{if(!files.some(f=>f.id===id))sel.delete(id)});
  g.innerHTML=list.length?list.map(f=>`<div class="tile${sel.has(f.id)?' sel':''}${f.id===focusId?' focus':''}" data-id="${f.id}" tabindex="0" role="button" aria-label="${esc(fullName(f))}"><div class="th" style="${f.thumb?`background-image:url('${turl(f)}')`:''}">${f.thumb?'':esc(extOf(f).toUpperCase())}</div><div class="nm">${esc(fullName(f))}</div><span class="ck" data-ck="1">${sel.has(f.id)?icon('<path d="M6 12l4 4 8-9"/>'):''}</span>${f.kind!=='image'?`<span class="bd">${esc(extOf(f).toUpperCase())}</span>`:f.orig?'<span class="bd" title="Original kept">B</span>':''}</div>`).join(''):`<div class="empty">No files here yet. Scan with the Scanner, or press + to add images, PDFs or videos.</div>`;
  $('cnt').textContent=`${list.filter(f=>sel.has(f.id)).length} / ${list.length}`;
  drawPreview();drawTools();
}
const byId=id=>files.find(f=>f.id===id);
$('grid').onclick=e=>{const t=e.target.closest('.tile');if(!t)return;const id=+t.dataset.id;
  if(e.target.closest('[data-ck]')||e.ctrlKey||e.metaKey){sel.has(id)?sel.delete(id):sel.add(id);drawFiles();return}
  if(e.shiftKey&&focusId){const l=shown(),a=l.findIndex(f=>f.id===focusId),b=l.findIndex(f=>f.id===id);l.slice(Math.min(a,b),Math.max(a,b)+1).forEach(f=>sel.add(f.id));drawFiles();return}
  focusId=id;if(matchMedia('(max-width:900px)').matches){drawFiles();openPv(id)}else drawFiles()};
$('grid').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.target.click()}};
$('folder').onchange=e=>{folderSel=e.target.value;drawFiles()};
$('selAll').onclick=()=>{shown().forEach(f=>sel.add(f.id));drawFiles()};
$('selInv').onclick=()=>{shown().forEach(f=>sel.has(f.id)?sel.delete(f.id):sel.add(f.id));drawFiles()};
$('selNone').onclick=()=>{sel.clear();drawFiles()};
const targets=()=>{const l=shown().filter(f=>sel.has(f.id));if(l.length)return l;const f=byId(focusId);return f?[f]:[]};
function mediaHtml(f,big){
  if(f.kind==='image')return`<img src="${turl(f,'blob')}" alt="${esc(fullName(f))}">`;
  if(f.kind==='video')return`<video src="${turl(f,'blob')}" controls playsinline></video>`;
  return`<div class="doc"><div class="big">${esc(f.fmt.toUpperCase())}</div><div><b>${esc(fullName(f))}</b></div><button class="btn pri" data-save="${f.id}">Save or share</button>${f.fmt==='txt'?`<button class="btn" data-copy="${f.id}">Copy text</button>`:''}</div>`;
}
function drawPreview(){
  const f=byId(focusId),pb=$('pbox'),pi=$('pinfo');
  if(!f){pb.innerHTML=`<div class="empty">${files.length?'Pick a file to see it large. Tick files to work on several at once.':'Scanned pages appear here.'}</div>`;pi.innerHTML='';return}
  pb.innerHTML=mediaHtml(f);
  pi.innerHTML=`<b>${esc(fullName(f))}</b><span>${f.w?`${f.w} × ${f.h}`:''}</span><span>${(f.blob.size/1024/1024).toFixed(2)} MB</span><span>${esc(f.folder||'')}</span><span class="sp"><button class="icoB" id="pPrev" aria-label="Previous">${icon('<path d="M15 5l-7 7 7 7"/>')}</button><button class="icoB" id="pNext" aria-label="Next">${icon('<path d="M9 5l7 7-7 7"/>')}</button></span>`;
  $('pPrev').onclick=()=>step(-1);$('pNext').onclick=()=>step(1);
}
function step(d){const l=shown(),i=l.findIndex(f=>f.id===focusId),n=l[i+d];if(n){focusId=n.id;drawFiles();if($('pvO').classList.contains('on'))openPv(n.id)}}
document.addEventListener('click',async e=>{const s=e.target.closest('[data-save]'),c=e.target.closest('[data-copy]');
  if(s){const f=byId(+s.dataset.save);if(f)deliver(fullName(f),await exportBlob(f),relPath(f))}
  if(c){const f=byId(+c.dataset.copy);if(f)copyText(await f.blob.text())}});
async function copyText(t){try{await navigator.clipboard.writeText(t);toast('Copied.')}catch(e){toast('Copy is blocked here. Select the text and copy it.')}}

/* phone preview */
function openPv(id){const f=byId(id);if(!f)return;focusId=id;$('pvT').textContent=fullName(f);$('pvB').innerHTML=mediaHtml(f);
  const acts=f.kind==='image'?[['Crop',()=>toolCrop([f])],['Rotate',()=>toolRotate([f])],['Colour',()=>toolColor([f])],['Balance',()=>toolBalance([f])],['OCR',()=>toolOcr([f])],['Watermark',()=>toolWm([f])],['Save',()=>saveFiles([f])],['Print',()=>toolPrint([f])],['Rename',()=>toolRename([f])],['Delete',()=>delAsk([f])]]:[['Save or share',()=>saveFiles([f])],['Rename',()=>toolRename([f])],['Delete',()=>delAsk([f])]];
  if(f.orig)acts.splice(acts.length-1,0,['Restore',()=>restore([f])]);
  $('pvF').innerHTML=acts.map((a,i)=>`<button class="btn" data-a="${i}">${a[0]}</button>`).join('');
  $('pvF').onclick=e=>{const b=e.target.closest('[data-a]');if(b)acts[+b.dataset.a][1]()};$('pvO').classList.add('on')}
$('pvX').onclick=()=>$('pvO').classList.remove('on');$('pvPrev').onclick=()=>step(-1);$('pvNext').onclick=()=>step(1);
const refreshPv=()=>{if($('pvO').classList.contains('on')){if(byId(focusId))openPv(focusId);else $('pvO').classList.remove('on')}};

/* ---------- tools panel ---------- */
const TOOLS=[
  ['Export',[['ocr','OCR','<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 9h10M7 13h10M7 17h6"/>'],['conv','Format convert','<path d="M4 7h12l-3-3M20 17H8l3 3"/>'],['ren','Rename','<path d="M4 20h4L19 9l-4-4L4 16z"/>'],['print','Print','<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z"/>'],['save','Save or share','<path d="M12 3v12M7 10l5 5 5-5M4 19h16"/>']]],
  ['Image processing',[['color','Colour mode','<circle cx="9" cy="9" r="5"/><circle cx="15" cy="9" r="5"/><circle cx="12" cy="15" r="5"/>'],['bal','Colour balance','<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'],['wm','Watermark','<path d="M6 3h9l4 4v14H6z"/><path d="M9 15l2-5 2 5 2-5"/>']]],
  ['Size adjustment',[['crop','Image crop','<path d="M6 2v16h16M2 6h16v16"/>'],['rot','Image rotate','<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'],['size','Unified size','<rect x="3" y="7" width="12" height="14"/><path d="M8 3h13v14"/>']]],
  ['Organise',[['move','Move to folder','<path d="M3 7h6l2 2h10v10H3z"/><path d="M10 14h6M13 11l3 3-3 3"/>'],['restore','Restore original','<path d="M4 4v6h6"/><path d="M4 10a8 8 0 1 1 2 6"/>'],['dup','Duplicate','<rect x="8" y="8" width="12" height="12"/><path d="M4 16V4h12"/>']]]];
function drawTools(){
  const t=targets(),imgs=t.filter(f=>f.kind==='image');
  $('tools').innerHTML=TOOLS.map(([g,l])=>`<h2>${g}</h2>`+l.map(([k,n,d])=>`<button class="tool" data-t="${k}" ${(k==='save'||k==='ren'||k==='move'||k==='dup'?t.length:k==='restore'?t.some(f=>f.orig):k==='conv'?imgs.length||t.some(f=>f.kind==='doc'):imgs.length)?'':'disabled'}>${icon(d)}<span>${n}</span></button>`).join('')).join('');
}
$('tools').onclick=e=>{const b=e.target.closest('[data-t]');if(!b||b.disabled)return;const t=targets(),im=t.filter(f=>f.kind==='image');
  ({ocr:()=>toolOcr(im),conv:()=>toolConv(t),ren:()=>toolRename(t),print:()=>toolPrint(im),save:()=>saveFiles(t),color:()=>toolColor(im),bal:()=>toolBalance(im),wm:()=>toolWm(im),crop:()=>toolCrop(im),rot:()=>toolRotate(im),size:()=>toolSize(im),move:()=>toolMove(t),restore:()=>restore(t),dup:()=>dup(t)})[b.dataset.t]()};

/* ---------- generic dialog ---------- */
let dlgDone=null;
function dialog({title,body,ok='Apply',cancel='Cancel',wide,onOk,onOpen,extra}){
  $('dlgT').textContent=title;$('dlgB').innerHTML=body;$('dlg').classList.toggle('wide',!!wide);
  $('dlgF').innerHTML=(extra||'')+(cancel?`<button class="btn" id="dCancel">${cancel}</button>`:'')+(ok?`<button class="btn pri" id="dOk">${ok}</button>`:'');
  $('dlgO').classList.add('on');const close=()=>{$('dlgO').classList.remove('on');dlgDone=null};dlgDone=close;$('dlgX').onclick=close;
  if($('dCancel'))$('dCancel').onclick=close;
  if($('dOk'))$('dOk').onclick=async()=>{$('dOk').disabled=true;try{const keep=await onOk($('dlgB'));if(keep!==true)close()}catch(e){toast(String(e&&e.message||e||'Something went wrong.'))}if($('dOk'))$('dOk').disabled=false};
  onOpen&&onOpen($('dlgB'));
}
$('dlgX').onclick=()=>dlgDone&&dlgDone();
const val=(r,n)=>{const e=r.querySelector(`[name="${n}"]:checked`)||r.querySelector('#'+n);return e?e.type==='checkbox'?e.checked:e.value:null};
const backupRow=()=>S.backup==='ask'?`<div class="row"><label><input type="checkbox" id="keepB" checked> Keep a backup of the original (Restore original brings it back)</label></div>`:'';
const keepB=r=>S.backup==='ask'?!!(r.querySelector('#keepB')||{}).checked:S.backup==='auto';
const radios=(name,opts,cur)=>`<div class="row">${opts.map(([v,l])=>`<label><input type="radio" name="${name}" value="${v}"${String(v)===String(cur)?' checked':''}> ${l}</label>`).join('')}</div>`;
const range=(id,label,min,max,v,unit='')=>`<div class="rng"><label for="${id}">${label}</label><input type="range" id="${id}" min="${min}" max="${max}" value="${v}"><output id="${id}O">${v}${unit}</output></div>`;
function bindRanges(r,fn){r.querySelectorAll('input[type=range]').forEach(i=>i.addEventListener('input',()=>{const o=r.querySelector('#'+i.id+'O');if(o)o.textContent=i.value+(o.textContent.match(/[^\d-]+$/)||[''])[0];fn&&fn()}));r.querySelectorAll('input[type=radio],input[type=checkbox],select,input[type=text],input[type=color]').forEach(i=>i.addEventListener(i.type==='text'?'input':'change',()=>fn&&fn()))}
let pvT=0;
function livePreview(r,f,stepsFn){const go=()=>{clearTimeout(pvT);pvT=setTimeout(async()=>{try{const x=await proc({op:'edit',blob:f.blob,steps:stepsFn(r),max:900,preview:true,srcW:f.w});const im=r.querySelector('#pvImg');if(im){const old=im.src;im.src=URL.createObjectURL(x.blob);if(old.startsWith('blob:'))setTimeout(()=>URL.revokeObjectURL(old),500)}}catch(e){}},120)};bindRanges(r,go);go()}
async function applyEdit(list,stepsFn,keep,label){
  busy(1);let n=0;
  try{for(const f of list){n++;toast(`${label} ${n} of ${list.length}…`);
    const st=typeof stepsFn==='function'?stepsFn(f):stepsFn,r=await proc({op:'edit',blob:f.blob,steps:st,fmt:f.fmt,q:S.q/100,dpi:S.dpi,srcW:f.w});
    if(keep&&!f.orig){f.orig=f.blob;f.origThumb=f.thumb;f.origW=f.w;f.origH=f.h}
    dropUrls(f);Object.assign(f,{blob:r.blob,thumb:r.thumb,w:r.w,h:r.h,v:(f.v||0)+1});await putFile(f);autoSave(f)}
  toast(`${label} done: ${list.length} file${list.length>1?'s':''}.`)}catch(e){toast('Could not finish: '+e)}
  busy(0);drawFiles();refreshPv();
}
const pvBox='<div class="pv"><img id="pvImg" alt="Preview"></div>';

/* ---------- image processing tools ---------- */
function toolColor(list){if(!list.length)return;
  dialog({title:`Colour mode (${list.length} file${list.length>1?'s':''})`,body:pvBox+radios('cm',[['color','Colour (clean background)'],['gray','Grey'],['bw','B/W'],['stamp','Stamp (B/W text, keeps red and blue stamps)']],'gray')+backupRow(),
    onOpen:r=>livePreview(r,list[0],r=>[{t:'color',m:val(r,'cm')}]),onOk:r=>applyEdit(list,[{t:'color',m:val(r,'cm')}],keepB(r),'Colour mode')})}
function toolBalance(list){if(!list.length)return;
  const st=r=>[{t:'bal',b:+r.querySelector('#bB').value,c:+r.querySelector('#bC').value,s:+r.querySelector('#bS').value,r:+r.querySelector('#bR').value,g:+r.querySelector('#bG').value,bl:+r.querySelector('#bL').value}];
  dialog({title:`Colour balance (${list.length})`,wide:true,body:pvBox+range('bB','Brightness',-100,100,0)+range('bC','Contrast',-100,100,0)+range('bS','Saturation',-100,100,0)+range('bR','Red',-100,100,0)+range('bG','Green',-100,100,0)+range('bL','Blue',-100,100,0)+backupRow(),
    extra:'<button class="btn" id="bReset">Reset</button>',onOpen:r=>{livePreview(r,list[0],st);$('bReset').onclick=()=>{r.querySelectorAll('input[type=range]').forEach(i=>{i.value=0;i.dispatchEvent(new Event('input'))})}},onOk:r=>applyEdit(list,st(r),keepB(r),'Colour balance')})}
function toolWm(list){if(!list.length)return;
  const st=r=>[{t:'wm',text:r.querySelector('#wT').value,size:+r.querySelector('#wS').value,op:+r.querySelector('#wO').value,color:r.querySelector('#wC').value,pos:val(r,'wp')}];
  dialog({title:`Watermark (${list.length})`,wide:true,body:pvBox+`<label class="fld"><span>Text</span><input type="text" id="wT" value="${esc(S.wmText||'GGT Scan')}"></label>`+range('wS','Size',2,20,6,'%')+range('wO','Opacity',5,100,30,'%')+`<div class="row"><label>Colour <input type="color" id="wC" value="${S.wmColor||'#c8371e'}" style="width:52px;height:40px;border:0;background:none"></label></div>`+radios('wp',[['diag','Diagonal'],['tile','Tiled'],['c','Centre'],['br','Bottom right'],['bl','Bottom left'],['tr','Top right']],'diag')+backupRow(),
    onOpen:r=>livePreview(r,list[0],st),onOk:r=>{S.wmText=r.querySelector('#wT').value;S.wmColor=r.querySelector('#wC').value;saveS();return applyEdit(list,st(r),keepB(r),'Watermark')}})}
function toolRotate(list){if(!list.length)return;let deg=0,fh=false,fv=false;
  const st=r=>[{t:'rot',deg:deg+ +r.querySelector('#rF').value,fh,fv}];
  dialog({title:`Image rotate (${list.length})`,body:pvBox+`<div class="row"><button class="btn" id="rL">↺ 90° left</button><button class="btn" id="rR">↻ 90° right</button><button class="btn" id="r180">180°</button><button class="btn" id="rH">Flip horizontal</button><button class="btn" id="rV">Flip vertical</button></div>`+range('rF','Straighten',-20,20,0,'°')+backupRow(),
    onOpen:r=>{livePreview(r,list[0],st);const upd=()=>r.querySelector('#rF').dispatchEvent(new Event('input'));$('rL').onclick=()=>{deg-=90;upd()};$('rR').onclick=()=>{deg+=90;upd()};$('r180').onclick=()=>{deg+=180;upd()};$('rH').onclick=()=>{fh=!fh;upd()};$('rV').onclick=()=>{fv=!fv;upd()}},
    onOk:r=>applyEdit(list,st(r),keepB(r),'Rotate')})}
const PAPER={a4:[210,297],a5:[148,210],letter:[215.9,279.4],legal:[215.9,355.6]};
function toolSize(list){if(!list.length)return;const f0=list[0];
  dialog({title:`Unified size (${list.length})`,body:`<p class="lbl">Make every chosen image the same size in pixels.</p>`+radios('us',[['first',`Same as first (${f0.w} × ${f0.h})`],['a4','A4'],['a5','A5'],['letter','Letter'],['legal','Legal'],['custom','Custom']],'a4')+
    `<div class="two"><label class="fld"><span>Width (px)</span><input type="number" id="uW" value="${f0.w}"></label><label class="fld"><span>Height (px)</span><input type="number" id="uH" value="${f0.h}"></label></div><p class="lbl">Paper sizes use ${S.dpi} DPI (change it in Settings, Format). Portrait or landscape follows each image.</p>`+
    radios('uf',[['fit','Fit inside, white border'],['fill','Fill, trim edges'],['stretch','Stretch']],'fit')+backupRow(),
    onOk:r=>{const k=val(r,'us'),fit=val(r,'uf');return applyEdit(list,f=>{let W,H;if(k==='first'){W=f0.w;H=f0.h}else if(k==='custom'){W=+r.querySelector('#uW').value;H=+r.querySelector('#uH').value}else{const p=PAPER[k];W=Math.round(p[0]/25.4*S.dpi);H=Math.round(p[1]/25.4*S.dpi);if(f.w>f.h)[W,H]=[H,W]}
      if(!(W>0&&H>0))throw'Enter a width and height.';if(W*H>60e6)throw'That size is too large for this device.';return[{t:'size',W,H,fit}]},keepB(r),'Resize')}})}
async function toolCrop(list){if(!list.length)return;const f=list[0];
  const q=await quadEdit(f.blob,[[.03,.03],[.97,.03],[.97,.97],[.03,.97]],list.length>1?`Crop: drag the corners (applies the same crop to all ${list.length} files)`:'Crop: drag the corners');if(!q)return;
  const keep=S.backup==='no'?false:S.backup==='auto'?true:await ask('Keep a backup of the original?','Keep backup','No backup');
  applyEdit(list,[{t:'quad',q}],keep,'Crop')}
async function restore(list){const l=list.filter(f=>f.orig);if(!l.length)return;for(const f of l){dropUrls(f);Object.assign(f,{blob:f.orig,thumb:f.origThumb,w:f.origW,h:f.origH,v:(f.v||0)+1});delete f.orig;delete f.origThumb;await putFile(f)}toast(`Restored ${l.length} file${l.length>1?'s':''}.`);drawFiles();refreshPv()}
async function dup(list){for(const f of list){const{id,created,...rest}=f;await addFile({...rest,name:f.name+' copy',folder:f.folder})}toast(`Duplicated ${list.length}.`)}
function ask(q,yes,no){return new Promise(res=>{dialog({title:q,body:'',ok:yes,cancel:no,onOk:()=>res(true)});$('dCancel').onclick=()=>{dlgDone();res(false)};$('dlgX').onclick=()=>{dlgDone();res(null)}})}

/* ---------- organise ---------- */
function toolMove(list){if(!list.length)return;const fl=[...new Set([...files.map(f=>f.folder),...S.folders])].filter(Boolean).sort();
  dialog({title:`Move ${list.length} file${list.length>1?'s':''}`,ok:'Move',body:`<label class="fld"><span>Folder</span><select id="mvS">${fl.map(n=>`<option>${esc(n)}</option>`).join('')}<option value="">New folder…</option></select></label><label class="fld"><span>New folder name</span><input type="text" id="mvN" placeholder="For example: Invoices"></label>`,
    onOk:async r=>{const n=(r.querySelector('#mvS').value||r.querySelector('#mvN').value).trim();if(!n)throw'Type a folder name.';if(!S.folders.includes(n)){S.folders.push(n);saveS()}for(const f of list){f.folder=n;await putFile(f)}folderSel=n;drawFiles();toast(`Moved to ${n}.`)}})}
$('newFolder').onclick=()=>dialog({title:'New folder',ok:'Create',body:`<label class="fld"><span>Name</span><input type="text" id="nfN" placeholder="For example: Invoices"></label><div class="row"><label><input type="checkbox" id="nfT"> Save new scans here (turns off date folders)</label></div>`,
  onOk:r=>{const n=r.querySelector('#nfN').value.trim().replace(/[\\/:*?"<>|]+/g,' ');if(!n)throw'Type a folder name.';if(!S.folders.includes(n))S.folders.push(n);if(r.querySelector('#nfT').checked){S.target=n;S.dateF=false}saveS();folderSel=n;drawFiles()}});
function delAsk(list){if(!list.length){toast('Tick the files to delete first.');return}
  dialog({title:`Delete ${list.length} file${list.length>1?'s':''}?`,ok:'Delete',body:`<p>This removes ${list.length>1?'them':'it'} from GGT Scan. Copies already saved to your device folder stay there. This can't be undone.</p>`,
    onOk:async()=>{const ids=list.map(f=>f.id);await delFiles(ids);list.forEach(dropUrls);files=files.filter(f=>!ids.includes(f.id));ids.forEach(i=>sel.delete(i));if(ids.includes(focusId))focusId=null;$('pvO').classList.remove('on');drawFiles();toast('Deleted.')}})}
$('delB').onclick=()=>delAsk(shown().filter(f=>sel.has(f.id)).length?shown().filter(f=>sel.has(f.id)):targets());

/* ---------- rename ---------- */
function toolRename(list){if(!list.length)return;
  const prev=r=>{const p=r.querySelector('#rP').value,s=+r.querySelector('#rS').value||0,l=Math.max(1,+r.querySelector('#rL').value||1),i=Math.max(1,+r.querySelector('#rI').value||1);return list.map((f,k)=>p+String(s+k*i).padStart(l,'0'))};
  dialog({title:`Rename ${list.length} file${list.length>1?'s':''}`,ok:'Rename',body:`<div class="two"><label class="fld"><span>Prefix</span><input type="text" id="rP" value="${esc(S.pre)}"></label><label class="fld"><span>Number start</span><input type="number" id="rS" value="1" min="0"></label><label class="fld"><span>Number length</span><input type="number" id="rL" value="${S.len}" min="1" max="10"></label><label class="fld"><span>Number increment</span><input type="number" id="rI" value="1" min="1"></label></div><div class="lbl" id="rPv"></div>`,
    onOpen:r=>{const u=()=>{const n=prev(r);r.querySelector('#rPv').textContent=n.slice(0,3).map((x,k)=>x+'.'+extOf(list[k])).join(', ')+(n.length>3?' …':'')};r.querySelectorAll('input').forEach(i=>i.oninput=u);u()},
    onOk:async r=>{const n=prev(r);for(let k=0;k<list.length;k++){list[k].name=n[k];await putFile(list[k])}drawFiles();refreshPv();toast('Renamed.')}})}

/* ---------- save / convert / pdf ---------- */
function crc(b){let t=crc.t;if(!t){t=crc.t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}}let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=t[(c^b[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
function zip(entries){const te=new TextEncoder(),parts=[],cen=[];let off=0;
  for(const[name,data]of entries){const nb=te.encode(name),db=typeof data==='string'?te.encode(data):data,c=crc(db),h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(12,0x21,true);h.setUint32(14,c,true);h.setUint32(18,db.length,true);h.setUint32(22,db.length,true);h.setUint16(26,nb.length,true);
    const C=new DataView(new ArrayBuffer(46));C.setUint32(0,0x02014b50,true);C.setUint16(4,20,true);C.setUint16(6,20,true);C.setUint16(8,0x800,true);C.setUint16(14,0x21,true);C.setUint32(16,c,true);C.setUint32(20,db.length,true);C.setUint32(24,db.length,true);C.setUint16(28,nb.length,true);C.setUint32(42,off,true);
    parts.push(h,nb,db);cen.push(C,nb);off+=30+nb.length+db.length}
  let cl=0;cen.forEach(x=>cl+=x.byteLength);const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,cl,true);e.setUint32(16,off,true);
  return new Blob([...parts,...cen,e],{type:'application/zip'})}
const uniq=names=>{const seen={};return names.map(n=>{if(!seen[n]){seen[n]=1;return n}const m=n.match(/^(.*?)(\.[^.]*)?$/);return`${m[1]} (${++seen[n]})${m[2]||''}`})};
async function saveFiles(list){if(!list.length)return;busy(1);
  try{if(list.length===1){const f=list[0];await deliver(fullName(f),await exportBlob(f),relPath(f))}
    else if(canAuto()){let n=0;for(const f of list){await writeDevice(relPath(f),await exportBlob(f));n++}toast(`Saved ${n} files to ${native?'Documents/GGT Scan':'Documents\\GGT Scan'}.`,desk?'Open folder':'',desk?()=>desk.openFolder(''):null)}
    else{const names=uniq(list.map(fullName)),ent=[];for(let i=0;i<list.length;i++)ent.push([names[i],new Uint8Array(await(await exportBlob(list[i])).arrayBuffer())]);await deliver(`GGT Scan ${today()}.zip`,zip(ent))}}
  catch(e){toast('Could not save: '+e)}busy(0)}
const pdfStr=t=>{let o='';for(const ch of t){const c=ch.charCodeAt(0);if(ch==='('||ch===')'||ch==='\\')o+='\\'+ch;else if(c>=32&&c<127)o+=ch;else if(c>=160&&c<256)o+='\\'+c.toString(8);else o+='?'}return o};
async function makePdf(list,paper,ocrs){
  const te=new TextEncoder(),parts=[],offs=[];let off=0;const put=x=>{const b=typeof x==='string'?te.encode(x):x;parts.push(b);off+=b.length};
  const n=list.length,N=3+3*n,obj=(id,body)=>{offs[id]=off;put(`${id} 0 obj\n${body}\nendobj\n`)};
  const stream=(id,dict,b)=>{offs[id]=off;put(`${id} 0 obj\n<<${dict}/Length ${b.length}>>\nstream\n`);put(b);put('\nendstream\nendobj\n')};
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');obj(1,'<</Type/Catalog/Pages 2 0 R>>');obj(2,`<</Type/Pages/Count ${n}/Kids[${list.map((_,i)=>`${4+3*i} 0 R`).join(' ')}]>>`);obj(3,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
  for(let i=0;i<n;i++){toast(`Building PDF: page ${i+1} of ${n}…`);const f=list[i],r=await proc({op:'encode',blob:f.blob,fmt:'jpg',q:S.q/100,dpi:S.dpi}),bytes=new Uint8Array(await r.blob.arrayBuffer()),w=r.w,h=r.h;
    let PW=w/S.dpi*72,PH=h/S.dpi*72,bw=PW,bh=PH,bx=0,by=0;
    if(PAPER[paper]){const p=PAPER[paper].map(v=>v/25.4*72);[PW,PH]=w>h?[p[1],p[0]]:p;const m=14,k=Math.min((PW-2*m)/w,(PH-2*m)/h);bw=w*k;bh=h*k;bx=(PW-bw)/2;by=(PH-bh)/2}
    let cs=`q ${bw.toFixed(2)} 0 0 ${bh.toFixed(2)} ${bx.toFixed(2)} ${by.toFixed(2)} cm /Im0 Do Q`;
    const words=ocrs&&ocrs[i]&&ocrs[i].words;
    if(words&&words.length){cs+='\nBT 3 Tr';for(const[t,x0,y0,x1,y1]of words){const fs=Math.max(1,(y1-y0)*bh*.9),est=fs*.5*t.length,tz=Math.max(10,Math.min(400,(x1-x0)*bw/est*100));cs+=`\n/F1 ${fs.toFixed(2)} Tf ${tz.toFixed(1)} Tz 1 0 0 1 ${(bx+x0*bw).toFixed(2)} ${(by+bh-y1*bh+fs*.15).toFixed(2)} Tm (${pdfStr(t)}) Tj`}cs+='\nET'}
    const pid=4+3*i;obj(pid,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW.toFixed(2)} ${PH.toFixed(2)}]/Resources<</XObject<</Im0 ${pid+2} 0 R>>/Font<</F1 3 0 R>>>>/Contents ${pid+1} 0 R>>`);
    stream(pid+1,'',te.encode(cs));stream(pid+2,`/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`,bytes)}
  const x=off;put(`xref\n0 ${N+1}\n0000000000 65535 f \n`+offs.slice(1,N+1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<</Size ${N+1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
  return new Blob(parts,{type:'application/pdf'});
}
async function addDoc(name,fmt,blob){return addFile({kind:'doc',fmt,name,blob,folder:'Documents'})}
function toolConv(list){const imgs=list.filter(f=>f.kind==='image');if(!imgs.length){saveFiles(list);return}
  dialog({title:`Format convert (${imgs.length} image${imgs.length>1?'s':''})`,ok:'Convert',body:radios('cf',[['png','png'],['jpg','jpg'],['tiff','tiff'],['bmp','bmp'],['pdf','pdf']],S.fmt)+
    `<div id="cfPdf">${radios('cpm',[['one','One PDF with all chosen pages'],['each','One PDF per image']],'one')}${radios('cpp',[['a4','A4'],['letter','Letter'],['image','Same as image']],S.paper)}<label class="fld"><span>PDF name</span><input type="text" id="cpN" value="Scan ${today()}"></label></div>`+
    `<div class="row"><label><input type="checkbox" id="cSave" checked> Save the result to the device too</label></div><p class="lbl">Images are saved at ${S.dpi} DPI.</p>`,
    onOpen:r=>{const u=()=>r.querySelector('#cfPdf').classList.toggle('hide',val(r,'cf')!=='pdf');r.querySelectorAll('[name=cf]').forEach(i=>i.onchange=u);u()},
    onOk:async r=>{const fm=val(r,'cf'),save=r.querySelector('#cSave').checked;busy(1);
      try{if(fm==='pdf'){const paper=val(r,'cpp'),groups=val(r,'cpm')==='one'?[imgs]:imgs.map(f=>[f]);
          for(const g of groups){const nm=groups.length===1?(r.querySelector('#cpN').value.trim()||'Scan'):g[0].name,blob=await makePdf(g,paper),d=await addDoc(nm,'pdf',blob);if(save)await deliver(fullName(d),blob,relPath(d))}}
        else{for(const f of imgs){f.fmt=fm;if(fm!=='jpg'&&f.blob.type==='image/jpeg'){const x=await proc({op:'edit',blob:f.blob,steps:[],fmt:'png',dpi:S.dpi});dropUrls(f);Object.assign(f,{blob:x.blob,thumb:x.thumb,v:(f.v||0)+1})}await putFile(f)}
          if(save)await saveFiles(imgs);else toast(`Converted to ${fm}.`)}}
      catch(e){toast('Could not convert: '+e)}busy(0);drawFiles()}})}

/* ---------- print ---------- */
function toolPrint(list){if(!list.length)return;
  dialog({title:`Print ${list.length} page${list.length>1?'s':''}`,ok:'Print',body:radios('pp2',[['a4','A4'],['letter','Letter'],['image','Actual size (DPI)']],S.paper)+`<p class="lbl">${native?'Your phone opens its share sheet: choose Print, or a printer app.':desk?'A print preview window opens with a print button.':inFrame?'Printing is blocked inside this viewer, so you get a print-ready PDF instead.':'Your browser\'s print window opens.'}</p>`,
    onOk:async r=>{busy(1);try{const blob=await makePdf(list,val(r,'pp2'));
      if(desk&&desk.printPdf){await desk.printPdf(new Uint8Array(await blob.arrayBuffer()))}
      else if(native||inFrame)await deliver(`Print ${today()}.pdf`,blob);
      else{const u=URL.createObjectURL(blob),fr=document.createElement('iframe');fr.style.cssText='position:fixed;width:0;height:0;border:0;right:0;bottom:0';fr.src=u;document.body.append(fr);fr.onload=()=>{try{fr.contentWindow.focus();fr.contentWindow.print()}catch(e){window.open(u,'_blank')}setTimeout(()=>{fr.remove();URL.revokeObjectURL(u)},120000)}}
    }catch(e){toast('Could not prepare printing.')}busy(0)}})}

/* ---------- OCR ---------- */
const LANGS=[['eng','English'],['mal+eng','Malayalam + English'],['tam+eng','Tamil + English'],['hin+eng','Hindi + English']];
let ocrP=null,ocrLang='';
const loadScript=u=>new Promise((res,rej)=>{const s=document.createElement('script');s.src=u;s.onload=res;s.onerror=rej;document.head.append(s)});
const within=(p,ms)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej('The text reader took too long to load.'),ms))]);
function getOcr(want){
  if(ocrP&&ocrLang===want)return ocrP;
  if(ocrP){ocrP.then(w=>w&&w.terminate&&w.terminate()).catch(()=>{});ocrP=null}
  ocrLang=want;const codes=want.split('+');
  ocrP=(async()=>{
    if(location.protocol!=='file:'){try{const base=new URL('ocr/',location.href).href;if(typeof Tesseract==='undefined')await loadScript(base+'tesseract.min.js');
      const langs=[];for(const code of codes){const t=await(await fetch(base+code+'-traineddata-gz-base64.txt')).text(),bin=atob(t.trim()),data=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)data[i]=bin.charCodeAt(i);langs.push({code,data})}
      return await within(Tesseract.createWorker(langs,1,{workerPath:base+'worker.min.js',corePath:base,cacheMethod:'none',workerBlobURL:false}),120000)}catch(e){}}
    if(typeof Tesseract==='undefined')await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
    return within(Tesseract.createWorker(want,1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1'}),120000);
  })();
  ocrP.catch(()=>{ocrP=null});return ocrP;
}
const xesc=t=>String(t).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function docx(title,pages){
  const P=(t,b)=>`<w:p>${b?'<w:pPr><w:jc w:val="center"/></w:pPr>':''}<w:r>${b?'<w:rPr><w:b/><w:sz w:val="32"/></w:rPr>':''}<w:t xml:space="preserve">${xesc(t)}</w:t></w:r></w:p>`;
  const body=P(title,1)+pages.map((ps,i)=>(i?'<w:p><w:r><w:br w:type="page"/></w:r></w:p>':'')+(ps.length?ps.map(t=>P(t)).join(''):P(''))).join('');
  return zip([['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/document.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`]])}
function toolOcr(list){if(!list.length)return;
  dialog({title:`OCR: read text from ${list.length} image${list.length>1?'s':''}`,ok:'Read text',wide:true,body:`<label class="fld"><span>Language on the page</span><select id="oL">${LANGS.map(([v,l])=>`<option value="${v}"${v===S.lang?' selected':''}>${l}</option>`).join('')}</select></label>`+
    `<div class="lbl">Output</div>`+radios('oF',[['txt','Text (.txt)'],['docx','Word (.docx)'],['pdf','Searchable PDF']],S.ocrOut||'txt')+`<label class="fld"><span>File name</span><input type="text" id="oN" value="${esc(list.length===1?list[0].name:'Text '+today())}"></label><div id="oRes"></div>`,
    onOk:async r=>{const lang=r.querySelector('#oL').value,out=val(r,'oF'),nm=r.querySelector('#oN').value.trim()||'Text';S.lang=lang;S.ocrOut=out;saveS();busy(1);const res=r.querySelector('#oRes');
      try{res.innerHTML='<p class="lbl" id="oSt">Loading the text reader…</p>';const w=await getOcr(lang),ocrs=[];
        for(let i=0;i<list.length;i++){$('oSt')&&($('oSt').textContent=`Reading image ${i+1} of ${list.length}…`);const f=list[i],{data}=await w.recognize(f.blob);
          const W=f.w,H=f.h,words=(data.words||[]).filter(x=>x.text.trim()&&x.confidence>5).map(x=>[x.text,x.bbox.x0/W,x.bbox.y0/H,x.bbox.x1/W,x.bbox.y1/H]);
          const paras=(data.paragraphs||[]).map(x=>x.text.replace(/-\n(?=[\p{L}\p{M}])/gu,'').replace(/\s+/g,' ').trim()).filter(Boolean);ocrs.push({words,paras,text:data.text||''})}
        const text=ocrs.map(o=>o.paras.join('\n\n')).join('\n\n\f\n\n');let blob,fmt=out;
        if(out==='txt')blob=new Blob([text],{type:'text/plain'});else if(out==='docx')blob=docx(nm,ocrs.map(o=>o.paras));else blob=await makePdf(list,S.paper,ocrs);
        const d=await addDoc(nm,fmt,blob);
        res.innerHTML=`<label class="fld"><span>Text found (saved as ${esc(fullName(d))} in the Documents folder)</span><textarea class="ocrT" id="oT"></textarea></label><div class="row"><button class="btn" id="oCopy">Copy text</button><button class="btn pri" id="oSave">Save or share ${esc(fmt.toUpperCase())}</button></div>`;
        $('oT').value=text||'No text found.';$('oCopy').onclick=()=>copyText($('oT').value);$('oSave').onclick=()=>deliver(fullName(d),blob,relPath(d));
        $('dOk').textContent='Read again';
      }catch(e){res.innerHTML=`<p>Could not read the text: ${esc(e&&e.message||e)}</p>`}
      busy(0);return true}})}

/* ---------- corners editor ---------- */
let qeRes=null;
function quadEdit(blob,q0,title){return new Promise(res=>{
  qeRes=res;const img=$('qeImg'),u=URL.createObjectURL(blob);img.onload=()=>layout();img.src=u;$('qeT').textContent=title||'Drag the corners to the page edges';$('qe').classList.add('on');
  let q=q0.map(p=>p.slice()),box=null;
  const svg=$('qeSvg');svg.querySelectorAll('circle').forEach(c=>c.remove());
  const cs=[0,1,2,3].map(i=>{const c=document.createElementNS('http://www.w3.org/2000/svg','circle');c.setAttribute('r',16);c.dataset.i=i;svg.append(c);return c});
  function layout(){const W=$('qeWrap').clientWidth,H=$('qeWrap').clientHeight,k=Math.min(W/img.naturalWidth,H/img.naturalHeight),w=img.naturalWidth*k,h=img.naturalHeight*k;box={x:(W-w)/2,y:(H-h)/2,w,h};Object.assign(img.style,{left:box.x+'px',top:box.y+'px',width:w+'px',height:h+'px'});draw()}
  function draw(){if(!box)return;const P=q.map(p=>[box.x+p[0]*box.w,box.y+p[1]*box.h]);$('qePoly').setAttribute('points',P.map(p=>p.join(',')).join(' '));cs.forEach((c,i)=>{c.setAttribute('cx',P[i][0]);c.setAttribute('cy',P[i][1])})}
  let drag=-1;
  svg.onpointerdown=e=>{const r=svg.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=-1,bd=60;q.forEach((p,i)=>{const d=Math.hypot(box.x+p[0]*box.w-x,box.y+p[1]*box.h-y);if(d<bd){bd=d;best=i}});drag=best;if(drag>=0)svg.setPointerCapture(e.pointerId)};
  svg.onpointermove=e=>{if(drag<0)return;const r=svg.getBoundingClientRect();q[drag]=[Math.min(1,Math.max(0,(e.clientX-r.left-box.x)/box.w)),Math.min(1,Math.max(0,(e.clientY-r.top-box.y)/box.h))];draw()};
  svg.onpointerup=svg.onpointercancel=()=>{drag=-1};
  const done=v=>{$('qe').classList.remove('on');URL.revokeObjectURL(u);window.removeEventListener('resize',layout);qeRes=null;res(v)};
  window.addEventListener('resize',layout);
  $('qeOk').onclick=()=>done(q);$('qeCancel').onclick=()=>done(null);$('qeFull').onclick=()=>{q=[[0,0],[1,0],[1,1],[0,1]];draw()};
  $('qeAuto').onclick=async()=>{try{const r=await proc({op:'detect',blob});if(r.quad){q=r.quad;draw()}else toast('No clear page edge found. Drag the corners.')}catch(e){}};
})}

/* ---------- camera ---------- */
const vid=$('vid');let stream=null,live=false,camErr='';
const RES=[[3840,2160],[3264,2448],[2592,1944],[2560,1440],[1920,1080],[1600,1200],[1280,960],[1280,720],[640,480]];
async function startCam(){
  if(stream)return true;
  try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('no camera API');
    const[w,h]=S.res.split('x').map(Number);
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:w},height:{ideal:h}}});
    vid.srcObject=stream;await vid.play().catch(()=>{});live=true;camErr='';fillRes();camFeatures();try{wake=await navigator.wakeLock?.request('screen')}catch(e){}
    ['noCam','noCam2'].forEach(i=>$(i).classList.add('hide'));return true}
  catch(e){live=false;stream=null;camErr=String(e&&e.name||e);['noCam','noCam2'].forEach(i=>$(i).classList.remove('hide'));
    $('noCamMsg').textContent=/NotAllowed|Permission|Security/i.test(camErr)?(inFrame?'The live camera is blocked inside this viewer. Take a photo or pick images instead; the full app on your phone or laptop uses the live camera.':'Camera access was refused. Allow the camera in your phone or browser settings, then try again. You can still take a photo or pick images.'):'No camera was found. Take a photo or pick images instead.';
    return false}
}
let wake=null;
function stopCam(){if(rec)return;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}live=false;vid.srcObject=null;try{wake&&wake.release()}catch(e){}wake=null}
function fillRes(){
  const t=stream&&stream.getVideoTracks()[0];if(!t)return;let caps={};try{caps=t.getCapabilities?t.getCapabilities():{}}catch(e){}
  const mw=caps.width&&caps.width.max||1920,mh=caps.height&&caps.height.max||1080,st=t.getSettings(),cur=`${st.width}x${st.height}`;
  let list=RES.filter(([w,h])=>(w<=mw&&h<=mh)||(w<=mh&&h<=mw)).map(r=>r.join('x'));if(!list.includes(cur))list.unshift(cur);
  const label=r=>{const[w,h]=r.split('x').map(Number);return`${Math.max(1,Math.round(w*h/1e6))}MP (${w}×${h})`};
  for(const id of['res','res2']){$(id).innerHTML=list.map(r=>`<option value="${r}">${label(r)}</option>`).join('');$(id).value=cur}
}
async function setRes(v){S.res=v;saveS();const was=rec;if(was)return toast('Stop recording first.');if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}await startCam();const st=stream&&stream.getVideoTracks()[0].getSettings();if(st&&`${st.width}x${st.height}`!==v)toast(`This camera gave ${st.width}×${st.height}.`)}
$('res').onchange=e=>setRes(e.target.value);$('res2').onchange=e=>setRes(e.target.value);
$('retryCam').onclick=$('retryCam2').onclick=()=>startCam();
function placeVideo(){const st=view==='cam'?$('camStage'):$('scanStage');if(vid.parentNode!==st)st.prepend(vid);vid.style.display=view==='files'?'none':''}

/* ---------- views ---------- */
async function setView(v){view=v;document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-selected',b.dataset.v===v));
  ['scan','files','cam'].forEach(k=>$('v-'+k).classList.toggle('hide',k!==v));placeVideo();applyCamView();
  if(v==='files'){stopCam();drawFiles()}else{await startCam();if(v==='cam')applyCamView()}}
document.querySelector('.tabs').onclick=e=>{const b=e.target.closest('[data-v]');if(b)setView(b.dataset.v)};
$('lastT').onclick=$('lastT2').onclick=()=>{const l=files[files.length-1];folderSel='*';if(l)focusId=l.id;setView('files')};

/* ---------- scanner ---------- */
const COLORS=[['color','Color'],['bw','B/W'],['gray','Grey'],['stamp','Stamp']];
const MODES=[['single','Single page mode','Finds the page edges and straightens it','<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/>'],['book','Book mode','Splits an open book into two flat pages','<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z"/><path d="M12 6v14"/>'],
  ['card','Card mode','Front and back of an ID card on one page','<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="8.5" cy="12" r="2"/><path d="M13 10h5M13 14h4"/>'],['manual','Manual select mode','You drag the four corners after each shot','<path d="M4 4h4M4 4v4M20 4h-4M20 4v4M4 20h4M4 20v-4M20 20h-4M20 20v-4"/><circle cx="12" cy="12" r="2"/>'],
  ['multi','Multi-target auto edging','Cuts out several cards, receipts or photos at once','<rect x="3" y="4" width="8" height="7"/><rect x="13" y="4" width="8" height="10"/><rect x="5" y="14" width="7" height="6"/>'],['code','Code scan mode','Reads QR codes and barcodes','<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>'],['original','Original mode','The whole camera picture, no cropping','<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3.5"/>']];
function drawSide(){
  $('colors').innerHTML=COLORS.map(([k,l])=>`<button class="chip" data-c="${k}" aria-pressed="${S.color===k}">${l}</button>`).join('');
  $('modes').innerHTML=MODES.map(([k,l,d,ic])=>`<button class="mode" data-m="${k}" aria-pressed="${S.mode===k}">${icon(ic)}<span>${l}<small>${d}</small></span></button>`).join('');
  $('amA').checked=S.auto;$('amS').checked=!S.auto;$('codes').classList.toggle('hide',S.mode!=='code');hintMode();
}
$('colors').onclick=e=>{const b=e.target.closest('[data-c]');if(!b)return;S.color=b.dataset.c;saveS();drawSide()};
$('modes').onclick=e=>{const b=e.target.closest('[data-m]');if(!b)return;S.mode=b.dataset.m;cardFront=null;saveS();drawSide()};
document.querySelectorAll('[name=am]').forEach(r=>r.onchange=()=>{S.auto=$('amA').checked;phase='armed';saveS();hintMode()});
function hint(t){$('hint').textContent=t||''}
function hintMode(){const m=S.mode;hint(m==='code'?'Point at a QR code or barcode.':m==='card'?(cardFront?'Now turn the card over and scan the back.':'Scan the front of the card.'):S.auto&&m!=='manual'?'Auto scan: place a page and hold still. It scans when the picture settles.':m==='book'?'Place the open book flat. Both pages are split and straightened.':m==='multi'?'Lay the items apart on a dark surface.':'')}
const ov=$('ov'),ox=ov.getContext('2d'),small=document.createElement('canvas'),sx=small.getContext('2d',{willReadFrequently:true});
let quadNow=null,multiNow=null,phase='armed',still=0,prevG=null,lastCapG=null,busyTick=false,lastDet=0,shooting=false,lastCode=0;
function vRect(el){const W=el.clientWidth,H=el.clientHeight,vw=vid.videoWidth||1,vh=vid.videoHeight||1,k=Math.min(W/vw,H/vh);return{x:(W-vw*k)/2,y:(H-vh*k)/2,w:vw*k,h:vh*k,W,H}}
function drawOv(){const r=vRect($('scanStage')),dpr=devicePixelRatio||1;if(ov.width!==Math.round(r.W*dpr)||ov.height!==Math.round(r.H*dpr)){ov.width=Math.round(r.W*dpr);ov.height=Math.round(r.H*dpr)}
  ox.setTransform(dpr,0,0,dpr,0,0);ox.clearRect(0,0,r.W,r.H);if(!live||S.mode==='original'||S.mode==='code')return;
  const qs=S.mode==='multi'?(multiNow||[]):quadNow?[quadNow]:[];ox.lineWidth=3;ox.strokeStyle='#ff6a4d';ox.fillStyle='rgba(200,55,30,.14)';
  for(const q of qs){ox.beginPath();q.forEach((p,i)=>{const x=r.x+p[0]*r.w,y=r.y+p[1]*r.h;i?ox.lineTo(x,y):ox.moveTo(x,y)});ox.closePath();ox.fill();ox.stroke()}
  if(S.mode==='book'&&quadNow){const m=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2],t=m(quadNow[0],quadNow[1]),b=m(quadNow[3],quadNow[2]);ox.setLineDash([8,6]);ox.beginPath();ox.moveTo(r.x+t[0]*r.w,r.y+t[1]*r.h);ox.lineTo(r.x+b[0]*r.w,r.y+b[1]*r.h);ox.stroke();ox.setLineDash([])}}
function grab(){const vw=vid.videoWidth,vh=vid.videoHeight;if(!vw)return null;const k=320/Math.max(vw,vh);small.width=Math.round(vw*k);small.height=Math.round(vh*k);sx.drawImage(vid,0,0,small.width,small.height);return small}
function sig(){const d=sx.getImageData(0,0,small.width,small.height).data,g=new Float32Array(1200),cw=small.width/40,ch=small.height/30;for(let y=0;y<30;y++)for(let x=0;x<40;x++){const k=(Math.floor(y*ch+ch/2)*small.width+Math.floor(x*cw+cw/2))*4;g[y*40+x]=(d[k]+d[k+1]+d[k+2])/3}return g}
const diff=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=Math.abs(a[i]-b[i]);return s/a.length};
let bd=null;try{if('BarcodeDetector' in window)bd=new BarcodeDetector()}catch(e){bd=null}
let codes=[];
async function readCodes(src){let found=[];
  try{if(bd)found=(await bd.detect(src)).map(r=>({v:r.rawValue,t:r.format}));
    if(!found.length){if(typeof jsQR==='undefined')await loadScript('lib/jsQR.js').catch(()=>loadScript('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'));
      const c=document.createElement('canvas'),w0=src.videoWidth||src.width,h0=src.videoHeight||src.height,k=Math.min(1,1000/Math.max(w0,h0));c.width=Math.round(w0*k);c.height=Math.round(h0*k);const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(src,0,0,c.width,c.height);const r=jsQR(x.getImageData(0,0,c.width,c.height).data,c.width,c.height);if(r)found=[{v:r.data,t:'qr_code'}]}}catch(e){}
  let added=0;for(const f of found)if(f.v&&!codes.some(c=>c.v===f.v)){codes.unshift({...f,at:Date.now()});added++}
  if(added){codes=codes.slice(0,50);putMeta('codes',codes);drawCodes();beep();flash('flash');hint('Code found.')}return added}
function drawCodes(){const box=$('codeList');if(!codes.length){box.textContent='Point the camera at a QR code or barcode.';return}
  box.innerHTML=codes.map((c,i)=>`<div class="code"><div>${esc(c.v)}<small>${esc(String(c.t||'').replace(/_/g,' '))}</small></div><span>${/^https:\/\//i.test(c.v)?`<a href="${esc(c.v)}" target="_blank" rel="noopener" style="color:#ff8a70;margin-inline-end:6px">Open</a>`:''}<button data-cc="${i}">Copy</button></span></div>`).join('')+`<div class="row"><button class="btn" id="codeSave">Save list as text</button><button class="btn" id="codeClr">Clear</button></div>`;
  $('codeSave').onclick=async()=>{const t=codes.map(c=>c.v).join('\n'),d=await addDoc('Codes '+today(),'txt',new Blob([t],{type:'text/plain'}));toast('Saved to Documents in Files.')};$('codeClr').onclick=()=>{codes=[];putMeta('codes',codes);drawCodes()}}
$('codeList').onclick=e=>{const b=e.target.closest('[data-cc]');if(b)copyText(codes[+b.dataset.cc].v)};
async function tick(){
  if(view==='scan'&&live&&!busyTick&&vid.videoWidth){busyTick=true;
    try{const c=grab();if(c){
      if(S.mode==='code'){if(Date.now()-lastCode>300){lastCode=Date.now();await readCodes(vid)}}
      else{if(Date.now()-lastDet>220&&S.mode!=='original'){lastDet=Date.now();if(S.mode==='multi')multiNow=detectMulti(c);else quadNow=detect(c)}
        const g=sig(),m=prevG?diff(g,prevG):0;prevG=g;
        if(S.auto&&S.mode!=='manual'&&S.mode!=='card'&&!shooting){const MOVE=6,STILL=2.5,N=7;
          if(phase==='armed'){$('meter').style.width='0';if(!lastCapG||m>MOVE){if(m>MOVE)phase='moving';else if(!lastCapG&&m<STILL){phase='settling';still=0}}}
          else if(phase==='moving'){if(m<STILL){phase='settling';still=0}}
          else if(phase==='settling'){if(m>MOVE){phase='moving';$('meter').style.width='0'}else{still++;$('meter').style.width=Math.min(100,still/N*100)+'%';
            if(still>=N){phase='armed';$('meter').style.width='0';const seen=S.mode==='original'||(S.mode==='multi'?multiNow&&multiNow.length:quadNow);if(!seen){hint('No page found. Place a page on a darker surface.');lastCapG=null}else if(lastCapG&&diff(g,lastCapG)<5)hint('Same page. Change the page to scan the next one.');else{lastCapG=g;shoot()}}}}}
      }drawOv()}}catch(e){}
    busyTick=false}
  setTimeout(tick,view==='scan'?90:400);
}
function flash(id){const f=$(id);f.classList.remove('go');void f.offsetWidth;f.classList.add('go')}
let cardFront=null;
async function shoot(){
  if(shooting)return;
  if(!live){$('camIn').click();return}
  if(S.mode==='code'){const n=await readCodes(vid);if(!n)hint('No new code in view.');return}
  shooting=true;flash('flash');beep();
  try{const bmp=await createImageBitmap(vid);if(!S.auto)lastCapG=prevG;await processShot(bmp,quadNow,multiNow)}catch(e){toast('Scan failed: '+e)}
  shooting=false;
}
async function processShot(bmp,q,mq){
  const mode=S.mode,base={fmt:S.fmt,q:S.q/100,dpi:S.dpi};
  if(mode==='manual'){const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.95));bmp.close&&bmp.close();
    const det=await proc({op:'detect',blob});const qq=await quadEdit(blob,det.quad||[[.05,.05],[.95,.05],[.95,.95],[.05,.95]],'Drag the corners to the page edges');if(!qq){hint('Cancelled.');return}
    busy(1);try{const r=await proc({op:'scan',blob,mode:'single',quad:qq,color:S.color,...base});await savePages(r.pages)}finally{busy(0)}return}
  if(mode==='card'){busy(1);try{const r=await proc({op:'scan',bmp,mode:'single',color:S.color,...base,fmt:'png'},[bmp]);const side=r.pages[0].blob;
      if(!cardFront){cardFront=side;hint('Front saved. Now turn the card over and scan the back.');toast('Front captured.','Use front only',async()=>{const f=cardFront;cardFront=null;const c=await proc({op:'card',a:f,...base});await savePages([c]);hintMode()})}
      else{const c=await proc({op:'card',a:cardFront,b:side,...base});cardFront=null;await savePages([c]);hintMode()}}finally{busy(0)}return}
  busy(1);try{const r=await proc({op:'scan',bmp,mode,color:S.color,...base},[bmp]);await savePages(r.pages)}finally{busy(0)}
}
async function savePages(pages){for(const p of pages)await addFile({kind:'image',name:nextName(),fmt:S.fmt,blob:p.blob,thumb:p.thumb,w:p.w,h:p.h});
  hint(pages.length>1?`${pages.length} pages scanned.`:`Scanned ${files[files.length-1]?fullName(files[files.length-1]):''}.`)}
$('shut').onclick=shoot;
$('takeB').onclick=()=>$('camIn').click();
$('camIn').onchange=async e=>{const l=[...e.target.files];e.target.value='';for(const f of l){try{const bmp=await createImageBitmap(f);if(S.mode==='code'){await readCodes(bmp);continue}await processShot(bmp,null,null)}catch(err){toast('Could not open '+f.name)}}};

/* ---------- import ---------- */
$('addB').onclick=()=>$('fileIn').click();
$('fileIn').onchange=async e=>{const l=[...e.target.files];e.target.value='';busy(1);let n=0;
  for(const f of l){try{
    if(f.type==='application/pdf'||/\.pdf$/i.test(f.name))n+=await importPdf(f);
    else if(f.type.startsWith('video/')){const th=await videoThumb(f);await addFile({kind:'video',name:f.name.replace(/\.[^.]+$/,''),fmt:(f.name.match(/\.(\w+)$/)||[,'mp4'])[1].toLowerCase(),blob:f,thumb:th,folder:folderSel!=='*'?folderSel:curFolder()});n++}
    else{const r=await proc({op:'edit',blob:f,steps:[],fmt:/png/.test(f.type)?'png':'jpg',q:S.q/100,dpi:S.dpi});await addFile({kind:'image',name:f.name.replace(/\.[^.]+$/,''),fmt:/png/.test(f.type)?'png':'jpg',blob:r.blob,thumb:r.thumb,w:r.w,h:r.h,folder:folderSel!=='*'?folderSel:curFolder()});n++}
  }catch(err){toast('Could not open '+f.name)}}
  busy(0);if(n)toast(`Added ${n} file${n>1?'s':''}.`)};
let pdfJsP=null;
function loadPdfJs(){if(!pdfJsP)pdfJsP=loadScript('lib/pdf.min.js').then(()=>{pdfjsLib.GlobalWorkerOptions.workerSrc='lib/pdf.worker.min.js';return pdfjsLib}).catch(()=>{pdfJsP=null;throw'PDF reader missing'});return pdfJsP}
async function importPdf(f){const lib=await loadPdfJs(),doc=await lib.getDocument({data:new Uint8Array(await f.arrayBuffer())}).promise,base=f.name.replace(/\.pdf$/i,'');let n=0;
  for(let i=1;i<=doc.numPages;i++){toast(`Importing ${base}: page ${i} of ${doc.numPages}…`);const pg=await doc.getPage(i),vp0=pg.getViewport({scale:1}),sc=Math.min(S.dpi/72,3000/Math.max(vp0.width,vp0.height)),vp=pg.getViewport({scale:sc}),c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);await pg.render({canvasContext:x,viewport:vp}).promise;const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));
    const r=await proc({op:'edit',blob,steps:[],fmt:'jpg',q:S.q/100,dpi:S.dpi});await addFile({kind:'image',name:`${base} p${String(i).padStart(3,'0')}`,fmt:'jpg',blob:r.blob,thumb:r.thumb,w:r.w,h:r.h,folder:folderSel!=='*'?folderSel:curFolder()});n++}
  return n}
function videoThumb(blob){return new Promise(res=>{const v=document.createElement('video');v.muted=true;v.playsInline=true;const u=URL.createObjectURL(blob);v.src=u;const done=b=>{URL.revokeObjectURL(u);res(b)};
  v.onloadeddata=()=>{try{v.currentTime=Math.min(.5,(v.duration||1)/2)}catch(e){done(null)}};v.onseeked=()=>{const c=document.createElement('canvas'),k=360/Math.max(v.videoWidth,v.videoHeight)||1;c.width=Math.max(1,v.videoWidth*k);c.height=Math.max(1,v.videoHeight*k);c.getContext('2d').drawImage(v,0,0,c.width,c.height);c.toBlob(done,'image/jpeg',.7)};v.onerror=()=>done(null);setTimeout(()=>done(null),8000)})}

/* ---------- document camera ---------- */
let camRot=0,camMir=false,zoomV=1,rec=null,recChunks=[],recT0=0,recTimer=0,torch=false,hwZoom=null;
function camFeatures(){const t=stream&&stream.getVideoTracks()[0];let c={};try{c=t.getCapabilities?t.getCapabilities():{}}catch(e){}
  $('camTorch').classList.toggle('hide',!c.torch);hwZoom=c.zoom&&c.zoom.max>1?c.zoom:null;const z=$('zoom');if(hwZoom){z.min=hwZoom.min;z.max=Math.min(hwZoom.max,10);z.step=hwZoom.step||.1}else{z.min=1;z.max=4;z.step=.1}z.value=zoomV=Math.max(+z.min,Math.min(+z.max,zoomV));applyCamView()}
function applyCamView(){const tr=[];if(camRot)tr.push(`rotate(${camRot}deg)`);if(camMir)tr.push('scaleX(-1)');if(!hwZoom&&zoomV>1)tr.push(`scale(${zoomV})`);vid.style.transform=view==='cam'?tr.join(' '):'';$('zoomO').textContent=(+zoomV).toFixed(1)+'×'}
$('zoom').oninput=async e=>{zoomV=+e.target.value;if(hwZoom){try{await stream.getVideoTracks()[0].applyConstraints({advanced:[{zoom:zoomV}]})}catch(err){}}applyCamView()};
$('camRot').onclick=()=>{camRot=(camRot+90)%360;applyCamView()};
$('camMir').onclick=()=>{camMir=!camMir;$('camMir').setAttribute('aria-pressed',camMir);applyCamView()};
$('camGrid').onclick=()=>{const on=$('gridOv').classList.toggle('hide');$('camGrid').setAttribute('aria-pressed',!on)};
$('camTorch').onclick=async()=>{torch=!torch;try{await stream.getVideoTracks()[0].applyConstraints({advanced:[{torch}]})}catch(e){torch=false}$('camTorch').setAttribute('aria-pressed',torch)};
$('camMic').onclick=()=>{S.mic=!S.mic;saveS();$('camMic').setAttribute('aria-pressed',S.mic)};
async function snap(){if(!live)return toast('The camera is not on.');flash('flash2');beep();busy(1);
  try{const bmp=await createImageBitmap(vid),r=await proc({op:'frame',bmp,rot:camRot,mirror:camMir,zoom:hwZoom?1:zoomV,fmt:S.fmt,q:S.q/100,dpi:S.dpi},[bmp]);
    const f=await addFile({kind:'image',name:nextName(),fmt:S.fmt,blob:r.blob,thumb:r.thumb,w:r.w,h:r.h});toast('Saved '+fullName(f))}catch(e){toast('Snapshot failed.')}busy(0)}
$('snap').onclick=snap;
function pickMime(){const MR=window.MediaRecorder;if(!MR)return null;const mp4=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4;codecs=avc1','video/mp4'],webm=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
  for(const t of(S.vfmt==='mp4'?[...mp4,...webm]:[...webm,...mp4]))if(MR.isTypeSupported(t))return t;return''}
async function toggleRec(){
  if(rec){rec.stop();return}
  if(!live)return toast('The camera is not on.');const mime=pickMime();if(mime===null)return toast('Video recording is not supported here.');
  let tracks=[...stream.getVideoTracks()],mic=null;
  if(S.mic){try{mic=await navigator.mediaDevices.getUserMedia({audio:true});tracks.push(...mic.getAudioTracks())}catch(e){toast('Microphone not allowed. Recording without sound.')}}
  const ms=new MediaStream(tracks);try{rec=new MediaRecorder(ms,mime?{mimeType:mime,videoBitsPerSecond:6e6}:{})}catch(e){rec=null;return toast('Could not start recording.')}
  recChunks=[];rec.ondataavailable=e=>{if(e.data&&e.data.size)recChunks.push(e.data)};
  rec.onstop=async()=>{const type=rec.mimeType||mime||'video/webm',blob=new Blob(recChunks,{type}),fmt=/mp4/.test(type)?'mp4':'webm';rec=null;mic&&mic.getTracks().forEach(t=>t.stop());clearInterval(recTimer);$('recT').classList.add('hide');$('rec').classList.remove('rec');$('rec').setAttribute('aria-label','Start recording');
    if(fmt!==S.vfmt)toast(`This device records ${fmt.toUpperCase()}, so the video is saved as ${fmt}.`);
    const th=await videoThumb(blob);await addFile({kind:'video',name:nextName('video'),fmt,blob,thumb:th,w:vid.videoWidth,h:vid.videoHeight});if(fmt===S.vfmt)toast('Video saved.')};
  rec.start(1000);recT0=Date.now();$('recT').classList.remove('hide');$('rec').classList.add('rec');$('rec').setAttribute('aria-label','Stop recording');
  recTimer=setInterval(()=>{const s=Math.floor((Date.now()-recT0)/1000);$('recT').textContent=`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`},500);
}
$('rec').onclick=toggleRec;

/* ---------- hotkeys ---------- */
let keyWait=null;
const keyName=c=>({Space:'Space',Enter:'Enter',NumpadEnter:'Enter (keypad)',VolumeUp:'Volume up',VolumeDown:'Volume down'}[c]||c.replace(/^Key/,'').replace(/^Digit/,'').replace(/^Arrow/,'Arrow '));
document.addEventListener('keydown',e=>{
  if(keyWait){e.preventDefault();S[keyWait]=e.code||e.key;saveS();keyWait=null;drawSettings();return}
  if(document.querySelector('.ovl.on,.qe.on'))return;if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||e.repeat)return;
  const c=e.code||e.key;
  if(view==='scan'&&c===S.key){e.preventDefault();shoot()}
  else if(view==='cam'&&c===S.recKey){e.preventDefault();toggleRec()}
  else if(view==='cam'&&c===S.snapKey){e.preventDefault();snap()}
  else if(view==='files'&&(e.key==='Delete')){delAsk(targets())}
  else if(view==='files'&&(e.key==='ArrowRight'||e.key==='ArrowLeft')&&!e.target.closest('.grid')){step(e.key==='ArrowRight'?1:-1)}
});
window.ggtKey=k=>{if(document.querySelector('.ovl.on,.qe.on'))return;if(view==='scan')shoot();else if(view==='cam')snap()};
const setVolKeys=()=>{try{window.GGTNative&&window.GGTNative.setVolumeKeys(!!S.volKeys)}catch(e){}};

/* ---------- settings ---------- */
const rootPath=()=>native?'Documents/GGT Scan':desk&&desk.root?desk.root():null;
async function drawSettings(){
  $('verT').textContent=VERSION;$('platT').textContent=native?'Android app':desk?'Windows app':'Web app';
  document.querySelectorAll('[name=snd]').forEach(r=>r.checked=(r.value==='1')===S.sound);$('vol').value=S.vol;$('volO').textContent=S.vol;
  document.querySelectorAll('[name=bk]').forEach(r=>r.checked=r.value===S.backup);
  $('dpi').value=S.dpi;document.querySelectorAll('[name=fmt]').forEach(r=>r.checked=r.value===S.fmt);document.querySelectorAll('[name=vf]').forEach(r=>r.checked=r.value===S.vfmt);
  const mp4ok=window.MediaRecorder&&['video/mp4','video/mp4;codecs=avc1'].some(t=>MediaRecorder.isTypeSupported(t));$('vfNote').textContent=mp4ok?'':'This device can only record webm; mp4 is used where it can.';
  document.querySelectorAll('[name=qp]').forEach(r=>r.checked=+r.value===S.q);$('q').value=S.q;$('qO').textContent=S.q;document.querySelectorAll('[name=pp]').forEach(r=>r.checked=r.value===S.paper);
  const rp=await rootPath();$('pImg').textContent=rp?`${rp}/photo/`:'Inside GGT Scan (File processing tab). Use Save or share to download.';$('pVid').textContent=rp?`${rp}/video/`:'Inside GGT Scan';$('pDoc').textContent=rp?`${rp}/document/`:'Inside GGT Scan';
  $('autoSave').checked=S.autoSave;$('autoSave').closest('.row').classList.toggle('hide',!canAuto());$('openDir').classList.toggle('hide',!(desk&&desk.openFolder));
  $('dateF').checked=S.dateF;$('nPre').value=S.pre;$('nStart').value=S.start;$('nLen').value=S.len;$('nInc').value=S.inc;$('nNext').textContent=S.pre+String(S.next).padStart(S.len,'0');
  $('nPrev').textContent=[0,1,2].map(i=>S.pre+String(S.start+i*S.inc).padStart(S.len,'0')+'.'+S.fmt).join(', ')+'…';
  [['kScan','key'],['kSnap','snapKey'],['kRec','recKey']].forEach(([id,k])=>{$(id).textContent=keyWait===k?'Press a key…':keyName(S[k]);$(id).classList.toggle('wait',keyWait===k)});
  $('volRow').classList.toggle('hide',!native);$('volKeys').checked=S.volKeys;
  if(navigator.storage&&navigator.storage.estimate){const e=await navigator.storage.estimate().catch(()=>null);$('useT').textContent=`${files.length} files, about ${((e&&e.usage||0)/1048576).toFixed(0)} MB`}else $('useT').textContent=`${files.length} files`;
}
$('setB').onclick=()=>{drawSettings();$('setO').classList.add('on')};$('setX').onclick=()=>{keyWait=null;$('setO').classList.remove('on')};
$('setNav').onclick=e=>{const b=e.target.closest('[data-s]');if(!b)return;document.querySelectorAll('#setNav button').forEach(x=>x.setAttribute('aria-selected',x===b));['gen','fmt','sto','key'].forEach(k=>$('s-'+k).classList.toggle('hide',k!==b.dataset.s))};
$('setO').addEventListener('change',e=>{const t=e.target,n=t.name;
  if(n==='snd')S.sound=t.value==='1';if(n==='bk')S.backup=t.value;if(n==='fmt')S.fmt=t.value;if(n==='vf')S.vfmt=t.value;if(n==='qp')S.q=+t.value;if(n==='pp')S.paper=t.value;
  if(t.id==='dpi')S.dpi=Math.max(72,Math.min(1200,+t.value||300));if(t.id==='autoSave')S.autoSave=t.checked;if(t.id==='dateF'){S.dateF=t.checked;if(t.checked)S.target=null}
  if(t.id==='nPre')S.pre=t.value.replace(/[\\/:*?"<>|]+/g,'');if(t.id==='nStart'){S.start=Math.max(0,+t.value||0);S.next=S.start}if(t.id==='nLen')S.len=Math.max(1,Math.min(10,+t.value||4));if(t.id==='nInc')S.inc=Math.max(1,+t.value||1);
  if(t.id==='volKeys'){S.volKeys=t.checked;setVolKeys()}
  saveS();drawSettings()});
$('vol').oninput=e=>{S.vol=+e.target.value;$('volO').textContent=S.vol;saveS()};$('vol').onchange=()=>{const s=S.sound;S.sound=true;beep();S.sound=s};
$('q').oninput=e=>{S.q=+e.target.value;$('qO').textContent=S.q;saveS();document.querySelectorAll('[name=qp]').forEach(r=>r.checked=+r.value===S.q)};
$('nReset').onclick=()=>{S.next=S.start;saveS();drawSettings()};
[['kScan','key'],['kSnap','snapKey'],['kRec','recKey']].forEach(([id,k])=>$(id).onclick=()=>{keyWait=k;drawSettings()});
$('openDir').onclick=()=>desk&&desk.openFolder('');
$('wipe').onclick=()=>{$('setO').classList.remove('on');dialog({title:'Delete all files?',ok:'Delete everything',body:`<p>This removes all ${files.length} files from GGT Scan. Copies saved to your device folder stay there. This can't be undone.</p>`,onOk:async()=>{await delFiles(files.map(f=>f.id));files.forEach(dropUrls);files=[];sel.clear();focusId=null;sessionN=0;showLast({});drawFiles();toast('All files deleted.')}})};

/* ---------- start ---------- */
(async()=>{
  db=await idb();const s=await getMeta('settings');if(s)Object.assign(S,s);codes=(await getMeta('codes'))||[];
  files=(await getAll('files')).sort((a,b)=>a.created-b.created);
  drawSide();drawCodes();$('camMic').setAttribute('aria-pressed',S.mic);fillFolders();setVolKeys();
  if(files.length){const l=[...files].reverse().find(f=>f.thumb);if(l)showLast(l);$('lastN').classList.add('hide')}
  if(!db)toast('Storage is blocked here, so files only last until you close the page.');
  placeVideo();startCam();tick();
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(!rec)stopCam()}else if(view!=='files')startCam()});
})();
}
