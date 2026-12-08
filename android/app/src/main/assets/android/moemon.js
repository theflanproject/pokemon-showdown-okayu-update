(() => {
 'use strict';
 const prefKey='okayu.moemon.variants.v1';
 const tr=(en,es)=>window.okayuRoomSurfaces.phrase(en,es);
 const preferences={moemonEnabled:false,moemonBeta:false,moemonScope:'both',moemonEntryAnimations:true};
 const urls=new Map();
 let beta={},pack,unleashed,loading,dialog,menuRoom,teamMembers,view,toolbarButton,currentRoom,revision=0;
 const refreshedRooms=new WeakMap();
 let selections={};
 try{
  const saved=JSON.parse(localStorage.getItem(prefKey)||'{}');
  if(saved&&typeof saved==='object'&&!Array.isArray(saved))selections=saved;
 }catch{}

 async function load(){
  const read=async path=>{
   const response=await fetch(path);
   if(!response.ok)throw Error('Missing bundled Moemon data: '+path);
   return response.json();
  };
  return loading??=Promise.all([
   read('/okayu/moemon-pack.json'),read('/okayu/moemon-unleashed.json'),read('/okayu/moemon-beta.json'),
  ]).then(([original,additional,mapping])=>{
   const originalPack=decode(original);
   unleashed=decode(additional);
   pack=originalPack;
   beta=mapping;
   revision++;
   refresh();
  }).catch(error=>{loading=undefined;throw error;});
 }
 function spriteBytes(data){
  if(typeof data!=='string'||data.length>35000)throw Error('Invalid frame');
  const bytes=Uint8Array.from(atob(data),char=>char.charCodeAt(0));
  const view=new DataView(bytes.buffer);
  if(bytes.length<33||view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a||
   view.getUint32(8)!==13||view.getUint32(12)!==0x49484452)throw Error('Invalid PNG');
  const width=view.getUint32(16),height=view.getUint32(20);
  // Some rear sprites use a wider canvas for artwork extending past the character.
  if(!width||width>74||!height||height>64)throw Error('Invalid PNG dimensions');
  return {width,height,image:new Blob([bytes],{type:'image/png'})};
 }
 function decode(manifest){
  if(manifest?.schema!=='okayu-moemon-1'||!manifest.species||Array.isArray(manifest.species))throw Error('Invalid pack');
  const species=Object.create(null);
  let count=0;
  const ids=new Set();
  for(const [id,variants] of Object.entries(manifest.species)){
   if(!/^[a-z0-9]{1,64}$/.test(id)||!Array.isArray(variants)||!variants.length||variants.length>100)throw Error('Invalid species');
   species[id]=[];
   for(const variant of variants){
    if(++count>3500||!/^[a-f0-9]{16}$/.test(variant?.id)||ids.has(variant.id)||
     !Array.isArray(variant.frames)||variant.frames.length!==4||!/^[a-f0-9]{64}$/.test(variant.sha256))throw Error('Invalid variant');
    ids.add(variant.id);
    species[id].push({id:variant.id,frames:variant.frames.map(spriteBytes)});
   }
  }
  if(!count)throw Error('Empty pack');
  return {species,count};
 }

 function scopeEnabled(battle,previewLocal){
  if((!battle&&previewLocal===undefined)||!preferences.moemonEnabled)return false;
  const local=previewLocal??!!window.okayuOffline?.active(battle.id);
  return preferences.moemonScope==='both'||preferences.moemonScope===(local?'offline':'online');
 }
 function roomEnabled(battle){return !!pack&&scopeEnabled(battle);}
 function info(pokemon){
  const forme=Dex.species.get(pokemon.getSpeciesForme());
  const base=pokemon.side?.battle&&forme.id==='xerneasneutral'?Dex.species.get('Xerneas'):forme;
  const gmax=pokemon.volatiles.dynamax?.[1]&&Dex.species.get(base.name+'-Gmax');
  const species=gmax?.exists?gmax:base;
  const shiny=!!(pokemon.volatiles.transform?pokemon.volatiles.transform[2]:pokemon.shiny);
  return {species,shiny,gmax:!!gmax?.exists||species.formeid?.endsWith('gmax')};
 }
 function applicable(pack,id,frame){
  return pack?.species[id]?.filter(variant=>{
   const {width,height}=variant.frames[frame];
   return width!==1||height!==1;
  })||[];
 }
 function selection(id,frame){
  // Unleashed can add selectable designs to a form already supplied by Original.
  const choices=[...applicable(pack,id,frame),...applicable(unleashed,id,frame)];
  if(!choices.length)return;
  return {id,frame,choices,design:choices.find(variant=>variant.id===selections[id])||choices[0]};
 }
 function resolve({species,shiny},front){
  const offset=front?0:2;
  const exact=selection(species.id,offset+Number(shiny));
  if(exact)return exact;
  const fallback=preferences.moemonBeta&&beta[species.id];
  if(fallback)return selection(fallback[0],offset+Number(shiny!==!!fallback[1]));
 }
 function url(design,frame){
  const key=design.id+':'+frame;
  if(!urls.has(key))urls.set(key,URL.createObjectURL(design.frames[frame].image));
  return urls.get(key);
 }
 function sprite(pokemon,front,original,options,previewLocal){
  if(!pack||typeof pokemon?.getSpeciesForme!=='function'||!scopeEnabled(pokemon.side?.battle,previewLocal))return;
  const details=info(pokemon);
  const chosen=resolve(details,front);
  if(!chosen)return;
  const {design,frame}=chosen;
  const {width,height}=design.frames[frame];
  return staticSprite({...original,url:url(design,frame),okayuMoemon:design.id},width,height,details.gmax,pokemon,options);
 }
 function staticSprite(original,width,height,gmax,pokemon,options){
  const enlarged=!!(!options?.noScale&&(gmax||(pokemon.volatiles?.dynamax&&options?.dynamax!==false)));
  const scale=1.4*(enlarged?2:1);
  return {...original,w:width*scale,h:height*scale,y:0,pixelated:true,
   okayuStatic:true,okayuStaticEnlarged:enlarged};
 }
 function activePokemon(room){
  return [...(room?.battle?.nearSide?.active||[]),...(room?.battle?.farSide?.active||[])]
   .filter(pokemon=>pokemon&&!pokemon.fainted);
 }
 function sync(room){
  currentRoom=room;
  if(!room){
   if(dialog?.open&&menuRoom)dialog.close();
   if(toolbarButton)toolbarButton.hidden=true;
   return;
  }
  const list=activePokemon(room);
  const enabled=roomEnabled(room.battle);
  const hasVariants=enabled&&list.some(pokemon=>resolve(info(pokemon),true)?.choices.length>1);
  if(toolbarButton&&toolbarButton.hidden===hasVariants)toolbarButton.hidden=!hasVariants;
  if(dialog?.open&&menuRoom&&(menuRoom!==room||!hasVariants))dialog.close();
  if(!room.battle.atQueueEnd)return;
  const stale=refreshedRooms.get(room)!==revision;
  for(const pokemon of list){
   const shot=pokemon.sprite;
   if(!shot?.sp||!shot.$el?.length||(!stale&&!enabled&&!shot.sp.okayuMoemon))continue;
   const desired=enabled&&sprite(pokemon,shot.isFrontSprite,{});
   if(!desired&&!shot.sp.okayuMoemon)continue;
   if(!stale&&desired&&desired.url===shot.sp.url&&desired.w===shot.sp.w&&desired.h===shot.sp.h)continue;
   const updated=Dex.getSpriteData(pokemon,shot.isFrontSprite,{gen:shot.scene.gen,mod:shot.scene.mod});
   if(updated.url===shot.sp.url&&updated.w===shot.sp.w&&updated.h===shot.sp.h)continue;
   delete shot.sp.okayuMoemon;
   delete shot.sp.okayuEmerald;
   delete shot.sp.okayuStatic;
   delete shot.sp.okayuStaticEnlarged;
   Object.assign(shot.sp,updated);
   // Clear the Showdown+ loading gate inherited from the previous sprite.
   shot.$el.css('visibility','').attr('src',updated.url).toggleClass('pixelated',updated.pixelated);
   shot.animReset();
  }
  refreshedRooms.set(room,revision);
 }
 function refresh(){
  if(!canChooseTeam())closeTeam();
  window.dispatchEvent(new Event('okayu:sprite-styles'));
  if(!currentRoom)return;
  sync(currentRoom);
  requestAnimationFrame(()=>window.okayuAndroid?.sync());
 }
 function setPreference(key,value){
  if(!(key in preferences))return;
  if(preferences[key]===value){
   if(key==='moemonEnabled'&&value)return load();
   return;
  }
  preferences[key]=value;
  if(key==='moemonEntryAnimations'){
   if(!value)window.okayuMoemonEntry?.cancel();
   return;
  }
  revision++;
  refresh();
  if(preferences.moemonEnabled)return load();
 }
 async function initialize(){
  const storage=window.okayuPlusStorage;
  const saved=await storage?.get([...Object.keys(preferences),'emeraldOnline','emeraldOffline']);
  if(!saved)return;
  if(saved.moemonEnabled&&(saved.emeraldOnline==='main'||saved.emeraldOffline==='main')){
   const changes={moemonEnabled:false,moemonBeta:false};
   Object.assign(saved,changes);
   void storage.set(changes).catch(()=>{});
  }
  setPreference('moemonScope',['online','offline','both'].includes(saved.moemonScope)?saved.moemonScope:'both');
  setPreference('moemonBeta',saved.moemonBeta===true);
  setPreference('moemonEntryAnimations',saved.moemonEntryAnimations!==false);
  await setPreference('moemonEnabled',saved.moemonEnabled===true);
 }
 function imageFor(pokemon,design,frame){
  const img=document.createElement('img');
  img.alt='';
  const {shiny}=info(pokemon);
  if(design)img.src=url(design,frame);
  else if(pokemon.side?.battle)img.src=Dex.getSpriteData(pokemon,true,{gen:pokemon.side.battle.gen}).url;
  else {
   const {species}=info(pokemon);
   img.src=window.okayuSpritePreview?.get(species.name,{shiny})?.url||
    Dex.getSpriteData(species.name,true,{shiny,gen:9}).url;
  }
  return img;
 }
 function card(pokemon,design,frame,text,subtitle,action){
  const control=document.createElement('button');
  control.type='button';
  control.className='okayu-moemon-card';
  control.disabled=!action;
  if(action)control.onclick=action;
  const name=document.createElement('strong');name.textContent=text;
  const detail=document.createElement('small');detail.textContent=subtitle;
  control.append(imageFor(pokemon,design,frame),name,detail);
  return control;
 }
 function render(pokemon,focusMember){
  const chosen=pokemon&&resolve(info(pokemon),true);
  if(!chosen)pokemon=null;
  view=pokemon;
  const ui=window.okayuRoomSurfaces;
  const title=pokemon?tr('Choose a design','Elegir diseño'):
   teamMembers?tr('Favorite sprites','Sprites predilectos'):tr('Moemon designs','Diseños de Moemon');
  const head=document.createElement('header');
  head.className='okayu-room-head';
  head.append(ui.makeTitle(title,pokemon?.name||'','team'));
  const cards=document.createElement('div');
  cards.className='okayu-moemon-cards';
  let focusCard;
  if(pokemon){
   const {id,frame,choices,design:preferred}=chosen;
   for(const [index,design] of choices.entries()){
    const selected=design.id===preferred.id;
    const control=card(pokemon,design,frame,tr('Design','Diseño')+' '+(index+1),selected?tr('Selected','Elegido'):'',()=>{
     selections[id]=design.id;
     try{localStorage.setItem(prefKey,JSON.stringify(selections));}catch{}
     revision++;
     refresh();
     if(teamMembers)render(null,pokemon);
     else dialog.close();
    });
    control.setAttribute('aria-pressed',String(selected));
    cards.append(control);
   }
  }else{
   for(const member of teamMembers||activePokemon(menuRoom)){
    const details=info(member);
    const chosen=resolve(details,true);
    const count=chosen?.choices.length||0;
    const control=card(member,chosen?.design,chosen?.frame,member.name||details.species.name,
     count>1?count+' '+tr('designs','diseños'):tr('No alternate designs','Sin diseños alternativos'),
     count>1?()=>render(member):null);
    if(member===focusMember&&!control.disabled)focusCard=control;
    cards.append(control);
   }
  }
  cards.style.setProperty('--okayu-moemon-columns',String(Math.max(1,Math.min(cards.children.length,4))));
  const back=ui.button('back',tr('Back','Volver'),()=>goBack());
  const footer=ui.footer(back);
  dialog.setAttribute('aria-label',title);
  dialog.replaceChildren(head,cards,footer);
  if(dialog.open)(focusCard||cards.querySelector('[aria-pressed=true]')||cards.querySelector('button:enabled')||back).focus();
 }
 function goBack(){
  if(!dialog?.open)return false;
  if(view)render(null,teamMembers?view:undefined);else dialog.close();
  return true;
 }
 function open(){
  if(dialog?.open)return goBack();
  if(!toolbarButton||toolbarButton.hidden||!currentRoom)return false;
  window.BattleTooltips?.hideTooltip();
  teamMembers=null;
  menuRoom=currentRoom;
  return showSelector(toolbarButton);
 }
 function canChooseTeam(){return !!pack&&preferences.moemonEnabled;}
 function openTeam(sets,trigger){
  if(dialog?.open||!canChooseTeam())return false;
  const members=new Map();
  for(const set of sets){
   const form=window.okayuSpritePreview?.form(set.species)||set.species;
   const species=Dex.species.get(form);
   if(!species.exists||members.has(species.id))continue;
   members.set(species.id,{
    getSpeciesForme:()=>species.name,shiny:!!set.shiny,volatiles:{},
    name:Dex.text.get(Dex.species.get(set.species)).name||set.species,
   });
  }
  if(!members.size)return false;
  menuRoom=null;
  teamMembers=[...members.values()];
  return showSelector(trigger);
 }
 function closeTeam(){
  if(teamMembers&&dialog?.open)dialog.close();
 }
 function showSelector(trigger){
  const modal=document.createElement('dialog');
  dialog=modal;
  dialog.id='okayu-moemon-menu';
  dialog.addEventListener('close',()=>{
   modal.remove();
   if(dialog!==modal)return;
   const editor=!!teamMembers;
   dialog=null;view=null;menuRoom=null;teamMembers=null;
   if(editor&&trigger.isConnected&&!trigger.hidden){
    if(window.okayuGamepad?.restoreFocus)window.okayuGamepad.restoreFocus(trigger);
    else trigger.focus();
   }
  },{once:true});
  dialog.addEventListener('cancel',event=>{event.preventDefault();goBack();});
  render(null);
  document.body.append(dialog);
  dialog.showModal();
  return true;
 }
 addEventListener('okayu:locale',()=>{if(dialog?.open)render(view);});
 window.okayuMoemon={sprite,staticSprite,scopeEnabled,sync,open,openTeam,closeTeam,canChooseTeam,back:goBack,setPreference,entryEnabled:()=>preferences.moemonEntryAnimations,mount(button){toolbarButton=button;button.hidden=true;}};
 addEventListener('load',()=>void initialize().catch(()=>{}),{once:true});
})();
