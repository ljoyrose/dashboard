/* CD Hub: the dog card's diet (feeding PR 1b, owner approved 3 Dec 2026). One BLD-diet row per change: food, grams per
   meal, meals a day, a note and the date it starts. Set from the dog card's Amend; the card shows one line
   "Food: X · Ng × M". A change is a new row from its date (history kept); Remove is a new row with end_reason (hidden,
   kept). Meals a day starts from the owner's feeding-by-age rule (job.times_per_day.feeding.by_age); the grams hint from
   feed.g_per_kg.* rule rows, only when the dog has a weight. BLDDiet (staff/lib/diet.js) works it out.
   LOADS ON DEMAND (OV13, 4 Dec 2026: nothing may slow the app). This file, staff/lib/diet.js and BLD-diet.csv are fetched
   the first time a dog card needs them (index.html dietNeed), never on first open. It uses the hub's own helpers
   (esc, todayLondon, sinkSend, showSave, CD ...) and keeps the rows in DIET.rows. */
function dietNow(d){ var D=window.BLDDiet; return D?D.current(DIET.rows||[],d.id,todayLondon()):null; }
function dietCardLine(d){ var x=dietNow(d); return x?'<div class="meta" data-k="diet"><span>'+esc(BLDDiet.line(x))+'</span></div>':'<div class="meta" data-k="diet-room" aria-hidden="true"><span>\u00a0</span></div>'; }
function dietMeals(d){ var cur=dietNow(d); if(cur&&+cur.meals>0) return +cur.meals;
 try{ return window.BLDDue?BLDDue.timesPerDay(T['BLD-breeding_rule.csv']||[],'feeding',todayLondon(),{births:[d.dob||'']}):1; }catch(e){ return 1; } }
function dietHint(d,meals){ var D=window.BLDDiet, w=d.weights&&d.weights.length?d.weights[d.weights.length-1]:null; if(!D||!w) return '';
 var s=D.suggest(T['BLD-breeding_rule.csv']||[],todayLondon(),w.kg,meals); if(!s) return '';
 return 'Suggested '+s.mealLow+'–'+s.mealHigh+'g a meal ('+s.dayLow+'–'+s.dayHigh+'g a day: '+s.band.low+'–'+s.band.high+'g per kg, '+w.kg+' kg on '+dmyShort(w.on)+')'; }
/* SWITCH (OV13, 4 Dec 2026: no dead-end button). The Save/Remove form shows only while the save script's status
   (?status=1) says TABLE_ON_diet is on. Off, unknown or not reachable: Amend shows the Food line read-only, no button.
   While the status is being asked, the slot waits and is filled in when the answer lands. */
function dietSaveOn(){ return switchOn('TABLE_ON_diet')===true&&!sinkTableOff('diet'); }
var dietAsking=null;   /* one ask at a time; once answered, an unknown status counts as off (no loop) */
function dietForm(d){
 if(switchOn('TABLE_ON_diet')===null&&dietAsking!=='done'){
  if(!dietAsking) dietAsking=Promise.resolve(SINK_RE.test(sinkGet(SINK_URL_KEY))||saveUrlLoad()).then(function(){ return SINK_RE.test(sinkGet(SINK_URL_KEY))?sinkSwitches():null; })
   .catch(function(){}).then(function(){ dietAsking='done'; document.querySelectorAll('[data-diet-ask]').forEach(function(el){ var x=CD._byId[el.getAttribute('data-diet-ask')]; if(x) el.outerHTML=dietForm(x); }); });
  return '<p class="mut" data-diet-ask="'+esc(d.id)+'">Diet: checking\u2026</p>'; }
 if(dietAsking==='done'&&switchOn('TABLE_ON_diet')===null) dietAsking=null;   /* the 5-minute answer ran out: ask again next time */
 if(!dietSaveOn()){ var c=dietNow(d); return c?'<p class="mut" data-k="diet-ro">'+esc(BLDDiet.line(c))+'</p>':''; }
 return dietFormFull(d); }
