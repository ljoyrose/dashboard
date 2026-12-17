/*!
 * Photo saves loaded on first use (17 Dec 2026): Remove selected and Sort photos in a dog's Photos. Uses the hub page's own helpers and
 * copy of the rows (T, sinkSend, saveState, linkEndKeep, clearCardPhoto, gallerySync). No names in here.
 * Removed only when the save script said so (the owner 17 Dec 2026); a refused one comes back, named; a card change is
 * confirmed step by step (clearCardPhoto) and said as it stands: removed, waiting to send, or not taken off the card.
 */
/* exported galleryBulkRemove, galPhotoName, photoSortOpen, photoSortClose, PHOTO_SORT, cardAfterDelivered, cardCleared */
function galleryBulkRemove(dog){
 var g=galBox(dog); if(!g) return;
 var picks=g.querySelectorAll('.gpick[aria-pressed="true"]'), n=picks.length; if(!n) return;
 if(!window.confirm('Remove '+n+' photo'+(n===1?'':'s')+' from the gallery? The files are kept.')) return;
 var links=T['BLD-links.csv']||[], ends=[], by={};
 Array.prototype.forEach.call(picks, function(btn){
  var li=btn.closest('.gi'), id=li&&li.getAttribute('data-link');
  var row=links.filter(function(l){ return l.id===id; })[0];
  if(!row||String(row.to_date||'').trim()) return;
  var to=galEndDate(row);
  row.to_date=to; row.end_reason=GAL_EDIT; row._local=1; linkEndKeep(id,to,GAL_EDIT);
  ends.push({id:id, to_date:to}); by[id]={row:row,file:li&&li.getAttribute('data-file')};
 });
 delete GAL_PICK[dog];
 var sel=g.querySelector('[data-gal-select]'); if(sel) sel.textContent='Select';
 g.removeAttribute('data-select'); GAL_KEEP[galKey(dog)]=1;   /* stays, open, for the answer even with none left */
 gallerySync(dog);
 var msg=g.querySelector('[data-gal-msg]'); if(msg) msg.textContent=ends.length+' saving';
 function say(t){ var box=galBox(dog), m=box&&box.querySelector('[data-gal-msg]'); if(m) m.textContent=t; GAL_MSG[dog]=t; }
 /* the owner 17 Dec 2026: Removed only when the save script said so; a refused one comes back, named */
 function done(res){ var ok=0, wait=0, no=[], card=[];
  ends.forEach(function(e,i){ var j=res[i], b=by[e.id];
   var st=saveState(j); if(st==='saved') ok++; else if(st==='kept') wait++;
   else { no.push(galPhotoName(b.file)+(j&&j.message?' ('+j.message+')':'')); linkEndDrop(e.id); b.row.to_date=''; b.row.end_reason=''; delete b.row._local; return; }
   if(b.file) card.push({f:b.file,rid:st==='kept'&&j&&j.requestId}); });   /* a kept one too: its card change waits for it as well */
  Promise.all(card.map(function(c){ return clearCardPhoto(dog,c.f,undefined,c.rid?[c.rid]:[]); })).then(function(cr){
   var off=cr.filter(function(c){ return !c.ok&&!c.kept; }), cw=cr.filter(function(c){ return c.kept; }).length;
   if(!wait&&!no.length&&!cw&&!off.length) delete GAL_KEEP[galKey(dog)];   /* all done: an emptied box may go */
   gallerySync(dog);
   say([ok?'\u2713 Removed '+ok:'',wait?'Waiting to send: '+wait:'',no.length?'Not removed: '+no.join(', '):'',cw?'Waiting to send: taking '+cw+' off the card':'',off.length?'Not taken off the card: '+notSavedMsg(off[0]).replace(/^Not saved: /,''):''].filter(Boolean).join(' \u00b7 ')); }); }
 sinkSend({action:'link_end', fields:{reason:GAL_EDIT, ends:ends}, request_id:sinkRid()}).then(function(j){
  if(saveState(j)!=='refused'){ done(ends.map(function(){ return j; })); return; }
  var res=[]; ends.reduce(function(p,e){ return p.then(function(){ return sinkSend({action:'link_end', fields:{id:e.id, to_date:e.to_date, reason:GAL_EDIT}, request_id:sinkRid()}).then(function(k){ res.push(k); },function(){ res.push(null); }); }); }, Promise.resolve())
   .then(function(){ done(res); });
 });
}
function galPhotoName(fid){ var f=(T['BLD-files.csv']||[]).filter(function(x){ return x.id===fid; })[0], d=f&&String(f.taken_on||f.set_on||'').slice(0,10); return (d?dmyShort(d)+' ':'')+'photo'; }

