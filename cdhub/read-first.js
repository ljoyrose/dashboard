/* Read first (17 Dec 2026, Compliance slow on 4G), owner page, loaded only while a later page with its own list
 * (PAGE_SKIP in index.html) waits for its tables. Its later tables move up the read queue, behind the first-screen
 * files (it needs those too) and ahead of the later tables it does not read; its lazy parts start loading now.
 * It only reorders: the page still opens only once its own tables are in (pageReady). */
function readFirst(id){
  var s=PAGE_SKIP[id], q=QSLOT&&QSLOT.q;
  if(!s) return;
  if(q){
    var rank=function(it){ return !LATER[it.key]?0:s.test(it.key)?2:1; };
    var order=[0,1,2].map(function(r){ return q.filter(function(it){ return rank(it)===r; }); });
    q.splice.apply(q,[0,q.length].concat(order[0],order[1],order[2]));
  }
  (LAZY_FOR[id]||[]).forEach(function(k){ BLDLazy.load(LAZY[k].src).catch(function(){}); });
}
