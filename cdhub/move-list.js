/* Move list (lazy; index.html loads it 3 s after the page, or on the first tap on Move…, Place, Undo or a room choice).
   Kept at install (sw.js SHELL), so a move list opens with no signal. Holds the room list with free places, Off-site, the
   save of a move, the "Moved to X HH:MM" line with Undo for 10 s, and the taps on them (BLDMoveList.click). The hub's globals
   (esc, CD, T, ROUND, sinkPost, sinkMsg, MOVE_NOTE, dogMoveChip, go, …) are used at call time. MOVE_NOTE stays declared in
   index.html, as the dog card reads it. */
function spaceCabins(fromId, dogId, date){
 date=date||CD._roundDate||todayISO();
 var add=dogFact(dogId), cap=T['BLD-area_capacity.csv']||[], out=[];
 liveCabins(date).forEach(function(a){
  if(a.id===fromId) return;
  var acc=(ROUND[roundKey(date,a.id)]||{}).access||accessOf(a.id);
  if(!acc) return;
  var dogs=roomDogs(inCabin(a.id,date).filter(function(id){ return id!==dogId; }),date);
  var fp=BLDCapacity.freePlaces({areaId:a.id,access:acc,capacity:cap,dogs:dogs,add:add,date:date});
  if(fp.ok&&fp.free>=1) out.push({area:a,free:fp.free,size:fp.size});
 });
 out.sort(function(a,b){ return b.free-a.free||String(a.area.code).localeCompare(String(b.area.code),'en',{numeric:true}); });
 return out;
}
function movePickerHtml(fromId, dogId){
 var d=CD._byId[dogId], rooms=spaceCabins(fromId,dogId), size=d&&d.sizeWord?d.sizeWord:'dog';
 /* Heading: tapping a dog's name opens this list; without a label it read as a stray section (the owner 30 Nov) */
 var head='<p class="movehead"><b>Move '+esc((d&&d.name)||dogId)+' to:</b>'
  +(d?' <a class="cb" href="#/dogs/'+esc(dogId)+'" data-move-card="'+esc(dogId)+'">Open '+esc(shownDogName(d)||'the '+dogWord(1))+'\u2019s card</a>':'')+'</p>';   /* the dog's card one tap away (1 Dec 2026, no dead ends) */
 /* Off-site: a new occupancy_out row, as on the staff page; only for a dog that is in a cabin now */
 var offBtn=d&&d.room&&!d.off?'<button type="button" class="cb" data-move-off="'+esc(dogId)+'">Off-site</button>':'';
 if(!rooms.length) return '<div class="movepick" data-move-panel>'+head+'<p class="mut">No cabin has space</p>'+offBtn+'<button type="button" class="cb" data-move-cancel>Close</button><span class="mut" data-move-msg></span></div>';
 return '<div class="movepick" data-move-panel>'+head+rooms.map(function(x){
  return '<button type="button" class="mopt" data-move-to="'+esc(x.area.id)+'" data-move-dog="'+esc(dogId)+'">'
   +esc(x.area.code)+': '+x.free+' '+esc(x.size||size)+' free</button>';
 }).join('')+offBtn+'<button type="button" class="cb" data-move-cancel>Close</button><span class="mut" data-move-msg></span></div>';
}
function overPickerHtml(fromId){
 var date=CD._roundDate||todayISO(), who=inCabin(fromId,date);
 if(!who.length) return '<div class="movepick" data-move-panel><p class="mut">empty</p><button type="button" class="cb" data-move-cancel>Close</button></div>';
 return '<div class="movepick" data-move-panel>'+who.map(function(sid){ return dogMoveChip(CD._byId[sid],fromId,sid); }).join(' ')
  +'<button type="button" class="cb" data-move-cancel>Close</button></div>';
}
function moveHost(fromId, near){
 var h=document.querySelector('[data-move-host="'+fromId+'"]');
 if(h) return h;
 var wrap=near&&near.closest? (near.closest('.card')||near.parentNode):null;
 if(!wrap) return null;
 var el=document.createElement('div'); el.setAttribute('data-move-host',fromId); wrap.appendChild(el); return el;
}
function openMovePicker(fromId, dogId, near){
 var h=moveHost(fromId,near); if(!h) return;
 /* One move list open at a time: opening one closes any other room's list */
 Array.prototype.forEach.call(document.querySelectorAll('[data-move-host]'),function(o){ if(o!==h&&o.querySelector('[data-move-panel]')) o.innerHTML=''; });
 h.innerHTML=movePickerHtml(fromId,dogId);
}
function openOverMove(fromId, near){
 var h=moveHost(fromId,near); if(!h) return;
 h.innerHTML=overPickerHtml(fromId);
}


