/* CD Hub: the Start a course / Amend course form on a dog's Medicines (moved out of index.html, 1.5.54 repeats).
   LOADS ON DEMAND: index.html fetches this file the first time Start a course or Amend course is tapped, never on first
   open. It uses the hub's own helpers (esc, todayLondon, londonNow, dmyShort, medSlotWords, medRxFor, medSend, medMsg,
   medRedraw, medCourseRow, showSave, clockNow, CD, T). BLDMedCourse (med-course.js) works the plan out.
   Repeats: every day (sent as nothing, as before), every N days, or the Nth weekday of each month. Length: a number of
   days, an end date or a number of doses; the first filled of doses, end date, days is the one sent. */
var MED_WDAYS=[['mon','Monday'],['tue','Tuesday'],['wed','Wednesday'],['thu','Thursday'],['fri','Friday'],['sat','Saturday'],['sun','Sunday']];
function medTimesHtml(vals){ vals=vals&&vals.length?vals:['08:00','18:00'];
 return '<div class="dcs-row med-times"><label>Per day<select name="tpd">'+[1,2,3,4].map(function(n){ return '<option'+(n===vals.length?' selected':'')+'>'+n+'</option>'; }).join('')+'</select></label>'
  +[0,1,2,3].map(function(i){ return '<label'+(i>=vals.length?' hidden':'')+'>Time '+(i+1)+'<input type="time" name="t'+i+'" value="'+esc(vals[i]||['08:00','18:00','13:00','22:00'][i])+'"></label>'; }).join('')+'</div>'; }
function medRepeatHtml(){
 return '<div class="dcs-row med-repeat"><label>Repeats<select name="repeat"><option value="">Every day</option><option value="every_n_days">Every few days</option><option value="monthly_nth_weekday">Once a month</option></select></label>'
  +'<label data-k="med-rn" hidden>Interval<input type="number" name="rn" min="2" max="90" value="28"></label>'
  +'<label data-k="med-rwk" hidden>Week<select name="rwk">'+['1st','2nd','3rd','4th','Last'].map(function(w,i){ return '<option value="'+(i+1)+'">'+w+'</option>'; }).join('')+'</select></label>'
  +'<label data-k="med-rwd" hidden>Day<select name="rwd">'+MED_WDAYS.map(function(w){ return '<option value="'+w[0]+'">'+w[1]+'</option>'; }).join('')+'</select></label></div>'; }
function medCourseForm(d){
 var today=todayLondon();
 return '<form class="dcs-form med-cform" data-k="med-course-form" aria-label="Start">'
  +'<b>Start</b>'
  +'<div class="dcs-row"><label style="flex:2">Medicine<input type="text" name="product" required></label><label>Dose<input type="text" name="dose" placeholder="e.g. 1 tablet" required></label></div>'
  +'<div class="dcs-row"><label>Route<select name="route"><option value="">—</option><option value="oral">Oral</option><option value="topical">Topical</option><option value="injection">Injection</option><option value="other">Other</option></select></label><label>Start<input type="date" name="start" value="'+today+'"></label></div>'
  +medTimesHtml()+medRepeatHtml()
  +'<div class="dcs-row"><label>Days<input type="number" name="days" min="1" max="365" value="7"></label><label>End<input type="date" name="end"></label><label>Doses<input type="number" name="doses" min="1" max="400"></label></div>'
  +'<label>Prescription<select name="rx"><option value="">None on file</option>'+medRxFor(d.id).filter(function(r){ return r.state.st==='ok'||r.state.st==='used'; }).map(function(r){ return '<option value="'+esc(r.rx.id)+'">'+esc(r.rx.product+' · '+r.rx.vet+' · '+dmyShort(r.rx.issued_on))+'</option>'; }).join('')+'</select></label>'
  +'<label>Notes (optional)<input type="text" name="note" placeholder="e.g. with food"></label>'
  +'<p class="mut" data-k="med-plan-words"></p>'
  +'<button type="submit">Save</button></form>';
}
function medFormTimes(f){ var n=+f.tpd.value||1, out=[]; for(var i=0;i<4;i++){ var lab=f['t'+i]&&f['t'+i].closest('label'); if(lab) lab.hidden=i>=n; if(i<n&&f['t'+i].value) out.push(f['t'+i].value); }
 return out.filter(function(t,i,a){ return a.indexOf(t)===i; }).sort(); }
/* The repeat and length fields to send: nothing for every day, so a daily course saves exactly as before. */
function medFormPlan(f){ var rp=f.repeat.value, o={};
 f.querySelector('[data-k="med-rn"]').hidden=rp!=='every_n_days';
 f.querySelector('[data-k="med-rwk"]').hidden=f.querySelector('[data-k="med-rwd"]').hidden=rp!=='monthly_nth_weekday';
 if(rp){ o.repeat=rp; o.repeat_n=rp==='every_n_days'?f.rn.value:f.rwk.value; if(rp==='monthly_nth_weekday') o.repeat_weekday=f.rwd.value; }
 if(f.doses.value) o.doses=f.doses.value; else if(f.end.value) o.end_on=f.end.value; else o.days=f.days.value;
 return o; }
function medPlanWords(f){ var C=window.BLDMedCourse, el=f.querySelector('[data-k="med-plan-words"]'); if(!C||!el) return;
 var c=Object.assign({times:medFormTimes(f).join('|'),start_on:f.start.value},medFormPlan(f)), s=C.slots(c), now=londonNow();
 var left=s.filter(function(x){ return x>=now; });
 var past=s.length-left.length, a=s[0], z=s[s.length-1];
 el.textContent=s.length?s.length+(s.length===1?' dose · '+medPlanAt(a):' doses · '+medPlanAt(a)+' to '+medPlanAt(z))+'.'+(past?' '+past+' already past.':''):'Give a start date, times and a number of days, an end date or a number of doses.'; }
