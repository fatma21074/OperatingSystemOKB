/* v384 — Opt-in client-only performance diagnostics.
   Enable with ?okbPerf=1; run OKBPerf.report() in DevTools.
   No network calls, storage writes, or user/order values collected. */
(function(){
'use strict';
if(!/(?:^|[?&])okbPerf=1(?:&|$)/.test(location.search.slice(1)))return;
var records=[], max=250, running=true;
function store(kind, data){
 if(!running)return;
 records.push(Object.assign({kind:kind,at:Math.round(performance.now())},data));
 if(records.length>max)records.shift();
}
var observer=null;
try{
 if(typeof PerformanceObserver==='function' && PerformanceObserver.supportedEntryTypes && PerformanceObserver.supportedEntryTypes.indexOf('longtask')!==-1){
  observer=new PerformanceObserver(function(list){list.getEntries().forEach(function(e){store('longtask',{duration:Math.round(e.duration)});});});
  observer.observe({entryTypes:['longtask']});
 }
}catch(_){observer=null;}
// Measure responsiveness for interactions without reading customer data or text.
var target=null, start=0;
document.addEventListener('pointerover',function(e){
 if(!running || e.pointerType==='touch')return;
 var el=e.target.closest && e.target.closest('button,[role="button"]');
 if(!el || (target===el))return;
 target=el;start=performance.now();
 requestAnimationFrame(function(){
  requestAnimationFrame(function(){
   if(target!==el)return;
   var id=el.id || (el.classList && el.classList[0]) || el.tagName.toLowerCase();
   store('hover-frame',{element:String(id).slice(0,60),duration:Math.round(performance.now()-start)});
  });
 });
},true);
document.addEventListener('pointerout',function(e){if(target && !target.contains(e.relatedTarget))target=null;},true);
var originalSelect=null;
function hookTheme(){
 if(!window.OKBTheme || typeof window.OKBTheme.select!=='function')return;
 if(window.OKBTheme.select.__okbMeasured)return;
 originalSelect=window.OKBTheme.select;
 var measured=function(skin){
  var start=performance.now(),result=originalSelect.apply(this,arguments);
  requestAnimationFrame(function(){requestAnimationFrame(function(){store('theme-frame',{duration:Math.round(performance.now()-start)});});});
  return result;
 };
 measured.__okbMeasured=true;
 window.OKBTheme.select=measured;
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',hookTheme,{once:true});else hookTheme();
window.OKBPerf={
 report:function(){
  var summary={};
  ['hover-frame','theme-frame','longtask'].forEach(function(kind){
   var values=records.filter(function(r){return r.kind===kind;}).map(function(r){return r.duration;}).sort(function(a,b){return a-b;});
   summary[kind]={count:values.length,median:values.length?values[Math.floor((values.length-1)/2)]:null,p95:values.length?values[Math.ceil(values.length*.95)-1]:null,max:values.length?values[values.length-1]:null};
  });
  console.table(summary);return summary;
 },
 stop:function(){running=false;if(observer)observer.disconnect();},
 clear:function(){records.length=0;},
 // No customer identifiers or values in returned events.
 events:function(){return records.slice();}
};
console.info('[OKB Performance] Diagnostics active. Use OKBPerf.report().');
})();
