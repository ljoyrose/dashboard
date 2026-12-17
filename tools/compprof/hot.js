// CPU profile of the Compliance jobs build and navPatch on the invented live-sized data (no throttling), self time by function.
const path=require('path');const fs=require('fs');
process.argv[2]='4g';
const P=require('./profile-lib.js');
(async()=>{
 const {chromium}=require('playwright');const b=await chromium.launch();
 const want=await P.discover(b);
 const env=await P.setup(b,want,{on:false,cpu:false});const {page,cdp}=env;
 await page.addInitScript((sc)=>{localStorage.setItem('ljr-dash-auth',JSON.stringify({access_token:'FAKE-TEST-TOKEN',expires_at:Date.now()+3600e3,scope:sc}));},P.scope());
 await page.goto('http://127.0.0.1:4951/dashboard/cdhub/#/compliance');
 await page.waitForFunction(()=>window.__P&&__P.ev.some(e=>e[0]==='compliance-shown')&&LOAD.later==='ok'&&!READING,null,{timeout:600000});
 await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:200});
 for(const [name,expr] of [['jobs','BLDJobsView.complianceHtml(compJobsV(),cntPill).length'],['navPatch','navPatch()'],['jobcal','jobCalHtml().length']]){
  await cdp.send('Profiler.start');
  const t=await page.evaluate(`(()=>{var t=performance.now();${expr};return performance.now()-t})()`);
  const {profile}=await cdp.send('Profiler.stop');
  const self={};const byId={};profile.nodes.forEach(n=>byId[n.id]=n);
  const dt=profile.timeDeltas;const cnt={};profile.samples.forEach((s,i)=>{cnt[s]=(cnt[s]||0)+(dt[i]||0);});
  for(const id in cnt){const n=byId[id];const cf=n.callFrame;const k=cf.functionName+' '+cf.url.split('/').slice(-1)[0]+':'+(cf.lineNumber+1);self[k]=(self[k]||0)+cnt[id]/1000;}
  console.log('==',name,Math.round(t),'ms');Object.entries(self).sort((a,b)=>b[1]-a[1]).slice(0,12).forEach(([k,v])=>console.log(Math.round(v),k));
 }
 await b.close();
})();