/* Sort photos: one photo at a time with Keep, Remove, Edit, Make main and Undo last. Remove and Make main are done only
   when the save script said so; a refusal is rolled back (sortOk) and named in the sort note. */
function photoPreloadNeighbours(){
 var S=PHOTO_SORT; if(!S) return;
 [S.i-1,S.i+1].forEach(function(n){ if(n<0||n>=S.list.length) return; var id=dogPhotoId(S.list[n].drive_file_id); if(id) photoFull(id); });
}
var PHOTO_SORT=null;
function photoSortPaint(){
 var S=PHOTO_SORT; if(!S||!S.box) return;
 var n=S.list.length, item=n?S.list[S.i]:null;
 S.box.setAttribute('data-file', item?item.id:'');
 var count=S.box.querySelector('[data-k="sort-count"]');
 if(count) count.textContent=n?((S.i+1)+' of '+n):'No photos left';
 var saving=S.box.querySelector('[data-k="sort-saving"]');
 if(saving){ saving.hidden=!S.saving; saving.textContent=S.saving?(S.saving+' saving'):''; }
 var img=S.box.querySelector('[data-k="sort-pic"]');
 if(img){ img.hidden=!item; if(item){ img.alt=item.name||'Photo';
  if(item._preview) img.src=item._preview;
  else { var drive=dogPhotoId(item.drive_file_id);
   if(drive&&img.getAttribute('data-full')!==drive){ img.setAttribute('data-full',drive); photoFull(drive).then(function(url){ if(url&&PHOTO_SORT&&PHOTO_SORT.list[PHOTO_SORT.i]===item) img.src=url; }); } }
  photoPreloadNeighbours(); } }
 var mainBtn=S.box.querySelector('[data-sort="main"]'); if(mainBtn) mainBtn.disabled=!item||item.id===S.mainId;
 ['keep','remove','edit'].forEach(function(k){ var b=S.box.querySelector('[data-sort="'+k+'"]'); if(b) b.disabled=!item; });
 var undo=S.box.querySelector('[data-sort="undo"]'); if(undo) undo.disabled=!S.stack.length;
}
function photoSortQueue(action, fields){
 var rid=sinkRid(); if(PHOTO_SORT) PHOTO_SORT.saving++; photoSortPaint();
 var p=sinkSend({action:action, fields:fields, request_id:rid}).then(function(j){
  if(PHOTO_SORT) PHOTO_SORT.saving=Math.max(0,PHOTO_SORT.saving-1); photoSortPaint(); return j;
 }, function(){ if(PHOTO_SORT) PHOTO_SORT.saving=Math.max(0,PHOTO_SORT.saving-1); photoSortPaint(); return {ok:false}; });
 return {rid:rid, p:p};
}
function photoSortPutBack(fileId){
 var S=PHOTO_SORT; if(!S||!fileId) return;
 var day=todayLondon(), links=T['BLD-links.csv']||(T['BLD-links.csv']=[]), local='local-back-'+sinkRid();
 links.push({id:local, from_table:'subject', from_id:S.dog, role:'gallery', to_table:'files', to_id:fileId, from_date:day, to_date:'', set_on:day, created_at:new Date().toISOString(), _local:1});
 photoSortQueue('link_add',{from_table:'subject', from_id:S.dog, role:'gallery', to_table:'files', to_id:fileId, from_date:day, source:'App, Put back'}).p.then(function(j){
  if(j&&j.ok&&j.result&&j.result.id){ var row=links.filter(function(l){ return l.id===local; })[0]; if(row) row.id=j.result.id; }
 });
}
function photoSortMove(dir){ var S=PHOTO_SORT; if(!S||!S.list.length) return; var n=S.i+dir; if(n<0||n>=S.list.length) return; S.i=n; photoSortPaint(); }
function photoSortRemove(){
 var S=PHOTO_SORT; if(!S||!S.list.length) return;
 var item=S.list[S.i], links=T['BLD-links.csv']||[], row=links.filter(function(l){ return l.id===item.link_id; })[0], to=galEndDate(row);
 if(row&&!String(row.to_date||'').trim()){ row.to_date=to; row.end_reason=GAL_REMOVED; row._local=1; linkEndKeep(item.link_id, to, GAL_REMOVED); }
 var q=photoSortQueue('link_end',{id:item.link_id, to_date:to, reason:GAL_REMOVED}), e={type:'remove', item:item, index:S.i, q:q, S:S};
 S.stack.push(e);
 S.list.splice(S.i,1); if(S.i>=S.list.length) S.i=Math.max(0,S.list.length-1); photoSortPaint();
 q.p.then(function(j){ if(sortOk(j,e,'Not removed')) return;   /* refused: it comes back (17 Dec 2026) */
  linkEndDrop(item.link_id); var r=sortRow(item.link_id); if(r&&r._local){ r.to_date=r.end_reason=''; delete r._local; }
  var C=sortNow(S.dog); if(!C) return gallerySync(S.dog);
  if(!C.list.some(function(x){ return x.id===item.id; })) C.list.splice(Math.min(e.index,C.list.length),0,item); photoSortPaint(); });
}
/* sort answer: true when saved, kept, or already undone; a refusal is named in the note of the sort open now for that dog.
   A rollback works by id on the link rows as they are now (a read may have replaced them) and never undoes a later choice. */
