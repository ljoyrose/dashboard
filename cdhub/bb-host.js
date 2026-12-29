/* CD Hub: Breed Better's save hooks (the owner, 4 Dec 2026). Loaded with Breed Better (LAZY.bb), never on first open
   (OV13: nothing may slow the app). They use the hub's own helpers (sinkPost, sinkAct, switchOn, sinkSwitches, T, CD, build,
   bbSaved ...) and keep the page's copy up to date so Breed Better and the hub's lists show a save at once. */
/* Breed Better set-up (S1, 4 Dec 2026): each table's own switch, from the same status read as Save score */
function bbSetupOn(key){
 var on=switchOn('TABLE_ON_'+key);
 if(on===null&&!SW.busy&&SINK_RE.test(sinkGet(SINK_URL_KEY))) sinkSwitches().then(function(){ if(String(SHOWN||'').split('/')[0]==='breed') go(SHOWN,false); });
 return on; }
/* one set-up row through the table save; the saved row is added to the page's copy so My system shows it at once */
function bbSaveSetup(table,f){
 return sinkPost(table,f).then(function(j){ var r=bbSaved(j), file='BLD-'+table+'.csv';
  (T[file]=T[file]||[]).push(Object.assign({id:r.id,set_on:r.at||''},f)); return r; }); }
/* Breed Better: the animal's own status (owner only, append only): a new subject_status row from a date; the page's copy gets it,
   so Breed Better and the hub's lists read the new status at once */
function bbSaveStatus(f){
 return sinkPost('subject_status',f).then(function(j){ if(j&&j.ok&&j.result&&j.result.status==='queued'&&typeof presWait==='function') presWait('subject_status',{subject_id:f.subject_id,state:f.state,from_date:f.from_date});
  var r=bbSaved(j);
  (T['BLD-subject_status.csv']=T['BLD-subject_status.csv']||[]).push({id:r.id,subject_id:f.subject_id,state:r.state||f.state,from_date:f.from_date,set_on:r.at||''}); }); }
/* Breed Better Add and Edit (the owner, 4 Dec 2026): a new animal through the owner-only subject_create (its first status row,
   Active from today, comes with it); name, sex and date of birth through dog_details. The page's copy is updated too. */
function bbCreateSubject(f){
 var fields={name:String(f.name||'').trim(),sex:f.sex||'',dob:f.dob||'',kind:f.kind||'',species:f.species||'',host:'App, '+BB_NAME};
 if(f.chip) fields.chip_number=String(f.chip).replace(/\s+/g,'');
 return sinkAct('subject_create',fields).then(function(j){
  if(!(j&&j.ok&&j.result&&j.result.status==='saved')){ var e=new Error(j&&j.kept?sinkMsg(j):notSavedMsg(j)); e.fields=(j&&j.fields)||(j&&j.details&&j.details.fields)||{}; throw e; }
  var nid=j.result.id;
  (T['BLD-subject.csv']=T['BLD-subject.csv']||[]).push({id:nid,name:fields.name,sex:fields.sex,dob:fields.dob,kind:fields.kind,neuter_status:'entire',species:fields.species});
  (T['BLD-subject_status.csv']=T['BLD-subject_status.csv']||[]).push({id:'',subject_id:nid,state:'Active',from_date:todayLondon()});
  CD._pups=null; CD._cnt=null; build();
  return {id:nid}; }); }
function bbEditSubject(id,f){
 var send={subject_id:id}; ['name','sex','dob'].forEach(function(k){ if(f[k]!=null) send[k]=f[k]; });
 return sinkAct('dog_details',send).then(function(j){
  if(!(j&&j.ok)) throw new Error(sinkMsg(j||{}));
  (T['BLD-subject.csv']||[]).forEach(function(x){ if(x.id===id){ ['name','sex','dob'].forEach(function(k){ if(send[k]!=null) x[k]=send[k]; }); } });
  var dd=CD._byId&&CD._byId[id]; if(dd){ ['name','sex','dob'].forEach(function(k){ if(send[k]!=null) dd[k]=send[k]; }); } }); }
/* what Breed Better's adapter (bbV in index.html) takes from here */
window.BBHOST={setupOn:bbSetupOn,saveSetup:bbSaveSetup,createSubject:bbCreateSubject,editSubject:bbEditSubject,saveStatus:bbSaveStatus,statusOn:function(){ return bbSetupOn('subject_status'); }};
