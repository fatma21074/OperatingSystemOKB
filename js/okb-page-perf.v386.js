/* OKB v386 — Opt-in performance measurements for Product Reports and Branch Dashboard.
   Enabled ONLY with ?okbPerf=1. No database calls, customer data, storage writes,
   DOM mutation, or application logic change in normal use. */
(function(){
'use strict';
if(new URLSearchParams(location.search).get('okbPerf')!=='1')return;
var observations=[],limit=600, enabled=true;
var targets={
 showProductReportsPage:'product.open',loadProductReportOrders:'product.fetch',
 populateProductReportFilters:'product.filters',buildProductReportData:'product.build',
 updateProductReportKPIs:'product.kpis',renderProductReportTable:'product.table',
 renderProductReportsChart:'product.chart',renderProductReports:'product.render',
 openBranchPage:'branch.open',loadOKBItems:'shared.items',
 loadBranchOrders:'branch.fetch',loadBranchDailyLocks:'branch.locks',
 renderBranchOrders:'branch.table',
 // v429: opt-in read-only diagnostics for high-usage reports.
 showActivityLogPage:'activity.open',loadActivityLogs:'activity.fetch',
 renderActivityLogs:'activity.table',renderActivityLogPagination:'activity.pagination',
 showOKBStoresReportPage:'abnormal.open',loadOKBStoresReport:'abnormal.fetch',
 renderOKBStoresReport:'abnormal.render',
 loadDailyReportRange:'daily.load',fetchDailyReportOrders:'daily.fetch',
 renderDailyReportTable:'daily.table',getDailyReportFilteredOrders:'daily.filter',
 showCommissionPage:'commission.open',loadCommissionDashboard:'commission.load',
 fetchCommissionOrdersForRange:'commission.fetch'
};
function write(row){
 if(!enabled)return;
 observations.push(row);
 if(observations.length>limit)observations.shift();
}
function finish(stage,started,success){
 write({kind:'stage',stage:stage,ms:Math.round((performance.now()-started)*100)/100,ok:success});
}
function timed(stage,original){
 var wrapped=function(){
  if(!enabled)return original.apply(this,arguments);
  var started=performance.now(),result;
  try{result=original.apply(this,arguments);}catch(e){finish(stage,started,false);throw e;}
  if(result&&typeof result.then==='function'){
   // Preserve the original result and error propagation. Instrumentation is opt-in.
   return result.then(function(value){finish(stage,started,true);return value;},
                      function(error){finish(stage,started,false);throw error;});
  }
  finish(stage,started,true);
  return result;
 };
 wrapped.__okbStage=stage;
 return wrapped;
}
// Function declarations in the classic main.js script are exposed as global functions.
Object.keys(targets).forEach(function(name){
 var original=window[name];
 if(typeof original!=='function'||original.__okbStage)return;
 try{window[name]=timed(targets[name],original);}catch(_){/* do not interfere */}
});
function activePage(){
 try{
  var product=document.getElementById('productReportsPage');
  if(product&&!product.classList.contains('hidden'))return 'product';
  var reportPages={activityLogPage:'activity',okbStoresReportPage:'abnormal',
   dailyReportPage:'daily',commissionPage:'commission'};
  for(var id in reportPages){
   var page=document.getElementById(id);
   if(page&&!page.classList.contains('hidden'))return reportPages[id];
  }
  var branch=document.getElementById('branchPage');
  if(branch&&!branch.classList.contains('hidden'))return 'branch';
 }catch(_){}
 return 'other';
}
function resourceLabel(url){
 try{
  var path=new URL(url,location.href).pathname;
  if(!/\/rest\/v1\//.test(path))return null;
  var table=path.split('/rest/v1/')[1].split('/')[0].split('?')[0];
  // Aggregate *only* table categories. Never retain URL, request parameters or values.
  return ['orders','items','branch_daily_locks','daily_locks'].includes(table)?table:'other-db';
 }catch(_){return null;}
}
var observer=null;
try{
 observer=new PerformanceObserver(function(list){
  list.getEntries().forEach(function(entry){
   var label=resourceLabel(entry.name);if(!label)return;
   write({kind:'resource',stage:label,page:activePage(),
    ms:Math.round(entry.duration*100)/100,
    bytes:entry.transferSize>0?Math.round(entry.transferSize):null,
    decoded:entry.decodedBodySize>0?Math.round(entry.decodedBodySize):null});
  });
 });
 observer.observe({type:'resource',buffered:false});
}catch(_){observer=null;}
function quantile(a,q){return a.length?a[Math.min(a.length-1,Math.max(0,Math.ceil(q*a.length)-1))]:null;}
function summary(){
 var groups={};
 observations.forEach(function(r){
  var key=r.kind+':'+r.stage+(r.kind==='resource'?':'+r.page:'');
  if(!groups[key])groups[key]={name:key,samples:0,errors:0,durations:[],bytes:0,measuredBytes:0,unknownBytes:0};
  var g=groups[key];g.samples++;g.durations.push(r.ms);
  if(r.ok===false)g.errors++;
  if(r.kind==='resource'){
   if(r.bytes===null)g.unknownBytes++;else{g.bytes+=r.bytes;g.measuredBytes++;}
  }
 });
 return Object.values(groups).map(function(g){
  g.durations.sort(function(a,b){return a-b;});
  return {metric:g.name,count:g.samples,medianMs:quantile(g.durations,.5),p95Ms:quantile(g.durations,.95),
   maxMs:g.durations.length?g.durations[g.durations.length-1]:null,errors:g.errors,
   transferKB:g.measuredBytes?Math.round(g.bytes/1024*10)/10:null,unmeasured:g.unknownBytes};
 });
}
window.OKBPagePerf={
 report:function(){var rows=summary();console.table(rows);console.info('[OKB v386] Resource Timing transferSize may be unavailable for cross-origin calls; null is NOT zero egress. Async stages include awaited child operations; stage times overlap.');return rows;},
 clear:function(){observations.length=0;},
 stop:function(){enabled=false;if(observer)observer.disconnect();},
 events:function(){return observations.slice();}
};
console.info('[OKB v429] Branch and report profiler active. Open pages, then call OKBPagePerf.report().');
})();