function sortNow(dog){ return PHOTO_SORT&&PHOTO_SORT.dog===dog?PHOTO_SORT:null; }
function sortRow(id){ return (T['BLD-links.csv']||[]).filter(function(l){ return l.id===id; })[0]; }
function sortOk(j,e,what){ var i=e.S.stack.indexOf(e), C=sortNow(e.S.dog);
 if(j&&((j.ok&&j.result&&j.result.status==='saved')||j.code==='DUPLICATE')) return true;
 var n=C&&C.box&&C.box.querySelector('[data-k="sort-note"]'), name=galPhotoName(e.item?e.item.id:e.to)+(j&&j.message?' ('+j.message+')':'');
 if(j&&j.kept){ if(n) n.textContent='Waiting to send: '+name; return true; }
 if(i<0) return true; e.S.stack.splice(i,1); if(n) n.textContent=what+': '+name; return false; }
function photoSortMain(){
 var S=PHOTO_SORT; if(!S||!S.list.length||S.list[S.i].id===S.mainId) return;
 var item=S.list[S.i], day=todayLondon(), links=T['BLD-links.csv']||(T['BLD-links.csv']=[]), ended=[], prev=S.mainId, local='local-main-'+sinkRid();
 links.forEach(function(l){ if((l.from_table==='subject'||l.from_table==='subjects')&&l.from_id===S.dog&&l.role==='main'&&!String(l.to_date||'').trim()){
  ended.push({id:l.id, to_date:l.to_date||'', end_reason:l.end_reason||''}); var to=galEndDate(l); l.to_date=to; l.end_reason='Replaced as main'; l._local=1; } });
 links.push({id:local, from_table:'subject', from_id:S.dog, role:'main', to_table:'files', to_id:item.id, from_date:day, to_date:'', set_on:day, created_at:new Date().toISOString(), _local:1});
 S.mainId=item.id;
 var q=photoSortQueue('link_add',{from_table:'subject', from_id:S.dog, role:'main', to_table:'files', to_id:item.id, from_date:day, source:'App, Make main'}), e={type:'main', prev:prev, localId:local, ended:ended, q:q, to:item.id, S:S};
 S.stack.push(e); photoSortPaint();
 q.p.then(function(j){ if(sortOk(j,e,'Not made main')) return;
  var L=T['BLD-links.csv']||[], ids=ended.map(function(x){ return x.id; }), i=L.findIndex(function(l){ return l.id===local; });
  var later=L.some(function(l){ return l.role==='main'&&l.from_id===S.dog&&l.id!==local&&ids.indexOf(l.id)<0&&!String(l.to_date||'').trim(); });
  if(i>=0) L.splice(i,1); if(later) return;   /* a later Make main stands */
  ended.forEach(function(x){ var l=sortRow(x.id); if(l&&l._local){ l.to_date=x.to_date; l.end_reason=x.end_reason; delete l._local; } });
  var C=sortNow(S.dog); if(!C) return gallerySync(S.dog); if(C.mainId===item.id) C.mainId=prev; photoSortPaint(); });
}
function photoSortUndo(){
 var S=PHOTO_SORT; if(!S||!S.stack.length) return;
 var a=S.stack.pop();
 if(a.type==='keep') S.i=a.from;
 else if(a.type==='remove'){ S.list.splice(a.index,0,a.item); S.i=a.index; photoSortPutBack(a.item.id); }
 else if(a.type==='main'){
  var links=T['BLD-links.csv']||[], i=links.findIndex(function(l){ return l.id===a.localId; }); if(i>=0) links.splice(i,1);
  a.ended.forEach(function(s){ var l=links.filter(function(x){ return x.id===s.id; })[0]; if(l){ l.to_date=s.to_date; l.end_reason=s.end_reason; } });
  S.mainId=a.prev; hubDrop(a.q.rid);
  if(a.prev) a.q.p.then(function(j){ if(j&&j.ok) photoSortQueue('link_add',{from_table:'subject', from_id:S.dog, role:'main', to_table:'files', to_id:a.prev, from_date:todayLondon(), source:'App, Make main'}); });
 } else if(a.type==='edit'){ a.token.undone=true; if(S.list[a.index]&&S.list[a.index]._editing) S.list[a.index]=a.prev; S.i=a.index; }
 photoSortPaint();
}
function photoSortEditFail(at, old, token){
 var S=PHOTO_SORT; if(!S||token.undone) return;
 if(S.list[at]&&S.list[at]._editing) S.list[at]=old;
 var note=S.box&&S.box.querySelector('[data-k="sort-note"]'); if(note) note.textContent='That edit was not saved. The original photo is still here.';
 photoSortPaint();
}
function photoSortSaveEdit(pic){
 var S=PHOTO_SORT; if(!S||!S.list.length) return;
 var at=S.i, old=S.list[at], token={undone:false}, day=todayLondon();
 S.list[at]=Object.assign({}, old, {_preview:'data:'+pic.mime+';base64,'+pic.b64, _editing:true});
 S.stack.push({type:'edit', index:at, prev:old, token:token});
 if(at<S.list.length-1) S.i=at+1;
 S.saving++; photoSortPaint();
 var links=T['BLD-links.csv']||(T['BLD-links.csv']=[]), files=T['BLD-files.csv']||(T['BLD-files.csv']=[]), done=false;
 function finish(){ if(done) return; done=true; if(PHOTO_SORT) PHOTO_SORT.saving=Math.max(0,PHOTO_SORT.saving-1); photoSortPaint(); }
 sinkSend({action:'file_add', fields:{kind:'photo', mime:pic.mime, data_base64:pic.b64, name:'edited-photo.jpg', taken_on:String(old.taken_on||day).slice(0,10), source:'Edited copy of '+old.id}, request_id:sinkRid()}).then(function(j){
  if(token.undone||!(j&&j.ok&&j.result&&j.result.id)){ if(!token.undone) photoSortEditFail(at, old, token); finish(); return; }
  var nid=j.result.id, drive=j.result.drive_file_id||'';
  if(!files.some(function(x){ return x.id===nid; })) files.push({id:nid, kind:'photo', drive_file_id:drive, mime:pic.mime, name:'edited-photo.jpg', taken_on:old.taken_on||day, set_on:day, created_at:new Date().toISOString()});
  if(PHOTO_SORT&&PHOTO_SORT.list[at]&&PHOTO_SORT.list[at]._editing){ PHOTO_SORT.list[at].id=nid; PHOTO_SORT.list[at].drive_file_id=drive; PHOTO_SORT.list[at]._editing=false; }
  return sinkSend({action:'link_add', fields:{from_table:'subject', from_id:S.dog, role:'gallery', to_table:'files', to_id:nid, from_date:day, source:'App, Edited copy'}, request_id:sinkRid()}).then(function(k){
   if(token.undone||!(k&&k.ok&&k.result&&k.result.status==='saved')){ if(!token.undone) photoSortEditFail(at, old, token); finish(); return; }
   var newLink=k.result.id||'';
   links.push({id:newLink, from_table:'subject', from_id:S.dog, role:'gallery', to_table:'files', to_id:nid, from_date:day, to_date:'', set_on:day, created_at:new Date().toISOString()});
   if(PHOTO_SORT&&PHOTO_SORT.list[at]) PHOTO_SORT.list[at].link_id=newLink;
   if(token.undone){ var back=galEndDate({from_date:day}); return sinkSend({action:'link_end', fields:{id:newLink, to_date:back, reason:GAL_REMOVED}, request_id:sinkRid()}).then(finish, finish); }
   var row=links.filter(function(l){ return l.id===old.link_id; })[0], to=galEndDate(row);
   if(row&&!String(row.to_date||'').trim()){ row.to_date=to; row.end_reason=GAL_EDITED; row._local=1; linkEndKeep(old.link_id, to, GAL_EDITED); }
   return sinkSend({action:'link_end', fields:{id:old.link_id, to_date:to, reason:GAL_EDITED}, request_id:sinkRid()}).then(finish, finish);
  });
 }).then(null, finish);
}
async function photoSortEdit(){
 var S=PHOTO_SORT; if(!S||!S.list.length) return;
 var item=S.list[S.i], img=await photoLoadDrive(dogPhotoId(item.drive_file_id));
 if(!img){ var note=S.box.querySelector('[data-k="sort-note"]'); if(note) note.textContent='The photo could not be opened.'; return; }
 var tour={hasPrev:function(){ return S.i>0; }, hasNext:function(){ return S.i<S.list.length-1; }, file:function(){ return S.list[S.i]; },
  step:function(dir){ var n=S.i+dir; if(n<0||n>=S.list.length) return Promise.resolve(null);
   return photoLoadDrive(dogPhotoId(S.list[n].drive_file_id)).then(function(im){ if(!im) return null; S.i=n; photoSortPaint(); return im; }); }};
 var pic=await photoCrop(img,'',{tour:tour});
 if(!PHOTO_SORT) return;
 if(!pic){ photoSortPaint(); return; }
 if(pic.galleryRemove){ photoSortRemove(); return; }
 if(pic.error){ var n2=S.box.querySelector('[data-k="sort-note"]'); if(n2) n2.textContent=pic.error; return; }
 photoSortSaveEdit(pic);
}
function photoSortClose(){
 var dog=PHOTO_SORT&&PHOTO_SORT.dog, box=PHOTO_SORT&&PHOTO_SORT.box, key=PHOTO_SORT&&PHOTO_SORT.key;
 if(key) document.removeEventListener('keydown', key, true);
 if(box) box.remove(); PHOTO_SORT=null;
 if(dog) gallerySync(dog);
 var again=dog&&galBox(dog); if(again) again.open=true;
}
function photoSortOpen(dog){
 if(PHOTO_SORT) photoSortClose();
 var list=photoGalleryList(dog); if(!list.length) return;
 var ph=dogPhotos(CD._byId[dog]||{id:dog});
 var box=document.createElement('div');
 box.className='psort'; box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','sortT'); box.setAttribute('data-k','photo-sort');
 box.innerHTML='<div class="psort-in"><h3 id="sortT">Sort photos</h3>'
  +'<p class="psort-count" data-k="sort-count"></p><p class="mut" data-k="sort-saving" hidden></p>'
  +'<img class="psort-pic" data-k="sort-pic" alt="">'
  +'<p class="mut" data-k="sort-note" role="status"></p>'
  +'<div class="psort-btns"><button type="button" class="btn yes" data-sort="keep">Keep</button>'
  +'<button type="button" class="btn" data-sort="remove">Remove</button><button type="button" class="btn" data-sort="edit">Edit</button>'
  +'<button type="button" class="btn" data-sort="main">Make main</button><button type="button" class="btn" data-sort="undo">Undo last</button>'
  +'<button type="button" class="btn" data-sort="done">Done</button></div></div>';
 document.body.appendChild(box);
 PHOTO_SORT={dog:dog, list:list.slice(), i:0, mainId:ph.main&&ph.main.id||'', stack:[], saving:0, box:box};
 function key(e){ if(!PHOTO_SORT||document.querySelector('.pcrop')) return;
  if(e.target&&(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA')) return;
  if(e.key==='Escape'){ e.preventDefault(); photoSortClose(); }
  else if(e.key==='ArrowRight'){ e.preventDefault(); photoSortMove(1); }
  else if(e.key==='ArrowLeft'){ e.preventDefault(); photoSortMove(-1); } }
 PHOTO_SORT.key=key; document.addEventListener('keydown', key, true);
 box.addEventListener('click', function(e){ var b=e.target&&e.target.closest?e.target.closest('[data-sort]'):null; if(!b||b.disabled) return;
  var act=b.getAttribute('data-sort');
  if(act==='done') photoSortClose();
  else if(act==='keep'){ var from=PHOTO_SORT.i; photoSortMove(1); if(PHOTO_SORT&&PHOTO_SORT.i!==from) PHOTO_SORT.stack.push({type:'keep', from:from}); photoSortPaint(); }
  else if(act==='remove') photoSortRemove();
  else if(act==='main') photoSortMain();
  else if(act==='undo') photoSortUndo();
  else if(act==='edit') photoSortEdit(); });
 var pic=box.querySelector('[data-k="sort-pic"]'), sx=0, sy=0, down=false;
 pic.addEventListener('pointerdown', function(e){ sx=e.clientX; sy=e.clientY; down=true; });
 pic.addEventListener('pointerup', function(e){ if(!down) return; down=false; var dx=e.clientX-sx, dy=e.clientY-sy; if(Math.abs(dx)<48||Math.abs(dx)<Math.abs(dy)) return; photoSortMove(dx<0?1:-1); });
 photoSortPaint(); var keep=box.querySelector('[data-sort="keep"]'); if(keep) keep.focus();
}
/* Called for every settled answer (saved, already there, already ended or refused), not only a saved one (17 Dec Bugbot).
   Each saved link end is applied to this page's copy too; once all are saved the card change goes, and a card change that is
   itself only kept waits the same way (o.clear: nothing more to send, the cell clears when it is saved). */
function cardAfterDelivered(rid,j){ var m=cardAfter(), hit=false;
 Object.keys(m).forEach(function(dog){ var o=m[dog], i=(o.rids||[]).indexOf(rid); if(i<0) return; hit=true;
  if(saveState(j)!=='saved'){ delete m[dog]; gallerySay(dog,'Not taken off the card: '+notSavedMsg(j||{}).replace(/^Not saved: /,'')); return; }
  var e=(o.ends||{})[rid], l=e&&(T['BLD-links.csv']||[]).filter(function(x){ return x.id===e.id; })[0];
  if(l){ l.to_date=e.to; l.end_reason=GAL_REMOVED; l._local=1; linkEndKeep(l.id,e.to,GAL_REMOVED); }
  o.rids.splice(i,1); if(o.rids.length) return; delete m[dog];
  var d=CD._byId&&CD._byId[dog];
  if(d&&dogPhotoId(d.photo)===o.drive) (o.clear?Promise.resolve(j):sinkAct('dog_photo',{subject_id:dog,remove:'yes'})).then(function(k){ cardCleared(dog,o.drive,k); }); });
 if(hit) try{ localStorage.setItem(CARD_AFTER,JSON.stringify(m)); }catch(e){} }
function cardCleared(dog,drive,k){ var st=saveState(k), d=CD._byId&&CD._byId[dog];
 if(st==='kept'&&k.requestId){ cardAfter(dog,{rids:[k.requestId],drive:drive,clear:1}); return; }
 if(st!=='saved'){ gallerySay(dog,'Not taken off the card: '+notSavedMsg(k||{}).replace(/^Not saved: /,'')); return; }
 if(d) d.photo=''; var sub=(T['BLD-subject.csv']||[]).filter(function(x){ return x.id===dog; })[0]; if(sub) sub.photo='';
 drawDogs(); if(galBox(dog)) gallerySync(dog); }
