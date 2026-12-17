/*!
 * BLDVaxSaves - the dog card's vaccination saves, loaded on first use (17 Dec 2026): Add vaccination, Archive (hide, kept),
 * Delete forever (the owner's own button, 17 Nov 2026) and Next dose not needed. Uses the hub page's own helpers (CD, T,
 * sinkAct, drawDogs, vaxReopen, showSave, sinkMsg, hubProofOffer). No names in here.
 * Next dose not needed (the owner 17 Dec 2026: every due item gets Complete and Not needed; Not needed never counts as missing):
 * a vaccination row, event_kind next_dose_not_needed, next_due_on_card = the due date it covers; the script writes who in source.
 * Undo archives that marker (vaccination_void, no confirm; the row stays). The card changes only when the answer is saved.
 */
(function (root) {
  'use strict';
  function state(j) { return j && j.ok && j.result && j.result.status === 'saved' ? 'saved' : j && j.ok && j.result && j.result.status === 'queued' ? 'queued' : j && j.kept ? 'kept' : 'refused'; }
  function say(b, dog, t) { var c = document.querySelector('#rows article.dc[data-dog="' + dog + '"] [data-vax-msg]'); if (c) c.textContent = t; else if (b) b.textContent = t; }
  function told(st, j) { return st === 'queued' ? 'Sent, waiting for approval' : st === 'kept' ? 'Waiting to send: the card changes once it is saved' : 'Not saved: ' + ((j && j.message) || 'try again'); }
  /** Add vaccination (the form under the list). */
  async function add(f) {
  var vid=f.getAttribute('data-vax-form'), vmsg=f.parentNode.querySelector('[data-vax-msg]'), vb=f.querySelector('button[type=submit]');
  var covers=Array.prototype.filter.call(f.querySelectorAll('input[name=covers]'),function(x){return x.checked;}).map(function(x){return x.value;}).join(';');
  var card=String(f.card.value||'').trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(f.on.value)||f.on.value>todayLondon()){ vmsg.textContent='Choose a date, today or earlier.'; return; }
  if(!String(f.product.value||'').trim()){ vmsg.textContent='Say which vaccine.'; return; }
  if(card&&!/^https:\/\//i.test(card)){ vmsg.textContent='The card link must start with https://'; return; }
  vb.disabled=true; vmsg.textContent='Saving\u2026';
  var vr=await sinkAct('vaccination',{subject_id:vid,given_on:f.on.value,product:String(f.product.value).trim(),diseases_covered:covers,practice:String(f.vet.value||'').trim(),certificate_link:card});
  vb.disabled=false;
  if(!vr.ok){ showSave(vmsg,sinkMsg(vr)); return; }
  var vd=CD._byId[vid]; if(vd){ vd.vacc.push({id:(vr.result&&vr.result.id)||'',on:f.on.value,kind:'vaccination',product:String(f.product.value).trim(),covers:covers,vet:String(f.vet.value||'').trim(),card:card,titre:'',protective:'',due:'',dueSrc:''});
   vd.vacc.sort(function(a,b){return a.on<b.on?-1:(a.on>b.on?1:0);}); }
  drawDogs(); vaxReopen(vid,sinkMsg(vr));
  var vm=document.querySelector('#rows article.dc[data-dog="'+vid+'"] [data-vax-msg]'), vrid=vr.result&&vr.result.id;
  if(vm&&vrid&&vr.result.status!=='queued') hubProofOffer(vm,'vaccination',vrid,'vaccination-card.jpg','Vaccination: '+String(f.product.value||'').trim());
  }
  /** Archive or Delete forever one vaccination row. */
  async function archive(b) {
 var del=b.hasAttribute('data-vax-del'), id=b.getAttribute('data-dog'), rid=b.getAttribute(del?'data-vax-del':'data-vax-void'), d=CD._byId[id]; if(!d) return;
 var live=d.vacc||[], arch=(CD.vaxArch=CD.vaxArch||{})[id]=(CD.vaxArch[id]||[]);
 var v=live.filter(function(x){return x.id===rid;})[0]||arch.filter(function(x){return x.id===rid;})[0]; if(!v) return;
 var what=dmy(v.on)+' '+(v.product||'vaccination');
 if(!window.confirm(del?'Delete the '+what+' forever? This cannot be undone.':'Archive the '+what+'? It is hidden from the card and kept.')) return;
 b.disabled=true;
 var r=await sinkAct(del?'vaccination_delete':'vaccination_void',{subject_id:id,id:rid});
 if(!r.ok){ b.disabled=false; var m=b.closest('details.vacc'); m=m&&m.querySelector('[data-vax-msg]'); if(m) showSave(m,sinkMsg(r)); return; }
 d.vacc=live.filter(function(x){return x!==v;}); CD.vaxArch[id]=arch.filter(function(x){return x!==v;});
 if(!del){ CD.vaxArch[id].push(v); CD.vaxArch[id].sort(function(a,b){return a.on<b.on?-1:(a.on>b.on?1:0);}); }
 drawDogs(); vaxReopen(id,(del?'Deleted ':'Archived ')+hhmmNow());
  }
  /** The vaccinations "Next dose not needed" button, or its Undo. */
  async function vax(b) {
    var undo = b.hasAttribute('data-vax-nn-undo'), dog = undo ? b.getAttribute('data-dog') : b.getAttribute('data-vax-nn'), d = CD._byId[dog]; if (!d) return;
    b.disabled = true;
    var due = b.getAttribute('data-nn-due'), id = b.getAttribute('data-vax-nn-undo'), day = todayLondon();
    var j = undo ? await sinkAct('vaccination_void', { subject_id: dog, id: id })
      : await sinkAct('vaccination', { subject_id: dog, event_kind: 'next_dose_not_needed', given_on: day, next_due_on_card: due });
    var st = state(j);
    if (st !== 'saved') { b.disabled = false; say(b, dog, told(st, j)); return; }
    var nn = d.vaxNN = d.vaxNN || [];
    if (undo) d.vaxNN = nn.filter(function (m) { return m.id !== id; });
    else nn.push({ id: j.result.id || '', due: due, on: day, by: j.result.who || '' });
    drawDogs(); vaxReopen(dog, (undo ? 'Undone ' : 'Not needed: saved ') + hhmmNow());
  }
  function click(b) { return b.hasAttribute('data-vax-nn') || b.hasAttribute('data-vax-nn-undo') ? vax(b) : archive(b); }
  root.BLDVaxSaves = { add: add, click: click };
}(typeof self !== 'undefined' ? self : this));
