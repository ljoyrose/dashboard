/* Compliance page: drawn and wired when Compliance opens (LAZY.cpage). Plain functions on the page's globals, loaded once. */
/* the "As of" line at the top of Compliance: copy = some rows are the copy on this device while the live check runs */
function compAsOfHtml(){ var copy=!!(LOAD.copy||LOAD.laterCopy), at=LOAD.copy?LOAD.storedAt:(LOAD.laterCopy&&LOAD.copyAt?LOAD.copyAt:LOAD.storedAt);
 if(!at) return '';
 return '<p class="mut" id="compAsOf" role="status" data-meta data-state="'+(copy?'copy':'live')+'">As of '+esc(hhmm(at))
  +(copy?' (the copy on this device) \u00b7 checking the live records\u2026':' \u00b7 live')
  +' <button type="button" class="btn" data-reload="1" data-comp-refresh'+(READING?' disabled':'')+'>Refresh</button></p>'; }
function compRulesHtml(today){
 var keys={}; BREED_RULES.concat(SETTING_RULES).forEach(function(b){ if(!RULE_GROUPS[0][2].test(b[0])) keys[b[0]]=1; });   /* a breeding rule is listed once set */
 (T['BLD-breeding_rule.csv']||[]).forEach(function(r){ var k=String(r.rule_key||'').trim(); if(k) keys[k]=1; });
 var GROUPS=ruleGroups(today);
 var by={}; Object.keys(keys).sort().forEach(function(k){ var g=GROUPS.filter(function(x){ return x[2].test(k); })[0]; (by[g[0]]=by[g[0]]||[]).push(k); });
 var allRows=function(k){ return (T['BLD-breeding_rule.csv']||[]).filter(function(r){ return String(r.rule_key||'').trim()===k&&/^\d{4}-\d{2}-\d{2}$/.test(r.effective_from||''); })
  .sort(function(a,b){ return a.effective_from<b.effective_from?-1:1; }); };
 var cur=function(rows){ var c=null; rows.forEach(function(r){ if(r.effective_from<=today&&!(r.to_date&&r.to_date<today)) c=r; }); return c; };
 var body='<div class="filt" data-rules-find><input type="search" data-rules-q placeholder="Find a rule" aria-label="Find a rule"> <label><input type="checkbox" data-rules-unset> Not set only</label></div>';
 GROUPS.forEach(function(g){ var ks=by[g[0]]||[]; if(!ks.length) return;
  var unset=0, rows=ks.map(function(k){ var all=allRows(k), c=cur(all), L=ruleLabel(k); if(!c) unset++;
   var info=c?[(c.source&&hideSource(c.source))?'Source: '+hideSource(c.source):'',all.length>1?'Versions: '+all.map(function(r){ return r.value+' from '+dmy(r.effective_from); }).join(' \u2192 '):''].filter(Boolean):[];
   return '<tr data-rule="'+esc(k)+'" data-unset="'+(c?'0':'1')+'"><td><b>'+esc(L.label)+'</b>'+(info.length?' <ul class="notes">'+info.map(function(t){ return '<li>'+esc(t)+'</li>'; }).join('')+'</ul>':'')+'</td>'
    +'<td>'+(c?'<b>'+esc(c.value)+'</b> '+esc(L.unit):'<span class="pill w">not set</span>')+'</td><td>'+(c?esc(dmy(c.effective_from)):'\u2014')+'</td></tr>'; }).join('');
  body+='<details class="rgroup" data-rule-group="'+g[0]+'"'+(unset?' open':'')+'><summary><h4>'+esc(spT(g[1]))+cntPill(ks.length)+(unset?' <span class="pill w">'+unset+' not set</span>':'')+'</h4></summary>'
   +'<div class="scroll" tabindex="0" role="group" aria-label="'+esc(spT(g[1]))+' rules"><table><thead><tr><th>rule</th><th>in force today</th><th>from</th></tr></thead><tbody>'+rows+'</tbody></table></div></details>'; });
 return compFold('compRules','rules','Your rules',body+((T['BLD-breeding_rule.csv']||[]).length?'':'<p class="mut" data-rules-empty>No rules saved yet. <a class="cb" href="#/compliance" data-change-window="">Add a rule</a></p>'));
}
/* Room temperatures, last N days (compliance.look_back_days; no row: not run, said so), best to worst: in range, Room empty
   (never counted), out of range, missing (only on days a thermometer's need rows cover). A thermometer_id reading is its own line.
   Linked rooms (BLDAreaLink.expand): an old room's reading counts for the new one in the link's dates; the room's own wins;
   never averaged (lowest MIN, highest MAX). */
