(() => {
 'use strict';
 const html=document.documentElement;
 function reveal(){
  const panel=window.PS?.panel;
  const app=document.querySelector('.ps-frame');
  if(!panel||!app||!window.okayuOffline||!html.dataset.showdownProThemeReady||!html.dataset.okayuTheme)return false;
  const room=document.getElementById('room-'+panel.id);
  if(!room?.firstElementChild||!app.contains(room))return false;
  if(panel===PS.mainmenu){
   const menu=room.querySelector('.okayu-home-nav')?.parentElement;
   if(!html.hasAttribute('data-okayu-home')||!menu||getComputedStyle(menu).display!=='grid')return false;
  }

  observer.disconnect();
  document.getElementById('okayu-startup').remove();
  delete html.dataset.okayuStartup;
  window.okayuBridge?.request('ui.surface','default').catch(()=>{});
  return true;
 }

 const observer=new MutationObserver(reveal);
 observer.observe(html,{childList:true,subtree:true,attributes:true,
  attributeFilter:['data-okayu-home','data-showdown-pro-theme-ready','data-okayu-theme']});
 document.addEventListener('DOMContentLoaded',()=>{
  // The deferred scripts are done. Give the dashboard's scheduled render its frame.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   const cover=document.getElementById('okayu-startup');
   if(!cover||reveal())return;
   const locale=window.okayuI18n;
   const spanish=(window.Dex?.text?.getLanguage()||navigator.language).startsWith('es');
   cover.dataset.failed='';
   const message=cover.querySelector('[role="status"]');
   message.textContent=locale?.t('Could not open Pokemon Okayu.') || (spanish?'No se pudo abrir Pokemon Okayu.':'Could not open Pokemon Okayu.');
   const retry=cover.querySelector('button');
   retry.hidden=false;
   retry.textContent=locale?.t('Retry') || (spanish?'Reintentar':'Retry');
   retry.onclick=()=>location.reload();
  }));
 },{once:true});
})();
