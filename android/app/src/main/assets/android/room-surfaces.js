/* Android presentation for the native panels that do not have a dedicated screen. */
(() => {
 'use strict';
 const pages = {
  rooms:['directory','chat','Chat rooms','Salas de chat'],
  battles:['battle-list','play','Watch a battle','Ver un combate'],
  ladder:['rank','trophy','Ladder','Clasificación'],
  ladderformat:['rank','trophy','Ladder','Clasificación'],
  resources:['library','book','Info & Resources','Información y recursos'],
  hellodex:['utility','team','Hellodex','Hellodex'],
  honkdex:['utility','stats','Honkdex','Honkdex'],
  notedex:['utility','edit','Notedex','Notedex'],
 };
 const views = {
  tournaments:['event','flag','Tournaments','Torneos'],
  friends:['social','users','Friends','Amigos'],
  seasonladder:['rank','trophy','Season ladder','Clasificación de temporada'],
  replays:['battle-list','play','Replays','Repeticiones'],
  history:['battle-list','play','Battle history','Historial de combates'],
 };
 const dialogs = {
  user:['users','Find a user','Buscar un usuario'],
  useroptions:['settings','User options','Opciones de usuario'],
  userlist:['users','Users','Usuarios'],
  login:['users','Log in','Iniciar sesión'],
  register:['users','Register','Registrarse'],
  changepassword:['users','Change password','Cambiar contraseña'],
  avatars:['users','Avatar','Avatar'],
  volume:['settings','Volume','Volumen'],
  options:['settings','Options','Opciones'],
  battleoptions:['settings','Battle options','Opciones de combate'],
  forfeit:['leave','Leave battle','Salir del combate'],
  battletimer:['clock','Battle timer','Temporizador de combate'],
  changebackground:['settings','Change background','Cambiar fondo'],
  chatformatting:['chat','Chat formatting','Formato del chat'],
  formatdropdown:['flag','Formats','Formatos'],
  teamdropdown:['team','Teams','Equipos'],
  roomtablist:['folder','Rooms','Salas'],
  rules:['book','Rules','Reglas'],
 };
 const html = document.documentElement;
 const localeControls=new WeakMap();
 let frame;
 let expandedPickers=new Set();
 function phrase(en,es) {
  return window.okayuI18n.phrase(en,es);
 }
 function makeTitle(heading,subtitle,icon) {
  const title=document.createElement('div');
  title.className='okayu-room-title';
  title.append(window.okayuMenuIcon(icon));
  const text=document.createElement('div');
  const h=document.createElement('div');
  h.className='okayu-room-heading';
  h.setAttribute('role','heading');
  h.setAttribute('aria-level','2');
  h.textContent=heading;
  text.append(h);
  if(subtitle&&subtitle!==heading) {
   const p=document.createElement('p');
   p.textContent=subtitle;
   text.append(p);
  }
  title.append(text);
  return title;
 }
 function button(icon,label,action) {
  const control=document.createElement('button');
  control.type='button';
  control.className='okayu-room-action';
  control.append(window.okayuMenuIcon(icon),document.createTextNode(label));
  control.onclick=event=>{event.stopPropagation();action();};
  return control;
 }
 function footer(control) {
  const bar=document.createElement('footer');
  bar.className='okayu-window-footer';
  bar.append(control);
  return bar;
 }
 function header(element,{label,subtitle,icon,action,labelAction,iconAction}) {
  const signature=JSON.stringify([label,subtitle,icon,labelAction]);
  const old=element.querySelector(':scope > .okayu-room-head');
  const oldFooter=element.querySelector(':scope > .okayu-window-footer');
  if(old?.dataset.signature===signature&&oldFooter){
   if(element.lastElementChild!==oldFooter)element.append(oldFooter);
   return;
  }
  old?.remove();
  oldFooter?.remove();
  const bar=document.createElement('header');
  bar.className='okayu-room-head';
  bar.dataset.signature=signature;
  bar.append(makeTitle(label,subtitle,icon));
  element.prepend(bar);
  element.append(footer(button(iconAction,labelAction,action)));
 }
 function descriptorFor(room) {
  if(!room?.id)return null;
  if(room.type==='html')return views[room.id.split('-')[1]]||['library','book','Showdown','Showdown'];
  const base=pages[room.id.split('-')[0]];
  return pages[room.id]||pages[room.type]||(base?.[0]==='utility'?base:null);
 }
 function applyPanel(room) {
  if(!room?.id)return '';
  const element=document.getElementById('room-'+room.id);
  if(!element?.classList.contains('ps-room'))return '';
  const descriptor=descriptorFor(room);
  if(!descriptor&&room.type==='chat') {
   element.dataset.okayuRoomSurface='chat';
   if(!element.querySelector(':scope > .okayu-window-footer')){
    element.append(footer(button('home',phrase('Home','Inicio'),()=>PS.focusRoom(''))));
   }
   return 'chat';
  }
  if(!descriptor)return '';
  const [kind,icon,en,es]=descriptor;
  element.dataset.okayuRoomSurface=kind;
  const title=phrase(en,es);
  header(element,{
   label:title,
   subtitle:room.type==='html'&&room.title!==room.id?room.title:'',
   icon,iconAction:'home',labelAction:phrase('Home','Inicio'),
   action:()=>PS.focusRoom(''),
  });
  return kind;
 }
 function applyPopup(id) {
  const element=document.getElementById('room-'+id);
  if(!element?.classList.contains('ps-popup'))return;
  const room=PS.rooms[id];
  const descriptor=dialogs[room?.type]||dialogs[id.split('-')[0]];
  element.dataset.okayuRoomPopup=descriptor?'named':'plain';
  if(!descriptor){
   if(!element.querySelector(':scope > .okayu-window-footer')){
    element.append(footer(button('back',phrase('Close','Cerrar'),()=>{if(PS.popups.at(-1)===id)PS.closePopup();})));
   }
   return;
  }
  if(room?.type==='options'||id.split('-')[0]==='options'){
   let control=localeControls.get(element);
   if(!control){
    control=window.okayuI18n.control();
    localeControls.set(element,control);
   }
   control.update();
   if(control.label.parentElement!==element)element.append(control.label);
  }
  const [icon,en,es]=descriptor;
  const title=phrase(en,es);
  const close=phrase('Close','Cerrar');
  header(element,{
   label:title,icon,iconAction:'back',labelAction:close,
   action:()=>{if(PS.popups.at(-1)===id)PS.closePopup();},
  });
 }
 function refresh() {
  frame=0;
  const kind=applyPanel(PS.panel);
  html.toggleAttribute('data-okayu-room-active',!!kind);
  const openPickers=new Set();
  for(const id of PS.popups) {
   applyPopup(id);
   if(id!=='formatdropdown'&&id!=='teamdropdown')continue;
   const trigger=PS.rooms[id]?.parentElem;
   if(trigger instanceof HTMLButtonElement)openPickers.add(trigger);
  }
  for(const trigger of expandedPickers) {
   if(!openPickers.has(trigger)) {
    trigger.removeAttribute('data-okayu-expanded');
    trigger.setAttribute('aria-expanded','false');
   }
  }
  for(const trigger of openPickers) {
   trigger.setAttribute('data-okayu-expanded','');
   trigger.setAttribute('aria-expanded','true');
  }
  expandedPickers=openPickers;
 }
 function schedule() {if(!frame)frame=requestAnimationFrame(refresh);}
 window.okayuRoomSurfaces={makeTitle,button,phrase,footer,fullWidth:room=>!!descriptorFor(room)||room?.type==='chat'};
 async function openPlusOptions() {
  const storage=window.okayuPlusStorage;
  if(!storage||document.getElementById('okayu-plus-options'))return;
  const dialog=document.createElement('dialog');
  dialog.id='okayu-plus-options';
  dialog.className='ps-popup';
  dialog.dataset.okayuRoomPopup='named';
  document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  header(dialog,{
   label:phrase('Animations','Animaciones'),icon:'settings',
   iconAction:'back',labelAction:phrase('Close','Cerrar'),action:()=>dialog.close(),
  });
  const emeraldModes=[
   ['off',phrase('Disabled','Desactivado')],['main',phrase('Main pack','Paquete principal')],
   ['placeholder',phrase('Placeholder','Placeholder')],
  ];
  const groups=[
   ['Moemon',[
    ['moemonEnabled',phrase('Use Moemon sprites','Usar sprites de Moemon'),false],
    ['moemonScope',phrase('Apply in','Aplicar en'),'both',[
     ['online',phrase('Online only','Solo online')],['offline',phrase('Offline only','Solo offline')],
     ['both',phrase('Online and offline','Ambos')],
    ]],
    ['moemonBeta','Moemon Beta',false],
   ]],
   ['Emerald Expansion',[
    ['emeraldOnline',phrase('Online battles','Combates online'),'placeholder',emeraldModes],
    ['emeraldOffline',phrase('Offline battles','Combates offline'),'placeholder',emeraldModes],
   ]],
   [phrase('Pokémon entrances','Entradas de Pokémon'),[
    ['ballAnimations',phrase('Poké Ball animations','Animaciones de Poké Balls'),true],
    ['moemonEntryAnimations',phrase('Moemon and Emerald entry animations','Animaciones de Moemon y Emerald'),true],
   ]],
   [phrase('Battle effects','Efectos de combate'),[
    ['pixelActivationAnimations',phrase('Moemon and Emerald mechanic animations','Animaciones de mecánicas de Moemon y Emerald'),true],
    ['hpStyle',phrase('HP bars','Barras de vida'),'standard',[
     ['standard',phrase('Standard','Estándar')],['compact',phrase('Compact doubles','Compactas en dobles')],
    ]],
    ['megaStyle',phrase('Mega outline','Contorno de megaevolución'),'wobble',[
     ['wobble',phrase('Animated','Animado')],['minimal',phrase('Minimal','Discreto')],['none',phrase('Off','Desactivado')],
    ]],
    ['pauseColors',phrase('Pause animated colors','Pausar los colores animados'),false],
    ['teraEffect',phrase('Terastallization effect','Efecto de teracristalización'),true],
    ['teraCache',phrase('Cache Tera sprites','Guardar sprites Tera en caché'),true],
    ['teraCacheSize',phrase('Tera cache limit','Límite de sprites Tera en caché'),12],
   ]],
  ];
  const panel=document.createElement('div');
  panel.className='okayu-plus-options-list';
  const feedback=document.createElement('span');
  feedback.className='okayu-plus-options-status';
  feedback.setAttribute('role','status');
  const bottom=dialog.querySelector('.okayu-window-footer');
  bottom.prepend(feedback);
  dialog.insertBefore(panel,bottom);
  dialog.querySelector('.okayu-room-heading').id='okayu-plus-options-title';
  dialog.setAttribute('aria-labelledby','okayu-plus-options-title');
  try {
   const stored=await storage.get(groups.flatMap(([,settings])=>settings.map(([key])=>key)));
   const controls=new Map();
   let saving=Promise.resolve();
   for(const [heading,settings] of groups) {
    const group=document.createElement('fieldset');
    group.className='okayu-plus-option-group';
    const legend=document.createElement('legend');
    legend.textContent=heading;
    group.append(legend);
    for(const [key,label,initial,options] of settings) {
     const row=document.createElement('label');
     row.className='okayu-plus-option';
     const title=document.createElement('span');
     title.textContent=label;
     const input=document.createElement(options?'select':'input');
     input.name=key;
     if(key==='moemonEnabled')input.autofocus=true;
     input.className=options?'select':'textbox';
     const value=stored[key]??initial;
     if(options) {
      for(const [id,text] of options)input.append(new Option(text,id,false,id===value));
     } else if(typeof initial==='boolean') {
      input.type='checkbox';input.setAttribute('role','switch');input.checked=value;
     } else {
      input.type='number';input.min='6';input.max='30';input.value=value;
     }
     controls.set(key,input);
     if(key==='moemonBeta')input.disabled=stored.moemonEnabled!==true;
     input.addEventListener('change',()=>{
      const output=options?input.value:input.type==='checkbox'?input.checked:
       Math.min(30,Math.max(6,Math.round(Number(input.value)||initial)));
      if(input.type==='number')input.value=output;
      const changes={[key]:output};
      if(key==='moemonEnabled'&&output)Object.assign(changes,{emeraldOnline:'placeholder',emeraldOffline:'placeholder'});
      if((key==='emeraldOnline'||key==='emeraldOffline')&&output==='main'){
       Object.assign(changes,{moemonEnabled:false,moemonBeta:false});
      }
      saving=saving.then(async()=>{
       try {
        await storage.set(changes);
        Object.assign(stored,changes);
        const entries=Object.entries(changes);
        for(const [name,value] of entries){
         const control=controls.get(name);
         if(control.type==='checkbox')control.checked=value;
         else control.value=value;
         window.okayuEmerald?.setMode(name,value);
         if(name==='ballAnimations')window.okayuBalls?.setEnabled(value);
         if(name==='pixelActivationAnimations')window.okayuActivations?.setEnabled(value);
        }
        controls.get('moemonBeta').disabled=stored.moemonEnabled!==true;
        for(const [name,value] of entries)await window.okayuMoemon?.setPreference(name,value);
        feedback.textContent=phrase('Saved','Guardado');
       } catch {feedback.textContent=phrase('Could not save','No se pudo guardar');}
      });
     });
     row.append(title,input);
     group.append(row);
    }
    panel.append(group);
   }
  } catch {feedback.textContent=phrase('Could not load settings','No se pudieron cargar las opciones');}
  dialog.showModal();
 }
 function start() {
  PS.subscribe(schedule);
  PS.prefs.subscribe(schedule);
  addEventListener('okayu:locale',schedule);
  document.addEventListener('phd-open-settings',openPlusOptions);
  new MutationObserver(schedule).observe(document.getElementById('ps-frame')||document.body,{childList:true,subtree:true});
  schedule();
 }
 if(window.PS)start();else addEventListener('load',start,{once:true});
})();
