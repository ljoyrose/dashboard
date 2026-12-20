/*!
 * BLDTempAmend - the Round's Amend form for a saved temperature (owner only), loaded the first time Amend is selected
 * (17 Dec 2026, moved out of index.html). BLDTempAmend(msgEl, areaId, slot, th, have, date). It uses the page's own helpers
 * (temp1dp, sinkSend, ROUND, keptRow, showSave and the rest) by name. Why is optional; quick reasons fill it; a refusal
 * is shown at the button with the Why box marked; a saved amendment says what changed ("Amended: max 19.0 \u2192 19.3 at 11:20").
 * 19 Dec 2026 (owner, "go as recommended"): only the save script's "saved" closes the form to ✓ Saved, what changed, the reason,
 * any photo_note, then Amend again; kept on the device or refused leaves it open. Cancel closes it with nothing sent. The form's
 * own styles live here, not in index.html.
 */
/* global TOVER, tempCorrectOffer, d1, temp1dp, sinkSend, sinkRid, isoAt, roundThermos, tSlotKey, roundKey, ROUND, keptRow, showSave, hhmmNow, roundRefresh, sinkMsg */
var TC_CSS='@media screen{.tcorr-form{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;width:100%;max-width:32em;margin-top:4px}'
 +'.tcorr-form>label{display:flex;flex-direction:column;gap:2px;min-width:0}.tcorr-form input{width:100%;max-width:8.5em;min-width:0;box-sizing:border-box;min-height:var(--house-btn)}'
 +'.tcorr-form .tc-why{max-width:none}.tcorr-form>.tc-note{min-height:1.4em;color:var(--ljr-2);font-weight:600}.tcorr-form>.tc-ref,.tcorr-form>.tc-note,.tcorr-form>.tc-pick,.tcorr-form>.tc-why-l,.tcorr-form>.tc-msg,.tcorr-form>.tc-acts{grid-column:1/-1}.tc-acts{display:flex;flex-wrap:wrap;gap:8px}'
 +'.tc-done{display:flex;flex-direction:column;align-items:flex-start;gap:4px}.tmp>.tmsg-amend+.tphoto{grid-column:1/-1;justify-self:start}}';
