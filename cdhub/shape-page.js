/* Table map page: drawn when Table map opens (LAZY.shapep). Plain functions on the page's globals, loaded once. */
function mapModel(){
 var nodes={}, edges=[];
 Object.keys(T||{}).forEach(function(f){
  var rows=T[f]; if(!rows||!rows.length) return;
  var t=f.replace(/^BLD-|\.csv$/g,'');
  if(/^_|^SWEEP|^WORK$|^MAP-/.test(t)) return;
  nodes[t]={id:t,rows:rows.length,in:0,out:0};
 });
 Object.keys(T||{}).forEach(function(f){
  var rows=T[f]; if(!rows||!rows.length) return;
  var t=f.replace(/^BLD-|\.csv$/g,''); if(!nodes[t]) return;
  Object.keys(rows[0]).forEach(function(c){
   var tgt=MAPTGT[c]; if(!tgt||tgt===t||!nodes[tgt]) return;
   var filled=0; for(var i=0;i<rows.length;i++){ if((rows[i][c]||'').trim()) filled++; }
   if(!filled) return;
   edges.push({from:t,to:tgt,col:c,filled:filled,of:rows.length,pct:Math.round(100*filled/rows.length)});
   nodes[tgt].in++; nodes[t].out++;
  });
 });
 return {nodes:nodes,edges:edges};
}
function pageShape(){
 var m=mapModel(), N=m.nodes, E=m.edges;
 var SPINE=['subject','litter','area'];
 var look=Object.keys(N).filter(function(t){return N[t].in>0 && SPINE.indexOf(t)<0;}).sort();
 var ev=Object.keys(N).filter(function(t){return N[t].out>0 && SPINE.indexOf(t)<0 && look.indexOf(t)<0;})
          .sort(function(a,b){return N[b].rows-N[a].rows;});
 var loose=Object.keys(N).filter(function(t){return N[t].in===0&&N[t].out===0;}).sort();

 /* foundation: data model map (records, lookups, events and how full each link is). Real text sizes: the map sits in its own
    sideways-scrolling box, so it is never shrunk below 13px. Colour only in the lines, never the words. */
 var W=1180, PAD=28, colL=PAD+10, colS=430, colE=800, STEP=56, BH=46;
 var rowsH=Math.max(look.length,ev.length,3);
 var H=Math.max(600, 110+rowsH*STEP);
 function box(x,y,w,h,label,sub,cls){
  return '<g><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="12" '+cls+'/>'
   +'<text x="'+(x+12)+'" y="'+(y+20)+'" font-size="14" font-weight="600" fill="currentColor">'+esc(label)+'</text>'
   +(sub?'<text x="'+(x+12)+'" y="'+(y+38)+'" font-size="13" style="fill:var(--muted)">'+esc(sub)+'</text>':'')
   +'</g>';
 }
 var g='';

 var spineY={}, sy=100;
 SPINE.forEach(function(t){
  if(!N[t]) return;
  var h=50+Math.min(34,Math.round(N[t].rows/12));
  spineY[t]=sy+h/2;
  g+=box(colS,sy,260,h,t,N[t].rows+' rows · '+N[t].in+' tables point here',
     'fill="none" style="stroke:var(--ljr-2)" stroke-width="1"');
  sy+=h+30;
 });

 var lookY={};
 look.forEach(function(t,i){ var y=100+i*STEP; lookY[t]=y+BH/2;
  g+=box(colL,y,200,BH,t,plural(+N[t].rows,'row'),'fill="none" style="stroke:var(--press)" stroke-width="1"'); });

 var evY={};
 ev.forEach(function(t,i){ var y=100+i*STEP; evY[t]=y+BH/2;
  g+=box(colE,y,250,BH,t,plural(+N[t].rows,'row'),'fill="none" style="stroke:var(--ljr-5)" stroke-width="1"'); });

 function yOf(t){ return spineY[t]!==undefined?spineY[t]:(lookY[t]!==undefined?lookY[t]:evY[t]); }

 E.forEach(function(e){
  var y1=yOf(e.from), y2=yOf(e.to); if(y1===undefined||y2===undefined) return;
  var x1,x2;
  if(evY[e.from]!==undefined){ x1=colE; x2=colS+260; }
  else if(lookY[e.from]!==undefined){ x1=colL+200; x2=colS; }
  else if(spineY[e.from]!==undefined && lookY[e.to]!==undefined){ x1=colS; x2=colL+200; }
  else { x1=colS; x2=colS+260; }
  var thin=e.pct<25, mid=e.pct<75;
  var col=thin?'var(--ljr-2)':(mid?'var(--ljr-3)':'var(--ljr-5)');
  var mx=(x1+x2)/2;
  g+='<path d="M'+x1+' '+y1+' C'+mx+' '+y1+' '+mx+' '+y2+' '+x2+' '+y2+'" fill="none" style="stroke:'+col+'"'
    +' stroke-width="'+(thin?1:(mid?1.8:2.6))+'"'+(thin?' stroke-dasharray="3 3"':'')+' opacity="'+(thin?.95:.7)+'"/>'
    +'<text x="'+(mx)+'" y="'+((y1+y2)/2-6)+'" font-size="13" text-anchor="middle" fill="currentColor">'+e.pct+'%</text>';
 });
 var svg='<figure style="margin:0"><div class="scroll" tabindex="0" role="group" aria-label="Map, scroll sideways for more"><svg role="img" aria-label="Map of the breeder tables: subject is the spine with '
  +(N.subject?N.subject.in:0)+' tables pointing at it; arrow weight shows how much of each join is actually filled." '
  +'viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'">'
  +'<text x="'+colL+'" y="44" font-size="15" font-weight="600" fill="currentColor">Looked up</text>'
  +'<text x="'+colS+'" y="44" font-size="15" font-weight="600" fill="currentColor">The spine</text>'
  +'<text x="'+colE+'" y="44" font-size="15" font-weight="600" fill="currentColor">What happens to a dog</text>'
  +'<text x="'+colL+'" y="66" font-size="13" style="fill:var(--muted)">colour, markers, products</text>'
  +'<text x="'+colS+'" y="66" font-size="13" style="fill:var(--muted)">what a thing is</text>'
  +'<text x="'+colE+'" y="66" font-size="13" style="fill:var(--muted)">one row per event, never a column</text>'
  +g+'</svg></div><figcaption class="mut" style="margin-top:8px">Line weight and colour are the <b>fill rate</b>, not the relationship: solid green is 75%+ of rows carrying the link, amber 25 to 74%, dashed rose under 25%. Box height is row count. Drawn from the tables loaded on this page.</figcaption></figure>';

 var thin=E.filter(function(e){return e.pct<25;}).sort(function(a,b){return a.pct-b.pct;});
 var h='<h2>Table map</h2>'+'<div class="mecards">'+checksCard()+'</div>'
  +'<p class="note">Who points at whom · rows · <b>how full each link is</b> (a join can be almost empty).</p>'
  +'<div class="card map">'+svg+'</div>'
  +'<div class="card acc2"><h4>Joins that exist but are nearly empty'+cntPill(thin.length)+'</h4>'
  +'<p>These are the ones a flat diagram would draw the same as a full one.</p><div class="scroll" tabindex="0" role="group" aria-label="Table, scroll sideways for more"><table><thead><tr><th>from</th><th>column</th><th>to</th><th>filled</th></tr></thead><tbody>'
  +thin.map(function(e){return '<tr><td>'+esc(e.from)+'</td><td class="mut">'+esc(e.col)+'</td><td>'+esc(e.to)+'</td><td><span class="pill no">'+e.pct+'%</span> '+e.filled+' of '+e.of+'</td></tr>';}).join('')
  +'</tbody></table></div></div>'
  +'<div class="card acc4"><h4>tenant_id is on every table and is deliberately not drawn</h4><p style="margin-bottom:0">All '+Object.keys(N).length+' tables carry it at 100%, so drawing it would add a line to every box and say nothing. It is a band across the whole picture, not a relationship. <b>And one tenant in the data never proves isolation</b> — that needs a second tenant.</p></div>'
  +'<div class="card acc7"><h4>Tables other tables point at that do not exist</h4>'
  +'<p>Dashed, because nothing is there. This is where the picture stops.</p><div class="scroll" tabindex="0" role="group" aria-label="Table, scroll sideways for more"><table><thead><tr><th>table</th><th>pointed at by</th><th>what it would hold</th></tr></thead><tbody>'
  +GHOSTS.map(function(x){return '<tr><td><b>'+esc(x[0])+'</b></td><td><span class="pill no">'+x[1]+' tables</span></td><td class="mut">'+esc(x[2])+'</td></tr>';}).join('')
  +'</tbody></table></div></div>'
  +(loose.length?'<div class="card"><h4>Loaded but joined to nothing'+cntPill(loose.length)+'</h4><p style="margin-bottom:0" class="mut">'+loose.map(esc).join(', ')+'</p></div>':'');
 return h;
}

