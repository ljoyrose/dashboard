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
/* what Breed Better's adapter (bbV in index.html) takes from here */
window.BBHOST={setupOn:bbSetupOn,saveSetup:bbSaveSetup};