window.BLDTempAmend = function (msgEl,areaId,slot,th,have,date){
 if(!document.getElementById('tcCss')){ var st=document.createElement('style'); st.id='tcCss'; st.textContent=TC_CSS; document.head.appendChild(st); }
 var was=Array.prototype.slice.call(msgEl.childNodes);   /* the line as it was, for Cancel */
 var box=document.createElement('span'); box.className='tcorr-form'; msgEl.classList.add('tmsg-amend');
 var mk=function(cls,label,val){ var i=document.createElement('input'); i.className=cls; i.setAttribute('aria-label',label); i.value=val==null?'':String(val); if(cls!=='tc-why'){ i.inputMode='decimal'; i.size=5; } return i; };
 var multi=roundThermos(areaId,date).length>1, tk=roundKey(date,areaId)+'__'+slot+(multi?'@'+th:''), ov=Object.assign({},TOVER[tk]||{});   /* a number typed over the saved reading opens here (owner 19 Dec 2026) */
 ['min','max'].forEach(function(w){ var b=document.querySelector('.t'+w+'[data-area="'+areaId+'"][data-slot="'+slot+'"]'+(multi&&th?'[data-th="'+th+'"]':'')), f=b&&b===document.activeElement, v=f&&String(b.value).trim(), hv=String(have[w]==null?'':have[w]).trim(); if(v&&(hv===''||+v!==+hv)) ov[w]=v; else if(f&&b._typed){ delete ov[w]; if(TOVER[tk]) delete TOVER[tk][w]; } });   /* still in the box, not yet left */
 var mn=mk('tc-min','Amended lowest',d1(ov.min!=null?ov.min:have.min)), mx=mk('tc-max','Amended highest',d1(ov.max!=null?ov.max:have.max)), why=mk('tc-why','Why it is wrong','');
 var ref=document.createElement('span'); ref.className='mut tc-ref'; ref.textContent='On record: '+(have.min||'?')+'\u2013'+(have.max||'?');
 why.placeholder='Why it is wrong';
 var go=document.createElement('button'); go.type='button'; go.className='btn tc-send'; go.textContent='Send amendment';
 var no=document.createElement('button'); no.type='button'; no.className='btn tc-cancel'; no.textContent='Cancel';
 var acts=document.createElement('span'); acts.className='tc-acts'; acts.appendChild(go); acts.appendChild(no);
 no.addEventListener('click',function(){ var kept=go.disabled&&out.textContent; msgEl.textContent=''; was.forEach(function(n){ msgEl.appendChild(n); }); msgEl.classList.remove('tmsg-amend');
  if(kept){ var k=document.createElement('span'); k.className='tc-msg'; showSave(k,'Amendment: '+out.textContent); msgEl.append(' ',k); } });
 var out=document.createElement('span'); out.className='tc-msg'; out.setAttribute('role','status');
 var note=document.createElement('span'); note.className='tc-note'; note.setAttribute('role','alert');   /* refusals here, under Min and Max: a line kept for them (rule 9) */
 var lab=function(text,inp,cls){ var l=document.createElement('label'); if(cls) l.className=cls; var t=document.createElement('span'); t.className='mut'; t.textContent=text; l.appendChild(t); l.appendChild(inp); return l; };
 var pick=document.createElement('select'); pick.className='cb tc-pick'; pick.setAttribute('aria-label','Reason');   /* optional quick reasons (17 Dec 2026) */
 pick.innerHTML='<option value="">Reason (optional)</option><option>Typing error</option><option>Saved before I finished typing</option><option>Misread the thermometer</option><option value="o">Other (type why)</option>';
 pick.addEventListener('change',function(){ why.value=pick.value=='o'?'':pick.value; if(pick.value=='o') why.focus(); });
 [ref,lab('New min \u00b0C',mn),lab('New max \u00b0C',mx),note,pick,lab('Why',why,'tc-why-l'),acts,out].forEach(function(x){ box.appendChild(x); box.appendChild(document.createTextNode(' ')); });
 msgEl.textContent=''; msgEl.appendChild(box); mn.focus();
 go.addEventListener('click',async function(){
  var a=temp1dp(mn.value), z=temp1dp(mx.value), reason=why.value.trim();
  mn.classList.remove('bad'); mx.classList.remove('bad'); note.textContent='';   /* refused here: loud, at the box to change (owner 19 Dec 2026, live: max under min went unseen) */
  if(!a.ok||!z.ok||a.val===''||z.val===''){ note.textContent='Type both temperatures, 1 decimal place, e.g. 18.5'; var nb=!a.ok||a.val===''?mn:mx; nb.classList.add('bad'); nb.focus(); return; }
  if(window.BLDTempPair&&window.BLDTempPair.swapped(a.val,z.val)){ note.textContent=window.BLDTempPair.message; mx.classList.add('bad'); mx.focus(); return; }
  go.disabled=true; no.disabled=true; why.classList.remove('bad'); out.textContent='sending\u2026';   /* Why is optional (the owner 17 Dec 2026): nothing is refused here for it */
  var f={area_id:areaId,min_c:a.val,max_c:z.val,period_start:isoAt(date,slot==='am'?'00':'12')}; if(th) f.thermometer_id=th;
  var r=await sinkSend({table:'area_reading',action:'correct',corrects_id:have.id,reason:reason,fields:f,request_id:sinkRid()});
  if(r.ok&&r.result&&r.result.status==='saved'){   /* the owner's own correction saves direct (owner 29 Nov 2026): replace it in place */
   var multi=roundThermos(areaId,date).length>1, sk=tSlotKey(slot,th,multi), k=roundKey(date,areaId), thSel=multi&&th?'[data-th="'+th+'"]':'';
   var cur=ROUND[k]||(ROUND[k]={areaId:areaId,date:date,access:''}), nv={min:a.val,max:z.val,at:r.result.at||new Date().toISOString(),id:r.result.id||''};
   cur['t_'+slot]=nv; if(multi) cur[sk]=nv; delete TOVER[tk];
   keptRow(areaId,f.period_start,th?{min_c:a.val,max_c:z.val,thermometer_id:th,corrects_id:have.id}:{min_c:a.val,max_c:z.val,corrects_id:have.id},r);
   Array.prototype.forEach.call(document.querySelectorAll('.tmin[data-area="'+areaId+'"][data-slot="'+slot+'"]'+thSel),function(b){ b.value=a.val; });
   Array.prototype.forEach.call(document.querySelectorAll('.tmax[data-area="'+areaId+'"][data-slot="'+slot+'"]'+thSel),function(b){ b.value=z.val; });
   var ch=[['min',have.min,a.val],['max',have.max,z.val]].filter(function(x){ return +x[1]!==+x[2]; }).map(function(x){ return x[0]+' '+x[1]+' \u2192 '+x[2]; });
   var done=document.createElement('span'); done.className='tc-done'; msgEl.textContent=''; msgEl.appendChild(done);
   var line=function(text,cls){ var p=document.createElement('span'); if(cls) p.className=cls; if(cls) p.textContent=text; else showSave(p,text); done.appendChild(p); };
   line('Saved');
   line('Amended: '+(ch.join(', ')||'same numbers')+' at '+hhmmNow()+(reason?' \u00b7 '+reason:''),'mut tc-hist');
   if(r.result.photo_note) line(r.result.photo_note,'mut tc-pnote');   /* the save script says when the photo stayed with the original */
   tempCorrectOffer(msgEl,areaId,slot,th,{id:nv.id,min:a.val,max:z.val},date); roundRefresh(date); return;
  }
  showSave(out,sinkMsg(r));
  if(r.kept) no.disabled=false;   /* kept: Cancel may close */
  if(!(r.ok||r.kept)){ go.disabled=false; no.disabled=false; if(r.fields&&r.fields.reason){ why.classList.add('bad'); why.focus(); } }   /* refused: loud, at the field */
 });
};
