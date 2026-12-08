(() => {
 'use strict';
 const routes=[
  ['teambuilder','edit','Teambuilder','Editor de equipos'],
  ['ladder','trophy','Ladder','Clasificación'],
  ['view-tournaments-all','flag','Tournaments','Torneos'],
  ['plus','settings','Animations','Animaciones'],
  ['battles','play','Watch a battle','Ver un combate'],
  ['users','search','Find a user','Buscar un usuario'],
  ['view-friends-all','users','Friends','Amigos'],
  ['resources','book','Info & Resources','Información y recursos'],
 ];
 const tr=(en,es)=>window.okayuI18n.phrase(en,es);
 const html=document.documentElement;
 let frame,language,currentMenu,background;
 let needsBackground=true;
 function element(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  if(text)node.textContent=text;
  return node;
 }
 function control(label,glyph,action,cls=''){
  const button=element('button','okayu-home-control '+cls);
  button.type='button';
  button.append(window.okayuMenuIcon(glyph),element('span','',label));
  button.onclick=event=>{event.stopPropagation();action();};
  return button;
 }
 function toggleNews(show){
  const root=document.getElementById('room-');
  root?.toggleAttribute('data-okayu-home-notices',show);
  currentMenu?.querySelector('.okayu-news-toggle')?.setAttribute('aria-expanded',String(show));
 }
 function build(menu){
  function openRoom(id) {
   const link=menu.querySelector('a[href="'+id+'"]');
   if(link){link.click();return;}
   PS.join(id,{autofocus:true});
  }
  const nav=element('nav','okayu-home-nav');
  nav.setAttribute('aria-label',tr('Main menu','Menú principal'));
  const active=control(tr('Play online','Combate online'),'team',()=>{
   window.okayuSpritePreview?.setScope('online');
   toggleNews(false);
   menu.querySelector('form.menugroup button[name=format]')?.focus();
  },'okayu-home-current');
  active.setAttribute('aria-current','page');
  const offline=control(tr('Play offline','Combate offline'),'team',()=>window.okayuOffline?.open());
  offline.dataset.okayuOfflineEntry='';
  nav.append(active,offline,...routes.map(([id,glyph,en,es])=>control(tr(en,es),glyph,()=>{
   if(id==='plus')document.dispatchEvent(new CustomEvent('phd-open-settings'));
   else openRoom(id);
  })));
  const hero=element('section','okayu-home-hero');
  const banner=element('div','okayu-home-hero-banner');
  banner.append(window.okayuMenuIcon('team'),element('h1','',tr('Quick battle','Combate rápido')),
   element('p','',tr('Find a random opponent','Busca un rival al azar y combate.')));
  hero.append(banner);
  const footer=element('div','okayu-home-footer');
  const rooms=control(tr('Chat rooms','Salas de chat'),'plus',()=>openRoom('rooms'));
  const updates=control(tr('News and messages','Noticias y mensajes'),'chat',
   ()=>toggleNews(!document.getElementById('room-').hasAttribute('data-okayu-home-notices')),'okayu-news-toggle');
  updates.setAttribute('aria-expanded','false');
  footer.append(rooms,updates);
  const close=control(tr('Close','Cerrar'),'back',()=>toggleNews(false),'okayu-home-notice-close');
  menu.append(nav,hero,footer,close);
 }
 function update(){
  frame=0;
  const home=PS.panel===PS.mainmenu;
  html.toggleAttribute('data-okayu-home',home);
  const root=document.getElementById('room-');
  const logo=document.querySelector('#header img.logo');
  if(logo&&logo.alt!=='Pokemon Okayu')logo.alt='Pokemon Okayu';
  if(!home){
   needsBackground=true;
   if(root?.hasAttribute('data-okayu-home-notices'))toggleNews(false);
   return;
  }
  const menu=root?.querySelector('div.mainmenu:has(>.mainmenu-left)');
  if(!menu)return;
  if(currentMenu!==menu||language!==window.okayuI18n.language()||!menu.querySelector('.okayu-home-nav')){
   const scroll=root.scrollTop;
   menu.querySelectorAll('.okayu-home-nav,.okayu-home-hero,.okayu-home-footer,.okayu-home-notice-close').forEach(el=>el.remove());
   currentMenu=menu;
   language=window.okayuI18n.language();
   build(menu);
   if(scroll)root.scrollTop=0;
  }
  const hero=menu.querySelector('.okayu-home-hero');
  if(needsBackground&&window.okayuBackgrounds){
   background=okayuBackgrounds.randomHome(background);
   needsBackground=false;
  }
  if(hero&&background&&hero.dataset.background!==background){
   hero.dataset.background=background;
   hero.style.setProperty('--home-hero-image','url("/plus/bg/'+background+'")');
  }
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(update);}
 window.okayuHome={back(){
  const root=document.getElementById('room-');
  if(PS.panel!==PS.mainmenu||!root?.hasAttribute('data-okayu-home-notices'))return false;
  toggleNews(false);
  return true;
 }};
 function start(){
  PS.subscribe(schedule);
  addEventListener('okayu:locale',schedule);
  addEventListener('okayu:resume',()=>{if(PS.panel===PS.mainmenu){needsBackground=true;schedule();}});
  new MutationObserver(schedule).observe(document.getElementById('ps-frame')||document.body,{childList:true,subtree:true});
  schedule();
 }
 if(window.PS)start();else addEventListener('load',start,{once:true});
 document.addEventListener('click',event=>{
  const link=event.target.closest?.('#room- .mainmenu-footer > small > a[href]');
  if(!link)return;
  const url=new URL(link.href);
  if(url.protocol!=='https:')return;
  event.preventDefault();
  event.stopImmediatePropagation();
  window.okayuBridge.request('reference.open',url.href).catch(()=>PS.alert(
   tr('Could not open the page.','No se pudo abrir la página.')
  ));
 },true);
})();
