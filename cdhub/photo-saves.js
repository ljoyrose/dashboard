/*!
 * Photo saves loaded on first use (17 Dec 2026): Remove selected in a dog's Photos. Uses the hub page's own helpers and
 * copy of the rows (T, sinkSend, saveState, linkEndKeep, clearCardPhoto, gallerySync). No names in here.
 * Removed only when the save script said so (the owner 17 Dec 2026); a refused one comes back, named; a card change is
 * confirmed step by step (clearCardPhoto) and said as it stands: removed, waiting to send, or not taken off the card.
 */
/* exported galleryBulkRemove, galPhotoName, cardAfterDelivered, cardCleared */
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