function compReadings(){ var rd=T['BLD-area_reading.csv']||[], ln=T['BLD-area_link.csv']||[];
 return (typeof BLDAreaLink!=='undefined'&&ln.length)?BLDAreaLink.expand(rd,ln):rd; }
function compDays(){ var r=breedRule(COMP_DAYS_KEY,todayISO()), n=r?parseInt(r.value,10):NaN; return n>0&&n<=366?{n:n,set:true,src:r.source||''}:{n:0,set:false,src:''}; }
function compTemps(win){   /* win: {n,set}; Urgent passes one day (today) so it never depends on the look-back row */
 var today=todayISO(), req=CD.req||[], th=T['BLD-thermometer.csv'], rd=compReadings(), days=[], i; win=win||compDays();
 var tname={}; (th||[]).forEach(function(t){ tname[t.id]=t.name||t.id; });
 for(i=0;i<win.n;i++) days.push(dayMinus(today,i));
 var code={}; (CD.allAreas||CD.areas||[]).forEach(function(a){ code[a.id]=a.code||a.id; });
 var slot={};   /* one reading per room, day and slot: a later row wins (corrections), as on The round */
 rd.slice().sort(function(a,b){ return String(a.taken_at||'')<String(b.taken_at||'')?-1:1; }).forEach(function(r){
  var at=String(r.period_start||r.taken_at||''), d=at.slice(0,10); if(!r.area_id||days.indexOf(d)<0) return;
  var hr=parseInt(at.slice(11,13),10), k=d+'__'+r.area_id+'__'+(isNaN(hr)||hr<12?'am':'pm')+'__'+(r.thermometer_id||''), o=slot[k];
  if(!r.linked_from){ slot[k]=r; return; }
  if(o&&!o.linked_from) return;   /* the room's own reading wins over a linked one */
  if(!o){ var c={}; Object.keys(r).forEach(function(f){ c[f]=r[f]; }); c.from=[r.linked_from]; slot[k]=c; return; }
  var w=BLDAreaLink.widest({min:o.min_c,max:o.max_c},{min:r.min_c,max:r.max_c});
  o.min_c=w.min===null?'':String(w.min); o.max_c=w.max===null?'':String(w.max);
  if(!(roomEmpty(o)&&roomEmpty(r))) o.room_empty='';   /* one room in use: the breach counts */
  if(o.from.indexOf(r.linked_from)<0) o.from.push(r.linked_from); });
 var out={ok:0,empty:[],bad:[],miss:[]};
 Object.keys(slot).sort().reverse().forEach(function(k){ var r=slot[k], p=k.split('__');
  if(r.min_c===''&&r.max_c===''||r.min_c==null&&r.max_c==null){ out.ok++; return; }   /* Room empty with no reading: covered */
  var st=tempState(r.min_c,r.max_c,roomBand(r.area_id,p[0]),r.spot_c,p[0]);
  if(st==='ok'||st==='unknown'||st==='warm'||st==='nospot'){ out.ok++; return; }   /* Temps A: warm = cooling action, nospot = bed spot not recorded; neither is outside */
  var x={day:p[0],slot:p[2],area:r.area_id,label:code[r.area_id]||r.area_id,th:r.thermometer_id?(tname[r.thermometer_id]||r.thermometer_id):'',from:(r.from||[]).map(function(a){ return code[a]||a; }),min:r.min_c,max:r.max_c,st:st};
  (roomEmpty(r)?out.empty:out.bad).push(x); });
 if(th) days.forEach(function(d){ ['am','pm'].forEach(function(s){ if(d==today) return;   /* today: due, not missing */ BLDThermometer.missingOn(th,rd,d,req,s).filter(function(t){ return !BLDOccupancy.emptyOn(t.area_id,d,req,null,T['BLD-breeding_rule.csv']||[]); }).forEach(function(t){ out.miss.push({day:d,slot:s,name:t.name||t.id,area:t.area_id,label:code[t.area_id]||t.area_id}); }); }); });
 out.on=!!th; out.win=win; return out;
}
function compTempsHtml(){
 var c=compTemps(), n=c.bad.length+c.miss.length, foot='<p><a href="#/round">Open The round</a> \u00b7 <a href="./history.html">Temperature history</a> \u00b7 <a href="./history.html#report">Month report (PDF)</a></p>';
 var word={cold:'too cold',hot:'too hot',swap:'max lower than min',unread:'not a number'};
 var li=function(x,extra){ return '<li data-day="'+esc(x.day)+'"><b>'+roomLink(x.area,x.label)+'</b> '+(x.th?esc(x.th)+' ':'')+esc(dmyShort(x.day))+' '+(x.slot>'am'?'PM':'AM')+' \u2014 '+esc((x.min||'?')+'\u2013'+(x.max||'?'))+' \u00b0C, '+esc(word[x.st]||x.st)+(x.from&&x.from.length?'<span class="mut" data-from> \u2014 from '+esc(x.from.join(', '))+'</span>':'')+(extra||'')+'</li>'; };
 if(!c.win.set) return compFold('compTemps','temps','Room temperatures','<p class="mut" data-window="unset" id="tempsUnset"><span class="pill w">not set</span> Days Compliance looks back \u00b7 <a href="#/compliance" data-change-window="compliance.look_back_days">set it</a>. Readings are not checked here until it is set.</p>'
  +foot);
 return compFold('compTemps','temps','Room temperatures'+cntPill(n),'<p class="mut" data-window="'+c.win.n+'">Last '+c.win.n+' days \u00b7 <a href="#/compliance" data-change-window="compliance.look_back_days">change</a></p>'
  +'<ul class="ctemps">'
  +'<li data-k="ok"><span class="pill ok">'+c.ok+'</span> in range or covered</li>'
  +'<li data-k="empty">'+jumpPill('w',c.empty.length,'#compTemps [data-k=empty] .ctl','in an empty room')+' in an empty room, not counted'+(c.empty.length?'<ul class="ctl">'+c.empty.map(function(x){ return li(x,' \u2014 Room empty'); }).join('')+'</ul>':'')+'</li>'
  +'<li data-k="bad">'+jumpPill('no',c.bad.length,'#compTemps [data-k=bad] .ctl','out of range')+' out of range'+(c.bad.length?'<ul class="ctl">'+c.bad.map(function(x){ return li(x); }).join('')+'</ul>':'')+'</li>'
  +'<li data-k="miss">'+jumpPill('no',c.miss.length,'#compTemps [data-k=miss] .ctl','missing')+' missing'+(c.on?'':' <span class="mut">(the thermometer list is not switched on yet)</span>')
   +(c.miss.length?'<ul class="ctl">'+c.miss.map(function(x){ return '<li data-day="'+esc(x.day)+'"><b>'+roomLink(x.area,x.label)+'</b> '+esc(dmyShort(x.day))+' '+(x.slot>'am'?'PM':'AM')+' \u2014 '+esc(x.name)+', no reading <a class="cb" href="#/round" data-round-focus="'+esc(x.area)+'" data-round-what="temp" data-round-day="'+esc(x.day)+'" data-round-slot="'+x.slot+'">Add reading</a></li>'; }).join('')+'</ul>':'')+'</li>'
  +'</ul>'+foot);
}
function compMedsHtml(){ var s=medsSel(window.BLDMedsRegister||null);
 return compFold('compMeds','meds','Medicines register','<p class="mut help">Medicines given, for an inspector.</p>'
  +'<div class="frow"><label for="medsPeriod">Period</label> <select id="medsPeriod" aria-label="Period"><option value="month" selected>One month</option><option value="year">Whole year</option></select></div>'
  +'<div class="frow"><label for="medsMonth">Month</label> <select id="medsMonth">'+s.m+'</select> '
  +'<label for="medsYear">Year</label> <select id="medsYear" aria-label="Year">'+s.y+'</select> '
  +'<button type="button" class="btn" id="medsShow">Show</button> <button type="button" class="btn" id="medsPrint">Print</button> <button type="button" class="btn" id="medsCsv">Download CSV</button> <button type="button" class="btn" data-med-export="all">Export\u2026</button></div><p id="medsMsg" class="mut" aria-live="polite"></p><div id="medsList"></div>');
}
function compPhotosHtml(){ if(!window.BLDPhotoReview||!window.BLDTempPhotos) return ''; var c=tpCtx(), old=compOpen('photos')?prOld(c):'', n=c.items.filter(function(x){ return x.state==='unchecked'; }).length;
 return compFold('compPhotos','photos','Temperature photos'+cntPill(n,n?'need':''),old==='old'?'<p class="mut" data-old-wait>Getting older readings\u2026</p>':(old?'<p data-old-fail>Older readings could not be read. <button type="button" class="btn" data-old-retry>Try again</button></p>':'')+BLDTempPhotos.html(c)); }