function movePage(){ return location.hash.replace(/^#\//,'').split(/[/?]/)[0]||'areas'; }
/* a move waiting (approval, or kept to send later) keeps its line on every redraw; a page other than its own (q) or the one
   last shown (seen) ends it */
function moveNote(pg){ var n=MOVE_NOTE; if(!n) return; var p=typeof pg==='string'?pg:movePage();
 if(n.q){ if(p!==n.q&&p!==n.seen){ MOVE_NOTE=null; return; } n.seen=p; }
 var live=n.from&&Date.now()-n.at<1e4, h=document.querySelector('[data-move-host="'+CSS.escape(n.host)+'"]');
 if(!live&&!n.q) MOVE_NOTE=null;
 var u=live?' <button type="button" class="cb" data-move-undo>Undo</button>':'';
 var card=h&&h.closest('[data-room]'), rs=card&&card.querySelector('[data-awst="'+CSS.escape(n.dog)+'"]');   /* still in that room (Areas): its own reserved line, so no row moves */
 if(rs){ rs.innerHTML='<span data-move-note>'+saveHtml(n.text)+u+'</span>'; if(!h.querySelector('[data-move-panel]')) h.innerHTML=''; }
 else if(h&&!h.querySelector('[data-move-panel]')) h.innerHTML='<p class="mut" data-move-note role="status">'+saveHtml(n.text)+u+'</p>';
 else if(!h){ var c=document.querySelector('.dc[data-dog="'+CSS.escape(n.dog)+'"] [data-k="moved"]'); if(c) c.innerHTML=saveHtml(n.text)+u; }
 if(live) setTimeout(moveNote,n.at+10050-Date.now()); }
/* undo: the move back has no Undo of its own. Answers 'saved', 'sent' (waiting or kept) or '' (not sent) */
async function applyDogMove(dogId, toId, msgEl, undo){
 if(!toId) return '';
 var d=CD._byId[dogId], from=(d&&!d.off&&d.area_id)||'', pg0=movePage();   /* the page the move started on */
 tSay(msgEl,SAVING_MSG);
 var r=await sinkPost('occupancy',{subject_id:dogId,area_id:toId}), said=sinkMsg(r,'move');
 if(!sinkQueued(r,'saved')){ if(msgEl) showSave(msgEl,said); if(moveWaits(r)){ moveWaiting(dogId,msgEl,from,said,pg0); return 'sent'; } return ''; }   /* the list closes: no second tap */
 var a=(CD.allAreas||CD.areas||[]).filter(function(x){ return x.id===toId; })[0];
 said='Moved to '+(a?a.code:toId)+' '+clockNow();
 if(d){ d.area_id=toId; d.room=toId; d.where=a?a.code:toId; d.off=''; }
 var date=CD._roundDate||todayISO(), occ=T['BLD-occupancy.csv']||(T['BLD-occupancy.csv']=[]), prev=window.BLDOccupancy&&BLDOccupancy.latestRow?BLDOccupancy.latestRow(occ,dogId):null;
 occ.push({id:r.result.id||'',subject_id:dogId,area_id:toId,moved_in:date,moved_out:'',classification:(prev&&prev.classification)||'',off_site_kind:''});   /* rooms list dogs from these rows: shown in its new room at once, as The round does */ k=roundKey(date,toId), cur=ROUND[k]||(ROUND[k]={areaId:toId,date:date,access:''});
 cur.subjects=(cur.subjects||[]).filter(function(x){ return x!==dogId; }).concat([dogId]);
 Object.keys(ROUND).forEach(function(kk){ var o=ROUND[kk]; if(o!==cur&&o.date===date&&o.subjects) o.subjects=o.subjects.filter(function(x){ return x!==dogId; }); });
 var page=movePage();
 if(page==='round') CD._roundMsg={area:toId,text:said};
 CD._moved={id:dogId,text:said};   /* the dog card shows the tick after it redraws */
 var mh=msgEl&&msgEl.closest('[data-move-host]');
 MOVE_NOTE={dog:dogId,host:mh?mh.getAttribute('data-move-host'):from,from:undo?'':from,text:said,at:Date.now()};   /* where it was tapped; an Undo itself has no Undo */
 go(page==='dogs'?'dogs':(page==='round'?'round':'areas'), false);
 return 'saved';
}
/* sent for approval, or kept to send later: either way it goes, so the list closes and the line stays */
function moveWaits(r){ return sinkQueued(r)||!!(r&&r.kept); }
/* pg: the page the move started on, so a page opened during the save does not end its line; the next page change after it does */
function moveWaiting(dogId,msgEl,from,said,pg){ var ph=msgEl&&msgEl.closest('[data-move-host]'); if(ph) ph.innerHTML='';
 CD._moved={id:dogId,text:said}; MOVE_NOTE={dog:dogId,host:ph?ph.getAttribute('data-move-host'):from,text:said,q:pg,seen:movePage()}; moveNote(); }
async function applyDogOff(dogId, msgEl){
 var dd=CD._byId[dogId], from=(dd&&dd.area_id)||'', pg0=movePage();
 tSay(msgEl,SAVING_MSG);
 var r=await sinkPost('occupancy_out',{subject_id:dogId,off_site_kind:'temporary'});
 var said=sinkMsg(r,'move'); if(msgEl) showSave(msgEl,said);
 if(!(r.ok&&r.result&&r.result.status==='saved')){
  var waits=sinkQueued(r)&&typeof presWait==='function'&&actingState()==='owner';
  if(waits) presWait('occupancy_out',{subject_id:dogId,area_id:'',off_site_kind:'temporary',moved_in:CD._roundDate||todayISO()});
  if(moveWaits(r)) moveWaiting(dogId,msgEl,from,said,pg0);
  if(waits){ var pw=movePage(); go(pw==='dogs'?'dogs':(pw==='round'?'round':'areas'), false); }   /* off its room at once */
  return; }
 CD._moved={id:dogId,text:sinkMsg(r,'move')}; MOVE_NOTE={dog:dogId,host:from,from:from,text:CD._moved.text,at:Date.now()};
 var d=CD._byId[dogId], date=CD._roundDate||todayISO();
 if(d){ d.area_id=''; d.room=''; d.off='temporary'; d.where='off site \u2014 temporary'; }
 (T['BLD-occupancy.csv']||(T['BLD-occupancy.csv']=[])).push({id:r.result.id||'',subject_id:dogId,area_id:'',moved_in:date,moved_out:'',off_site_kind:'temporary'});   /* leaves its room at once */
 Object.keys(ROUND).forEach(function(kk){ var o=ROUND[kk]; if(o.date===date&&o.subjects) o.subjects=o.subjects.filter(function(x){ return x!==dogId; }); });
 var page=movePage();
 go(page==='dogs'?'dogs':(page==='round'?'round':'areas'), false);
}

var BLDMoveList = {
 click: function (t) {
   if(t.hasAttribute('data-move-undo')){ var n=MOVE_NOTE; MOVE_NOTE=null; if(n&&n.from){ var um=t.parentNode; t.remove();
     /* not sent (no answer kept): Undo comes back for the rest of its 10 seconds */
     applyDogMove(n.dog,n.from,um,true).then(function(s){ if(!s&&!MOVE_NOTE&&Date.now()-n.at<1e4){ MOVE_NOTE=n; if(um&&um.isConnected&&!um.querySelector('[data-move-undo]')) um.insertAdjacentHTML('beforeend',' <button type="button" class="cb" data-move-undo>Undo</button>'); } }); } return; }
   if(t.hasAttribute('data-move-cancel')){
    var h=t.closest('[data-move-host]'); if(h) h.innerHTML='';
    else if(t.closest('[data-move-panel]')&&t.closest('[data-move-panel]').parentNode) t.closest('[data-move-panel]').parentNode.innerHTML='';
    return;
   }
   if(t.hasAttribute('data-over-move')){ openOverMove(t.getAttribute('data-over-move'), t); return; }
   if(t.hasAttribute('data-move-to')){ var msg=t.parentNode&&t.parentNode.querySelector('[data-move-msg]'); applyDogMove(t.getAttribute('data-move-dog'), t.getAttribute('data-move-to'), msg); return; }
   if(t.hasAttribute('data-move-off')){ applyDogOff(t.getAttribute('data-move-off'), t.parentNode&&t.parentNode.querySelector('[data-move-msg]')); return; }
   if(t.hasAttribute('data-cabin-move')){ var did=t.getAttribute('data-cabin-move'), d=CD._byId[did]; openMovePicker((d&&d.area_id)||'', did, t); return; }
   if(t.hasAttribute('data-move-dog')){ openMovePicker(t.getAttribute('data-from')||'', t.getAttribute('data-move-dog'), t); return; }
 }
};
