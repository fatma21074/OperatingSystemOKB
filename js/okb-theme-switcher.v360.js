/* OKB v360 optional theme switcher. Does not modify the original Ocean Neon stylesheet or main JS. */
(function () {
  'use strict';
  var KEY='okb_visual_skin_v360';
  var root=document.documentElement;
  var chooser=document.getElementById('okbSkinMenu');
  var trigger=document.getElementById('okbSkinToggle');
  function normalize(skin){return skin==='arctic'||skin==='gold'?skin:'ocean';}
  function read(){try{return normalize(localStorage.getItem(KEY));}catch(e){return 'ocean';}}
  function setSkin(skin,persist){
    skin=normalize(skin);
    var previousChartTheme=root.getAttribute('data-theme');
    // v384: Avoid redundant root attribute writes on repeated selections.
    // A write to <html> can invalidate CSS selectors across the whole app.
    // Keep exactly the same effective attributes and chart palette as v380.
    // Preserve Ocean's missing attribute and Arctic's exact legacy marker.
    if(skin==='arctic'||skin==='gold'){
      if(root.getAttribute('data-okb-skin')!==skin)root.setAttribute('data-okb-skin',skin);
    }else if(root.hasAttribute('data-okb-skin')){
      root.removeAttribute('data-okb-skin');
    }
    if(root.getAttribute('data-theme')!=='dark')root.setAttribute('data-theme','dark');
    // v433: Keep the exact same theme state, but avoid redundant writes.
    // These checks only affect presentation metadata and the existing theme keys.
    try {
      var sessionSkin=skin==='arctic'?'light':'dark';
      if(sessionStorage.getItem('okb_theme')!==sessionSkin)sessionStorage.setItem('okb_theme',sessionSkin);
    }catch(e){}
    if(persist){try{if(localStorage.getItem(KEY)!==skin)localStorage.setItem(KEY,skin);}catch(e){}}
    if(chooser){chooser.querySelectorAll('[data-skin]').forEach(function(el){
      var checked=el.getAttribute('data-skin')===skin?'true':'false';
      if(el.getAttribute('aria-checked')!==checked)el.setAttribute('aria-checked',checked);
    });}
    if(trigger){
      var label='اختيار الثيم - '+(skin==='arctic'?'Light Edition':skin==='gold'?'Black & Gold':'Ocean Neon');
      if(trigger.getAttribute('aria-label')!==label)trigger.setAttribute('aria-label',label);
    }
    // v380: Both OKB skins intentionally retain the same native dark Chart.js palette.
    // Never redraw every report chart for a CSS-only skin change. A palette
    // correction (e.g. first boot after a saved light session) updates only
    // charts that are actually visible, without animation.
    if(previousChartTheme!=='dark'){
      if(typeof updateChartsTheme==='function'){try{updateChartsTheme('dark');}catch(e){}}
      try {
        if(typeof charts!=='undefined' && charts){
          Object.keys(charts).forEach(function(k){
            var chart=charts[k];
            if(chart && typeof chart.update==='function' && chart.canvas &&
               chart.canvas.getClientRects().length){chart.update('none');}
          });
        }
      }catch(e){}
    }
  }
  function close(){if(chooser)chooser.hidden=true;if(trigger)trigger.setAttribute('aria-expanded','false');}
  function toggleMenu(e){if(e){e.preventDefault();e.stopPropagation();}if(!chooser)return;chooser.hidden=!chooser.hidden;if(trigger)trigger.setAttribute('aria-expanded',String(!chooser.hidden));}
  // v367: visual-only marker for the four approved branch views. No API calls or order hooks.
  var pilotBranchPage=document.getElementById('branchPage');
  var pilotBranchTitle=document.getElementById('branchPageTitle');
  function syncBranchLightPilot(){
    if(!pilotBranchPage || !pilotBranchTitle)return;
    var title=String(pilotBranchTitle.textContent||'');
    var branch='';
    if(/فرع\s+المنصورة/.test(title))branch='mansoura';
    else if(/فرع\s+مدينة نصر/.test(title))branch='nasr';
    else if(/فرع\s+(?:الإسكندرية|اسكندرية)/.test(title))branch='alex';
    else if(/فرع\s+طنطا/.test(title))branch='tanta';
    if(branch && !pilotBranchPage.classList.contains('hidden')){
      pilotBranchPage.setAttribute('data-okb-light-branch',branch);
    }else{
      pilotBranchPage.removeAttribute('data-okb-light-branch');
    }
  }
  if(pilotBranchPage && pilotBranchTitle && typeof MutationObserver!=='undefined'){
    new MutationObserver(syncBranchLightPilot).observe(pilotBranchPage,{attributes:true,attributeFilter:['class']});
    new MutationObserver(syncBranchLightPilot).observe(pilotBranchTitle,{childList:true,characterData:true,subtree:true});
    syncBranchLightPilot();
  }
  window.OKBTheme={toggleMenu:toggleMenu,select:function(skin){setSkin(skin,true);close();},get:read};
  setSkin(read(),false);
  document.addEventListener('click',function(e){if(!e.target.closest('.okb-skin-switcher'))close();});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')close();});
})();
