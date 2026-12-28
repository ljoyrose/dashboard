/* Associations page: drawn when it opens (LAZY.buyp). Plain functions on the page's globals, loaded once. */
function pageBuyers(){
 var live=CD.assoc.filter(function(a){return a.status!=='DEFUNCT';});
 var cob=live.filter(function(a){return a.recognises_cobberdog==='true';});
 var h='<h2>Assocs</h2>'
 +'<div class="tiles">'+tile('b6',CD.prospects.length,'prospects logged','')
 +tile('b5',live.length,'live associations','')
 +tile('b2',cob.length,'recognise the Cobberdog','of '+live.length)
 +tile('b3',new Set(CD.assoc.map(function(a){return a.country_iso;})).size,'countries','')+'</div>'
 ;
 if(!CD.prospects.length) h+='<div class="card dash acc4"><h4>No prospects yet</h4>'
  +'</div>';
 h+='<h3><span class="dot" style="background:var(--p2)"></span>Associations</h3>'
 +'<div class="scroll" tabindex="0" role="group" aria-label="Table, scroll sideways for more"><table><thead><tr><th>body</th><th>country</th><th>Cobberdog</th><th>registry</th>'
 +'<th>breeders listed</th><th>directory</th></tr></thead><tbody>';
 live.slice().sort(function(a,b){ return (b.recognises_cobberdog==='true')-(a.recognises_cobberdog==='true') || (a.acronym<b.acronym?-1:1); })
  .forEach(function(a){
  h+='<tr><td><b>'+esc(a.acronym)+'</b><div class="mut">'+esc(a.name)+'</div></td>'
   +'<td>'+flag(a.country_iso)+' '+esc(a.country)+'</td>'
   +'<td>'+(a.recognises_cobberdog==='true'?'<span class="pill ok">yes</span>':'<span class="mut">Labradoodle only</span>')+'</td>'
   +'<td>'+(a.is_registry==='true'?'<span class="pill i">registry</span>':'<span class="mut">club</span>')+'</td>'
   +'<td class="mut">'+esc(a.listed_breeders)+'</td>'
   +'<td>'+(safeUrl(a.directory_url)?'<a href="'+esc(safeUrl(a.directory_url))+'" target="_blank" rel="noopener">open \u2197</a>':'<span class="mut">none</span>')+'</td></tr>'
   +(hn(a.note)?'<tr><td colspan="6" class="mut" style="padding-top:0">'+esc(hn(a.note))+'</td></tr>':'');});
 h+='</tbody></table></div>';
 var dead=CD.assoc.filter(function(a){return a.status==='DEFUNCT';});
 if(dead.length) h+='<div class="card dash"><h4>'+dead.length+' bodies are dead but still linked from breeder sites</h4>'
  +'<p style="margin-bottom:0" class="mut">'+dead.map(function(a){return esc(a.acronym)+(hn(a.note)?': '+esc(hn(a.note)):'');}).join('<br>')+'</p></div>';
 h+='<h3><span class="dot" style="background:var(--p3)"></span>Getting a dog there</h3>'
 +'<p class="mut help">Every sale abroad is a commercial export, even with no money.</p>'
 +'<div class="scroll" tabindex="0" role="group" aria-label="Table, scroll sideways for more"><table><thead><tr><th>to</th><th>difficulty</th><th>lead time</th><th>what is required</th></tr></thead><tbody>';
 CD.exportRoutes.forEach(function(e){
  var cls=e.difficulty==='LOW'?'ok':(e.difficulty==='HIGH'?'no':'w');
  h+='<tr><td>'+flag(e.country_iso)+' <b>'+esc(e.country)+'</b></td>'
   +'<td><span class="pill '+cls+'">'+esc(quiet(e.difficulty))+'</span></td><td class="mut">'+esc(e.lead_time)+'</td>'
   +'<td>'+esc(e.requirement)+(e.conflict?'<div class="mut" style="margin-top:4px"><b>'+esc(e.conflict)+'</b></div>':'')+'</td></tr>';});
 h+='</tbody></table></div>';
 if(CD.prospects.length){
  var cats=CD.categories.filter(function(c){return c.code!=='Not yet categorised';});
  var ctry={}; CD.prospects.forEach(function(p){ if(p.country_iso&&p.country_iso!=='unknown') ctry[p.country_iso]=p.country; });
  h+='<h3><span class="dot" style="background:var(--p6)"></span>Prospects</h3>'
   +fbar({id:'buyers',what:'prospects',q:'bq',count:'bcnt',clear:'bclr',sort:['bsort',[['','strongest signal'],['name','kennel A to Z'],['country','country']]],
     groups:[['Breeder type',fsel('bcat','Breeder type',cats.map(function(c){return '<option value="'+esc(c.code)+'">'+esc(c.code)+'</option>';}).join(''))],
      ['Country',fsel('bctry','Country',Object.keys(ctry).sort().map(function(k){return '<option value="'+k+'">'+flag(k)+' '+esc(ctry[k])+'</option>';}).join('')+'<option value="unknown">country not known</option>')],
      ['Upgrade appetite',fsel('bapp','Upgrade appetite',['HIGHEST','HIGH','MED-HIGH','MED','LOW-MED','LOW','unknown'].map(function(x){return '<option value="'+x+'">'+esc(quiet(x))+'</option>';}).join(''))],
      ['Buyer signal',fsel('bsig','Buyer signal',['VERY STRONG','STRONG','MODERATE','UNKNOWN'].map(function(x){return '<option value="'+x+'">'+esc(quiet(x))+'</option>';}).join(''))],
      ['MDBA number',fsel('bmd','MDBA number','<option value="y">has one</option><option value="n">none found</option>')],
      ['Email',fsel('bem','Email','<option value="y">has an email</option><option value="n">no email</option>')],
      ['Reachable by',fsel('bch','Reachable by',['whatsapp','email','website form','none found'].map(function(x){return '<option value="'+x+'">'+x+'</option>';}).join(''))]]})
   +'<div class="scroll" tabindex="0" role="group" aria-label="Table, scroll sideways for more"><table><thead><tr><th>kennel</th><th>country</th><th>MDBA</th><th>type</th>'
   +'<th>appetite</th><th>contact</th><th>why them</th></tr></thead><tbody id="brows"></tbody></table></div>';
 }
 return h;
}