/* One planned slot as "27 Dec 8:00 AM": the year only when it is not this year. */
function medPlanAt(at){ var d=String(at).slice(0,10), t=/^(\d{2}):(\d{2})/.exec(String(at).slice(11))||[0,'0','00'], h=+t[1];
 return +d.slice(8,10)+' '+BLDDates.month(+d.slice(5,7))+(d.slice(0,4)===todayLondon().slice(0,4)?'':' '+d.slice(0,4))+' '+(h%12||12)+':'+t[2]+(h<12?' AM':' PM'); }
document.addEventListener('submit',async function(e){
 var f=e.target; if(!f.matches||!f.matches('form.med-cform')) return; e.preventDefault();
 var box=f.closest('details.meds'), dogId=box.getAttribute('data-dog'), btn=f.querySelector('button[type=submit]'), msg=medMsg(f);
 var times=medFormTimes(f), fields={subject_id:dogId,product:f.product.value.trim(),dose_volume:f.dose.value.trim(),route:f.route.value,times:times.join('|'),start_on:f.start.value,note:f.note.value.trim()};
 if(f.rx&&f.rx.value) fields.prescription_id=f.rx.value;
 Object.assign(fields,medFormPlan(f));
 var cur=f.getAttribute('data-corrects'); if(cur){ fields.corrects_id=cur; fields.change_reason=(f.why&&f.why.value||'').trim(); }
 if(!times.length){ showSave(msg,'Not saved: give at least one time of day'); return; }
 var id=await medSend('med_course',fields,btn,msg); if(!id) return;
 (T['BLD-med_course.csv']||(T['BLD-med_course.csv']=[])).push(Object.assign({id:id},fields));
 medRedraw(box,dogId,(cur?'Course changed ':'Course started ')+clockNow());
});
document.addEventListener('change',function(e){ var f=e.target.form; if(f&&f.matches&&f.matches('form.med-cform')) medPlanWords(f); });
document.addEventListener('input',function(e){ var f=e.target.form; if(f&&f.matches&&f.matches('form.med-cform')&&e.target.type!=='text') medPlanWords(f); });
/* Start a course (act 'course': show or hide the form) and Amend course (act 'camend': the form filled from the course). */
function medCourseOpen(act,b,box,dogId){
 var cfHost=box.querySelector('[data-k="med-cform-host"]');
 function cform(){ var x=box.querySelector('form.med-cform'); if(x) return x; cfHost.innerHTML=medCourseForm(CD._byId[dogId]); x=cfHost.firstChild; x.hidden=true; return x; }
 /* Start and Amend share one form. Each job (a new course, or the course being amended) has its own button and status line,
    swapped in when the job changes: a save still sending or waiting for approval stays held on its own job, its answer lands
    on its own line, and the other job starts clean with a new request */
 function job(f,k){ var o=f.getAttribute('data-job'); if(o===k) return; var j=f._jobs||(f._jobs={}), s=f.querySelector('button[type=submit]'), m=f.querySelector(':scope > [data-med-msg]');
  if(o) j[o]={s:s,m:m}; var n=j[k]; if(!n){ n={s:s.cloneNode(true)}; n.s.disabled=false; n.s.removeAttribute('data-med-rid'); }
  f.setAttribute('data-job',k); s.replaceWith(n.s); if(m) m.remove(); if(n.m) f.appendChild(n.m); }
 if(act==='course'){ var f=cform(); job(f,'new'); f.removeAttribute('data-corrects'); var w=f.querySelector('[data-k="med-why"]'); if(w) w.remove();
  f.querySelector('b').textContent='Start'; f.querySelector('button[type=submit]').textContent='Save';
  f.hidden=!f.hidden; b.setAttribute('aria-expanded',String(!f.hidden)); if(!f.hidden){ medPlanWords(f); f.product.focus(); } return; }
 var host=b.closest('[data-k="med-course"]'), c=medCourseRow(host.getAttribute('data-cur')), cf=cform(); if(!c) return;
 job(cf,c.id); cf.hidden=false; cf.setAttribute('data-corrects',c.id); cf.querySelector('b').textContent='Amend course'; cf.querySelector('button[type=submit]').textContent='Save';
 if(cf.rx) cf.rx.value=c.prescription_id||'';
 cf.product.value=c.product||''; cf.dose.value=c.dose_volume||''; cf.route.value=String(c.route||'').toLowerCase(); cf.start.value=c.start_on||''; cf.days.value=c.days||''; cf.end.value=c.end_on||''; cf.doses.value=c.doses||''; cf.note.value=c.note||'';
 cf.repeat.value=c.repeat||''; if(c.repeat==='every_n_days') cf.rn.value=c.repeat_n||''; if(c.repeat==='monthly_nth_weekday'){ cf.rwk.value=c.repeat_n||'1'; cf.rwd.value=c.repeat_weekday||'mon'; }
 var ts=String(c.times||'').split('|'); cf.tpd.value=String(Math.min(4,ts.length)); ts.forEach(function(t,i){ if(cf['t'+i]) cf['t'+i].value=t; });
 if(!cf.querySelector('[data-k="med-why"]')) cf.querySelector('button[type=submit]').insertAdjacentHTML('beforebegin','<label data-k="med-why">Reason<input type="text" name="why" placeholder="e.g. vet extended it to 10 days"></label>');
 medPlanWords(cf); cf.scrollIntoView({block:'start'}); cf.product.focus({preventScroll:true});
}
