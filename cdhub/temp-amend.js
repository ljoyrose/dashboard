/*!
 * BLDTempAmend - the Round's Amend form for a saved temperature (owner only), loaded the first time Amend is selected
 * (17 Dec 2026, moved out of index.html). BLDTempAmend(msgEl, areaId, slot, th, have, date). It uses the page's own helpers
 * (temp1dp, sinkSend, ROUND, keptRow, showSave and the rest) by name. Why is optional; quick reasons fill it; a refusal
 * is shown at the button with the Why box marked; a saved amendment says what changed ("Amended: max 19.0 \u2192 19.3 at 11:20").
 */
/* global d1, temp1dp, sinkSend, sinkRid, isoAt, roundThermos, tSlotKey, roundKey, ROUND, keptRow, showSave, hhmmNow, roundRefresh, sinkMsg */
window.BLDTempAmend = function (msgEl,areaId,slot,th,have,date){
 var box=document.createElement('span'); box.className='tcorr-form'; msgEl.classList.add('tmsg-amend');
 var mk=function(cls,label,val){ var i=document.createElement('input'); i.className=cls; i.setAttribute('aria-label',label); i.value=val==null?'':String(val); if(cls!=='tc-why'){ i.inputMode='decimal'; i.size=5; } return i; };
 var mn=mk('tc-min','Amended lowest',d1(have.min)), mx=mk('tc-max','Amended highest',d1(have.max)), why=mk('tc-why','Why it is wrong','');
 why.placeholder='Why it is wrong';
 var go=document.createElement('button'); go.type='button'; go.className='btn tc-send'; go.textContent='Send amendment';
 var out=document.createElement('span'); out.className='tc-msg'; out.setAttribute('role','status');
 var lab=function(text,inp,cls){ var l=document.createElement('label'); if(cls) l.className=cls; var t=document.createElement('span'); t.className='mut'; t.textContent=text; l.appendChild(t); l.appendChild(inp); return l; };
 var pick=document.createElement('select'); pick.className='cb tc-pick'; pick.setAttribute('aria-label','Reason');   /* optional quick reasons (17 Dec 2026) */
 pick.innerHTML='<option value="">Reason (optional)</option><option>Typing error</option><option>Saved before I finished typing</option><option>Misread the thermometer</option><option value="o">Other (type why)</option>';
 pick.addEventListener('change',function(){ why.value=pick.value=='o'?'':pick.value; if(pick.value=='o') why.focus(); });
 [lab('Min',mn),lab('Max',mx),pick,lab('Why',why,'tc-why-l'),go,out].forEach(function(x){ box.appendChild(x); box.appendChild(document.createTextNode(' ')); });
 msgEl.textContent=''; msgEl.appendChild(box); mn.focus();
 go.addEventListener('click',async function(){
  var a=temp1dp(mn.value), z=temp1dp(mx.value), reason=why.value.trim();
  if(!a.ok||!z.ok||a.val===''||z.val===''){ out.textContent='Type both temperatures, 1 decimal place, e.g. 18.5'; return; }
  if(window.BLDTempPair&&window.BLDTempPair.swapped(a.val,z.val)){ out.textContent=window.BLDTempPair.message; return; }
  go.disabled=true; why.classList.remove('bad'); out.textContent='sending\u2026';   /* Why is optional (the owner 17 Dec 2026): nothing is refused here for it */
  var f={area_id:areaId,min_c:a.val,max_c:z.val,period_start:isoAt(date,slot==='am'?'00':'12')}; if(th) f.thermometer_id=th;
  var r=await sinkSend({table:'area_reading',action:'correct',corrects_id:have.id,reason:reason,fields:f,request_id:sinkRid()});
  if(r.ok&&r.result&&r.result.status==='saved'){   /* the owner's own correction saves direct (owner 29 Nov 2026): replace it in place */
   var multi=roundThermos(areaId,date).length>1, sk=tSlotKey(slot,th,multi), k=roundKey(date,areaId), thSel=multi&&th?'[data-th="'+th+'"]':'';
   var cur=ROUND[k]||(ROUND[k]={areaId:areaId,date:date,access:''}), nv={min:a.val,max:z.val,at:r.result.at||new Date().toISOString(),id:r.result.id||''};
   cur['t_'+slot]=nv; if(multi) cur[sk]=nv;
   keptRow(areaId,f.period_start,th?{min_c:a.val,max_c:z.val,thermometer_id:th,corrects_id:have.id}:{min_c:a.val,max_c:z.val,corrects_id:have.id},r);
   Array.prototype.forEach.call(document.querySelectorAll('.tmin[data-area="'+areaId+'"][data-slot="'+slot+'"]'+thSel),function(b){ b.value=a.val; });
   Array.prototype.forEach.call(document.querySelectorAll('.tmax[data-area="'+areaId+'"][data-slot="'+slot+'"]'+thSel),function(b){ b.value=z.val; });
   var ch=[['min',have.min,a.val],['max',have.max,z.val]].filter(function(x){ return +x[1]!==+x[2]; }).map(function(x){ return x[0]+' '+x[1]+' \u2192 '+x[2]; });
   showSave(out,'Amended: '+(ch.join(', ')||'same numbers')+' at '+hhmmNow()); roundRefresh(date); return;
  }
  showSave(out,sinkMsg(r));
  if(!(r.ok||r.kept)){ go.disabled=false; if(r.fields&&r.fields.reason){ why.classList.add('bad'); why.focus(); } }   /* refused: loud, at the field */
 });
};
