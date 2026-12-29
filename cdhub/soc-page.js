/* Socialisation page glue for CD Hub (16 Dec 2026): socView, the Drive photo listing and pageSoc, moved out of index.html
 * so they load with soc-plan.js (LAZY.soc) instead of on every open. They use the hub's own globals (T, CD, sinkPost, go and
 * the rest), as the code did when it sat in the page. */
function socView(){
 var dogs=(CD.dogs||[]).filter(function(d){ return d.area_id&&!d.off&&!hubGone(d); }).map(function(d){ return {id:d.id,name:nameOf(d.id)||d.name||'',litter_id:d.birthLitter||'',dob:d.dob||'',puppy:pupOnSite(d)}; });
 var cap=0; try{ cap=fileRules().maxBytes||0; }catch(e){ cap=0; }
 return {today:todayISO(),litters:currentLitters().map(function(l){ return Object.assign({},l,{name:litName(l)}); }),dogs:dogs,pups:dogs.filter(function(d){ return d.litter_id; }),logs:T['BLD-check_log.csv']||[],types:T['BLD-check_type.csv']||[],rules:T['BLD-breeding_rule.csv']||[],files:T['BLD-files.csv']||[],links:T['BLD-links.csv']||[],maxBytes:cap,esc:esc,dmy:ukDate};
}
async function socDriveQuery(query, fields, opt){
 opt=opt||{};
 if(opt.onePage){
  var one=new URLSearchParams({q:query, fields:'nextPageToken,files('+fields+')', pageSize:'100', supportsAllDrives:'true', includeItemsFromAllDrives:'true', corpora:'allDrives'});
  if(opt.pageToken) one.set('pageToken', opt.pageToken);
  var page=await gget(DRIVE+'?'+one.toString());
  var rows=page.files||[];
  rows.nextPageToken=page.nextPageToken||'';
  return rows;
 }
 var out=[], pt=opt.pageToken||'', limit=opt.limit==null?400:opt.limit;
 do{
  var p=new URLSearchParams({q:query, fields:'nextPageToken,files('+fields+')', pageSize:'100', supportsAllDrives:'true', includeItemsFromAllDrives:'true', corpora:'allDrives'});
  if(pt) p.set('pageToken', pt);
  var r=await gget(DRIVE+'?'+p.toString());
  out=out.concat(r.files||[]); pt=r.nextPageToken||'';
 }while(pt&&out.length<limit);
 out.nextPageToken=pt;
 return out;
}
async function socDriveSocial(start){
 if(!TOKEN||Date.now()>TOKEN_EXP) return {error:'Sign in to read Drive.'};
 var roots=await socDriveQuery("name = 'EN/SOC_proof' and mimeType = 'application/vnd.google-apps.folder' and trashed = false", 'id,name');
 if(!roots.length) return {error:'No folder named EN/SOC_proof was found for this sign-in.'};
 var kids=await socDriveQuery("'"+roots[0].id+"' in parents and trashed = false", 'id,name,mimeType');
 var folders=kids.filter(function(f){ return f.mimeType==='application/vnd.google-apps.folder'; });
 if(!folders.length) folders=[roots[0]];
 var known={};
 (T['BLD-files.csv']||[]).forEach(function(f){
  var id=String(f.drive_file_id||''), m=String(f.url||'').match(/\/file\/d\/([^/?]+)/);
  if(m) id=id||m[1];
  if(id) known[id]=1;
 });
 var fromFolder=start&&start.folder||0;
 var files=[], capped=false, next=null;
 for(var i=fromFolder;i<folders.length && !capped;i++){
  var token=i===fromFolder&&start?start.pageToken||'':'';
  while(!capped){
   var pics=await socDriveQuery("'"+folders[i].id+"' in parents and trashed = false", 'id,name,mimeType,imageMediaMetadata', {pageToken:token, onePage:true});
   for(var j=0;j<pics.length;j++){
    var p=pics[j];
    if(String(p.mimeType||'').indexOf('image/')!==0 && String(p.mimeType||'').indexOf('video/')!==0) continue;
    if(known[p.id]) continue;
    var time=p.imageMediaMetadata&&p.imageMediaMetadata.time;
    files.push({id:p.id, name:p.name, mime:p.mimeType, folder:folders[i].name, capture:time||'', url:'https://drive.google.com/file/d/'+p.id+'/view'});
   }
   if(pics.nextPageToken && files.length>=80){ capped=true; next={folder:i, pageToken:pics.nextPageToken}; break; }
   if(!pics.nextPageToken) break;
   token=pics.nextPageToken;
  }
 }
 return {files:files, capped:capped, next:next};
}
function pageSoc(){
 if(typeof BLDSocPlan==='undefined') return '<p>This page could not load.</p>';
 var ctx=socView();
 setTimeout(function(){ var root=document.querySelector('.soc-page'); if(root) BLDSocPlan.bind(root, ctx, {
  saveLog:function(fields){ return sinkPost('check_log', fields).then(function(r){
   if(r&&r.ok&&r.result&&r.result.id) (T['BLD-check_log.csv']=T['BLD-check_log.csv']||[]).push(Object.assign({id:r.result.id,taken_by:r.result.who||'',taken_at:r.result.at||''}, fields));
   return r; }); },
  saveRule:function(key, value){ return sinkPost('breeding_rule', {rule_key:key, value:value, effective_from:todayISO(), source:'Socialisation plan'}).then(function(r){
   if(r&&r.ok) (T['BLD-breeding_rule.csv']=T['BLD-breeding_rule.csv']||[]).push({id:(r.result&&r.result.id)||'',rule_key:key,value:value,effective_from:todayISO(),source:'Socialisation plan',to_date:''});
   return r; }); },
  saveFile:function(fields){ return sinkAct('file_add', fields).then(function(r){
   if(r&&r.ok&&r.result&&r.result.id) (T['BLD-files.csv']=T['BLD-files.csv']||[]).push({id:r.result.id, kind:fields.kind, url:fields.url||'', name:fields.name||'', mime:fields.mime||'', taken_on:fields.taken_on||'', drive_file_id:r.result.drive_file_id||''});
   return r; }); },
  saveVideo:function(fields){ return sinkAct('subject_video', fields).then(function(r){
   if(r&&r.ok&&r.result&&r.result.id) (T['BLD-subject_video.csv']=T['BLD-subject_video.csv']||[]).push({id:r.result.id, subject_id:fields.subject_id, video_url:fields.video_url, title:fields.title||'', active:'yes'});
   return r; }); },
  listSocial:function(start){ return socDriveSocial(start); },
  linkFile:function(logId, fileId, day){ return sinkAct('link_add', {from_table:'check_log', from_id:logId, role:'evidence', to_table:'files', to_id:fileId, from_date:day||todayISO(), source:'Socialisation photo'}).then(function(r){
   if(r&&r.ok) (T['BLD-links.csv']=T['BLD-links.csv']||[]).push({id:(r.result&&r.result.id)||'',from_table:'check_log',from_id:logId,role:'evidence',to_table:'files',to_id:fileId,from_date:day||todayISO()});
   return r; }); },
  redraw:function(){ go('soc', false); }
 }); }, 0);
 return BLDSocPlan.pageHtml(ctx);
}