function dietFormFull(d){
 var D=window.BLDDiet; if(!D) return '';
 var rows=DIET.rows||[], cur=dietNow(d), meals=dietMeals(d), hist=D.history(rows,d.id), next=D.upcoming(rows,d.id,todayLondon());
 return '<form class="dcs-form diet-form" novalidate data-diet-form="'+esc(d.id)+'" aria-label="'+esc('Diet for '+(d.name||''))+'"><h4>Diet</h4>'
  +'<datalist id="diet-foods">'+D.foods(rows).map(function(f){ return '<option value="'+esc(f)+'">'; }).join('')+'</datalist>'
  +'<div class="dcs-row"><label style="flex:2">Food<input name="food" type="text" list="diet-foods" autocomplete="off" maxlength="80" value="'+esc(cur?cur.food:'')+'"></label>'
  +'<label>Grams a meal<input name="grams" type="number" inputmode="decimal" min="1" max="5000" step="1" value="'+esc(cur?cur.grams:'')+'"></label>'
  +'<label>Meals a day<input name="meals" type="number" inputmode="numeric" min="1" max="12" step="1" value="'+esc(String(meals))+'"></label></div>'
  +'<p class="mut" data-k="diet-hint">'+esc(dietHint(d,meals))+'</p>'
  +'<div class="dcs-row"><label style="flex:2">Notes (optional)<input name="note" type="text" maxlength="200" placeholder="e.g. allergic to chicken" value="'+esc(cur?cur.note||'':'')+'"></label>'
  +'<label>From<input name="from" type="date" value="'+esc(todayLondon())+'"></label></div>'
  +'<div class="dcs-row"><button type="submit" class="btn yes">Save diet</button>'+(cur?'<button type="button" class="btn" data-diet-remove>Remove diet</button>':'')+'</div>'
  +'<p class="mut" data-diet-msg role="status"></p>'
  +(next?'<p class="mut" data-k="diet-next">From '+esc(dmyShort(next.effective_from))+': '+esc(next.end_reason?'removed':D.line(next))+'</p>':'')
  +(hist.length?'<details class="diet-hist" data-k="diet-hist"><summary>Diet history'+cntPill(hist.length)+'</summary>'+hist.map(function(r){
    return '<div class="dcs-row" data-k="diet-row"><span class="mut">'+esc(dmyShort(r.effective_from))+'</span><span>'+esc(r.end_reason?'Removed':D.line(r).replace(/^Food: /,''))+'</span>'+(hn(r.note)?'<span class="mut">'+esc(hn(r.note))+'</span>':'')+'</div>'; }).join('')+'</details>':'<details class="diet-hist" data-k="diet-hist-room" aria-hidden="true" style="visibility:hidden"><summary>Diet history</summary></details>')
  +'</form>';
}
async function dietSend(f,fields){
 var msg=f.querySelector('[data-diet-msg]'), bs=[].slice.call(f.querySelectorAll('button')), on=function(v){ bs.forEach(function(b){ b.disabled=!v; }); };   /* Save and Remove share one request id: both wait while one is sent */
 if(!SINK_RE.test(sinkGet(SINK_URL_KEY))) await saveUrlLoad();
 if(!SINK_RE.test(sinkGet(SINK_URL_KEY))){ showSave(msg,'Not saved: the diet needs the save script on this device'); return null; }
 var rid=f.getAttribute('data-diet-rid')||sinkRid(); f.setAttribute('data-diet-rid',rid);
 showSave(msg,SAVING_MSG); on(0);
 var r=await sinkSend({table:'diet',action:'add',fields:fields,request_id:rid});
 if(sinkSaved(r)){ f.removeAttribute('data-diet-rid'); on(1); return r.result.id; }
 showSave(msg,sinkMsg(r)); if(!(r&&r.kept||sinkQueued(r))){ on(1); f.removeAttribute('data-diet-rid'); }
 return null;
}
function dietSaved(dogId,row,note){
 (DIET.rows||(DIET.rows=[])).push(row);
 var art=document.querySelector('#rows article.dc[data-dog="'+dogId+'"]'), d=CD._byId[dogId]; if(!art||!d) return;
 var old=art.querySelector('[data-k="diet"],[data-k="diet-room"]'), line=dietCardLine(d), coat=art.querySelector('.dc-info [data-k="colour"]'), after=coat&&(coat.closest('.dc-info .meta')||coat);
 if(old){ var t=document.createElement('div'); t.innerHTML=line; t=t.firstElementChild; if(t){ old.setAttribute('data-k',t.getAttribute('data-k')); old.toggleAttribute('aria-hidden',t.hasAttribute('aria-hidden')); old.innerHTML=t.innerHTML; } } else if(line&&after) after.insertAdjacentHTML('afterend',line);
 var f=art.querySelector('form.diet-form'); if(f){ f.outerHTML=dietForm(d); f=art.querySelector('form.diet-form'); }
 var m=f&&f.querySelector('[data-diet-msg]'); if(m) showSave(m,note+' '+clockNow());
}
document.addEventListener('submit',async function(e){
 var f=e.target; if(!f.matches||!f.matches('form.diet-form')) return; e.preventDefault();
 var dogId=f.getAttribute('data-diet-form'), msg=f.querySelector('[data-diet-msg]');
 var fields={subject_id:dogId,food:f.food.value.trim(),grams:f.grams.value.trim(),meals:f.meals.value.trim(),note:f.note.value.trim(),effective_from:f.from.value};
 if(!fields.food){ showSave(msg,'Not saved: say which food'); f.food.focus(); return; }
 if(!(+fields.grams>0)){ showSave(msg,'Not saved: give grams a meal'); f.grams.focus(); return; }
 if(!(+fields.meals>=1&&+fields.meals<=12)){ showSave(msg,'Not saved: meals a day is 1 to 12'); f.meals.focus(); return; }
 if(!/^\d{4}-\d{2}-\d{2}$/.test(fields.effective_from)){ showSave(msg,'Not saved: give the date it starts'); f.from.focus(); return; }
 var id=await dietSend(f,fields); if(!id) return;
 dietSaved(dogId,Object.assign({id:id,set_at:new Date().toISOString()},fields),'Diet saved');
});
document.addEventListener('click',async function(e){
 var b=e.target.closest&&e.target.closest('[data-diet-remove]'); if(!b) return;
 var f=b.closest('form.diet-form'), dogId=f.getAttribute('data-diet-form');
 if(!window.confirm('Remove this diet? It is hidden from the card and kept in the history.')) return;
 var fields={subject_id:dogId,effective_from:f.from.value||todayLondon(),end_reason:'Removed'};
 var id=await dietSend(f,fields); if(!id) return;
 dietSaved(dogId,Object.assign({id:id,set_at:new Date().toISOString()},fields),'Diet removed');
});
document.addEventListener('input',function(e){ var f=e.target.form; if(!f||!f.matches||!f.matches('form.diet-form')||e.target.name!=='meals') return;
 var d=CD._byId[f.getAttribute('data-diet-form')], h=f.querySelector('[data-k="diet-hint"]'); if(d&&h) h.textContent=dietHint(d,+e.target.value||1); });

window.CDDiet={cardLine:dietCardLine,form:dietForm};