function compChecksRegHtml(){
 var jobs=compJobsV();
 var rows=jobs.logs.filter(function(r){ return !(r.outcome==='note'&&r.note_for_id); }), ms={}, now=todayISO().slice(0,7);
 rows.forEach(function(r){ var m=/^(\d{4}-\d{2})/.exec(String(r.happened_at||r.taken_at||'')); if(m) ms[m[1]]=(ms[m[1]]||0)+1; });
 var keys=Object.keys(ms).sort(), y=Number(now.slice(0,4)), m=Number(now.slice(5)), list=[], k=now, first=keys[0]&&keys[0]<now?keys[0]:now;
 while(list.length<600){ list.push(k); if(k<=first) break; m-=1; if(m<1){ m=12; y-=1; } k=y+'-'+(m<10?'0':'')+m; }
 var types=(function(){ var rows=jobs.types;
  if(window.BLDDue&&BLDDue.families) return BLDDue.families(rows).map(function(g){ return (BLDDue.mainOf&&BLDDue.mainOf(g,todayISO()))||g[0]; }).filter(function(t){ return t&&t.id&&t.label; });
  return rows.filter(function(t){ return t.id&&t.label; }); })();
 return compFold('compChecksReg','checksreg','Checks register','<p class="mut help">Check records for one month, for an inspector.</p>'
  +'<div class="frow"><span class="lblpair"><label for="ckrMonth">Month</label> <select id="ckrMonth">'+list.map(function(k){ return '<option value="'+k+'">'+esc(UKMON[Number(k.slice(5))-1]+' '+k.slice(0,4))+' ('+(ms[k]||'none')+')</option>'; }).join('')+'</select></span> '
  +'<span class="lblpair"><label for="ckrType">Checks</label> <select id="ckrType"><option value="">All checks</option>'+types.map(function(t){ return '<option value="'+esc(t.id)+'">'+esc(t.label)+'</option>'; }).join('')+'</select></span></div>'
  +'<div class="frow"><button type="button" class="btn" id="ckrShow">Show</button> <button type="button" class="btn" id="ckrPrint">Print</button> <button type="button" class="btn" id="ckrYear" data-yp="checks">Print / PDF</button> <button type="button" class="btn" id="ckrCsv">Download CSV</button></div><p id="ckrMsg" class="mut" aria-live="polite"></p><div id="ckrList"></div>');
}
function pageCompliance(){
 var today=todayISO(), lg=litterGaps(), da=damAgeBreaches(), lc=litterCountBreaches();
 var probs=[];
 lg.forEach(function(x){ probs.push({who:x.dam,t:capFirst(spT('{g}s too close: '))+(x.days===0?'same day':x.days+' days apart'),s:litName(x.prev)+' ('+dmy(litDob(x.prev))+') → '+litName(x.next)+' ('+dmy(litDob(x.next))+'). Your rule: '+x.months+' months.'}); });
 da.forEach(function(x){ probs.push({who:x.dam,t:'Mated too young',s:'Mated '+dmy(x.on)+(x.est?spT(' (estimated from the {g}, no mating row)'):'')+', born '+dmy(x.dob)+'. Your rule: '+x.months+' months.'}); });
 lc.forEach(function(x){ probs.push({who:x.dam,t:spT('Too many {g}s'),s:capFirst(spT('{g} '))+x.n+' ('+litName(x.litter)+', '+dmy(litDob(x.litter))+'). Your rule: '+x.max+'.'}); });
 var h='<h2>Compliance</h2><p class="sub help">Data checks, your rules and room limits.</p>';
 var asAt=/^\d{4}-\d{2}-\d{2}$/.test(COMP.asAt)&&COMP.asAt<=today?COMP.asAt:today, past=asAt!==today;
 h+='<div class="frow" id="asAtRow"><label for="compAsAt">What was true on</label> <input id="compAsAt" type="date" max="'+today+'" value="'+asAt+'">'
  +(past?' <button type="button" class="btn" id="compAsAtToday">Back to today</button>':'')+'</div>'
  +(past?'<p class="mut" id="asAtNote">Showing '+esc(dmy(asAt))+'.</p>':'');
 var rec=compStateHtml(asAt)+compFindingsHtml(asAt)+compInspectionsHtml(asAt)+checksCard(), need=compUrgentHtml(today);
 var pb='';
 if(da.unest&&breedRuleRows('min_dam_age_months').length) pb+='<p id="damAgeUnest"><span class="pill w">not set</span> Days from mating to due date \u00b7 '+da.unest+spT(' {g}')+(da.unest===1?'':'s')+' with no mating row not checked for the youngest age.</p>';
 pb+=probs.length?'<ul class="notes" data-calm="off">'+probs.map(function(p){ return '<li><b><a href="#/dogs/'+esc(p.who)+'" data-dog-link>'+esc(nameOf(p.who)||p.who)+'</a></b> — '+esc(p.t)+'<br><span class="mut">'+esc(p.s)+'</span></li>'; }).join('')+'</ul>'
   :(BREED_RULES.some(function(b){ return breedRuleRows(b[0]).length; })?'<p class="mut">Nothing breaks the rules you have set.</p>':'');
 need+=compFold('compProblems','problems','Needs a look'+cntPill(probs.length),pb);
 var rl=roomAudit(today), cl=closedAudit(today), clBad=cl.filter(function(x){ return x.dogs; });
 var rooms=compFold('compRooms','rooms','Room limits'+cntPill(rl.over.length+clBad.length),''
  +(rl.over.length?'<ul class="notes" data-calm="off">'+rl.over.map(function(x){ return '<li><b>'+roomLink(x.areaId,x.label)+'</b> \u2014 '+esc(x.message)+(x.reasons.map(hn).filter(Boolean).length?'<br><span class="mut">Reason given: '+esc(x.reasons.map(hn).filter(Boolean).join('; '))+'</span>':'<br><span class="mut">No reason recorded</span>')+'</li>'; }).join('')+'</ul>':'<p class="mut">No room is over its limit.</p>')
  +(rl.unknown.length?'<p><span class="pill w">'+rl.unknown.length+' cannot be checked</span></p><ul class="notes" data-calm="off">'+rl.unknown.map(function(x){ return '<li><b>'+roomLink(x.areaId,x.label)+'</b> \u2014 '+esc(x.message)+'</li>'; }).join('')+'</ul>':'')
  +(cl.length?'<ul class="ctl" data-k="closed">'+cl.map(function(x){ return '<li data-room="'+esc(x.areaId)+'" data-state="'+(x.dogs?'bad':(x.shut?'shut':'open'))+'">'+(x.dogs?'<span class="pill no">in use</span> ':'')+'<b>'+roomLink(x.areaId,x.label)+'</b> \u2014 '+esc(x.message)+'<br><span class="mut">Rule: closed while '+esc(x.whenLabel)+' is in use, from '+esc(dmy(x.from))+(x.src&&hideSource(x.src)?' ('+esc(hideSource(x.src))+')':'')+'</span></li>'; }).join('')+'</ul>':'')
  +'<p><a href="#/areas">Open Areas</a></p>');
 need=compPhotoWaitHtml()+need+rooms; var jobs=BLDJobsView.complianceHtml(compJobsV(),cntPill)+jobCalHtml();
 rec+=compTempsHtml()+compPhotosHtml();
 var regs=compMedsHtml()+compChecksRegHtml();
 var itm=typeof CDItems!=='undefined'?CDItems.complianceHtml(itmV(),compOpen,COMP.asAt||todayISO()):''; rec+=itm;   /* Items: in date / due soon / overdue per kind */
 var rules=compRulesHtml(today)+compFold('compAdd','add','Add a rule or a change',''
  +'<p class="mut help">A change starts after the last version\u2019s date. Only the owner can save.</p>'
  +'<div class="frow"><select id="brKey"><option value="">choose a rule…</option>'+BREED_RULES.concat(SETTING_RULES).map(function(b){ return '<option value="'+b[0]+'">'+esc(spT(b[1]+' ('+b[2]+')'))+'</option>'; }).join('')+'</select> '
  +'<input id="brVal" type="number" inputmode="numeric" min="1" max="999" step="1" placeholder="number" aria-label="number" style="width:7em"> '
  +'<input id="brFrom" type="date" value="'+today+'" aria-label="in force from"> '
  +'<input id="brSrc" type="text" placeholder="source, e.g. licence condition" aria-label="source" style="min-width:14em"> '
  +'<button type="button" id="brSave">Save rule</button></div><p id="brMsg" class="mut" aria-live="polite"></p>');
 var recN=+((/pill no">(\d+)/.exec(itm)||[])[1]||0); rec.replace(/class="cnt[^"]*">(\d+)</g,function(m,d){ recN+=+d; });
 return h+compTabs([['need','Needs you',need],['jobs','Jobs',jobs],['rec','Records',rec,recN],['regs','Registers',regs],['rules','Rules',rules],['access','Visits & access',compAccessHtml()+compRehearsalHtml()]])+compAsOfHtml();   /* the as-of line is a side note: last */
}
/* Compliance sub-menu: one tab shows at a time (COMP.tab), each with the sum of its sections' counts. A deep link or a
   jump to a section (COMP.want, jumpTo) shows the tab that holds it. Switching tabs draws nothing again. */
function compTabs(G){ var n=function(x){ var t=0; String(x).replace(/class="cnt[^"]*">(\d+)</g,function(m,d){ t+=+d; }); return t; };
 if(COMP.want){ G.forEach(function(g){ if(g[2].indexOf('id="'+COMP.want+'"')>=0) COMP.tab=g[0]; }); COMP.want=''; }
 if(!G.some(function(g){ return g[0]===COMP.tab; })) COMP.tab=G[0][0];
 return '<div class="ctabs" role="tablist" aria-label="Compliance">'+G.map(function(g){ var on=g[0]===COMP.tab;
   return '<button type="button" class="btn quiet'+(on?' on':'')+'" role="tab" id="ctab-'+g[0]+'" data-ctab="'+g[0]+'" aria-controls="ctp-'+g[0]+'" aria-selected="'+on+'" tabindex="'+(on?0:-1)+'">'+esc(g[1])+' '+cntPill0(g[3]!=null?g[3]:n(g[2]))+'</button>'; }).join('')+'</div>'
  +G.map(function(g){ return '<div role="tabpanel" id="ctp-'+g[0]+'" data-ctab-panel="'+g[0]+'" aria-labelledby="ctab-'+g[0]+'"'+(g[0]===COMP.tab?'':' hidden')+'>'+g[2]+'</div>'; }).join(''); }
function compUrgent(iso){ var out=[];
 closedAudit(iso).forEach(function(x){ if(x.dogs) out.push({k:'closed',icon:'i-building-cottage',title:x.label+' is closed but in use',sub:x.message,area:x.areaId,sop:''}); });
 roomAudit(iso).over.forEach(function(x){ out.push({k:'over',icon:'i-building-cottage',title:x.label+' is over its limit',sub:x.message,area:x.areaId,sop:''}); });
 if(iso===todayISO()) compTemps({n:1,set:true,src:''}).bad.filter(function(x){ return x.day===iso; }).forEach(function(x){
  out.push({k:'temp',icon:'i-thermometer',title:x.label+' is outside its temperature band',sub:(x.slot==='pm'?'PM':'AM')+' reading '+(x.min||'?')+'–'+(x.max||'?')+' °C',area:x.area,sop:''}); });
 (typeof compCredentials==='function'?compCredentials(iso).items:[]).forEach(function(x){ if(x.crucial&&x.state==='late')
  out.push({k:'cred',icon:'i-clipboard',title:x.label+' is overdue',sub:x.missing?'No record':'Ran out '+dmyShort(x.to),area:x.area,sop:x.sop}); });
 return out; }
function compUrgentHtml(iso){ var u=compUrgent(iso); if(!SOP.rows&&!SOP.err) sopStart();
 return compFold('compUrgent','urgent','Urgent'+cntPill(u.length,u.length?'need':''),u.length
  ?'<ul class="urgl" id="urgList">'+u.map(function(x){ return '<li data-k="'+x.k+'"><span class="urg"><span class="urg-ring" aria-hidden="true"><i style="--c:var(--ljr-'+sopSlot(x.sop)+')"></i></span><svg aria-hidden="true"><use href="#'+x.icon+'"/></svg>Urgent</span> <b>'+(x.area?roomLink(x.area,x.title):esc(x.title))+'</b><br><span class="mut">'+esc(x.sub)+(x.sop?' · '+esc(x.sop):'')+'</span></li>'; }).join('')+'</ul><p class="mut help">A warning never stops anyone working.</p>'
  :'<p class="mut">Nothing urgent.</p>'); }
function compCredentials(iso){
 var on=hasTable('BLD-credential.csv'), win=dueSoonDays(iso), edge=dayPlus(iso,win.n), vs=T['BLD-credential_version.csv']||[];
 var code={}; (CD.allAreas||CD.areas||[]).forEach(function(a){ code[a.id]=a.code||a.id; });
 var items=(T['BLD-credential.csv']||[]).filter(function(c){ return c.id&&c.label; }).map(function(c){
  var v=null; vs.forEach(function(r){ var f=isoDay(r.from_date); if(r.credential_id!==c.id||!f||f>iso) return;
   if(!v||f>isoDay(v.from_date)||(f===isoDay(v.from_date)&&(r.set_on||'')>=(v.set_on||''))) v=r; });
  var to=v?isoDay(v.to_date):'', st=!v?'missing':(!to?'none':(to<iso?'late':(win.set&&to<=edge?'soon':'ok')));
  return {id:c.id,label:c.label,area:c.area_id||'',areaLabel:c.area_id?(code[c.area_id]||c.area_id):'Whole site',sop:c.sop||'',
   crucial:/^(y|yes|true|1)$/i.test(String(c.crucial||'')),issuer:c.issuer||'',state:st==='missing'?'late':st,missing:st==='missing',to:to,src:(v&&v.source)||c.source||''}; });
 return {on:on,win:win,items:items};
}
function compStateHtml(iso){ var c=compCredentials(iso), n={ok:0,soon:0,late:0,none:0};
 c.items.forEach(function(x){ n[x.state]++; });
 var word={ok:'In date',soon:'Due soon',late:'Overdue',none:'Expiry not stated'}, pc={ok:'ok',soon:'w',late:'no',none:''};
 var by={}; c.items.forEach(function(x){ (by[x.areaLabel]=by[x.areaLabel]||[]).push(x); });
 var body=!c.on?'<p class="mut" id="stateOff">Not set up yet. External requirements (services, certificates, licence) will show here once their list exists.</p>'
  :'<ul class="ctemps" id="stateSum"><li data-k="ok"><span class="pill ok">'+n.ok+'</span> in date</li>'
   +(c.win.set?'<li data-k="soon">'+jumpPill('w',n.soon,'#compState li[data-state=soon]','due soon')+' due within '+c.win.n+' days</li>'
     :'<li data-k="soon"><span class="pill w">not set</span> Days ahead that count as due soon \u00b7 <a href="#/compliance" data-change-window="compliance.due_soon_days">set it</a></li>')
   +'<li data-k="none">'+jumpPill('',n.none,'#compState li[data-state=none]','expiry not stated')+' expiry not stated</li>'
   +'<li data-k="late">'+jumpPill('no',n.late,'#compState li[data-state=late]','overdue')+' overdue</li></ul>'
   +(c.items.length?'<p class="mut">'+n.ok+' of '+c.items.length+' in date ('+Math.round(100*n.ok/c.items.length)+'%).</p>':'<p class="mut">No requirements listed yet.</p>')
   +Object.keys(by).sort().map(function(a){ return '<h4>'+esc(a)+'</h4><ul class="ctl">'+by[a].slice().sort(function(p,q){ return CRED_ORDER[p.state]-CRED_ORDER[q.state]||(p.label<q.label?-1:1); }).map(function(x){
    return '<li data-cred="'+esc(x.id)+'" data-state="'+x.state+'"><b>'+esc(x.label)+'</b> '+(x.state==='ok'?'<span class="pill ok">'+word.ok+'</span>':'<button type="button" class="pill '+pc[x.state]+'" data-renew="'+esc(x.id)+'" aria-label="'+esc((x.missing?'No record':word[x.state])+': '+x.label+', add a renewal')+'">'+(x.missing?'No record':word[x.state])+'</button>')
     +(x.to?' <span class="dpill'+(x.state==='late'?' late':(x.state==='soon'?' soon':''))+'">'+esc(dmyShort(x.to))+'</span>':'')
     +(x.sop?'<br><span class="mut">'+esc(x.sop)+'</span>':'')+(x.src&&hideSource(x.src)?'<br><span class="mut">'+esc(hideSource(x.src))+'</span>':'')+'</li>'; }).join('')+'</ul>'; }).join('')
   +compCredAddHtml();
 return compFold('compState','state','Requirements'+cntPill(n.late,n.late?'need':''),body); }
function compAddBox(k,title,inner){ var open=COMP.addOpen===k?' open':'';
 return '<details class="compadd" data-add="'+k+'"'+open+'><summary class="btn">'+esc(title)+'</summary>'+inner
  +'<p><button type="button" class="btn" data-comp-save="'+k+'">Save</button></p><p class="mut" data-comp-msg="'+k+'" aria-live="polite"></p><div data-comp-proof="'+k+'"></div></details>'; }
function compSel(name,label,opts){ return '<div class="frow"><label>'+esc(label)+' <select name="'+name+'">'+opts.map(function(o){ return '<option value="'+esc(o[0])+'">'+esc(o[1])+'</option>'; }).join('')+'</select></label></div>'; }
function compCredAddHtml(){ var ar=(CD.allAreas||CD.areas||[]).filter(function(a){ return a.id; });
 var cs=(T['BLD-credential.csv']||[]).filter(function(c){ return c.id&&c.label; });
 return compAddBox('credential','Add requirement',compIn('label','What it is')+compIn('issuer','Issued by')
   +compSel('area_id','Where',[['','Whole site']].concat(ar.map(function(a){ return [a.id,a.code||a.label||a.id]; })))+compSel('crucial','Crucial',[['no','No'],['yes','Yes']]))
  +(cs.length?compAddBox('credential_version','Add renewal',compSel('credential_id','What',cs.map(function(c){ return [c.id,c.label]; }))
   +compIn('from_date','Starts','date',' value="'+todayISO()+'"')+compIn('to_date','Ends','date')):''); }
function compRehearsalHtml(){ var r=REHEARSAL;
 return compFold('compRehearsal','rehearsal','Rehearsal',r
  ?'<div id="rhOn"><p><span class="pill w">Rehearsal</span> Nothing is saved.</p>'
   +(r.notes.length?'<ul class="ctl" id="rhList">'+r.notes.map(function(n){ return '<li>'+esc(n)+'</li>'; }).join('')+'</ul>':'')
   +'<div class="frow"><input id="rhNote" type="text" placeholder="practice finding" aria-label="practice finding" style="min-width:14em"> <button type="button" id="rhAdd">Add</button></div>'
   +'<p><button type="button" class="btn" id="rhEnd">End and discard</button></p></div>'
  :'<p class="mut help">A practice inspection. Nothing is saved or counted.</p><p><button type="button" class="btn" id="rhStart">Start a rehearsal</button></p>'); }
function compAccessHtml(){ var u=ownerPageUrl(), ok=!!u, saving=SINK_RE.test(sinkGet(SINK_URL_KEY));
 return compFold('compAccess','access','Who has access',
  '<p class="mut help">Staff and guest codes: see who has one and Revoke it on the owner page.</p>'+(typeof AdminView!=='undefined'&&AdminView.on(T)?'<p><button type="button" class="btn" data-go="admin" data-adm-pre="codes">Codes, inspector and vet: Admin</button></p>':'')
  +(ok?'<p><a class="btn" id="accOpen" href="'+esc(u+'?page=approve')+'" target="_blank" rel="noopener">Open owner page</a></p>'
     :saving?'<p class="mut" id="accOff">Owner page link not set up yet. <a href="#/admin/owner-url">Add it in Settings</a>.</p>'
     :'<p class="mut" id="accOff">Saving is not set up. <a href="#/round">Set it up on The round</a>.</p>')); }
function bindCompliance(){
 Array.prototype.forEach.call(document.querySelectorAll('[data-change-window]'),function(cw){ cw.addEventListener('click',function(e){ e.preventDefault(); var t=document.getElementById('compAdd'); if(!t) return;
  /* open the rule box, pick the rule this link is about, and put the cursor in the number */
  var tp=t.closest('[data-ctab-panel]'); if(tp&&tp.hidden) compTabShow(tp.getAttribute('data-ctab-panel'));
  var d=t.querySelector('details'); if(d) d.open=true; var k=cw.getAttribute('data-change-window'), sel=document.getElementById('brKey'), v=document.getElementById('brVal');
  if(k&&sel&&sel.querySelector('option[value="'+k+'"]')){ sel.value=k; sel.dispatchEvent(new Event('change')); }
  if(t.scrollIntoView) t.scrollIntoView({block:'start'}); if(v) v.focus(); }); });
 Array.prototype.forEach.call(document.querySelectorAll('details.compfold'),function(d){ d.addEventListener('toggle',function(){ COMP.shut[d.dataset.fold]=!d.open; });
  var sm=d.querySelector(':scope > summary'); if(sm) sm.addEventListener('click',function(){ if(d.dataset.fold) COMP.shut[d.dataset.fold]=d.open; }); });   /* the tap notes the new state at once */
 bindRehearsal();
 bindCompAdd();
 bindMeds();
 bindChecksReg();
 bindPhotoReview();
 var aa=document.getElementById('compAsAt'), at=document.getElementById('compAsAtToday');
 if(aa) aa.addEventListener('change',function(){ var v=aa.value; COMP.asAt=/^\d{4}-\d{2}-\d{2}$/.test(v)?v:''; go('compliance',false); });
 if(at) at.addEventListener('click',function(){ COMP.asAt=''; go('compliance',false); });
 var b=document.getElementById('brSave'); if(!b) return;
 b.addEventListener('click',async function(){
  var key=document.getElementById('brKey').value, val=String(document.getElementById('brVal').value||'').trim(),
   from=document.getElementById('brFrom').value, src=document.getElementById('brSrc').value.trim(), msg=document.getElementById('brMsg');
  if(!key){ msg.textContent='Choose a rule.'; return; }
  if(!/^\d{1,3}$/.test(val)||+val<1){ msg.textContent='Type a whole number.'; return; }
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)){ msg.textContent='Choose the date it is in force from.'; return; }
  var last=breedRuleRows(key).slice(-1)[0];
  if(last&&last.effective_from>from){ msg.textContent='This rule already has a version from '+dmy(last.effective_from)+'. A change must start on or after that date.'; return; }   /* the same day is a same-day change */
  b.disabled=true; msg.textContent=SAVING_MSG;
  var r=await sinkPost('breeding_rule',{rule_key:key,value:val,effective_from:from,source:src});
  b.disabled=false; showSave(msg,sinkMsg(r));
  if(r.ok&&r.result&&r.result.status==='saved'){
   (T['BLD-breeding_rule.csv']=T['BLD-breeding_rule.csv']||[]).push({id:r.result.id||'',rule_key:key,value:String(+val),effective_from:from,source:src,set_at:r.result.at||''});
   CD._built=(CD._built||0)+1; go('compliance',false);
   showSave(document.getElementById('brMsg'),'Saved '+clockNow());
  }
 });
}
