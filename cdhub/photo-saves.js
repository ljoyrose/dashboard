/*!
 * Photo saves loaded on first use (17 Dec 2026): Remove selected in a dog's Photos. Uses the hub page's own helpers and
 * copy of the rows (T, sinkSend, saveState, linkEndKeep, clearCardPhoto, gallerySync). No names in here.
 * Removed only when the save script said so (the owner 17 Dec 2026); a refused one comes back, named; a card change is
 * confirmed step by step (clearCardPhoto) and said as it stands: removed, waiting to send, or not taken off the card.
 */
/* exported galleryBulkRemove, galPhotoName */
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
